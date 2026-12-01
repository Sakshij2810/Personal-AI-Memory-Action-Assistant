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
