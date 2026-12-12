import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  retrieve: vi.fn(),
  structuredInvoke: vi.fn(),
  toolInvoke: vi.fn(),
  gallery: vi.fn(),
}));

vi.mock("@langchain/google-genai", () => ({
  ChatGoogleGenerativeAI: class {
    withStructuredOutput() {
      return { invoke: mocks.structuredInvoke };
    }

    bindTools() {
      return { invoke: mocks.toolInvoke };
    }
  },
}));

vi.mock("../services/ai/orchestration/graphs/memory-retrieval.graph.js", () => ({
  retrieveMemoriesWithGraph: mocks.retrieve,
}));

vi.mock("../services/ai/tools/memory/memory-tools.service.js", () => ({
  createMemoryTools: vi.fn(() => []),
}));

vi.mock("../services/audio-video/video-gallery.repository.js", () => ({
  getVideoGalleryEvidence: mocks.gallery,
}));

import { answerMemoryQuestion } from "../services/ai/rag/generation/memory-answer.service.js";

describe("answerMemoryQuestion conversation context", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.gallery.mockResolvedValue([]);

    mocks.retrieve.mockResolvedValue([{
      mediaId: "media-1",
      filename: "trip.jpg",
      mimeType: "image/jpeg",
      uploadedAt: new Date("2026-01-01T00:00:00.000Z"),
      description: "A travel photo",
      labels: [],
      score: 0.9,
      sources: ["semantic"],
      ranks: {},
      documentMatches: [],
      audioMatches: [{
        segmentIndex: 2,
        transcript: "We arrived at the beach.",
        startSeconds: 42.5,
        endSeconds: 47.2,
        similarity: 0.91,
      }],
      videoMatches: [{
        sceneIndex: 3,
        description: "A view of the beach.",
        startSeconds: 60,
        endSeconds: 68,
        frameStorageKey: "private/frame-3.jpg",
        similarity: 0.88,
      }],
    }]);

    mocks.toolInvoke.mockResolvedValue({ tool_calls: [] });
    mocks.structuredInvoke.mockResolvedValue({
      answer: "It was the second photo.",
      citedMediaIds: ["media-1"],
      uncertainty: "",
    });
  });

  it("includes conversation history in retrieval while preserving the latest question for generation", async () => {
    const result = await answerMemoryQuestion({
      userId: "user-123",
      query: "What about the second one?",
      conversationHistory: [
        { role: "user", content: "Show me my trip photos." },
        { role: "assistant", content: "I found two travel photos." },
      ],
    });

    expect(mocks.retrieve).toHaveBeenCalledWith(expect.objectContaining({
      userId: "user-123",
      query: "user: Show me my trip photos.\nassistant: I found two travel photos.\nuser: What about the second one?",
      personQuery: "What about the second one?",
    }));

    expect(mocks.structuredInvoke).toHaveBeenCalledWith(expect.arrayContaining([
      expect.objectContaining({
        role: "user",
        content: expect.stringContaining('"question":"What about the second one?"'),
      }),
    ]));

    expect(mocks.structuredInvoke).toHaveBeenCalledWith(expect.arrayContaining([
      expect.objectContaining({
        role: "user",
        content: expect.stringContaining('"startSeconds":42.5'),
      }),
    ]));

    expect(result.evidence[0]).toMatchObject({
      audioMatches: [{
        segmentIndex: 2,
        transcript: "We arrived at the beach.",
        startSeconds: 42.5,
        endSeconds: 47.2,
        similarity: 0.91,
      }],
      videoMatches: [{
        sceneIndex: 3,
        description: "A view of the beach.",
        startSeconds: 60,
        endSeconds: 68,
        frameStorageKey: "private/frame-3.jpg",
        similarity: 0.88,
      }],
    });

    expect(result.answer).toBe("It was the second photo.");
  });


  it("returns every owned video for an explicit gallery request without invoking RAG or Gemini", async () => {
    const galleryEvidence = [
      {
        mediaId: "video-1",
        filename: "trip.mp4",
        mimeType: "video/mp4",
        uploadedAt: new Date("2026-12-01T10:00:00.000Z"),
        description: null,
        score: 1,
        sources: ["video_gallery"],
        documentMatches: [],
        audioMatches: [],
        videoMatches: [{
          sceneId: "scene-1",
          sceneIndex: 0,
          description: "A mountain landscape.",
          startSeconds: 0,
          endSeconds: 10,
          frameStorageKey: "trip/frame-0.jpg",
          similarity: 1,
        }],
      },
      {
        mediaId: "video-2",
        filename: "unprocessed.mp4",
        mimeType: "video/mp4",
        uploadedAt: new Date("2026-12-02T10:00:00.000Z"),
        description: null,
        score: 1,
        sources: ["video_gallery"],
        documentMatches: [],
        audioMatches: [],
        videoMatches: [],
      },
    ];

    mocks.gallery.mockResolvedValue(galleryEvidence);

    const result = await answerMemoryQuestion({
      userId: "user-123",
      query: "Share all videos in my gallery",
    });

    expect(mocks.gallery).toHaveBeenCalledWith("user-123");
    expect(result.evidence).toEqual(galleryEvidence);
    expect(result.evidence).toHaveLength(2);
    expect(result.answer).toBe("I found 2 videos in your gallery.");
    expect(result.uncertainty).toBeNull();
    expect(mocks.retrieve).not.toHaveBeenCalled();
    expect(mocks.toolInvoke).not.toHaveBeenCalled();
    expect(mocks.structuredInvoke).not.toHaveBeenCalled();
  });

  it("returns a clear empty-gallery response when no videos exist", async () => {
    mocks.gallery.mockResolvedValue([]);

    const result = await answerMemoryQuestion({
      userId: "user-123",
      query: "Show all videos in my gallery",
    });

    expect(result.evidence).toEqual([]);
    expect(result.answer).toBe("I couldn't find any videos in your gallery.");
    expect(result.uncertainty).toBe("No videos were found in your gallery.");
    expect(mocks.retrieve).not.toHaveBeenCalled();
  });

  it("returns every confirmed person photo without Gemini citation filtering", async () => {
    const personPhotos = Array.from({ length: 12 }, (_, index) => ({
      mediaId: `person-photo-${index + 1}`,
      filename: `family-${index + 1}.jpg`,
      mimeType: "image/jpeg",
      uploadedAt: new Date("2026-12-01T10:00:00.000Z"),
      description: "A family photo.",
      manualDescription: null,
      labels: [],
      score: 0,
      sources: ["person"],
      ranks: {},
      documentMatches: [],
      audioMatches: [],
      videoMatches: [],
    }));

    mocks.retrieve.mockResolvedValue(personPhotos);

    mocks.structuredInvoke.mockResolvedValue({
      answer: "I found one photo.",
      citedMediaIds: ["person-photo-1"],
      uncertainty: "",
    });

    const result = await answerMemoryQuestion({
      userId: "user-123",
      query: "Show me all photos of Ruchika",
    });

    expect(result.evidence).toHaveLength(12);
    expect(result.evidence.map((item) => item.mediaId)).toEqual(
      personPhotos.map((item) => item.mediaId),
    );
    expect(result.answer).toBe(
      "I found 12 photos associated with the person you asked about.",
    );
    expect(result.uncertainty).toBeNull();
    expect(mocks.toolInvoke).not.toHaveBeenCalled();
    expect(mocks.structuredInvoke).not.toHaveBeenCalled();
  });

  it("keeps semantic video questions on the normal retrieval path", async () => {
    await answerMemoryQuestion({
      userId: "user-123",
      query: "What happens in my video?",
    });

    expect(mocks.gallery).not.toHaveBeenCalled();
    expect(mocks.retrieve).toHaveBeenCalled();
    expect(mocks.structuredInvoke).toHaveBeenCalled();
  });

  it("uses the latest question directly when there is no conversation history", async () => {
    await answerMemoryQuestion({
      userId: "user-123",
      query: "Find my travel photos",
    });

    expect(mocks.retrieve).toHaveBeenCalledWith(expect.objectContaining({
      query: "Find my travel photos",
    }));
  });
});
