import type { HybridMemorySearchResult } from "../retrieval/hybrid/memory-search.service.js";

export interface RerankOptions {
  semanticWeight?: number;
  keywordWeight?: number;
  structuredWeight?: number;
  recencyWeight?: number;
}

const DEFAULT_WEIGHTS = {
  semantic: 0.4,
  keyword: 0.3,
  structured: 0.2,
  recency: 0.1,
};

function normalizeRank(rank?: number): number {
  if (rank === undefined || !Number.isFinite(rank) || rank < 1) {
    return 0;
  }

  return 1 / Math.log2(rank + 1);
}

function normalizeRecency(
  timestamp: number,
  oldest: number,
  newest: number,
): number {
  if (newest <= oldest) return 1;
  return (timestamp - oldest) / (newest - oldest);
}

export function rerankMemories(
  results: HybridMemorySearchResult[],
  options: RerankOptions = {},
): HybridMemorySearchResult[] {
  const weights = {
    semantic: options.semanticWeight ?? DEFAULT_WEIGHTS.semantic,
    keyword: options.keywordWeight ?? DEFAULT_WEIGHTS.keyword,
    structured: options.structuredWeight ?? DEFAULT_WEIGHTS.structured,
    recency: options.recencyWeight ?? DEFAULT_WEIGHTS.recency,
  };

  const values = Object.values(weights);

  if (
    values.some((weight) => !Number.isFinite(weight) || weight < 0) ||
    values.reduce((sum, weight) => sum + weight, 0) <= 0
  ) {
    throw new Error(
      "Reranking weights must be finite, non-negative, and non-zero.",
    );
  }

  if (results.length === 0) return [];

  const timestamps = results.map((item) => item.uploadedAt.getTime());

  if (timestamps.some((timestamp) => !Number.isFinite(timestamp))) {
    throw new Error("Reranking requires valid upload timestamps.");
  }

  const oldest = Math.min(...timestamps);
  const newest = Math.max(...timestamps);
  const totalWeight = values.reduce((sum, weight) => sum + weight, 0);

  return results
    .map((item) => {
      const semantic = normalizeRank(item.ranks.semantic);
      const keyword = normalizeRank(item.ranks.keyword);
      const structured = normalizeRank(item.ranks.structured);

      const recency = normalizeRecency(
        item.uploadedAt.getTime(),
        oldest,
        newest,
      );

      const score =
        (semantic * weights.semantic +
          keyword * weights.keyword +
          structured * weights.structured +
          recency * weights.recency) /
        totalWeight;

      return { ...item, score };
    })
    .sort((a, b) => b.score - a.score);
}
