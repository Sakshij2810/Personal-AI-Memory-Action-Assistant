import { randomUUID } from "node:crypto";
import pool from "../../config/db.js";
import type { PoolClient } from "pg";
import type { StorageArea } from "../storage/storage.types.js";

export interface MediaDeletionObject {
  area: StorageArea;
  key: string;
}

export interface MediaDeletionPrefix {
  area: StorageArea;
  prefix: string;
}

export interface MediaDeletionJob {
  id: number;
  userId: string;
  mediaId: string;
  objects: MediaDeletionObject[];
  prefixes: MediaDeletionPrefix[];
  attempts: number;
  leaseToken: string;
}

const STORAGE_AREAS = new Set<StorageArea>([
  "originals",
  "thumbnails",
  "face-crops",
  "video-frames",
]);

const MAX_ERROR_LENGTH = 2000;
const LEASE_SECONDS = 300;
const MAX_RETRY_DELAY_SECONDS = 6 * 60 * 60;

const isRecord = (
  value: unknown,
): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const validateArea = (value: unknown): value is StorageArea =>
  typeof value === "string" &&
  STORAGE_AREAS.has(value as StorageArea);

const validateStoragePath = (value: unknown): value is string => {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.includes("\0") ||
    value.includes("\\") ||
    value.startsWith("/")
  ) {
    return false;
  }

  return value.split("/").every(
    (segment) =>
      segment.length > 0 &&
      segment !== "." &&
      segment !== "..",
  );
};

const parseObjects = (value: unknown): MediaDeletionObject[] => {
  if (!Array.isArray(value)) {
    throw new Error("Invalid deletion job objects.");
  }

  return value.map((item) => {
    if (
      !isRecord(item) ||
      !validateArea(item.area) ||
      !validateStoragePath(item.key)
    ) {
      throw new Error("Invalid storage object in deletion job.");
    }

    return { area: item.area, key: item.key };
  });
};

const parsePrefixes = (value: unknown): MediaDeletionPrefix[] => {
  if (!Array.isArray(value)) {
    throw new Error("Invalid deletion job prefixes.");
  }

  return value.map((item) => {
    if (
      !isRecord(item) ||
      !validateArea(item.area) ||
      !validateStoragePath(item.prefix)
    ) {
      throw new Error("Invalid storage prefix in deletion job.");
    }

    return { area: item.area, prefix: item.prefix };
  });
};

/**
 * Persist cleanup work inside the caller's transaction.
 */
export const enqueueMediaDeletionJob = async (
  client: PoolClient,
  input: {
    userId: string;
    mediaId: string;
    objects: MediaDeletionObject[];
    prefixes: MediaDeletionPrefix[];
  },
): Promise<{ id: number; leaseToken: string }> => {
  if (!input.userId || !input.mediaId) {
    throw new Error("Invalid media deletion job identity.");
  }

  const objects = parseObjects(input.objects);
  const prefixes = parsePrefixes(input.prefixes);
  const leaseToken = randomUUID();

  const result = await client.query<{ id: string }>(
    `INSERT INTO media_deletion_jobs (
       user_id,
       media_id,
       objects,
       prefixes,
       status,
       attempts,
       available_at,
       lease_token
     )
     VALUES (
       $1, $2, $3::jsonb, $4::jsonb,
       'processing', 1,
       NOW() + ($5 * INTERVAL '1 second'),
       $6
     )
     RETURNING id`,
    [
      input.userId,
      input.mediaId,
      JSON.stringify(objects),
      JSON.stringify(prefixes),
      LEASE_SECONDS,
      leaseToken,
    ],
  );

  const job = result.rows[0];

  if (!job) {
    throw new Error("Could not create media deletion job.");
  }

  return { id: Number(job.id), leaseToken };
};

/**
 * Claim one job atomically.
 * The lease token fences off workers holding expired leases.
 */
