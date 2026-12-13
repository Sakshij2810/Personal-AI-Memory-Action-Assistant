// backend/tests/media-recorvery-delete.test.ts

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
import os from "node:os";
import crypto from "node:crypto";

import app from "../app.js";
import pool from "../config/db.js";
import redis from "../shared/redis/redis.js";
import bullmqRedis from "../shared/redis/bullmq-connection.js";
import mediaProcessingQueue from "../queues/media.queue.js";

import {
  recoverUnqueuedMediaJobs,
  recoverStuckProcessingJobs,
} from "../helpers/thumbnail.helper.js";

import { getMediaStorage } from "../services/storage/storage.service.js";
import type { StorageArea } from "../services/storage/storage.types.js";
import { env } from "../lib/env.js";
import {
  claimMediaDeletionJob,
  completeMediaDeletionJob,
  retryMediaDeletionJob,
} from "../services/media-quota/media-deletion.repository.js";

describe("Media recovery and deletion integration tests", () => {
  let userId: string;
  let sessionId: string;

  const putStorageFixture = async (
    area: StorageArea,
    key: string,
    content: Buffer,
  ) => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "memosphere-test-"));
    const sourcePath = path.join(tempDir, "fixture");

    try {
      await fs.writeFile(sourcePath, content);
      await getMediaStorage().putFile({ area, key, sourcePath });
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  };

  const createPng = async () =>
    sharp({
      create: {
        width: 100,
        height: 100,
        channels: 3,
        background: { r: 255, g: 0, b: 0 },
      },
    })
      .png()
      .toBuffer();

  const createMediaRecord = async (
    options: {
      processingStatus?: "uploaded" | "processing" | "completed" | "failed";
      processingStartedAt?: string | null;
      storageKey?: string;
      thumbnailKey?: string | null;
      mimeType?: string;
      filename?: string;
    } = {},
  ) => {
    const id = crypto.randomUUID();
    const storageKey = options.storageKey ?? `${id}.png`;

    const result = await pool.query(
      `
      INSERT INTO media_files (
        id,
        user_id,
        filename,
        storage_key,
        mime_type,
        file_size,
        status,
        processing_status,
        processing_started_at,
        thumbnail_key
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING *
      `,
      [
        id,
        userId,
        options.filename ?? "recovery-delete-test.png",
        storageKey,
        options.mimeType ?? "image/png",
        1000,
        "uploaded",
        options.processingStatus ?? "uploaded",
        options.processingStartedAt ?? null,
        options.thumbnailKey ?? null,
      ],
    );

    return result.rows[0];
  };

  const makeMediaStale = async (mediaId: string) => {
    await pool.query(
      `
      UPDATE media_files
      SET processing_started_at = NOW() - INTERVAL '10 minutes'
      WHERE id = $1
      `,
      [mediaId],
    );
  };

  const createSessionUser = async () => {
    const firebaseUid = `test-${crypto.randomUUID()}`;
    sessionId = crypto.randomUUID();

    const result = await pool.query(
      `
      INSERT INTO users (firebase_uid, email, display_name)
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
  };

  const removeMediaFiles = async () => {
    const result = await pool.query(
      `
      SELECT id, storage_key, thumbnail_key
      FROM media_files
      WHERE user_id = $1
      `,
      [userId],
    );

    for (const media of result.rows) {
      const job = await mediaProcessingQueue.getJob(media.id);

      if (job) {
        const state = await job.getState();

        if (state !== "active") {
          await job.remove().catch(() => undefined);
        }
      }

      const isSafeStorageKey = (key: string): boolean =>
        Boolean(key) &&
        !key.includes("\\0") &&
        !key.includes("\\\\") &&
        !key.startsWith("/") &&
        !key.split("/").some(
          (segment) => !segment || segment === "." || segment === "..",
        );

      if (media.storage_key && isSafeStorageKey(media.storage_key)) {
        await getMediaStorage().deleteFile("originals", media.storage_key);
      }

      if (media.thumbnail_key && isSafeStorageKey(media.thumbnail_key)) {
        await getMediaStorage().deleteFile("thumbnails", media.thumbnail_key);
      }
    }

    await pool.query("DELETE FROM media_files WHERE user_id = $1", [userId]);
  };

  beforeAll(async () => {
    const dbResult = await pool.query("SELECT current_database() AS name");

    if (dbResult.rows[0].name !== "memora_ai_test") {
      throw new Error(
        `Unsafe test database: ${dbResult.rows[0].name}. Expected memora_ai_test.`,
      );
    }

    const redisUrl = new URL(env.REDIS_URL!);

    if (redisUrl.pathname !== "/1") {
      throw new Error(
        `Unsafe Redis database: ${redisUrl.pathname}. Expected /1.`,
      );
    }

    await redis.ping();
    await bullmqRedis.ping();
    await mediaProcessingQueue.waitUntilReady();

  });

  beforeEach(async () => {
    await createSessionUser();
  });

  afterEach(async () => {
    // Restore spies before cleanup because cleanup uses the real queue/filesystem.
    vi.restoreAllMocks();

    await removeMediaFiles();

    // Deletion jobs intentionally survive media and user deletion.
    await pool.query(
      "DELETE FROM media_deletion_jobs WHERE user_id = $1",
      [userId],
    );

    await pool.query("DELETE FROM users WHERE id = $1", [userId]);

    await redis.del(`session:${sessionId}`);
  });

  afterAll(async () => {
    // This suite does not own the worker or shared connection lifecycle.
  });

  // ==================================================
  // RECOVERY: UNQUEUED MEDIA
  // ==================================================

  describe("recoverUnqueuedMediaJobs()", () => {
    it("recreates a job when uploaded media has no BullMQ job", async () => {
      const media = await createMediaRecord({
        processingStatus: "uploaded",
      });

      expect(await mediaProcessingQueue.getJob(media.id)).toBeUndefined();

      await recoverUnqueuedMediaJobs();

      const job = await mediaProcessingQueue.getJob(media.id);

      expect(job).toBeDefined();
      expect(job?.name).toBe("process-image");

      expect(job?.data).toMatchObject({
        mediaId: media.id,
        userId,
        storageKey: media.storage_key,
      });
    });

    it("does not create a duplicate when a waiting job already exists", async () => {
      const media = await createMediaRecord({
        processingStatus: "uploaded",
      });

      await mediaProcessingQueue.add(
        "process-image",
        {
          mediaId: media.id,
          userId,
          storageKey: media.storage_key,
        },
        { jobId: media.id },
      );

      const existingJob = await mediaProcessingQueue.getJob(media.id);

      expect(existingJob).toBeDefined();
      expect(await existingJob!.getState()).toBe("waiting");

      await recoverUnqueuedMediaJobs();

      const jobAfterRecovery = await mediaProcessingQueue.getJob(media.id);

      expect(jobAfterRecovery).toBeDefined();
      expect(jobAfterRecovery?.id).toBe(media.id);
      expect(await jobAfterRecovery!.getState()).toBe("waiting");
    });

    it("recovers multiple unqueued media records in one run", async () => {
      const mediaRecords = [];

      for (let index = 0; index < 10; index++) {
        const media = await createMediaRecord({
          processingStatus: "uploaded",
        });

        mediaRecords.push(media);
      }

      await recoverUnqueuedMediaJobs();

      for (const media of mediaRecords) {
        const job = await mediaProcessingQueue.getJob(media.id);

        expect(job).toBeDefined();
        expect(job?.data).toMatchObject({
          mediaId: media.id,
          userId,
          storageKey: media.storage_key,
        });
      }
    });
  });

  // ==================================================
  // RECOVERY: STUCK PROCESSING MEDIA
  // ==================================================

  describe("recoverStuckProcessingJobs()", () => {
    it("recovers a processing record with NULL processing_started_at", async () => {
      const media = await createMediaRecord({
        processingStatus: "processing",
        processingStartedAt: null,
      });

      await recoverStuckProcessingJobs();

      const job = await mediaProcessingQueue.getJob(media.id);

      expect(job).toBeDefined();

      expect(job?.data).toMatchObject({
        mediaId: media.id,
        userId,
        storageKey: media.storage_key,
      });
    });

    it("recovers a processing record older than five minutes", async () => {
      const media = await createMediaRecord({
        processingStatus: "processing",
      });

      await makeMediaStale(media.id);

      await recoverStuckProcessingJobs();

      const job = await mediaProcessingQueue.getJob(media.id);

      expect(job).toBeDefined();
      expect(job?.data.mediaId).toBe(media.id);
    });

    it("does not recreate an existing waiting job for stale media", async () => {
      const media = await createMediaRecord({
        processingStatus: "processing",
      });

      await makeMediaStale(media.id);

      await mediaProcessingQueue.add(
        "process-image",
        {
          mediaId: media.id,
          userId,
          storageKey: media.storage_key,
        },
        { jobId: media.id },
      );

      const existingJob = await mediaProcessingQueue.getJob(media.id);

      expect(await existingJob!.getState()).toBe("waiting");

      await recoverStuckProcessingJobs();

      const jobAfterRecovery = await mediaProcessingQueue.getJob(media.id);

      expect(jobAfterRecovery).toBeDefined();
      expect(jobAfterRecovery?.id).toBe(media.id);
      expect(await jobAfterRecovery!.getState()).toBe("waiting");
    });

    it.each(["active", "delayed"] as const)(
      "does not recreate an existing %s job",
      async (existingState) => {
        const media = await createMediaRecord({
          processingStatus: "processing",
        });

        await makeMediaStale(media.id);

        // Simulate BullMQ returning an existing job in this state.
        // This isolates the recovery helper's state-handling behavior.
        const fakeJob = {
          getState: vi.fn().mockResolvedValue(existingState),
        };

        const getJobSpy = vi
          .spyOn(mediaProcessingQueue, "getJob")
          .mockResolvedValue(fakeJob as any);

        const addSpy = vi.spyOn(mediaProcessingQueue, "add");

        await recoverStuckProcessingJobs();

        expect(getJobSpy).toHaveBeenCalledWith(media.id);
        expect(addSpy).not.toHaveBeenCalled();
      },
    );

    it("marks PostgreSQL as failed when the existing BullMQ job has permanently failed", async () => {
      const media = await createMediaRecord({
        processingStatus: "processing",
      });

      await makeMediaStale(media.id);

      const fakeJob = {
        getState: vi.fn().mockResolvedValue("failed"),
      };

      vi.spyOn(mediaProcessingQueue, "getJob").mockResolvedValue(
        fakeJob as any,
      );

      const addSpy = vi.spyOn(mediaProcessingQueue, "add");

      await recoverStuckProcessingJobs();

      expect(addSpy).not.toHaveBeenCalled();

      const result = await pool.query(
        `
        SELECT processing_status, processing_started_at
        FROM media_files
        WHERE id = $1 AND user_id = $2
        `,
        [media.id, userId],
      );

      expect(result.rowCount).toBe(1);
      expect(result.rows[0].processing_status).toBe("failed");
      expect(result.rows[0].processing_started_at).toBeNull();
    });

    it("does not mark media completed when BullMQ is completed but PostgreSQL is still processing", async () => {
      const media = await createMediaRecord({
        processingStatus: "processing",
      });

      await makeMediaStale(media.id);

      const fakeJob = {
        getState: vi.fn().mockResolvedValue("completed"),
      };

      vi.spyOn(mediaProcessingQueue, "getJob").mockResolvedValue(
        fakeJob as any,
      );

      const addSpy = vi.spyOn(mediaProcessingQueue, "add");

      await recoverStuckProcessingJobs();

      expect(addSpy).not.toHaveBeenCalled();

      const result = await pool.query(
        `
        SELECT processing_status
        FROM media_files
        WHERE id = $1 AND user_id = $2
        `,
        [media.id, userId],
      );

      // Current helper logs this inconsistency but does not reconcile it.
      expect(result.rows[0].processing_status).toBe("processing");
    });
  });

  // ==================================================
  // DELETE API
  // ==================================================

  describe("DELETE /api/v1/media/:id", () => {
    it("deletes the database record, original image, and thumbnail", async () => {
      const originalKey = `${crypto.randomUUID()}.png`;
      const thumbnailKey = `${crypto.randomUUID()}.webp`;

      const media = await createMediaRecord({
        storageKey: originalKey,
        thumbnailKey,
        processingStatus: "completed",
      });

      await putStorageFixture("originals", originalKey, await createPng());
      await putStorageFixture(
        "thumbnails",
        thumbnailKey,
        Buffer.from("thumbnail"),
      );

      const response = await request(app)
        .delete(`/api/v1/media/${media.id}`)
        .set("Cookie", `session=${sessionId}`);

      expect(response.status).toBe(200);

      expect(response.body).toMatchObject({
        success: true,
        metadataDeleted: true,
        originalDeleted: true,
        fileDeleted: true,
        thumbnailDeleted: true,
        cleanupComplete: true,
      });

      const dbResult = await pool.query(
        "SELECT id FROM media_files WHERE id = $1",
        [media.id],
      );

      expect(dbResult.rowCount).toBe(0);

      const deletionJobResult = await pool.query<{
        status: string;
        attempts: number;
        lease_token: string | null;
        completed_at: Date | null;
      }>(
        `SELECT status, attempts, lease_token, completed_at
         FROM media_deletion_jobs
         WHERE user_id = $1 AND media_id = $2`,
        [userId, media.id],
      );

      expect(deletionJobResult.rows).toHaveLength(1);
      expect(deletionJobResult.rows[0]).toMatchObject({
        status: "completed",
        attempts: 1,
        lease_token: null,
      });
      expect(deletionJobResult.rows[0].completed_at).not.toBeNull();

      expect(
        await getMediaStorage().fileExists("originals", originalKey),
      ).toBe(false);

      expect(
        await getMediaStorage().fileExists("thumbnails", thumbnailKey),
      ).toBe(false);
    });

    it.each([
      {
        label: "PDF document",
        mimeType: "application/pdf",
        filename: "employee-policy.pdf",
        extension: "pdf",
      },
      {
        label: "audio recording",
        mimeType: "audio/mpeg",
        filename: "meeting.mp3",
        extension: "mp3",
      },
      {
        label: "video recording",
        mimeType: "video/mp4",
        filename: "event.mp4",
        extension: "mp4",
      },
    ])("deletes a $label and its original file", async (fixture) => {
      const originalKey = `${crypto.randomUUID()}.${fixture.extension}`;
      const media = await createMediaRecord({
        storageKey: originalKey,
        mimeType: fixture.mimeType,
        filename: fixture.filename,
      });

      await putStorageFixture(
        "originals",
        originalKey,
        Buffer.from(`test ${fixture.label}`),
      );

      const response = await request(app)
        .delete(`/api/v1/media/${media.id}`)
        .set("Cookie", `session=${sessionId}`);

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        success: true,
        metadataDeleted: true,
        originalDeleted: true,
        thumbnailDeleted: true,
        faceCropsDeleted: true,
        videoFramesDeleted: true,
        cleanupComplete: true,
      });

      expect(
        await getMediaStorage().fileExists("originals", originalKey),
      ).toBe(false);

      const dbResult = await pool.query(
        "SELECT id FROM media_files WHERE id = $1",
        [media.id],
      );
      expect(dbResult.rowCount).toBe(0);
    });

    it("deletes video frame files along with the video record", async () => {
      const originalKey = `${crypto.randomUUID()}.mp4`;

      const media = await createMediaRecord({
        storageKey: originalKey,
        mimeType: "video/mp4",
        filename: "event.mp4",
      });
      const frameKey = `${media.id}/frame-000.jpg`;

      await putStorageFixture("originals", originalKey, Buffer.from("video"));
      await putStorageFixture("video-frames", frameKey, Buffer.from("frame"));

      const response = await request(app)
        .delete(`/api/v1/media/${media.id}`)
        .set("Cookie", `session=${sessionId}`);

      expect(response.status).toBe(200);
      expect(response.body.videoFramesDeleted).toBe(true);
      expect(response.body.cleanupComplete).toBe(true);

      expect(
        await getMediaStorage().fileExists("video-frames", frameKey),
      ).toBe(false);
      expect(
        await getMediaStorage().fileExists("originals", originalKey),
      ).toBe(false);
    });

    it("returns 401 when the user is not authenticated", async () => {
      const media = await createMediaRecord();

      const response = await request(app).delete(`/api/v1/media/${media.id}`);

      expect(response.status).toBe(401);

      const result = await pool.query(
        "SELECT id FROM media_files WHERE id = $1",
        [media.id],
      );

      expect(result.rowCount).toBe(1);
    });

    it("returns 404 when the media record does not exist", async () => {
      const response = await request(app)
        .delete(`/api/v1/media/${crypto.randomUUID()}`)
        .set("Cookie", `session=${sessionId}`);

      expect(response.status).toBe(404);
      expect(response.body.success).toBe(false);
      expect(response.body.message).toBe("Media not found.");
    });

    it("does not allow one user to delete another user's media", async () => {
      const otherFirebaseUid = `other-${crypto.randomUUID()}`;

      const otherUserResult = await pool.query(
        `
        INSERT INTO users (firebase_uid, email, display_name)
        VALUES ($1, $2, $3)
        RETURNING id
        `,
        [otherFirebaseUid, `${otherFirebaseUid}@example.com`, "Another User"],
      );

      const otherUserId = otherUserResult.rows[0].id;
      const mediaId = crypto.randomUUID();
      const storageKey = `${mediaId}.png`;

      await pool.query(
        `
        INSERT INTO media_files (
          id,
          user_id,
          filename,
          storage_key,
          mime_type,
          file_size,
          status,
          processing_status
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        `,
        [
          mediaId,
          otherUserId,
          storageKey,
          storageKey,
          "image/png",
          1000,
          "uploaded",
          "uploaded",
        ],
      );

      await putStorageFixture("originals", storageKey, await createPng());

      const response = await request(app)
        .delete(`/api/v1/media/${mediaId}`)
        .set("Cookie", `session=${sessionId}`);

      expect(response.status).toBe(404);

      const dbResult = await pool.query(
        "SELECT id FROM media_files WHERE id = $1",
        [mediaId],
      );

      expect(dbResult.rowCount).toBe(1);

      await getMediaStorage().deleteFile("originals", storageKey);

      await pool.query("DELETE FROM users WHERE id = $1", [otherUserId]);
    });

    it("treats a missing original file as successfully cleaned up", async () => {
      const originalKey = `${crypto.randomUUID()}.png`;
      const thumbnailKey = `${crypto.randomUUID()}.webp`;

      const media = await createMediaRecord({
        storageKey: originalKey,
        thumbnailKey,
        processingStatus: "completed",
      });

      // Original deliberately does not exist.
      await putStorageFixture(
        "thumbnails",
        thumbnailKey,
        Buffer.from("thumbnail"),
      );

      const response = await request(app)
        .delete(`/api/v1/media/${media.id}`)
        .set("Cookie", `session=${sessionId}`);

      expect(response.status).toBe(200);

      expect(response.body).toMatchObject({
        success: true,
        originalDeleted: true,
        thumbnailDeleted: true,
        cleanupComplete: true,
      });

      expect(
        await getMediaStorage().fileExists("thumbnails", thumbnailKey),
      ).toBe(false);
    });

    it("treats a missing thumbnail file as successfully cleaned up", async () => {
      const originalKey = `${crypto.randomUUID()}.png`;
      const thumbnailKey = `${crypto.randomUUID()}.webp`;

      const media = await createMediaRecord({
        storageKey: originalKey,
        thumbnailKey,
        processingStatus: "completed",
      });

      await putStorageFixture("originals", originalKey, await createPng());

      // Thumbnail deliberately does not exist.

      const response = await request(app)
        .delete(`/api/v1/media/${media.id}`)
        .set("Cookie", `session=${sessionId}`);

      expect(response.status).toBe(200);

      expect(response.body).toMatchObject({
        success: true,
        originalDeleted: true,
        thumbnailDeleted: true,
        cleanupComplete: true,
      });

      expect(
        await getMediaStorage().fileExists("originals", originalKey),
      ).toBe(false);
    });

    it("rejects unsafe original storage paths and preserves the database record", async () => {
      const media = await createMediaRecord({
        storageKey: `../${crypto.randomUUID()}.png`,
      });

      const response = await request(app)
        .delete(`/api/v1/media/${media.id}`)
        .set("Cookie", `session=${sessionId}`);

      expect(response.status).toBe(400);

      expect(response.body).toMatchObject({
        success: false,
        message: "Invalid file path.",
      });

      const dbResult = await pool.query(
        "SELECT id FROM media_files WHERE id = $1",
        [media.id],
      );

      expect(dbResult.rowCount).toBe(1);
    });

    it("rejects unsafe thumbnail paths and preserves the database record", async () => {
      const media = await createMediaRecord({
        thumbnailKey: `../${crypto.randomUUID()}.webp`,
      });

      const response = await request(app)
        .delete(`/api/v1/media/${media.id}`)
        .set("Cookie", `session=${sessionId}`);

      expect(response.status).toBe(400);

      expect(response.body).toMatchObject({
        success: false,
        message: "Invalid file path.",
      });

      const dbResult = await pool.query(
        "SELECT id FROM media_files WHERE id = $1",
        [media.id],
      );

      expect(dbResult.rowCount).toBe(1);
    });

    it("reclaims expired deletion leases and rejects stale lease tokens", async () => {
      const mediaId = crypto.randomUUID();
      const initialLeaseToken = crypto.randomUUID();

      const inserted = await pool.query<{ id: string }>(
        `INSERT INTO media_deletion_jobs (
           user_id,
           media_id,
           objects,
           prefixes,
           status,
           attempts,
           available_at,
           lease_token
         )
         VALUES (
           $1, $2, '[]'::jsonb, '[]'::jsonb,
           'processing', 1,
           NOW() - INTERVAL '1 second',
           $3
         )
         RETURNING id`,
        [userId, mediaId, initialLeaseToken],
      );

      const jobId = Number(inserted.rows[0].id);

      const firstClaim = await claimMediaDeletionJob();

      expect(firstClaim).not.toBeNull();
      expect(firstClaim).toMatchObject({
        id: jobId,
        attempts: 2,
      });
      expect(firstClaim!.leaseToken).not.toBe(initialLeaseToken);

      await pool.query(
        `UPDATE media_deletion_jobs
         SET available_at = NOW() - INTERVAL '1 second'
         WHERE id = $1`,
        [jobId],
      );

      const secondClaim = await claimMediaDeletionJob();

      expect(secondClaim).not.toBeNull();
      expect(secondClaim).toMatchObject({
        id: jobId,
        attempts: 3,
      });
      expect(secondClaim!.leaseToken).not.toBe(firstClaim!.leaseToken);

      await expect(
        completeMediaDeletionJob(jobId, firstClaim!.leaseToken),
      ).rejects.toThrow("no longer owned");

      await expect(
        retryMediaDeletionJob(
          jobId,
          firstClaim!.leaseToken,
          new Error("Stale worker failure"),
        ),
      ).rejects.toThrow("no longer owned");

      const currentJob = await pool.query<{
        status: string;
        attempts: number;
        lease_token: string;
      }>(
        `SELECT status, attempts, lease_token
         FROM media_deletion_jobs
         WHERE id = $1`,
        [jobId],
      );

      expect(currentJob.rows[0]).toMatchObject({
        status: "processing",
        attempts: 3,
        lease_token: secondClaim!.leaseToken,
      });

      await completeMediaDeletionJob(jobId, secondClaim!.leaseToken);
    });

    it("quarantines malformed deletion jobs without claiming them", async () => {
      const mediaId = crypto.randomUUID();

      const inserted = await pool.query<{ id: string }>(
        `INSERT INTO media_deletion_jobs (
           user_id,
           media_id,
           objects,
           prefixes,
           status,
           attempts,
           available_at
         )
         VALUES (
           $1, $2,
           '[{"area":"originals","key":"../unsafe.png"}]'::jsonb,
           '[]'::jsonb,
           'pending',
           0,
           NOW() - INTERVAL '1 second'
         )
         RETURNING id`,
        [userId, mediaId],
      );

      const jobId = Number(inserted.rows[0].id);

      const claimed = await claimMediaDeletionJob();

      expect(claimed).toBeNull();

      const result = await pool.query<{
        status: string;
        attempts: number;
        lease_token: string | null;
        last_error: string | null;
        available_at: Date;
      }>(
        `SELECT status, attempts, lease_token, last_error, available_at
         FROM media_deletion_jobs
         WHERE id = $1`,
        [jobId],
      );

      expect(result.rows[0]).toMatchObject({
        status: "failed",
        attempts: 0,
        lease_token: null,
      });
      expect(result.rows[0].last_error).toContain(
        "Invalid storage object in deletion job",
      );
      expect(result.rows[0].available_at.getTime()).toBeGreaterThan(
        Date.now() + 5 * 60 * 60 * 1000,
      );
    });

    it("reports partial cleanup when deleting the original file fails", async () => {
      const originalKey = `${crypto.randomUUID()}.png`;
      const thumbnailKey = `${crypto.randomUUID()}.webp`;

      const media = await createMediaRecord({
        storageKey: originalKey,
        thumbnailKey,
        processingStatus: "completed",
      });

      await putStorageFixture("originals", originalKey, await createPng());
      await putStorageFixture(
        "thumbnails",
        thumbnailKey,
        Buffer.from("thumbnail"),
      );

      const storage = getMediaStorage();
      const originalDeleteFile = storage.deleteFile.bind(storage);

      const deleteFileSpy = vi
        .spyOn(storage, "deleteFile")
        .mockImplementation(async (area, key) => {
          if (area === "originals" && key === originalKey) {
            throw Object.assign(
              new Error("Simulated permission error"),
              { code: "EACCES" },
            );
          }

          return originalDeleteFile(area, key);
        });

      const response = await request(app)
        .delete(`/api/v1/media/${media.id}`)
        .set("Cookie", `session=${sessionId}`);

      expect(deleteFileSpy).toHaveBeenCalledWith("originals", originalKey);
      expect(response.status).toBe(200);

      expect(response.body).toMatchObject({
        success: true,
        metadataDeleted: true,
        originalDeleted: false,
        thumbnailDeleted: true,
        cleanupComplete: false,
      });

      const dbResult = await pool.query(
        "SELECT id FROM media_files WHERE id = $1",
        [media.id],
      );

      expect(dbResult.rowCount).toBe(0);

      const deletionJobResult = await pool.query<{
        status: string;
        attempts: number;
        last_error: string | null;
        lease_token: string | null;
        available_at: Date;
      }>(
        `SELECT status, attempts, last_error, lease_token, available_at
         FROM media_deletion_jobs
         WHERE user_id = $1 AND media_id = $2`,
        [userId, media.id],
      );

      expect(deletionJobResult.rows).toHaveLength(1);
      expect(deletionJobResult.rows[0]).toMatchObject({
        status: "failed",
        attempts: 1,
        lease_token: null,
      });
      expect(deletionJobResult.rows[0].last_error).toContain(
        "Immediate media cleanup failed",
      );
      expect(new Date(deletionJobResult.rows[0].available_at).getTime())
        .toBeGreaterThan(Date.now());

      deleteFileSpy.mockRestore();

      await getMediaStorage().deleteFile("originals", originalKey);
    });
  });
});
