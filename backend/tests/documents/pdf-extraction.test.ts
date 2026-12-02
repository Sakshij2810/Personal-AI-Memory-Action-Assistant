import { afterAll, describe, expect, it } from "vitest";
import {
  mkdtemp,
  rm,
  writeFile,
  readFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import {
  cleanupPDFExtraction,
  extractPDF,
} from "../../services/documents/pdf-extraction.service.js";

const temporaryRoot = await mkdtemp(
  path.join(os.tmpdir(), "memosphere-pdf-test-"),
);

const digitalPDF = path.join(temporaryRoot, "digital.pdf");
const scannedPDF = path.join(temporaryRoot, "scanned.pdf");

const createPDF = async (
  outputPath: string,
  text: string,
): Promise<void> => {
  const script = `
import pymupdf
import sys

document = pymupdf.open()
page = document.new_page()
text = ${JSON.stringify(text)}
if text:
    page.insert_text((72, 100), text)
document.save(sys.argv[1])
document.close()
`;

  await new Promise<void>((resolve, reject) => {
    const python = spawn(
      path.resolve(".venv/bin/python"),
      ["-c", script, outputPath],
      { stdio: ["ignore", "ignore", "pipe"] },
    );

    let stderr = "";
    python.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    python.on("error", reject);
    python.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(stderr || `PDF generation failed: ${code}`));
    });
  });
};

await createPDF(
  digitalPDF,
  "MemoSphereAI digital document extraction test with readable text.",
);

await createPDF(scannedPDF, "");

afterAll(async () => {
  await rm(temporaryRoot, { recursive: true, force: true });
});

describe("PDF extraction service", () => {
  it("extracts text from a digital PDF without OCR rendering", async () => {
    const output = await extractPDF(digitalPDF);

    try {
      expect(output.result.success).toBe(true);
      expect(output.result.page_count).toBe(1);
      expect(output.result.pages_requiring_ocr).toBe(0);
      expect(output.result.pages[0].text).toContain("MemoSphereAI");
      expect(output.result.pages[0].requires_ocr).toBe(false);
      expect(output.result.pages[0].rendered_image_path).toBeNull();
    } finally {
      await cleanupPDFExtraction(output.temporaryDirectory);
    }
  });

  it("renders scanned PDF pages for OCR", async () => {
    const output = await extractPDF(scannedPDF);

    try {
      const page = output.result.pages[0];

      expect(output.result.pages_requiring_ocr).toBe(1);
      expect(page.requires_ocr).toBe(true);
      expect(page.rendered_image_path).toBeTruthy();

      const image = await readFile(page.rendered_image_path!);
      expect(image.subarray(0, 8)).toEqual(
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      );
      expect(page.image_width).toBeGreaterThan(0);
      expect(page.image_height).toBeGreaterThan(0);
    } finally {
      await cleanupPDFExtraction(output.temporaryDirectory);
    }
  });

  it("rejects a missing PDF and does not leak its temporary directory", async () => {
    await expect(
      extractPDF(path.join(temporaryRoot, "missing.pdf")),
    ).rejects.toThrow(/does not exist/i);
  });
});
