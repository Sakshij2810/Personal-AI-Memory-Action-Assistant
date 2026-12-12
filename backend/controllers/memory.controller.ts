import type { Request, Response } from "express";
import { retrieveMemoriesWithGraph } from "../services/ai/orchestration/graphs/memory-retrieval.graph.js";
import { PersonQueryAmbiguityError } from "../services/faces/person-query-resolver.service.js";
import { answerMemoryQuestion } from "../services/ai/rag/generation/memory-answer.service.js";
import {
  saveConversationTurn,
  getConversationMessages,
  conversationBelongsToUser,
} from "../services/ai/conversations/memory-conversation.service.js";

function validateInput(body: any) {
  const { query, limit, minSimilarity, fromDate, toDate, mimeType, filename } =
    body ?? {};

  if (typeof query !== "string" || !query.trim()) {
    return { error: "A non-empty query is required." };
  }

  if (query.length > 2000) {
    return { error: "Query cannot exceed 2000 characters." };
  }

  if (
    limit !== undefined &&
    (!Number.isInteger(limit) || limit < 1 || limit > 50)
  ) {
    return { error: "Limit must be an integer between 1 and 50." };
  }

  if (
    minSimilarity !== undefined &&
    (typeof minSimilarity !== "number" ||
      !Number.isFinite(minSimilarity) ||
      minSimilarity < -1 ||
      minSimilarity > 1)
  ) {
    return { error: "minSimilarity must be between -1 and 1." };
  }

  for (const [field, value] of Object.entries({
    fromDate,
    toDate,
    mimeType,
    filename,
  })) {
    if (value !== undefined && (typeof value !== "string" || !value.trim())) {
      return { error: `${field} must be a non-empty string.` };
    }
  }

  if (
    (fromDate && Number.isNaN(Date.parse(fromDate))) ||
    (toDate && Number.isNaN(Date.parse(toDate)))
  ) {
    return { error: "Date filters must be valid dates." };
  }

  return {
    input: {
      query: query.trim(),
      limit,
      minSimilarity,
      fromDate: fromDate ? new Date(fromDate) : undefined,
      toDate: toDate ? new Date(toDate) : undefined,
      mimeType,
      filename,
    },
  };
}

export const searchMemories = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const validation = validateInput(req.body);

    if (validation.error) {
      return res.status(400).json({
        success: false,
        message: validation.error,
      });
    }

    const results = await retrieveMemoriesWithGraph({
      userId,
      ...validation.input!,
    });

    return res.status(200).json({
      success: true,
      query: validation.input!.query,
      count: results.length,
      results,
    });
  } catch (error) {
    if (error instanceof PersonQueryAmbiguityError) {
      return res.status(409).json({
        success: false,
        code: "AMBIGUOUS_PERSON",
        message: "More than one person matches this request. Please specify a name.",
        personNames: error.personNames,
      });
    }

    console.error("Memory search error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to search memories.",
    });
  }
};

export const answerMemory = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.id;

    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const validation = validateInput(req.body);
    if (validation.error) {
      return res
        .status(400)
        .json({ success: false, message: validation.error });
    }

    const conversationId = req.body?.conversationId ?? null;

    if (
      conversationId !== null &&
      (typeof conversationId !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          conversationId,
        ))
    ) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid conversation ID." });
    }

    if (
      conversationId &&
      !(await conversationBelongsToUser(userId, conversationId))
    ) {
      return res
        .status(404)
        .json({ success: false, message: "Conversation not found." });
    }

    const history = conversationId
      ? await getConversationMessages(userId, conversationId)
      : [];

    const result = await answerMemoryQuestion({
      userId,
      ...validation.input!,
      conversationHistory: history.map(({ role, content }) => ({
        role,
        content,
      })),
    });

    const savedConversationId = await saveConversationTurn(
      userId,
      conversationId,
      validation.input!.query,
      result,
    );

    return res.status(200).json({
      success: true,
      query: validation.input!.query,
      conversationId: savedConversationId,
      ...result,
    });
  } catch (error) {
    if (error instanceof PersonQueryAmbiguityError) {
      return res.status(409).json({
        success: false,
        code: "AMBIGUOUS_PERSON",
        message: "More than one person matches this request. Please specify a name.",
        personNames: error.personNames,
      });
    }

    console.error("Memory answer error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to answer memory question.",
    });
  }
};
