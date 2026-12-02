import fs from "node:fs";
import crypto from "node:crypto";
import multer from "multer";

import { mediaStorageDir } from "../config/media-storage.js";

export const documentStorageDir = mediaStorageDir;

fs.mkdirSync(documentStorageDir, { recursive: true });

export const DOCUMENT_MIME_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

const mimeExtensions: Record<string, string> = {
  "application/pdf": ".pdf",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, documentStorageDir);
  },

  filename: (_req, file, cb) => {
    const extension = mimeExtensions[file.mimetype];

    if (!extension) {
      return cb(new Error("Unsupported document format."), "");
    }

    cb(null, `${crypto.randomUUID()}${extension}`);
  },
});

const fileFilter: multer.Options["fileFilter"] = (_req, file, cb) => {
  if (
    DOCUMENT_MIME_TYPES.includes(
      file.mimetype as (typeof DOCUMENT_MIME_TYPES)[number],
    )
  ) {
    cb(null, true);
  } else {
    cb(new Error("Only PDF, JPEG, PNG and WEBP documents are allowed."));
  }
};

export const uploadDocuments = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 20 * 1024 * 1024,
    files: 10,
  },
});
