import pool from "../config/db.js";
import { generateQueryEmbedding } from "../services/ai/rag/embeddings/embedding.service.js";
import {
  searchMemoriesByVector,
  searchMemoriesByKeyword,
} from "../services/ai/rag/vector-store/embedding.repository.js";
import {
  reciprocalRankFusion,
  type HybridMemorySearchResult,
} from "../services/ai/rag/retrieval/hybrid/memory-search.service.js";
import { rerankMemories } from "../services/ai/rag/reranking/memory-reranker.service.js";
import { retrievalEvaluationDataset } from "../tests/fixtures/memory-retrieval-dataset.js";

const K = 5;
const CANDIDATE_LIMIT = 50;

type RankedResult = { mediaId: string };

function deduplicateSemanticResults<
  T extends {
    mediaId: string;
    similarity: number;
  },
>(results: T[]): T[] {
  const best = new Map<string, T>();

  for (const result of results) {
    const existing = best.get(result.mediaId);

    if (!existing || result.similarity > existing.similarity) {
      best.set(result.mediaId, result);
    }
  }

  return [...best.values()].sort((a, b) => b.similarity - a.similarity);
}

function calculateMetrics(results: RankedResult[], relevantIds: string[]) {
  const relevant = new Set(relevantIds);
  const topK = results.slice(0, K);

  const hits = topK.filter((item) => relevant.has(item.mediaId)).length;

  const firstRelevantRank = results.findIndex((item) =>
    relevant.has(item.mediaId),
  );

  const dcg = topK.reduce(
    (score, item, index) =>
      score + (relevant.has(item.mediaId) ? 1 / Math.log2(index + 2) : 0),
    0,
  );

  const idealHits = Math.min(relevant.size, K);

  const idcg = Array.from(
    { length: idealHits },
    (_, index) => 1 / Math.log2(index + 2),
  ).reduce((sum, value) => sum + value, 0);

  return {
    precisionAt5: hits / K,
    recallAt5: hits / relevant.size,
    mrr: firstRelevantRank === -1 ? 0 : 1 / (firstRelevantRank + 1),
    ndcgAt5: idcg === 0 ? 0 : dcg / idcg,
  };
}

function averageMetrics(values: ReturnType<typeof calculateMetrics>[]) {
  const count = values.length;

  return {
    precisionAt5: values.reduce((s, x) => s + x.precisionAt5, 0) / count,
    recallAt5: values.reduce((s, x) => s + x.recallAt5, 0) / count,
    mrr: values.reduce((s, x) => s + x.mrr, 0) / count,
    ndcgAt5: values.reduce((s, x) => s + x.ndcgAt5, 0) / count,
  };
}

async function main() {
  const users = await pool.query<{ user_id: string }>(
    `SELECT DISTINCT user_id FROM media_files LIMIT 2`,
  );

  if (users.rows.length !== 1) {
    throw new Error(
      `Expected exactly one evaluation user; found ${users.rows.length}.`,
    );
  }

  const userId = users.rows[0].user_id;

  const methods = ["semantic", "keyword", "rrf", "reranked"] as const;

  const evaluations: Record<string, ReturnType<typeof calculateMetrics>[]> =
    Object.fromEntries(methods.map((method) => [method, []]));

  const perQuery: Array<Record<string, unknown>> = [];

  for (let index = 0; index < retrievalEvaluationDataset.length; index++) {
    const testCase = retrievalEvaluationDataset[index];

    if (index > 0) {
      await new Promise((resolve) => setTimeout(resolve, 4100));
    }

    const queryEmbedding = await generateQueryEmbedding(testCase.query);

    const [rawSemantic, keyword] = await Promise.all([
      searchMemoriesByVector({
        userId,
        embedding: queryEmbedding.values,
        limit: CANDIDATE_LIMIT,
        minSimilarity: 0.35,
      }),
      searchMemoriesByKeyword({
        userId,
        query: testCase.query,
        limit: CANDIDATE_LIMIT,
      }),
    ]);

    const semantic = deduplicateSemanticResults(rawSemantic);

    const rrf = reciprocalRankFusion(semantic, keyword, []);

    const reranked = rerankMemories(rrf);

    const rankings: Record<string, RankedResult[]> = {
      semantic,
      keyword,
      rrf,
      reranked,
    };

    const queryMetrics: Record<string, unknown> = {
      query: testCase.query,
      relevantCount: testCase.relevantMediaIds.length,
      semanticDuplicatesRemoved: rawSemantic.length - semantic.length,
    };

    for (const method of methods) {
      const metrics = calculateMetrics(
        rankings[method],
        testCase.relevantMediaIds,
      );

      evaluations[method].push(metrics);
      queryMetrics[method] = metrics;
    }

    perQuery.push(queryMetrics);

    console.log(
      `Evaluated ${index + 1}/${retrievalEvaluationDataset.length}: ${testCase.query}`,
    );
  }

  console.log("\n========== PER-QUERY METRICS ==========");
  console.log(JSON.stringify(perQuery, null, 2));

  console.log("\n========== AGGREGATE METRICS ==========");
  console.table(
    methods.map((method) => ({
      method,
      ...averageMetrics(evaluations[method]),
    })),
  );
}

main()
  .catch((error) => {
    console.error("Evaluation failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
