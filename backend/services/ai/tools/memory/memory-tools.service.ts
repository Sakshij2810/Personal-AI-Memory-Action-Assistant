import { tool } from "@langchain/core/tools";
import { z } from "zod";
import pool from "../../../../config/db.js";
import { hybridMemorySearch } from "../../rag/retrieval/hybrid/memory-search.service.js";

export function createMemoryTools(userId: string) {
  if (!userId) throw new Error("Authenticated userId is required.");

  const searchMemoriesTool = tool(
    async ({ query, limit }) => {
      const results = await hybridMemorySearch({
        userId,
        query,
        limit,
      });

      return JSON.stringify(
        results.map((item) => ({
          mediaId: item.mediaId,
          filename: item.filename,
          mimeType: item.mimeType,
          uploadedAt: item.uploadedAt,
          description: item.description,
          labels: item.labels,
          score: item.score,
        })),
      );
    },
    {
      name: "search_memories",
      description:
        "Search the authenticated user's personal photos and memories using natural language. Use this to find relevant memories.",
      schema: z.object({
        query: z.string().trim().min(1).max(2000),
        limit: z.number().int().min(1).max(10).default(5),
      }),
    },
  );

  const getMediaDetailsTool = tool(
    async ({ mediaId }) => {
      const result = await pool.query(
        `
        SELECT
          media.id AS "mediaId",
          media.filename,
          media.mime_type AS "mimeType",
          media.uploaded_at AS "uploadedAt",
          analysis.description,
          analysis.labels
        FROM media_files media
        LEFT JOIN media_analysis analysis
          ON analysis.media_file_id = media.id
        WHERE media.id = $1
          AND media.user_id = $2
        LIMIT 1
        `,
        [mediaId, userId],
      );

      if (!result.rows.length) {
        return JSON.stringify({
          found: false,
          message: "Memory not found.",
        });
      }

      return JSON.stringify({
        found: true,
        ...result.rows[0],
      });
    },
    {
      name: "get_media_details",
      description:
        "Get metadata and AI-generated description for one memory. Only retrieves memories belonging to the authenticated user.",
      schema: z.object({
        mediaId: z.string().uuid(),
      }),
    },
  );

  return [searchMemoriesTool, getMediaDetailsTool];
}
