import { tool } from "@langchain/core/tools";
import { z } from "zod";
import pool from "../../../../config/db.js";
import { retrieveMemoriesWithGraph } from "../../orchestration/graphs/memory-retrieval.graph.js";
import { getDocumentPages, getDocumentExtractedFields } from "../../../documents/document.repository.js";

export function createMemoryTools(userId: string) {
  if (!userId) throw new Error("Authenticated userId is required.");

  const searchMemoriesTool = tool(
    async ({ query, limit }) => {
      const results = await retrieveMemoriesWithGraph({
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
          documentMatches: item.documentMatches.map((match) => ({
            pageNumber: match.pageNumber,
            content: match.content,
            startOffset: match.startOffset,
            endOffset: match.endOffset,
            similarity: match.similarity,
          })),
          audioMatches: item.audioMatches.map((match) => ({
            segmentIndex: match.segmentIndex,
            transcript: match.transcript,
            startSeconds: match.startSeconds,
            endSeconds: match.endSeconds,
            similarity: match.similarity,
          })),
          videoMatches: item.videoMatches.map((match) => ({
            sceneId: match.sceneId,
            sceneIndex: match.sceneIndex,
            description: match.description,
            startSeconds: match.startSeconds,
            endSeconds: match.endSeconds,
            frameStorageKey: match.frameStorageKey,
            similarity: match.similarity,
          })),
        })),
      );
    },
    {
      name: "search_memories",
      description:
        "Search the authenticated user's photos, documents, audio recordings, videos, and memories using natural language. Document results include matching page numbers and text excerpts. Audio results include matching transcript segments with start/end timestamps. Video results include matching scene descriptions with start/end timestamps and frame references. Use timestamps to identify where relevant content occurs in recordings.",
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

      const media = result.rows[0] as {
        mediaId: string;
        mimeType: string;
      };

      const isDocument = [
        "application/pdf",
        "image/jpeg",
        "image/png",
        "image/webp",
      ].includes(media.mimeType);

      if (media.mimeType.startsWith("audio/")) {
        const transcriptResult = await pool.query(
          `
          SELECT
            segment_index AS "segmentIndex",
            start_seconds AS "startSeconds",
            end_seconds AS "endSeconds",
            transcript_text AS transcript,
            speaker_label AS speaker
          FROM audio_transcript_segments
          WHERE media_file_id = $1 AND user_id = $2
          ORDER BY segment_index ASC
          `,
          [mediaId, userId],
        );

        return JSON.stringify({
          found: true,
          ...result.rows[0],
          transcriptSegments: transcriptResult.rows,
          transcriptSegmentCount: transcriptResult.rows.length,
        });
      }

      if (media.mimeType.startsWith("video/")) {
        const scenesResult = await pool.query(
          `
          SELECT
            scene_index AS "sceneIndex",
            start_seconds AS "startSeconds",
            end_seconds AS "endSeconds",
            description,
            frame_storage_key AS "frameStorageKey"
          FROM video_scenes
          WHERE media_file_id = $1 AND user_id = $2
          ORDER BY scene_index ASC
          `,
          [mediaId, userId],
        );

        return JSON.stringify({
          found: true,
          ...result.rows[0],
          scenes: scenesResult.rows,
          sceneCount: scenesResult.rows.length,
        });
      }

      if (!isDocument) {
        return JSON.stringify({
          found: true,
          ...result.rows[0],
        });
      }

      const [pages, fields] = await Promise.all([
        getDocumentPages({ mediaId, userId }),
        getDocumentExtractedFields({ mediaId, userId }),
      ]);

      return JSON.stringify({
        found: true,
        ...result.rows[0],
        pages: pages.map((page) => ({
          pageNumber: page.pageNumber,
          text: page.text,
          characterCount: page.characterCount,
          extractionMethod: page.extractionMethod,
        })),
        extractedFields: fields.map((field) => ({
          key: field.fieldKey,
          value: field.fieldValue,
          normalizedValue: field.normalizedValue,
          pageNumber: field.pageNumber,
          confidence: field.confidence,
          evidence: field.evidence,
        })),
      });
    },
    {
      name: "get_media_details",
      description:
        "Get metadata, extracted page text, and structured fields for a photo, document, audio recording, or video. Document details include page-level source references. Only retrieves content belonging to the authenticated user.",
      schema: z.object({
        mediaId: z.string().uuid(),
      }),
    },
  );

  return [searchMemoriesTool, getMediaDetailsTool];
}
