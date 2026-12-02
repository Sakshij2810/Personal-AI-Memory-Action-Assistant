// services/ai/memory-search.service.ts

import { generateQueryEmbedding } from "./embedding.service.js";

import {
  searchMemoriesByVector,
  type SemanticSearchResult,
} from "./embedding.repository.js";

export interface SemanticMemorySearchInput {
  userId: string;
  query: string;
  limit?: number;
  minSimilarity?: number;
}

export async function semanticMemorySearch(
  input: SemanticMemorySearchInput,
): Promise<SemanticSearchResult[]> {
  const query = input.query.trim();

  if (!query) {
    throw new Error("Search query cannot be empty.");
  }

  if (!input.userId) {
    throw new Error("userId is required for memory search.");
  }

  const queryEmbedding = await generateQueryEmbedding(query);

  return searchMemoriesByVector({
    userId: input.userId,
    embedding: queryEmbedding.values,
    limit: input.limit,
    minSimilarity: input.minSimilarity,
  });
}

import {
  searchMemoriesByKeyword,
  searchMemoriesByMetadata,
  type KeywordSearchResult,
  type StructuredSearchResult,
} from "./embedding.repository.js";
import { rerankMemories } from "./memory-reranker.service.js";

export interface HybridMemorySearchResult {
  mediaId: string;
  filename: string;
  mimeType: string;
  uploadedAt: Date;
  description: string | null;
  labels: unknown;
  score: number;
  sources: string[];
  ranks: {
    semantic?: number;
    keyword?: number;
    structured?: number;
  };
}

export function reciprocalRankFusion(
  semantic: SemanticSearchResult[],
  keyword: KeywordSearchResult[],
  structured: StructuredSearchResult[],
  k = 60,
): HybridMemorySearchResult[] {
  const merged = new Map<string, HybridMemorySearchResult>();

  const addResults = (
    results: Array<{
      mediaId: string;
      filename: string;
      mimeType: string;
      uploadedAt: Date;
      description?: string | null;
      content?: string | null;
      labels?: unknown;
    }>,
    source: "semantic" | "keyword" | "structured",
  ) => {
    results.forEach((item, index) => {
      const rank = index + 1;
      const existing = merged.get(item.mediaId);

      const result = existing ?? {
        mediaId: item.mediaId,
        filename: item.filename,
        mimeType: item.mimeType,
        uploadedAt: item.uploadedAt,
        description: item.description ?? item.content ?? null,
        labels: item.labels ?? null,
        score: 0,
        sources: [],
        ranks: {},
      };

      if (item.description) {
        result.description = item.description;
      } else if (!result.description && item.content) {
        result.description = item.content;
      }

      if (item.labels !== undefined && item.labels !== null) {
        result.labels = item.labels;
      }

      result.score += 1 / (k + rank);
      result.sources.push(source);
      result.ranks[source] = rank;

      merged.set(item.mediaId, result);
    });
  };

  addResults(semantic, "semantic");
  addResults(keyword, "keyword");
  addResults(structured, "structured");

  return [...merged.values()].sort((a, b) => b.score - a.score);
}

export interface HybridMemorySearchInput {
  userId: string;
  query: string;
  limit?: number;
  minSimilarity?: number;
  fromDate?: Date;
  toDate?: Date;
  mimeType?: string;
  filename?: string;
}

export async function hybridMemorySearch(
  input: HybridMemorySearchInput,
): Promise<HybridMemorySearchResult[]> {
  const query = input.query.trim();

  if (!query) {
    throw new Error("Search query cannot be empty.");
  }

  if (!input.userId) {
    throw new Error("userId is required for memory search.");
  }

  const limit = input.limit ?? 10;

  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new Error("Search limit must be between 1 and 50.");
  }

  const [queryEmbedding, keywordResults, structuredResults] = await Promise.all(
    [
      generateQueryEmbedding(query),
      searchMemoriesByKeyword({
        userId: input.userId,
        query,
        limit,
      }),
      searchMemoriesByMetadata({
        userId: input.userId,
        fromDate: input.fromDate,
        toDate: input.toDate,
        mimeType: input.mimeType,
        filename: input.filename,
        limit,
      }),
    ],
  );

  const semanticResults = await searchMemoriesByVector({
    userId: input.userId,
    embedding: queryEmbedding.values,
    limit,
    minSimilarity: input.minSimilarity,
  });

  const fusedResults = reciprocalRankFusion(
    semanticResults,
    keywordResults,
    structuredResults,
  );

  return rerankMemories(fusedResults).slice(0, limit);
}
