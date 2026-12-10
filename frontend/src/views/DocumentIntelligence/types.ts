export type DocumentProcessingStatus =
  | "pending"
  | "processing"
  | "completed"
  | "failed";

export interface DocumentRecord {
  id: string;
  filename: string;
  manual_description: string | null;
  mime_type: string;
  file_size: number;
  uploaded_at: string;
  document_processing_status: DocumentProcessingStatus | null;
  document_processing_error: string | null;
  document_processing_attempt_count: number;
  document_processed_at: string | null;
}

export interface DocumentPage {
  id: string;
  mediaId: string;
  pageNumber: number;
  text: string;
  characterCount: number;
  extractionMethod: string;
}

export interface ExtractedDocumentField {
  id: string;
  mediaId: string;
  fieldKey: string;
  fieldValue: string;
  normalizedValue: string | null;
  pageNumber: number;
  confidence: number;
  evidence: string;
}

export interface DocumentsResponse {
  success: boolean;
  count: number;
  documents: DocumentRecord[];
}

export interface DocumentDetailsResponse {
  success: boolean;
  document: DocumentRecord;
  pages: DocumentPage[];
  fields: ExtractedDocumentField[];
}
