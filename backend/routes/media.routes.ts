import express from "express";
import {
  getAudioVideoLibrary,
  getAudioVideoDetails,
  streamAudioVideo,
  getVideoSceneFrame,
} from "../controllers/audio-video.controller.js";

import {
  deleteImage,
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

import { upload } from "../middleware/multer.js";
import { uploadDocuments } from "../middleware/document-multer.js";
import {
  uploadAudio as uploadAudioMiddleware,
  uploadVideo as uploadVideoMiddleware,
  validateAudioUpload,
  validateVideoUpload,
} from "../middleware/audio-video-multer.js";

const mediaRouter = express.Router();

// Image uploads
mediaRouter.post("/upload/single", upload.single("image"), uploadSingleImage);

mediaRouter.post(
  "/upload/multiple",
  upload.array("images", 20),
  uploadMultipleImages,
);

// Document uploads
mediaRouter.post(
  "/upload/documents",
  uploadDocuments.array("documents", 10),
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
mediaRouter.delete("/:id", deleteImage);

export default mediaRouter;
