import pool from "../../config/db.js";
import type { ProcessedDocumentPage } from "./document-processing.service.js";
import type { ExtractedDocumentField } from "../ai/documents/document-field-extraction.service.js";

export type DocumentProcessingStatus =
  | "pending"
  | "processing"
  | "completed"
  | "failed";

export interface DocumentPageRecord extends ProcessedDocumentPage {
  id: string;
  mediaId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface DocumentJob {
  mediaId: string;
  userId: string;
  storageKey: string;
  mimeType: string;
  filename: string;
}

export const markDocumentProcessing = async (
  mediaId: string,
  userId: string,
): Promise<boolean> => {
  const result = await pool.query(
    `
    UPDATE media_files
    SET
      document_processing_status = 'processing',
      document_processing_attempt_count =
        document_processing_attempt_count + 1,
      document_processing_error = NULL,
      document_processing_started_at = NOW(),
      document_processed_at = NULL,
      updated_at = NOW()
    WHERE id = $1
      AND user_id = $2
      AND mime_type IN (
        'application/pdf',
        'image/jpeg',
        'image/png',
        'image/webp'
      )
      AND document_processing_status IN ('pending', 'failed')
    RETURNING id
    `,
    [mediaId, userId],
  );

  return (result.rowCount ?? 0) === 1;
};

export const resetFailedDocumentForReprocessing = async (
  mediaId: string,
  userId: string,
): Promise<boolean> => {
  const result = await pool.query(
    `
    UPDATE media_files
    SET
      document_processing_status = 'pending',
      document_processing_error = NULL,
      document_processing_started_at = NULL,
      document_processed_at = NULL,
      updated_at = NOW()
    WHERE id = $1
      AND user_id = $2
      AND status = 'uploaded'
      AND mime_type IN (
        'application/pdf',
        'image/jpeg',
        'image/png',
        'image/webp'
      )
      AND document_processing_status = 'failed'
    RETURNING id
    `,
    [mediaId, userId],
  );

  return (result.rowCount ?? 0) === 1;
};

export const saveDocumentPages = async (input: {
  mediaId: string;
  userId: string;
  pages: ProcessedDocumentPage[];
  fields?: ExtractedDocumentField[];
}): Promise<void> => {
  const { mediaId, userId, pages, fields = [] } = input;

  if (!mediaId || !userId) {
    throw new Error("mediaId and userId are required.");
  }

  if (pages.length === 0) {
    throw new Error("At least one document page is required.");
  }

  const pageNumbers = new Set<number>();

  for (const page of pages) {
    if (!Number.isInteger(page.pageNumber) || page.pageNumber < 1) {
      throw new Error("Document page numbers must be positive integers.");
    }

    if (pageNumbers.has(page.pageNumber)) {
      throw new Error("Duplicate document page numbers are not allowed.");
    }

    if (page.characterCount !== page.text.length) {
      throw new Error(`Character count mismatch on page ${page.pageNumber}.`);
    }

    if (
      page.extractionMethod !== "pdf_text" &&
      page.extractionMethod !== "gemini_ocr"
    ) {
      throw new Error("Unsupported document extraction method.");
    }

    pageNumbers.add(page.pageNumber);
  }

  for (const field of fields) {
    if (
      !pageNumbers.has(field.pageNumber) ||
      !field.key.trim() ||
      !field.value.trim() ||
      !field.evidence.trim() ||
      !Number.isFinite(field.confidence) ||
      field.confidence < 0 ||
      field.confidence > 1
    ) {
      throw new Error("Invalid extracted document field or page reference.");
    }
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const mediaResult = await client.query(
      `
      SELECT id
      FROM media_files
      WHERE id = $1
        AND user_id = $2
        AND document_processing_status = 'processing'
      FOR UPDATE
      `,
      [mediaId, userId],
    );

    if (mediaResult.rowCount !== 1) {
      throw new Error("Document not found or is not in processing state.");
    }

    // Replace previous extraction atomically, making retries idempotent.
    await client.query(
      `
      DELETE FROM document_pages
      WHERE media_file_id = $1
        AND user_id = $2
      `,
      [mediaId, userId],
    );

    for (const page of pages) {
      await client.query(
        `
        INSERT INTO document_pages (
          media_file_id,
          user_id,
          page_number,
          text,
          character_count,
          extraction_method
        )
        VALUES ($1, $2, $3, $4, $5, $6)
        `,
        [
          mediaId,
          userId,
          page.pageNumber,
          page.text,
          page.characterCount,
          page.extractionMethod,
        ],
      );
    }

    for (const field of fields) {
      await client.query(
        `
        INSERT INTO document_extracted_fields (
          media_file_id,
          user_id,
          field_key,
          field_value,
          normalized_value,
          page_number,
          confidence,
          evidence
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        `,
        [
          mediaId,
          userId,
          field.key,
          field.value,
          field.normalizedValue ?? null,
          field.pageNumber,
          field.confidence,
          field.evidence,
        ],
      );
    }

    await client.query(
      `
      UPDATE media_files
      SET
        document_processing_status = 'completed',
        document_processing_error = NULL,
        document_processing_started_at = NULL,
        document_processed_at = NOW(),
        updated_at = NOW()
      WHERE id = $1
        AND user_id = $2
      `,
      [mediaId, userId],
    );

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
};

export const markDocumentProcessingFailed = async (
  mediaId: string,
  userId: string,
  errorMessage: string,
): Promise<void> => {
  await pool.query(
    `
    UPDATE media_files
    SET
      document_processing_status = 'failed',
      document_processing_error = $3,
      document_processing_started_at = NULL,
      updated_at = NOW()
    WHERE id = $1
      AND user_id = $2
    `,
    [mediaId, userId, errorMessage.slice(0, 5000)],
  );
};

export const getDocumentPages = async (input: {
  mediaId: string;
  userId: string;
}): Promise<DocumentPageRecord[]> => {
  const result = await pool.query<{
    id: string;
    media_file_id: string;
    page_number: number;
    text: string;
    character_count: number;
    extraction_method: "pdf_text" | "gemini_ocr";
    created_at: Date;
    updated_at: Date;
  }>(
    `
    SELECT
      page.id,
      page.media_file_id,
      page.page_number,
      page.text,
      page.character_count,
      page.extraction_method,
      page.created_at,
      page.updated_at
    FROM document_pages page
    INNER JOIN media_files media
      ON media.id = page.media_file_id
     AND media.user_id = page.user_id
    WHERE page.media_file_id = $1
      AND page.user_id = $2
    ORDER BY page.page_number ASC
    `,
    [input.mediaId, input.userId],
  );

  return result.rows.map((row) => ({
    id: row.id,
    mediaId: row.media_file_id,
    pageNumber: row.page_number,
    text: row.text,
    characterCount: row.character_count,
    extractionMethod: row.extraction_method,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
};

export interface DocumentExtractedFieldRecord {
  id: string;
  mediaId: string;
  fieldKey: string;
  fieldValue: string;
  normalizedValue: string | null;
  pageNumber: number;
  confidence: number | null;
  evidence: string;
  createdAt: Date;
}

export const getDocumentExtractedFields = async (input: {
  mediaId: string;
  userId: string;
}): Promise<DocumentExtractedFieldRecord[]> => {
  const result = await pool.query<{
    id: string;
    media_file_id: string;
    field_key: string;
    field_value: string;
    normalized_value: string | null;
    page_number: number;
    confidence: string | null;
    evidence: string;
    created_at: Date;
  }>(
    `
    SELECT
      field.id,
      field.media_file_id,
      field.field_key,
      field.field_value,
      field.normalized_value,
      field.page_number,
      field.confidence,
      field.evidence,
      field.created_at
    FROM document_extracted_fields field
    INNER JOIN media_files media
      ON media.id = field.media_file_id
     AND media.user_id = field.user_id
    WHERE field.media_file_id = $1
      AND field.user_id = $2
    ORDER BY field.page_number ASC, field.field_key ASC
    `,
    [input.mediaId, input.userId],
  );

  return result.rows.map((row) => ({
    id: row.id,
    mediaId: row.media_file_id,
    fieldKey: row.field_key,
    fieldValue: row.field_value,
    normalizedValue: row.normalized_value,
    pageNumber: row.page_number,
    confidence: row.confidence === null ? null : Number(row.confidence),
    evidence: row.evidence,
    createdAt: row.created_at,
  }));
};

export const findDocumentsNeedingProcessing = async (
  limit = 50,
): Promise<DocumentJob[]> => {
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
    throw new Error("Document recovery limit must be between 1 and 500.");
  }

  const result = await pool.query<{
    media_id: string;
    user_id: string;
    storage_key: string;
    mime_type: string;
    filename: string;
  }>(
    `
    SELECT
      id AS media_id,
      user_id,
      storage_key,
      mime_type,
      filename
    FROM media_files
    WHERE document_processing_status = 'pending'
    ORDER BY uploaded_at ASC
    LIMIT $1
    `,
    [limit],
  );

  return result.rows.map((row) => ({
    mediaId: row.media_id,
    userId: row.user_id,
    storageKey: row.storage_key,
    mimeType: row.mime_type,
    filename: row.filename,
  }));
};
