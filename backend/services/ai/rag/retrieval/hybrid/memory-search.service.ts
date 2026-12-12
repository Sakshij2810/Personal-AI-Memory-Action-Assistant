// services/ai/memory-search.service.ts

import { generateQueryEmbedding } from "../../embeddings/embedding.service.js";

import {
  searchMemoriesByVector,
  type SemanticSearchResult,
} from "../../vector-store/embedding.repository.js";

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
  searchMemoriesByPerson,
  type KeywordSearchResult,
  type StructuredSearchResult,
} from "../../vector-store/embedding.repository.js";

export interface HybridMemorySearchResult {
  mediaId: string;
  filename: string;
  mimeType: string;
  uploadedAt: Date;
  description: string | null;
  manualDescription: string | null;
  labels: unknown;
  score: number;
  sources: string[];
  ranks: {
    semantic?: number;
    keyword?: number;
    structured?: number;
  };
  documentMatches: Array<{
    pageNumber: number;
    content: string;
    startOffset: number;
    endOffset: number;
    similarity: number;
  }>;
  audioMatches: Array<{
    segmentIndex: number;
    transcript: string;
    startSeconds: number;
    endSeconds: number;
    similarity: number;
  }>;
  videoMatches: Array<{
    sceneId: string;
    sceneIndex: number;
    description: string;
    startSeconds: number;
    endSeconds: number;
    frameStorageKey: string | null;
    similarity: number;
  }>;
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
      manualDescription?: string | null;
      content?: string | null;
      labels?: unknown;
      sourceMetadata?: Record<string, unknown>;
      sourceType?: string;
      similarity?: number;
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
        manualDescription:
          item.manualDescription ??
          (item.sourceType === "manual_description" ? item.content ?? null : null),
        labels: item.labels ?? null,
        score: 0,
        sources: [],
        ranks: {},
        documentMatches: [],
        audioMatches: [],
        videoMatches: [],
      };

      if (item.description) {
        result.description = item.description;
      } else if (!result.description && item.content) {
        result.description = item.content;
      }

      if (item.manualDescription !== undefined && item.manualDescription !== null) {
        result.manualDescription = item.manualDescription;
      } else if (
        source === "semantic" &&
        item.sourceType === "manual_description" &&
        item.content
      ) {
        result.manualDescription = item.content;
      }

      if (item.labels !== undefined && item.labels !== null) {
        result.labels = item.labels;
      }

      if (source === "keyword") {
        const keywordItem = item as KeywordSearchResult;
        for (const match of keywordItem.audioMatches ?? []) {
          result.audioMatches.push({
            ...match,
            similarity: 0,
          });
        }
        for (const match of keywordItem.videoMatches ?? []) {
          result.videoMatches.push({
            ...match,
            similarity: 0,
          });
        }
      }

      if (source === "semantic" && item.sourceType === "audio_transcript") {
        const metadata = item.sourceMetadata ?? {};

        if (
          typeof metadata.segmentIndex === "number" &&
          typeof metadata.startSeconds === "number" &&
          typeof metadata.endSeconds === "number" &&
          item.content
        ) {
          result.audioMatches.push({
            segmentIndex: metadata.segmentIndex,
            transcript: item.content,
            startSeconds: metadata.startSeconds,
            endSeconds: metadata.endSeconds,
            similarity: item.similarity ?? 0,
          });
        }
      }

      if (source === "semantic" && item.sourceType === "video_scene") {
        const metadata = item.sourceMetadata ?? {};

        if (
          typeof metadata.sceneId === "string" &&
          typeof metadata.sceneIndex === "number" &&
          typeof metadata.startSeconds === "number" &&
          typeof metadata.endSeconds === "number" &&
          item.content
        ) {
          result.videoMatches.push({
            sceneId: metadata.sceneId,
            sceneIndex: metadata.sceneIndex,
            description: item.content,
            startSeconds: metadata.startSeconds,
            endSeconds: metadata.endSeconds,
            frameStorageKey:
              typeof metadata.frameStorageKey === "string"
                ? metadata.frameStorageKey
                : null,
            similarity: item.similarity ?? 0,
          });
        }
      }

      if (
        source === "semantic" &&
        item.sourceMetadata?.source === "document_pages"
      ) {
        const metadata = item.sourceMetadata;

        if (
          typeof metadata.pageNumber === "number" &&
          typeof metadata.startOffset === "number" &&
          typeof metadata.endOffset === "number" &&
          item.content
        ) {
          result.documentMatches.push({
            pageNumber: metadata.pageNumber,
            startOffset: metadata.startOffset,
            endOffset: metadata.endOffset,
            content: item.content,
            similarity: item.similarity ?? 0,
          });
        }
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

  return [...merged.values()]
    .map((result) => ({
      ...result,
      documentMatches: result.documentMatches.sort(
        (a, b) => b.similarity - a.similarity,
      ),
      audioMatches: result.audioMatches.sort(
        (a, b) => a.startSeconds - b.startSeconds,
      ),
      videoMatches: result.videoMatches.sort(
        (a, b) => a.startSeconds - b.startSeconds,
      ),
    }))
    .sort((a, b) => b.score - a.score);
}

