import pool from "../../config/db.js";
import { reserveMediaQuota } from "../media-quota/media-quota.repository.js";

export type AudioVideoKind = "audio" | "video";

export interface AudioVideoUpload {
  userId: string;
  filename: string;
  storageKey: string;
  mimeType: string;
  fileSize: number;
  durationSeconds: number;
}

export interface AudioVideoJob {
  mediaId: string;
  userId: string;
  storageKey: string;
  mimeType: string;
  durationSeconds: number;
}

const lifecycleColumns = {
  audio: {
    status: "audio_processing_status",
    attempts: "audio_processing_attempt_count",
    error: "audio_processing_error",
    started: "audio_processing_started_at",
    processed: "audio_processed_at",
    mimePrefix: "audio/",
  },
  video: {
    status: "video_processing_status",
    attempts: "video_processing_attempt_count",
    error: "video_processing_error",
    started: "video_processing_started_at",
    processed: "video_processed_at",
    mimePrefix: "video/",
  },
} as const;

export const saveAudioVideoMetadata = async (
  kind: AudioVideoKind,
  input: AudioVideoUpload,
) => {
  const columns = lifecycleColumns[kind];

  if (
    !Number.isFinite(input.durationSeconds) ||
    input.durationSeconds <= 0
  ) {
    throw new Error("A valid media duration is required.");
  }

  if (!Number.isSafeInteger(input.fileSize) || input.fileSize <= 0) {
    throw new Error("A valid media file size is required.");
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    await reserveMediaQuota(client, input.userId, kind, [
      { size: input.fileSize },
    ]);

    const result = await client.query(
      `
      INSERT INTO media_files (
        user_id,
        filename,
        storage_key,
        mime_type,
        file_size,
        status,
        duration_seconds,
        ${columns.status}
      )
      VALUES ($1, $2, $3, $4, $5, 'uploaded', $6, 'pending')
      RETURNING *
      `,
      [
        input.userId,
        input.filename,
        input.storageKey,
        input.mimeType,
        input.fileSize,
        input.durationSeconds,
      ],
    );

    await client.query("COMMIT");
    return result.rows[0];
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
};

export const findAudioVideoJob = async (
  kind: AudioVideoKind,
  mediaId: string,
  userId: string,
): Promise<AudioVideoJob | null> => {
  const columns = lifecycleColumns[kind];

  const result = await pool.query<{
    mediaId: string;
    userId: string;
    storageKey: string;
    mimeType: string;
    durationSeconds: string;
  }>(
    `
    SELECT
      id AS "mediaId",
      user_id AS "userId",
      storage_key AS "storageKey",
      mime_type AS "mimeType",
      duration_seconds AS "durationSeconds"
    FROM media_files
    WHERE id = $1
      AND user_id = $2
      AND mime_type LIKE $3
      AND ${columns.status} = 'processing'
    LIMIT 1
    `,
    [mediaId, userId, `${columns.mimePrefix}%`],
  );

  const row = result.rows[0];

  if (!row) return null;

  const durationSeconds = Number(row.durationSeconds);

  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new Error("Audio/video media has an invalid duration.");
  }

  return {
    ...row,
    durationSeconds,
  };
};

export const claimAudioVideoProcessing = async (
  kind: AudioVideoKind,
  mediaId: string,
  userId: string,
): Promise<boolean> => {
  const columns = lifecycleColumns[kind];

  const result = await pool.query(
    `
    UPDATE media_files
    SET
      ${columns.status} = 'processing',
      ${columns.attempts} = ${columns.attempts} + 1,
      ${columns.error} = NULL,
      ${columns.started} = NOW(),
      ${columns.processed} = NULL,
      updated_at = NOW()
    WHERE id = $1
      AND user_id = $2
      AND mime_type LIKE $3
      AND ${columns.status} IN ('pending', 'failed')
    RETURNING id
    `,
    [mediaId, userId, `${columns.mimePrefix}%`],
  );

  return (result.rowCount ?? 0) === 1;
};

export const markAudioVideoProcessingCompleted = async (
  kind: AudioVideoKind,
  mediaId: string,
  userId: string,
): Promise<void> => {
  const columns = lifecycleColumns[kind];

  const result = await pool.query(
    `
    UPDATE media_files
    SET
      ${columns.status} = 'completed',
      ${columns.error} = NULL,
      ${columns.started} = NULL,
      ${columns.processed} = NOW(),
      updated_at = NOW()
    WHERE id = $1
      AND user_id = $2
      AND ${columns.status} = 'processing'
    `,
    [mediaId, userId],
  );

  if ((result.rowCount ?? 0) !== 1) {
    throw new Error(`Could not complete ${kind} processing for media ${mediaId}.`);
  }
};

export const markAudioVideoProcessingFailed = async (
  kind: AudioVideoKind,
  mediaId: string,
  userId: string,
  errorMessage: string,
): Promise<void> => {
  const columns = lifecycleColumns[kind];

  await pool.query(
    `
    UPDATE media_files
    SET
      ${columns.status} = 'failed',
      ${columns.error} = $3,
      ${columns.started} = NULL,
      updated_at = NOW()
    WHERE id = $1
      AND user_id = $2
      AND ${columns.status} = 'processing'
    `,
    [mediaId, userId, errorMessage.slice(0, 5000)],
  );
};

export const findAudioVideoNeedingProcessing = async (
  kind: AudioVideoKind,
  limit = 50,
): Promise<AudioVideoJob[]> => {
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
    throw new Error("Media recovery limit must be between 1 and 500.");
  }

  const columns = lifecycleColumns[kind];

  const result = await pool.query<{
    media_id: string;
    user_id: string;
    storage_key: string;
    mime_type: string;
    duration_seconds: string;
  }>(
    `
    SELECT
      id AS media_id,
      user_id,
      storage_key,
      mime_type,
      duration_seconds
    FROM media_files
    WHERE ${columns.status} = 'pending'
      AND mime_type LIKE $1
    ORDER BY uploaded_at ASC
    LIMIT $2
    `,
    [`${columns.mimePrefix}%`, limit],
  );

  return result.rows.map((row) => ({
    mediaId: row.media_id,
    userId: row.user_id,
    storageKey: row.storage_key,
    mimeType: row.mime_type,
    durationSeconds: Number(row.duration_seconds),
  }));
};
