import { describe, expect, it } from "vitest";
import { rerankMemories } from "../services/ai/rag/reranking/memory-reranker.service.js";
import type { HybridMemorySearchResult } from "../services/ai/rag/retrieval/hybrid/memory-search.service.js";

const createResult = (
  mediaId: string,
  uploadedAt: string,
  ranks: HybridMemorySearchResult["ranks"],
): HybridMemorySearchResult => ({
  mediaId,
  filename: `${mediaId}.jpg`,
  mimeType: "image/jpeg",
  uploadedAt: new Date(uploadedAt),
  description: null,
  labels: [],
  score: 0,
  sources: [],
  ranks,
  documentMatches: [],
  audioMatches: [],
  videoMatches: [],
});

describe("Memory reranker", () => {
  it("ranks results using retrieval ranks and recency", () => {
    const results = [
      createResult("old", "2025-01-01T00:00:00Z", {
        semantic: 2,
      }),
      createResult("new", "2026-12-01T00:00:00Z", {
        semantic: 1,
      }),
    ];

    const reranked = rerankMemories(results);

    expect(reranked[0].mediaId).toBe("new");
    expect(reranked[0].score).toBeGreaterThan(reranked[1].score);
  });

  it("supports custom weights", () => {
    const results = [
      createResult("semantic", "2026-01-01T00:00:00Z", {
        semantic: 1,
      }),
      createResult("keyword", "2026-01-01T00:00:00Z", {
        keyword: 1,
      }),
    ];

    const reranked = rerankMemories(results, {
      semanticWeight: 0,
      keywordWeight: 1,
      structuredWeight: 0,
      recencyWeight: 0,
    });

    expect(reranked[0].mediaId).toBe("keyword");
  });

  it("returns an empty array for empty input", () => {
    expect(rerankMemories([])).toEqual([]);
  });

  it("rejects invalid weights", () => {
    expect(() => rerankMemories([], { semanticWeight: -1 })).toThrow(
      "Reranking weights",
    );
  });
});
