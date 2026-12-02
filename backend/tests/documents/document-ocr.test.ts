import { beforeEach, describe, expect, it, vi } from "vitest";

const { generateContent } = vi.hoisted(() => ({
  generateContent: vi.fn(),
}));

vi.mock("../../services/ai/providers/gemini.client.js", () => ({
  gemini: {
    models: {
      generateContent,
    },
  },
}));

import { recognizeDocumentPage } from "../../services/ai/documents/document-ocr.service.js";

describe("Document OCR service", () => {
  beforeEach(() => {
    generateContent.mockReset();
  });

  it("transcribes a page and preserves its page number", async () => {
    generateContent.mockResolvedValue({
      text: JSON.stringify({
        text: "INVOICE\nTotal: ₹2,500\nDate: 03/12/2026",
      }),
    });

    const result = await recognizeDocumentPage({
      imageBuffer: Buffer.from("fake-png-image"),
      pageNumber: 3,
    });

    expect(result).toEqual({
      pageNumber: 3,
      text: "INVOICE\nTotal: ₹2,500\nDate: 03/12/2026",
      characterCount: "INVOICE\nTotal: ₹2,500\nDate: 03/12/2026".length,
    });

    expect(generateContent).toHaveBeenCalledTimes(1);

    const request = generateContent.mock.calls[0][0];

    expect(request.contents[0].inlineData.mimeType).toBe("image/png");
    expect(request.contents[0].inlineData.data).toBe(
      Buffer.from("fake-png-image").toString("base64"),
    );
  });

  it("accepts an empty transcription when no text is readable", async () => {
    generateContent.mockResolvedValue({
      text: JSON.stringify({ text: "" }),
    });

    const result = await recognizeDocumentPage({
      imageBuffer: Buffer.from("fake-png-image"),
      pageNumber: 1,
    });

    expect(result.text).toBe("");
    expect(result.characterCount).toBe(0);
  });

  it("rejects an empty image", async () => {
    await expect(
      recognizeDocumentPage({
        imageBuffer: Buffer.alloc(0),
        pageNumber: 1,
      }),
    ).rejects.toThrow("Cannot perform OCR on an empty page image.");

    expect(generateContent).not.toHaveBeenCalled();
  });

  it("rejects an empty Gemini response", async () => {
    generateContent.mockResolvedValue({ text: undefined });

    await expect(
      recognizeDocumentPage({
        imageBuffer: Buffer.from("fake-png-image"),
        pageNumber: 2,
      }),
    ).rejects.toThrow("Gemini returned an empty OCR response for page 2.");
  });

  it("rejects invalid JSON", async () => {
    generateContent.mockResolvedValue({
      text: "not valid json",
    });

    await expect(
      recognizeDocumentPage({
        imageBuffer: Buffer.from("fake-png-image"),
        pageNumber: 4,
      }),
    ).rejects.toThrow("Gemini returned invalid OCR JSON for page 4.");
  });

  it("rejects an invalid response schema", async () => {
    generateContent.mockResolvedValue({
      text: JSON.stringify({ transcription: "Some text" }),
    });

    await expect(
      recognizeDocumentPage({
        imageBuffer: Buffer.from("fake-png-image"),
        pageNumber: 5,
      }),
    ).rejects.toThrow();
  });

  it("propagates Gemini API errors", async () => {
    generateContent.mockRejectedValue(new Error("Gemini service unavailable"));

    await expect(
      recognizeDocumentPage({
        imageBuffer: Buffer.from("fake-png-image"),
        pageNumber: 6,
      }),
    ).rejects.toThrow("Gemini service unavailable");
  });
});
