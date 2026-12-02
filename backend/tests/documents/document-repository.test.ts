import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import crypto from "node:crypto";

import pool from "../../config/db.js";
import { assertTestDatabase } from "../setup/test-db.js";
import type { ProcessedDocumentPage } from "../../services/documents/document-processing.service.js";
import {
  findDocumentsNeedingProcessing,
  getDocumentPages,
  markDocumentProcessing,
  markDocumentProcessingFailed,
  saveDocumentPages,
} from "../../services/documents/document.repository.js";

describe("Document repository integration tests", () => {
  let userId: string;
  let mediaId: string;
  let storageKey: string;

  const pages: ProcessedDocumentPage[] = [
    {
      pageNumber: 1,
      text: "This is page one.",
      characterCount: 17,
      extractionMethod: "pdf_text",
    },
    {
      pageNumber: 2,
      text: "This page was scanned.",
      characterCount: 22,
      extractionMethod: "gemini_ocr",
    },
  ];

  beforeAll(async () => {
    await assertTestDatabase();
  });

  beforeEach(async () => {
    const uid = `document-repository-${crypto.randomUUID()}`;

    const user = await pool.query(
      `
      INSERT INTO users (firebase_uid, email, display_name)
      VALUES ($1, $2, $3)
      RETURNING id
      `,
      [uid, `${uid}@example.com`, "Document Repository Test"],
    );

    userId = user.rows[0].id;
    storageKey = `${uid}.pdf`;

    const media = await pool.query(
      `
      INSERT INTO media_files (
        user_id,
        filename,
        storage_key,
        mime_type,
        file_size,
        document_processing_status
      )
      VALUES ($1, $2, $3, $4, $5, 'pending')
      RETURNING id
      `,
      [userId, "test-document.pdf", storageKey, "application/pdf", 1024],
    );

    mediaId = media.rows[0].id;
  });

  afterEach(async () => {
    if (userId) {
      await pool.query("DELETE FROM users WHERE id = $1", [userId]);
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  it("marks a pending document as processing and increments attempts", async () => {
    const marked = await markDocumentProcessing(mediaId, userId);

    expect(marked).toBe(true);

    const result = await pool.query(
      `
      SELECT
        document_processing_status,
        document_processing_attempt_count,
        document_processing_started_at,
        document_processing_error
      FROM media_files
      WHERE id = $1
      `,
      [mediaId],
    );

    expect(result.rows[0].document_processing_status).toBe("processing");
    expect(result.rows[0].document_processing_attempt_count).toBe(1);
    expect(result.rows[0].document_processing_started_at).not.toBeNull();
    expect(result.rows[0].document_processing_error).toBeNull();
  });

  it("does not process a document owned by another user", async () => {
    const marked = await markDocumentProcessing(
      mediaId,
      crypto.randomUUID(),
    );

    expect(marked).toBe(false);

    const result = await pool.query(
      `SELECT document_processing_status FROM media_files WHERE id = $1`,
      [mediaId],
    );

    expect(result.rows[0].document_processing_status).toBe("pending");
  });

  it("saves pages and marks the document completed", async () => {
    await markDocumentProcessing(mediaId, userId);

    await saveDocumentPages({
      mediaId,
      userId,
      pages,
    });

    const savedPages = await getDocumentPages({ mediaId, userId });

    expect(savedPages).toHaveLength(2);
    expect(savedPages[0]).toMatchObject({
      mediaId,
      pageNumber: 1,
      text: "This is page one.",
      characterCount: 17,
      extractionMethod: "pdf_text",
    });
    expect(savedPages[1]).toMatchObject({
      pageNumber: 2,
      text: "This page was scanned.",
      characterCount: 22,
      extractionMethod: "gemini_ocr",
    });

    const result = await pool.query(
      `
      SELECT
        document_processing_status,
        document_processing_error,
        document_processing_started_at,
        document_processed_at
      FROM media_files
      WHERE id = $1
      `,
      [mediaId],
    );

    expect(result.rows[0].document_processing_status).toBe("completed");
    expect(result.rows[0].document_processing_error).toBeNull();
    expect(result.rows[0].document_processing_started_at).toBeNull();
    expect(result.rows[0].document_processed_at).not.toBeNull();
  });

  it("replaces previous pages atomically when extraction is retried", async () => {
    await markDocumentProcessing(mediaId, userId);

    await saveDocumentPages({
      mediaId,
      userId,
      pages,
    });

    await pool.query(
      `
      UPDATE media_files
      SET document_processing_status = 'processing'
      WHERE id = $1 AND user_id = $2
      `,
      [mediaId, userId],
    );

    const replacementPages: ProcessedDocumentPage[] = [
      {
        pageNumber: 1,
        text: "Updated page one.",
        characterCount: 17,
        extractionMethod: "pdf_text",
      },
    ];

    await saveDocumentPages({
      mediaId,
      userId,
      pages: replacementPages,
    });

    const savedPages = await getDocumentPages({ mediaId, userId });

    expect(savedPages).toHaveLength(1);
    expect(savedPages[0].text).toBe("Updated page one.");
  });

  it("rejects page persistence when the document is not processing", async () => {
    await expect(
      saveDocumentPages({
        mediaId,
        userId,
        pages,
      }),
    ).rejects.toThrow("Document not found or is not in processing state.");

    const result = await pool.query(
      `SELECT COUNT(*)::int AS count FROM document_pages WHERE media_file_id = $1`,
      [mediaId],
    );

    expect(result.rows[0].count).toBe(0);
  });

  it("does not expose pages to another user", async () => {
    await markDocumentProcessing(mediaId, userId);

    await saveDocumentPages({
      mediaId,
      userId,
      pages,
    });

    const otherUserPages = await getDocumentPages({
      mediaId,
      userId: crypto.randomUUID(),
    });

    expect(otherUserPages).toHaveLength(0);
  });

  it("marks a document as failed and stores its error", async () => {
    await markDocumentProcessing(mediaId, userId);

    await markDocumentProcessingFailed(
      mediaId,
      userId,
      "OCR provider unavailable",
    );

    const result = await pool.query(
      `
      SELECT
        document_processing_status,
        document_processing_error,
        document_processing_started_at
      FROM media_files
      WHERE id = $1
      `,
      [mediaId],
    );

    expect(result.rows[0].document_processing_status).toBe("failed");
    expect(result.rows[0].document_processing_error).toBe(
      "OCR provider unavailable",
    );
    expect(result.rows[0].document_processing_started_at).toBeNull();
  });

  it("allows BullMQ retries to reclaim a failed document", async () => {
    await markDocumentProcessing(mediaId, userId);

    await markDocumentProcessingFailed(
      mediaId,
      userId,
      "Temporary OCR provider failure",
    );

    const reclaimed = await markDocumentProcessing(mediaId, userId);

    expect(reclaimed).toBe(true);

    const result = await pool.query(
      `
      SELECT
        document_processing_status,
        document_processing_attempt_count,
        document_processing_error
      FROM media_files
      WHERE id = $1
      `,
      [mediaId],
    );

    expect(result.rows[0]).toMatchObject({
      document_processing_status: "processing",
      document_processing_attempt_count: 2,
      document_processing_error: null,
    });
  });

  it("does not include permanently failed documents in periodic recovery", async () => {
    await markDocumentProcessing(mediaId, userId);

    await markDocumentProcessingFailed(
      mediaId,
      userId,
      "OCR provider unavailable",
    );

    const documents = await findDocumentsNeedingProcessing();

    expect(
      documents.some((document) => document.mediaId === mediaId),
    ).toBe(false);
  });

  it("finds pending documents for worker recovery", async () => {
    const documents = await findDocumentsNeedingProcessing();

    const matchingDocument = documents.find(
      (document) => document.mediaId === mediaId,
    );

    expect(matchingDocument).toMatchObject({
      mediaId,
      userId,
      storageKey,
      mimeType: "application/pdf",
      filename: "test-document.pdf",
    });
  });

  it("rejects an invalid recovery limit", async () => {
    await expect(findDocumentsNeedingProcessing(0)).rejects.toThrow(
      "Document recovery limit must be between 1 and 500.",
    );

    await expect(findDocumentsNeedingProcessing(501)).rejects.toThrow(
      "Document recovery limit must be between 1 and 500.",
    );
  });
});
