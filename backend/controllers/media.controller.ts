// backend/controllers/media.controller.ts

import { type Request, type Response } from "express";
import fs from "node:fs/promises";
import pool from "../config/db.js";
import {
  acquireUserQuotaLock,
  MediaQuotaExceededError,
} from "../services/media-quota/media-quota.repository.js";
import {
  enqueueMediaDeletionJob,
  renewMediaDeletionLease,
  completeMediaDeletionJob,
  retryMediaDeletionJob,
  type MediaDeletionObject,
  type MediaDeletionPrefix,
} from "../services/media-quota/media-deletion.repository.js";
import path from "node:path";
import { saveImageMetadata, saveDocumentMetadata } from "../helpers/media.helper.js";
import { enqueueMediaProcessingJobs } from "../helpers/thumbnail.helper.js";
import { getMediaStorage } from "../services/storage/storage.service.js";
import { getAnalysisByMediaId } from "../services/ai/image-analysis/analysis.repository.js";
import { enqueueImageAnalysisJobs } from "../helpers/analysis.helper.js";
import { enqueueFaceProcessingJobs } from "../helpers/face.helper.js";
import { enqueueDocumentProcessingJob, enqueueDocumentProcessingJobs } from "../helpers/document-processing.helper.js";
import { deleteFaceCropsForMedia } from "../services/faces/face-crop.service.js";
import { getDocumentPages, getDocumentExtractedFields, resetFailedDocumentForReprocessing } from "../services/documents/document.repository.js";
import {
  saveAudioVideoMetadata,
} from "../services/audio-video/audio-video.repository.js";
import { enqueueAudioProcessingJob } from "../helpers/audio-processing.helper.js";
import { enqueueVideoProcessingJob } from "../helpers/video-processing.helper.js";
import { enqueueEmbeddingJob } from "../helpers/embedding.helper.js";
import {
  cleanupStagedFiles,
  deleteStoredFiles,
  storeStagedFiles,
} from "../services/storage/upload-staging.service.js";

const respondToUploadError = (
  res: Response,
  error: unknown,
  fallbackMessage: string,
) => {
  if (error instanceof MediaQuotaExceededError) {
    return res.status(error.statusCode).json({
      success: false,
      code: error.code,
      message: error.message,
    });
  }

  return res.status(500).json({
    success: false,
    message: fallbackMessage,
  });
};

// Audio and video uploads

const uploadAudioVideo = async (
  req: Request,
  res: Response,
  kind: "audio" | "video",
) => {
  const file = req.file;

  if (!file) {
    return res.status(400).json({
      success: false,
      message: `Please select a ${kind} file to upload.`,
    });
  }

  const userId = req.user?.id;
  const metadata = res.locals.mediaMetadata as
    | { durationSeconds?: number }
    | undefined;
  const durationSeconds = metadata?.durationSeconds;

  let stored = false;

  try {
    if (
      !userId ||
      typeof durationSeconds !== "number" ||
      !Number.isFinite(durationSeconds)
    ) {
      return res.status(userId ? 400 : 401).json({
        success: false,
        message: userId
          ? "Validated media metadata is missing."
          : "Unauthorized",
      });
    }

    await storeStagedFiles([file], "originals");
    stored = true;

    const media = await saveAudioVideoMetadata(kind, {
      userId,
      filename: file.originalname,
      storageKey: file.filename,
      mimeType: file.mimetype,
      fileSize: file.size,
      durationSeconds,
    });

    const queueResult =
      kind === "audio"
        ? enqueueAudioProcessingJob(media.id, userId)
        : enqueueVideoProcessingJob(media.id, userId);

    const result = await Promise.allSettled([queueResult]);
    const processingQueued = result[0].status === "fulfilled";

    if (!processingQueued) {
      console.error(
        `Failed to enqueue ${kind} processing job for ${media.id}:`,
        result[0].status === "rejected" ? result[0].reason : undefined,
      );
    }

    // The original is now persisted and must remain available even if
    // processing could not be queued.
    stored = false;

    return res.status(201).json({
      success: true,
      message: `${kind === "audio" ? "Audio" : "Video"} uploaded successfully.`,
      processingQueued,
      [kind]: media,
    });
  } catch (error) {
    console.error(`${kind} upload error:`, error);

    return respondToUploadError(
      res,
      error,
      `Failed to save ${kind} metadata.`,
    );
  } finally {
    if (stored) {
      await deleteStoredFiles([file], "originals");
    }

    await cleanupStagedFiles([file]);
  }
};

