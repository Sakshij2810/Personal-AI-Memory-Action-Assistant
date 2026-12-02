BEGIN;

-- =========================================================
-- 1. DOCUMENT PROCESSING LIFECYCLE
-- =========================================================

DO $$
BEGIN
    CREATE TYPE document_processing_status_enum AS ENUM (
        'pending',
        'processing',
        'completed',
        'failed'
    );
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;


-- =========================================================
-- 2. DOCUMENT PROCESSING COLUMNS
-- =========================================================

ALTER TABLE media_files
    ADD COLUMN IF NOT EXISTS document_processing_status
        document_processing_status_enum,
    ADD COLUMN IF NOT EXISTS document_processing_attempt_count
        INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS document_processing_error
        TEXT,
    ADD COLUMN IF NOT EXISTS document_processing_started_at
        TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS document_processed_at
        TIMESTAMPTZ;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'media_files_document_attempt_count_check'
          AND conrelid = 'media_files'::regclass
    ) THEN
        ALTER TABLE media_files
            ADD CONSTRAINT media_files_document_attempt_count_check
            CHECK (document_processing_attempt_count >= 0);
    END IF;
END $$;


-- =========================================================
-- 3. DOCUMENT PAGES
-- =========================================================

-- Each row stores the extracted text of one document page.
-- Page numbers are one-based.
-- Ownership is enforced through the composite media FK.

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'media_files_id_user_id_unique'
          AND conrelid = 'media_files'::regclass
    ) THEN
        RAISE EXCEPTION
            'Prerequisite missing: run add-memory-embeddings.sql first.';
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS document_pages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    media_file_id UUID NOT NULL,
    user_id UUID NOT NULL,

    page_number INTEGER NOT NULL
        CHECK (page_number > 0),

    text TEXT NOT NULL DEFAULT '',

    character_count INTEGER NOT NULL DEFAULT 0,

    extraction_method VARCHAR(20) NOT NULL
        CHECK (extraction_method IN ('pdf_text', 'gemini_ocr')),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT document_pages_character_count_nonnegative_check
        CHECK (character_count >= 0),

    CONSTRAINT document_pages_character_count_check
        CHECK (character_count = char_length(text)),

    CONSTRAINT document_pages_media_page_unique
        UNIQUE (media_file_id, page_number),

    CONSTRAINT document_pages_media_owner_fk
        FOREIGN KEY (media_file_id, user_id)
        REFERENCES media_files(id, user_id)
        ON DELETE CASCADE
);


-- =========================================================
-- 4. DOCUMENT PROCESSING INDEXES
-- =========================================================

CREATE INDEX IF NOT EXISTS idx_media_files_document_processing
ON media_files (
    document_processing_status,
    document_processing_started_at
)
WHERE document_processing_status IN ('pending', 'processing');

CREATE INDEX IF NOT EXISTS idx_document_pages_user_media
ON document_pages (user_id, media_file_id);

COMMIT;