export interface HybridMemorySearchInput {
  userId: string;
  query: string;
  personQuery?: string;
  limit?: number;
  minSimilarity?: number;
  fromDate?: Date;
  toDate?: Date;
  mimeType?: string;
  filename?: string;
  personId?: string;
}

export async function hybridMemorySearch(
  input: HybridMemorySearchInput,
): Promise<HybridMemorySearchResult[]> {
  const query = input.query.trim();

  if (!input.userId) {
    throw new Error("userId is required for memory search.");
  }

  const limit = input.limit ?? 10;

  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new Error("Search limit must be between 1 and 50.");
  }

  if (!query && !input.personId) {
    throw new Error("Search query cannot be empty.");
  }

  // A person-only query uses the person's confirmed face associations.
  // No text embedding or keyword query is necessary.
  if (!query && input.personId) {
    const personResults = await searchMemoriesByPerson({
      userId: input.userId,
      personId: input.personId,
      fromDate: input.fromDate,
      toDate: input.toDate,
      mimeType: input.mimeType,
      filename: input.filename,
      limit,
    });

    return personResults.map((item) => ({
      mediaId: item.mediaId,
      filename: item.filename,
      mimeType: item.mimeType,
      uploadedAt: item.uploadedAt,
      description: item.description,
      manualDescription: item.manualDescription,
      labels: item.labels,
      score: 0,
      sources: ["person"],
      ranks: {},
      documentMatches: [],
      audioMatches: [],
      videoMatches: [],
    }));
  }

  // Broaden candidates before strict person filtering to reduce false negatives.
  // Non-person searches retain their existing candidate limit.
  const candidateLimit = input.personId ? 50 : limit;

  const [queryEmbedding, keywordResults, structuredResults] = await Promise.all(
    [
      generateQueryEmbedding(query),
      searchMemoriesByKeyword({
        userId: input.userId,
        query,
        limit: candidateLimit,
        personId: input.personId,
      }),
      searchMemoriesByMetadata({
        userId: input.userId,
        fromDate: input.fromDate,
        toDate: input.toDate,
        mimeType: input.mimeType,
        filename: input.filename,
        limit: candidateLimit,
        personId: input.personId,
      }),
    ],
  );

  const semanticResults = await searchMemoriesByVector({
    userId: input.userId,
    embedding: queryEmbedding.values,
    limit: candidateLimit,
    minSimilarity: input.minSimilarity,
    personId: input.personId,
  });

  const hasMetadataFilters = Boolean(
    input.fromDate || input.toDate || input.mimeType || input.filename?.trim(),
  );

  const fusedResults = reciprocalRankFusion(
    semanticResults,
    keywordResults,
    hasMetadataFilters ? structuredResults : [],
  );

  const filteredResults = hasMetadataFilters
    ? (() => {
        const matchingMediaIds = new Set(
          structuredResults.map((result) => result.mediaId),
        );
        return fusedResults.filter((result) =>
          matchingMediaIds.has(result.mediaId),
        );
      })()
    : fusedResults;

  return filteredResults.slice(0, limit);
}