export const uploadAudioMedia = async (req: Request, res: Response) =>
  uploadAudioVideo(req, res, "audio");

export const uploadVideoMedia = async (req: Request, res: Response) =>
  uploadAudioVideo(req, res, "video");

// -------------------------------------------------------------------------- Controllers --------------------------------------------------------------------------

// Single image upload
export const uploadSingleImage = async (req: Request, res: Response) => {
  const file = req.file;

  if (!file) {
    return res.status(400).json({
      success: false,
      message: "Please select an image to upload.",
    });
  }

  const userId = req.user?.id;
  let stored = false;
  let images;

  try {
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    await storeStagedFiles([file], "originals");
    stored = true;

    images = await saveImageMetadata(userId, [file]);

    // Metadata is committed. Processing failures must not remove the upload.
    stored = false;
  } catch (error: unknown) {
    console.error("Single image upload error:", error);

    return respondToUploadError(
      res,
      error,
      "Failed to save image metadata.",
    );
  } finally {
    if (stored) {
      await deleteStoredFiles([file], "originals");
    }

    await cleanupStagedFiles([file]);
  }

  const [mediaResult, analysisResult, faceResult] = await Promise.allSettled([
    enqueueMediaProcessingJobs(images),
    enqueueImageAnalysisJobs(images),
    enqueueFaceProcessingJobs(images),
  ]);

  const mediaQueued = mediaResult.status === "fulfilled";
  const analysisQueued = analysisResult.status === "fulfilled";
  const faceQueued = faceResult.status === "fulfilled";

  if (!mediaQueued) {
    console.error("Failed to enqueue media processing job:", mediaResult.reason);
  }
  if (!analysisQueued) {
    console.error("Failed to enqueue image analysis job:", analysisResult.reason);
  }
  if (!faceQueued) {
    console.error("Failed to enqueue face processing job:", faceResult.reason);
  }

  return res.status(201).json({
    success: true,
    message: "Image uploaded successfully.",
    processing: { mediaQueued, analysisQueued, faceQueued },
    processingQueued: mediaQueued && analysisQueued && faceQueued,
    image: images[0],
  });
};

// Multiple image upload
export const uploadMultipleImages = async (req: Request, res: Response) => {
  const files = Array.isArray(req.files) ? req.files : [];

  if (files.length === 0) {
    return res.status(400).json({
      success: false,
      message: "Please select at least one image to upload.",
    });
  }

  const userId = req.user?.id;
  let stored = false;
  let images;

  try {
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    await storeStagedFiles(files, "originals");
    stored = true;

    images = await saveImageMetadata(userId, files);

    // Metadata is committed. Preserve files if a queue later fails.
    stored = false;
  } catch (error: unknown) {
    console.error("Multiple image upload error:", error);

    return respondToUploadError(
      res,
      error,
      "Failed to save image metadata.",
    );
  } finally {
    if (stored) {
      await deleteStoredFiles(files, "originals");
    }

    await cleanupStagedFiles(files);
  }

  const [mediaResult, analysisResult, faceResult] = await Promise.allSettled([
    enqueueMediaProcessingJobs(images),
    enqueueImageAnalysisJobs(images),
    enqueueFaceProcessingJobs(images),
  ]);

  const mediaJobsQueued =
    mediaResult.status === "fulfilled" ? mediaResult.value.length : 0;
  const analysisJobsQueued =
    analysisResult.status === "fulfilled" ? analysisResult.value.length : 0;
  const faceJobsQueued =
    faceResult.status === "fulfilled" ? faceResult.value.length : 0;

  if (mediaResult.status === "rejected") {
    console.error("Failed to enqueue media processing jobs:", mediaResult.reason);
  }
  if (analysisResult.status === "rejected") {
    console.error("Failed to enqueue image analysis jobs:", analysisResult.reason);
  }
  if (faceResult.status === "rejected") {
    console.error("Failed to enqueue face processing jobs:", faceResult.reason);
  }

  return res.status(201).json({
    success: true,
    message: "Images uploaded successfully.",
    count: images.length,
    processing: {
      mediaQueued: mediaJobsQueued === images.length,
      analysisQueued: analysisJobsQueued === images.length,
      faceQueued: faceJobsQueued === images.length,
      mediaJobsQueued,
      analysisJobsQueued,
      faceJobsQueued,
    },
    processingQueued:
      mediaJobsQueued === images.length &&
      analysisJobsQueued === images.length &&
      faceJobsQueued === images.length,
    images,
  });
};

