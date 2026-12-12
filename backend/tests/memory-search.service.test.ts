import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../services/ai/rag/embeddings/embedding.service.js", () => ({
  generateQueryEmbedding: vi.fn(),
}));

vi.mock("../services/ai/rag/vector-store/embedding.repository.js", () => ({
  searchMemoriesByVector: vi.fn(),
  searchMemoriesByKeyword: vi.fn(),
  searchMemoriesByMetadata: vi.fn(),
  searchMemoriesByPerson: vi.fn(),
}));

import { generateQueryEmbedding } from "../services/ai/rag/embeddings/embedding.service.js";
import {
  searchMemoriesByKeyword,
  searchMemoriesByMetadata,
  searchMemoriesByPerson,
  searchMemoriesByVector,
} from "../services/ai/rag/vector-store/embedding.repository.js";
import {
  hybridMemorySearch,
  reciprocalRankFusion,
  semanticMemorySearch,
} from "../services/ai/rag/retrieval/hybrid/memory-search.service.js";

const mockEmbedding = {
  values: Array(768).fill(0.1),
  contentHash: "a".repeat(64),
  model: "gemini-embedding-2",
  provider: "gemini" as const,
  dimensions: 768 as const,
};

describe("Semantic memory search service", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("generates a query embedding and searches user memories", async () => {
    vi.mocked(generateQueryEmbedding).mockResolvedValue(mockEmbedding);
    vi.mocked(searchMemoriesByVector).mockResolvedValue([]);

    await semanticMemorySearch({
      userId: "user-123",
      query: "Where did I celebrate my birthday?",
      limit: 5,
      minSimilarity: 0.6,
    });

    expect(generateQueryEmbedding).toHaveBeenCalledWith(
      "Where did I celebrate my birthday?",
    );

    expect(searchMemoriesByVector).toHaveBeenCalledWith({
      userId: "user-123",
      embedding: mockEmbedding.values,
      limit: 5,
      minSimilarity: 0.6,
    });
  });

  it("trims the query before embedding generation", async () => {
    vi.mocked(generateQueryEmbedding).mockResolvedValue(mockEmbedding);
    vi.mocked(searchMemoriesByVector).mockResolvedValue([]);

    await semanticMemorySearch({
      userId: "user-123",
      query: "  birthday photos  ",
    });

    expect(generateQueryEmbedding).toHaveBeenCalledWith("birthday photos");
  });

  it("rejects empty queries", async () => {
    await expect(
      semanticMemorySearch({
        userId: "user-123",
        query: "   ",
      }),
    ).rejects.toThrow("Search query cannot be empty.");

    expect(generateQueryEmbedding).not.toHaveBeenCalled();
  });

  it("rejects missing user IDs", async () => {
    await expect(
      semanticMemorySearch({
        userId: "",
        query: "birthday",
      }),
    ).rejects.toThrow("userId is required");

    expect(generateQueryEmbedding).not.toHaveBeenCalled();
  });

  it("propagates embedding generation errors", async () => {
    vi.mocked(generateQueryEmbedding).mockRejectedValue(
      new Error("Embedding provider unavailable"),
    );

    await expect(
      semanticMemorySearch({
        userId: "user-123",
        query: "birthday",
      }),
    ).rejects.toThrow("Embedding provider unavailable");
  });

  it("merges duplicate media using reciprocal rank fusion", () => {
    const date = new Date("2026-12-01T10:00:00Z");

    const semantic = [
      {
        embeddingId: "e1",
        mediaId: "m1",
        filename: "birthday.jpg",
        mimeType: "image/jpeg",
        uploadedAt: date,
        content: "Birthday celebration",
        embeddingType: "text" as const,
        sourceMetadata: {},
        similarity: 0.9,
      },
    ];

    const keyword = [
      {
        mediaId: "m1",
        filename: "birthday.jpg",
        mimeType: "image/jpeg",
        uploadedAt: date,
        description: "Birthday celebration",
        labels: [],
        rank: 0.8,
        audioMatches: [],
        videoMatches: [],
      },
    ];

    const structured = [
      {
        mediaId: "m2",
        filename: "family.jpg",
        mimeType: "image/jpeg",
        uploadedAt: date,
        description: "Family gathering",
        labels: [],
      },
    ];

    const results = reciprocalRankFusion(semantic, keyword, structured);

    expect(results).toHaveLength(2);
    expect(results[0].mediaId).toBe("m1");
    expect(results[0].sources).toEqual(["semantic", "keyword"]);
    expect(results[0].score).toBeCloseTo(2 / 61);
    expect(results[1].mediaId).toBe("m2");
  });

  it("preserves manual descriptions through reciprocal rank fusion", () => {
    const date = new Date("2026-12-01T10:00:00Z");
    const manualDescription = "Swarajya Nagar family celebration in Beed.";

    const results = reciprocalRankFusion(
      [
        {
          embeddingId: "manual-embedding-1",
          mediaId: "manual-media-1",
          filename: "family.jpg",
          mimeType: "image/jpeg",
          uploadedAt: date,
          content: manualDescription,
          manualDescription,
          embeddingType: "text",
          sourceType: "manual_description",
          sourceMetadata: {},
          similarity: 0.94,
        },
      ],
      [],
      [],
    );

    expect(results).toHaveLength(1);
    expect(results[0].manualDescription).toBe(manualDescription);
  });

  it("preserves document page evidence through semantic retrieval and fusion", () => {
    const date = new Date("2026-12-01T10:00:00Z");

    const results = reciprocalRankFusion(
      [
        {
          embeddingId: "document-embedding-1",
          mediaId: "document-1",
          filename: "invoice.pdf",
          mimeType: "application/pdf",
          uploadedAt: date,
          content: "Invoice total: ₹12,500",
          embeddingType: "text",
          sourceMetadata: {
            source: "document_pages",
            pageNumber: 2,
            startOffset: 120,
            endOffset: 143,
          },
          similarity: 0.92,
        },
      ],
      [],
      [],
    );

    expect(results).toHaveLength(1);
    expect(results[0].documentMatches).toEqual([
      {
        pageNumber: 2,
        content: "Invoice total: ₹12,500",
        startOffset: 120,
        endOffset: 143,
        similarity: 0.92,
      },
    ]);
  });

  it("preserves timestamped audio transcript matches during fusion", () => {
    const results = reciprocalRankFusion(
      [
        {
          embeddingId: "audio-embedding-1",
          mediaId: "audio-1",
          filename: "meeting.m4a",
          mimeType: "audio/mp4",
          uploadedAt: new Date("2026-12-01T10:00:00Z"),
          content: "We agreed to launch the project on Friday.",
          embeddingType: "text",
          sourceType: "audio_transcript",
          sourceMetadata: {
            source: "audio_transcript_segments",
            segmentIndex: 3,
            startSeconds: 42.5,
            endSeconds: 48.2,
          },
          similarity: 0.94,
        },
        {
          embeddingId: "audio-embedding-2",
          mediaId: "audio-1",
          filename: "meeting.m4a",
          mimeType: "audio/mp4",
          uploadedAt: new Date("2026-12-01T10:00:00Z"),
          content: "The budget is approved.",
          embeddingType: "text",
          sourceType: "audio_transcript",
          sourceMetadata: {
            source: "audio_transcript_segments",
            segmentIndex: 4,
            startSeconds: 49,
            endSeconds: 52,
          },
          similarity: 0.88,
        },
      ],
      [],
      [],
    );

    expect(results).toHaveLength(1);
    expect(results[0].audioMatches).toHaveLength(2);
    expect(results[0].audioMatches[0]).toMatchObject({
      segmentIndex: 3,
      transcript: "We agreed to launch the project on Friday.",
      startSeconds: 42.5,
      endSeconds: 48.2,
    });
    expect(results[0].audioMatches[1].segmentIndex).toBe(4);
  });

  it("preserves timestamped video scene matches and frame references", () => {
    const results = reciprocalRankFusion(
      [
        {
          embeddingId: "video-embedding-1",
          mediaId: "video-1",
          filename: "trip.mp4",
          mimeType: "video/mp4",
          uploadedAt: new Date("2026-12-01T10:00:00Z"),
          content: "A person walks along a beach.",
          embeddingType: "text",
          sourceType: "video_scene",
          sourceMetadata: {
            source: "video_scenes",
            sceneId: "scene-uuid-001",
            sceneIndex: 2,
            startSeconds: 20,
            endSeconds: 30,
            frameStorageKey: "video-1/frame-002.jpg",
          },
          similarity: 0.91,
        },
      ],
      [],
      [],
    );

    expect(results).toHaveLength(1);
    expect(results[0].videoMatches).toEqual([
      {
        sceneId: "scene-uuid-001",
        sceneIndex: 2,
        description: "A person walks along a beach.",
        startSeconds: 20,
        endSeconds: 30,
        frameStorageKey: "video-1/frame-002.jpg",
        similarity: 0.91,
      },
    ]);
  });

  it("runs all retrieval strategies and merges their results", async () => {
    const date = new Date("2026-12-01T10:00:00Z");

    vi.mocked(generateQueryEmbedding).mockResolvedValue(mockEmbedding);

    vi.mocked(searchMemoriesByVector).mockResolvedValue([]);
    vi.mocked(searchMemoriesByKeyword).mockResolvedValue([]);
    vi.mocked(searchMemoriesByMetadata).mockResolvedValue([
      {
        mediaId: "m1",
        filename: "birthday.jpg",
        mimeType: "image/jpeg",
        uploadedAt: date,
        description: "Birthday celebration",
        labels: [],
      },
    ]);

    const results = await hybridMemorySearch({
      userId: "user-123",
      query: "birthday",
      limit: 5,
      mimeType: "image/jpeg",
    });

    expect(generateQueryEmbedding).toHaveBeenCalledWith("birthday");
    expect(searchMemoriesByKeyword).toHaveBeenCalled();
    expect(searchMemoriesByMetadata).toHaveBeenCalled();
    expect(searchMemoriesByVector).toHaveBeenCalled();

    expect(results).toHaveLength(1);
    expect(results[0].mediaId).toBe("m1");
    expect(results[0].sources).toContain("structured");
  });

  it("does not fuse unfiltered metadata results as relevance evidence", async () => {
    const date = new Date("2026-12-01T10:00:00Z");

    vi.mocked(generateQueryEmbedding).mockResolvedValue(mockEmbedding);
    vi.mocked(searchMemoriesByVector).mockResolvedValue([]);
    vi.mocked(searchMemoriesByKeyword).mockResolvedValue([]);
    vi.mocked(searchMemoriesByMetadata).mockResolvedValue([
      {
        mediaId: "metadata-only",
        filename: "unrelated.jpg",
        mimeType: "image/jpeg",
        uploadedAt: date,
        description: "An unrelated memory",
        manualDescription: "User description",
        labels: [],
      },
    ]);

    const results = await hybridMemorySearch({
      userId: "user-123",
      query: "birthday",
    });

    expect(results).toEqual([]);
    expect(searchMemoriesByMetadata).toHaveBeenCalled();
  });

  it("uses metadata results when an explicit metadata filter is supplied", async () => {
    const date = new Date("2026-12-01T10:00:00Z");

    vi.mocked(generateQueryEmbedding).mockResolvedValue(mockEmbedding);
    vi.mocked(searchMemoriesByVector).mockResolvedValue([]);
    vi.mocked(searchMemoriesByKeyword).mockResolvedValue([]);
    vi.mocked(searchMemoriesByMetadata).mockResolvedValue([
      {
        mediaId: "filtered-media",
        filename: "birthday.jpg",
        mimeType: "image/jpeg",
        uploadedAt: date,
        description: "Birthday celebration",
        manualDescription: "A family birthday",
        labels: [],
      },
    ]);

    const results = await hybridMemorySearch({
      userId: "user-123",
      query: "birthday",
      mimeType: "image/jpeg",
    });

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      mediaId: "filtered-media",
      manualDescription: "A family birthday",
    });
    expect(results[0].sources).toContain("structured");
  });


  it("passes person ID into every hybrid retrieval strategy", async () => {
    const date = new Date("2026-12-01T10:00:00Z");

    vi.mocked(generateQueryEmbedding).mockResolvedValue(mockEmbedding);
    vi.mocked(searchMemoriesByVector).mockResolvedValue([]);
    vi.mocked(searchMemoriesByMetadata).mockResolvedValue([]);
    vi.mocked(searchMemoriesByKeyword).mockResolvedValue([
      {
        mediaId: "person-media",
        filename: "person-media.jpg",
        mimeType: "image/jpeg",
        uploadedAt: date,
        description: "Birthday celebration",
        manualDescription: null,
        labels: [],
        rank: 1,
        audioMatches: [],
        videoMatches: [],
      },
    ]);

    const results = await hybridMemorySearch({
      userId: "user-123",
      query: "birthday",
      personId: "person-123",
    });

    expect(results).toHaveLength(1);
    expect(results[0].mediaId).toBe("person-media");
    expect(results[0].sources).toContain("keyword");

    expect(searchMemoriesByKeyword).toHaveBeenCalledWith({
      userId: "user-123",
      query: "birthday",
      limit: 50,
      personId: "person-123",
    });

    expect(searchMemoriesByMetadata).toHaveBeenCalledWith({
      userId: "user-123",
      fromDate: undefined,
      toDate: undefined,
      mimeType: undefined,
      filename: undefined,
      limit: 50,
      personId: "person-123",
    });

    expect(searchMemoriesByVector).toHaveBeenCalledWith({
      userId: "user-123",
      embedding: mockEmbedding.values,
      limit: 50,
      minSimilarity: undefined,
      personId: "person-123",
    });

    expect(searchMemoriesByPerson).not.toHaveBeenCalled();
  });

  it("returns no results when person-constrained retrieval finds no matches", async () => {
    vi.mocked(generateQueryEmbedding).mockResolvedValue(mockEmbedding);
    vi.mocked(searchMemoriesByVector).mockResolvedValue([]);
    vi.mocked(searchMemoriesByKeyword).mockResolvedValue([]);
    vi.mocked(searchMemoriesByMetadata).mockResolvedValue([]);

    const results = await hybridMemorySearch({
      userId: "user-123",
      query: "birthday",
      personId: "person-123",
    });

    expect(results).toEqual([]);
    expect(searchMemoriesByPerson).not.toHaveBeenCalled();
  });

  it("forwards metadata and person filters to hybrid retrieval strategies", async () => {
    const fromDate = new Date("2026-11-01T00:00:00Z");
    const toDate = new Date("2026-12-01T23:59:59Z");

    vi.mocked(generateQueryEmbedding).mockResolvedValue(mockEmbedding);
    vi.mocked(searchMemoriesByVector).mockResolvedValue([]);
    vi.mocked(searchMemoriesByKeyword).mockResolvedValue([]);
    vi.mocked(searchMemoriesByMetadata).mockResolvedValue([]);

    await hybridMemorySearch({
      userId: "user-123",
      query: "birthday",
      personId: "person-123",
      fromDate,
      toDate,
      mimeType: "image/",
      filename: "birthday",
      limit: 5,
    });

    expect(searchMemoriesByKeyword).toHaveBeenCalledWith({
      userId: "user-123",
      query: "birthday",
      limit: 50,
      personId: "person-123",
    });

    expect(searchMemoriesByMetadata).toHaveBeenCalledWith({
      userId: "user-123",
      fromDate,
      toDate,
      mimeType: "image/",
      filename: "birthday",
      limit: 50,
      personId: "person-123",
    });

    expect(searchMemoriesByVector).toHaveBeenCalledWith({
      userId: "user-123",
      embedding: mockEmbedding.values,
      limit: 50,
      minSimilarity: undefined,
      personId: "person-123",
    });

    expect(searchMemoriesByPerson).not.toHaveBeenCalled();
  });

  it("rejects empty hybrid search queries", async () => {
    await expect(
      hybridMemorySearch({
        userId: "user-123",
        query: "   ",
      }),
    ).rejects.toThrow("Search query cannot be empty.");
  });
});
