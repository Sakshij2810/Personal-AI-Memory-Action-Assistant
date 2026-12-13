-- Per-user transaction lock. The row is locked while quota is checked
-- and media metadata is inserted.
CREATE TABLE user_media_quota_locks (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO user_media_quota_locks (user_id)
SELECT id FROM users
ON CONFLICT (user_id) DO NOTHING;

-- Tracks generated storage objects. Original uploads remain represented
-- by media_files.file_size and are not duplicated in this table.
CREATE TABLE media_storage_objects (
    area TEXT NOT NULL CHECK (
        area IN ('thumbnails', 'face-crops', 'video-frames')
    ),
    storage_key TEXT NOT NULL,
    media_id UUID NOT NULL,
    user_id UUID NOT NULL,
    size_bytes BIGINT NOT NULL CHECK (size_bytes > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    PRIMARY KEY (area, storage_key),

    FOREIGN KEY (media_id, user_id)
        REFERENCES media_files (id, user_id)
        ON DELETE CASCADE
);

CREATE INDEX media_storage_objects_user_idx
    ON media_storage_objects (user_id);

CREATE INDEX media_storage_objects_media_idx
    ON media_storage_objects (media_id);

-- Durable deletion queue. Object descriptors are persisted before the
-- media metadata is deleted, so cleanup can be retried independently.
CREATE TABLE media_deletion_jobs (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID NOT NULL,
    media_id UUID NOT NULL,
    objects JSONB NOT NULL DEFAULT '[]'::jsonb,
    prefixes JSONB NOT NULL DEFAULT '[]'::jsonb,
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    last_error TEXT,
    available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,

    CHECK (jsonb_typeof(objects) = 'array'),
    CHECK (jsonb_typeof(prefixes) = 'array')
);

CREATE INDEX media_deletion_jobs_pending_idx
    ON media_deletion_jobs (available_at, id)
    WHERE status IN ('pending', 'failed');


-- Temporary reservations prevent concurrent generated-object writes from
-- exceeding the user's storage limit. Expired reservations are recoverable.
CREATE TABLE media_storage_reservations (
    area TEXT NOT NULL CHECK (
        area IN ('thumbnails', 'face-crops', 'video-frames')
    ),
    storage_key TEXT NOT NULL,
    media_id UUID NOT NULL,
    user_id UUID NOT NULL,
    size_bytes BIGINT NOT NULL CHECK (size_bytes > 0),
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    PRIMARY KEY (area, storage_key),

    FOREIGN KEY (media_id, user_id)
        REFERENCES media_files (id, user_id)
        ON DELETE CASCADE
);

CREATE INDEX media_storage_reservations_user_expiry_idx
    ON media_storage_reservations (user_id, expires_at);