// get User Images
export const getUserImages = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorised",
      });
    }

    const result = await pool.query(
      `
      SELECT
        id,
        filename,
        manual_description,
        storage_key,
        mime_type,
        file_size,
        uploaded_at,
        processing_status,
        thumbnail_key,
        width,
        height,
        format
      FROM media_files
      WHERE user_id = $1
        AND status = 'uploaded'
        AND mime_type LIKE 'image/%'
      ORDER BY uploaded_at DESC
      `,
      [userId],
    );

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      images: result.rows,
    });
  } catch (error: unknown) {
    console.error("Get user images error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to fetch images.",
    });
  }
};

// get Image File
/* Authenticate → Query database → Verify ownership → Resolve file path → Security check → Send image

1. Get the required information

- Get the authenticated user's ID from req.user.
- Get the image ID from the route parameter (req.params).

2. Validate authentication

- Check whether the user ID exists.
- If not, return HTTP 401 Unauthorized.

3. Fetch image information from PostgreSQL

- Query the media_files table.
- Select only storage_key and mime_type.
- Find the record using both:
  - Image ID
  - Authenticated user's ID
Hint: Use SQL parameterized queries with $1 and $2.

4. Check whether the image exists

- If the query returns zero rows, return HTTP 404 Not Found.

5. Extract image information

- Get storage_key and mime_type from the database result.

6. Construct the image's absolute path

- Get the local storage directory using process.cwd() and path.resolve().
- Construct the complete image path using the storage directory and storage_key.

7. Validate the image path (security check)

- Ensure the constructed image path stays inside the intended storage directory.
- If it attempts to escape that directory, return HTTP 400 Bad Request.

8. Set the response content type

- Tell Express which type of file it is sending using the MIME type retrieved from PostgreSQL.

9. Send the image file

- Use Express's file-sending method to return the image.
- Handle errors that occur while sending the file.
- If the response hasn't already been sent, return HTTP 404.

10. Handle unexpected errors

- Add a catch block.
- Log the error.
- Return HTTP 500 Internal Server Error.

 */

export const getImageFile = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.id;
    const imageId = req.params.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorised",
      });
    }

    const result = await pool.query(
      `
      SELECT storage_key, mime_type
      FROM media_files
      WHERE id = $1 AND user_id = $2
      LIMIT 1
      `,
      [imageId, userId],
    );

    const image = result.rows[0];

    if (!image) {
      return res.status(404).json({
        success: false,
        message: "Image not found.",
      });
    }

    const storage = getMediaStorage();
    const exists = await storage.fileExists("originals", image.storage_key);

    if (!exists) {
      return res.status(404).json({
        success: false,
        message: "Image file not found.",
      });
    }

    res.type(image.mime_type);
    res.setHeader("Cache-Control", "private, no-store");

    const stream = await storage.getReadStream(
      "originals",
      image.storage_key,
    );

    stream.on("error", (error) => {
      console.error("Image serving stream error:", error);

      if (!res.headersSent) {
        res.status(404).json({
          success: false,
          message: "Image file not found.",
        });
      } else {
        res.destroy(error);
      }
    });

    stream.pipe(res);
  } catch (error: unknown) {
    console.error("Get image file error:", error);

    if (!res.headersSent) {
      return res.status(500).json({
        success: false,
        message: "Failed to retrieve image.",
      });
    }

    res.destroy(error instanceof Error ? error : undefined);
  }
};

