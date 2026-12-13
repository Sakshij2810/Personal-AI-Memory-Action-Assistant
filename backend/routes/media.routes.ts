import express from "express";
import { env } from "../lib/env.js";
import { MEDIA_QUOTAS } from "../services/media-quota/media-quota.repository.js";
import { AUDIO_LIMITS, VIDEO_LIMITS } from "../middleware/audio-video-multer.js";
import {
  getAudioVideoLibrary,
  getAudioVideoDetails,
  streamAudioVideo,
  getVideoSceneFrame,
} from "../controllers/audio-video.controller.js";

import {
  deleteMedia,
  getImageFile,
  getUserImages,
  uploadMultipleImages,
  uploadSingleImage,
  getThumbnailImageFile,
  getImageAnalysis,
  updateManualMediaDescription,
  uploadMultipleDocuments,
  getUserDocuments,
  getDocumentDetails,
  reprocessDocument,
  uploadAudioMedia,
  uploadVideoMedia,
} from "../controllers/media.controller.js";

import { upload, IMAGE_LIMITS } from "../middleware/multer.js";
import { uploadDocuments, DOCUMENT_UPLOAD_LIMITS } from "../middleware/document-multer.js";
import {
  uploadAudio as uploadAudioMiddleware,
  uploadVideo as uploadVideoMiddleware,
  validateAudioUpload,
  validateVideoUpload,
} from "../middleware/audio-video-multer.js";

const mediaRouter = express.Router();

mediaRouter.get("/limits", (_req, res) => {
  res.json({
    success: true,
    limits: {
      images: {
        perUser: MEDIA_QUOTAS.image,
        maxFileSizeMB: env.MAX_IMAGE_SIZE_MB,
        maxFilesPerUpload: IMAGE_LIMITS.files,
      },
      documents: {
        perUser: MEDIA_QUOTAS.document,
        maxFileSizeMB: env.MAX_DOCUMENT_SIZE_MB,
        maxFilesPerUpload: DOCUMENT_UPLOAD_LIMITS.files,
      },
      audio: {
        perUser: MEDIA_QUOTAS.audio,
        maxFileSizeMB: env.MAX_AUDIO_SIZE_MB,
        maxDurationMinutes: AUDIO_LIMITS.durationMinutes,
      },
      videos: {
        perUser: MEDIA_QUOTAS.video,
        maxFileSizeMB: env.MAX_VIDEO_SIZE_MB,
        maxDurationMinutes: VIDEO_LIMITS.durationMinutes,
      },
      storage: {
        maxMB: env.MAX_STORAGE_MB_PER_USER,
      },
    },
  });
});

// Image uploads
mediaRouter.post("/upload/single", upload.single("image"), uploadSingleImage);

mediaRouter.post(
  "/upload/multiple",
  upload.array("images", IMAGE_LIMITS.files),
  uploadMultipleImages,
);

// Document uploads
mediaRouter.post(
  "/upload/documents",
  uploadDocuments.array("documents", DOCUMENT_UPLOAD_LIMITS.files),
  uploadMultipleDocuments,
);

// Audio and video uploads
mediaRouter.post(
  "/upload/audio",
  uploadAudioMiddleware.single("audio"),
  validateAudioUpload,
  uploadAudioMedia,
);

mediaRouter.post(
  "/upload/video",
  uploadVideoMiddleware.single("video"),
  validateVideoUpload,
  uploadVideoMedia,
);

// Audio/video library, details, playback and scene frames
mediaRouter.get("/audio-video", getAudioVideoLibrary);
mediaRouter.get("/:id/audio-video", getAudioVideoDetails);
mediaRouter.get("/:id/stream", streamAudioVideo);
mediaRouter.get("/:id/frames/:sceneId", getVideoSceneFrame);

// Document review endpoints
mediaRouter.get("/documents", getUserDocuments);
mediaRouter.post("/documents/:id/reprocess", reprocessDocument);
mediaRouter.get("/:id/document", getDocumentDetails);

// Manual media description
mediaRouter.patch("/:id/description", updateManualMediaDescription);

// Existing media endpoints
mediaRouter.get("/", getUserImages);
mediaRouter.get("/:id/file", getImageFile);
mediaRouter.get("/:id/thumbnail", getThumbnailImageFile);
mediaRouter.get("/:id/analysis", getImageAnalysis);
mediaRouter.delete("/:id", deleteMedia);

export default mediaRouter;
