BEGIN;

-- =========================================================
-- 1. AUDIO AND VIDEO PROCESSING STATUS ENUMS
-- =========================================================

DO $$
BEGIN
    CREATE TYPE audio_processing_status_enum AS ENUM (
        'pending',
        'processing',
        'completed',
        'failed'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
    CREATE TYPE video_processing_status_enum AS ENUM (
        'pending',
        'processing',
        'completed',
        'failed'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;


-- =========================================================
-- 2. AUDIO PROCESSING LIFECYCLE
-- =========================================================

ALTER TABLE media_files
    ADD COLUMN IF NOT EXISTS audio_processing_status
        audio_processing_status_enum,
    ADD COLUMN IF NOT EXISTS audio_processing_attempt_count
        INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS audio_processing_error TEXT,
    ADD COLUMN IF NOT EXISTS audio_processing_started_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS audio_processed_at TIMESTAMPTZ;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'media_files_audio_attempt_count_check'
          AND conrelid = 'media_files'::regclass
    ) THEN
        ALTER TABLE media_files
            ADD CONSTRAINT media_files_audio_attempt_count_check
            CHECK (audio_processing_attempt_count >= 0);
    END IF;
END $$;


-- =========================================================
-- 3. VIDEO PROCESSING LIFECYCLE
-- =========================================================

ALTER TABLE media_files
    ADD COLUMN IF NOT EXISTS video_processing_status
        video_processing_status_enum,
    ADD COLUMN IF NOT EXISTS video_processing_attempt_count
        INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS video_processing_error TEXT,
    ADD COLUMN IF NOT EXISTS video_processing_started_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS video_processed_at TIMESTAMPTZ;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'media_files_video_attempt_count_check'
          AND conrelid = 'media_files'::regclass
    ) THEN
        ALTER TABLE media_files
            ADD CONSTRAINT media_files_video_attempt_count_check
            CHECK (video_processing_attempt_count >= 0);
    END IF;
END $$;


-- =========================================================
-- 4. PREREQUISITE: USER-SCOPED MEDIA OWNERSHIP
-- =========================================================

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'media_files_id_user_id_unique'
          AND conrelid = 'media_files'::regclass
    ) THEN
        RAISE EXCEPTION
            'Prerequisite missing: media_files(id, user_id) unique constraint is required.';
    END IF;
END $$;


-- =========================================================
-- 5. AUDIO TRANSCRIPT SEGMENTS
-- =========================================================

-- Each row represents a timestamped transcript segment.
-- Timestamps are measured in seconds from the beginning
-- of the original audio.

CREATE TABLE IF NOT EXISTS audio_transcript_segments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    media_file_id UUID NOT NULL,
    user_id UUID NOT NULL,

    segment_index INTEGER NOT NULL
        CHECK (segment_index >= 0),

    start_seconds NUMERIC(12, 3) NOT NULL
        CHECK (start_seconds >= 0),

    end_seconds NUMERIC(12, 3) NOT NULL,

    transcript_text TEXT NOT NULL
        CHECK (char_length(trim(transcript_text)) > 0),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT audio_segments_valid_time_range
        CHECK (end_seconds > start_seconds),

    CONSTRAINT audio_segments_media_segment_unique
        UNIQUE (media_file_id, segment_index),

    CONSTRAINT audio_segments_media_owner_fk
        FOREIGN KEY (media_file_id, user_id)
        REFERENCES media_files(id, user_id)
        ON DELETE CASCADE
);


-- =========================================================
-- 6. VIDEO SCENES
-- =========================================================

-- Each row represents a timestamped scene or visual segment.
-- frame_storage_key is an optional reference to a locally
-- stored representative frame.

CREATE TABLE IF NOT EXISTS video_scenes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    media_file_id UUID NOT NULL,
    user_id UUID NOT NULL,

    scene_index INTEGER NOT NULL
        CHECK (scene_index >= 0),

    start_seconds NUMERIC(12, 3) NOT NULL
        CHECK (start_seconds >= 0),

    end_seconds NUMERIC(12, 3) NOT NULL,

    description TEXT NOT NULL
        CHECK (char_length(trim(description)) > 0),

    frame_storage_key TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT video_scenes_valid_time_range
        CHECK (end_seconds > start_seconds),

    CONSTRAINT video_scenes_media_scene_unique
        UNIQUE (media_file_id, scene_index),

    CONSTRAINT video_scenes_media_owner_fk
        FOREIGN KEY (media_file_id, user_id)
        REFERENCES media_files(id, user_id)
        ON DELETE CASCADE
);


-- =========================================================
-- 7. PROCESSING RECOVERY INDEXES
-- =========================================================

CREATE INDEX IF NOT EXISTS idx_media_files_audio_processing
ON media_files (
    audio_processing_status,
    audio_processing_started_at
)
WHERE audio_processing_status IN ('pending', 'processing');

CREATE INDEX IF NOT EXISTS idx_media_files_video_processing
ON media_files (
    video_processing_status,
    video_processing_started_at
)
WHERE video_processing_status IN ('pending', 'processing');


-- =========================================================
-- 8. TIMESTAMPED CONTENT LOOKUP INDEXES
-- =========================================================

CREATE INDEX IF NOT EXISTS idx_audio_segments_user_media
ON audio_transcript_segments (user_id, media_file_id, segment_index);

CREATE INDEX IF NOT EXISTS idx_video_scenes_user_media
ON video_scenes (user_id, media_file_id, scene_index);

COMMIT;