// get Thumbnail ImageFile
export const getThumbnailImageFile = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.id;
    const imageId = req.params.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const result = await pool.query(
      `
      SELECT thumbnail_key, processing_status
      FROM media_files
      WHERE id = $1 AND user_id = $2
      LIMIT 1
      `,
      [imageId, userId],
    );

    const image = result.rows[0];

    if (!image) {
      return res.status(404).json({
        success: false,
        message: "Image not found.",
      });
    }

    if (
      image.processing_status !== "completed" ||
      !image.thumbnail_key
    ) {
      return res.status(409).json({
        success: false,
        message: "Thumbnail is not ready yet.",
        processingStatus: image.processing_status,
      });
    }

    const storage = getMediaStorage();
    const exists = await storage.fileExists(
      "thumbnails",
      image.thumbnail_key,
    );

    if (!exists) {
      return res.status(404).json({
        success: false,
        message: "Thumbnail file not found.",
      });
    }

    res.type("image/webp");
    res.setHeader("Cache-Control", "private, no-store");

    const stream = await storage.getReadStream(
      "thumbnails",
      image.thumbnail_key,
    );

    stream.on("error", (error) => {
      console.error("Thumbnail serving stream error:", error);

      if (!res.headersSent) {
        res.status(404).json({
          success: false,
          message: "Thumbnail file not found.",
        });
      } else {
        res.destroy(error);
      }
    });

    stream.pipe(res);
  } catch (error: unknown) {
    console.error("Get thumbnail error:", error);

    if (!res.headersSent) {
      return res.status(500).json({
        success: false,
        message: "Failed to retrieve thumbnail.",
      });
    }

    res.destroy(error instanceof Error ? error : undefined);
  }
};

