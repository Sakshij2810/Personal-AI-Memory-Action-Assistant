import path from "node:path";
import pool from "../../config/db.js";
import {
  acquireUserQuotaLock,
  finalizeGeneratedStorageReservations,
  type GeneratedStorageInput,
} from "../media-quota/media-quota.repository.js";

export interface VideoSceneInput {
  sceneIndex: number;
  startSeconds: number;
  endSeconds: number;
  description: string;
  frameStorageKey: string;
}

export async function persistVideoScenes(input: {
  mediaId: string;
  userId: string;
  scenes: VideoSceneInput[];
  generatedStorage?: GeneratedStorageInput[];
}): Promise<number> {
  if (!input.mediaId || !input.userId || input.scenes.length === 0) {
    throw new Error("Video scene persistence requires media and scene data.");
  }

  for (const scene of input.scenes) {
    const startSeconds = Number(scene.startSeconds.toFixed(3));
    const endSeconds = Number(scene.endSeconds.toFixed(3));
    const frameKey = scene.frameStorageKey;

    if (
      !Number.isInteger(scene.sceneIndex) ||
      scene.sceneIndex < 0 ||
      !Number.isFinite(scene.startSeconds) ||
      !Number.isFinite(scene.endSeconds) ||
      scene.startSeconds < 0 ||
      scene.endSeconds <= scene.startSeconds ||
      endSeconds <= startSeconds ||
      !scene.description.trim() ||
      typeof frameKey !== "string" ||
      !frameKey.trim() ||
      frameKey.includes("\\0") ||
      frameKey.includes("\\\\") ||
      path.posix.isAbsolute(frameKey) ||
      path.posix.normalize(frameKey) !== frameKey ||
      frameKey.split("/").some((part) => part === "." || part === "..")
    ) {
      throw new Error("Invalid video scene data.");
    }
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await acquireUserQuotaLock(client, input.userId);

    const mediaResult = await client.query(
      `
      SELECT id, duration_seconds
      FROM media_files
      WHERE id = $1
        AND user_id = $2
        AND mime_type LIKE 'video/%'
        AND video_processing_status = 'processing'
      FOR UPDATE
      `,
      [input.mediaId, input.userId],
    );

    if (mediaResult.rowCount !== 1) {
      throw new Error(
        "Video record not found, not owned by user, or not processing.",
      );
    }

    const durationSeconds = Number(mediaResult.rows[0].duration_seconds);

    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
      throw new Error("Video record has an invalid duration.");
    }

    for (const scene of input.scenes) {
      if (
        Number(scene.startSeconds.toFixed(3)) < 0 ||
        Number(scene.endSeconds.toFixed(3)) > durationSeconds
      ) {
        throw new Error("Video scene timestamps exceed media duration.");
      }
    }

    await client.query(
      `
      DELETE FROM video_scenes
      WHERE media_file_id = $1
        AND user_id = $2
      `,
      [input.mediaId, input.userId],
    );

    for (const scene of input.scenes) {
      await client.query(
        `
        INSERT INTO video_scenes (
          media_file_id,
          user_id,
          scene_index,
          start_seconds,
          end_seconds,
          description,
          frame_storage_key
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        `,
        [
          input.mediaId,
          input.userId,
          scene.sceneIndex,
          scene.startSeconds,
          scene.endSeconds,
          scene.description.trim(),
          scene.frameStorageKey,
        ],
      );
    }

    if (input.generatedStorage) {
      if (
        input.generatedStorage.some(
          (item) =>
            item.area !== "video-frames" ||
            item.mediaId !== input.mediaId ||
            item.userId !== input.userId,
        )
      ) {
        throw new Error("Invalid generated video frame accounting data.");
      }

      await finalizeGeneratedStorageReservations(
        client,
        input.generatedStorage,
      );
    }

    await client.query("COMMIT");

    return input.scenes.length;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
