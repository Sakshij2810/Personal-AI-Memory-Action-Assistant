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
import os from "node:os";
import { getMediaStorage } from "../services/storage/storage.service.js";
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
        await getMediaStorage().deleteFile("originals", media.storage_key);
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
    const imagePath = path.join(os.tmpdir(), storageKey);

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
    await getMediaStorage().putFile({ area: "originals", key: storageKey, sourcePath: imagePath, contentType: "image/png" });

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

  const setManualDescription = async (
    mediaId: string,
    description: string,
  ) => {
    await pool.query(
      `UPDATE media_files
       SET manual_description = $1
       WHERE id = $2 AND user_id = $3`,
      [description, mediaId, userId],
    );
  };

  const createManualDescriptionPdf = async () => {
    const uid = crypto.randomUUID();

    const media = await pool.query(
      `INSERT INTO media_files
       (user_id, filename, storage_key, mime_type, file_size, manual_description)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [
        userId,
        "family-notes.pdf",
        `${uid}.pdf`,
        "application/pdf",
        1024,
        "Notes from our family gathering in Beed.",
      ],
    );

    return media.rows[0].id as string;
  };

  const createCompletedAudio = async () => {
    const uid = crypto.randomUUID();
    const media = await pool.query(
      `INSERT INTO media_files
       (user_id, filename, storage_key, mime_type, file_size,
        duration_seconds, audio_processing_status)
       VALUES ($1, $2, $3, $4, $5, $6, 'completed')
       RETURNING id`,
      [userId, "embedding-test.mp3", `${uid}.mp3`, "audio/mpeg", 1024, 12],
    );

    const mediaId = media.rows[0].id;

    await pool.query(
      `INSERT INTO audio_transcript_segments
       (media_file_id, user_id, segment_index, start_seconds, end_seconds, transcript_text)
       VALUES
       ($1, $2, 0, 0.500, 2.250, 'We arrived at the station.'),
       ($1, $2, 1, 3.000, 5.750, 'The train was running late.')`,
      [mediaId, userId],
    );

    return mediaId;
  };

  const createCompletedVideo = async () => {
    const uid = crypto.randomUUID();
    const media = await pool.query(
      `INSERT INTO media_files
       (user_id, filename, storage_key, mime_type, file_size,
        duration_seconds, video_processing_status)
       VALUES ($1, $2, $3, $4, $5, $6, 'completed')
       RETURNING id`,
      [userId, "embedding-test.mp4", `${uid}.mp4`, "video/mp4", 2048, 20],
    );

    const mediaId = media.rows[0].id;

    await pool.query(
      `INSERT INTO video_scenes
       (media_file_id, user_id, scene_index, start_seconds, end_seconds,
        description, frame_storage_key)
       VALUES
       ($1, $2, 0, 0.000, 10.000, 'A person walks into a kitchen.', $3),
       ($1, $2, 1, 10.000, 20.000, 'The person prepares a cup of tea.', $4)`,
      [
        mediaId,
        userId,
        `${mediaId}/frame-000.jpg`,
        `${mediaId}/frame-001.jpg`,
      ],
    );

    return mediaId;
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

    await expect(getMediaStorage().fileExists("originals", path.basename(imagePath))).resolves.toBe(true);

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

  it("generates timestamped embeddings for every completed audio transcript segment", async () => {
    const mediaId = await createCompletedAudio();

    await enqueueJob(mediaId);
    await waitForCompletion(`embedding-${mediaId}`);

    expect(generateTextEmbedding).toHaveBeenCalledTimes(2);
    expect(generateTextEmbedding).toHaveBeenNthCalledWith(
      1,
      "We arrived at the station.",
    );
    expect(generateTextEmbedding).toHaveBeenNthCalledWith(
      2,
      "The train was running late.",
    );

    const result = await pool.query(
      `SELECT source_type, embedding_type, chunk_index, content,
              source_metadata, status, dimensions
       FROM memory_embeddings
       WHERE media_file_id = $1
       ORDER BY chunk_index`,
      [mediaId],
    );

    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toMatchObject({
      source_type: "audio_transcript",
      embedding_type: "text",
      chunk_index: 0,
      content: "We arrived at the station.",
      status: "completed",
      dimensions: 768,
      source_metadata: {
        source: "audio_transcript_segments",
        segmentIndex: 0,
        startSeconds: 0.5,
        endSeconds: 2.25,
      },
    });
    expect(result.rows[1].source_metadata).toMatchObject({
      segmentIndex: 1,
      startSeconds: 3,
      endSeconds: 5.75,
    });
  });

  it("generates timestamped embeddings for every completed video scene", async () => {
    const mediaId = await createCompletedVideo();

    await enqueueJob(mediaId);
    await waitForCompletion(`embedding-${mediaId}`);

    expect(generateTextEmbedding).toHaveBeenCalledTimes(2);
    expect(generateTextEmbedding).toHaveBeenNthCalledWith(
      1,
      "A person walks into a kitchen.",
    );
    expect(generateTextEmbedding).toHaveBeenNthCalledWith(
      2,
      "The person prepares a cup of tea.",
    );

    const result = await pool.query(
      `SELECT source_type, embedding_type, chunk_index, content,
              source_metadata, status, dimensions
       FROM memory_embeddings
       WHERE media_file_id = $1
       ORDER BY chunk_index`,
      [mediaId],
    );

    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toMatchObject({
      source_type: "video_scene",
      embedding_type: "text",
      chunk_index: 0,
      content: "A person walks into a kitchen.",
      status: "completed",
      dimensions: 768,
      source_metadata: {
        source: "video_scenes",
        sceneIndex: 0,
        startSeconds: 0,
        endSeconds: 10,
        frameStorageKey: `${mediaId}/frame-000.jpg`,
      },
    });
    expect(result.rows[1].source_metadata).toMatchObject({
      sceneIndex: 1,
      startSeconds: 10,
      endSeconds: 20,
      frameStorageKey: `${mediaId}/frame-001.jpg`,
    });
  });

  it("embeds manual descriptions for images independently of AI descriptions", async () => {
    const { mediaId } = await createAnalyzedMedia();
    const manualDescription = "My family celebrating Diwali in Beed.";

    await setManualDescription(mediaId, manualDescription);
    await enqueueJob(mediaId);
    await waitForCompletion(`embedding-${mediaId}`);

    expect(generateTextEmbedding).toHaveBeenCalledWith(manualDescription);

    const result = await pool.query(
      `SELECT source_type, content, status, dimensions
       FROM memory_embeddings
       WHERE media_file_id = $1 AND source_type = 'manual_description'`,
      [mediaId],
    );

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      source_type: "manual_description",
      content: manualDescription,
      status: "completed",
      dimensions: 768,
    });
  });

  it("embeds manual descriptions alongside audio transcripts", async () => {
    const mediaId = await createCompletedAudio();
    const manualDescription = "A recording of our family trip to Pune.";

    await setManualDescription(mediaId, manualDescription);
    await enqueueJob(mediaId);
    await waitForCompletion(`embedding-${mediaId}`);

    expect(generateTextEmbedding).toHaveBeenCalledWith(manualDescription);
    expect(generateTextEmbedding).toHaveBeenCalledTimes(3);

    const result = await pool.query(
      `SELECT source_type, content, status
       FROM memory_embeddings
       WHERE media_file_id = $1
       ORDER BY source_type, chunk_index`,
      [mediaId],
    );

    expect(result.rows).toHaveLength(3);
    expect(result.rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source_type: "manual_description",
          content: manualDescription,
          status: "completed",
        }),
        expect.objectContaining({
          source_type: "audio_transcript",
          content: "We arrived at the station.",
        }),
        expect.objectContaining({
          source_type: "audio_transcript",
          content: "The train was running late.",
        }),
      ]),
    );
  });

  it("embeds manual descriptions alongside video scenes", async () => {
    const mediaId = await createCompletedVideo();
    const manualDescription = "A family vacation video recorded in Mahabaleshwar.";

    await setManualDescription(mediaId, manualDescription);
    await enqueueJob(mediaId);
    await waitForCompletion(`embedding-${mediaId}`);

    expect(generateTextEmbedding).toHaveBeenCalledWith(manualDescription);
    expect(generateTextEmbedding).toHaveBeenCalledTimes(3);

    const result = await pool.query(
      `SELECT source_type, content, status
       FROM memory_embeddings
       WHERE media_file_id = $1
       ORDER BY source_type, chunk_index`,
      [mediaId],
    );

    expect(result.rows).toHaveLength(3);
    expect(result.rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source_type: "manual_description",
          content: manualDescription,
          status: "completed",
        }),
        expect.objectContaining({
          source_type: "video_scene",
          content: "A person walks into a kitchen.",
        }),
        expect.objectContaining({
          source_type: "video_scene",
          content: "The person prepares a cup of tea.",
        }),
      ]),
    );
  });

  it("embeds manual descriptions for PDFs without AI analysis", async () => {
    const mediaId = await createManualDescriptionPdf();
    const manualDescription = "Notes from our family gathering in Beed.";

    await enqueueJob(mediaId);
    await waitForCompletion(`embedding-${mediaId}`);

    expect(generateTextEmbedding).toHaveBeenCalledExactlyOnceWith(
      manualDescription,
    );
    expect(generateImageEmbedding).not.toHaveBeenCalled();

    const result = await pool.query(
      `SELECT source_type, content, status, dimensions, source_metadata
       FROM memory_embeddings
       WHERE media_file_id = $1`,
      [mediaId],
    );

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      source_type: "manual_description",
      content: manualDescription,
      status: "completed",
      dimensions: 768,
      source_metadata: {
        source: "media_files.manual_description",
      },
    });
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