export const deleteMedia = async (req: Request, res: Response) => {
  const userId = req.user?.id;
  const imageId = Array.isArray(req.params.id)
    ? req.params.id[0]
    : req.params.id;

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: "Unauthorized",
    });
  }

  if (!imageId) {
    return res.status(400).json({
      success: false,
      message: "Invalid media ID.",
    });
  }

  const client = await pool.connect();

  let transactionCommitted = false;
  let deletionJob:
    | { id: number; leaseToken: string }
    | undefined;

  try {
    await client.query("BEGIN");

    // Match the lock order used by generated-storage quota operations.
    await acquireUserQuotaLock(client, userId);

    const imageResult = await client.query<{
      storage_key: string;
      thumbnail_key: string | null;
    }>(
      `SELECT storage_key, thumbnail_key
       FROM media_files
       WHERE id = $1 AND user_id = $2
       FOR UPDATE`,
      [imageId, userId],
    );

    if (imageResult.rows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({
        success: false,
        message: "Media not found.",
      });
    }

    const { storage_key, thumbnail_key } = imageResult.rows[0];

    const isValidStorageKey = (key: string): boolean =>
      Boolean(key) &&
      !key.includes("\0") &&
      !key.includes("\\") &&
      !path.posix.isAbsolute(key) &&
      key.split("/").every(
        (segment) =>
          segment.length > 0 &&
          segment !== "." &&
          segment !== "..",
      );

    if (
      !isValidStorageKey(storage_key) ||
      (thumbnail_key !== null && !isValidStorageKey(thumbnail_key))
    ) {
      await client.query("ROLLBACK");
      return res.status(400).json({
        success: false,
        message: "Invalid file path.",
      });
    }

    // Snapshot generated objects before the media row's cascading deletes.
    const generatedObjectsResult = await client.query<{
      area: string;
      storage_key: string;
    }>(
      `SELECT area, storage_key
       FROM media_storage_objects
       WHERE media_id = $1 AND user_id = $2`,
      [imageId, userId],
    );

    // Reservations may represent objects already written to storage but
    // not yet finalized in the object ledger.
    const reservationsResult = await client.query<{
      area: string;
      storage_key: string;
    }>(
      `SELECT area, storage_key
       FROM media_storage_reservations
       WHERE media_id = $1 AND user_id = $2`,
      [imageId, userId],
    );

    const objects: MediaDeletionObject[] = [
      { area: "originals", key: storage_key },
      ...(thumbnail_key
        ? [{ area: "thumbnails" as const, key: thumbnail_key }]
        : []),
      ...generatedObjectsResult.rows.map((row) => ({
        area: row.area as MediaDeletionObject["area"],
        key: row.storage_key,
      })),
      ...reservationsResult.rows.map((row) => ({
        area: row.area as MediaDeletionObject["area"],
        key: row.storage_key,
      })),
    ];

    // Deduplicate ledger/reservation entries that refer to the same object.
    const uniqueObjects = Array.from(
      new Map(
        objects.map((object) => [
          `${object.area}:${object.key}`,
          object,
        ]),
      ).values(),
    );

    const prefixes: MediaDeletionPrefix[] = [
      { area: "face-crops", prefix: imageId },
      { area: "video-frames", prefix: imageId },
    ];

    // Persist the cleanup job in the same transaction as metadata deletion.
    deletionJob = await enqueueMediaDeletionJob(client, {
      userId,
      mediaId: imageId,
      objects: uniqueObjects,
      prefixes,
    });

    const deleteResult = await client.query(
      `DELETE FROM media_files
       WHERE id = $1 AND user_id = $2
       RETURNING id`,
      [imageId, userId],
    );

    if (deleteResult.rowCount !== 1) {
      await client.query("ROLLBACK");
      return res.status(404).json({
        success: false,
        message: "Media not found.",
      });
    }

    await client.query("COMMIT");
    transactionCommitted = true;

    // The API owns the initial lease. The background worker cannot claim
    // this job while immediate cleanup is in progress.
    const storage = getMediaStorage();

    const cleanupResults: Array<{
      area: string;
      success: boolean;
      error?: unknown;
    }> = [];

    const prefixResults: Array<{
      area: string;
      success: boolean;
      error?: unknown;
    }> = [];

    for (const { area, key } of uniqueObjects) {
      await renewMediaDeletionLease(
        deletionJob.id,
        deletionJob.leaseToken,
      );

      try {
        await storage.deleteFile(area, key);
        cleanupResults.push({ area, success: true });
      } catch (error) {
        console.error(`Storage deletion failed: ${area}/${key}`, error);
        cleanupResults.push({ area, success: false, error });
      }
    }

    for (const { area, prefix } of prefixes) {
      await renewMediaDeletionLease(
        deletionJob.id,
        deletionJob.leaseToken,
      );

      try {
        await storage.deletePrefix(area, prefix);
        prefixResults.push({ area, success: true });
      } catch (error) {
        console.error(
          `Storage prefix deletion failed: ${area}/${prefix}`,
          error,
        );
        prefixResults.push({ area, success: false, error });
      }
    }

    const areaSucceeded = (area: string): boolean =>
      [...cleanupResults, ...prefixResults]
        .filter((result) => result.area === area)
        .every((result) => result.success);

    const originalDeleted = areaSucceeded("originals");
    const thumbnailDeleted = areaSucceeded("thumbnails");
    const faceCropsDeleted = areaSucceeded("face-crops");
    const videoFramesDeleted = areaSucceeded("video-frames");

    const cleanupComplete =
      originalDeleted &&
      thumbnailDeleted &&
      faceCropsDeleted &&
      videoFramesDeleted;

    if (cleanupComplete) {
      await completeMediaDeletionJob(
        deletionJob.id,
        deletionJob.leaseToken,
      );
    } else {
      const failures = [...cleanupResults, ...prefixResults]
        .filter((result) => !result.success)
        .map((result) => result.error);

      await retryMediaDeletionJob(
        deletionJob.id,
        deletionJob.leaseToken,
        new Error(
          `Immediate media cleanup failed for ${failures.length} storage operation(s).`,
        ),
      );
    }

    return res.status(200).json({
      success: true,
      metadataDeleted: true,
      originalDeleted,
      fileDeleted: originalDeleted,
      thumbnailDeleted,
      faceCropsDeleted,
      videoFramesDeleted,
      cleanupComplete,
      message: cleanupComplete
        ? "Media item and associated files deleted successfully."
        : "Media record deleted, but some associated files could not be removed.",
    });
  } catch (error: unknown) {
    console.error("Delete media error:", error);

    if (!transactionCommitted) {
      await client.query("ROLLBACK").catch(() => undefined);

      return res.status(500).json({
        success: false,
        message: "Failed to delete media.",
      });
    }

    // Metadata is already deleted. Never roll back a committed transaction.
    // Release the API lease into the retry queue if immediate cleanup failed.
    if (deletionJob) {
      try {
        await retryMediaDeletionJob(
          deletionJob.id,
          deletionJob.leaseToken,
          error,
        );
      } catch (retryError) {
        console.error(
          `Could not schedule retry for media deletion job ${deletionJob.id}:`,
          retryError,
        );
      }
    }

    return res.status(200).json({
      success: true,
      metadataDeleted: true,
      originalDeleted: false,
      fileDeleted: false,
      thumbnailDeleted: false,
      faceCropsDeleted: false,
      videoFramesDeleted: false,
      cleanupComplete: false,
      message:
        "Media record deleted, but storage cleanup was interrupted and has been scheduled for retry.",
    });
  } finally {
    client.release();
  }
};

