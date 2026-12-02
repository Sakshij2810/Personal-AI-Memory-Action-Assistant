import type { Request, Response } from "express";
import {
  listConversations,
  getConversationMessages,
  conversationBelongsToUser,
} from "../services/ai/conversations/memory-conversation.service.js";

export async function getMemoryConversations(req: Request, res: Response) {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ success: false });

  try {
    const conversations = await listConversations(userId);
    return res.json({ success: true, conversations });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false });
  }
}

export async function getMemoryConversationMessages(
  req: Request,
  res: Response,
) {
  const userId = req.user?.id;
  const conversationId = String(req.params.conversationId ?? "");

  if (!userId) return res.status(401).json({ success: false });
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      conversationId,
    )
  ) {
    return res
      .status(400)
      .json({ success: false, message: "Invalid conversation ID." });
  }

  try {
    if (!(await conversationBelongsToUser(userId, conversationId))) {
      return res
        .status(404)
        .json({ success: false, message: "Conversation not found." });
    }

    const messages = await getConversationMessages(userId, conversationId);
    return res.json({ success: true, messages });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ success: false });
  }
}
