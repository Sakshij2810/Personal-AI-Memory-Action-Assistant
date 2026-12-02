import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";

const { recognizeDocumentPage } = vi.hoisted(() => ({
  recognizeDocumentPage: vi.fn(),
}));

vi.mock("../../services/ai/documents/document-ocr.service.js", () => ({
  recognizeDocumentPage,
}));

import { processImageDocument } from "../../services/documents/image-document-processing.service.js";

describe("Image document processing", () => {
  let temporaryDirectory: string | undefined;

  afterEach(async () => {
    vi.clearAllMocks();

    if (temporaryDirectory) {
      await rm(temporaryDirectory, { recursive: true, force: true });
      temporaryDirectory = undefined;
    }
  });

  const createImage = async (format: "jpeg" | "png" | "webp") => {
    temporaryDirectory = await mkdtemp(
      path.join(os.tmpdir(), "image-document-test-"),
    );

    const imagePath = path.join(temporaryDirectory, `document.${format}`);
    const image = sharp({
      create: {
        width: 100,
        height: 100,
        channels: 3,
        background: { r: 255, g: 255, b: 255 },
      },
    });

    await image.toFormat(format).toFile(imagePath);
    return imagePath;
  };

  it.each(["jpeg", "png", "webp"] as const)(
    "extracts text from a %s document image",
    async (format) => {
      const imagePath = await createImage(format);

      recognizeDocumentPage.mockResolvedValue({
        pageNumber: 1,
        text: "Invoice number: INV-1001",
        characterCount: 24,
      });

      const result = await processImageDocument(imagePath);

      expect(result).toMatchObject({
        pageCount: 1,
        totalCharacterCount: 24,
        pages: [{
          pageNumber: 1,
          text: "Invoice number: INV-1001",
          characterCount: 24,
          extractionMethod: "gemini_ocr",
        }],
      });

      expect(recognizeDocumentPage).toHaveBeenCalledTimes(1);
      expect(recognizeDocumentPage.mock.calls[0][0].pageNumber).toBe(1);
    },
  );

  it("rejects an empty image file", async () => {
    temporaryDirectory = await mkdtemp(
      path.join(os.tmpdir(), "image-document-test-"),
    );
    const imagePath = path.join(temporaryDirectory, "empty.png");
    await writeFile(imagePath, Buffer.alloc(0));

    await expect(processImageDocument(imagePath)).rejects.toThrow(
      "Cannot process an empty image document.",
    );

    expect(recognizeDocumentPage).not.toHaveBeenCalled();
  });

  it("rejects an unsupported image format", async () => {
    temporaryDirectory = await mkdtemp(
      path.join(os.tmpdir(), "image-document-test-"),
    );
    const imagePath = path.join(temporaryDirectory, "document.gif");
    await writeFile(imagePath, Buffer.from("not a supported image"));

    await expect(processImageDocument(imagePath)).rejects.toThrow();
    expect(recognizeDocumentPage).not.toHaveBeenCalled();
  });

  it("propagates OCR errors", async () => {
    const imagePath = await createImage("png");
    recognizeDocumentPage.mockRejectedValue(new Error("OCR unavailable"));

    await expect(processImageDocument(imagePath)).rejects.toThrow(
      "OCR unavailable",
    );
  });
});