export const getImageAnalysis = async (req: Request, res: Response) => {
  try {
    // 1. Get authenticated user's ID and image ID.
    const userId = req.user?.id;
    const imageId = Array.isArray(req.params.id)
      ? req.params.id[0]
      : req.params.id;

    if (!imageId) {
      return res.status(400).json({
        success: false,
        message: "Invalid image ID.",
      });
    }

    // 2. Validate authentication.
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    // 3. Verify that this image belongs to the logged-in user.
    const imageResult = await pool.query(
      `
      SELECT id
      FROM media_files
      WHERE id = $1 AND user_id = $2
      `,
      [imageId, userId],
    );

    if (imageResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Image not found.",
      });
    }

    // 4. Fetch the AI analysis record.
    const analysis = await getAnalysisByMediaId(imageId);

    // 5. If the worker hasn't created a record yet,
    // return the default pending state.
    if (!analysis) {
      return res.status(200).json({
        success: true,
        analysis: {
          status: "pending",
          description: null,
          labels: [],
          provider: null,
          model: null,
          attemptCount: 0,
          errorMessage: null,
          analysisStartedAt: null,
          analyzedAt: null,
        },
      });
    }

    // 6. Return the analysis result.
    return res.status(200).json({
      success: true,
      analysis: {
        status: analysis.status,
        description: analysis.description,
        labels: analysis.labels,
        provider: analysis.provider,
        model: analysis.model,
        attemptCount: analysis.attempt_count,
        errorMessage: analysis.error_message,
        analysisStartedAt: analysis.analysis_started_at,
        analyzedAt: analysis.analyzed_at,
      },
    });
  } catch (error: unknown) {
    console.error("Get image analysis error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to get image analysis.",
    });
  }
};



