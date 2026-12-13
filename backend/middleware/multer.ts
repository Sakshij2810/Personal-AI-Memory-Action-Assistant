import fs from "node:fs";
import crypto from "node:crypto";
import multer from "multer";
import { env } from "../lib/env.js";

import { uploadStagingDir } from "../config/upload-staging.js";

export const uploadPath = uploadStagingDir;

fs.mkdirSync(uploadPath, { recursive: true });

const allowedMimeTypes = ["image/jpeg", "image/png", "image/webp"];

export const IMAGE_LIMITS = {
  fileSize: env.MAX_IMAGE_SIZE_MB * 1024 * 1024,
  files: env.MAX_IMAGES_PER_UPLOAD,
} as const;

const mimeExtensions: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadPath),
  filename: (_req, file, cb) => {
    const extension = mimeExtensions[file.mimetype];

    if (!extension) {
      return cb(new Error("Unsupported image format."), "");
    }

    cb(null, `${crypto.randomUUID()}${extension}`);
  },
});

const fileFilter: multer.Options["fileFilter"] = (_req, file, cb) => {
  if (allowedMimeTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error("Only JPG, JPEG, PNG and WEBP images are allowed."));
  }
};

export const upload = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: IMAGE_LIMITS.fileSize,
    files: IMAGE_LIMITS.files,
  },
});
