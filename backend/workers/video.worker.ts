import { Worker } from "bullmq";

import bullmqRedis from "../shared/redis/bullmq-connection.js";
import { getMediaStorage } from "../services/storage/storage.service.js";
import {
  discardGeneratedStorageForMedia,
} from "../services/media-quota/media-quota.repository.js";

import type { ProcessVideoJobData } from "../queues/video-processing.queue.js";

import {
  claimAudioVideoProcessing,
  findAudioVideoJob,
  markAudioVideoProcessingCompleted,
  markAudioVideoProcessingFailed,
} from "../services/audio-video/audio-video.repository.js";

import { extractVideoFrames } from "../services/ai/video/video-frame-extraction.service.js";
import { analyzeVideoFrames } from "../services/ai/video/video-scene-analysis.service.js";
import { persistVideoScenes } from "../services/audio-video/video-scene.repository.js";
import { recoverUnqueuedVideoJobs } from "../helpers/video-processing.helper.js";
import { registerAIProviders } from "../services/ai/image-analysis/register.js";

registerAIProviders();

export const videoWorker = new Worker<ProcessVideoJobData>(
  "video-processing",
  async (job) => {
    const { mediaId, userId } = job.data;

    const claimed = await claimAudioVideoProcessing(
      "video",
      mediaId,
      userId,
    );

    if (!claimed) {
      return { success: true, skipped: true, mediaId };
    }

    try {
      const media = await findAudioVideoJob("video", mediaId, userId);

      if (!media) {
        throw new Error("Video record not found after processing claim.");
      }

      if (!media.mimeType.startsWith("video/")) {
        throw new Error("Unsupported video MIME type.");
      }

      if (!media.storageKey) {
        throw new Error("Invalid video storage key.");
      }

      const frames = await extractVideoFrames({
        mediaId,
        userId,
        storageKey: media.storageKey,
        durationSeconds: media.durationSeconds,
      });

      if (frames.length === 0) {
        throw new Error("Video frame extraction produced no frames.");
      }

      const scenes = await analyzeVideoFrames({
        frames,
        durationSeconds: media.durationSeconds,
      });

      if (scenes.length === 0) {
        throw new Error("Video scene analysis produced no scenes.");
      }

      const generatedStorage =
        frames.every((frame) => Number.isSafeInteger(frame.sizeBytes) && frame.sizeBytes > 0)
          ? frames.map((frame) => ({
              area: "video-frames" as const,
              storageKey: frame.storageKey,
              mediaId,
              userId,
              sizeBytes: frame.sizeBytes,
            }))
          : undefined;

      if (
        frames.some((frame) => frame.sizeBytes !== undefined) &&
        !generatedStorage
      ) {
        throw new Error("Video frame sizes are incomplete or invalid.");
      }

      const sceneCount = await persistVideoScenes({
        mediaId,
        userId,
        scenes,
        generatedStorage,
      });

      await markAudioVideoProcessingCompleted(
        "video",
        mediaId,
        userId,
      );

      return {
        success: true,
        mediaId,
        frameCount: frames.length,
        sceneCount,
      };
    } catch (error) {
      try {
        await getMediaStorage().deletePrefix("video-frames", mediaId);
      } catch (cleanupError) {
        console.error(
          `Failed to clean up video frames for ${mediaId}:`,
          cleanupError,
        );
      }

      try {
        await discardGeneratedStorageForMedia(
          "video-frames",
          mediaId,
          userId,
        );
      } catch (cleanupError) {
        console.error(
          `Failed to clean up video frame quota records for ${mediaId}:`,
          cleanupError,
        );
      }

      await markAudioVideoProcessingFailed(
        "video",
        mediaId,
        userId,
        error instanceof Error ? error.message : String(error),
      );

      throw error;
    }
  },
  {
    connection: bullmqRedis,
    concurrency: 1,
  },
);

let isRecoveryRunning = false;
let recoveryInterval: ReturnType<typeof setInterval> | undefined;

async function runVideoRecovery() {
  if (isRecoveryRunning) return;

  isRecoveryRunning = true;

  try {
    await recoverUnqueuedVideoJobs();
  } catch (error) {
    console.error("Video processing recovery failed:", error);
  } finally {
    isRecoveryRunning = false;
  }
}

videoWorker.on("ready", () => {
  console.log("Video processing worker is ready.");

  void runVideoRecovery();

  if (!recoveryInterval) {
    recoveryInterval = setInterval(() => {
      void runVideoRecovery();
    }, 30_000);
  }
});

videoWorker.on("active", (job) => {
  console.log(`Video job ${job.id} is ACTIVE`);
});

videoWorker.on("completed", (job) => {
  console.log(`Video job ${job.id} COMPLETED`);
});

videoWorker.on("failed", (job, error) => {
  console.error(`Video job ${job?.id} FAILED:`, error.message);
});

videoWorker.on("error", (error) => {
  console.error("Video processing worker error:", error);
});

export async function closeVideoWorker() {
  if (recoveryInterval) {
    clearInterval(recoveryInterval);
    recoveryInterval = undefined;
  }

  await videoWorker.close();
  console.log("Video processing worker closed.");
}