/*
3. What does !res.headersSent mean?

First, understand res.headersSent.

In Express, an HTTP response has headers and a body.

Headers contain information such as:
- HTTP status code (200, 404, etc.)
- Content type (image/jpeg)
- Content length
- Other response metadata

res.headersSent is a Boolean property:
- false: Response headers have not been sent to the client yet.
- true: Response headers have already been sent.

Now consider:
if (error && !res.headersSent) {

It means:
1. Check whether an error occurred.
2. Check whether Express has not already started sending the response.
3. Only then send an error response.
Why is this important with res.sendFile()?

Imagine:
1. Express starts sending a large image.
2. Some part of the file is successfully sent.
3. An error occurs while sending the remaining data.
4. The response headers have already been sent.
You cannot safely send another JSON response such as:
res.status(404).json({
  message: "Image not found",
});


The response has already started. Trying to send another response can cause an error such as ERR_HTTP_HEADERS_SENT.

So:
!res.headersSent


protects you from attempting to send a second response.

Important: It doesn't mean the entire response has finished. It only tells you whether the headers have been sent.
*/

/**
 fileError.code !== "ENOENT"
ENOENT is a Node.js filesystem error code meaning:

Error NO ENTry — the requested file or directory does not exist.

Imagine these two scenarios:
Scenario 1
File already missing

fileError.code === "ENOENT"

Your condition evaluates to false because the error is ENOENT.

The error is ignored, and execution continues to the success response.


Scenario 2
Other deletion failure

fileError.code === "EACCES"

For example, permission denied.

Your condition evaluates to true, so the error is logged and your controller returns fileDeleted: false.
 */

// --------------------------------------------------------------------------
// Document Upload
// --------------------------------------------------------------------------

export const uploadMultipleDocuments = async (
  req: Request,
  res: Response,
) => {
  const files = Array.isArray(req.files) ? req.files : [];

  if (files.length === 0) {
    return res.status(400).json({
      success: false,
      message: "Please select at least one document to upload.",
    });
  }

  const userId = req.user?.id;
  let stored = false;
  let documents;

  try {
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    await storeStagedFiles(files, "originals");
    stored = true;

    documents = await saveDocumentMetadata(userId, files);

    // Preserve committed documents even when job enqueueing fails.
    stored = false;
  } catch (error: unknown) {
    console.error("Document upload error:", error);

    return respondToUploadError(
      res,
      error,
      "Failed to save document metadata.",
    );
  } finally {
    if (stored) {
      await deleteStoredFiles(files, "originals");
    }

    await cleanupStagedFiles(files);
  }

  const queueResult = await Promise.allSettled([
    enqueueDocumentProcessingJobs(documents),
  ]);

  const processingQueued = queueResult[0].status === "fulfilled";

  if (!processingQueued) {
    console.error(
      "Failed to enqueue document processing jobs:",
      queueResult[0].status === "rejected"
        ? queueResult[0].reason
        : undefined,
    );
  }

  return res.status(201).json({
    success: true,
    message: "Documents uploaded successfully.",
    count: documents.length,
    processingQueued,
    documents,
  });
};

/**
 * List the authenticated user's supported documents.
 */
export const getUserDocuments = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const result = await pool.query(
      `
      SELECT
        id, filename, manual_description, mime_type, file_size, uploaded_at,
        document_processing_status, document_processing_error,
        document_processing_attempt_count, document_processed_at
      FROM media_files
      WHERE user_id = $1
        AND status = 'uploaded'
        AND mime_type IN (
          'application/pdf'
        )
      ORDER BY uploaded_at DESC
      `,
      [userId],
    );

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      documents: result.rows,
    });
  } catch (error) {
    console.error("Get user documents error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch documents.",
    });
  }
};

/**
 * Return extracted pages and structured fields for one owned document.
 */
