// backend/workers/media.worker.ts

import { Worker } from "bullmq";
import bullmqRedis from "../shared/redis/bullmq-connection.js";
import pool from "../config/db.js";
import sharp from "sharp";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getMediaStorage } from "../services/storage/storage.service.js";
import {
  reserveGeneratedStorage,
  finalizeGeneratedStorage,
  releaseGeneratedStorage,
} from "../services/media-quota/media-quota.repository.js";
import {
  recoverStuckProcessingJobs,
  recoverUnqueuedMediaJobs,
} from "../helpers/thumbnail.helper.js";
/* One important operational point: Keep the worker running in its own terminal. Your Express server and worker will be separate running processes.
 */

//  Create BullMQ worker
export const mediaWorker = new Worker(
  "media-processing",
  /* 1. name of queue
      - It must match the queue name we used in media.queue.ts.
      - The worker doesn't need to import the queue instance itself. It connects to the same named queue through Redis.
   */

  // 2. processing function
  async (job) => {
    const { mediaId, userId, storageKey } = job.data;

    const mediaResult = await pool.query(
      `
  SELECT id, mime_type
  FROM media_files
  WHERE id = $1 AND user_id = $2
  `,
      [mediaId, userId],
    );

    if (mediaResult.rowCount === 0) {
      console.log(`Media ${mediaId} was deleted. Skipping job.`);
      return { success: true, skipped: true, mediaId };
    }

    const { mime_type } = mediaResult.rows[0];
    const allowedImageMimeTypes = ["image/jpeg", "image/png", "image/webp"];

    if (!allowedImageMimeTypes.includes(mime_type)) {
      console.log(
        `Skipping thumbnail processing for ${mediaId}: unsupported MIME type ${mime_type}.`,
      );
      return {
        success: true,
        skipped: true,
        reason: "unsupported_mime_type",
        mediaId,
      };
    }

    console.log(`Processing media: ${mediaId}`);

    // 1. Mark the media as processing.
    await pool.query(
      `UPDATE media_files
       SET processing_status = 'processing',
       processing_started_at = NOW(),
       updated_at = NOW()
       WHERE id = $1 AND user_id = $2`,
      [mediaId, userId],
    );

    const storage = getMediaStorage();
    const thumbnailKey = `${mediaId}.webp`;
    const temporaryDirectory = await mkdtemp(
      join(tmpdir(), "memosphere-thumbnail-"),
    );
    const thumbnailPath = join(temporaryDirectory, thumbnailKey);

    try {
      const generated = await storage.withLocalFile(
        "originals",
        storageKey,
        async (originalPath) => {
          const metadata = await sharp(originalPath).metadata();

          const thumbnailResult = await sharp(originalPath)
            .resize({
              width: 300,
              withoutEnlargement: true,
            })
            .webp({ quality: 80 })
            .toFile(thumbnailPath);

          return { metadata, thumbnailSize: thumbnailResult.size };
        },
      );

      const reservation = {
        area: "thumbnails" as const,
        storageKey: thumbnailKey,
        mediaId,
        userId,
        sizeBytes: generated.thumbnailSize,
      };

      await reserveGeneratedStorage(reservation);

      let finalized = false;
      let putAttempted = false;

      const cleanupThumbnail = async () => {
        try {
          await storage.deleteFile("thumbnails", thumbnailKey);

          await pool.query(
            `DELETE FROM media_storage_objects
             WHERE area = 'thumbnails'
               AND storage_key = $1
               AND media_id = $2
               AND user_id = $3`,
            [thumbnailKey, mediaId, userId],
          );

          await releaseGeneratedStorage({
            area: "thumbnails",
            storageKey: thumbnailKey,
            userId,
          });
        } catch (cleanupError) {
          console.error(
            "Thumbnail cleanup failed; retaining quota accounting:",
            cleanupError,
          );

          if (putAttempted && !finalized) {
            try {
              await finalizeGeneratedStorage(reservation);
              finalized = true;
            } catch (accountingError) {
              console.error(
                "Could not finalize thumbnail quota accounting:",
                accountingError,
              );
            }
          }
        }
      };

      try {
        putAttempted = true;
        await storage.putFile({
          area: "thumbnails",
          key: thumbnailKey,
          sourcePath: thumbnailPath,
          contentType: "image/webp",
        });

        const finalizedSuccessfully = await finalizeGeneratedStorage(
          reservation,
          {
            width: generated.metadata.width ?? null,
            height: generated.metadata.height ?? null,
            format: generated.metadata.format ?? null,
          },
        );

        if (!finalizedSuccessfully) {
          await cleanupThumbnail();
          console.log(`Media ${mediaId} was deleted during processing.`);
          return { success: true, skipped: true, mediaId };
        }

        finalized = true;
      } catch (error) {
        await cleanupThumbnail();
        throw error;
      }

      console.log(`Media \${mediaId} processed successfully!`);

      return {
        success: true,
        mediaId,
        thumbnailKey,
        width: generated.metadata.width,
        height: generated.metadata.height,
        thumbnailSize: generated.thumbnailSize,
      };
    } finally {
      await rm(temporaryDirectory, { recursive: true, force: true });
    }

  },

  // 3. connection with redis and concurrency:1 (only perform 1 job at a time)
  {
    connection: bullmqRedis,
    concurrency: 1,
  },
);