export const claimMediaDeletionJob =
  async (): Promise<MediaDeletionJob | null> => {
    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      const candidate = await client.query<{
        id: string;
        user_id: string;
        media_id: string;
        objects: unknown;
        prefixes: unknown;
      }>(
        `SELECT
           id,
           user_id,
           media_id,
           objects,
           prefixes
         FROM media_deletion_jobs
         WHERE
           (
             status IN ('pending', 'failed')
             AND available_at <= NOW()
           )
           OR
           (
             status = 'processing'
             AND available_at <= NOW()
           )
         ORDER BY available_at, id
         FOR UPDATE SKIP LOCKED
         LIMIT 1`,
      );

      const row = candidate.rows[0];

      if (!row) {
        await client.query("COMMIT");
        return null;
      }

      // Validate persisted descriptors before claiming the job.
      // Malformed jobs are quarantined instead of being selected on
      // every worker poll.
      let objects: MediaDeletionObject[];
      let prefixes: MediaDeletionPrefix[];

      try {
        objects = parseObjects(row.objects);
        prefixes = parsePrefixes(row.prefixes);
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message.slice(0, MAX_ERROR_LENGTH)
            : "Invalid persisted media deletion job.";

        await client.query(
          `UPDATE media_deletion_jobs
           SET
             status = 'failed',
             last_error = $2,
             available_at = NOW() + ($3 * INTERVAL '1 second'),
             lease_token = NULL,
             completed_at = NULL
           WHERE id = $1`,
          [row.id, message, MAX_RETRY_DELAY_SECONDS],
        );

        await client.query("COMMIT");
        console.error(
          `Quarantined malformed media deletion job ${row.id}: ${message}`,
        );
        return null;
      }

      const leaseToken = randomUUID();

      const claimed = await client.query<{ attempts: number }>(
        `UPDATE media_deletion_jobs
         SET
           status = 'processing',
           attempts = attempts + 1,
           available_at = NOW() + ($2 * INTERVAL '1 second'),
           lease_token = $3
         WHERE id = $1
         RETURNING attempts`,
        [row.id, LEASE_SECONDS, leaseToken],
      );

      const updated = claimed.rows[0];

      if (!updated) {
        throw new Error("Could not claim media deletion job.");
      }

      await client.query("COMMIT");

      return {
        id: Number(row.id),
        userId: row.user_id,
        mediaId: row.media_id,
        objects,
        prefixes,
        attempts: updated.attempts,
        leaseToken,
      };
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  };

/**
 * Extend the current worker's lease while cleanup is in progress.
 */
export const renewMediaDeletionLease = async (
  jobId: number,
  leaseToken: string,
): Promise<void> => {
  const result = await pool.query(
    `UPDATE media_deletion_jobs
     SET available_at = NOW() + ($3 * INTERVAL '1 second')
     WHERE id = $1
       AND status = 'processing'
       AND lease_token = $2`,
    [jobId, leaseToken, LEASE_SECONDS],
  );

  if (result.rowCount !== 1) {
    throw new Error(
      `Media deletion job ${jobId} lease is no longer owned by this worker.`,
    );
  }
};

/**
 * Only the current lease holder can complete a job.
 */
export const completeMediaDeletionJob = async (
  jobId: number,
  leaseToken: string,
): Promise<void> => {
  const result = await pool.query(
    `UPDATE media_deletion_jobs
     SET
       status = 'completed',
       completed_at = NOW(),
       last_error = NULL,
       lease_token = NULL
     WHERE id = $1
       AND status = 'processing'
       AND lease_token = $2`,
    [jobId, leaseToken],
  );

  if (result.rowCount !== 1) {
    throw new Error(
      `Media deletion job ${jobId} is no longer owned by this worker.`,
    );
  }
};

/**
 * Schedule a retry with capped exponential backoff.
 * Stale workers cannot overwrite a newer claim.
 */
export const retryMediaDeletionJob = async (
  jobId: number,
  leaseToken: string,
  error: unknown,
): Promise<void> => {
  const message = (
    error instanceof Error ? error.message : String(error)
  ).slice(0, MAX_ERROR_LENGTH);

  const result = await pool.query(
    `UPDATE media_deletion_jobs
     SET
       status = 'failed',
       last_error = $3,
       available_at = NOW() + (
         LEAST(
           $4::double precision,
           POWER(2::double precision, LEAST(attempts, 16))
         ) * INTERVAL '1 second'
       ),
       completed_at = NULL,
       lease_token = NULL
     WHERE id = $1
       AND status = 'processing'
       AND lease_token = $2`,
    [jobId, leaseToken, message, MAX_RETRY_DELAY_SECONDS],
  );

  if (result.rowCount !== 1) {
    throw new Error(
      `Media deletion job ${jobId} is no longer owned by this worker.`,
    );
  }
};
