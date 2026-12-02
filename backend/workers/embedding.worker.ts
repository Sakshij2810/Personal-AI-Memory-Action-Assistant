// backend/workers/embedding.worker.ts

import { Worker } from "bullmq";
import { readFile } from "node:fs/promises";
import path from "node:path";

import bullmqRedis from "../shared/redis/bullmq-connection.js";
import { mediaStorageDir } from "../config/media-storage.js";
import pool from "../config/db.js";

import type { GenerateEmbeddingJobData } from "../queues/embedding.queue.js";

import {
  generateImageEmbedding,
  generateTextEmbedding,
} from "../services/ai/rag/embeddings/embedding.service.js";
import { saveMemoryEmbedding } from "../services/ai/rag/vector-store/embedding.repository.js";
import { recoverUnqueuedEmbeddingJobs } from "../helpers/embedding.helper.js";

export const embeddingWorker = new Worker<GenerateEmbeddingJobData>(
  "memory-embedding",
  async (job) => {
    const { mediaId, userId } = job.data;

    console.log(`Starting memory embedding generation: ${mediaId}`);

    const result = await pool.query<{
      storage_key: string;
      mime_type: string;
      description: string | null;
    }>(
      `
      SELECT
        media.storage_key,
        media.mime_type,
        analysis.description
      FROM media_files media
      INNER JOIN media_analysis analysis
        ON analysis.media_file_id = media.id
      WHERE media.id = $1
        AND media.user_id = $2
        AND analysis.status = 'completed'
      `,
      [mediaId, userId],
    );

    if (!result.rowCount) {
      console.log(`Media ${mediaId} unavailable or not analyzed. Skipping.`);
      return { success: true, skipped: true, mediaId };
    }

    const { storage_key, mime_type, description } = result.rows[0];

    const imagePath = path.resolve(mediaStorageDir, storage_key);
    const relativePath = path.relative(mediaStorageDir, imagePath);

    const isSafePath =
      relativePath !== "" &&
      relativePath !== ".." &&
      !relativePath.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relativePath);

    if (!isSafePath) {
      throw new Error("Invalid image storage path.");
    }

    if (!mime_type.startsWith("image/")) {
      throw new Error(`Unsupported embedding MIME type: ${mime_type}`);
    }

    if (description?.trim()) {
      const textEmbedding = await generateTextEmbedding(description);

      await saveMemoryEmbedding({
        userId,
        mediaId,
        type: "text",
        content: description.trim(),
        embedding: textEmbedding,
      });
    }

    const imageBuffer = await readFile(imagePath);
    const imageEmbedding = await generateImageEmbedding(imageBuffer, mime_type);

    await saveMemoryEmbedding({
      userId,
      mediaId,
      type: "image",
      content: null,
      embedding: imageEmbedding,
    });

    console.log(`Memory embeddings completed: ${mediaId}`);

    return { success: true, mediaId };
  },
  {
    connection: bullmqRedis,
    concurrency: 1,
  },
);

let isRecoveryRunning = false;
let recoveryInterval: ReturnType<typeof setInterval> | undefined;

async function runEmbeddingRecovery() {
  if (isRecoveryRunning) return;

  isRecoveryRunning = true;

  try {
    await recoverUnqueuedEmbeddingJobs();
  } catch (error) {
    console.error("Memory embedding recovery failed:", error);
  } finally {
    isRecoveryRunning = false;
  }
}

embeddingWorker.on("ready", () => {
  console.log("Memory embedding worker is ready and waiting for jobs...");

  void runEmbeddingRecovery();

  if (!recoveryInterval) {
    recoveryInterval = setInterval(() => {
      void runEmbeddingRecovery();
    }, 30_000);
  }
});

embeddingWorker.on("active", (job) => {
  console.log(`Embedding job ${job.id} is ACTIVE`);
});

embeddingWorker.on("completed", (job) => {
  console.log(`Embedding job ${job.id} COMPLETED`);
});

embeddingWorker.on("failed", (job, error) => {
  console.error(`Embedding job ${job?.id} FAILED:`, error.message);
});

embeddingWorker.on("error", (error) => {
  console.error("Memory embedding worker error:", error);
});

export async function closeEmbeddingWorker() {
  if (recoveryInterval) {
    clearInterval(recoveryInterval);
    recoveryInterval = undefined;
  }

  await embeddingWorker.close();
  console.log("Memory embedding worker closed successfully.");
}
