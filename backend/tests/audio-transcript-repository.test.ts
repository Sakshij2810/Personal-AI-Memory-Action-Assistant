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
  persistAudioTranscript,
} from "../services/audio-video/audio-transcript.repository.js";

describe("Audio transcript repository integration tests", () => {
  let userId: string;
  const mediaIds: string[] = [];

  beforeAll(async () => {
    await assertTestDatabase();
  });

  beforeEach(async () => {
    const uid = `audio-transcript-${crypto.randomUUID()}`;

    const user = await pool.query(
      `
      INSERT INTO users (firebase_uid, email, display_name)
      VALUES ($1, $2, $3)
      RETURNING id
      `,
      [uid, `${uid}@example.com`, "Audio Transcript Test"],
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

  const createProcessingAudio = async () => {
    const uid = crypto.randomUUID();

    const media = await saveAudioVideoMetadata("audio", {
      userId,
      filename: `${uid}.wav`,
      storageKey: `${uid}.wav`,
      mimeType: "audio/wav",
      fileSize: 1024,
      durationSeconds: 30,
    });

    mediaIds.push(media.id);

    const claimed = await claimAudioVideoProcessing(
      "audio",
      media.id,
      userId,
    );

    expect(claimed).toBe(true);

    return media.id;
  };

  const sampleSegments = [
    {
      startSeconds: 0,
      endSeconds: 4.25,
      text: "Hello, this is a test recording.",
      speaker: "speaker_1",
    },
    {
      startSeconds: 4.25,
      endSeconds: 9.75,
      text: "The meeting is scheduled for Friday.",
      speaker: "speaker_2",
    },
  ];

  it("persists timestamped segments and completes audio processing", async () => {
    const mediaId = await createProcessingAudio();

    const count = await persistAudioTranscript({
      mediaId,
      userId,
      segments: sampleSegments,
    });

    expect(count).toBe(2);

    const result = await pool.query(
      `
      SELECT segment_index, start_seconds, end_seconds, transcript_text, speaker_label
      FROM audio_transcript_segments
      WHERE media_file_id = $1 AND user_id = $2
      ORDER BY segment_index
      `,
      [mediaId, userId],
    );

    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toMatchObject({
      segment_index: 0,
      transcript_text: sampleSegments[0].text,
      speaker_label: "speaker_1",
    });
    expect(Number(result.rows[0].start_seconds)).toBe(0);
    expect(Number(result.rows[0].end_seconds)).toBe(4.25);
    expect(result.rows[1].transcript_text).toBe(sampleSegments[1].text);
    expect(result.rows[1].speaker_label).toBe("speaker_2");

    const media = await pool.query(
      `
      SELECT audio_processing_status AS status,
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
      error: null,
      started_at: null,
    });
    expect(media.rows[0].processed_at).not.toBeNull();
  });

  it("replaces existing transcript segments atomically on retry", async () => {
    const mediaId = await createProcessingAudio();

    await persistAudioTranscript({
      mediaId,
      userId,
      segments: sampleSegments,
    });

    await pool.query(
      `
      UPDATE media_files
      SET audio_processing_status = 'processing'
      WHERE id = $1 AND user_id = $2
      `,
      [mediaId, userId],
    );

    const replacement = [
      {
        startSeconds: 10,
        endSeconds: 15,
        text: "Replacement transcript.",
      },
    ];

    await persistAudioTranscript({
      mediaId,
      userId,
      segments: replacement,
    });

    const result = await pool.query(
      `
      SELECT segment_index, start_seconds, end_seconds, transcript_text
      FROM audio_transcript_segments
      WHERE media_file_id = $1 AND user_id = $2
      ORDER BY segment_index
      `,
      [mediaId, userId],
    );

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].transcript_text).toBe(
      "Replacement transcript.",
    );
    expect(Number(result.rows[0].start_seconds)).toBe(10);
  });

  it("rejects persistence when media is not processing", async () => {
    const uid = crypto.randomUUID();

    const media = await saveAudioVideoMetadata("audio", {
      userId,
      filename: `${uid}.wav`,
      storageKey: `${uid}.wav`,
      mimeType: "audio/wav",
      fileSize: 1024,
      durationSeconds: 30,
    });

    mediaIds.push(media.id);

    await expect(
      persistAudioTranscript({
        mediaId: media.id,
        userId,
        segments: sampleSegments,
      }),
    ).rejects.toThrow("not found, access denied, or processing is not active");
  });

  it("rejects access from another user", async () => {
    const mediaId = await createProcessingAudio();

    await expect(
      persistAudioTranscript({
        mediaId,
        userId: crypto.randomUUID(),
        segments: sampleSegments,
      }),
    ).rejects.toThrow("not found, access denied, or processing is not active");

    const result = await pool.query(
      `
      SELECT audio_processing_status
      FROM media_files
      WHERE id = $1
      `,
      [mediaId],
    );

    expect(result.rows[0].audio_processing_status).toBe("processing");
  });

  it("rejects segments beyond the original audio duration", async () => {
    const mediaId = await createProcessingAudio();

    await expect(
      persistAudioTranscript({
        mediaId,
        userId,
        segments: [
          {
            startSeconds: 29,
            endSeconds: 31,
            text: "Outside recording duration.",
          },
        ],
      }),
    ).rejects.toThrow("exceeds the original audio duration");

    const media = await pool.query(
      `
      SELECT audio_processing_status
      FROM media_files
      WHERE id = $1
      `,
      [mediaId],
    );

    expect(media.rows[0].audio_processing_status).toBe("processing");
  });

  it("rejects empty and invalid transcript segments", async () => {
    const mediaId = await createProcessingAudio();

    await expect(
      persistAudioTranscript({
        mediaId,
        userId,
        segments: [],
      }),
    ).rejects.toThrow("At least one transcript segment is required.");

    await expect(
      persistAudioTranscript({
        mediaId,
        userId,
        segments: [
          { startSeconds: 2, endSeconds: 2, text: "Invalid duration." },
        ],
      }),
    ).rejects.toThrow("Invalid audio transcript segment.");

    await expect(
      persistAudioTranscript({
        mediaId,
        userId,
        segments: [
          { startSeconds: 0, endSeconds: 1, text: "   " },
        ],
      }),
    ).rejects.toThrow("Invalid audio transcript segment.");
  });

  it("rolls back all transcript inserts if a later insert fails", async () => {
    const mediaId = await createProcessingAudio();

    await expect(
      persistAudioTranscript({
        mediaId,
        userId,
        segments: [
          { startSeconds: 0, endSeconds: 2, text: "Valid segment." },
          { startSeconds: 1.0001, endSeconds: 1.0004, text: "Invalid rounded timestamp." },
        ],
      }),
    ).rejects.toThrow();

    const result = await pool.query(
      `
      SELECT COUNT(*)::int AS count
      FROM audio_transcript_segments
      WHERE media_file_id = $1 AND user_id = $2
      `,
      [mediaId, userId],
    );

    expect(result.rows[0].count).toBe(0);

    const media = await pool.query(
      `
      SELECT audio_processing_status
      FROM media_files
      WHERE id = $1
      `,
      [mediaId],
    );

    expect(media.rows[0].audio_processing_status).toBe("processing");
  });
});
