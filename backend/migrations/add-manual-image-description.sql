BEGIN;

-- Store optional user-provided descriptions separately
-- from AI-generated media analysis.
ALTER TABLE media_files
    ADD COLUMN IF NOT EXISTS manual_description TEXT;

COMMIT;
