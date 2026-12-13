import fs from "node:fs";
import crypto from "node:crypto";
import multer from "multer";
import { env } from "../lib/env.js";

import { uploadStagingDir } from "../config/upload-staging.js";

export const documentStorageDir = uploadStagingDir;

fs.mkdirSync(documentStorageDir, { recursive: true });

export const DOCUMENT_MIME_TYPES = [
  "application/pdf",
] as const;

const mimeExtensions: Record<string, string> = {
  "application/pdf": ".pdf",
};

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, documentStorageDir),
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
    cb(new Error("Only PDF documents are allowed."));
  }
};

export const DOCUMENT_UPLOAD_LIMITS = {
  fileSize: env.MAX_DOCUMENT_SIZE_MB * 1024 * 1024,
  files: env.MAX_DOCUMENTS_PER_UPLOAD,
} as const;

export const uploadDocuments = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: DOCUMENT_UPLOAD_LIMITS.fileSize,
    files: DOCUMENT_UPLOAD_LIMITS.files,
  },
});
