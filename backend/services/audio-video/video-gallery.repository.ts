import pool from "../../config/db.js";

export interface VideoGalleryEvidence {
  mediaId: string;
  filename: string;
  mimeType: string;
  uploadedAt: Date;
  description: string | null;
  score: number;
  sources: string[];
  documentMatches: [];
  audioMatches: [];
  videoMatches: Array<{
    sceneId: string;
    sceneIndex: number;
    description: string;
    startSeconds: number;
    endSeconds: number;
    frameStorageKey: string | null;
    similarity: number;
  }>;
}

interface VideoGalleryRow {
  mediaId: string;
  filename: string;
  mimeType: string;
  uploadedAt: Date;
  sceneId: string | null;
  sceneIndex: number | null;
  sceneDescription: string | null;
  startSeconds: string | null;
  endSeconds: string | null;
  frameStorageKey: string | null;
}

export async function getVideoGalleryEvidence(
  userId: string,
): Promise<VideoGalleryEvidence[]> {
  if (!userId) {
    throw new Error("Authenticated userId is required.");
  }

  const result = await pool.query<VideoGalleryRow>(
    `
    SELECT
      m.id AS "mediaId",
      m.filename AS "filename",
      m.mime_type AS "mimeType",
      m.uploaded_at AS "uploadedAt",
      s.id AS "sceneId",
      s.scene_index AS "sceneIndex",
      s.description AS "sceneDescription",
      s.start_seconds AS "startSeconds",
      s.end_seconds AS "endSeconds",
      s.frame_storage_key AS "frameStorageKey"
    FROM media_files m
    LEFT JOIN video_scenes s
      ON s.media_file_id = m.id
      AND s.user_id = m.user_id
    WHERE m.user_id = $1
      AND m.mime_type LIKE 'video/%'
    ORDER BY m.uploaded_at DESC, s.scene_index ASC
    `,
    [userId],
  );

  const videos = new Map<string, VideoGalleryEvidence>();

  for (const row of result.rows) {
    let video = videos.get(row.mediaId);

    if (!video) {
      video = {
        mediaId: row.mediaId,
        filename: row.filename,
        mimeType: row.mimeType,
        uploadedAt: row.uploadedAt,
        description: null,
        score: 1,
        sources: ["video_gallery"],
        documentMatches: [],
        audioMatches: [],
        videoMatches: [],
      };

      videos.set(row.mediaId, video);
    }

    if (
      row.sceneId &&
      row.sceneIndex !== null &&
      row.startSeconds !== null &&
      row.endSeconds !== null &&
      row.sceneDescription
    ) {
      video.videoMatches.push({
        sceneId: row.sceneId,
        sceneIndex: row.sceneIndex,
        description: row.sceneDescription,
        startSeconds: Number(row.startSeconds),
        endSeconds: Number(row.endSeconds),
        frameStorageKey: row.frameStorageKey,
        similarity: 1,
      });
    }
  }

  return Array.from(videos.values());
}
