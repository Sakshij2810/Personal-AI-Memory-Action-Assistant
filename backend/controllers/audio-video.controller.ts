import type { Request, Response } from "express";
import fs from "node:fs/promises";
import { createReadStream } from "node:fs";
import path from "node:path";
import pool from "../config/db.js";
import { mediaStorageDir, videoFrameStorageDir } from "../config/media-storage.js";

const isSafePath = (base: string, key: string): string | null => {
  if (
    !key ||
    key.includes("\0") ||
    key.includes("\\") ||
    path.isAbsolute(key)
  ) {
    return null;
  }

  const resolved = path.resolve(base, key);
  return resolved.startsWith(base + path.sep) ? resolved : null;
};

export const getAudioVideoLibrary = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const result = await pool.query(
      `
      SELECT
        id,
        filename,
        mime_type,
        file_size,
        duration_seconds,
        uploaded_at,
        CASE WHEN mime_type LIKE 'audio/%'
          THEN audio_processing_status::text
          ELSE video_processing_status::text
        END AS processing_status,
        CASE WHEN mime_type LIKE 'audio/%'
          THEN audio_processing_error
          ELSE video_processing_error
        END AS processing_error,
        CASE WHEN mime_type LIKE 'audio/%'
          THEN audio_processing_attempt_count
          ELSE video_processing_attempt_count
        END AS processing_attempt_count,
        CASE WHEN mime_type LIKE 'audio/%'
          THEN audio_processed_at
          ELSE video_processed_at
        END AS processed_at
      FROM media_files
      WHERE user_id = $1
        AND (mime_type LIKE 'audio/%' OR mime_type LIKE 'video/%')
      ORDER BY uploaded_at DESC
      `,
      [userId],
    );

    return res.json({
      success: true,
      count: result.rows.length,
      media: result.rows,
    });
  } catch (error) {
    console.error("Audio/video library error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to retrieve audio and video library.",
    });
  }
};

export const getAudioVideoDetails = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.id;
    const mediaId = req.params.id;

    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const mediaResult = await pool.query(
      `
      SELECT
        id,
        filename,
        mime_type,
        file_size,
        duration_seconds,
        uploaded_at,
        CASE WHEN mime_type LIKE 'audio/%'
          THEN audio_processing_status::text
          ELSE video_processing_status::text
        END AS processing_status,
        CASE WHEN mime_type LIKE 'audio/%'
          THEN audio_processing_error
          ELSE video_processing_error
        END AS processing_error
      FROM media_files
      WHERE id = $1
        AND user_id = $2
        AND (mime_type LIKE 'audio/%' OR mime_type LIKE 'video/%')
      LIMIT 1
      `,
      [mediaId, userId],
    );

    const media = mediaResult.rows[0];
    if (!media) {
      return res.status(404).json({
        success: false,
        message: "Audio or video recording not found.",
      });
    }

    if (media.mime_type.startsWith("audio/")) {
      const segments = await pool.query(
        `
        SELECT
          id,
          segment_index,
          start_seconds,
          end_seconds,
          transcript_text,
          speaker_label
        FROM audio_transcript_segments
        WHERE media_file_id = $1 AND user_id = $2
        ORDER BY segment_index ASC
        `,
        [mediaId, userId],
      );

      return res.json({
        success: true,
        media,
        transcript: segments.rows,
        scenes: [],
      });
    }

    const scenes = await pool.query(
      `
      SELECT
        id,
        scene_index,
        start_seconds,
        end_seconds,
        description,
        frame_storage_key
      FROM video_scenes
      WHERE media_file_id = $1 AND user_id = $2
      ORDER BY scene_index ASC
      `,
      [mediaId, userId],
    );

    return res.json({
      success: true,
      media,
      transcript: [],
      scenes: scenes.rows.map(({ frame_storage_key, ...scene }) => ({
        ...scene,
        frame_url: `/api/v1/media/${mediaId}/frames/${scene.id}`,
      })),
    });
  } catch (error) {
    console.error("Audio/video details error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to retrieve recording details.",
    });
  }
};

