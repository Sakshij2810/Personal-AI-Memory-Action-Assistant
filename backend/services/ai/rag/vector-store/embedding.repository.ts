// backend/services/ai/embedding.repository.ts

import pool from "../../../../config/db.js";
import type { GeneratedEmbedding } from "../embeddings/embedding.service.js";

export type EmbeddingType = "text" | "image";

export async function saveMemoryEmbedding(input: {
  userId: string;
  mediaId: string;
  type: EmbeddingType;
  content: string | null;
  embedding: GeneratedEmbedding;
}): Promise<void> {
  const { userId, mediaId, type, content, embedding } = input;

  await pool.query(
    `
    INSERT INTO memory_embeddings (
      user_id,
      media_file_id,
      embedding_type,
      chunk_index,
      content,
      source_metadata,
      embedding,
      provider,
      model,
      dimensions,
      content_hash,
      status,
      embedded_at,
      updated_at
    )
    VALUES (
      $1, $2, $3, 0, $4, $5::jsonb,
      $6::vector, $7, $8, $9, $10,
      'completed', NOW(), NOW()
    )
    ON CONFLICT (
      media_file_id,
      embedding_type,
      chunk_index,
      provider,
      model
    )
    DO UPDATE SET
      user_id = EXCLUDED.user_id,
      content = EXCLUDED.content,
      source_metadata = EXCLUDED.source_metadata,
      embedding = EXCLUDED.embedding,
      dimensions = EXCLUDED.dimensions,
      content_hash = EXCLUDED.content_hash,
      status = 'completed',
      attempt_count = memory_embeddings.attempt_count + 1,
      error_message = NULL,
      embedded_at = NOW(),
      updated_at = NOW()
    WHERE memory_embeddings.content_hash
      IS DISTINCT FROM EXCLUDED.content_hash
       OR memory_embeddings.status <> 'completed';
    `,
    [
      userId,
      mediaId,
      type,
      content,
      JSON.stringify({
        source:
          type === "text"
            ? "media_analysis.description"
            : "media_files.original",
      }),
      `[${embedding.values.join(",")}]`,
      embedding.provider,
      embedding.model,
      embedding.dimensions,
      embedding.contentHash,
    ],
  );
}

export async function findMediaNeedingEmbeddings(): Promise<
  Array<{ id: string; user_id: string }>
> {
  const result = await pool.query<{ id: string; user_id: string }>(
    `
    SELECT media.id, media.user_id
    FROM media_files media
    INNER JOIN media_analysis analysis
      ON analysis.media_file_id = media.id
    LEFT JOIN memory_embeddings text_embedding
      ON text_embedding.media_file_id = media.id
     AND text_embedding.embedding_type = 'text'
     AND text_embedding.status = 'completed'
    LEFT JOIN memory_embeddings image_embedding
      ON image_embedding.media_file_id = media.id
     AND image_embedding.embedding_type = 'image'
     AND image_embedding.status = 'completed'
    WHERE analysis.status = 'completed'
      AND (
        (
          NULLIF(BTRIM(analysis.description), '') IS NOT NULL
          AND text_embedding.id IS NULL
        )
        OR image_embedding.id IS NULL
      )
    ORDER BY media.uploaded_at ASC
    `,
  );

  return result.rows;
}

export interface SemanticSearchResult {
  embeddingId: string;
  mediaId: string;
  filename: string;
  mimeType: string;
  uploadedAt: Date;
  content: string | null;
  description?: string | null;
  labels?: unknown;
  embeddingType: EmbeddingType;
  sourceMetadata: Record<string, unknown>;
  similarity: number;
}

