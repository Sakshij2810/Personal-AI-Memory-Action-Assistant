import pool from "../../config/db.js";
import type { PoolClient } from "pg";
import { env } from "../../lib/env.js";

export type MediaQuotaCategory =
  | "image"
  | "audio"
  | "video"
  | "document";

export interface QuotaFile {
  size: number;
}

export const MEDIA_QUOTAS = {
  image: env.MAX_IMAGES_PER_USER,
  audio: env.MAX_AUDIO_PER_USER,
  video: env.MAX_VIDEOS_PER_USER,
  document: env.MAX_DOCUMENTS_PER_USER,
  storageBytes: env.MAX_STORAGE_MB_PER_USER * 1024 * 1024,
} as const;

export class MediaQuotaExceededError extends Error {
  readonly code = "MEDIA_QUOTA_EXCEEDED";
  readonly statusCode = 413;

  constructor(
    public readonly quota: string,
    public readonly limit: number,
    public readonly current: number,
    public readonly requested: number,
  ) {
    super(
      `Your ${quota} limit has been reached. ` +
      `Limit: ${limit}; current usage: ${current}; requested: ${requested}.`,
    );
    this.name = "MediaQuotaExceededError";
  }
}

/**
 * Must be called inside the same transaction as the media metadata insert.
 * The per-user lock serializes concurrent uploads for that user.
 */
export const reserveMediaQuota = async (
  client: PoolClient,
  userId: string,
  category: MediaQuotaCategory,
  files: QuotaFile[],
): Promise<void> => {
  if (files.length === 0) return;

  const requestedBytes = files.reduce((total, file) => {
    if (!Number.isSafeInteger(file.size) || file.size <= 0) {
      throw new Error("Invalid media file size.");
    }
    return total + file.size;
  }, 0);

  if (!Number.isSafeInteger(requestedBytes)) {
    throw new Error("Requested media storage size is invalid.");
  }

  await client.query(
    `INSERT INTO user_media_quota_locks (user_id)
     VALUES ($1)
     ON CONFLICT (user_id) DO NOTHING`,
    [userId],
  );

  const lock = await client.query(
    `SELECT user_id
     FROM user_media_quota_locks
     WHERE user_id = $1
     FOR UPDATE`,
    [userId],
  );

  if (lock.rowCount !== 1) {
    throw new Error("Could not acquire the user's media quota lock.");
  }

  const usage = await client.query<{
    images: string;
    audio: string;
    video: string;
    documents: string;
    original_bytes: string;
    generated_bytes: string;
  }>(
    `SELECT
       COUNT(*) FILTER (WHERE mime_type LIKE 'image/%')::text AS images,
       COUNT(*) FILTER (WHERE mime_type LIKE 'audio/%')::text AS audio,
       COUNT(*) FILTER (WHERE mime_type LIKE 'video/%')::text AS video,
       COUNT(*) FILTER (
         WHERE mime_type = 'application/pdf'
       )::text AS documents,
       COALESCE(SUM(file_size), 0)::text AS original_bytes,
       (
         COALESCE((
           SELECT SUM(size_bytes)
           FROM media_storage_objects
           WHERE user_id = $1
         ), 0)
         +
         COALESCE((
           SELECT SUM(size_bytes)
           FROM media_storage_reservations
           WHERE user_id = $1
             AND expires_at > NOW()
         ), 0)
       )::text AS generated_bytes
     FROM media_files
     WHERE user_id = $1`,
    [userId],
  );

  const row = usage.rows[0];
  if (!row) throw new Error("Could not read media quota usage.");

  const countByCategory: Record<MediaQuotaCategory, number> = {
    image: Number(row.images),
    audio: Number(row.audio),
    video: Number(row.video),
    document: Number(row.documents),
  };

  const requestedCount = files.length;
  const countLimit = MEDIA_QUOTAS[category];
  const currentCount = countByCategory[category];

  if (currentCount + requestedCount > countLimit) {
    throw new MediaQuotaExceededError(
      category,
      countLimit,
      currentCount,
      requestedCount,
    );
  }

  const currentBytes =
    BigInt(row.original_bytes) + BigInt(row.generated_bytes);
  const nextBytes = currentBytes + BigInt(requestedBytes);
  const storageLimit = BigInt(MEDIA_QUOTAS.storageBytes);

  if (nextBytes > storageLimit) {
    throw new MediaQuotaExceededError(
      "storage (bytes)",
      MEDIA_QUOTAS.storageBytes,
      Number(currentBytes),
      requestedBytes,
    );
  }
};

