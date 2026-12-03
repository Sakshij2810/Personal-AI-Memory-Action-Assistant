import { Worker } from "bullmq";
import path from "node:path";
import fs from "node:fs/promises";

import bullmqRedis from "../shared/redis/bullmq-connection.js";
import { mediaStorageDir } from "../config/media-storage.js";

import type { ProcessAudioJobData } from "../queues/audio-processing.queue.js";

import {
  claimAudioVideoProcessing,
  findAudioVideoJob,
  markAudioVideoProcessingFailed,
} from "../services/audio-video/audio-video.repository.js";

import { transcribeAudioWithChunks } from "../services/ai/audio/audio-chunking.service.js";
import { segmentTranscribedWords } from "../services/ai/audio/audio-transcript-segmentation.service.js";
import { persistAudioTranscript } from "../services/audio-video/audio-transcript.repository.js";
import { recoverUnqueuedAudioJobs } from "../helpers/audio-processing.helper.js";

export const audioWorker = new Worker<ProcessAudioJobData>(
  "audio-processing",
  async (job) => {
    const { mediaId, userId } = job.data;

    const claimed = await claimAudioVideoProcessing(
      "audio",
      mediaId,
      userId,
    );

    if (!claimed) {
      return { success: true, skipped: true, mediaId };
    }

    try {
      const media = await findAudioVideoJob("audio", mediaId, userId);

      if (!media) {
        throw new Error("Audio record not found after processing claim.");
      }

      if (!media.mimeType.startsWith("audio/")) {
        throw new Error("Unsupported audio MIME type.");
      }

      const audioPath = path.resolve(mediaStorageDir, media.storageKey);
      const relativePath = path.relative(mediaStorageDir, audioPath);

      if (
        relativePath === "" ||
        relativePath === ".." ||
        relativePath.startsWith(`..${path.sep}`) ||
        path.isAbsolute(relativePath)
      ) {
        throw new Error("Invalid audio storage path.");
      }

      let stats: Awaited<ReturnType<typeof fs.stat>>;

      try {
        stats = await fs.stat(audioPath);
      } catch (error) {
        if (
          error instanceof Error &&
          "code" in error &&
          error.code === "ENOENT"
        ) {
          throw new Error("Audio file is missing or empty.");
        }

        throw error;
      }

      if (!stats.isFile() || stats.size === 0) {
        throw new Error("Audio file is missing or empty.");
      }

      const words = await transcribeAudioWithChunks(
        audioPath,
        media.mimeType,
        media.durationSeconds,
      );

      const segments = segmentTranscribedWords(
        words,
        media.durationSeconds,
      );

      if (segments.length === 0) {
        throw new Error("Audio transcription produced no usable segments.");
      }

      const segmentCount = await persistAudioTranscript({
        mediaId,
        userId,
        segments: segments.map((segment) => ({
          startSeconds: segment.startSeconds,
          endSeconds: segment.endSeconds,
          text: segment.transcriptText,
          ...(segment.speaker ? { speaker: segment.speaker } : {}),
        })),
      });

      return {
        success: true,
        mediaId,
        wordCount: words.length,
        segmentCount,
      };
    } catch (error) {
      await markAudioVideoProcessingFailed(
        "audio",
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

async function runAudioRecovery() {
  if (isRecoveryRunning) return;

  isRecoveryRunning = true;

  try {
    await recoverUnqueuedAudioJobs();
  } catch (error) {
    console.error("Audio processing recovery failed:", error);
  } finally {
    isRecoveryRunning = false;
  }
}

audioWorker.on("ready", () => {
  console.log("Audio processing worker is ready.");

  void runAudioRecovery();

  if (!recoveryInterval) {
    recoveryInterval = setInterval(() => {
      void runAudioRecovery();
    }, 30_000);
  }
});

audioWorker.on("active", (job) => {
  console.log(`Audio job ${job.id} is ACTIVE`);
});

audioWorker.on("completed", (job) => {
  console.log(`Audio job ${job.id} COMPLETED`);
});

audioWorker.on("failed", (job, error) => {
  console.error(`Audio job ${job?.id} FAILED:`, error.message);
});

audioWorker.on("error", (error) => {
  console.error("Audio processing worker error:", error);
});

export async function closeAudioWorker() {
  if (recoveryInterval) {
    clearInterval(recoveryInterval);
    recoveryInterval = undefined;
  }

  await audioWorker.close();
  console.log("Audio processing worker closed.");
}
