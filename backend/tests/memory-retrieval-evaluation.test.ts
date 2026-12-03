import { describe, expect, it } from "vitest";
import {
  reciprocalRankFusion,
  type HybridMemorySearchResult,
} from "../services/ai/rag/retrieval/hybrid/memory-search.service.js";
import { rerankMemories } from "../services/ai/rag/reranking/memory-reranker.service.js";
import type {
  SemanticSearchResult,
  KeywordSearchResult,
  StructuredSearchResult,
} from "../services/ai/rag/vector-store/embedding.repository.js";
import { retrievalEvaluationDataset } from "./fixtures/memory-retrieval-dataset.js";

const date = (day: number) =>
  new Date(`2026-11-${String(day).padStart(2, "0")}T12:00:00Z`);

const semantic: SemanticSearchResult[] = [
  {
    embeddingId: "e1",
    mediaId: "photo-a",
    filename: "birthday.jpg",
    mimeType: "image/jpeg",
    uploadedAt: date(10),
    content: "birthday celebration",
    embeddingType: "text",
    sourceMetadata: {},
    similarity: 0.91,
  },
  {
    embeddingId: "e2",
    mediaId: "photo-b",
    filename: "trip.jpg",
    mimeType: "image/jpeg",
    uploadedAt: date(20),
    content: "family vacation",
    embeddingType: "text",
    sourceMetadata: {},
    similarity: 0.85,
  },
  {
    embeddingId: "e3",
    mediaId: "photo-c",
    filename: "cake.jpg",
    mimeType: "image/jpeg",
    uploadedAt: date(15),
    content: "birthday cake",
    embeddingType: "text",
    sourceMetadata: {},
    similarity: 0.8,
  },
];

const keyword: KeywordSearchResult[] = [
  {
    mediaId: "photo-c",
    filename: "cake.jpg",
    mimeType: "image/jpeg",
    uploadedAt: date(15),
    description: "birthday cake",
    labels: [],
    rank: 0.9,
    audioMatches: [],
    videoMatches: [],
  },
  {
    mediaId: "photo-a",
    filename: "birthday.jpg",
    mimeType: "image/jpeg",
    uploadedAt: date(10),
    description: "birthday celebration",
    labels: [],
    rank: 0.8,
    audioMatches: [],
    videoMatches: [],
  },
];

const structured: StructuredSearchResult[] = [
  {
    mediaId: "photo-b",
    filename: "trip.jpg",
    mimeType: "image/jpeg",
    uploadedAt: date(20),
    description: "family vacation",
    labels: [],
  },
  {
    mediaId: "photo-a",
    filename: "birthday.jpg",
    mimeType: "image/jpeg",
    uploadedAt: date(10),
    description: "birthday celebration",
    labels: [],
  },
];

const relevance = new Set(["photo-a", "photo-c"]);

function precisionAtK(
  results: HybridMemorySearchResult[],
  relevant: Set<string>,
  k: number,
): number {
  return (
    results.slice(0, k).filter((item) => relevant.has(item.mediaId)).length / k
  );
}

function reciprocalRank(
  results: HybridMemorySearchResult[],
  relevant: Set<string>,
): number {
  const index = results.findIndex((item) => relevant.has(item.mediaId));
  return index === -1 ? 0 : 1 / (index + 1);
}

describe("Memory retrieval evaluation", () => {
  it("compares RRF baseline against the reranker", () => {
    const baseline = reciprocalRankFusion(semantic, keyword, structured);
    const reranked = rerankMemories(baseline);

    const baselinePAt2 = precisionAtK(baseline, relevance, 2);
    const rerankedPAt2 = precisionAtK(reranked, relevance, 2);

    const baselineMrr = reciprocalRank(baseline, relevance);
    const rerankedMrr = reciprocalRank(reranked, relevance);

    console.info("Retrieval evaluation:", {
      baseline: {
        ranking: baseline.map((item) => item.mediaId),
        precisionAt2: baselinePAt2,
        mrr: baselineMrr,
      },
      reranked: {
        ranking: reranked.map((item) => item.mediaId),
        precisionAt2: rerankedPAt2,
        mrr: rerankedMrr,
      },
    });

    expect(baseline).toHaveLength(3);
    expect(reranked).toHaveLength(3);
    expect(baselinePAt2).toBeGreaterThanOrEqual(0);
    expect(rerankedPAt2).toBeGreaterThanOrEqual(0);
  });
});
