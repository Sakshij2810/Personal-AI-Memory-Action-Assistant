import { Worker } from "bullmq";
import path from "node:path";

import bullmqRedis from "../shared/redis/bullmq-connection.js";
import { mediaStorageDir } from "../config/media-storage.js";

import type { ProcessDocumentJobData } from "../queues/document-processing.queue.js";

import {
  markDocumentProcessing,
  saveDocumentPages,
  markDocumentProcessingFailed,
} from "../services/documents/document.repository.js";

import { processPDFDocument } from "../services/documents/document-processing.service.js";
import { processImageDocument } from "../services/documents/image-document-processing.service.js";
import { extractDocumentFields } from "../services/ai/documents/document-field-extraction.service.js";
import { chunkDocumentPages } from "../services/documents/document-chunking.service.js";
import { generateTextEmbedding } from "../services/ai/rag/embeddings/embedding.service.js";
import { saveDocumentChunkEmbeddings } from "../services/ai/rag/vector-store/embedding.repository.js";
import pool from "../config/db.js";
import { recoverUnqueuedDocumentJobs } from "../helpers/document-processing.helper.js";

export const documentWorker = new Worker<ProcessDocumentJobData>(
  "document-processing",
  async (job) => {
    const { mediaId, userId } = job.data;

    const claimed = await markDocumentProcessing(mediaId, userId);

    if (!claimed) {
      return { success: true, skipped: true, mediaId };
    }

    try {
      const mediaResult = await pool.query<{
        storage_key: string;
        mime_type: string;
      }>(
        `
        SELECT storage_key, mime_type
        FROM media_files
        WHERE id = $1 AND user_id = $2
        `,
        [mediaId, userId],
      );

      if (!mediaResult.rowCount) {
        throw new Error("Document record not found after processing claim.");
      }

      const { storage_key, mime_type } = mediaResult.rows[0];

      const documentPath = path.resolve(mediaStorageDir, storage_key);
      const relativePath = path.relative(mediaStorageDir, documentPath);

      if (
        relativePath === "" ||
        relativePath === ".." ||
        relativePath.startsWith(`..${path.sep}`) ||
        path.isAbsolute(relativePath)
      ) {
        throw new Error("Invalid document storage path.");
      }

      const result =
        mime_type === "application/pdf"
          ? await processPDFDocument(documentPath)
          : ["image/jpeg", "image/png", "image/webp"].includes(mime_type)
            ? await processImageDocument(documentPath)
            : (() => {
                throw new Error(`Unsupported document MIME type: ${mime_type}`);
              })();

      const extraction = await extractDocumentFields(
        result.pages.map((page) => ({
          pageNumber: page.pageNumber,
          text: page.text,
        })),
      );

      const chunks = chunkDocumentPages(
        result.pages.map((page) => ({
          pageNumber: page.pageNumber,
          text: page.text,
        })),
      );

      const chunkEmbeddings = [];

      for (const chunk of chunks) {
        chunkEmbeddings.push({
          ...chunk,
          embedding: await generateTextEmbedding(chunk.content),
        });
      }

      await saveDocumentPages({
        mediaId,
        userId,
        fields: extraction.fields,
        pages: result.pages.map((page) => ({
          pageNumber: page.pageNumber,
          text: page.text,
          characterCount: page.characterCount,
          extractionMethod: page.extractionMethod,
        })),
      });

      await saveDocumentChunkEmbeddings({
        userId,
        mediaId,
        chunks: chunkEmbeddings,
      });

      return {
        success: true,
        mediaId,
        pageCount: result.pageCount,
        chunkCount: chunks.length,
      };
    } catch (error) {
      await markDocumentProcessingFailed(
        mediaId,
        userId,
        error instanceof Error ? error.message : String(error),
      );
      throw error;
    }
  },
  {
    connection: bullmqRedis,
    concurrency: 1,
  },
);

let isRecoveryRunning = false;
let recoveryInterval: ReturnType<typeof setInterval> | undefined;

async function runDocumentRecovery() {
  if (isRecoveryRunning) return;

  isRecoveryRunning = true;

  try {
    await recoverUnqueuedDocumentJobs();
  } catch (error) {
    console.error("Document processing recovery failed:", error);
  } finally {
    isRecoveryRunning = false;
  }
}

documentWorker.on("ready", () => {
  console.log("Document processing worker is ready.");

  void runDocumentRecovery();

  if (!recoveryInterval) {
    recoveryInterval = setInterval(() => {
      void runDocumentRecovery();
    }, 30_000);
  }
});

documentWorker.on("active", (job) => {
  console.log(`Document job ${job.id} is ACTIVE`);
});

documentWorker.on("completed", (job) => {
  console.log(`Document job ${job.id} COMPLETED`);
});

documentWorker.on("failed", (job, error) => {
  console.error(`Document job ${job?.id} FAILED:`, error.message);
});

documentWorker.on("error", (error) => {
  console.error("Document processing worker error:", error);
});

export async function closeDocumentWorker() {
  if (recoveryInterval) {
    clearInterval(recoveryInterval);
    recoveryInterval = undefined;
  }

  await documentWorker.close();
  console.log("Document processing worker closed.");
}