export type GeneratedStorageArea =
  | "thumbnails"
  | "face-crops"
  | "video-frames";

export interface GeneratedStorageInput {
  area: GeneratedStorageArea;
  storageKey: string;
  mediaId: string;
  userId: string;
  sizeBytes: number;
}

const GENERATED_RESERVATION_TTL_HOURS = 24;

const validateGeneratedStorageInput = (
  input: GeneratedStorageInput,
): void => {
  if (
    !input.userId ||
    !input.mediaId ||
    !input.storageKey ||
    input.storageKey.includes("\0") ||
    input.storageKey.includes("\\") ||
    input.storageKey.startsWith("/") ||
    input.storageKey.split("/").some(
      (part) => !part || part === "." || part === "..",
    ) ||
    !Number.isSafeInteger(input.sizeBytes) ||
    input.sizeBytes <= 0
  ) {
    throw new Error("Invalid generated storage reservation.");
  }
};

export const acquireUserQuotaLock = async (
  client: PoolClient,
  userId: string,
): Promise<void> => {
  await client.query(
    `INSERT INTO user_media_quota_locks(user_id)
     VALUES ($1)
     ON CONFLICT(user_id) DO NOTHING`,
    [userId],
  );

  const result = await client.query(
    `SELECT user_id
     FROM user_media_quota_locks
     WHERE user_id = $1
     FOR UPDATE`,
    [userId],
  );

  if (result.rowCount !== 1) {
    throw new Error("Could not acquire the user's media quota lock.");
  }
};

/**
 * Reserve generated-object bytes before writing to local or S3 storage.
 * The per-user lock serializes this reservation with original uploads.
 */
