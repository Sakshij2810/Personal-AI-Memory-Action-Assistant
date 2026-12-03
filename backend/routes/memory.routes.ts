import { createVoiceSessionToken } from "../controllers/voice.controller.js";
import express from "express";
import {
  answerMemory,
  searchMemories,
} from "../controllers/memory.controller.js";
import {
  getMemoryConversations,
  getMemoryConversationMessages,
} from "../controllers/memory-conversation.controller.js";

const memoryRouter = express.Router();

memoryRouter.get("/conversations", getMemoryConversations);
memoryRouter.get(
  "/conversations/:conversationId/messages",
  getMemoryConversationMessages,
);
memoryRouter.post("/search", searchMemories);
memoryRouter.post("/ask", answerMemory);
memoryRouter.post("/voice/token", createVoiceSessionToken);

export default memoryRouter;
