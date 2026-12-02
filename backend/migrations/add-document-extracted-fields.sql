BEGIN;

-- =========================================================
-- 1. DOCUMENT EXTRACTED FIELDS
-- =========================================================

CREATE TABLE IF NOT EXISTS document_extracted_fields (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    media_file_id UUID NOT NULL,
    user_id UUID NOT NULL,

    field_key VARCHAR(100) NOT NULL
        CHECK (length(trim(field_key)) > 0),

    field_value TEXT NOT NULL
        CHECK (length(trim(field_value)) > 0),

    normalized_value TEXT,

    page_number INTEGER NOT NULL
        CHECK (page_number > 0),

    confidence NUMERIC(4,3)
        CHECK (confidence >= 0 AND confidence <= 1),

    evidence TEXT NOT NULL
        CHECK (length(trim(evidence)) > 0),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT document_extracted_fields_media_owner_fk
        FOREIGN KEY (media_file_id, user_id)
        REFERENCES media_files(id, user_id)
        ON DELETE CASCADE,

    CONSTRAINT document_extracted_fields_page_fk
        FOREIGN KEY (media_file_id, page_number)
        REFERENCES document_pages(media_file_id, page_number)
        ON DELETE CASCADE
);

-- =========================================================
-- 2. INDEXES
-- =========================================================

CREATE INDEX IF NOT EXISTS idx_document_extracted_fields_user_media
ON document_extracted_fields(user_id, media_file_id);

CREATE INDEX IF NOT EXISTS idx_document_extracted_fields_key
ON document_extracted_fields(user_id, field_key);

COMMIT;
