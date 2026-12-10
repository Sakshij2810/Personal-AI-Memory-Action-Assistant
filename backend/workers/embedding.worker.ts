import { Worker } from "bullmq";

import bullmqRedis from "../shared/redis/bullmq-connection.js";
import pool from "../config/db.js";
import type { GenerateEmbeddingJobData } from "../queues/embedding.queue.js";

import {
  generateImageEmbedding,
  generateTextEmbedding,
} from "../services/ai/rag/embeddings/embedding.service.js";
import { saveMemoryEmbedding } from "../services/ai/rag/vector-store/embedding.repository.js";
import { recoverUnqueuedEmbeddingJobs } from "../helpers/embedding.helper.js";
import { getMediaStorage } from "../services/storage/storage.service.js";

export const embeddingWorker = new Worker<GenerateEmbeddingJobData>(
  "memory-embedding",
  async (job) => {
    const { mediaId, userId } = job.data;

    console.log(`Starting memory embedding generation: ${mediaId}`);

    const mediaResult = await pool.query<{
      storage_key: string;
      mime_type: string;
      description: string | null;
      manual_description: string | null;
      audio_processing_status: string | null;
      video_processing_status: string | null;
    }>(
      `
      SELECT
        media.storage_key,
        media.mime_type,
        analysis.description,
        media.manual_description,
        media.audio_processing_status,
        media.video_processing_status
      FROM media_files media
      LEFT JOIN media_analysis analysis
        ON analysis.media_file_id = media.id
       AND analysis.status = 'completed'
      WHERE media.id = $1
        AND media.user_id = $2
      `,
      [mediaId, userId],
    );

    if (!mediaResult.rowCount) {
      console.log(`Media ${mediaId} unavailable. Skipping.`);
      return { success: true, skipped: true, mediaId };
    }

    const media = mediaResult.rows[0];

    // User-provided descriptions are embedded independently of AI analysis
    // and media-specific processing, including for PDFs.
    if (media.manual_description?.trim()) {
      const manualDescription = media.manual_description.trim();
      const manualEmbedding = await generateTextEmbedding(manualDescription);

      await saveMemoryEmbedding({
        userId,
        mediaId,
        type: "text",
        sourceType: "manual_description",
        content: manualDescription,
        sourceMetadata: { source: "media_files.manual_description" },
        embedding: manualEmbedding,
      });
    }

    if (media.mime_type.startsWith("image/")) {
      if (media.description?.trim()) {
        const textEmbedding = await generateTextEmbedding(media.description);
        await saveMemoryEmbedding({
          userId,
          mediaId,
          type: "text",
          sourceType: "media_description",
          content: media.description.trim(),
          embedding: textEmbedding,
        });
      }

      const imageBuffer = await getMediaStorage().getFile(
        "originals",
        media.storage_key,
      );
      const imageEmbedding = await generateImageEmbedding(
        imageBuffer,
        media.mime_type,
      );

      await saveMemoryEmbedding({
        userId,
        mediaId,
        type: "image",
        sourceType: "media_image",
        content: null,
        embedding: imageEmbedding,
      });

      console.log(`Image memory embeddings completed: ${mediaId}`);
      return { success: true, mediaId, sourceType: "image" };
    }

    if (media.mime_type.startsWith("audio/")) {
      if (media.audio_processing_status !== "completed") {
        return { success: true, skipped: true, mediaId, reason: "audio_not_completed" };
      }

      const segments = await pool.query<{
        segment_index: number;
        start_seconds: string;
        end_seconds: string;
        transcript_text: string;
      }>(
        `
        SELECT segment_index, start_seconds, end_seconds, transcript_text
        FROM audio_transcript_segments
        WHERE media_file_id = $1 AND user_id = $2
        ORDER BY segment_index
        `,
        [mediaId, userId],
      );

      let embeddedCount = 0;

      for (const segment of segments.rows) {
        const content = segment.transcript_text.trim();
        if (!content) continue;

        const embedding = await generateTextEmbedding(content);

        await saveMemoryEmbedding({
          userId,
          mediaId,
          type: "text",
          sourceType: "audio_transcript",
          chunkIndex: segment.segment_index,
          content,
          sourceMetadata: {
            segmentIndex: segment.segment_index,
            startSeconds: Number(segment.start_seconds),
            endSeconds: Number(segment.end_seconds),
          },
          embedding,
        });

        embeddedCount += 1;
      }

      console.log(`Audio transcript embeddings completed: ${mediaId} (${embeddedCount})`);
      return { success: true, mediaId, sourceType: "audio_transcript", embeddedCount };
    }

    if (media.mime_type.startsWith("video/")) {
      if (media.video_processing_status !== "completed") {
        return { success: true, skipped: true, mediaId, reason: "video_not_completed" };
      }

      const scenes = await pool.query<{
        id: string;
        scene_index: number;
        start_seconds: string;
        end_seconds: string;
        description: string;
        frame_storage_key: string;
      }>(
        `
        SELECT id, scene_index, start_seconds, end_seconds, description, frame_storage_key
        FROM video_scenes
        WHERE media_file_id = $1 AND user_id = $2
        ORDER BY scene_index
        `,
        [mediaId, userId],
      );

      let embeddedCount = 0;

      for (const scene of scenes.rows) {
        const content = scene.description.trim();
        if (!content) continue;

        const embedding = await generateTextEmbedding(content);

        await saveMemoryEmbedding({
          userId,
          mediaId,
          type: "text",
          sourceType: "video_scene",
          chunkIndex: scene.scene_index,
          content,
          sourceMetadata: {
            sceneId: scene.id,
            sceneIndex: scene.scene_index,
            startSeconds: Number(scene.start_seconds),
            endSeconds: Number(scene.end_seconds),
            frameStorageKey: scene.frame_storage_key,
          },
          embedding,
        });

        embeddedCount += 1;
      }

      console.log(`Video scene embeddings completed: ${mediaId} (${embeddedCount})`);
      return { success: true, mediaId, sourceType: "video_scene", embeddedCount };
    }

    console.log(`Unsupported embedding MIME type: ${media.mime_type}`);
    return { success: true, skipped: true, mediaId, reason: "unsupported_mime_type" };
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
