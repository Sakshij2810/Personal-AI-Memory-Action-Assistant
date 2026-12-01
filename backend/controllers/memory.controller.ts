import type { Request, Response } from "express";
import { hybridMemorySearch } from "../services/ai/memory-search.service.js";

export const searchMemories = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
    }

    const {
      query,
      limit,
      minSimilarity,
      fromDate,
      toDate,
      mimeType,
      filename,
    } = req.body ?? {};

    if (typeof query !== "string" || !query.trim()) {
      return res.status(400).json({
        success: false,
        message: "A non-empty search query is required.",
      });
    }

    if (query.length > 2000) {
      return res.status(400).json({
        success: false,
        message: "Search query cannot exceed 2000 characters.",
      });
    }

    if (
      limit !== undefined &&
      (!Number.isInteger(limit) || limit < 1 || limit > 50)
    ) {
      return res.status(400).json({
        success: false,
        message: "Limit must be an integer between 1 and 50.",
      });
    }

    if (
      minSimilarity !== undefined &&
      (typeof minSimilarity !== "number" ||
        !Number.isFinite(minSimilarity) ||
        minSimilarity < -1 ||
        minSimilarity > 1)
    ) {
      return res.status(400).json({
        success: false,
        message: "minSimilarity must be between -1 and 1.",
      });
    }

    for (const [field, value] of Object.entries({
      fromDate,
      toDate,
      mimeType,
      filename,
    })) {
      if (value !== undefined && (typeof value !== "string" || !value.trim())) {
        return res.status(400).json({
          success: false,
          message: `${field} must be a non-empty string.`,
        });
      }
    }

    const results = await hybridMemorySearch({
      userId,
      query: query.trim(),
      limit,
      minSimilarity,
      fromDate,
      toDate,
      mimeType,
      filename,
    });

    return res.status(200).json({
      success: true,
      query: query.trim(),
      count: results.length,
      results,
    });
  } catch (error) {
    console.error("Memory search error:", error);

    return res.status(500).json({
      success: false,
      message: "Failed to search memories.",
    });
  }
};
