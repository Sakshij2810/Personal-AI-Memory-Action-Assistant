import { z } from "zod";
import { env } from "../../../lib/env.js";
import { gemini } from "../providers/gemini.client.js";

const extractionSchema = z.object({
  documentType: z.enum([
    "receipt",
    "invoice",
    "ticket",
    "identity_document",
    "notes",
    "letter",
    "report",
    "form",
    "other",
  ]),
  fields: z.array(
    z.object({
      key: z.string().min(1).max(100),
      value: z.string().min(1).max(2000),
      normalizedValue: z.string().max(2000).nullable().optional(),
      pageNumber: z.number().int().positive(),
      confidence: z.number().min(0).max(1),
      evidence: z.string().min(1).max(1000),
    }),
  ).max(100),
});

export type ExtractedDocumentField = z.infer<
  typeof extractionSchema
>["fields"][number];

export interface DocumentFieldExtractionResult {
  documentType: string;
  fields: ExtractedDocumentField[];
}

export interface DocumentFieldExtractionPage {
  pageNumber: number;
  text: string;
}

const normalizeEvidence = (value: string) =>
  value.replace(/\s+/g, " ").trim().toLowerCase();

export async function extractDocumentFields(
  pages: DocumentFieldExtractionPage[],
): Promise<DocumentFieldExtractionResult> {
  if (!pages.length) {
    throw new Error("At least one page is required for field extraction.");
  }

  const usablePages = pages
    .filter((page) => page.text.trim().length > 0)
    .map((page) => ({
      pageNumber: page.pageNumber,
      text: page.text.slice(0, 20_000),
    }));

  if (!usablePages.length) {
    return { documentType: "other", fields: [] };
  }

  const sourceText = usablePages
    .map((page) => `--- PAGE ${page.pageNumber} ---\n${page.text}`)
    .join("\n\n")
    .slice(0, 60_000);

  const response = await gemini.models.generateContent({
    model: env.GEMINI_MODEL,
    contents: [{
      text: `
Extract useful structured information from this document.

Rules:
- Classify it as receipt, invoice, ticket, identity_document, notes,
  letter, report, form, or other.
- Extract only meaningful facts explicitly present in the source.
- Useful fields may include names, dates, amounts, currency, vendor,
  merchant, invoice number, receipt number, order number, ticket number,
  booking reference, address, phone, email, payment method, tax,
  subtotal, total, due date, departure, destination, and notes.
- Use concise snake_case field keys.
- Preserve the original value in "value".
- Use "normalizedValue" only when normalization is unambiguous.
- Every field must include its actual source page number.
- "evidence" must be an exact, short quote copied from that page.
- Never infer, guess, or invent missing information.
- Omit uncertain fields rather than guessing.
- Return an empty fields array when no useful fields are present.
- Return valid JSON only.

Required JSON shape:
{
  "documentType": "receipt",
  "fields": [
    {
      "key": "total_amount",
      "value": "₹2,500",
      "normalizedValue": "2500 INR",
      "pageNumber": 1,
      "confidence": 0.98,
      "evidence": "Total: ₹2,500"
    }
  ]
}

DOCUMENT TEXT:
${sourceText}
`,
    }],
    config: {
      responseMimeType: "application/json",
    },
  });

  if (!response.text) {
    throw new Error("Gemini returned an empty document extraction response.");
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(response.text);
  } catch {
    throw new Error("Gemini returned invalid document extraction JSON.");
  }

  const result = extractionSchema.parse(parsed);
  const pageText = new Map(
    usablePages.map((page) => [
      page.pageNumber,
      normalizeEvidence(page.text),
    ]),
  );

  const fields = result.fields.filter((field) => {
    const source = pageText.get(field.pageNumber);

    return (
      source !== undefined &&
      source.includes(normalizeEvidence(field.evidence))
    );
  });

  return {
    documentType: result.documentType,
    fields: [
      {
        key: "document_type",
        value: result.documentType,
        pageNumber: usablePages[0].pageNumber,
        confidence: 1,
        evidence: usablePages[0].text.slice(0, 200),
      },
      ...fields,
    ],
  };
}
