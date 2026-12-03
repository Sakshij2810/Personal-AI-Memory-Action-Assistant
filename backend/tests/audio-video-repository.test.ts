import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import crypto from "node:crypto";

import pool from "../config/db.js";
import { assertTestDatabase } from "./setup/test-db.js";
import {
  claimAudioVideoProcessing,
  findAudioVideoNeedingProcessing,
  findAudioVideoJob,
  markAudioVideoProcessingCompleted,
  markAudioVideoProcessingFailed,
  saveAudioVideoMetadata,
} from "../services/audio-video/audio-video.repository.js";

describe("Audio/video repository integration tests", () => {
  let userId: string;
  const mediaIds: string[] = [];

  beforeAll(async () => {
    await assertTestDatabase();
  });

  beforeEach(async () => {
    const uid = `audio-video-repository-${crypto.randomUUID()}`;

    const user = await pool.query(
      `
      INSERT INTO users (firebase_uid, email, display_name)
      VALUES ($1, $2, $3)
      RETURNING id
      `,
      [uid, `${uid}@example.com`, "Audio Video Repository Test"],
    );

    userId = user.rows[0].id;
  });

  afterEach(async () => {
    if (userId) {
      await pool.query("DELETE FROM users WHERE id = $1", [userId]);
    }
    mediaIds.length = 0;
  });

  afterAll(async () => {
    await pool.end();
  });

  const createMedia = async (kind: "audio" | "video") => {
    const uid = crypto.randomUUID();
    const media = await saveAudioVideoMetadata(kind, {
      userId,
      filename: `${uid}.${kind === "audio" ? "mp3" : "mp4"}`,
      storageKey: `${uid}.${kind === "audio" ? "mp3" : "mp4"}`,
      mimeType: kind === "audio" ? "audio/mpeg" : "video/mp4",
      fileSize: 1024,
      durationSeconds: 12.345,
    });

    mediaIds.push(media.id);
    return media;
  };

  it.each(["audio", "video"] as const)(
    "persists %s metadata and duration",
    async (kind) => {
      const media = await createMedia(kind);

      const result = await pool.query(
        `
        SELECT mime_type, file_size, duration_seconds,
               audio_processing_status, video_processing_status
        FROM media_files
        WHERE id = $1 AND user_id = $2
        `,
        [media.id, userId],
      );

      expect(result.rows[0].mime_type).toBe(
        kind === "audio" ? "audio/mpeg" : "video/mp4",
      );
      expect(Number(result.rows[0].file_size)).toBe(1024);
      expect(Number(result.rows[0].duration_seconds)).toBe(12.345);
      expect(
        result.rows[0][`${kind}_processing_status`],
      ).toBe("pending");
    },
  );

  it.each(["audio", "video"] as const)(
    "claims %s processing with ownership and attempt tracking",
    async (kind) => {
      const media = await createMedia(kind);

      expect(
        await claimAudioVideoProcessing(kind, media.id, userId),
      ).toBe(true);

      expect(
        await claimAudioVideoProcessing(
          kind,
          media.id,
          crypto.randomUUID(),
        ),
      ).toBe(false);

      const result = await pool.query(
        `
        SELECT ${kind}_processing_status AS status,
               ${kind}_processing_attempt_count AS attempts,
               ${kind}_processing_started_at AS started_at
        FROM media_files
        WHERE id = $1
        `,
        [media.id],
      );

      expect(result.rows[0].status).toBe("processing");
      expect(result.rows[0].attempts).toBe(1);
      expect(result.rows[0].started_at).not.toBeNull();
    },
  );

  it.each(["audio", "video"] as const)(
    "completes %s processing",
    async (kind) => {
      const media = await createMedia(kind);
      await claimAudioVideoProcessing(kind, media.id, userId);

      await markAudioVideoProcessingCompleted(kind, media.id, userId);

      const result = await pool.query(
        `
        SELECT ${kind}_processing_status AS status,
               ${kind}_processing_error AS error,
               ${kind}_processing_started_at AS started_at,
               ${kind === "audio" ? "audio_processed_at" : "video_processed_at"} AS processed_at
        FROM media_files
        WHERE id = $1
        `,
        [media.id],
      );

      expect(result.rows[0].status).toBe("completed");
      expect(result.rows[0].error).toBeNull();
      expect(result.rows[0].started_at).toBeNull();
      expect(result.rows[0].processed_at).not.toBeNull();
    },
  );

  it.each(["audio", "video"] as const)(
    "does not let a stale worker mark completed %s media as failed",
    async (kind) => {
      const media = await createMedia(kind);
      await claimAudioVideoProcessing(kind, media.id, userId);
      await markAudioVideoProcessingCompleted(kind, media.id, userId);

      await markAudioVideoProcessingFailed(
        kind,
        media.id,
        userId,
        "Late stale-worker failure",
      );

      const result = await pool.query(
        `
        SELECT ${kind}_processing_status AS status,
               ${kind}_processing_error AS error,
               ${kind === "audio" ? "audio_processed_at" : "video_processed_at"} AS processed_at
        FROM media_files
        WHERE id = $1 AND user_id = $2
        `,
        [media.id, userId],
      );

      expect(result.rows[0].status).toBe("completed");
      expect(result.rows[0].error).toBeNull();
      expect(result.rows[0].processed_at).not.toBeNull();
    },
  );

  it.each(["audio", "video"] as const)(
    "marks %s processing failed and allows retry",
    async (kind) => {
      const media = await createMedia(kind);
      await claimAudioVideoProcessing(kind, media.id, userId);

      await markAudioVideoProcessingFailed(
        kind,
        media.id,
        userId,
        "Temporary provider failure",
      );

      expect(
        await claimAudioVideoProcessing(kind, media.id, userId),
      ).toBe(true);

      const result = await pool.query(
        `
        SELECT ${kind}_processing_status AS status,
               ${kind}_processing_attempt_count AS attempts,
               ${kind}_processing_error AS error
        FROM media_files
        WHERE id = $1
        `,
        [media.id],
      );

      expect(result.rows[0]).toMatchObject({
        status: "processing",
        attempts: 2,
        error: null,
      });
    },
  );

  it.each(["audio", "video"] as const)(
    "retrieves owned processing %s metadata",
    async (kind) => {
      const media = await createMedia(kind);
      await claimAudioVideoProcessing(kind, media.id, userId);

      const job = await findAudioVideoJob(kind, media.id, userId);

      expect(job).toMatchObject({
        mediaId: media.id,
        userId,
        storageKey: media.storage_key,
        mimeType: kind === "audio" ? "audio/mpeg" : "video/mp4",
        durationSeconds: 12.345,
      });
    },
  );

  it.each(["audio", "video"] as const)(
    "does not retrieve %s metadata for another user",
    async (kind) => {
      const media = await createMedia(kind);
      await claimAudioVideoProcessing(kind, media.id, userId);

      expect(
        await findAudioVideoJob(kind, media.id, crypto.randomUUID()),
      ).toBeNull();
    },
  );

  it("does not retrieve media through the wrong media type", async () => {
    const audio = await createMedia("audio");
    await claimAudioVideoProcessing("audio", audio.id, userId);

    expect(
      await findAudioVideoJob("video", audio.id, userId),
    ).toBeNull();
  });

  it.each(["audio", "video"] as const)(
    "does not retrieve pending %s media before it is claimed",
    async (kind) => {
      const media = await createMedia(kind);

      expect(
        await findAudioVideoJob(kind, media.id, userId),
      ).toBeNull();
    },
  );

  it("recovers pending media only for the requested media type", async () => {
    const audio = await createMedia("audio");
    const video = await createMedia("video");

    const audioJobs = await findAudioVideoNeedingProcessing("audio");
    const videoJobs = await findAudioVideoNeedingProcessing("video");

    expect(audioJobs.some((job) => job.mediaId === audio.id)).toBe(true);
    expect(audioJobs.some((job) => job.mediaId === video.id)).toBe(false);
    expect(videoJobs.some((job) => job.mediaId === video.id)).toBe(true);
    expect(videoJobs.some((job) => job.mediaId === audio.id)).toBe(false);
  });

  it.each(["audio", "video"] as const)(
    "does not recover permanently failed %s media",
    async (kind) => {
      const media = await createMedia(kind);
      await claimAudioVideoProcessing(kind, media.id, userId);
      await markAudioVideoProcessingFailed(
        kind,
        media.id,
        userId,
        "Permanent failure",
      );

      const jobs = await findAudioVideoNeedingProcessing(kind);

      expect(jobs.some((job) => job.mediaId === media.id)).toBe(false);
    },
  );

  it("rejects invalid durations", async () => {
    await expect(
      saveAudioVideoMetadata("audio", {
        userId,
        filename: "invalid.mp3",
        storageKey: "invalid.mp3",
        mimeType: "audio/mpeg",
        fileSize: 1024,
        durationSeconds: 0,
      }),
    ).rejects.toThrow("A valid media duration is required.");
  });

  it.each(["audio", "video"] as const)(
    "rejects invalid %s recovery limits",
    async (kind) => {
      await expect(findAudioVideoNeedingProcessing(kind, 0)).rejects.toThrow(
        "Media recovery limit must be between 1 and 500.",
      );

      await expect(findAudioVideoNeedingProcessing(kind, 501)).rejects.toThrow(
        "Media recovery limit must be between 1 and 500.",
      );
    },
  );
});
