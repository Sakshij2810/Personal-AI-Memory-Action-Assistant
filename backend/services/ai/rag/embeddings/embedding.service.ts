// services/ai/embedding.service.ts

import { createHash } from "node:crypto";
import { GoogleGenAI } from "@google/genai";
import { env } from "../../../../lib/env.js";

const MODEL = "gemini-embedding-2";
const DIMENSIONS = 768;

const gemini = new GoogleGenAI({
  apiKey: env.GEMINI_API_KEY,
  httpOptions: {
    timeout: 60_000,
    retryOptions: { attempts: 1 },
  },
});

export interface GeneratedEmbedding {
  values: number[];
  contentHash: string;
  model: string;
  provider: "gemini";
  dimensions: 768;
}

function validateEmbedding(values: number[] | undefined): number[] {
  if (
    !values ||
    values.length !== DIMENSIONS ||
    !values.every(Number.isFinite)
  ) {
    throw new Error(`Invalid embedding. Expected ${DIMENSIONS} finite values.`);
  }

  return values;
}

function hashContent(content: Buffer | string): string {
  return createHash("sha256").update(content).digest("hex");
}

export async function generateTextEmbedding(
  content: string,
): Promise<GeneratedEmbedding> {
  const normalizedContent = content.trim();

  if (!normalizedContent) {
    throw new Error("Cannot generate an embedding from empty text.");
  }

  const response = await gemini.models.embedContent({
    model: MODEL,
    contents: normalizedContent,
    config: {
      taskType: "RETRIEVAL_DOCUMENT",
      outputDimensionality: DIMENSIONS,
    },
  });

  return {
    values: validateEmbedding(response.embeddings?.[0]?.values),
    contentHash: hashContent(normalizedContent),
    model: MODEL,
    provider: "gemini",
    dimensions: DIMENSIONS,
  };
}

export async function generateQueryEmbedding(
  query: string,
): Promise<GeneratedEmbedding> {
  const normalizedQuery = query.trim();

  if (!normalizedQuery) {
    throw new Error("Cannot generate an embedding from an empty query.");
  }

  const response = await gemini.models.embedContent({
    model: MODEL,
    contents: normalizedQuery,
    config: {
      taskType: "RETRIEVAL_QUERY",
      outputDimensionality: DIMENSIONS,
    },
  });

  return {
    values: validateEmbedding(response.embeddings?.[0]?.values),
    contentHash: hashContent(normalizedQuery),
    model: MODEL,
    provider: "gemini",
    dimensions: DIMENSIONS,
  };
}

export async function generateImageEmbedding(
  image: Buffer,
  mimeType: string,
): Promise<GeneratedEmbedding> {
  if (!image.length) {
    throw new Error("Cannot generate an embedding from an empty image.");
  }

  const response = await gemini.models.embedContent({
    model: MODEL,
    contents: [
      {
        inlineData: {
          mimeType,
          data: image.toString("base64"),
        },
      },
    ],
    config: {
      outputDimensionality: DIMENSIONS,
    },
  });

  return {
    values: validateEmbedding(response.embeddings?.[0]?.values),
    contentHash: hashContent(image),
    model: MODEL,
    provider: "gemini",
    dimensions: DIMENSIONS,
  };
}
