import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";

import {
  mediaStorageDir,
  videoFrameStorageDir,
} from "../../../config/media-storage.js";

const TARGET_INTERVAL_SECONDS = 10;
const MAX_FRAMES = 30;
const JPEG_QUALITY = 3;
const FFMPEG_TIMEOUT_MS = 60_000;

export interface ExtractedVideoFrame {
  frameIndex: number;
  timestampSeconds: number;
  storageKey: string;
  absolutePath: string;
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

function resolveVideoPath(storageKey: string): string {
  if (
    !storageKey ||
    path.isAbsolute(storageKey) ||
    storageKey.includes("\0")
  ) {
    throw new Error("Invalid video storage path.");
  }

  const videoPath = path.resolve(mediaStorageDir, storageKey);
  const relativePath = path.relative(mediaStorageDir, videoPath);

  if (
    !relativePath ||
    relativePath === ".." ||
    relativePath.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relativePath)
  ) {
    throw new Error("Invalid video storage path.");
  }

  return videoPath;
}

export function getVideoFrameTimestamps(durationSeconds: number): number[] {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new Error("Invalid video duration for frame extraction.");
  }

  if (durationSeconds > 30 * 60) {
    throw new Error("Video duration exceeds the 30-minute processing limit.");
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
  storageKey: string;
  durationSeconds: number;
}): Promise<ExtractedVideoFrame[]> {
  validateMediaId(input.mediaId);

  const videoPath = resolveVideoPath(input.storageKey);
  const timestamps = getVideoFrameTimestamps(input.durationSeconds);

  const videoDirectory = path.join(videoFrameStorageDir, input.mediaId);

  const relativeDirectory = path.relative(videoFrameStorageDir, videoDirectory);

  if (
    relativeDirectory !== input.mediaId ||
    path.isAbsolute(relativeDirectory)
  ) {
    throw new Error("Invalid video frame output directory.");
  }

  await fs.mkdir(videoDirectory, { recursive: true });

  const frames: ExtractedVideoFrame[] = [];

  try {
    const videoStats = await fs.stat(videoPath);

    if (!videoStats.isFile() || videoStats.size === 0) {
      throw new Error("Video file is missing or empty.");
    }

    for (const [frameIndex, timestampSeconds] of timestamps.entries()) {
      const filename = `frame-${String(frameIndex).padStart(3, "0")}.jpg`;
      const outputPath = path.join(videoDirectory, filename);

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

      frames.push({
        frameIndex,
        timestampSeconds,
        storageKey: path.posix.join(input.mediaId, filename),
        absolutePath: outputPath,
      });
    }

    return frames;
  } catch (error) {
    await fs.rm(videoDirectory, { recursive: true, force: true });
    throw error;
  }
}
