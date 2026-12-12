import { beforeEach, describe, expect, it, vi } from "vitest";

const { query, getDocumentPages, getDocumentExtractedFields, retrieveMemoriesWithGraph } =
  vi.hoisted(() => ({
    query: vi.fn(),
    getDocumentPages: vi.fn(),
    getDocumentExtractedFields: vi.fn(),
    retrieveMemoriesWithGraph: vi.fn(),
  }));

vi.mock("../config/db.js", () => ({
  default: { query },
}));

vi.mock("../services/documents/document.repository.js", () => ({
  getDocumentPages,
  getDocumentExtractedFields,
}));

vi.mock("../services/ai/orchestration/graphs/memory-retrieval.graph.js", () => ({
  retrieveMemoriesWithGraph,
}));

import { createMemoryTools } from "../services/ai/tools/memory/memory-tools.service.js";

const USER_ID = "user-a";
const MEDIA_ID = "11111111-1111-4111-8111-111111111111";

async function invokeDetails(mediaId: string): Promise<string> {
  const detailsTool = createMemoryTools(USER_ID)[1];
  const invoke = detailsTool.invoke as (
    input: { mediaId: string },
  ) => Promise<string>;

  return invoke.call(detailsTool, { mediaId });
}

function mediaRow(mimeType: string) {
  return {
    mediaId: MEDIA_ID,
    filename: "memory-file",
    mimeType,
    uploadedAt: new Date("2026-12-01T10:00:00Z"),
    description: "Test memory",
    labels: [],
  };
}


describe("search_memories graph integration", () => {
  beforeEach(() => {
    retrieveMemoriesWithGraph.mockReset();
  });

  it("routes searches through the retrieval graph with authenticated user context", async () => {
    retrieveMemoriesWithGraph.mockResolvedValue([]);

    const searchTool = createMemoryTools(USER_ID)[0];
    const invoke = searchTool.invoke as (
      input: { query: string; limit: number },
    ) => Promise<string>;

    const result = await invoke.call(searchTool, {
      query: "photos of Mom",
      limit: 5,
    });

    expect(result).toBe("[]");
    expect(retrieveMemoriesWithGraph).toHaveBeenCalledWith({
      userId: USER_ID,
      query: "photos of Mom",
      limit: 5,
    });
  });
});

describe("get_media_details audio and video support", () => {
  beforeEach(() => {
    query.mockReset();
    getDocumentPages.mockReset();
    getDocumentExtractedFields.mockReset();
    retrieveMemoriesWithGraph.mockReset();
  });

  it("requires an authenticated user", () => {
    expect(() => createMemoryTools("")).toThrow(
      "Authenticated userId is required.",
    );
  });

  it("returns ordered timestamped audio transcript segments", async () => {
    query
      .mockResolvedValueOnce({ rows: [mediaRow("audio/mpeg")] })
      .mockResolvedValueOnce({
        rows: [
          {
            segmentIndex: 0,
            startSeconds: "0.000",
            endSeconds: "3.200",
            transcript: "First sentence.",
          },
          {
            segmentIndex: 1,
            startSeconds: "3.200",
            endSeconds: "6.500",
            transcript: "Second sentence.",
          },
        ],
      });

    const result = JSON.parse(
      await invokeDetails(MEDIA_ID),
    );

    expect(result.found).toBe(true);
    expect(result.transcriptSegmentCount).toBe(2);
    expect(result.transcriptSegments.map(
      (segment: { segmentIndex: number }) => segment.segmentIndex,
    )).toEqual([0, 1]);
    expect(query.mock.calls[1][0]).toContain(
      "FROM audio_transcript_segments",
    );
    expect(query.mock.calls[1][0]).toContain("user_id = $2");
    expect(query.mock.calls[1][1]).toEqual([MEDIA_ID, USER_ID]);
  });

  it("returns ordered video scenes with timestamps and frame references", async () => {
    query
      .mockResolvedValueOnce({ rows: [mediaRow("video/mp4")] })
      .mockResolvedValueOnce({
        rows: [
          {
            sceneIndex: 0,
            startSeconds: "0.000",
            endSeconds: "10.000",
            description: "A mountain landscape.",
            frameStorageKey: "video-1/frame-0.jpg",
          },
          {
            sceneIndex: 1,
            startSeconds: "10.000",
            endSeconds: "20.000",
            description: "A person walking.",
            frameStorageKey: "video-1/frame-1.jpg",
          },
        ],
      });

    const result = JSON.parse(
      await invokeDetails(MEDIA_ID),
    );

    expect(result.found).toBe(true);
    expect(result.sceneCount).toBe(2);
    expect(result.scenes[0].startSeconds).toBe("0.000");
    expect(result.scenes[1].frameStorageKey).toBe(
      "video-1/frame-1.jpg",
    );
    expect(query.mock.calls[1][0]).toContain("FROM video_scenes");
    expect(query.mock.calls[1][0]).toContain("user_id = $2");
    expect(query.mock.calls[1][1]).toEqual([MEDIA_ID, USER_ID]);
  });

  it("returns an empty transcript when no audio segments exist", async () => {
    query
      .mockResolvedValueOnce({ rows: [mediaRow("audio/mpeg")] })
      .mockResolvedValueOnce({ rows: [] });

    const result = JSON.parse(
      await invokeDetails(MEDIA_ID),
    );

    expect(result.transcriptSegments).toEqual([]);
    expect(result.transcriptSegmentCount).toBe(0);
  });

  it("does not expose media belonging to another user", async () => {
    query.mockResolvedValueOnce({ rows: [] });

    const result = JSON.parse(
      await invokeDetails(MEDIA_ID),
    );

    expect(result).toEqual({
      found: false,
      message: "Memory not found.",
    });
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][1]).toEqual([MEDIA_ID, USER_ID]);
  });

  it("preserves document pages and extracted fields", async () => {
    query.mockResolvedValueOnce({
      rows: [mediaRow("application/pdf")],
    });

    getDocumentPages.mockResolvedValue([
      {
        pageNumber: 1,
        text: "Invoice document text",
        characterCount: 22,
        extractionMethod: "pdf_text",
      },
    ]);

    getDocumentExtractedFields.mockResolvedValue([
      {
        fieldKey: "invoice_number",
        fieldValue: "INV-001",
        normalizedValue: null,
        pageNumber: 1,
        confidence: 0.95,
        evidence: "Invoice INV-001",
      },
    ]);

    const result = JSON.parse(
      await invokeDetails(MEDIA_ID),
    );

    expect(result.pages).toHaveLength(1);
    expect(result.pages[0].text).toBe("Invoice document text");
    expect(result.extractedFields[0].key).toBe("invoice_number");
    expect(result.extractedFields[0].value).toBe("INV-001");
    expect(getDocumentPages).toHaveBeenCalledWith({
      mediaId: MEDIA_ID,
      userId: USER_ID,
    });
    expect(getDocumentExtractedFields).toHaveBeenCalledWith({
      mediaId: MEDIA_ID,
      userId: USER_ID,
    });
  });
});
