import {
  afterAll,
  beforeAll,
  beforeEach,
  afterEach,
  describe,
  expect,
  it,
} from "vitest";

import pool from "../config/db.js";
import {
  reserveMediaQuota,
  MediaQuotaExceededError,
  MEDIA_QUOTAS,
} from "../services/media-quota/media-quota.repository.js";

describe("Media quota enforcement", () => {
  let userId: string;

  beforeAll(async () => {
    const result = await pool.query(
      "SELECT current_database() AS name",
    );

    if (result.rows[0].name !== "memora_ai_test") {
      throw new Error("Unsafe database: expected memora_ai_test");
    }
  });

  beforeEach(async () => {
    const uid = `quota-test-${crypto.randomUUID()}`;

    const result = await pool.query(
      `INSERT INTO users (firebase_uid, email, display_name)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [uid, `${uid}@example.com`, "Quota Test User"],
    );

    userId = result.rows[0].id;
  });

  afterEach(async () => {
    if (userId) {
      await pool.query("DELETE FROM users WHERE id = $1", [userId]);
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  const insertMedia = async (
    mimeType: string,
    count: number,
  ) => {
    for (let i = 0; i < count; i++) {
      await pool.query(
        `INSERT INTO media_files (
          user_id, filename, storage_key, mime_type, file_size
        )
        VALUES ($1, $2, $3, $4, $5)`,
        [
          userId,
          `quota-${i}`,
          `quota-tests/${userId}/${crypto.randomUUID()}`,
          mimeType,
          1024,
        ],
      );
    }
  };

  const attemptReservation = async (
    category: "image" | "video",
    sizeBytes = 1024,
  ) => {
    const client = await pool.connect();

    try {
      await client.query("BEGIN");

      await reserveMediaQuota(client, userId, category, [
        { size: sizeBytes },
      ]);

      await client.query("ROLLBACK");
      return null;
    } catch (error) {
      await client.query("ROLLBACK");
      return error;
    } finally {
      client.release();
    }
  };

  it("enforces the 50-image per-user limit", async () => {
    expect(MEDIA_QUOTAS.image).toBe(50);

    await insertMedia("image/png", 50);

    const error = await attemptReservation("image");

    expect(error).toBeInstanceOf(MediaQuotaExceededError);
    expect(error).toMatchObject({
      quota: "image",
      limit: 50,
      current: 50,
      requested: 1,
      statusCode: 413,
      code: "MEDIA_QUOTA_EXCEEDED",
    });

    const count = await pool.query(
      `SELECT COUNT(*)::int AS count
       FROM media_files WHERE user_id = $1`,
      [userId],
    );

    expect(count.rows[0].count).toBe(50);
  });

  it("enforces the 10-video per-user limit", async () => {
    expect(MEDIA_QUOTAS.video).toBe(10);

    await insertMedia("video/mp4", 10);

    const error = await attemptReservation("video");

    expect(error).toBeInstanceOf(MediaQuotaExceededError);
    expect(error).toMatchObject({
      quota: "video",
      limit: 10,
      current: 10,
      requested: 1,
      statusCode: 413,
      code: "MEDIA_QUOTA_EXCEEDED",
    });

    const count = await pool.query(
      `SELECT COUNT(*)::int AS count
       FROM media_files WHERE user_id = $1`,
      [userId],
    );

    expect(count.rows[0].count).toBe(10);
  });

  it("allows exactly 1 GB and rejects storage beyond 1 GB", async () => {
    expect(MEDIA_QUOTAS.storageBytes).toBe(1024 * 1024 * 1024);

    await pool.query(
      `INSERT INTO media_files (
        user_id, filename, storage_key, mime_type, file_size
      )
      VALUES ($1, $2, $3, $4, $5)`,
      [
        userId,
        "storage-boundary",
        `quota-tests/${userId}/${crypto.randomUUID()}`,
        "image/png",
        MEDIA_QUOTAS.storageBytes - 1024,
      ],
    );

    expect(await attemptReservation("image", 1024)).toBeNull();

    await pool.query(
      `UPDATE media_files
       SET file_size = file_size + 1
       WHERE user_id = $1 AND filename = $2`,
      [userId, "storage-boundary"],
    );

    const error = await attemptReservation("image", 1024);

    expect(error).toBeInstanceOf(MediaQuotaExceededError);
    expect(error).toMatchObject({
      quota: "storage (bytes)",
      limit: MEDIA_QUOTAS.storageBytes,
      current: MEDIA_QUOTAS.storageBytes - 1023,
      requested: 1024,
      statusCode: 413,
      code: "MEDIA_QUOTA_EXCEEDED",
    });
  });

});