// Connect recovery to the worker

/*
PostgreSQL status	  BullMQ state	           Recovery action
processing (stale)	Job missing	             Recreate job
processing (stale)	active	                Let BullMQ handle stalled-job detection
processing (stale)	waiting / delayed. 	   Let worker process it
processing (stale)	failed	Reconcile      PostgreSQL to failed
processing (stale)	completed	             Log inconsistency; don't blindly reprocess
*/

let isRecoveryRunning = false;

const runMediaRecovery = async () => {
  // Prevent overlapping recovery executions.
  if (isRecoveryRunning) return;
  isRecoveryRunning = true;

  try {
    await recoverUnqueuedMediaJobs();
    await recoverStuckProcessingJobs();
  } catch (error) {
    console.error("Media recovery failed:", error);
  } finally {
    isRecoveryRunning = false;
  }
};

// Worker lifecycle events

let recoveryInterval: ReturnType<typeof setInterval> | undefined;

mediaWorker.on("ready", () => {
  console.log("Media worker is ready and waiting for jobs...");

  // Run recovery immediately.
  void runMediaRecovery();

  // Repeat recovery every 30 seconds.
  if (!recoveryInterval) {
    recoveryInterval = setInterval(() => {
      void runMediaRecovery();
    }, 30_000);
  }
});

mediaWorker.on("active", (job) => {
  console.log(`Job ${job.id} is now ACTIVE`);
});

mediaWorker.on("completed", (job, result) => {
  console.log(`Job ${job.id} is now COMPLETED`);
  console.log("Result:", result);
});

mediaWorker.on("failed", async (job, error) => {
  console.error(`Job ${job?.id} FAILED:`, error.message);

  if (!job) return;

  const maxAttempts = job.opts.attempts ?? 1;

  // Check whether all attempts have been exhausted.
  if (job.attemptsMade >= maxAttempts) {
    const { mediaId, userId } = job.data;

    console.log(`All attempts exhausted for media: ${mediaId}`);

    try {
      await pool.query(
        `UPDATE media_files
         SET processing_status = 'failed',
             processing_started_at = NULL,
             updated_at = NOW()
         WHERE id = $1 AND user_id = $2`,
        [mediaId, userId],
      );

      console.log(`Media ${mediaId} marked as FAILED in PostgreSQL`);
    } catch (dbError) {
      console.error("Failed to update media status:", dbError);
    }
  } else {
    console.log(
      `Retrying job... Attempt ${job.attemptsMade} of ${maxAttempts}`,
    );
  }
});

mediaWorker.on("error", (error) => {
  console.error("Worker error:", error);
});

// This lets automated tests stop the worker and its recovery interval cleanly.
export const closeMediaWorker = async () => {
  if (recoveryInterval) {
    clearInterval(recoveryInterval);
    recoveryInterval = undefined;
  }

  await mediaWorker.close();

  console.log("Media worker closed successfully.");
};
