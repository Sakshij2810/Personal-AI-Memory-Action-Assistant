BEGIN;

ALTER TABLE memory_embeddings
  ADD COLUMN IF NOT EXISTS source_type VARCHAR(40)
  NOT NULL DEFAULT 'media_description';

UPDATE memory_embeddings
SET source_type = CASE
  WHEN source_metadata->>'source' = 'document_pages'
    THEN 'document_pages'
  WHEN embedding_type = 'image'
    THEN 'media_image'
  ELSE 'media_description'
END;

ALTER TABLE memory_embeddings
  DROP CONSTRAINT IF EXISTS memory_embeddings_source_unique;

ALTER TABLE memory_embeddings
  ADD CONSTRAINT memory_embeddings_source_type_check
  CHECK (
    source_type IN (
      'media_description',
      'media_image',
      'document_pages',
      'audio_transcript',
      'video_scene'
    )
  );

ALTER TABLE memory_embeddings
  ADD CONSTRAINT memory_embeddings_source_unique
  UNIQUE (
    media_file_id,
    source_type,
    embedding_type,
    chunk_index,
    provider,
    model
  );

CREATE INDEX IF NOT EXISTS idx_memory_embeddings_source_type
  ON memory_embeddings(user_id, source_type, status);

COMMIT;
