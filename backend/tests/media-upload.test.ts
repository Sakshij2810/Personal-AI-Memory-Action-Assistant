import {
  beforeAll,
  afterAll,
  beforeEach,
  afterEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import request from "supertest";
import sharp from "sharp";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import os from "node:os";
import { execFileSync } from "node:child_process";

import app from "../app.js";
import pool from "../config/db.js";
import redis from "../shared/redis/redis.js";
import bullmqRedis from "../shared/redis/bullmq-connection.js";

import mediaProcessingQueue from "../queues/media.queue.js";
import imageAnalysisQueue from "../queues/analysis.queue.js";

import { mediaStorageDir, mediaThumbnailDir } from "../config/media-storage.js";

import { env } from "../lib/env.js";
import { faceQueue } from "../queues/face.queue.js";
import documentProcessingQueue from "../queues/document-processing.queue.js";
import audioProcessingQueue from "../queues/audio-processing.queue.js";
import videoProcessingQueue from "../queues/video-processing.queue.js";

describe("Media upload integration tests", () => {
  let userId: string;
  let sessionId: string;

  const createFfmpegFixture = async (
    extension: string,
    args: string[],
  ): Promise<Buffer> => {
    const directory = await fs.mkdtemp(
      path.join(os.tmpdir(), "memosphere-media-upload-test-"),
    );
    const outputPath = path.join(directory, `fixture.${extension}`);

    try {
      execFileSync(
        "ffmpeg",
        ["-hide_banner", "-loglevel", "error", "-y", ...args, outputPath],
        { stdio: "pipe" },
      );
      return await fs.readFile(outputPath);
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  };

  const createAudioFixture = () =>
    createFfmpegFixture("wav", [
      "-f", "lavfi",
      "-i", "sine=frequency=1000:duration=1",
      "-c:a", "pcm_s16le",
    ]);

  const createVideoFixture = () =>
    createFfmpegFixture("mp4", [
      "-f", "lavfi",
      "-i", "color=c=black:s=64x64:r=10:d=1",
      "-an",
      "-c:v", "mpeg4",
      "-pix_fmt", "yuv420p",
    ]);

  const createPng = async () =>
    sharp({
      create: {
        width: 10,
        height: 10,
        channels: 3,
        background: { r: 255, g: 0, b: 0 },
      },
    })
      .png()
      .toBuffer();

  // ==================================================
  // QUEUE CLEANUP HELPER
  // ==================================================

  const removeJobIfNotActive = async (
    queue:
      | typeof mediaProcessingQueue
      | typeof imageAnalysisQueue
      | typeof faceQueue
      | typeof documentProcessingQueue
      | typeof audioProcessingQueue
      | typeof videoProcessingQueue,
    jobId: string,
  ) => {
    const job = await queue.getJob(jobId);

    if (!job) return;

    try {
      const state = await job.getState();

      if (state !== "active") {
        await job.remove();
      }
    } catch {
      // Ignore jobs that are no longer removable.
    }
  };

  // ==================================================
  // DATABASE AND REDIS SAFETY
  // ==================================================

  beforeAll(async () => {
    const dbResult = await pool.query("SELECT current_database() AS name");

    if (dbResult.rows[0].name !== "memora_ai_test") {
      throw new Error(
        `Unsafe test database: ${dbResult.rows[0].name}. Expected memora_ai_test.`,
      );
    }

    if (!env.DATABASE_URL.includes("memora_ai_test")) {
      throw new Error("Unsafe DATABASE_URL. Expected memora_ai_test.");
    }

    const redisUrl = new URL(env.REDIS_URL);

    if (redisUrl.pathname !== "/1") {
      throw new Error(
        `Unsafe Redis database: ${redisUrl.pathname}. Expected /1.`,
      );
    }

    await redis.ping();
    await bullmqRedis.ping();

    await mediaProcessingQueue.waitUntilReady();
    await imageAnalysisQueue.waitUntilReady();
    await faceQueue.waitUntilReady();
    await documentProcessingQueue.waitUntilReady();
    await audioProcessingQueue.waitUntilReady();
    await videoProcessingQueue.waitUntilReady();

    await fs.mkdir(mediaStorageDir, { recursive: true });
    await fs.mkdir(mediaThumbnailDir, { recursive: true });
  });

  // ==================================================
  // TEST DATA SETUP
  // ==================================================

  beforeEach(async () => {
    const firebaseUid = `test-${crypto.randomUUID()}`;

    sessionId = crypto.randomUUID();

    const result = await pool.query(
      `
      INSERT INTO users (
        firebase_uid,
        email,
        display_name
      )
      VALUES ($1, $2, $3)
      RETURNING id
      `,
      [firebaseUid, `${firebaseUid}@example.com`, "Integration Test User"],
    );

    userId = result.rows[0].id;

    await redis.set(
      `session:${sessionId}`,
      JSON.stringify({
        id: userId,
        email: `${firebaseUid}@example.com`,
      }),
      "EX",
      600,
    );
  });

  // ==================================================
  // CLEANUP
  // ==================================================

  afterEach(async () => {
    // Restore spies before cleanup so real queue methods are used.
    vi.restoreAllMocks();

    const result = await pool.query(
      `
      SELECT id, storage_key, thumbnail_key
      FROM media_files
      WHERE user_id = $1
      `,
      [userId],
    );

    for (const media of result.rows) {
      // Remove media-processing job.
      await removeJobIfNotActive(mediaProcessingQueue, media.id);

      // Remove independent image-analysis job.
      await removeJobIfNotActive(imageAnalysisQueue, `analysis-${media.id}`);

      // Remove independent face-processing job.
      await removeJobIfNotActive(faceQueue, `face-${media.id}`);

      // Remove document-processing job.
      await removeJobIfNotActive(documentProcessingQueue, `document-${media.id}`);

      // Remove audio-processing job.
      await removeJobIfNotActive(audioProcessingQueue, `audio-${media.id}`);

      // Remove video-processing job.
      await removeJobIfNotActive(videoProcessingQueue, `video-${media.id}`);

      // Remove original image.
      if (media.storage_key) {
        await fs.rm(path.join(mediaStorageDir, media.storage_key), {
          force: true,
        });
      }

      // Remove generated thumbnail.
      if (media.thumbnail_key) {
        await fs.rm(path.join(mediaThumbnailDir, media.thumbnail_key), {
          force: true,
        });
      }
    }

    await pool.query("DELETE FROM users WHERE id = $1", [userId]);

    await redis.del(`session:${sessionId}`);
  });

  afterAll(async () => {
    await mediaProcessingQueue.close();
    await imageAnalysisQueue.close();
    await faceQueue.close();
    await documentProcessingQueue.close();
    await audioProcessingQueue.close();
    await videoProcessingQueue.close();

    await bullmqRedis.quit();
    await redis.quit();

    await pool.end();
  });

  // ==================================================
  // TEST 1: SINGLE IMAGE UPLOAD
  // ==================================================

  it("uploads an image and independently queues media processing, image analysis, and face processing", async () => {
    const pngBuffer = await createPng();

    const response = await request(app)
      .post("/api/v1/media/upload/single")
      .set("Cookie", `session=${sessionId}`)
      .attach("image", pngBuffer, {
        filename: "test-image.png",
        contentType: "image/png",
      });

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);

    expect(response.body.processing).toEqual({
      mediaQueued: true,
      analysisQueued: true,
      faceQueued: true,
    });

    expect(response.body.processingQueued).toBe(true);

    const uploadedImage = response.body.image;

    expect(uploadedImage).toBeDefined();
    expect(uploadedImage.id).toBeDefined();
    expect(uploadedImage.storage_key).toBeDefined();

    // Verify original image exists.
    await expect(
      fs.access(path.join(mediaStorageDir, uploadedImage.storage_key)),
    ).resolves.toBeUndefined();

    // Verify PostgreSQL metadata.
    const dbResult = await pool.query(
      `
        SELECT
          id,
          user_id,
          storage_key,
          processing_status
        FROM media_files
        WHERE id = $1 AND user_id = $2
        `,
      [uploadedImage.id, userId],
    );

    expect(dbResult.rowCount).toBe(1);

    expect(dbResult.rows[0].storage_key).toBe(uploadedImage.storage_key);

    expect(dbResult.rows[0].processing_status).toBe("uploaded");

    // Verify media-processing job.
    const mediaJob = await mediaProcessingQueue.getJob(uploadedImage.id);

    expect(mediaJob).toBeDefined();
    expect(mediaJob?.name).toBe("process-image");

    expect(mediaJob?.data).toMatchObject({
      mediaId: uploadedImage.id,
      userId,
      storageKey: uploadedImage.storage_key,
    });

    // Verify independent image-analysis job.
    const analysisJob = await imageAnalysisQueue.getJob(
      `analysis-${uploadedImage.id}`,
    );

    expect(analysisJob).toBeDefined();
    expect(analysisJob?.name).toBe("analyze-image");

    expect(analysisJob?.data).toMatchObject({
      mediaId: uploadedImage.id,
      userId,
    });

    // Verify independent face-processing job.
    const faceJob = await faceQueue.getJob(`face-${uploadedImage.id}`);

    expect(faceJob).toBeDefined();

    expect(faceJob?.data).toMatchObject({
      mediaId: uploadedImage.id,
      userId,
    });
  });

  // ==================================================
  // TEST 2: MULTIPLE IMAGE UPLOAD
  // ==================================================

  it("uploads multiple images and queues all three jobs for every image", async () => {
    const image1 = await createPng();
    const image2 = await createPng();

    const response = await request(app)
      .post("/api/v1/media/upload/multiple")
      .set("Cookie", `session=${sessionId}`)
      .attach("images", image1, {
        filename: "image-1.png",
        contentType: "image/png",
      })
      .attach("images", image2, {
        filename: "image-2.png",
        contentType: "image/png",
      });

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);

    expect(response.body.processing).toEqual({
      mediaQueued: true,
      analysisQueued: true,
      faceQueued: true,
      mediaJobsQueued: 2,
      analysisJobsQueued: 2,
      faceJobsQueued: 2,
    });

    expect(response.body.processingQueued).toBe(true);

    const uploadedImages = response.body.images;

    expect(uploadedImages).toHaveLength(2);

    for (const image of uploadedImages) {
      expect(image.id).toBeDefined();

      // Verify original file.
      await expect(
        fs.access(path.join(mediaStorageDir, image.storage_key)),
      ).resolves.toBeUndefined();

      // Verify database record.
      const dbResult = await pool.query(
        `
          SELECT id, processing_status
          FROM media_files
          WHERE id = $1 AND user_id = $2
          `,
        [image.id, userId],
      );

      expect(dbResult.rowCount).toBe(1);
      expect(dbResult.rows[0].processing_status).toBe("uploaded");

      // Verify media-processing job.
      const mediaJob = await mediaProcessingQueue.getJob(image.id);

      expect(mediaJob).toBeDefined();

      expect(mediaJob?.data).toMatchObject({
        mediaId: image.id,
        userId,
        storageKey: image.storage_key,
      });

      // Verify image-analysis job.
      const analysisJob = await imageAnalysisQueue.getJob(
        `analysis-${image.id}`,
      );

      expect(analysisJob).toBeDefined();

      expect(analysisJob?.data).toMatchObject({
        mediaId: image.id,
        userId,
      });

      // Verify face-processing job.
      const faceJob = await faceQueue.getJob(`face-${image.id}`);

      expect(faceJob).toBeDefined();

      expect(faceJob?.data).toMatchObject({
        mediaId: image.id,
        userId,
      });
    }
  });

  // ==================================================
  // TEST 3: INVALID FILE TYPE
  // ==================================================

  it("rejects files with unsupported MIME types", async () => {
    const response = await request(app)
      .post("/api/v1/media/upload/single")
      .set("Cookie", `session=${sessionId}`)
      .attach("image", Buffer.from("This is not an image"), {
        filename: "document.txt",
        contentType: "text/plain",
      });

    expect(response.status).toBe(400);

    const dbResult = await pool.query(
      "SELECT id FROM media_files WHERE user_id = $1",
      [userId],
    );

    expect(dbResult.rowCount).toBe(0);
  });

  // ==================================================
  // TEST 4: FILE SIZE LIMIT
  // ==================================================

  it("rejects images larger than 20 MB", async () => {
    const largeBuffer = Buffer.alloc(20 * 1024 * 1024 + 1);

    const response = await request(app)
      .post("/api/v1/media/upload/single")
      .set("Cookie", `session=${sessionId}`)
      .attach("image", largeBuffer, {
        filename: "large-image.png",
        contentType: "image/png",
      });

    expect(response.status).toBe(413);

    const dbResult = await pool.query(
      "SELECT id FROM media_files WHERE user_id = $1",
      [userId],
    );

    expect(dbResult.rowCount).toBe(0);
  });

  // ==================================================
  // TEST 5: AUTHENTICATION REQUIRED
  // ==================================================

  it("rejects uploads without authentication", async () => {
    const pngBuffer = await createPng();

    const response = await request(app)
      .post("/api/v1/media/upload/single")
      .attach("image", pngBuffer, {
        filename: "unauthorized.png",
        contentType: "image/png",
      });

    expect(response.status).toBe(401);

    const dbResult = await pool.query(
      "SELECT id FROM media_files WHERE user_id = $1",
      [userId],
    );

    expect(dbResult.rowCount).toBe(0);
  });

  // ==================================================
  // TEST 6: MEDIA QUEUE ENQUEUE FAILURE
  // ==================================================

  it("preserves the upload and independently queues image analysis and face processing when media-processing enqueue fails", async () => {
    const pngBuffer = await createPng();

    // Simulate media-processing queue failure.
    const addBulkSpy = vi
      .spyOn(mediaProcessingQueue, "addBulk")
      .mockRejectedValueOnce(new Error("Simulated media queue failure"));

    const response = await request(app)
      .post("/api/v1/media/upload/single")
      .set("Cookie", `session=${sessionId}`)
      .attach("image", pngBuffer, {
        filename: "media-queue-failure.png",
        contentType: "image/png",
      });

    expect(addBulkSpy).toHaveBeenCalled();

    // Upload should still succeed.
    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);

    expect(response.body.processing).toEqual({
      mediaQueued: false,
      analysisQueued: true,
      faceQueued: true,
    });

    expect(response.body.processingQueued).toBe(false);

    const uploadedImage = response.body.image;

    expect(uploadedImage).toBeDefined();

    // Original image must be preserved.
    await expect(
      fs.access(path.join(mediaStorageDir, uploadedImage.storage_key)),
    ).resolves.toBeUndefined();

    // Database record must be preserved.
    const dbResult = await pool.query(
      `
        SELECT id, processing_status
        FROM media_files
        WHERE id = $1 AND user_id = $2
        `,
      [uploadedImage.id, userId],
    );

    expect(dbResult.rowCount).toBe(1);
    expect(dbResult.rows[0].processing_status).toBe("uploaded");

    // Analysis job must still be queued independently.
    const analysisJob = await imageAnalysisQueue.getJob(
      `analysis-${uploadedImage.id}`,
    );

    expect(analysisJob).toBeDefined();

    expect(analysisJob?.data).toMatchObject({
      mediaId: uploadedImage.id,
      userId,
    });

    // Face job must still be queued independently.
    const faceJob = await faceQueue.getJob(`face-${uploadedImage.id}`);

    expect(faceJob).toBeDefined();

    expect(faceJob?.data).toMatchObject({
      mediaId: uploadedImage.id,
      userId,
    });

    // Media job should not exist because enqueue failed.
    const mediaJob = await mediaProcessingQueue.getJob(uploadedImage.id);

    expect(mediaJob).toBeUndefined();
  });

  // ==================================================
  // TEST 7: ANALYSIS QUEUE ENQUEUE FAILURE
  // ==================================================

  it("preserves the upload and independently queues media processing and face processing when image-analysis enqueue fails", async () => {
    const pngBuffer = await createPng();

    // Simulate image-analysis queue failure.
    const addBulkSpy = vi
      .spyOn(imageAnalysisQueue, "addBulk")
      .mockRejectedValueOnce(new Error("Simulated analysis queue failure"));

    const response = await request(app)
      .post("/api/v1/media/upload/single")
      .set("Cookie", `session=${sessionId}`)
      .attach("image", pngBuffer, {
        filename: "analysis-queue-failure.png",
        contentType: "image/png",
      });

    expect(addBulkSpy).toHaveBeenCalled();

    // Upload should still succeed.
    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);

    expect(response.body.processing).toEqual({
      mediaQueued: true,
      analysisQueued: false,
      faceQueued: true,
    });

    expect(response.body.processingQueued).toBe(false);

    const uploadedImage = response.body.image;

    expect(uploadedImage).toBeDefined();

    // Original image must be preserved.
    await expect(
      fs.access(path.join(mediaStorageDir, uploadedImage.storage_key)),
    ).resolves.toBeUndefined();

    // Database record must be preserved.
    const dbResult = await pool.query(
      `
        SELECT id, processing_status
        FROM media_files
        WHERE id = $1 AND user_id = $2
        `,
      [uploadedImage.id, userId],
    );

    expect(dbResult.rowCount).toBe(1);
    expect(dbResult.rows[0].processing_status).toBe("uploaded");

    // Media-processing job must still be queued independently.
    const mediaJob = await mediaProcessingQueue.getJob(uploadedImage.id);

    expect(mediaJob).toBeDefined();

    expect(mediaJob?.data).toMatchObject({
      mediaId: uploadedImage.id,
      userId,
      storageKey: uploadedImage.storage_key,
    });

    // Face-processing job must still be queued independently.
    const faceJob = await faceQueue.getJob(`face-${uploadedImage.id}`);

    expect(faceJob).toBeDefined();

    expect(faceJob?.data).toMatchObject({
      mediaId: uploadedImage.id,
      userId,
    });

    // Analysis job should not exist because enqueue failed.
    const analysisJob = await imageAnalysisQueue.getJob(
      `analysis-${uploadedImage.id}`,
    );

    expect(analysisJob).toBeUndefined();
  });

  // ==================================================
  // DOCUMENT UPLOAD INTEGRATION TESTS
  // ==================================================

  it("uploads PDF and image documents and persists their metadata without queuing image jobs", async () => {
    const pdfBuffer = Buffer.from(
      "%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF",
    );
    const pngBuffer = await createPng();

    const response = await request(app)
      .post("/api/v1/media/upload/documents")
      .set("Cookie", `session=${sessionId}`)
      .attach("documents", pdfBuffer, {
        filename: "receipt.pdf",
        contentType: "application/pdf",
      })
      .attach("documents", pngBuffer, {
        filename: "document-screenshot.png",
        contentType: "image/png",
      });

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.count).toBe(2);
    expect(response.body.documents).toHaveLength(2);

    for (const document of response.body.documents) {
      expect(document.id).toBeDefined();
      expect(document.storage_key).toBeDefined();

      await expect(
        fs.access(path.join(mediaStorageDir, document.storage_key)),
      ).resolves.toBeUndefined();

      const dbResult = await pool.query(
        `
        SELECT id, user_id, mime_type, processing_status,
               document_processing_status
        FROM media_files
        WHERE id = $1 AND user_id = $2
        `,
        [document.id, userId],
      );

      expect(dbResult.rowCount).toBe(1);
      expect(dbResult.rows[0].processing_status).toBe("uploaded");
      expect(dbResult.rows[0].document_processing_status).toBe("pending");

      // Each document must enter the dedicated document-processing queue.
      const documentJob = await documentProcessingQueue.getJob(
        `document-${document.id}`,
      );

      expect(documentJob).toBeDefined();
      expect(documentJob?.data).toMatchObject({
        mediaId: document.id,
        userId,
      });

      // Documents must not enter image-processing pipelines.
      expect(await mediaProcessingQueue.getJob(document.id)).toBeUndefined();
      expect(
        await imageAnalysisQueue.getJob(`analysis-${document.id}`),
      ).toBeUndefined();
      expect(
        await faceQueue.getJob(`face-${document.id}`),
      ).toBeUndefined();
    }

    expect(
      response.body.documents.map((document: { mime_type: string }) => document.mime_type),
    ).toEqual(["application/pdf", "image/png"]);
  });

  it("rejects document uploads without authentication", async () => {
    const pdfBuffer = Buffer.from("%PDF-1.4\n%%EOF");

    const response = await request(app)
      .post("/api/v1/media/upload/documents")
      .attach("documents", pdfBuffer, {
        filename: "unauthorized.pdf",
        contentType: "application/pdf",
      });

    expect(response.status).toBe(401);

    const dbResult = await pool.query(
      "SELECT id FROM media_files WHERE user_id = $1",
      [userId],
    );

    expect(dbResult.rowCount).toBe(0);
  });

  it("rejects unsupported document MIME types", async () => {
    const response = await request(app)
      .post("/api/v1/media/upload/documents")
      .set("Cookie", `session=${sessionId}`)
      .attach("documents", Buffer.from("plain text"), {
        filename: "notes.txt",
        contentType: "text/plain",
      });

    expect(response.status).toBe(400);
    expect(response.body.message).toBe(
      "Only PDF, JPEG, PNG and WEBP documents are allowed.",
    );

    const dbResult = await pool.query(
      "SELECT id FROM media_files WHERE user_id = $1",
      [userId],
    );

    expect(dbResult.rowCount).toBe(0);
  });

  it("rejects documents larger than 20 MB", async () => {
    const largeBuffer = Buffer.alloc(20 * 1024 * 1024 + 1);

    const response = await request(app)
      .post("/api/v1/media/upload/documents")
      .set("Cookie", `session=${sessionId}`)
      .attach("documents", largeBuffer, {
        filename: "large-document.pdf",
        contentType: "application/pdf",
      });

    expect(response.status).toBe(413);

    const dbResult = await pool.query(
      "SELECT id FROM media_files WHERE user_id = $1",
      [userId],
    );

    expect(dbResult.rowCount).toBe(0);
  });

  it("rejects more than 10 documents in one request", async () => {
    const pdfBuffer = Buffer.from("%PDF-1.4\n%%EOF");

    let uploadRequest = request(app)
      .post("/api/v1/media/upload/documents")
      .set("Cookie", `session=${sessionId}`);

    for (let index = 0; index < 11; index++) {
      uploadRequest = uploadRequest.attach(
        "documents",
        pdfBuffer,
        {
          filename: `document-${index}.pdf`,
          contentType: "application/pdf",
        },
      );
    }

    const response = await uploadRequest;

    expect(response.status).toBe(400);
    expect(response.body.message).toBe(
      "You can upload a maximum of 10 documents per request.",
    );

    const dbResult = await pool.query(
      "SELECT id FROM media_files WHERE user_id = $1",
      [userId],
    );

    expect(dbResult.rowCount).toBe(0);
  });


  it("requeues a failed document and resets its processing state", async () => {
    const pdfBuffer = Buffer.from("%PDF-1.4\n%%EOF");

    const upload = await request(app)
      .post("/api/v1/media/upload/documents")
      .set("Cookie", `session=${sessionId}`)
      .attach("documents", pdfBuffer, {
        filename: "retry-document.pdf",
        contentType: "application/pdf",
      });

    expect(upload.status).toBe(201);

    const documentId = upload.body.documents[0].id;
    const jobId = `document-${documentId}`;
    const originalJob = await documentProcessingQueue.getJob(jobId);

    expect(originalJob).toBeDefined();
    await originalJob!.remove();

    await pool.query(
      `
      UPDATE media_files
      SET
        document_processing_status = 'failed',
        document_processing_error = 'Synthetic extraction failure',
        document_processing_attempt_count = 3
      WHERE id = $1 AND user_id = $2
      `,
      [documentId, userId],
    );

    const response = await request(app)
      .post(`/api/v1/media/documents/${documentId}/reprocess`)
      .set("Cookie", `session=${sessionId}`);

    expect(response.status).toBe(202);
    expect(response.body.success).toBe(true);
    expect(response.body.processingQueued).toBe(true);

    const dbResult = await pool.query(
      `
      SELECT
        document_processing_status,
        document_processing_error,
        document_processing_attempt_count
      FROM media_files
      WHERE id = $1 AND user_id = $2
      `,
      [documentId, userId],
    );

    expect(dbResult.rows[0]).toMatchObject({
      document_processing_status: "pending",
      document_processing_error: null,
      document_processing_attempt_count: 3,
    });

    const retryJob = await documentProcessingQueue.getJob(jobId);
    expect(retryJob).toBeDefined();
    expect(retryJob?.data).toMatchObject({
      mediaId: documentId,
      userId,
    });
  });

  it("rejects reprocessing a document that has not failed", async () => {
    const pdfBuffer = Buffer.from("%PDF-1.4\n%%EOF");

    const upload = await request(app)
      .post("/api/v1/media/upload/documents")
      .set("Cookie", `session=${sessionId}`)
      .attach("documents", pdfBuffer, {
        filename: "pending-document.pdf",
        contentType: "application/pdf",
      });

    expect(upload.status).toBe(201);

    const documentId = upload.body.documents[0].id;

    const response = await request(app)
      .post(`/api/v1/media/documents/${documentId}/reprocess`)
      .set("Cookie", `session=${sessionId}`);

    expect(response.status).toBe(409);
    expect(response.body.success).toBe(false);
    expect(response.body.status).toBe("pending");
  });

  it("requires authentication to reprocess a document", async () => {
    const response = await request(app)
      .post("/api/v1/media/documents/00000000-0000-0000-0000-000000000000/reprocess");

    expect(response.status).toBe(401);
  });


  // ==================================================
  // AUDIO / VIDEO UPLOAD INTEGRATION TESTS
  // ==================================================

  it("uploads valid audio, persists probed metadata, and queues audio processing", async () => {
    const audioBuffer = await createAudioFixture();

    const response = await request(app)
      .post("/api/v1/media/upload/audio")
      .set("Cookie", `session=${sessionId}`)
      .attach("audio", audioBuffer, {
        filename: "test-audio.wav",
        contentType: "audio/wav",
      });

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.processingQueued).toBe(true);

    const audio = response.body.audio;
    expect(audio?.id).toBeDefined();
    expect(audio?.storage_key).toBeDefined();

    await expect(
      fs.access(path.join(mediaStorageDir, audio.storage_key)),
    ).resolves.toBeUndefined();

    const dbResult = await pool.query(
      `
      SELECT id, user_id, mime_type, file_size, duration_seconds,
             processing_status, audio_processing_status
      FROM media_files
      WHERE id = $1 AND user_id = $2
      `,
      [audio.id, userId],
    );

    expect(dbResult.rowCount).toBe(1);
    expect(dbResult.rows[0]).toMatchObject({
      user_id: userId,
      mime_type: "audio/wav",
      processing_status: "uploaded",
      audio_processing_status: "pending",
    });
    expect(Number(dbResult.rows[0].duration_seconds)).toBeGreaterThan(0);
    expect(Number(dbResult.rows[0].file_size)).toBe(audioBuffer.length);

    const job = await audioProcessingQueue.getJob(`audio-${audio.id}`);
    expect(job).toBeDefined();
    expect(job?.data).toMatchObject({
      mediaId: audio.id,
      userId,
    });

    expect(await videoProcessingQueue.getJob(`video-${audio.id}`)).toBeUndefined();
  });

  it("uploads valid video, persists probed metadata, and queues video processing", async () => {
    const videoBuffer = await createVideoFixture();

    const response = await request(app)
      .post("/api/v1/media/upload/video")
      .set("Cookie", `session=${sessionId}`)
      .attach("video", videoBuffer, {
        filename: "test-video.mp4",
        contentType: "video/mp4",
      });

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.processingQueued).toBe(true);

    const video = response.body.video;
    expect(video?.id).toBeDefined();
    expect(video?.storage_key).toBeDefined();

    await expect(
      fs.access(path.join(mediaStorageDir, video.storage_key)),
    ).resolves.toBeUndefined();

    const dbResult = await pool.query(
      `
      SELECT id, user_id, mime_type, file_size, duration_seconds,
             processing_status, video_processing_status
      FROM media_files
      WHERE id = $1 AND user_id = $2
      `,
      [video.id, userId],
    );

    expect(dbResult.rowCount).toBe(1);
    expect(dbResult.rows[0]).toMatchObject({
      user_id: userId,
      mime_type: "video/mp4",
      processing_status: "uploaded",
      video_processing_status: "pending",
    });
    expect(Number(dbResult.rows[0].duration_seconds)).toBeGreaterThan(0);
    expect(Number(dbResult.rows[0].file_size)).toBe(videoBuffer.length);

    const job = await videoProcessingQueue.getJob(`video-${video.id}`);
    expect(job).toBeDefined();
    expect(job?.data).toMatchObject({
      mediaId: video.id,
      userId,
    });

    expect(await audioProcessingQueue.getJob(`audio-${video.id}`)).toBeUndefined();
  });

  it("rejects malformed audio and video files without creating database records", async () => {
    const invalidBuffer = Buffer.from("not a real audio or video file");

    const audioResponse = await request(app)
      .post("/api/v1/media/upload/audio")
      .set("Cookie", `session=${sessionId}`)
      .attach("audio", invalidBuffer, {
        filename: "invalid.wav",
        contentType: "audio/wav",
      });

    expect(audioResponse.status).toBe(400);

    const videoResponse = await request(app)
      .post("/api/v1/media/upload/video")
      .set("Cookie", `session=${sessionId}`)
      .attach("video", invalidBuffer, {
        filename: "invalid.mp4",
        contentType: "video/mp4",
      });

    expect(videoResponse.status).toBe(400);

    const dbResult = await pool.query(
      "SELECT id FROM media_files WHERE user_id = $1",
      [userId],
    );
    expect(dbResult.rowCount).toBe(0);
  });

  it("requires authentication for audio and video uploads", async () => {
    const audioBuffer = await createAudioFixture();
    const videoBuffer = await createVideoFixture();

    const audioResponse = await request(app)
      .post("/api/v1/media/upload/audio")
      .attach("audio", audioBuffer, {
        filename: "unauthorized.wav",
        contentType: "audio/wav",
      });

    expect(audioResponse.status).toBe(401);

    const videoResponse = await request(app)
      .post("/api/v1/media/upload/video")
      .attach("video", videoBuffer, {
        filename: "unauthorized.mp4",
        contentType: "video/mp4",
      });

    expect(videoResponse.status).toBe(401);

    const dbResult = await pool.query(
      "SELECT id FROM media_files WHERE user_id = $1",
      [userId],
    );
    expect(dbResult.rowCount).toBe(0);
  });


});
