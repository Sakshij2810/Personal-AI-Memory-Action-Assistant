// backend/services/ai/embedding.repository.ts

import pool from "../../../../config/db.js";
import type { GeneratedEmbedding } from "../embeddings/embedding.service.js";

export type EmbeddingType = "text" | "image";
export type EmbeddingSourceType =
  | "media_description"
  | "manual_description"
  | "media_image"
  | "document_pages"
  | "audio_transcript"
  | "video_scene";

export async function saveMemoryEmbedding(input: {
  userId: string;
  mediaId: string;
  type: EmbeddingType;
  content: string | null;
  embedding: GeneratedEmbedding;
  sourceType?: EmbeddingSourceType;
  chunkIndex?: number;
  sourceMetadata?: Record<string, unknown>;
}): Promise<void> {
  const {
    userId,
    mediaId,
    type,
    content,
    embedding,
    chunkIndex = 0,
  } = input;

  const sourceType =
    input.sourceType ?? (type === "image" ? "media_image" : "media_description");

  if (!userId || !mediaId) {
    throw new Error("userId and mediaId are required.");
  }

  if (!Number.isInteger(chunkIndex) || chunkIndex < 0) {
    throw new Error("Embedding chunkIndex must be a non-negative integer.");
  }

  if (
    embedding.values.length !== 768 ||
    !embedding.values.every(Number.isFinite) ||
    embedding.dimensions !== 768
  ) {
    throw new Error("A valid 768-dimensional embedding is required.");
  }

  if (type === "text" && !content?.trim()) {
    throw new Error("Text embeddings require non-empty content.");
  }

  const defaultSource =
    sourceType === "media_image"
      ? "media_files.original"
      : sourceType === "manual_description"
        ? "media_files.manual_description"
        : sourceType === "document_pages"
          ? "document_pages"
        : sourceType === "audio_transcript"
          ? "audio_transcript_segments"
          : sourceType === "video_scene"
            ? "video_scenes"
            : "media_analysis.description";

  await pool.query(
    `
    INSERT INTO memory_embeddings (
      user_id, media_file_id, source_type, embedding_type, chunk_index,
      content, source_metadata, embedding, provider, model,
      dimensions, content_hash, status, embedded_at, updated_at
    )
    SELECT
      $1, $2, $3, $4, $5, $6, $7::jsonb, $8::vector,
      $9, $10, $11, $12, 'completed', NOW(), NOW()
    FROM media_files media
    WHERE media.id = $2
      AND media.user_id = $1
      AND (
        $3::varchar <> 'manual_description'
        OR media.manual_description = $6
      )
    FOR SHARE
    ON CONFLICT (
      media_file_id, source_type, embedding_type, chunk_index, provider, model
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
       OR memory_embeddings.status <> 'completed'
    `,
    [
      userId,
      mediaId,
      sourceType,
      type,
      chunkIndex,
      content?.trim() ?? null,
      JSON.stringify({
        source: defaultSource,
        ...(input.sourceMetadata ?? {}),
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
  Array<{ id: string; user_id: string; manual_description: string | null }>
> {
  const result = await pool.query<{
    id: string;
    user_id: string;
    manual_description: string | null;
  }>(
    `
    SELECT DISTINCT
      candidates.id,
      candidates.user_id,
      media.manual_description
    FROM (
      SELECT media.id, media.user_id
      FROM media_files media
      INNER JOIN media_analysis analysis
        ON analysis.media_file_id = media.id
      LEFT JOIN memory_embeddings text_embedding
        ON text_embedding.media_file_id = media.id
       AND text_embedding.source_type = 'media_description'
       AND text_embedding.status = 'completed'
      LEFT JOIN memory_embeddings image_embedding
        ON image_embedding.media_file_id = media.id
       AND image_embedding.source_type = 'media_image'
       AND image_embedding.status = 'completed'
      WHERE analysis.status = 'completed'
        AND (
          (
            NULLIF(BTRIM(analysis.description), '') IS NOT NULL
            AND text_embedding.id IS NULL
          )
          OR image_embedding.id IS NULL
        )

      UNION

      SELECT media.id, media.user_id
      FROM media_files media
      LEFT JOIN memory_embeddings manual_embedding
        ON manual_embedding.media_file_id = media.id
       AND manual_embedding.user_id = media.user_id
       AND manual_embedding.source_type = 'manual_description'
       AND manual_embedding.status = 'completed'
      WHERE NULLIF(BTRIM(media.manual_description), '') IS NOT NULL
        AND manual_embedding.id IS NULL

      UNION

      SELECT media.id, media.user_id
      FROM media_files media
      INNER JOIN audio_transcript_segments segment
        ON segment.media_file_id = media.id
       AND segment.user_id = media.user_id
      LEFT JOIN memory_embeddings embedding
        ON embedding.media_file_id = media.id
       AND embedding.user_id = media.user_id
       AND embedding.source_type = 'audio_transcript'
       AND embedding.chunk_index = segment.segment_index
       AND embedding.status = 'completed'
      WHERE media.audio_processing_status = 'completed'
        AND embedding.id IS NULL

      UNION

      SELECT media.id, media.user_id
      FROM media_files media
      INNER JOIN video_scenes scene
        ON scene.media_file_id = media.id
       AND scene.user_id = media.user_id
      LEFT JOIN memory_embeddings embedding
        ON embedding.media_file_id = media.id
       AND embedding.user_id = media.user_id
       AND embedding.source_type = 'video_scene'
       AND embedding.chunk_index = scene.scene_index
       AND embedding.status = 'completed'
      WHERE media.video_processing_status = 'completed'
        AND embedding.id IS NULL
    ) candidates
    INNER JOIN media_files media
      ON media.id = candidates.id
     AND media.user_id = candidates.user_id
    ORDER BY candidates.id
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
  manualDescription?: string | null;
  labels?: unknown;
  embeddingType: EmbeddingType;
  sourceType?: EmbeddingSourceType;
  sourceMetadata: Record<string, unknown>;
  similarity: number;
}

export async function searchMemoriesByVector(input: {
  userId: string;
  embedding: number[];
  limit?: number;
  minSimilarity?: number;
  personId?: string;
}): Promise<SemanticSearchResult[]> {
  const {
    userId,
    embedding,
    limit = 10,
    minSimilarity = 0.35,
    personId,
  } = input;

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
    manual_description: string | null;
    labels: unknown;
    embedding_type: EmbeddingType;
    source_type: EmbeddingSourceType;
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
      media.manual_description,
      analysis.labels,
      memory.embedding_type,
      memory.source_type,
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
      AND (
        $5::uuid IS NULL OR EXISTS (
          SELECT 1
          FROM person_faces person_face
          INNER JOIN detected_faces face
            ON face.id = person_face.face_id
          INNER JOIN people person
            ON person.id = person_face.person_id
          WHERE person.id = $5::uuid
            AND person.user_id = media.user_id
            AND face.media_file_id = media.id
        )
      )
    ORDER BY memory.embedding <=> $2::vector
    LIMIT $4
    `,
    [userId, vector, minSimilarity, limit, personId ?? null],
  );

  return result.rows.map((row) => ({
    embeddingId: row.embedding_id,
    mediaId: row.media_id,
    filename: row.filename,
    mimeType: row.mime_type,
    uploadedAt: row.uploaded_at,
    content: row.content,
    description: row.description,
    manualDescription: row.manual_description,
    labels: row.labels,
    embeddingType: row.embedding_type,
    sourceType: row.source_type,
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
  manualDescription: string | null;
  labels: unknown;
  rank: number;
  audioMatches: Array<{
    segmentIndex: number;
    transcript: string;
    startSeconds: number;
    endSeconds: number;
  }>;
  videoMatches: Array<{
    sceneId: string;
    sceneIndex: number;
    description: string;
    startSeconds: number;
    endSeconds: number;
    frameStorageKey: string | null;
  }>;
}

export async function searchMemoriesByKeyword(input: {
  userId: string;
  query: string;
  limit?: number;
  personId?: string;
}): Promise<KeywordSearchResult[]> {
  const { userId, query, limit = 10, personId } = input;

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
    manual_description: string | null;
    labels: unknown;
    rank: number;
    audio_matches: KeywordSearchResult["audioMatches"];
    video_matches: KeywordSearchResult["videoMatches"];
  }>(
    `
    WITH search_query AS (
      SELECT websearch_to_tsquery('english', $2) AS query
    ),
    source_matches AS (
      SELECT
        media.id AS media_id,
        ts_rank_cd(
          setweight(to_tsvector('english', COALESCE(analysis.description, '')), 'A') ||
          setweight(to_tsvector('english', COALESCE(media.manual_description, '')), 'A') ||
          setweight(to_tsvector('english', COALESCE(analysis.labels::text, '')), 'B'),
          search_query.query
        ) AS rank,
        'media'::text AS source_type,
        NULL::integer AS source_index,
        NULL::text AS matched_content,
        NULL::numeric AS start_seconds,
        NULL::numeric AS end_seconds,
        NULL::text AS frame_storage_key,
        NULL::uuid AS scene_id
      FROM media_files media
      LEFT JOIN media_analysis analysis
        ON analysis.media_file_id = media.id
       AND analysis.status = 'completed'
      CROSS JOIN search_query
      WHERE media.user_id = $1
        AND search_query.query <> ''::tsquery
        AND (
          setweight(to_tsvector('english', COALESCE(analysis.description, '')), 'A') ||
          setweight(to_tsvector('english', COALESCE(media.manual_description, '')), 'A') ||
          setweight(to_tsvector('english', COALESCE(analysis.labels::text, '')), 'B')
        ) @@ search_query.query

      UNION ALL

      SELECT
        media.id,
        ts_rank_cd(to_tsvector('english', segment.transcript_text), search_query.query),
        'audio',
        segment.segment_index,
        segment.transcript_text,
        segment.start_seconds,
        segment.end_seconds,
        NULL::text,
        NULL::uuid
      FROM media_files media
      INNER JOIN audio_transcript_segments segment
        ON segment.media_file_id = media.id
       AND segment.user_id = media.user_id
      CROSS JOIN search_query
      WHERE media.user_id = $1
        AND media.audio_processing_status = 'completed'
        AND search_query.query <> ''::tsquery
        AND to_tsvector('english', segment.transcript_text) @@ search_query.query

      UNION ALL

      SELECT
        media.id,
        ts_rank_cd(to_tsvector('english', scene.description), search_query.query),
        'video',
        scene.scene_index,
        scene.description,
        scene.start_seconds,
        scene.end_seconds,
        scene.frame_storage_key,
        scene.id
      FROM media_files media
      INNER JOIN video_scenes scene
        ON scene.media_file_id = media.id
       AND scene.user_id = media.user_id
      CROSS JOIN search_query
      WHERE media.user_id = $1
        AND media.video_processing_status = 'completed'
        AND search_query.query <> ''::tsquery
        AND to_tsvector('english', scene.description) @@ search_query.query
    )
    SELECT
      media.id AS media_id,
      media.filename,
      media.mime_type,
      media.uploaded_at,
      analysis.description,
      media.manual_description,
      analysis.labels,
      MAX(source_matches.rank) AS rank,
      COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'segmentIndex', source_matches.source_index,
            'transcript', source_matches.matched_content,
            'startSeconds', source_matches.start_seconds,
            'endSeconds', source_matches.end_seconds
          )
        ) FILTER (WHERE source_matches.source_type = 'audio'),
        '[]'::jsonb
      ) AS audio_matches,
      COALESCE(
        jsonb_agg(
          jsonb_build_object(
            'sceneId', source_matches.scene_id,
            'sceneIndex', source_matches.source_index,
            'description', source_matches.matched_content,
            'startSeconds', source_matches.start_seconds,
            'endSeconds', source_matches.end_seconds,
            'frameStorageKey', source_matches.frame_storage_key
          )
        ) FILTER (WHERE source_matches.source_type = 'video'),
        '[]'::jsonb
      ) AS video_matches
    FROM source_matches
    INNER JOIN media_files media
      ON media.id = source_matches.media_id
     AND media.user_id = $1
    LEFT JOIN media_analysis analysis
      ON analysis.media_file_id = media.id
     AND analysis.status = 'completed'
    WHERE (
      $3::uuid IS NULL OR EXISTS (
        SELECT 1
        FROM person_faces person_face
        INNER JOIN detected_faces face
          ON face.id = person_face.face_id
        INNER JOIN people person
          ON person.id = person_face.person_id
        WHERE person.id = $3::uuid
          AND person.user_id = media.user_id
          AND face.media_file_id = media.id
      )
    )
    GROUP BY media.id, media.filename, media.mime_type,
             media.uploaded_at, analysis.description, media.manual_description, analysis.labels
    ORDER BY rank DESC, media.uploaded_at DESC
    LIMIT $4
    `,
    [userId, normalizedQuery, personId ?? null, limit],
  );

  return result.rows.map((row) => ({
    mediaId: row.media_id,
    filename: row.filename,
    mimeType: row.mime_type,
    uploadedAt: row.uploaded_at,
    description: row.description,
    manualDescription: row.manual_description,
    labels: row.labels,
    rank: Number(row.rank),
    audioMatches: row.audio_matches ?? [],
    videoMatches: row.video_matches ?? [],
  }));
}

export interface StructuredMemoryFilters {
  userId: string;
  fromDate?: Date;
  toDate?: Date;
  mimeType?: string;
  filename?: string;
  limit?: number;
  personId?: string;
}

export interface StructuredSearchResult {
  mediaId: string;
  filename: string;
  mimeType: string;
  uploadedAt: Date;
  description: string | null;
  manualDescription: string | null;
  labels: unknown;
}

export async function searchMemoriesByMetadata(
  filters: StructuredMemoryFilters,
): Promise<StructuredSearchResult[]> {
  const {
    userId,
    fromDate,
    toDate,
    mimeType,
    filename,
    limit = 10,
    personId,
  } = filters;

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
    manual_description: string | null;
    labels: unknown;
  }>(
    `
    SELECT
      media.id AS media_id,
      media.filename,
      media.mime_type,
      media.uploaded_at,
      analysis.description,
      media.manual_description,
      analysis.labels
    FROM media_files media
    LEFT JOIN media_analysis analysis
      ON analysis.media_file_id = media.id
      AND analysis.status = 'completed'
    WHERE media.user_id = $1
      AND ($2::timestamptz IS NULL OR media.uploaded_at >= $2)
      AND ($3::timestamptz IS NULL OR media.uploaded_at <= $3)
      AND (
        $4::text IS NULL
        OR CASE
          WHEN RIGHT($4, 1) = '/' THEN media.mime_type LIKE $4 || '%'
          ELSE media.mime_type = $4
        END
      )
      AND (
        $5::text IS NULL
        OR media.filename ILIKE '%' || $5 || '%'
      )
      AND (
        $6::uuid IS NULL OR EXISTS (
          SELECT 1
          FROM person_faces person_face
          INNER JOIN detected_faces face
            ON face.id = person_face.face_id
          INNER JOIN people person
            ON person.id = person_face.person_id
          WHERE person.id = $6::uuid
            AND person.user_id = media.user_id
            AND face.media_file_id = media.id
        )
      )
    ORDER BY media.uploaded_at DESC
    LIMIT $7
    `,
    [
      userId,
      fromDate ?? null,
      toDate ?? null,
      mimeType?.trim() || null,
      filename?.trim() || null,
      personId ?? null,
      limit,
    ],
  );

  return result.rows.map((row) => ({
    mediaId: row.media_id,
    filename: row.filename,
    mimeType: row.mime_type,
    uploadedAt: row.uploaded_at,
    description: row.description,
    manualDescription: row.manual_description,
    labels: row.labels,
  }));
}

export async function searchMemoriesByPerson(input: {
  userId: string;
  personId: string;
  fromDate?: Date;
  toDate?: Date;
  mimeType?: string;
  filename?: string;
  limit?: number;
}): Promise<StructuredSearchResult[]> {
  const {
    userId,
    personId,
    fromDate,
    toDate,
    mimeType,
    filename,
    limit = 50,
  } = input;

  if (!userId || !personId) {
    throw new Error("userId and personId are required for person memory search.");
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
    manual_description: string | null;
    labels: unknown;
  }>(
    `
    SELECT DISTINCT
      media.id AS media_id,
      media.filename,
      media.mime_type,
      media.uploaded_at,
      analysis.description,
      media.manual_description,
      analysis.labels
    FROM people person
    INNER JOIN person_faces person_face
      ON person_face.person_id = person.id
    INNER JOIN detected_faces face
      ON face.id = person_face.face_id
    INNER JOIN media_files media
      ON media.id = face.media_file_id
     AND media.user_id = person.user_id
    LEFT JOIN media_analysis analysis
      ON analysis.media_file_id = media.id
     AND analysis.status = 'completed'
    WHERE person.id = $1
      AND person.user_id = $2
      AND ($3::timestamptz IS NULL OR media.uploaded_at >= $3)
      AND ($4::timestamptz IS NULL OR media.uploaded_at <= $4)
      AND (
        $5::text IS NULL
        OR CASE
          WHEN RIGHT($5, 1) = '/' THEN media.mime_type LIKE $5 || '%'
          ELSE media.mime_type = $5
        END
      )
      AND ($6::text IS NULL OR media.filename ILIKE '%' || $6 || '%')
    ORDER BY media.uploaded_at DESC
    LIMIT $7
    `,
    [
      personId,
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
    manualDescription: row.manual_description,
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
          user_id, media_file_id, source_type, embedding_type, chunk_index,
          content, source_metadata, embedding, provider, model,
          dimensions, content_hash, status, embedded_at, updated_at
        )
        VALUES (
          $1, $2, 'document_pages', 'text', $3, $4, $5::jsonb, $6::vector,
          $7, $8, $9, $10, 'completed', NOW(), NOW()
        )
        ON CONFLICT (
          media_file_id, source_type, embedding_type, chunk_index, provider, model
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