export async function searchMemoriesByVector(input: {
  userId: string;
  embedding: number[];
  limit?: number;
  minSimilarity?: number;
}): Promise<SemanticSearchResult[]> {
  const { userId, embedding, limit = 10, minSimilarity = 0.35 } = input;

  if (!userId) {
    throw new Error("userId is required for memory search.");
  }

  if (embedding.length !== 768 || !embedding.every(Number.isFinite)) {
    throw new Error("A valid 768-dimensional query embedding is required.");
  }

  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new Error("Search limit must be between 1 and 50.");
  }

  if (
    !Number.isFinite(minSimilarity) ||
    minSimilarity < -1 ||
    minSimilarity > 1
  ) {
    throw new Error("minSimilarity must be between -1 and 1.");
  }

  const vector = `[${embedding.join(",")}]`;

  const result = await pool.query<{
    embedding_id: string;
    media_id: string;
    filename: string;
    mime_type: string;
    uploaded_at: Date;
    content: string | null;
    description: string | null;
    labels: unknown;
    embedding_type: EmbeddingType;
    source_metadata: Record<string, unknown>;
    similarity: number;
  }>(
    `
    SELECT
      memory.id AS embedding_id,
      media.id AS media_id,
      media.filename,
      media.mime_type,
      media.uploaded_at,
      memory.content,
      analysis.description,
      analysis.labels,
      memory.embedding_type,
      memory.source_metadata,
      1 - (memory.embedding <=> $2::vector) AS similarity
    FROM memory_embeddings memory
    INNER JOIN media_files media
      ON media.id = memory.media_file_id
     AND media.user_id = memory.user_id
    LEFT JOIN media_analysis analysis
      ON analysis.media_file_id = media.id
     AND analysis.status = 'completed'
    WHERE memory.user_id = $1
      AND memory.status = 'completed'
      AND memory.embedding IS NOT NULL
      AND memory.model = 'gemini-embedding-2'
      AND 1 - (memory.embedding <=> $2::vector) >= $3
    ORDER BY memory.embedding <=> $2::vector
    LIMIT $4
    `,
    [userId, vector, minSimilarity, limit],
  );

  return result.rows.map((row) => ({
    embeddingId: row.embedding_id,
    mediaId: row.media_id,
    filename: row.filename,
    mimeType: row.mime_type,
    uploadedAt: row.uploaded_at,
    content: row.content,
    description: row.description,
    labels: row.labels,
    embeddingType: row.embedding_type,
    sourceMetadata: row.source_metadata,
    similarity: Number(row.similarity),
  }));
}

export interface KeywordSearchResult {
  mediaId: string;
  filename: string;
  mimeType: string;
  uploadedAt: Date;
  description: string | null;
  labels: unknown;
  rank: number;
}

export async function searchMemoriesByKeyword(input: {
  userId: string;
  query: string;
  limit?: number;
}): Promise<KeywordSearchResult[]> {
  const { userId, query, limit = 10 } = input;

  if (!userId) {
    throw new Error("userId is required for memory search.");
  }

  const normalizedQuery = query.trim();

  if (!normalizedQuery) {
    throw new Error("Keyword search query cannot be empty.");
  }

  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new Error("Search limit must be between 1 and 50.");
  }

  const result = await pool.query<{
    media_id: string;
    filename: string;
    mime_type: string;
    uploaded_at: Date;
    description: string | null;
    labels: unknown;
    rank: number;
  }>(
    `
    WITH search_query AS (
      SELECT websearch_to_tsquery('english', $2) AS query
    )
    SELECT
      media.id AS media_id,
      media.filename,
      media.mime_type,
      media.uploaded_at,
      analysis.description,
      analysis.labels,
      ts_rank_cd(
        setweight(
          to_tsvector('english', COALESCE(analysis.description, '')),
          'A'
        ) ||
        setweight(
          to_tsvector('english', COALESCE(analysis.labels::text, '')),
          'B'
        ),
        search_query.query
      ) AS rank
    FROM media_files media
    INNER JOIN media_analysis analysis
      ON analysis.media_file_id = media.id
    CROSS JOIN search_query
    WHERE media.user_id = $1
      AND analysis.status = 'completed'
      AND search_query.query <> ''::tsquery
      AND (
        setweight(
          to_tsvector('english', COALESCE(analysis.description, '')),
          'A'
        ) ||
        setweight(
          to_tsvector('english', COALESCE(analysis.labels::text, '')),
          'B'
        )
      ) @@ search_query.query
    ORDER BY rank DESC, media.uploaded_at DESC
    LIMIT $3
    `,
    [userId, normalizedQuery, limit],
  );

  return result.rows.map((row) => ({
    mediaId: row.media_id,
    filename: row.filename,
    mimeType: row.mime_type,
    uploadedAt: row.uploaded_at,
    description: row.description,
    labels: row.labels,
    rank: Number(row.rank),
  }));
}

export interface StructuredMemoryFilters {
  userId: string;
  fromDate?: Date;
  toDate?: Date;
  mimeType?: string;
  filename?: string;
  limit?: number;
}

export interface StructuredSearchResult {
  mediaId: string;
  filename: string;
  mimeType: string;
  uploadedAt: Date;
  description: string | null;
  labels: unknown;
}

