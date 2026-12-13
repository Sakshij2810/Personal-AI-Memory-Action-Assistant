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
  saveAudioVideoMetadata,
} from "../services/audio-video/audio-video.repository.js";
import {
  persistVideoScenes,
  type VideoSceneInput,
} from "../services/audio-video/video-scene.repository.js";

describe("Video scene repository integration tests", () => {
  let userId: string;
  const mediaIds: string[] = [];

  beforeAll(async () => {
    await assertTestDatabase();
  });

  beforeEach(async () => {
    const uid = `video-scenes-${crypto.randomUUID()}`;

    const user = await pool.query(
      `
      INSERT INTO users (firebase_uid, email, display_name)
      VALUES ($1, $2, $3)
      RETURNING id
      `,
      [uid, `${uid}@example.com`, "Video Scene Repository Test"],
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

  const createProcessingVideo = async () => {
    const uid = crypto.randomUUID();

    const media = await saveAudioVideoMetadata("video", {
      userId,
      filename: `${uid}.mp4`,
      storageKey: `${uid}.mp4`,
      mimeType: "video/mp4",
      fileSize: 1024,
      durationSeconds: 30,
    });

    mediaIds.push(media.id);

    const claimed = await claimAudioVideoProcessing(
      "video",
      media.id,
      userId,
    );

    expect(claimed).toBe(true);

    return media.id;
  };

  const sampleScenes: VideoSceneInput[] = [
    {
      sceneIndex: 0,
      startSeconds: 0,
      endSeconds: 10,
      description: "A person enters the room.",
      frameStorageKey: "video-id/frame-000.jpg",
    },
    {
      sceneIndex: 1,
      startSeconds: 10,
      endSeconds: 20,
      description: "The person sits at a table.",
      frameStorageKey: "video-id/frame-001.jpg",
    },
  ];

  it("persists timestamped scenes for a processing video", async () => {
    const mediaId = await createProcessingVideo();

    const count = await persistVideoScenes({
      mediaId,
      userId,
      scenes: sampleScenes,
    });

    expect(count).toBe(2);

    const result = await pool.query(
      `
      SELECT scene_index, start_seconds, end_seconds,
             description, frame_storage_key
      FROM video_scenes
      WHERE media_file_id = $1 AND user_id = $2
      ORDER BY scene_index
      `,
      [mediaId, userId],
    );

    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toMatchObject({
      scene_index: 0,
      description: sampleScenes[0].description,
      frame_storage_key: sampleScenes[0].frameStorageKey,
    });
    expect(Number(result.rows[0].start_seconds)).toBe(0);
    expect(Number(result.rows[0].end_seconds)).toBe(10);
    expect(result.rows[1].description).toBe(sampleScenes[1].description);
  });

  it("replaces previous scenes atomically on retry", async () => {
    const mediaId = await createProcessingVideo();

    await persistVideoScenes({ mediaId, userId, scenes: sampleScenes });

    await pool.query(
      `
      UPDATE media_files
      SET video_processing_status = 'processing'
      WHERE id = $1 AND user_id = $2
      `,
      [mediaId, userId],
    );

    const replacement: VideoSceneInput[] = [
      {
        sceneIndex: 0,
        startSeconds: 5,
        endSeconds: 15,
        description: "A replacement scene description.",
        frameStorageKey: "video-id/replacement.jpg",
      },
    ];

    await persistVideoScenes({ mediaId, userId, scenes: replacement });

    const result = await pool.query(
      `
      SELECT scene_index, start_seconds, end_seconds,
             description, frame_storage_key
      FROM video_scenes
      WHERE media_file_id = $1 AND user_id = $2
      `,
      [mediaId, userId],
    );

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].description).toBe(replacement[0].description);
    expect(result.rows[0].frame_storage_key).toBe(
      replacement[0].frameStorageKey,
    );
    expect(Number(result.rows[0].start_seconds)).toBe(5);
  });

  it("rejects persistence when video is not processing", async () => {
    const uid = crypto.randomUUID();

    const media = await saveAudioVideoMetadata("video", {
      userId,
      filename: `${uid}.mp4`,
      storageKey: `${uid}.mp4`,
      mimeType: "video/mp4",
      fileSize: 1024,
      durationSeconds: 30,
    });

    mediaIds.push(media.id);

    await expect(
      persistVideoScenes({
        mediaId: media.id,
        userId,
        scenes: sampleScenes,
      }),
    ).rejects.toThrow("not found, not owned by user, or not processing");
  });

  it("rejects access from another user", async () => {
    const mediaId = await createProcessingVideo();
    const otherUid = `video-scenes-other-${crypto.randomUUID()}`;

    const otherUser = await pool.query(
      `
      INSERT INTO users (firebase_uid, email, display_name)
      VALUES ($1, $2, $3)
      RETURNING id
      `,
      [otherUid, `${otherUid}@example.com`, "Other Video Scene Test User"],
    );

    const otherUserId = otherUser.rows[0].id;

    try {
      await expect(
        persistVideoScenes({
          mediaId,
          userId: otherUserId,
          scenes: sampleScenes,
        }),
      ).rejects.toThrow(
        "Video record not found, not owned by user, or not processing.",
      );

      const result = await pool.query(
        `
        SELECT video_processing_status
        FROM media_files
        WHERE id = $1
        `,
        [mediaId],
      );

      expect(result.rows[0].video_processing_status).toBe("processing");
    } finally {
      await pool.query("DELETE FROM users WHERE id = $1", [otherUserId]);
    }
  });

  it("rejects invalid and empty scene data", async () => {
    const mediaId = await createProcessingVideo();

    await expect(
      persistVideoScenes({ mediaId, userId, scenes: [] }),
    ).rejects.toThrow("requires media and scene data");

    await expect(
      persistVideoScenes({
        mediaId,
        userId,
        scenes: [
          {
            ...sampleScenes[0],
            endSeconds: 0,
          },
        ],
      }),
    ).rejects.toThrow("Invalid video scene data.");

    await expect(
      persistVideoScenes({
        mediaId,
        userId,
        scenes: [
          {
            ...sampleScenes[0],
            description: "   ",
          },
        ],
      }),
    ).rejects.toThrow("Invalid video scene data.");
  });

  it("rejects scene timestamps beyond the stored video duration", async () => {
    const mediaId = await createProcessingVideo();

    await expect(
      persistVideoScenes({
        mediaId,
        userId,
        scenes: [
          {
            ...sampleScenes[0],
            endSeconds: 31,
          },
        ],
      }),
    ).rejects.toThrow("Video scene timestamps exceed media duration.");
  });

  it("rejects unsafe frame storage keys", async () => {
    const mediaId = await createProcessingVideo();

    await expect(
      persistVideoScenes({
        mediaId,
        userId,
        scenes: [
          {
            ...sampleScenes[0],
            frameStorageKey: "../outside.jpg",
          },
        ],
      }),
    ).rejects.toThrow("Invalid video scene data.");
  });

  it("rolls back all scene inserts if a later insert violates a constraint", async () => {
    const mediaId = await createProcessingVideo();

    await expect(
      persistVideoScenes({
        mediaId,
        userId,
        scenes: [
          sampleScenes[0],
          {
            ...sampleScenes[1],
            sceneIndex: sampleScenes[0].sceneIndex,
          },
        ],
      }),
    ).rejects.toThrow();

    const result = await pool.query(
      `
      SELECT COUNT(*)::int AS count
      FROM video_scenes
      WHERE media_file_id = $1 AND user_id = $2
      `,
      [mediaId, userId],
    );

    expect(result.rows[0].count).toBe(0);

    const media = await pool.query(
      `
      SELECT video_processing_status
      FROM media_files
      WHERE id = $1
      `,
      [mediaId],
    );

    expect(media.rows[0].video_processing_status).toBe("processing");
  });
});
