import { GoogleGenAI } from "@google/genai";
import { env } from "../../../lib/env.js";

export const gemini = new GoogleGenAI({
  apiKey: env.GEMINI_API_KEY,
  httpOptions: {
    timeout: 60_000,
    retryOptions: {
      attempts: 1,
    },
  },
});
