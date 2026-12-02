import { beforeEach, describe, expect, it, vi } from "vitest";

const { generateContent } = vi.hoisted(() => ({
  generateContent: vi.fn(),
}));

vi.mock("../../services/ai/providers/gemini.client.js", () => ({
  gemini: { models: { generateContent } },
}));

import { extractDocumentFields } from "../../services/ai/documents/document-field-extraction.service.js";

describe("Document field extraction", () => {
  beforeEach(() => generateContent.mockReset());

  it("extracts fields with verified evidence and page references", async () => {
    generateContent.mockResolvedValue({
      text: JSON.stringify({
        documentType: "receipt",
        fields: [
          {
            key: "merchant",
            value: "Acme Store",
            normalizedValue: null,
            pageNumber: 1,
            confidence: 0.99,
            evidence: "Acme Store",
          },
          {
            key: "total_amount",
            value: "₹2,500",
            normalizedValue: "2500 INR",
            pageNumber: 1,
            confidence: 0.98,
            evidence: "Total: ₹2,500",
          },
          {
            key: "invented",
            value: "Not in source",
            pageNumber: 1,
            confidence: 0.99,
            evidence: "Not in source",
          },
          {
            key: "wrong_page",
            value: "₹2,500",
            pageNumber: 2,
            confidence: 0.99,
            evidence: "Total: ₹2,500",
          },
        ],
      }),
    });

    const result = await extractDocumentFields([
      { pageNumber: 1, text: "Acme Store\nTotal: ₹2,500" },
    ]);

    expect(result.documentType).toBe("receipt");
    expect(result.fields).toHaveLength(3);
    expect(result.fields[0].key).toBe("document_type");
    expect(result.fields[1].key).toBe("merchant");
    expect(result.fields[2]).toMatchObject({
      key: "total_amount",
      value: "₹2,500",
      pageNumber: 1,
      evidence: "Total: ₹2,500",
    });
  });

  it("returns no fields for pages without readable text", async () => {
    const result = await extractDocumentFields([
      { pageNumber: 1, text: "  " },
    ]);

    expect(result).toEqual({ documentType: "other", fields: [] });
    expect(generateContent).not.toHaveBeenCalled();
  });

  it("rejects invalid Gemini JSON", async () => {
    generateContent.mockResolvedValue({ text: "invalid json" });

    await expect(
      extractDocumentFields([{ pageNumber: 1, text: "Invoice 123" }]),
    ).rejects.toThrow("Gemini returned invalid document extraction JSON.");
  });

  it("rejects an invalid extraction schema", async () => {
    generateContent.mockResolvedValue({
      text: JSON.stringify({ documentType: "unknown", fields: [] }),
    });

    await expect(
      extractDocumentFields([{ pageNumber: 1, text: "Invoice 123" }]),
    ).rejects.toThrow();
  });
});
