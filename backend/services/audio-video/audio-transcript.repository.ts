import pool from "../../config/db.js";

export interface AudioTranscriptSegmentInput {
  startSeconds: number;
  endSeconds: number;
  text: string;
  speaker?: string;
}

export interface PersistAudioTranscriptInput {
  mediaId: string;
  userId: string;
  segments: AudioTranscriptSegmentInput[];
}

export async function persistAudioTranscript(
  input: PersistAudioTranscriptInput,
): Promise<number> {
  const { mediaId, userId, segments } = input;

  if (!segments.length) {
    throw new Error("At least one transcript segment is required.");
  }

  for (const segment of segments) {
    if (
      !Number.isFinite(segment.startSeconds) ||
      !Number.isFinite(segment.endSeconds) ||
      segment.startSeconds < 0 ||
      segment.endSeconds <= segment.startSeconds ||
      !segment.text.trim() ||
      (segment.speaker !== undefined &&
        (typeof segment.speaker !== "string" || !segment.speaker.trim()))
    ) {
      throw new Error("Invalid audio transcript segment.");
    }
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const mediaResult = await client.query<{
      duration_seconds: string;
    }>(
      `
      SELECT duration_seconds
      FROM media_files
      WHERE id = $1
        AND user_id = $2
        AND mime_type LIKE 'audio/%'
        AND audio_processing_status = 'processing'
      FOR UPDATE
      `,
      [mediaId, userId],
    );

    if (mediaResult.rowCount !== 1) {
      throw new Error(
        "Audio media not found, access denied, or processing is not active.",
      );
    }

    const durationSeconds = Number(mediaResult.rows[0].duration_seconds);

    if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
      throw new Error("Audio media has an invalid duration.");
    }

    for (const segment of segments) {
      if (segment.endSeconds > durationSeconds + 0.001) {
        throw new Error(
          "Transcript segment exceeds the original audio duration.",
        );
      }
    }

    await client.query(
      `
      DELETE FROM audio_transcript_segments
      WHERE media_file_id = $1
        AND user_id = $2
      `,
      [mediaId, userId],
    );

    for (const [segmentIndex, segment] of segments.entries()) {
      await client.query(
        `
        INSERT INTO audio_transcript_segments (
          media_file_id,
          user_id,
          segment_index,
          start_seconds,
          end_seconds,
          transcript_text,
          speaker_label
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7)
        `,
        [
          mediaId,
          userId,
          segmentIndex,
          segment.startSeconds,
          segment.endSeconds,
          segment.text.trim(),
          segment.speaker?.trim() ?? null,
        ],
      );
    }

    const completed = await client.query(
      `
      UPDATE media_files
      SET
        audio_processing_status = 'completed',
        audio_processing_error = NULL,
        audio_processing_started_at = NULL,
        audio_processed_at = NOW(),
        updated_at = NOW()
      WHERE id = $1
        AND user_id = $2
        AND audio_processing_status = 'processing'
      `,
      [mediaId, userId],
    );

    if (completed.rowCount !== 1) {
      throw new Error("Could not complete audio processing.");
    }

    await client.query("COMMIT");

    return segments.length;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
