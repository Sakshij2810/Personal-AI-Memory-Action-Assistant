vi.mock("../services/ai/rag/embeddings/embedding.service.js", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../services/ai/rag/embeddings/embedding.service.js")
    >();

  return {
    ...actual,
    generateTextEmbedding: vi.fn(),
    generateImageEmbedding: vi.fn(),
  };
});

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

import sharp from "sharp";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

import pool from "../config/db.js";
import redis from "../shared/redis/redis.js";
import bullmqRedis from "../shared/redis/bullmq-connection.js";
import embeddingQueue from "../queues/embedding.queue.js";
import { mediaStorageDir } from "../config/media-storage.js";
import { env } from "../lib/env.js";
import { assertTestDatabase } from "./setup/test-db.js";

import {
  generateTextEmbedding,
  generateImageEmbedding,
} from "../services/ai/rag/embeddings/embedding.service.js";

import {
  createAnalysisRecord,
  updateAnalysisResult,
} from "../services/ai/image-analysis/analysis.repository.js";

import {
  embeddingWorker,
  closeEmbeddingWorker,
} from "../workers/embedding.worker.js";

describe("Memory embedding worker integration tests", () => {
  let userId: string;
  let jobIds: string[] = [];

  const mockEmbedding = {
    values: Array.from({ length: 768 }, (_, index) => index / 768),
    contentHash: "a".repeat(64),
    model: "gemini-embedding-2",
    provider: "gemini" as const,
    dimensions: 768 as const,
  };

  beforeAll(async () => {
    await assertTestDatabase();

    const redisUrl = new URL(env.REDIS_URL);

    if (redisUrl.pathname !== "/1") {
      throw new Error("Unsafe Redis database. Expected /1.");
    }

    await redis.ping();
    await bullmqRedis.ping();

    await embeddingQueue.waitUntilReady();
    await embeddingWorker.waitUntilReady();

    await fs.mkdir(mediaStorageDir, { recursive: true });
  });

  beforeEach(async () => {
    jobIds = [];

    vi.mocked(generateTextEmbedding).mockReset();
    vi.mocked(generateImageEmbedding).mockReset();

    vi.mocked(generateTextEmbedding).mockResolvedValue(mockEmbedding);
    vi.mocked(generateImageEmbedding).mockResolvedValue({
      ...mockEmbedding,
      contentHash: "b".repeat(64),
    });

    const uid = `embedding-worker-${crypto.randomUUID()}`;

    const result = await pool.query(
      `INSERT INTO users (firebase_uid, email, display_name)
       VALUES ($1, $2, $3) RETURNING id`,
      [uid, `${uid}@example.com`, "Embedding Worker Test"],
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
        await fs.rm(path.join(mediaStorageDir, media.storage_key), {
          force: true,
        });
      }
    }

    for (const jobId of jobIds) {
      const job = await embeddingQueue.getJob(jobId);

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
    await closeEmbeddingWorker();
    await embeddingQueue.close();
    await bullmqRedis.quit();
    await redis.quit();
    await pool.end();
  });

  const createAnalyzedMedia = async () => {
    const uid = crypto.randomUUID();
    const storageKey = `${uid}.png`;
    const imagePath = path.join(mediaStorageDir, storageKey);

    const imageBuffer = await sharp({
      create: {
        width: 320,
        height: 240,
        channels: 3,
        background: { r: 100, g: 120, b: 180 },
      },
    })
      .png()
      .toBuffer();

    await fs.writeFile(imagePath, imageBuffer);

    const media = await pool.query(
      `INSERT INTO media_files
       (user_id, filename, storage_key, mime_type, file_size)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [
        userId,
        "embedding-test.png",
        storageKey,
        "image/png",
        imageBuffer.length,
      ],
    );

    const mediaId = media.rows[0].id;

    await createAnalysisRecord(mediaId, "gemini", env.GEMINI_MODEL);

    await updateAnalysisResult(
      mediaId,
      {
        description: "A family celebrating a birthday indoors.",
        labels: [{ name: "birthday", confidence: 0.95 }],
      },
      "gemini",
      env.GEMINI_MODEL,
    );

    return { mediaId, imagePath };
  };

  const enqueueJob = async (mediaId: string) => {
    const jobId = `embedding-${mediaId}`;
    jobIds.push(jobId);

    return embeddingQueue.add(
      "generate-memory-embeddings",
      { mediaId, userId },
      { jobId },
    );
  };

  const waitForCompletion = async (jobId: string) => {
    await vi.waitFor(
      async () => {
        const job = await embeddingQueue.getJob(jobId);
        expect(job).toBeDefined();
        expect(await job!.getState()).toBe("completed");
      },
      { timeout: 15000, interval: 100 },
    );
  };

  it("generates and stores text and image embeddings", async () => {
    const { mediaId, imagePath } = await createAnalyzedMedia();

    await enqueueJob(mediaId);
    await waitForCompletion(`embedding-${mediaId}`);

    expect(generateTextEmbedding).toHaveBeenCalledWith(
      "A family celebrating a birthday indoors.",
    );

    expect(generateImageEmbedding).toHaveBeenCalledTimes(1);

    const imageInput = vi.mocked(generateImageEmbedding).mock.calls[0];

    expect(Buffer.isBuffer(imageInput[0])).toBe(true);
    expect(imageInput[1]).toBe("image/png");

    await expect(fs.access(imagePath)).resolves.toBeUndefined();

    const result = await pool.query(
      `SELECT embedding_type, status, dimensions
       FROM memory_embeddings
       WHERE media_file_id = $1
       ORDER BY embedding_type`,
      [mediaId],
    );

    expect(result.rowCount).toBe(2);
    expect(result.rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          embedding_type: "image",
          status: "completed",
          dimensions: 768,
        }),
        expect.objectContaining({
          embedding_type: "text",
          status: "completed",
          dimensions: 768,
        }),
      ]),
    );
  });

  it("skips media that does not exist", async () => {
    const missingMediaId = crypto.randomUUID();

    await enqueueJob(missingMediaId);
    await waitForCompletion(`embedding-${missingMediaId}`);

    const job = await embeddingQueue.getJob(`embedding-${missingMediaId}`);

    expect(job?.returnvalue).toEqual({
      success: true,
      skipped: true,
      mediaId: missingMediaId,
    });

    expect(generateTextEmbedding).not.toHaveBeenCalled();
    expect(generateImageEmbedding).not.toHaveBeenCalled();
  });
});
