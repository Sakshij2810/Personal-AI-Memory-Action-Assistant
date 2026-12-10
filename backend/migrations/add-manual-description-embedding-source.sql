BEGIN;

ALTER TABLE memory_embeddings
  DROP CONSTRAINT IF EXISTS memory_embeddings_source_type_check;

ALTER TABLE memory_embeddings
  ADD CONSTRAINT memory_embeddings_source_type_check
  CHECK (
    source_type IN (
      'media_description',
      'manual_description',
      'media_image',
      'document_pages',
      'audio_transcript',
      'video_scene'
    )
  );

COMMIT;
