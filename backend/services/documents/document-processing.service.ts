import { readFile } from "node:fs/promises";
import {
  cleanupPDFExtraction,
  extractPDF,
} from "./pdf-extraction.service.js";
import { recognizeDocumentPage } from "../ai/documents/document-ocr.service.js";

export type DocumentExtractionMethod = "pdf_text" | "gemini_ocr";

export interface ProcessedDocumentPage {
  pageNumber: number;
  text: string;
  characterCount: number;
  extractionMethod: DocumentExtractionMethod;
}

export interface ProcessedPDFDocument {
  filename: string;
  pageCount: number;
  pagesRequiringOCR: number;
  pages: ProcessedDocumentPage[];
  totalCharacterCount: number;
}

export class DocumentProcessingServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DocumentProcessingServiceError";
  }
}

export const processPDFDocument = async (
  inputPath: string,
): Promise<ProcessedPDFDocument> => {
  const extraction = await extractPDF(inputPath);

  try {
    const processedPages: ProcessedDocumentPage[] = [];

    for (const page of extraction.result.pages) {
      if (!page.requires_ocr) {
        processedPages.push({
          pageNumber: page.page_number,
          text: page.text,
          characterCount: page.text.length,
          extractionMethod: "pdf_text",
        });

        continue;
      }

      if (!page.rendered_image_path) {
        throw new DocumentProcessingServiceError(
          `Rendered image is missing for PDF page ${page.page_number}.`,
        );
      }

      const imageBuffer = await readFile(page.rendered_image_path);

      const ocrResult = await recognizeDocumentPage({
        imageBuffer,
        pageNumber: page.page_number,
      });

      processedPages.push({
        pageNumber: ocrResult.pageNumber,
        text: ocrResult.text,
        characterCount: ocrResult.characterCount,
        extractionMethod: "gemini_ocr",
      });
    }

    return {
      filename: extraction.result.source_filename,
      pageCount: extraction.result.page_count,
      pagesRequiringOCR: extraction.result.pages_requiring_ocr,
      pages: processedPages,
      totalCharacterCount: processedPages.reduce(
        (total, page) => total + page.characterCount,
        0,
      ),
    };
  } finally {
    await cleanupPDFExtraction(extraction.temporaryDirectory);
  }
};
