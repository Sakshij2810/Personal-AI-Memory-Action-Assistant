import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

import pool from "../config/db.js";
import redis from "../shared/redis/redis.js";
import bullmqRedis from "../shared/redis/bullmq-connection.js";
import { env } from "../lib/env.js";
import {
  mediaStorageDir,
  videoFrameStorageDir,
} from "../config/media-storage.js";
import { assertTestDatabase } from "./setup/test-db.js";

vi.mock("../services/ai/video/video-frame-extraction.service.js", () => ({
  extractVideoFrames: vi.fn(),
}));

vi.mock("../services/ai/video/video-scene-analysis.service.js", () => ({
  analyzeVideoFrames: vi.fn(),
}));

import { extractVideoFrames } from "../services/ai/video/video-frame-extraction.service.js";
import { analyzeVideoFrames } from "../services/ai/video/video-scene-analysis.service.js";

import videoProcessingQueue from "../queues/video-processing.queue.js";

import {
  videoWorker,
  closeVideoWorker,
} from "../workers/video.worker.js";

describe("Video processing worker integration tests", () => {
  let userId: string;
  let jobIds: string[] = [];
  let mediaIds: string[] = [];

  const mockFrames = [
    {
      frameIndex: 0,
      timestampSeconds: 0,
      storageKey: "video-id/frame-000.jpg",
      absolutePath: "/tmp/video-frame-000.jpg",
    },
    {
      frameIndex: 1,
      timestampSeconds: 10,
      storageKey: "video-id/frame-001.jpg",
      absolutePath: "/tmp/video-frame-001.jpg",
    },
  ];

  const mockScenes = [
    {
      sceneIndex: 0,
      startSeconds: 0,
      endSeconds: 10,
      description: "A person enters a room.",
      frameStorageKey: "video-id/frame-000.jpg",
    },
    {
      sceneIndex: 1,
      startSeconds: 10,
      endSeconds: 20,
      description: "The person sits down.",
      frameStorageKey: "video-id/frame-001.jpg",
    },
  ];

  beforeAll(async () => {
    await assertTestDatabase();

    const redisUrl = new URL(env.REDIS_URL);

    if (redisUrl.pathname !== "/1") {
      throw new Error("Unsafe Redis database. Expected /1.");
    }

    await redis.ping();
    await bullmqRedis.ping();

    await videoProcessingQueue.waitUntilReady();
    await videoWorker.waitUntilReady();

    await fs.mkdir(mediaStorageDir, { recursive: true });
    await fs.mkdir(videoFrameStorageDir, { recursive: true });
  });

  beforeEach(async () => {
    jobIds = [];
    mediaIds = [];

    vi.mocked(extractVideoFrames).mockReset();
    vi.mocked(analyzeVideoFrames).mockReset();

    vi.mocked(extractVideoFrames).mockResolvedValue(mockFrames);
    vi.mocked(analyzeVideoFrames).mockResolvedValue(mockScenes);

    const uid = `video-worker-${crypto.randomUUID()}`;

    const result = await pool.query(
      `
      INSERT INTO users (firebase_uid, email, display_name)
      VALUES ($1, $2, $3)
      RETURNING id
      `,
      [uid, `${uid}@example.com`, "Video Worker Test"],
    );

    userId = result.rows[0].id;
  });

  afterEach(async () => {
    for (const mediaId of mediaIds) {
      const media = await pool.query(
        `SELECT storage_key FROM media_files WHERE id = $1`,
        [mediaId],
      );

      if (media.rows[0]?.storage_key) {
        await fs.rm(
          path.join(mediaStorageDir, media.rows[0].storage_key),
          { force: true },
        );
      }

      await fs.rm(path.join(videoFrameStorageDir, mediaId), {
        recursive: true,
        force: true,
      });
    }

    for (const jobId of jobIds) {
      const job = await videoProcessingQueue.getJob(jobId);

      if (job) {
        try {
          if ((await job.getState()) !== "active") {
            await job.remove();
          }
        } catch {
          // Ignore jobs that are no longer removable.
        }
      }
    }

    await pool.query("DELETE FROM users WHERE id = $1", [userId]);
  });

  afterAll(async () => {
    await closeVideoWorker();
    await videoProcessingQueue.close();
    await bullmqRedis.quit();
    await redis.quit();
    await pool.end();
  });

  const createUploadedVideo = async (storageKey?: string) => {
    const uid = crypto.randomUUID();
    const actualStorageKey = storageKey ?? `${uid}.mp4`;
    const videoPath = path.join(mediaStorageDir, actualStorageKey);

    await fs.mkdir(path.dirname(videoPath), { recursive: true });
    await fs.writeFile(videoPath, Buffer.from("test-video-content"));

    const media = await pool.query(
      `
      INSERT INTO media_files (
        user_id,
        filename,
        storage_key,
        mime_type,
        file_size,
        duration_seconds,
        video_processing_status
      )
      VALUES ($1, $2, $3, $4, $5, $6, 'pending')
      RETURNING id
      `,
      [
        userId,
        "video-worker-test.mp4",
        actualStorageKey,
        "video/mp4",
        Buffer.byteLength("test-video-content"),
        20,
      ],
    );

    const mediaId = media.rows[0].id;
    mediaIds.push(mediaId);

    return { mediaId, videoPath };
  };

  const enqueueJob = async (
    mediaId: string,
    jobUserId = userId,
  ) => {
    const jobId = `video-worker-test-${crypto.randomUUID()}`;
    jobIds.push(jobId);

    await videoProcessingQueue.add(
      "process-video",
      { mediaId, userId: jobUserId },
      {
        jobId,
        attempts: 1,
      },
    );

    return jobId;
  };

  const waitForJobState = async (
    jobId: string,
    expectedState: "completed" | "failed",
  ) => {
    await vi.waitFor(
      async () => {
        const job = await videoProcessingQueue.getJob(jobId);

        expect(job).toBeDefined();
        expect(await job!.getState()).toBe(expectedState);
      },
      { timeout: 15000, interval: 100 },
    );
  };

  it("extracts frames, analyses scenes, persists descriptions and completes processing", async () => {
    const { mediaId, videoPath } = await createUploadedVideo();
    const jobId = await enqueueJob(mediaId);

    await waitForJobState(jobId, "completed");

    expect(extractVideoFrames).toHaveBeenCalledWith({
      mediaId,
      storageKey: path.basename(videoPath),
      durationSeconds: 20,
    });

    expect(analyzeVideoFrames).toHaveBeenCalledWith({
      frames: mockFrames,
      durationSeconds: 20,
    });

    const scenes = await pool.query(
      `
      SELECT scene_index, start_seconds, end_seconds,
             description, frame_storage_key
      FROM video_scenes
      WHERE media_file_id = $1 AND user_id = $2
      ORDER BY scene_index
      `,
      [mediaId, userId],
    );

    expect(scenes.rows).toHaveLength(2);
    expect(scenes.rows[0].description).toBe(
      "A person enters a room.",
    );
    expect(scenes.rows[1].description).toBe(
      "The person sits down.",
    );

    const media = await pool.query(
      `
      SELECT video_processing_status AS status,
             video_processing_attempt_count AS attempts,
             video_processing_error AS error,
             video_processing_started_at AS started_at,
             video_processed_at AS processed_at
      FROM media_files
      WHERE id = $1 AND user_id = $2
      `,
      [mediaId, userId],
    );

    expect(media.rows[0]).toMatchObject({
      status: "completed",
      attempts: 1,
      error: null,
      started_at: null,
    });
    expect(media.rows[0].processed_at).not.toBeNull();
  });

  it("marks processing failed when scene analysis fails", async () => {
    const { mediaId } = await createUploadedVideo();

    vi.mocked(analyzeVideoFrames).mockRejectedValueOnce(
      new Error("Scene analysis unavailable."),
    );

    const jobId = await enqueueJob(mediaId);
    await waitForJobState(jobId, "failed");

    const result = await pool.query(
      `
      SELECT video_processing_status, video_processing_error
      FROM media_files
      WHERE id = $1 AND user_id = $2
      `,
      [mediaId, userId],
    );

    expect(result.rows[0].video_processing_status).toBe("failed");
    expect(result.rows[0].video_processing_error).toContain(
      "Scene analysis unavailable.",
    );

    expect(
      await fs.stat(path.join(videoFrameStorageDir, mediaId)).catch(() => null),
    ).toBeNull();
  });

  it("rejects unsafe video storage paths", async () => {
    const { mediaId } = await createUploadedVideo("../outside.mp4");

    const jobId = await enqueueJob(mediaId);
    await waitForJobState(jobId, "failed");

    expect(extractVideoFrames).not.toHaveBeenCalled();

    const result = await pool.query(
      `
      SELECT video_processing_status, video_processing_error
      FROM media_files
      WHERE id = $1 AND user_id = $2
      `,
      [mediaId, userId],
    );

    expect(result.rows[0].video_processing_status).toBe("failed");
    expect(result.rows[0].video_processing_error).toContain(
      "Invalid video storage path.",
    );
  });

  it("skips jobs for media that no longer exists", async () => {
    const missingMediaId = crypto.randomUUID();
    const jobId = await enqueueJob(missingMediaId);

    await waitForJobState(jobId, "completed");

    const job = await videoProcessingQueue.getJob(jobId);
    expect(job?.returnvalue).toMatchObject({
      success: true,
      skipped: true,
      mediaId: missingMediaId,
    });

    expect(extractVideoFrames).not.toHaveBeenCalled();
  });

  it("marks processing failed when the source video is missing", async () => {
    const { mediaId, videoPath } = await createUploadedVideo();

    await fs.rm(videoPath, { force: true });

    const jobId = await enqueueJob(mediaId);
    await waitForJobState(jobId, "failed");

    const result = await pool.query(
      `
      SELECT video_processing_status, video_processing_error
      FROM media_files
      WHERE id = $1 AND user_id = $2
      `,
      [mediaId, userId],
    );

    expect(result.rows[0].video_processing_status).toBe("failed");
    expect(result.rows[0].video_processing_error).toContain(
      "Video file is missing or empty.",
    );
  });
});
