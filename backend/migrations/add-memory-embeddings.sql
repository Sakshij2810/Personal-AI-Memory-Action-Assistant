BEGIN;

-- Ensure pgvector is available.
CREATE EXTENSION IF NOT EXISTS vector;

-- Support strict ownership validation for memory embeddings.
DO $$
BEGIN
    ALTER TABLE media_files
    ADD CONSTRAINT media_files_id_user_id_unique
    UNIQUE (id, user_id);
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- Embedding lifecycle.
DO $$
BEGIN
    CREATE TYPE embedding_status AS ENUM (
        'pending',
        'processing',
        'completed',
        'failed'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- Semantic and visual memory embeddings.
CREATE TABLE IF NOT EXISTS memory_embeddings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Source ownership and provenance.
    user_id UUID NOT NULL,
    media_file_id UUID NOT NULL,

    -- One record represents a text or image embedding.
    embedding_type VARCHAR(20) NOT NULL
        CHECK (embedding_type IN ('text', 'image')),

    -- Supports multiple chunks/pages/segments per media file.
    chunk_index INTEGER NOT NULL DEFAULT 0
        CHECK (chunk_index >= 0),

    -- Original text represented by a text embedding.
    -- Image embeddings do not require text content.
    content TEXT,

    -- Page number, timestamp, region, and future source details.
    source_metadata JSONB NOT NULL DEFAULT '{}'::jsonb
        CHECK (jsonb_typeof(source_metadata) = 'object'),

    -- Independent from detected_faces.embedding (vector 128).
    embedding vector(768),

    provider VARCHAR(50) NOT NULL,
    model VARCHAR(100) NOT NULL,
    dimensions SMALLINT NOT NULL DEFAULT 768
        CHECK (dimensions = 768),

    -- Detect changes and support re-indexing.
    content_hash CHAR(64) NOT NULL,

    -- Processing lifecycle.
    status embedding_status NOT NULL DEFAULT 'pending',
    attempt_count INTEGER NOT NULL DEFAULT 0
        CHECK (attempt_count >= 0),
    error_message TEXT,
    embedding_started_at TIMESTAMPTZ,
    embedded_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- Enforce that the media belongs to the same user.
    CONSTRAINT memory_embeddings_media_owner_fk
        FOREIGN KEY (media_file_id, user_id)
        REFERENCES media_files(id, user_id)
        ON DELETE CASCADE,

    -- Text embeddings must have content.
    CONSTRAINT memory_embeddings_content_check
        CHECK (
            embedding_type <> 'text'
            OR content IS NOT NULL
        ),

    -- Completed records must contain an embedding.
    CONSTRAINT memory_embeddings_vector_check
        CHECK (
            status <> 'completed'
            OR embedding IS NOT NULL
        ),

    -- Prevent duplicate indexing of the same source segment
    -- for the same embedding type and model.
    CONSTRAINT memory_embeddings_source_unique
        UNIQUE (
            media_file_id,
            embedding_type,
            chunk_index,
            provider,
            model
        )
);

-- User-scoped retrieval.
CREATE INDEX IF NOT EXISTS idx_memory_embeddings_user_id
ON memory_embeddings(user_id);

-- Source lookup and deletion.
CREATE INDEX IF NOT EXISTS idx_memory_embeddings_media_file_id
ON memory_embeddings(media_file_id);

-- Worker recovery and processing.
CREATE INDEX IF NOT EXISTS idx_memory_embeddings_status_updated
ON memory_embeddings(status, updated_at);

-- Vector similarity retrieval.
CREATE INDEX IF NOT EXISTS idx_memory_embeddings_vector_hnsw
ON memory_embeddings
USING hnsw (embedding vector_cosine_ops)
WHERE status = 'completed';

COMMIT;
