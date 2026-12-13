import type { Request, Response } from "express";
import { createGeminiLiveToken } from "../services/ai/voice/gemini-live-token.service.js";

export async function createVoiceSessionToken(
  req: Request,
  res: Response,
) {
  if (!req.user?.id) {
    return res.status(401).json({
      success: false,
      message: "Authentication required.",
    });
  }

  try {
    const voice = req.body?.voice === "female" ? "female" : "male";
    const session = await createGeminiLiveToken(voice);

    return res.status(200).json({
      success: true,
      session,
    });
  } catch (error) {
    console.error("Failed to create Gemini Live session token:", error);

    return res.status(503).json({
      success: false,
      message: "Voice service is temporarily unavailable.",
    });
  }
}