export const reserveGeneratedStorage = async (
  input: GeneratedStorageInput,
): Promise<void> => {
  validateGeneratedStorageInput(input);

  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await acquireUserQuotaLock(client, input.userId);

    const usage = await client.query<{
      original_bytes: string;
      generated_bytes: string;
      reserved_bytes: string;
    }>(
      `SELECT
         COALESCE((
           SELECT SUM(file_size)
           FROM media_files
           WHERE user_id = $1
         ), 0)::text AS original_bytes,
         COALESCE((
           SELECT SUM(size_bytes)
           FROM media_storage_objects
           WHERE user_id = $1
             AND NOT (area = $2 AND storage_key = $3)
         ), 0)::text AS generated_bytes,
         COALESCE((
           SELECT SUM(size_bytes)
           FROM media_storage_reservations
           WHERE user_id = $1
             AND expires_at > NOW()
             AND NOT (area = $2 AND storage_key = $3)
         ), 0)::text AS reserved_bytes`,
      [input.userId, input.area, input.storageKey],
    );

    const row = usage.rows[0];

    if (!row) {
      throw new Error("Could not read generated storage usage.");
    }

    const currentBytes =
      BigInt(row.original_bytes) +
      BigInt(row.generated_bytes) +
      BigInt(row.reserved_bytes);

    const requestedBytes = BigInt(input.sizeBytes);
    const limitBytes = BigInt(MEDIA_QUOTAS.storageBytes);

    if (currentBytes + requestedBytes > limitBytes) {
      throw new MediaQuotaExceededError(
        "storage (bytes)",
        MEDIA_QUOTAS.storageBytes,
        Number(currentBytes),
        input.sizeBytes,
      );
    }

    await client.query(
      `INSERT INTO media_storage_reservations (
         area, storage_key, media_id, user_id, size_bytes, expires_at
       )
       VALUES (
         $1, $2, $3, $4, $5,
         NOW() + ($6 * INTERVAL '1 hour')
       )
       ON CONFLICT (area, storage_key)
       DO UPDATE SET
         size_bytes = EXCLUDED.size_bytes,
         expires_at = EXCLUDED.expires_at
       WHERE media_storage_reservations.media_id = EXCLUDED.media_id
         AND media_storage_reservations.user_id = EXCLUDED.user_id
       RETURNING storage_key`,
      [
        input.area,
        input.storageKey,
        input.mediaId,
        input.userId,
        input.sizeBytes,
        GENERATED_RESERVATION_TTL_HOURS,
      ],
    );

    const reservationResult = await client.query(
      `SELECT storage_key
       FROM media_storage_reservations
       WHERE area = $1 AND storage_key = $2
         AND media_id = $3 AND user_id = $4`,
      [input.area, input.storageKey, input.mediaId, input.userId],
    );

    if (reservationResult.rowCount !== 1) {
      throw new Error("Storage reservation key is already owned by another media record.");
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
};

/**
 * Convert a successful generated-object reservation into permanent usage.
 */
export interface GeneratedThumbnailMetadata {
  width: number | null;
  height: number | null;
  format: string | null;
}

export const finalizeGeneratedStorage = async (
  input: GeneratedStorageInput,
  thumbnailMetadata?: GeneratedThumbnailMetadata,
): Promise<boolean> => {
  validateGeneratedStorageInput(input);

  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await acquireUserQuotaLock(client, input.userId);

    const reservation = await client.query(
      `SELECT media_id, user_id, size_bytes
       FROM media_storage_reservations
       WHERE area = $1
         AND storage_key = $2
         AND media_id = $3
         AND user_id = $4
         AND size_bytes = $5
         AND expires_at > NOW()
       FOR UPDATE`,
      [
        input.area,
        input.storageKey,
        input.mediaId,
        input.userId,
        input.sizeBytes,
      ],
    );

    if (reservation.rowCount !== 1) {
      throw new Error(
        "Generated storage reservation is missing, expired, or mismatched.",
      );
    }

    if (thumbnailMetadata) {
      const mediaUpdate = await client.query(
        `UPDATE media_files
         SET thumbnail_key = $1,
             width = $2,
             height = $3,
             format = $4,
             processing_status = 'completed',
             processing_started_at = NULL,
             updated_at = NOW()
         WHERE id = $5 AND user_id = $6
         RETURNING id`,
        [
          input.storageKey,
          thumbnailMetadata.width,
          thumbnailMetadata.height,
          thumbnailMetadata.format,
          input.mediaId,
          input.userId,
        ],
      );

      if (mediaUpdate.rowCount !== 1) {
        await client.query("ROLLBACK");
        return false;
      }
    }

    const ledgerResult = await client.query(
      `INSERT INTO media_storage_objects (
         area, storage_key, media_id, user_id, size_bytes
       )
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (area, storage_key)
       DO UPDATE SET
         size_bytes = EXCLUDED.size_bytes
       WHERE media_storage_objects.media_id = EXCLUDED.media_id
         AND media_storage_objects.user_id = EXCLUDED.user_id
       RETURNING storage_key`,
      [
        input.area,
        input.storageKey,
        input.mediaId,
        input.userId,
        input.sizeBytes,
      ],
    );

    if (ledgerResult.rowCount !== 1) {
      throw new Error(
        "Generated storage key is already owned by another media record.",
      );
    }

    const released = await client.query(
      `DELETE FROM media_storage_reservations
       WHERE area = $1 AND storage_key = $2
         AND media_id = $3 AND user_id = $4`,
      [input.area, input.storageKey, input.mediaId, input.userId],
    );

    if (released.rowCount !== 1) {
      throw new Error("Generated storage reservation could not be released.");
    }

    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
};

/**
 * Release a reservation when the corresponding storage write fails.
 */
export const releaseGeneratedStorage = async (
  input: Pick<GeneratedStorageInput, "area" | "storageKey" | "userId">,
): Promise<void> => {
  if (!input.userId || !input.storageKey) {
    throw new Error("Invalid generated storage reservation release.");
  }

  await pool.query(
    `DELETE FROM media_storage_reservations
     WHERE area = $1 AND storage_key = $2 AND user_id = $3`,
    [input.area, input.storageKey, input.userId],
  );
};


/**
 * Finalize generated objects inside the caller's metadata transaction.
 * The caller must commit or roll back this transaction.
 */
export const finalizeGeneratedStorageReservations = async (
  client: PoolClient,
  inputs: GeneratedStorageInput[],
): Promise<void> => {
  if (inputs.length === 0) return;

  const userId = inputs[0].userId;

  if (inputs.some((input) => input.userId !== userId)) {
    throw new Error("Generated storage reservations must have one owner.");
  }

  const unique = new Map<string, GeneratedStorageInput>();

  for (const input of inputs) {
    validateGeneratedStorageInput(input);
    const identity = `${input.area}:${input.storageKey}`;
    const previous = unique.get(identity);

    if (
      previous &&
      (previous.mediaId !== input.mediaId ||
        previous.sizeBytes !== input.sizeBytes)
    ) {
      throw new Error("Conflicting generated storage reservation data.");
    }

    unique.set(identity, input);
  }

  await acquireUserQuotaLock(client, userId);

  for (const input of unique.values()) {
    const reservation = await client.query(
      `SELECT storage_key
       FROM media_storage_reservations
       WHERE area = $1
         AND storage_key = $2
         AND media_id = $3
         AND user_id = $4
         AND size_bytes = $5
         AND expires_at > NOW()
       FOR UPDATE`,
      [
        input.area,
        input.storageKey,
        input.mediaId,
        input.userId,
        input.sizeBytes,
      ],
    );

    if (reservation.rowCount !== 1) {
      throw new Error(
        `Generated storage reservation missing or expired: ${input.storageKey}`,
      );
    }

    const ledger = await client.query(
      `INSERT INTO media_storage_objects (
         area, storage_key, media_id, user_id, size_bytes
       )
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (area, storage_key)
       DO UPDATE SET size_bytes = EXCLUDED.size_bytes
       WHERE media_storage_objects.media_id = EXCLUDED.media_id
         AND media_storage_objects.user_id = EXCLUDED.user_id
       RETURNING storage_key`,
      [
        input.area,
        input.storageKey,
        input.mediaId,
        input.userId,
        input.sizeBytes,
      ],
    );

    if (ledger.rowCount !== 1) {
      throw new Error("Generated storage object ownership conflict.");
    }

    const released = await client.query(
      `DELETE FROM media_storage_reservations
       WHERE area = $1 AND storage_key = $2
         AND media_id = $3 AND user_id = $4`,
      [input.area, input.storageKey, input.mediaId, input.userId],
    );

    if (released.rowCount !== 1) {
      throw new Error("Generated storage reservation could not be finalized.");
    }
  }
};

export const discardGeneratedStorageForMedia = async (
  area: GeneratedStorageArea,
  mediaId: string,
  userId: string,
): Promise<void> => {
  if (!mediaId || !userId) {
    throw new Error("Invalid generated storage cleanup identity.");
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await acquireUserQuotaLock(client, userId);

    await client.query(
      `DELETE FROM media_storage_reservations
       WHERE area = $1 AND media_id = $2 AND user_id = $3`,
      [area, mediaId, userId],
    );

    await client.query(
      `DELETE FROM media_storage_objects
       WHERE area = $1 AND media_id = $2 AND user_id = $3`,
      [area, mediaId, userId],
    );

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
};