export async function searchMemoriesByMetadata(
  filters: StructuredMemoryFilters,
): Promise<StructuredSearchResult[]> {
  const { userId, fromDate, toDate, mimeType, filename, limit = 10 } = filters;

  if (!userId) {
    throw new Error("userId is required for memory search.");
  }

  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new Error("Search limit must be between 1 and 50.");
  }

  if (fromDate && Number.isNaN(fromDate.getTime())) {
    throw new Error("Invalid fromDate.");
  }

  if (toDate && Number.isNaN(toDate.getTime())) {
    throw new Error("Invalid toDate.");
  }

  if (fromDate && toDate && fromDate > toDate) {
    throw new Error("fromDate cannot be later than toDate.");
  }

  const result = await pool.query<{
    media_id: string;
    filename: string;
    mime_type: string;
    uploaded_at: Date;
    description: string | null;
    labels: unknown;
  }>(
    `
    SELECT
      media.id AS media_id,
      media.filename,
      media.mime_type,
      media.uploaded_at,
      analysis.description,
      analysis.labels
    FROM media_files media
    LEFT JOIN media_analysis analysis
      ON analysis.media_file_id = media.id
      AND analysis.status = 'completed'
    WHERE media.user_id = $1
      AND ($2::timestamptz IS NULL OR media.uploaded_at >= $2)
      AND ($3::timestamptz IS NULL OR media.uploaded_at <= $3)
      AND ($4::text IS NULL OR media.mime_type = $4)
      AND (
        $5::text IS NULL
        OR media.filename ILIKE '%' || $5 || '%'
      )
    ORDER BY media.uploaded_at DESC
    LIMIT $6
    `,
    [
      userId,
      fromDate ?? null,
      toDate ?? null,
      mimeType?.trim() || null,
      filename?.trim() || null,
      limit,
    ],
  );

  return result.rows.map((row) => ({
    mediaId: row.media_id,
    filename: row.filename,
    mimeType: row.mime_type,
    uploadedAt: row.uploaded_at,
    description: row.description,
    labels: row.labels,
  }));
}

export interface DocumentChunkEmbeddingInput {
  chunkIndex: number;
  pageNumber: number;
  content: string;
  startOffset: number;
  endOffset: number;
  embedding: GeneratedEmbedding;
}

export async function saveDocumentChunkEmbeddings(input: {
  userId: string;
  mediaId: string;
  chunks: DocumentChunkEmbeddingInput[];
}): Promise<void> {
  const { userId, mediaId, chunks } = input;

  if (!userId || !mediaId) {
    throw new Error("userId and mediaId are required.");
  }

  const indexes = new Set<number>();

  for (const chunk of chunks) {
    if (
      !Number.isInteger(chunk.chunkIndex) ||
      chunk.chunkIndex < 0 ||
      indexes.has(chunk.chunkIndex) ||
      !Number.isInteger(chunk.pageNumber) ||
      chunk.pageNumber < 1 ||
      !chunk.content.trim() ||
      chunk.startOffset < 0 ||
      chunk.endOffset <= chunk.startOffset ||
      chunk.embedding.values.length !== 768 ||
      !chunk.embedding.values.every(Number.isFinite)
    ) {
      throw new Error("Invalid document chunk embedding input.");
    }

    indexes.add(chunk.chunkIndex);
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const media = await client.query(
      `SELECT id FROM media_files WHERE id = $1 AND user_id = $2 FOR UPDATE`,
      [mediaId, userId],
    );

    if (media.rowCount !== 1) {
      throw new Error("Document not found or access denied.");
    }

    for (const chunk of chunks) {
      const { embedding } = chunk;

      await client.query(
        `
        INSERT INTO memory_embeddings (
          user_id, media_file_id, embedding_type, chunk_index,
          content, source_metadata, embedding, provider, model,
          dimensions, content_hash, status, embedded_at, updated_at
        )
        VALUES (
          $1, $2, 'text', $3, $4, $5::jsonb, $6::vector,
          $7, $8, $9, $10, 'completed', NOW(), NOW()
        )
        ON CONFLICT (
          media_file_id, embedding_type, chunk_index, provider, model
        )
        DO UPDATE SET
          user_id = EXCLUDED.user_id,
          content = EXCLUDED.content,
          source_metadata = EXCLUDED.source_metadata,
          embedding = EXCLUDED.embedding,
          dimensions = EXCLUDED.dimensions,
          content_hash = EXCLUDED.content_hash,
          status = 'completed',
          error_message = NULL,
          embedded_at = NOW(),
          updated_at = NOW()
        WHERE memory_embeddings.content_hash
          IS DISTINCT FROM EXCLUDED.content_hash
           OR memory_embeddings.status <> 'completed'
        `,
        [
          userId,
          mediaId,
          chunk.chunkIndex,
          chunk.content,
          JSON.stringify({
            source: "document_pages",
            pageNumber: chunk.pageNumber,
            startOffset: chunk.startOffset,
            endOffset: chunk.endOffset,
          }),
          `[${embedding.values.join(",")}]`,
          embedding.provider,
          embedding.model,
          embedding.dimensions,
          embedding.contentHash,
        ],
      );
    }

    await client.query(
      `
      DELETE FROM memory_embeddings
      WHERE media_file_id = $1
        AND user_id = $2
        AND embedding_type = 'text'
        AND source_metadata->>'source' = 'document_pages'
        AND NOT (chunk_index = ANY($3::integer[]))
      `,
      [mediaId, userId, chunks.map((chunk) => chunk.chunkIndex)],
    );

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
