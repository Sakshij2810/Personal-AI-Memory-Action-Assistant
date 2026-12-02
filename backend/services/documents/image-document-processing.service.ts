import { readFile } from "node:fs/promises";
import sharp from "sharp";

import { recognizeDocumentPage } from "../ai/documents/document-ocr.service.js";

export interface ProcessedImageDocument {
  pageCount: 1;
  pages: [{
    pageNumber: 1;
    text: string;
    characterCount: number;
    extractionMethod: "gemini_ocr";
  }];
  totalCharacterCount: number;
}

const MAX_IMAGE_PIXELS = 40_000_000;

export const processImageDocument = async (
  inputPath: string,
): Promise<ProcessedImageDocument> => {
  const imageBuffer = await readFile(inputPath);

  if (imageBuffer.length === 0) {
    throw new Error("Cannot process an empty image document.");
  }

  const metadata = await sharp(imageBuffer, {
    limitInputPixels: MAX_IMAGE_PIXELS,
  }).metadata();

  if (!metadata.format || !["jpeg", "png", "webp"].includes(metadata.format)) {
    throw new Error("Unsupported image document format.");
  }

  const normalizedImage = await sharp(imageBuffer, {
    limitInputPixels: MAX_IMAGE_PIXELS,
  })
    .rotate()
    .png()
    .toBuffer();

  const result = await recognizeDocumentPage({
    imageBuffer: normalizedImage,
    pageNumber: 1,
  });

  return {
    pageCount: 1,
    pages: [{
      pageNumber: 1,
      text: result.text,
      characterCount: result.characterCount,
      extractionMethod: "gemini_ocr",
    }],
    totalCharacterCount: result.characterCount,
  };
};