export const streamAudioVideo = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.id;
    const mediaId = req.params.id;

    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const result = await pool.query(
      `
      SELECT storage_key, mime_type, file_size
      FROM media_files
      WHERE id = $1
        AND user_id = $2
        AND (mime_type LIKE 'audio/%' OR mime_type LIKE 'video/%')
      LIMIT 1
      `,
      [mediaId, userId],
    );

    const media = result.rows[0];
    if (!media) {
      return res.status(404).json({
        success: false,
        message: "Audio or video recording not found.",
      });
    }

    const filePath = isSafePath(mediaStorageDir, media.storage_key);
    if (!filePath) {
      return res.status(400).json({
        success: false,
        message: "Invalid media storage path.",
      });
    }

    const fileStat = await fs.stat(filePath).catch(() => null);
    if (!fileStat?.isFile()) {
      return res.status(404).json({
        success: false,
        message: "Media file not found.",
      });
    }

    const fileSize = fileStat.size;
    const range = req.headers.range;

    res.setHeader("Content-Type", media.mime_type);
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("Cache-Control", "private, no-store");

    if (!range) {
      res.setHeader("Content-Length", fileSize);
      res.status(200);
      createReadStream(filePath).pipe(res);
      return;
    }

    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (!match || (!match[1] && !match[2])) {
      res.setHeader("Content-Range", `bytes */${fileSize}`);
      return res.status(416).end();
    }

    let start: number;
    let end: number;

    if (!match[1]) {
      const suffixLength = Number(match[2]);
      if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) {
        res.setHeader("Content-Range", `bytes */${fileSize}`);
        return res.status(416).end();
      }
      start = Math.max(fileSize - suffixLength, 0);
      end = fileSize - 1;
    } else {
      start = Number(match[1]);
      end = match[2] ? Number(match[2]) : fileSize - 1;
    }

    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(end) ||
      start < 0 ||
      start >= fileSize ||
      end < start
    ) {
      res.setHeader("Content-Range", `bytes */${fileSize}`);
      return res.status(416).end();
    }

    end = Math.min(end, fileSize - 1);

    res.status(206);
    res.setHeader("Content-Range", `bytes ${start}-${end}/${fileSize}`);
    res.setHeader("Content-Length", end - start + 1);

    createReadStream(filePath, { start, end }).pipe(res);
  } catch (error) {
    console.error("Audio/video streaming error:", error);
    if (!res.headersSent) {
      return res.status(500).json({
        success: false,
        message: "Failed to stream recording.",
      });
    }
    res.destroy(error instanceof Error ? error : undefined);
  }
};

export const getVideoSceneFrame = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.id;
    const mediaId = req.params.id;
    const sceneId = req.params.sceneId;

    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const result = await pool.query(
      `
      SELECT scene.frame_storage_key
      FROM video_scenes scene
      INNER JOIN media_files media
        ON media.id = scene.media_file_id
       AND media.user_id = scene.user_id
      WHERE scene.id = $1
        AND scene.media_file_id = $2
        AND scene.user_id = $3
        AND media.mime_type LIKE 'video/%'
      LIMIT 1
      `,
      [sceneId, mediaId, userId],
    );

    const frameKey = result.rows[0]?.frame_storage_key;
    if (!frameKey) {
      return res.status(404).json({
        success: false,
        message: "Video scene frame not found.",
      });
    }

    const framePath = isSafePath(videoFrameStorageDir, frameKey);
    if (!framePath) {
      return res.status(400).json({
        success: false,
        message: "Invalid video frame path.",
      });
    }

    const fileStat = await fs.stat(framePath).catch(() => null);
    if (!fileStat?.isFile()) {
      return res.status(404).json({
        success: false,
        message: "Video scene frame file not found.",
      });
    }

    res.setHeader("Cache-Control", "private, no-store");
    res.type("image/jpeg");
    return res.sendFile(framePath);
  } catch (error) {
    console.error("Video scene frame error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to retrieve video scene frame.",
    });
  }
};
