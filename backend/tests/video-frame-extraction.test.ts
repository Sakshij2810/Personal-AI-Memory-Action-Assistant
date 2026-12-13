import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  extractVideoFrames,
  getVideoFrameTimestamps,
} from "../services/ai/video/video-frame-extraction.service.js";
import { getMediaStorage } from "../services/storage/storage.service.js";

const MEDIA_ID = "a1b2c3d4-e5f6-4789-8123-456789abcdef";
const USER_ID = "b1c2d3e4-f5a6-4789-8123-456789abcdef";

const quotaMocks = vi.hoisted(() => ({
  reserveGeneratedStorage: vi.fn().mockResolvedValue(undefined),
  releaseGeneratedStorage: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../services/media-quota/media-quota.repository.js", () => quotaMocks);
let fixtureDirectory: string;
let videoPath: string;
let storageKey: string;

describe("Video frame extraction", () => {
  beforeAll(async () => {
    fixtureDirectory = await fs.mkdtemp(
      path.join(os.tmpdir(), "video-frame-test-"),
    );

    videoPath = path.join(fixtureDirectory, "synthetic-video.mp4");
    storageKey = `${MEDIA_ID}.mp4`;

    execFileSync("ffmpeg", [
      "-hide_banner",
      "-loglevel", "error",
      "-f", "lavfi",
      "-i", "color=c=blue:s=64x64:r=10",
      "-t", "12",
      "-c:v", "mpeg4",
      "-y",
      videoPath,
    ]);

    await getMediaStorage().putFile({
      area: "originals",
      key: storageKey,
      sourcePath: videoPath,
      contentType: "video/mp4",
    });
  }, 120_000);

  afterAll(async () => {
    if (fixtureDirectory) {
      await fs.rm(fixtureDirectory, { recursive: true, force: true });
    }

    await getMediaStorage().deleteFile("originals", storageKey);
    await getMediaStorage().deletePrefix("video-frames", MEDIA_ID);
  });

  it("samples short videos at the target interval", () => {
    expect(getVideoFrameTimestamps(25)).toEqual([0, 10, 20]);
  });

  it("caps frame sampling at 30 frames for long videos", () => {
    const timestamps = getVideoFrameTimestamps(1800);

    expect(timestamps).toHaveLength(30);
    expect(timestamps[0]).toBe(0);
    expect(timestamps[29]).toBe(1740);
  });

  it("rejects invalid and over-limit durations", () => {
    for (const duration of [0, -1, NaN, Infinity]) {
      expect(() => getVideoFrameTimestamps(duration)).toThrow(
        "Invalid video duration",
      );
    }

    expect(() => getVideoFrameTimestamps(1801)).toThrow(
      "30-minute processing limit",
    );
  });

  it("rejects invalid media IDs and unsafe storage paths", async () => {
    await expect(
      extractVideoFrames({
        mediaId: "../invalid",
        userId: USER_ID,
        storageKey,
        durationSeconds: 12,
      }),
    ).rejects.toThrow("Invalid media ID");

    await expect(
      extractVideoFrames({
        mediaId: MEDIA_ID,
        userId: USER_ID,
        storageKey: "../outside.mp4",
        durationSeconds: 12,
      }),
    ).rejects.toThrow("Invalid storage key.");
  });

  it("extracts timestamped JPEG frames using real FFmpeg", async () => {
    const frames = await extractVideoFrames({
      mediaId: MEDIA_ID,
      userId: USER_ID,
      storageKey,
      durationSeconds: 12,
    });

    expect(frames).toHaveLength(2);
    expect(frames.map((frame) => frame.timestampSeconds)).toEqual([0, 10]);

    for (const [index, frame] of frames.entries()) {
      expect(frame.frameIndex).toBe(index);
      expect(frame.sizeBytes).toBeGreaterThan(0);
      expect(frame.storageKey).toBe(
        `${MEDIA_ID}/frame-${String(index).padStart(3, "0")}.jpg`,
      );

      const image = await getMediaStorage().getFile(
        "video-frames",
        frame.storageKey,
      );

      expect(image.length).toBeGreaterThan(0);
      expect(image.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
    }

    expect(quotaMocks.reserveGeneratedStorage).toHaveBeenCalledTimes(2);
    expect(quotaMocks.reserveGeneratedStorage).toHaveBeenCalledWith(
      expect.objectContaining({
        area: "video-frames",
        mediaId: MEDIA_ID,
        userId: USER_ID,
        sizeBytes: expect.any(Number),
      }),
    );
  }, 120_000);

  it("removes partial output when extraction fails", async () => {
    // The successful extraction test uses the same media ID and frame keys.
    await getMediaStorage().deleteFile("originals", storageKey);
    await getMediaStorage().deletePrefix("video-frames", MEDIA_ID);

    await expect(
      extractVideoFrames({
        mediaId: MEDIA_ID,
        userId: USER_ID,
        storageKey: "missing-video.mp4",
        durationSeconds: 12,
      }),
    ).rejects.toThrow();

    await expect(
      getMediaStorage().fileExists(
        "video-frames",
        `${MEDIA_ID}/frame-000.jpg`,
      ),
    ).resolves.toBe(false);
  });
});
