import { z } from "zod";
import { env } from "../../../lib/env.js";
import { gemini } from "../providers/gemini.client.js";

const ocrResponseSchema = z.object({
  text: z.string(),
});

export interface DocumentOCRInput {
  imageBuffer: Buffer;
  pageNumber: number;
}

export interface DocumentOCRResult {
  pageNumber: number;
  text: string;
  characterCount: number;
}

export const recognizeDocumentPage = async (
  input: DocumentOCRInput,
): Promise<DocumentOCRResult> => {
  if (input.imageBuffer.length === 0) {
    throw new Error("Cannot perform OCR on an empty page image.");
  }

  const response = await gemini.models.generateContent({
    model: env.GEMINI_MODEL,
    contents: [
      {
        inlineData: {
          mimeType: "image/png",
          data: input.imageBuffer.toString("base64"),
        },
      },
      {
        text: `
You are an OCR engine for a personal document memory application.

Transcribe all readable text from this document page.

Page number: ${input.pageNumber}

Requirements:
- Return the text exactly as it appears.
- Preserve paragraph breaks, line breaks, and reading order where possible.
- Preserve numbers, dates, currency amounts, names, addresses, and identifiers accurately.
- Include handwritten text when it is legible.
- Do not summarize, interpret, translate, or correct the content.
- Do not invent missing or illegible words.
- Represent an unreadable portion as [illegible] only when necessary.
- Return an empty string if no readable text is present.

Return valid JSON only:
{
  "text": "Transcribed page content"
}
`,
      },
    ],
    config: {
      responseMimeType: "application/json",
    },
  });

  if (!response.text) {
    throw new Error(
      `Gemini returned an empty OCR response for page ${input.pageNumber}.`,
    );
  }

  let parsed: unknown;

  try {
    parsed = JSON.parse(response.text);
  } catch {
    throw new Error(
      `Gemini returned invalid OCR JSON for page ${input.pageNumber}.`,
    );
  }

  const validated = ocrResponseSchema.parse(parsed);
  const text = validated.text.trim();

  return {
    pageNumber: input.pageNumber,
    text,
    characterCount: text.length,
  };
};
