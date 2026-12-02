import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  extractPDF,
  cleanupPDFExtraction,
  recognizeDocumentPage,
  readFile,
} = vi.hoisted(() => ({
  extractPDF: vi.fn(),
  cleanupPDFExtraction: vi.fn(),
  recognizeDocumentPage: vi.fn(),
  readFile: vi.fn(),
}));

vi.mock("../../services/documents/pdf-extraction.service.js", () => ({
  extractPDF,
  cleanupPDFExtraction,
}));

vi.mock("../../services/ai/documents/document-ocr.service.js", () => ({
  recognizeDocumentPage,
}));

vi.mock("node:fs/promises", () => ({
  readFile,
}));

import {
  DocumentProcessingServiceError,
  processPDFDocument,
} from "../../services/documents/document-processing.service.js";

describe("Document processing service", () => {
  const temporaryDirectory = "/tmp/memosphere-test";

  beforeEach(() => {
    vi.clearAllMocks();

    cleanupPDFExtraction.mockResolvedValue(undefined);
    readFile.mockResolvedValue(Buffer.from("fake-png-image"));

    extractPDF.mockResolvedValue({
      temporaryDirectory,
      result: {
        success: true,
        source_filename: "sample.pdf",
        page_count: 1,
        pages_requiring_ocr: 0,
        pages: [
          {
            page_number: 1,
            text: "This is digitally extracted PDF text.",
            character_count: 37,
            requires_ocr: false,
            rendered_image_path: null,
            image_width: null,
            image_height: null,
          },
        ],
      },
    });
  });

  it("processes digital PDF pages using embedded text", async () => {
    const result = await processPDFDocument("/uploads/sample.pdf");

    expect(result).toEqual({
      filename: "sample.pdf",
      pageCount: 1,
      pagesRequiringOCR: 0,
      pages: [
        {
          pageNumber: 1,
          text: "This is digitally extracted PDF text.",
          characterCount: 37,
          extractionMethod: "pdf_text",
        },
      ],
      totalCharacterCount: 37,
    });

    expect(recognizeDocumentPage).not.toHaveBeenCalled();
    expect(readFile).not.toHaveBeenCalled();

    expect(cleanupPDFExtraction).toHaveBeenCalledWith(
      temporaryDirectory,
    );
  });

  it("uses Gemini OCR for scanned PDF pages", async () => {
    extractPDF.mockResolvedValue({
      temporaryDirectory,
      result: {
        success: true,
        source_filename: "scanned.pdf",
        page_count: 1,
        pages_requiring_ocr: 1,
        pages: [
          {
            page_number: 2,
            text: "",
            character_count: 0,
            requires_ocr: true,
            rendered_image_path: "/tmp/memosphere-test/page-0002.png",
            image_width: 1190,
            image_height: 1684,
          },
        ],
      },
    });

    recognizeDocumentPage.mockResolvedValue({
      pageNumber: 2,
      text: "SCANNED INVOICE\nTotal: ₹2,500",
      characterCount: 29,
    });

    const result = await processPDFDocument("/uploads/scanned.pdf");

    expect(readFile).toHaveBeenCalledWith(
      "/tmp/memosphere-test/page-0002.png",
    );

    expect(recognizeDocumentPage).toHaveBeenCalledWith({
      imageBuffer: Buffer.from("fake-png-image"),
      pageNumber: 2,
    });

    expect(result.pages).toEqual([
      {
        pageNumber: 2,
        text: "SCANNED INVOICE\nTotal: ₹2,500",
        characterCount: 29,
        extractionMethod: "gemini_ocr",
      },
    ]);

    expect(result.totalCharacterCount).toBe(29);

    expect(cleanupPDFExtraction).toHaveBeenCalledWith(
      temporaryDirectory,
    );
  });

  it("processes mixed digital and scanned PDF pages", async () => {
    extractPDF.mockResolvedValue({
      temporaryDirectory,
      result: {
        success: true,
        source_filename: "mixed.pdf",
        page_count: 2,
        pages_requiring_ocr: 1,
        pages: [
          {
            page_number: 1,
            text: "Digital page content.",
            character_count: 21,
            requires_ocr: false,
            rendered_image_path: null,
            image_width: null,
            image_height: null,
          },
          {
            page_number: 2,
            text: "",
            character_count: 0,
            requires_ocr: true,
            rendered_image_path: "/tmp/memosphere-test/page-0002.png",
            image_width: 1190,
            image_height: 1684,
          },
        ],
      },
    });

    recognizeDocumentPage.mockResolvedValue({
      pageNumber: 2,
      text: "Scanned page content.",
      characterCount: 22,
    });

    const result = await processPDFDocument("/uploads/mixed.pdf");

    expect(result.pages).toHaveLength(2);

    expect(result.pages[0].extractionMethod).toBe("pdf_text");
    expect(result.pages[1].extractionMethod).toBe("gemini_ocr");

    expect(result.totalCharacterCount).toBe(43);
    expect(cleanupPDFExtraction).toHaveBeenCalledOnce();
  });

  it("cleans up temporary files when OCR fails", async () => {
    extractPDF.mockResolvedValue({
      temporaryDirectory,
      result: {
        success: true,
        source_filename: "failed.pdf",
        page_count: 1,
        pages_requiring_ocr: 1,
        pages: [
          {
            page_number: 1,
            text: "",
            character_count: 0,
            requires_ocr: true,
            rendered_image_path: "/tmp/memosphere-test/page-0001.png",
            image_width: 1190,
            image_height: 1684,
          },
        ],
      },
    });

    recognizeDocumentPage.mockRejectedValue(
      new Error("Gemini service unavailable"),
    );

    await expect(
      processPDFDocument("/uploads/failed.pdf"),
    ).rejects.toThrow("Gemini service unavailable");

    expect(cleanupPDFExtraction).toHaveBeenCalledWith(
      temporaryDirectory,
    );
  });

  it("throws when a scanned page has no rendered image", async () => {
    extractPDF.mockResolvedValue({
      temporaryDirectory,
      result: {
        success: true,
        source_filename: "missing-image.pdf",
        page_count: 1,
        pages_requiring_ocr: 1,
        pages: [
          {
            page_number: 1,
            text: "",
            character_count: 0,
            requires_ocr: true,
            rendered_image_path: null,
            image_width: null,
            image_height: null,
          },
        ],
      },
    });

    await expect(
      processPDFDocument("/uploads/missing-image.pdf"),
    ).rejects.toThrow(
      DocumentProcessingServiceError,
    );

    expect(recognizeDocumentPage).not.toHaveBeenCalled();

    expect(cleanupPDFExtraction).toHaveBeenCalledWith(
      temporaryDirectory,
    );
  });

  it("does not swallow temporary-file cleanup errors", async () => {
    cleanupPDFExtraction.mockRejectedValue(
      new Error("Unable to remove temporary directory"),
    );

    await expect(
      processPDFDocument("/uploads/sample.pdf"),
    ).rejects.toThrow("Unable to remove temporary directory");
  });
});
