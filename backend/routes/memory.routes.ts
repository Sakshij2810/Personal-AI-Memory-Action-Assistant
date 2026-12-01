import express from "express";
import { searchMemories } from "../controllers/memory.controller.js";

const memoryRouter = express.Router();

memoryRouter.post("/search", searchMemories);

export default memoryRouter;
