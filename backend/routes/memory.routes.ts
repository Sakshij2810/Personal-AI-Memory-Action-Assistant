import express from "express";
import {
  answerMemory,
  searchMemories,
} from "../controllers/memory.controller.js";

const memoryRouter = express.Router();

memoryRouter.post("/search", searchMemories);
memoryRouter.post("/ask", answerMemory);

export default memoryRouter;
