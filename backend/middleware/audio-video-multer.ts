import fs from "node:fs/promises";
import { mkdirSync } from "node:fs";
import crypto from "node:crypto";
import path from "node:path";
import { spawn } from "node:child_process";
import type { Request, Response, NextFunction } from "express";
import multer from "multer";

import { uploadStagingDir } from "../config/upload-staging.js";
import { env } from "../lib/env.js";

mkdirSync(uploadStagingDir, { recursive: true });

export const AUDIO_LIMITS = {
  fileSize: env.MAX_AUDIO_SIZE_MB * 1024 * 1024,
  durationMinutes: env.MAX_AUDIO_DURATION_MINUTES,
  durationSeconds: env.MAX_AUDIO_DURATION_MINUTES * 60,
} as const;

export const VIDEO_LIMITS = {
  fileSize: env.MAX_VIDEO_SIZE_MB * 1024 * 1024,
  durationMinutes: env.MAX_VIDEO_DURATION_MINUTES,
  durationSeconds: env.MAX_VIDEO_DURATION_MINUTES * 60,
} as const;

export const AUDIO_MIME_TYPES = [
  "audio/mpeg",
  "audio/wav",
  "audio/x-wav",
  "audio/mp4",
  "audio/aac",
  "audio/flac",
  "audio/ogg",
  "audio/webm",
] as const;

export const VIDEO_MIME_TYPES = [
  "video/mp4",
  "video/quicktime",
  "video/webm",
] as const;

const mimeExtensions: Record<string, string> = {
  "audio/mpeg": ".mp3",
  "audio/wav": ".wav",
  "audio/x-wav": ".wav",
  "audio/mp4": ".m4a",
  "audio/aac": ".aac",
  "audio/flac": ".flac",
  "audio/ogg": ".ogg",
  "audio/webm": ".webm",
  "video/mp4": ".mp4",
  "video/quicktime": ".mov",
  "video/webm": ".webm",
};

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, uploadStagingDir);
  },

  filename: (_req, file, cb) => {
    const extension = mimeExtensions[file.mimetype];

    if (!extension) {
      return cb(new Error("Unsupported audio/video format."), "");
    }

    cb(null, `${crypto.randomUUID()}${extension}`);
  },
});

const createFileFilter = (allowedTypes: readonly string[]) => {
  return (
    _req: Request,
    file: Express.Multer.File,
    cb: multer.FileFilterCallback,
  ) => {
    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
      return;
    }

    cb(new Error("Unsupported audio/video format."));
  };
};

export const uploadAudio = multer({
  storage,
  fileFilter: createFileFilter(AUDIO_MIME_TYPES),
  limits: {
    fileSize: AUDIO_LIMITS.fileSize,
    files: 1,
  },
});

export const uploadVideo = multer({
  storage,
  fileFilter: createFileFilter(VIDEO_MIME_TYPES),
  limits: {
    fileSize: VIDEO_LIMITS.fileSize,
    files: 1,
  },
});

interface ProbeResult {
  streams?: Array<{
    codec_type?: string;
  }>;
  format?: {
    duration?: string;
  };
}

const probeMedia = (filePath: string): Promise<ProbeResult> =>
  new Promise((resolve, reject) => {
    const child = spawn(
      "ffprobe",
      [
        "-v",
        "error",
        "-show_entries",
        "format=duration:stream=codec_type",
        "-of",
        "json",
        filePath,
      ],
      {
        stdio: ["ignore", "pipe", "pipe"],
      },
    );

    let stdout = "";
    let stderr = "";
    let settled = false;

    const finish = (error?: Error, result?: ProbeResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);

      if (error) {
        reject(error);
      } else {
        resolve(result ?? {});
      }
    };

    const timeout = setTimeout(() => {
      child.kill("SIGKILL");
      finish(new Error("Media inspection timed out."));
    }, 30_000);

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");

    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;

      if (stdout.length > 1024 * 1024) {
        child.kill("SIGKILL");
        finish(new Error("Media inspection output exceeded its limit."));
      }
    });

    child.stderr.on("data", (chunk: string) => {
      stderr += chunk.slice(0, 4096);
    });

    child.on("error", (error) => {
      finish(error);
    });

    child.on("close", (code) => {
      if (code !== 0) {
        finish(
          new Error(
            stderr.trim() || "FFprobe could not inspect this media file.",
          ),
        );
        return;
      }

      try {
        finish(undefined, JSON.parse(stdout) as ProbeResult);
      } catch {
        finish(new Error("FFprobe returned invalid metadata."));
      }
    });
  });

type MediaKind = "audio" | "video";

const validateMediaUpload = (kind: MediaKind) => {
  const expectedStream = kind === "audio" ? "audio" : "video";
  const maxDuration =
    kind === "audio"
      ? AUDIO_LIMITS.durationSeconds
      : VIDEO_LIMITS.durationSeconds;

  return async (req: Request, res: Response, next: NextFunction) => {
    const file = req.file;

    if (!file) {
      return res.status(400).json({
        success: false,
        message: `Please select an ${kind} file to upload.`,
      });
    }

    const removeUploadedFile = async () => {
      await fs.unlink(file.path).catch(() => undefined);
    };

    try {
      const metadata = await probeMedia(file.path);

      const hasExpectedStream = metadata.streams?.some(
        (stream) => stream.codec_type === expectedStream,
      );

      if (!hasExpectedStream) {
        await removeUploadedFile();

        return res.status(400).json({
          success: false,
          message: `The uploaded file does not contain a valid ${expectedStream} stream.`,
        });
      }

      const duration = Number(metadata.format?.duration);

      if (!Number.isFinite(duration) || duration <= 0) {
        await removeUploadedFile();

        return res.status(400).json({
          success: false,
          message: "Unable to determine the media duration.",
        });
      }

      if (duration > maxDuration) {
        await removeUploadedFile();

        return res.status(400).json({
          success: false,
          message:
            kind === "audio"
              ?  `Audio duration must not exceed ${AUDIO_LIMITS.durationMinutes} minutes.`
              : `Video duration must not exceed ${VIDEO_LIMITS.durationMinutes} minutes.`,
        });
      }

      res.locals.mediaMetadata = {
        durationSeconds: duration,
        streamTypes: metadata.streams?.map(
          (stream) => stream.codec_type,
        ) ?? [],
      };

      return next();
    } catch (error) {
      await removeUploadedFile();

      console.error(`${kind} validation error:`, error);

      return res.status(400).json({
        success: false,
        message: "The uploaded media file could not be inspected.",
      });
    }
  };
};

export const validateAudioUpload = validateMediaUpload("audio");
export const validateVideoUpload = validateMediaUpload("video");