export const getDocumentDetails = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.id;
    const documentId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;

    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }
    if (!documentId) {
      return res.status(400).json({ success: false, message: "Invalid document ID." });
    }

    const result = await pool.query(
      `
      SELECT
        id, filename, manual_description, mime_type, file_size, uploaded_at,
        document_processing_status, document_processing_error,
        document_processing_attempt_count, document_processed_at
      FROM media_files
      WHERE id = $1
        AND user_id = $2
        AND status = 'uploaded'
        AND mime_type IN (
          'application/pdf'
        )
      `,
      [documentId, userId],
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: "Document not found." });
    }

    const [pages, fields] = await Promise.all([
      getDocumentPages({ mediaId: documentId, userId }),
      getDocumentExtractedFields({ mediaId: documentId, userId }),
    ]);

    return res.status(200).json({
      success: true,
      document: result.rows[0],
      pages,
      fields,
    });
  } catch (error) {
    console.error("Get document details error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch document details.",
    });
  }
};


/**
 * Requeue an owned document whose previous processing attempt failed.
 */
export const reprocessDocument = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.id;
    const documentId = Array.isArray(req.params.id)
      ? req.params.id[0]
      : req.params.id;

    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    if (!documentId) {
      return res.status(400).json({
        success: false,
        message: "Invalid document ID.",
      });
    }

    const reset = await resetFailedDocumentForReprocessing(documentId, userId);

    if (!reset) {
      const existing = await pool.query(
        `
        SELECT document_processing_status
        FROM media_files
        WHERE id = $1
          AND user_id = $2
          AND status = 'uploaded'
          AND mime_type IN (
            'application/pdf'
          )
        `,
        [documentId, userId],
      );

      if (existing.rowCount === 0) {
        return res.status(404).json({
          success: false,
          message: "Document not found.",
        });
      }

      return res.status(409).json({
        success: false,
        message: "Only failed documents can be reprocessed.",
        status: existing.rows[0].document_processing_status,
      });
    }

    try {
      await enqueueDocumentProcessingJob(documentId, userId);
      return res.status(202).json({
        success: true,
        message: "Document reprocessing queued.",
        processingQueued: true,
      });
    } catch (queueError) {
      // The periodic recovery worker will enqueue this pending document.
      console.error("Document reprocessing enqueue failed:", queueError);
      return res.status(202).json({
        success: true,
        message: "Document reprocessing scheduled for recovery.",
        processingQueued: false,
      });
    }
  } catch (error) {
    console.error("Document reprocessing error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to reprocess document.",
    });
  }
};

export const updateManualMediaDescription = async (
  req: Request,
  res: Response,
) => {
  try {
    const userId = req.user?.id;
    const mediaId = Array.isArray(req.params.id)
      ? req.params.id[0]
      : req.params.id;
    const { description } = req.body ?? {};

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    if (!mediaId || typeof description !== "string") {
      return res.status(400).json({
        success: false,
        message: "A valid media ID and description are required.",
      });
    }

    const trimmedDescription = description.trim();

    if (trimmedDescription.length > 2000) {
      return res.status(400).json({
        success: false,
        message: "Description cannot exceed 2000 characters.",
      });
    }

    const result = await pool.query(
      `
      WITH updated_media AS (
        UPDATE media_files
        SET manual_description = $1,
            updated_at = NOW()
        WHERE id = $2
          AND user_id = $3
          AND status = 'uploaded'
        RETURNING id, manual_description
      ),
      deleted_embedding AS (
        DELETE FROM memory_embeddings embedding
        USING updated_media
        WHERE embedding.media_file_id = updated_media.id
          AND embedding.user_id = $3
          AND embedding.source_type = 'manual_description'
      )
      SELECT id, manual_description
      FROM updated_media
      `,
      [trimmedDescription || null, mediaId, userId],
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Media not found.",
      });
    }

    try {
      await enqueueEmbeddingJob(mediaId, userId, {
        manualDescription: trimmedDescription || null,
      });
    } catch (queueError) {
      console.error(
        `Failed to enqueue manual-description embedding for ${mediaId}:`,
        queueError,
      );
    }

    return res.status(200).json({
      success: true,
      media: result.rows[0],
    });
  } catch (error: unknown) {
    console.error("Update manual media description error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to update manual media description.",
    });
  }
};
