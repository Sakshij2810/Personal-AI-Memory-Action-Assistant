import express from "express";

import {
  deleteImage,
  getImageFile,
  getUserImages,
  uploadMultipleImages,
  uploadSingleImage,
  getThumbnailImageFile,
  getImageAnalysis,
  uploadMultipleDocuments,
} from "../controllers/media.controller.js";

import { upload } from "../middleware/multer.js";
import { uploadDocuments } from "../middleware/document-multer.js";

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

// Existing media endpoints
mediaRouter.get("/", getUserImages);
mediaRouter.get("/:id/file", getImageFile);
mediaRouter.get("/:id/thumbnail", getThumbnailImageFile);
mediaRouter.get("/:id/analysis", getImageAnalysis);
mediaRouter.delete("/:id", deleteImage);

export default mediaRouter;
