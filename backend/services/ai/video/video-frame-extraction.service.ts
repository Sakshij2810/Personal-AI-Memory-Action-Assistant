import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";

import { getMediaStorage } from "../../../services/storage/storage.service.js";
import { env } from "../../../lib/env.js";
import {
  reserveGeneratedStorage,
  releaseGeneratedStorage,
} from "../../../services/media-quota/media-quota.repository.js";

const TARGET_INTERVAL_SECONDS = 10;
const MAX_FRAMES = 30;
const JPEG_QUALITY = 3;
const FFMPEG_TIMEOUT_MS = 60_000;
const MAX_VIDEO_DURATION_SECONDS = env.MAX_VIDEO_DURATION_MINUTES * 60;

export interface ExtractedVideoFrame {
  frameIndex: number;
  timestampSeconds: number;
  storageKey: string;
  sizeBytes: number;
}

function validateMediaId(mediaId: string): void {
  if (
    typeof mediaId !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      mediaId,
    )
  ) {
    throw new Error("Invalid media ID for video frame extraction.");
  }
}

export function getVideoFrameTimestamps(durationSeconds: number): number[] {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new Error("Invalid video duration for frame extraction.");
  }

  if (durationSeconds > MAX_VIDEO_DURATION_SECONDS) {
    throw new Error(`Video duration exceeds the ${env.MAX_VIDEO_DURATION_MINUTES}-minute processing limit.`);
  }

  const intervalSeconds = Math.max(
    TARGET_INTERVAL_SECONDS,
    durationSeconds / MAX_FRAMES,
  );

  const timestamps: number[] = [];

  for (
    let timestamp = 0;
    timestamp < durationSeconds && timestamps.length < MAX_FRAMES;
    timestamp += intervalSeconds
  ) {
    timestamps.push(Number(timestamp.toFixed(3)));
  }

  return timestamps;
}

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", args, {
      stdio: ["ignore", "ignore", "pipe"],
    });

    let stderr = "";
    let settled = false;

    const timeout = setTimeout(() => {
      child.kill("SIGKILL");
      finish(new Error("FFmpeg video frame extraction timed out."));
    }, FFMPEG_TIMEOUT_MS);

    timeout.unref();

    const finish = (error?: Error) => {
      if (settled) return;

      settled = true;
      clearTimeout(timeout);

      if (error) reject(error);
      else resolve();
    };

    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      stderr = (stderr + chunk).slice(-8192);
    });

    child.on("error", (error) => finish(error));

    child.on("close", (code) => {
      if (code !== 0) {
        finish(
          new Error(
            stderr.trim() || "FFmpeg video frame extraction failed.",
          ),
        );
        return;
      }

      finish();
    });
  });
}

export async function extractVideoFrames(input: {
  mediaId: string;
  userId: string;
  storageKey: string;
  durationSeconds: number;
}): Promise<ExtractedVideoFrame[]> {
  validateMediaId(input.mediaId);

  if (!input.storageKey) {
    throw new Error("Invalid video storage key.");
  }

  const timestamps = getVideoFrameTimestamps(input.durationSeconds);
  const temporaryDirectory = await fs.mkdtemp(
    path.join(os.tmpdir(), "memosphere-video-"),
  );
  const storage = getMediaStorage();
  const uploadedKeys: string[] = [];
  const reservedKeys: string[] = [];

  if (!input.userId) {
    await fs.rm(temporaryDirectory, { recursive: true, force: true });
    throw new Error("Invalid video frame quota owner.");
  }

  try {
    return await storage.withLocalFile(
      "originals",
      input.storageKey,
      async (videoPath) => {
        const videoStats = await fs.stat(videoPath);

        if (!videoStats.isFile() || videoStats.size === 0) {
          throw new Error("Video file is missing or empty.");
        }

        const frames: ExtractedVideoFrame[] = [];

        for (const [frameIndex, timestampSeconds] of timestamps.entries()) {
          const filename = `frame-${String(frameIndex).padStart(3, "0")}.jpg`;
          const outputPath = path.join(temporaryDirectory, filename);
          const storageKey = path.posix.join(input.mediaId, filename);

          await runFfmpeg([
            "-hide_banner",
            "-loglevel", "error",
            "-ss", timestampSeconds.toFixed(3),
            "-i", videoPath,
            "-frames:v", "1",
            "-q:v", String(JPEG_QUALITY),
            "-y",
            outputPath,
          ]);

          const frameStats = await fs.stat(outputPath);

          if (!frameStats.isFile() || frameStats.size === 0) {
            throw new Error(
              `FFmpeg produced an empty frame at ${timestampSeconds}s.`,
            );
          }

          const sizeBytes = frameStats.size;

          await reserveGeneratedStorage({
            area: "video-frames",
            storageKey,
            mediaId: input.mediaId,
            userId: input.userId,
            sizeBytes,
          });

          reservedKeys.push(storageKey);
          uploadedKeys.push(storageKey);

          await storage.putFile({
            area: "video-frames",
            key: storageKey,
            sourcePath: outputPath,
            contentType: "image/jpeg",
          });

          frames.push({
            frameIndex,
            timestampSeconds,
            storageKey,
            sizeBytes,
          });
        }

        return frames;
      },
    );
  } catch (error) {
    await Promise.allSettled([
      ...uploadedKeys.map((key) =>
        storage.deleteFile("video-frames", key),
      ),
      ...reservedKeys.map((key) =>
        releaseGeneratedStorage({
          area: "video-frames",
          storageKey: key,
          userId: input.userId,
        }),
      ),
    ]);
    throw error;
  } finally {
    await fs.rm(temporaryDirectory, { recursive: true, force: true });
  }
}
