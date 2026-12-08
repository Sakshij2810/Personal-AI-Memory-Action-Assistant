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
import os from "node:os";
import { getMediaStorage } from "../services/storage/storage.service.js";
import { assertTestDatabase } from "./setup/test-db.js";

import audioProcessingQueue from "../queues/audio-processing.queue.js";

vi.mock("../services/ai/audio/audio-chunking.service.js", () => ({
  transcribeAudioWithChunks: vi.fn(),
}));

import { transcribeAudioWithChunks } from "../services/ai/audio/audio-chunking.service.js";

import {
  audioWorker,
  closeAudioWorker,
} from "../workers/audio.worker.js";

describe("Audio processing worker integration tests", () => {
  let userId: string;
  let jobIds: string[] = [];

  const mockWords = [
    {
      text: "Hello",
      startSeconds: 0,
      endSeconds: 0.5,
    },
    {
      text: "there.",
      startSeconds: 0.6,
      endSeconds: 1.1,
    },
    {
      text: "Welcome",
      startSeconds: 3,
      endSeconds: 3.5,
    },
    {
      text: "back.",
      startSeconds: 3.6,
      endSeconds: 4.1,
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

    await audioProcessingQueue.waitUntilReady();
    await audioWorker.waitUntilReady();

    
  });

  beforeEach(async () => {
    jobIds = [];

    vi.mocked(transcribeAudioWithChunks).mockReset();
    vi.mocked(transcribeAudioWithChunks).mockResolvedValue(mockWords);

    const uid = `audio-worker-${crypto.randomUUID()}`;

    const result = await pool.query(
      `
      INSERT INTO users (firebase_uid, email, display_name)
      VALUES ($1, $2, $3)
      RETURNING id
      `,
      [uid, `${uid}@example.com`, "Audio Worker Test"],
    );

    userId = result.rows[0].id;
  });

  afterEach(async () => {
    const result = await pool.query(
      `SELECT storage_key FROM media_files WHERE user_id = $1`,
      [userId],
    );

    for (const media of result.rows) {
      if (media.storage_key) {
        await getMediaStorage().deleteFile("originals", media.storage_key);
      }
    }

    for (const jobId of jobIds) {
      const job = await audioProcessingQueue.getJob(jobId);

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
    await closeAudioWorker();
    await audioProcessingQueue.close();
    await bullmqRedis.quit();
    await redis.quit();
    await pool.end();
  });

  const createUploadedAudio = async () => {
    const uid = crypto.randomUUID();
    const storageKey = `${uid}.wav`;
    const audioPath = path.join(os.tmpdir(), storageKey);

    // A small placeholder file is sufficient because transcription is mocked.
    await fs.writeFile(audioPath, Buffer.from("test-audio-content"));
    await getMediaStorage().putFile({ area: "originals", key: storageKey, sourcePath: audioPath, contentType: "audio/wav" });

    const media = await pool.query(
      `
      INSERT INTO media_files (
        user_id,
        filename,
        storage_key,
        mime_type,
        file_size,
        duration_seconds,
        audio_processing_status
      )
      VALUES ($1, $2, $3, $4, $5, $6, 'pending')
      RETURNING id
      `,
      [
        userId,
        "audio-worker-test.wav",
        storageKey,
        "audio/wav",
        Buffer.byteLength("test-audio-content"),
        10,
      ],
    );

    return {
      mediaId: media.rows[0].id,
      audioPath,
    };
  };

  const enqueueJob = async (
    mediaId: string,
    jobId = `audio-worker-test-${mediaId}`,
    jobUserId = userId,
  ) => {
    jobIds.push(jobId);

    return audioProcessingQueue.add(
      "process-audio",
      { mediaId, userId: jobUserId },
      { jobId },
    );
  };

  const waitForJobState = async (
    jobId: string,
    expectedState: "completed" | "failed",
    timeout = 15000,
  ) => {
    await vi.waitFor(
      async () => {
        const job = await audioProcessingQueue.getJob(jobId);

        expect(job).toBeDefined();
        expect(await job!.getState()).toBe(expectedState);
      },
      { timeout, interval: 100 },
    );
  };

  it("transcribes audio, persists timestamped segments and completes processing", async () => {
    const { mediaId, audioPath } = await createUploadedAudio();

    await enqueueJob(mediaId);

    const jobId = `audio-worker-test-${mediaId}`;

    await waitForJobState(jobId, "completed");

    expect(transcribeAudioWithChunks).toHaveBeenCalledWith(
      expect.any(String),
      "audio/wav",
      10,
    );
    const transcribedPath = vi.mocked(transcribeAudioWithChunks).mock.calls[0][0];
    expect(transcribedPath).not.toBe(audioPath);
    await expect(fs.access(transcribedPath)).resolves.toBeUndefined();

    const segments = await pool.query(
      `
      SELECT segment_index, start_seconds, end_seconds, transcript_text
      FROM audio_transcript_segments
      WHERE media_file_id = $1 AND user_id = $2
      ORDER BY segment_index
      `,
      [mediaId, userId],
    );

    expect(segments.rows.length).toBeGreaterThan(0);
    expect(
      segments.rows.map((segment) => segment.transcript_text).join(" "),
    ).toContain("Hello there.");

    const media = await pool.query(
      `
      SELECT audio_processing_status AS status,
             audio_processing_attempt_count AS attempts,
             audio_processing_error AS error,
             audio_processing_started_at AS started_at,
             audio_processed_at AS processed_at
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

    const job = await audioProcessingQueue.getJob(jobId);

    expect(job?.returnvalue).toMatchObject({
      success: true,
      mediaId,
      wordCount: mockWords.length,
    });

    expect(job?.returnvalue.segmentCount).toBeGreaterThan(0);
  });

  it("skips a job when another worker has already claimed the media", async () => {
    const { mediaId } = await createUploadedAudio();

    await pool.query(
      `
      UPDATE media_files
      SET audio_processing_status = 'processing'
      WHERE id = $1 AND user_id = $2
      `,
      [mediaId, userId],
    );

    const jobId = `audio-worker-test-${mediaId}`;

    await enqueueJob(mediaId);

    await waitForJobState(jobId, "completed");

    const job = await audioProcessingQueue.getJob(jobId);

    expect(job?.returnvalue).toEqual({
      success: true,
      skipped: true,
      mediaId,
    });

    expect(transcribeAudioWithChunks).not.toHaveBeenCalled();
  });

  it("skips a job when the media does not exist", async () => {
    const missingMediaId = crypto.randomUUID();
    const jobId = `audio-worker-test-${missingMediaId}`;

    await enqueueJob(missingMediaId);

    await waitForJobState(jobId, "completed");

    const job = await audioProcessingQueue.getJob(jobId);

    expect(job?.returnvalue).toEqual({
      success: true,
      skipped: true,
      mediaId: missingMediaId,
    });

    expect(transcribeAudioWithChunks).not.toHaveBeenCalled();
  });

  it("marks processing failed when transcription fails", async () => {
    const { mediaId } = await createUploadedAudio();

    vi.mocked(transcribeAudioWithChunks).mockRejectedValue(
      new Error("Simulated transcription provider failure"),
    );

    const jobId = `audio-worker-test-${mediaId}`;

    await enqueueJob(mediaId);
    await waitForJobState(jobId, "failed");

    const media = await pool.query(
      `
      SELECT audio_processing_status AS status,
             audio_processing_attempt_count AS attempts,
             audio_processing_error AS error
      FROM media_files
      WHERE id = $1 AND user_id = $2
      `,
      [mediaId, userId],
    );

    expect(media.rows[0].status).toBe("failed");
    expect(media.rows[0].attempts).toBe(3);
    expect(media.rows[0].error).toContain(
      "Simulated transcription provider failure",
    );

    expect(transcribeAudioWithChunks).toHaveBeenCalledTimes(3);
  });

  it("does not process audio belonging to another user", async () => {
    const { mediaId } = await createUploadedAudio();
    const jobId = `audio-worker-test-${mediaId}`;

    await enqueueJob(mediaId, jobId, crypto.randomUUID());

    await waitForJobState(jobId, "completed");

    const job = await audioProcessingQueue.getJob(jobId);

    expect(job?.returnvalue).toEqual({
      success: true,
      skipped: true,
      mediaId,
    });

    expect(transcribeAudioWithChunks).not.toHaveBeenCalled();

    const media = await pool.query(
      `
      SELECT audio_processing_status AS status
      FROM media_files
      WHERE id = $1 AND user_id = $2
      `,
      [mediaId, userId],
    );

    expect(media.rows[0].status).toBe("pending");
  });

  it("marks missing audio files as failed without invoking transcription", async () => {
    const uid = crypto.randomUUID();

    const media = await pool.query(
      `
      INSERT INTO media_files (
        user_id, filename, storage_key, mime_type,
        file_size, duration_seconds, audio_processing_status
      )
      VALUES ($1, $2, $3, $4, $5, $6, 'pending')
      RETURNING id
      `,
      [
        userId,
        "missing-audio.wav",
        `${uid}.wav`,
        "audio/wav",
        1024,
        10,
      ],
    );

    const mediaId = media.rows[0].id;
    const jobId = `audio-worker-test-${mediaId}`;

    await enqueueJob(mediaId);
    await waitForJobState(jobId, "failed");

    expect(transcribeAudioWithChunks).not.toHaveBeenCalled();

    const result = await pool.query(
      `
      SELECT audio_processing_status AS status,
             audio_processing_error AS error
      FROM media_files
      WHERE id = $1 AND user_id = $2
      `,
      [mediaId, userId],
    );

    expect(result.rows[0].status).toBe("failed");
    expect(result.rows[0].error).toContain("missing or empty");
  });
});
