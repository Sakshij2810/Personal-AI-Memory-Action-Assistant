import { env } from "../../lib/env.js";
import {
  generateTextEmbedding,
  generateQueryEmbedding,
  generateImageEmbedding,
} from "../../services/ai/rag/embeddings/embedding.service.js";

export type EvaluationProvider = "gemini" | "voyage" | "cohere";

export interface EvaluationEmbedding {
  values: number[];
  provider: EvaluationProvider;
  model: string;
  dimensions: number;
  latencyMs: number;
}

const VOYAGE_MODEL = "voyage-multimodal-3.5";
const COHERE_MODEL = "embed-v5.0-pro";
const VOYAGE_DIMENSIONS = 1024;
const COHERE_DIMENSIONS = 1024;

function validateVector(
  values: unknown,
  dimensions: number,
  provider: string,
): number[] {
  if (
    !Array.isArray(values) ||
    values.length !== dimensions ||
    !values.every(
      (value) => typeof value === "number" && Number.isFinite(value),
    )
  ) {
    throw new Error(
      `${provider}: expected ${dimensions} finite embedding values.`,
    );
  }

  return values as number[];
}

function imageDataUrl(image: Buffer, mimeType: string): string {
  const supported = ["image/png", "image/jpeg", "image/webp", "image/gif"];

  if (!supported.includes(mimeType)) {
    throw new Error(`Unsupported evaluation image type: ${mimeType}`);
  }

  if (!image.length) {
    throw new Error("Cannot embed an empty image.");
  }

  return `data:${mimeType};base64,${image.toString("base64")}`;
}

async function postJson(
  url: string,
  apiKey: string,
  body: unknown,
): Promise<Record<string, any>> {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });

  if (!response.ok) {
    const errorBody = await response.text();

    throw new Error(
      `Embedding provider returned ${response.status}: ${errorBody.slice(0, 1000)}`,
    );
  }

  return (await response.json()) as Record<string, any>;
}

async function voyageEmbedding(
  content: string | Buffer,
  mimeType?: string,
  inputType: "query" | "document" = "document",
): Promise<EvaluationEmbedding> {
  if (!env.VOYAGE_API_KEY) {
    throw new Error("VOYAGE_API_KEY is not configured.");
  }

  const contentPart =
    typeof content === "string"
      ? { type: "text", text: content }
      : {
          type: "image_base64",
          image_base64: imageDataUrl(content, mimeType ?? ""),
        };

  const startedAt = performance.now();

  const response = await postJson(
    "https://api.voyageai.com/v1/multimodalembeddings",
    env.VOYAGE_API_KEY,
    {
      inputs: [{ content: [contentPart] }],
      model: VOYAGE_MODEL,
      input_type: inputType,
      truncation: true,
    },
  );

  const values = response.data?.[0]?.embedding;

  return {
    values: validateVector(values, VOYAGE_DIMENSIONS, "Voyage"),
    provider: "voyage",
    model: VOYAGE_MODEL,
    dimensions: VOYAGE_DIMENSIONS,
    latencyMs: performance.now() - startedAt,
  };
}

async function cohereEmbedding(
  content: string | Buffer,
  mimeType?: string,
  inputType: "search_query" | "search_document" = "search_document",
): Promise<EvaluationEmbedding> {
  if (!env.COHERE_API_KEY) {
    throw new Error("COHERE_API_KEY is not configured.");
  }

  const startedAt = performance.now();

  const body =
    typeof content === "string"
      ? {
          model: COHERE_MODEL,
          texts: [content],
          input_type: inputType,
          output_dimension: COHERE_DIMENSIONS,
          embedding_types: ["float"],
        }
      : {
          model: COHERE_MODEL,
          images: [imageDataUrl(content, mimeType ?? "")],
          input_type: "image",
          output_dimension: COHERE_DIMENSIONS,
          embedding_types: ["float"],
        };

  const response = await postJson(
    "https://api.cohere.com/v2/embed",
    env.COHERE_API_KEY,
    body,
  );

  const values = response.embeddings?.float?.[0];

  return {
    values: validateVector(values, COHERE_DIMENSIONS, "Cohere"),
    provider: "cohere",
    model: COHERE_MODEL,
    dimensions: COHERE_DIMENSIONS,
    latencyMs: performance.now() - startedAt,
  };
}

export async function generateEvaluationTextEmbedding(
  provider: EvaluationProvider,
  text: string,
): Promise<EvaluationEmbedding> {
  const normalized = text.trim();

  if (!normalized) {
    throw new Error("Evaluation text cannot be empty.");
  }

  if (provider === "gemini") {
    const startedAt = performance.now();
    const result = await generateTextEmbedding(normalized);

    return {
      values: result.values,
      provider,
      model: result.model,
      dimensions: result.dimensions,
      latencyMs: performance.now() - startedAt,
    };
  }

  if (provider === "voyage") {
    return voyageEmbedding(normalized, undefined, "document");
  }

  return cohereEmbedding(normalized, undefined, "search_document");
}

export async function generateEvaluationQueryEmbedding(
  provider: EvaluationProvider,
  query: string,
): Promise<EvaluationEmbedding> {
  const normalized = query.trim();

  if (!normalized) {
    throw new Error("Evaluation query cannot be empty.");
  }

  if (provider === "gemini") {
    const startedAt = performance.now();
    const result = await generateQueryEmbedding(normalized);

    return {
      values: result.values,
      provider,
      model: result.model,
      dimensions: result.dimensions,
      latencyMs: performance.now() - startedAt,
    };
  }

  if (provider === "voyage") {
    return voyageEmbedding(normalized, undefined, "query");
  }

  return cohereEmbedding(normalized, undefined, "search_query");
}

export async function generateEvaluationImageEmbedding(
  provider: EvaluationProvider,
  image: Buffer,
  mimeType: string,
): Promise<EvaluationEmbedding> {
  if (provider === "gemini") {
    const startedAt = performance.now();
    const result = await generateImageEmbedding(image, mimeType);

    return {
      values: result.values,
      provider,
      model: result.model,
      dimensions: result.dimensions,
      latencyMs: performance.now() - startedAt,
    };
  }

  if (provider === "voyage") {
    return voyageEmbedding(image, mimeType, "document");
  }

  return cohereEmbedding(image, mimeType, "search_document");
}
