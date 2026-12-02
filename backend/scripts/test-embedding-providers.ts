import pool from "../config/db.js";
import fs from "node:fs";
import path from "node:path";

import {
  generateEvaluationTextEmbedding,
  generateEvaluationQueryEmbedding,
  generateEvaluationImageEmbedding,
  type EvaluationProvider,
} from "../services/ai/providers/embedding-evaluation.providers.js";

const providers: EvaluationProvider[] = ["gemini", "voyage", "cohere"];

async function main() {
  try {
    const result = await pool.query(`
      SELECT
        m.storage_key,
        m.mime_type,
        a.description
      FROM media_files m
      INNER JOIN media_analysis a
        ON a.media_file_id = m.id
      WHERE a.status = 'completed'::analysis_status
      ORDER BY m.uploaded_at
      LIMIT 1;
    `);

    if (!result.rows.length) {
      throw new Error("No evaluation media found.");
    }

    const media = result.rows[0];
    const imagePath = path.resolve(
      process.cwd(),
      "UploadMediaLocalStorage",
      media.storage_key,
    );

    const image = fs.readFileSync(imagePath);

    for (const provider of providers) {
      console.log(`\n--- ${provider.toUpperCase()} ---`);

      try {
        const text = await generateEvaluationTextEmbedding(
          provider,
          media.description,
        );

        console.log("Text:", {
          model: text.model,
          dimensions: text.dimensions,
          latencyMs: Math.round(text.latencyMs),
          valid: text.values.length === text.dimensions,
        });

        const query = await generateEvaluationQueryEmbedding(
          provider,
          "Find the image containing a document or handwritten notes.",
        );

        console.log("Query:", {
          dimensions: query.dimensions,
          latencyMs: Math.round(query.latencyMs),
        });

        const imageEmbedding = await generateEvaluationImageEmbedding(
          provider,
          image,
          media.mime_type,
        );

        console.log("Image:", {
          dimensions: imageEmbedding.dimensions,
          latencyMs: Math.round(imageEmbedding.latencyMs),
          valid: imageEmbedding.values.length === imageEmbedding.dimensions,
        });
      } catch (error) {
        console.error(
          `${provider} FAILED:`,
          error instanceof Error ? error.message : error,
        );
      }
    }
  } finally {
    await pool.end();
  }
}

main().catch(console.error);
