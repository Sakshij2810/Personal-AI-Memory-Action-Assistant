import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import request from "supertest";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

import app from "../app.js";
import pool from "../config/db.js";
import redis from "../shared/redis/redis.js";
import bullmqRedis from "../shared/redis/bullmq-connection.js";
import { env } from "../lib/env.js";
import { getMediaStorage } from "../services/storage/storage.service.js";

describe("Audio/video library and playback integration", () => {
  let userId: string;
  let sessionId: string;
  let otherUserId: string;
  let otherSessionId: string;

  const createdStorageKeys: string[] = [];
  const createdFrameKeys: string[] = [];

  const createUser = async (prefix: string) => {
    const uid = `${prefix}-${crypto.randomUUID()}`;
    const session = crypto.randomUUID();

    const result = await pool.query(
      `INSERT INTO users (firebase_uid, email, display_name)
       VALUES ($1, $2, $3) RETURNING id`,
      [uid, `${uid}@example.com`, "Audio Video Test User"],
    );

    await redis.set(
      `session:${session}`,
      JSON.stringify({
        id: result.rows[0].id,
        email: `${uid}@example.com`,
      }),
      "EX",
      600,
    );

    return { id: result.rows[0].id as string, session };
  };

  const createMedia = async (
    ownerId: string,
    kind: "audio" | "video",
    storageKey = `${crypto.randomUUID()}.${kind === "audio" ? "wav" : "mp4"}`,
  ) => {
    const mimeType = kind === "audio" ? "audio/wav" : "video/mp4";

    const result = await pool.query(
      `INSERT INTO media_files (
         user_id, filename, storage_key, mime_type,
         file_size, status, duration_seconds,
         audio_processing_status, video_processing_status
       )
       VALUES (
         $1, $2, $3, $4, $5, 'uploaded', 12.5,
         'completed', 'completed'
       )
       RETURNING id`,
      [
        ownerId,
        storageKey,
        storageKey,
        mimeType,
        1024,
      ],
    );

    return result.rows[0].id as string;
  };

  const putStorageFixture = async (
    area: "originals" | "video-frames",
    key: string,
    content: Buffer | string,
  ) => {
    const temporaryDirectory = await fs.mkdtemp(
      path.join(os.tmpdir(), "memosphere-audio-video-test-"),
    );
    const sourcePath = path.join(temporaryDirectory, "fixture");

    try {
      await fs.writeFile(sourcePath, content);
      await getMediaStorage().putFile({
        area,
        key,
        sourcePath,
        contentType: area === "originals" ? "audio/wav" : "image/jpeg",
      });
    } finally {
      await fs.rm(temporaryDirectory, { recursive: true, force: true });
    }
  };

  beforeAll(async () => {
    const db = await pool.query("SELECT current_database() AS name");

    if (db.rows[0].name !== "memora_ai_test") {
      throw new Error(`Unsafe test database: ${db.rows[0].name}`);
    }

    if (!env.DATABASE_URL.includes("memora_ai_test")) {
      throw new Error("Unsafe DATABASE_URL.");
    }

    if (new URL(env.REDIS_URL).pathname !== "/1") {
      throw new Error("Unsafe Redis database. Expected /1.");
    }

    await redis.ping();
    await bullmqRedis.ping();
  });

  beforeEach(async () => {
    const user = await createUser("audio-video");
    userId = user.id;
    sessionId = user.session;

    const other = await createUser("audio-video-other");
    otherUserId = other.id;
    otherSessionId = other.session;
  });

  afterEach(async () => {
    for (const key of createdStorageKeys.splice(0)) {
      await getMediaStorage().deleteFile("originals", key);
    }

    for (const key of createdFrameKeys.splice(0)) {
      await getMediaStorage().deleteFile("video-frames", key);
    }

    await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [
      [userId, otherUserId],
    ]);

    await redis.del(`session:${sessionId}`, `session:${otherSessionId}`);
  });

  afterAll(async () => {
    await bullmqRedis.quit();
    await redis.quit();
    await pool.end();
  });

  it("requires authentication for the library", async () => {
    const response = await request(app).get("/api/v1/media/audio-video");
    expect(response.status).toBe(401);
  });

  it("lists only the authenticated user's audio and video", async () => {
    const audioId = await createMedia(userId, "audio");
    const videoId = await createMedia(userId, "video");
    await createMedia(otherUserId, "audio");

    const response = await request(app)
      .get("/api/v1/media/audio-video")
      .set("Cookie", `session=${sessionId}`);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.count).toBe(2);

    const ids = response.body.media.map((item: { id: string }) => item.id);
    expect(ids).toContain(audioId);
    expect(ids).toContain(videoId);
    expect(ids).not.toContain(otherUserId);
  });

  it("returns timestamped transcript segments with speaker labels", async () => {
    const mediaId = await createMedia(userId, "audio");

    await pool.query(
      `INSERT INTO audio_transcript_segments (
         media_file_id, user_id, segment_index,
         start_seconds, end_seconds, transcript_text, speaker_label
       )
       VALUES ($1, $2, 0, 1.25, 2.75, 'Hello there.', 'spk:0')`,
      [mediaId, userId],
    );

    const response = await request(app)
      .get(`/api/v1/media/${mediaId}/audio-video`)
      .set("Cookie", `session=${sessionId}`);

    expect(response.status).toBe(200);
    expect(response.body.media.id).toBe(mediaId);
    expect(response.body.transcript).toHaveLength(1);
    expect(response.body.transcript[0]).toMatchObject({
      segment_index: 0,
      transcript_text: "Hello there.",
      speaker_label: "spk:0",
    });
    expect(Number(response.body.transcript[0].start_seconds)).toBe(1.25);
    expect(Number(response.body.transcript[0].end_seconds)).toBe(2.75);
    expect(response.body.scenes).toEqual([]);
  });

  it("returns timestamped video scenes without exposing storage keys", async () => {
    const mediaId = await createMedia(userId, "video");

    await pool.query(
      `INSERT INTO video_scenes (
         media_file_id, user_id, scene_index,
         start_seconds, end_seconds, description, frame_storage_key
       )
       VALUES ($1, $2, 0, 3.0, 5.5, 'A person enters the room.', NULL)`,
      [mediaId, userId],
    );

    const response = await request(app)
      .get(`/api/v1/media/${mediaId}/audio-video`)
      .set("Cookie", `session=${sessionId}`);

    expect(response.status).toBe(200);
    expect(response.body.scenes).toHaveLength(1);
    expect(response.body.scenes[0]).toMatchObject({
      scene_index: 0,
      description: "A person enters the room.",
      frame_url: `/api/v1/media/${mediaId}/frames/${response.body.scenes[0].id}`,
    });
    expect(response.body.scenes[0]).not.toHaveProperty("frame_storage_key");
    expect(response.body.transcript).toEqual([]);
  });

  it("does not reveal another user's recording details", async () => {
    const mediaId = await createMedia(otherUserId, "audio");

    const response = await request(app)
      .get(`/api/v1/media/${mediaId}/audio-video`)
      .set("Cookie", `session=${sessionId}`);

    expect(response.status).toBe(404);
  });

  it("streams the original recording and supports byte-range seeking", async () => {
    const mediaId = await createMedia(userId, "audio");
    const storageKey = `${crypto.randomUUID()}.wav`;
    const content = Buffer.from("0123456789abcdef");

    await putStorageFixture("originals", storageKey, content);
    createdStorageKeys.push(storageKey);

    await pool.query(
      `UPDATE media_files
       SET storage_key = $1, file_size = $2
       WHERE id = $3`,
      [storageKey, content.length, mediaId],
    );

    const full = await request(app)
      .get(`/api/v1/media/${mediaId}/stream`)
      .set("Cookie", `session=${sessionId}`);

    expect(full.status).toBe(200);
    expect(full.headers["accept-ranges"]).toBe("bytes");
    expect(Buffer.from(full.body).toString()).toBe(content.toString());

    const partial = await request(app)
      .get(`/api/v1/media/${mediaId}/stream`)
      .set("Cookie", `session=${sessionId}`)
      .set("Range", "bytes=4-7")
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => callback(null, Buffer.concat(chunks)));
      });

    expect(partial.status).toBe(206);
    expect(partial.headers["content-range"]).toBe("bytes 4-7/16");
    expect(Buffer.from(partial.body).toString()).toBe("4567");
  });

  it("returns 416 for an unsatisfiable byte range", async () => {
    const mediaId = await createMedia(userId, "audio");
    const storageKey = `${crypto.randomUUID()}.wav`;

    await putStorageFixture("originals", storageKey, "short");
    createdStorageKeys.push(storageKey);

    await pool.query(
      `UPDATE media_files
       SET storage_key = $1, file_size = $2
       WHERE id = $3`,
      [storageKey, Buffer.byteLength("short"), mediaId],
    );

    const response = await request(app)
      .get(`/api/v1/media/${mediaId}/stream`)
      .set("Cookie", `session=${sessionId}`)
      .set("Range", "bytes=50-60");

    expect(response.status).toBe(416);
    expect(response.headers["content-range"]).toBe("bytes */5");
  });

  it("does not stream another user's recording", async () => {
    const mediaId = await createMedia(otherUserId, "audio");

    const response = await request(app)
      .get(`/api/v1/media/${mediaId}/stream`)
      .set("Cookie", `session=${sessionId}`);

    expect(response.status).toBe(404);
  });

  it("serves a scene frame only to its recording owner", async () => {
    const mediaId = await createMedia(userId, "video");
    const sceneId = crypto.randomUUID();
    const frameKey = `${mediaId}/frame-test.jpg`;
    await putStorageFixture(
      "video-frames",
      frameKey,
      Buffer.from("test-frame"),
    );
    createdFrameKeys.push(frameKey);

    await pool.query(
      `INSERT INTO video_scenes (
         id, media_file_id, user_id, scene_index,
         start_seconds, end_seconds, description, frame_storage_key
       )
       VALUES ($1, $2, $3, 0, 1, 2, 'Test frame', $4)`,
      [sceneId, mediaId, userId, frameKey],
    );

    const ownerResponse = await request(app)
      .get(`/api/v1/media/${mediaId}/frames/${sceneId}`)
      .set("Cookie", `session=${sessionId}`);

    expect(ownerResponse.status).toBe(200);
    expect(ownerResponse.headers["content-type"]).toContain("image/jpeg");

    const otherResponse = await request(app)
      .get(`/api/v1/media/${mediaId}/frames/${sceneId}`)
      .set("Cookie", `session=${otherSessionId}`);

    expect(otherResponse.status).toBe(404);
  });

  it("returns 404 for a recording that does not exist", async () => {
    const response = await request(app)
      .get(`/api/v1/media/${crypto.randomUUID()}/audio-video`)
      .set("Cookie", `session=${sessionId}`);

    expect(response.status).toBe(404);
  });
});
