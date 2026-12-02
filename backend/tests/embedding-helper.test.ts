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

import pool from "../config/db.js";
import redis from "../shared/redis/redis.js";
import bullmqRedis from "../shared/redis/bullmq-connection.js";
import embeddingQueue from "../queues/embedding.queue.js";
import { env } from "../lib/env.js";

import {
  enqueueEmbeddingJob,
  recoverUnqueuedEmbeddingJobs,
} from "../helpers/embedding.helper.js";

import {
  createAnalysisRecord,
  updateAnalysisResult,
} from "../services/ai/image-analysis/analysis.repository.js";

describe("Memory embedding recovery integration tests", () => {
  let userId: string;

  const createAnalyzedMedia = async (description =
    "A family celebrating a birthday indoors.") => {
    const uid = crypto.randomUUID();

    const media = await pool.query(
      `INSERT INTO media_files
       (user_id, filename, storage_key, mime_type, file_size)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [userId, `${uid}.jpg`, `${uid}.jpg`, "image/jpeg", 1024],
    );

    const mediaId = media.rows[0].id;

    await createAnalysisRecord(mediaId, "gemini", env.GEMINI_MODEL);

    await updateAnalysisResult(
      mediaId,
      {
        description,
        labels: [{ name: "birthday", confidence: 0.95 }],
      },
      "gemini",
      env.GEMINI_MODEL,
    );

    return mediaId;
  };

  const createJob = (mediaId: string) =>
    embeddingQueue.add(
      "generate-memory-embeddings",
      { mediaId, userId },
      { jobId: `embedding-${mediaId}` },
    );

  beforeAll(async () => {
    const db = await pool.query("SELECT current_database() AS name");

    if (db.rows[0].name !== "memora_ai_test") {
      throw new Error("Unsafe test database. Expected memora_ai_test.");
    }

    if (!env.DATABASE_URL.includes("memora_ai_test")) {
      throw new Error("Unsafe DATABASE_URL.");
    }

    if (new URL(env.REDIS_URL).pathname !== "/1") {
      throw new Error("Unsafe Redis database. Expected Redis DB 1.");
    }

    await redis.ping();
    await bullmqRedis.ping();
    await embeddingQueue.waitUntilReady();
  });

  beforeEach(async () => {
    const uid = `embedding-recovery-${crypto.randomUUID()}`;

    const result = await pool.query(
      `INSERT INTO users (firebase_uid, email, display_name)
       VALUES ($1, $2, $3) RETURNING id`,
      [uid, `${uid}@example.com`, "Embedding Recovery Test"],
    );

    userId = result.rows[0].id;
  });

  afterEach(async () => {
    const media = await pool.query(
      "SELECT id FROM media_files WHERE user_id = $1",
      [userId],
    );

    for (const item of media.rows) {
      const job = await embeddingQueue.getJob(`embedding-${item.id}`);

      if (job && typeof job.remove === "function") {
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
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await embeddingQueue.close();
    await bullmqRedis.quit();
    await redis.quit();
    await pool.end();
  });

  it("enqueues analyzed media missing embeddings", async () => {
    const mediaId = await createAnalyzedMedia();

    await recoverUnqueuedEmbeddingJobs();

    const job = await embeddingQueue.getJob(`embedding-${mediaId}`);

    expect(job).toBeDefined();
    expect(job?.data).toEqual({ mediaId, userId });
    expect(await job!.getState()).toBe("waiting");
  });

  it("does not enqueue media with empty descriptions when only image embedding is missing", async () => {
    const mediaId = await createAnalyzedMedia("   ");

    await recoverUnqueuedEmbeddingJobs();

    const job = await embeddingQueue.getJob(`embedding-${mediaId}`);

    expect(job).toBeDefined();
  });

  it("does not duplicate an existing active job", async () => {
    const mediaId = await createAnalyzedMedia();
    const original = await createJob(mediaId);

    await recoverUnqueuedEmbeddingJobs();

    const recovered = await embeddingQueue.getJob(`embedding-${mediaId}`);

    expect(recovered?.id).toBe(original.id);
    expect(await recovered!.getState()).toBe("waiting");
  });

  it("does not automatically re-enqueue a permanently failed job", async () => {
    const mediaId = await createAnalyzedMedia();

    const fakeJob = {
      getState: vi.fn().mockResolvedValue("failed"),
      remove: vi.fn(),
    };

    const getJobSpy = vi
      .spyOn(embeddingQueue, "getJob")
      .mockResolvedValue(fakeJob as any);

    const addSpy = vi.spyOn(embeddingQueue, "add");

    await recoverUnqueuedEmbeddingJobs();

    expect(getJobSpy).toHaveBeenCalledWith(`embedding-${mediaId}`);
    expect(fakeJob.remove).not.toHaveBeenCalled();
    expect(addSpy).not.toHaveBeenCalled();
  });

  it("allows explicit enqueue to retry a failed job", async () => {
    const mediaId = await createAnalyzedMedia();

    const fakeJob = {
      getState: vi.fn().mockResolvedValue("failed"),
      remove: vi.fn().mockResolvedValue(undefined),
    };

    const getJobSpy = vi
      .spyOn(embeddingQueue, "getJob")
      .mockResolvedValue(fakeJob as any);

    const addSpy = vi
      .spyOn(embeddingQueue, "add")
      .mockResolvedValue({} as any);

    await enqueueEmbeddingJob(mediaId, userId);

    expect(getJobSpy).toHaveBeenCalledWith(`embedding-${mediaId}`);
    expect(fakeJob.remove).toHaveBeenCalledOnce();
    expect(addSpy).toHaveBeenCalledWith(
      "generate-memory-embeddings",
      { mediaId, userId },
      { jobId: `embedding-${mediaId}` },
    );
  });

  it("does not enqueue media whose analysis is not completed", async () => {
    const uid = crypto.randomUUID();

    const media = await pool.query(
      `INSERT INTO media_files
       (user_id, filename, storage_key, mime_type, file_size)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [userId, `${uid}.jpg`, `${uid}.jpg`, "image/jpeg", 1024],
    );

    const mediaId = media.rows[0].id;

    await createAnalysisRecord(mediaId, "gemini", env.GEMINI_MODEL);

    await recoverUnqueuedEmbeddingJobs();

    expect(await embeddingQueue.getJob(`embedding-${mediaId}`)).toBeUndefined();
  });
});
