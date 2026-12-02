import pool from "../config/db.js";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { env } from "../lib/env.js";
import {
  generateEvaluationTextEmbedding,
  generateEvaluationQueryEmbedding,
  generateEvaluationImageEmbedding,
  type EvaluationProvider,
} from "../services/ai/providers/embedding-evaluation.providers.js";
import { retrievalEvaluationDataset } from "../tests/fixtures/memory-retrieval-dataset.js";

const providers: EvaluationProvider[] = ["gemini", "voyage", "cohere"];
const CACHE_DIR = path.resolve(".evaluation-cache");
const OUTPUT_DIR = path.resolve(".evaluation-cache");
const K = 5;
const DELAY_MS = 1100;

type Vector = number[];

interface MediaRow {
  id: string;
  storage_key: string;
  mime_type: string;
  description: string;
}

const delay = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));

function hash(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

function cosineSimilarity(a: Vector, b: Vector): number {
  if (a.length !== b.length) {
    throw new Error(`Embedding dimension mismatch: ${a.length} vs ${b.length}`);
  }

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

  if (!normA || !normB) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function calculateMetrics(rankedIds: string[], relevantIds: string[]) {
  const relevant = new Set(relevantIds);
  const top = rankedIds.slice(0, K);
  const hits = top.filter((id) => relevant.has(id)).length;
  const firstRelevant = rankedIds.findIndex((id) => relevant.has(id));

  const dcg = top.reduce(
    (sum, id, index) =>
      sum + (relevant.has(id) ? 1 / Math.log2(index + 2) : 0),
    0,
  );

  const idealCount = Math.min(relevant.size, K);
  const idcg = Array.from(
    { length: idealCount },
    (_, index) => 1 / Math.log2(index + 2),
  ).reduce((sum, value) => sum + value, 0);

  return {
    precisionAt5: hits / K,
    recallAt5: relevant.size ? hits / relevant.size : 0,
    mrr: firstRelevant < 0 ? 0 : 1 / (firstRelevant + 1),
    ndcgAt5: idcg ? dcg / idcg : 0,
  };
}

function averageMetrics(
  values: ReturnType<typeof calculateMetrics>[],
) {
  const count = values.length;

  return {
    precisionAt5: values.reduce((sum, x) => sum + x.precisionAt5, 0) / count,
    recallAt5: values.reduce((sum, x) => sum + x.recallAt5, 0) / count,
    mrr: values.reduce((sum, x) => sum + x.mrr, 0) / count,
    ndcgAt5: values.reduce((sum, x) => sum + x.ndcgAt5, 0) / count,
  };
}

async function loadCache(file: string): Promise<Record<string, Vector>> {
  try {
    return JSON.parse(await fs.promises.readFile(file, "utf8"));
  } catch {
    return {};
  }
}

async function saveCache(
  file: string,
  cache: Record<string, Vector>,
): Promise<void> {
  await fs.promises.writeFile(file, JSON.stringify(cache));
}

async function main() {
  await fs.promises.mkdir(CACHE_DIR, { recursive: true });

  const mediaIds = [
    ...new Set(retrievalEvaluationDataset.flatMap((item) => item.relevantMediaIds)),
  ];

  const result = await pool.query<MediaRow>(
    `
    SELECT
      m.id,
      m.storage_key,
      m.mime_type,
      a.description
    FROM media_files m
    INNER JOIN media_analysis a
      ON a.media_file_id = m.id
    WHERE m.id = ANY($1::uuid[])
      AND a.status = 'completed'::analysis_status
      AND NULLIF(BTRIM(a.description), '') IS NOT NULL
    ORDER BY m.uploaded_at
    `,
    [mediaIds],
  );

  const media = result.rows;

  if (media.length !== mediaIds.length) {
    const found = new Set(media.map((item) => item.id));
    const missing = mediaIds.filter((id) => !found.has(id));
    throw new Error(
      `Dataset integrity failed. Missing ${missing.length} media records: ${missing.join(", ")}`,
    );
  }

  const distinctUsers = await pool.query(
    `SELECT COUNT(DISTINCT user_id)::int AS count
     FROM media_files
     WHERE id = ANY($1::uuid[])`,
    [mediaIds],
  );

  if (distinctUsers.rows[0].count !== 1) {
    throw new Error("Evaluation dataset must belong to exactly one user.");
  }

  const storageRoot = path.resolve(
    env.MEDIA_STORAGE_DIR || "UploadMediaLocalStorage",
  );

  const mediaFiles = media.map((item) => {
    const filePath = path.resolve(storageRoot, item.storage_key);

    if (!filePath.startsWith(storageRoot + path.sep)) {
      throw new Error(`Invalid storage path for media ${item.id}`);
    }

    if (!fs.existsSync(filePath)) {
      throw new Error(`Missing media file: ${item.id}`);
    }

    return { ...item, filePath };
  });

  console.log(`Dataset: ${retrievalEvaluationDataset.length} queries`);
  console.log(`Relevant media: ${mediaFiles.length}`);
  console.log(`Providers: ${providers.join(", ")}`);
  console.log("Evaluation: text-to-image and text-to-description retrieval\n");

  const summaries: Array<Record<string, unknown>> = [];

  for (const provider of providers) {
    console.log(`\n========== ${provider.toUpperCase()} ==========`);

    const cacheFile = path.join(CACHE_DIR, `${provider}-vectors.json`);
    const cache = await loadCache(cacheFile);
    let requestCount = 0;

    const embed = async (
      key: string,
      generate: () => Promise<{ values: number[]; latencyMs: number }>,
    ): Promise<Vector> => {
      if (cache[key]) return cache[key];

      if (requestCount > 0) await delay(DELAY_MS);

      const result = await generate();
      cache[key] = result.values;
      requestCount++;

      await saveCache(cacheFile, cache);

      console.log(
        `  Embedded ${key.slice(0, 42)} (${result.values.length}d, ${Math.round(result.latencyMs)}ms)`,
      );

      return result.values;
    };

    try {
      const imageVectors = new Map<string, Vector>();
      const textVectors = new Map<string, Vector>();
      const queryVectors = new Map<string, Vector>();

      for (const item of mediaFiles) {
        const imageBuffer = await fs.promises.readFile(item.filePath);
        const imageHash = hash(imageBuffer);
        const descriptionHash = hash(item.description);

        imageVectors.set(
          item.id,
          await embed(`image:${imageHash}`, () =>
            generateEvaluationImageEmbedding(
              provider,
              imageBuffer,
              item.mime_type,
            ),
          ),
        );

        textVectors.set(
          item.id,
          await embed(`text:${descriptionHash}`, () =>
            generateEvaluationTextEmbedding(provider, item.description),
          ),
        );
      }

      for (const testCase of retrievalEvaluationDataset) {
        queryVectors.set(
          testCase.query,
          await embed(`query:${hash(testCase.query)}`, () =>
            generateEvaluationQueryEmbedding(provider, testCase.query),
          ),
        );
      }

      const modes = {
        "text-to-image": imageVectors,
        "text-to-description": textVectors,
      };

      for (const [mode, documentVectors] of Object.entries(modes)) {
        const perQuery = retrievalEvaluationDataset.map((testCase) => {
          const queryVector = queryVectors.get(testCase.query)!;

          const ranked = mediaFiles
            .map((item) => ({
              mediaId: item.id,
              similarity: cosineSimilarity(
                queryVector,
                documentVectors.get(item.id)!,
              ),
            }))
            .sort((a, b) => b.similarity - a.similarity);

          const metrics = calculateMetrics(
            ranked.map((item) => item.mediaId),
            testCase.relevantMediaIds,
          );

          return {
            query: testCase.query,
            relevantCount: testCase.relevantMediaIds.length,
            topResults: ranked.slice(0, K).map((item) => ({
              mediaId: item.mediaId,
              similarity: Number(item.similarity.toFixed(5)),
              relevant: testCase.relevantMediaIds.includes(item.mediaId),
            })),
            ...metrics,
          };
        });

        const aggregate = averageMetrics(perQuery);

        console.log(`\n${mode}`);
        console.table([
          {
            provider,
            model:
              provider === "gemini"
                ? "gemini-embedding-2"
                : provider === "voyage"
                  ? "voyage-multimodal-3.5"
                  : "embed-v5.0-pro",
            queries: perQuery.length,
            ...aggregate,
          },
        ]);

        const output = {
          provider,
          mode,
          mediaCount: mediaFiles.length,
          queryCount: perQuery.length,
          aggregate,
          perQuery,
          evaluatedAt: new Date().toISOString(),
        };

        const outputFile = path.join(
          OUTPUT_DIR,
          `${provider}-${mode}.json`,
        );

        await fs.promises.writeFile(
          outputFile,
          JSON.stringify(output, null, 2),
        );

        summaries.push({
          provider,
          mode,
          ...aggregate,
        });
      }

      console.log(`\nProvider completed. New API requests: ${requestCount}`);
    } catch (error) {
      console.error(
        `${provider} evaluation failed:`,
        error instanceof Error ? error.message : error,
      );
    }
  }

  console.log("\n========== COMPARATIVE SUMMARY ==========");
  console.table(summaries);

  await fs.promises.writeFile(
    path.join(OUTPUT_DIR, "embedding-provider-summary.json"),
    JSON.stringify(summaries, null, 2),
  );

  if (!summaries.length) {
    throw new Error("No provider completed evaluation.");
  }
}

main()
  .catch((error) => {
    console.error("Evaluation failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
