import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import multer from "multer";
import { env } from "../lib/env.js";

export const VOICE_UPLOAD_LIMITS = {
  fileSize: env.MAX_VOICE_SIZE_MB * 1024 * 1024,
} as const;

export const VOICE_MIME_EXTENSIONS: Record<string, string> = {
  "audio/webm": ".webm",
  "audio/mp4": ".m4a",
  "audio/mpeg": ".mp3",
  "audio/wav": ".wav",
  "audio/x-wav": ".wav",
  "audio/ogg": ".ogg",
};

const temporaryDirectory = path.join(os.tmpdir(), "memosphere-voice");

fs.mkdirSync(temporaryDirectory, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, callback) => {
    callback(null, temporaryDirectory);
  },
  filename: (_req, file, callback) => {
    const extension = VOICE_MIME_EXTENSIONS[file.mimetype];

    if (!extension) {
      callback(new Error("Unsupported voice recording format."), "");
      return;
    }

    callback(null, `${crypto.randomUUID()}${extension}`);
  },
});

export const uploadVoiceRecording = multer({
  storage,
  limits: {
    fileSize: VOICE_UPLOAD_LIMITS.fileSize,
    files: 1,
  },
  fileFilter: (_req, file, callback) => {
    if (!VOICE_MIME_EXTENSIONS[file.mimetype]) {
      callback(new Error("Unsupported voice recording format."));
      return;
    }

    callback(null, true);
  },
});
