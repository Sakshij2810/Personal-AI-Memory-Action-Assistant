BEGIN;

-- Store validated FFprobe duration for audio and video media.
ALTER TABLE media_files
    ADD COLUMN IF NOT EXISTS duration_seconds NUMERIC(12, 3);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'media_files_duration_seconds_check'
          AND conrelid = 'media_files'::regclass
    ) THEN
        ALTER TABLE media_files
            ADD CONSTRAINT media_files_duration_seconds_check
            CHECK (
                duration_seconds IS NULL
                OR duration_seconds >= 0
            );
    END IF;
END $$;

COMMIT;
