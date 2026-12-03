import express from "express";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../services/ai/voice/gemini-live-token.service.js", () => ({
  createGeminiLiveToken: vi.fn(),
}));

import { createVoiceSessionToken } from "../controllers/voice.controller.js";
import { createGeminiLiveToken } from "../services/ai/voice/gemini-live-token.service.js";

const app = express();

app.use((req: any, _res, next) => {
  if (req.headers.authorization === "Bearer test-session") {
    req.user = { id: "user-123" };
  }
  next();
});

app.post("/voice/token", createVoiceSessionToken);

let server: ReturnType<typeof app.listen>;

const startServer = () => {
  server = app.listen(0);
  return `http://127.0.0.1:${(server.address() as any).port}/voice/token`;
};

const request = (url: string, authenticated = true) =>
  fetch(url, {
    method: "POST",
    headers: authenticated
      ? { Authorization: "Bearer test-session" }
      : {},
  });

afterEach(() => {
  server?.close();
  vi.clearAllMocks();
});

describe("Voice controller", () => {
  it("issues a Live token for an authenticated user", async () => {
    vi.mocked(createGeminiLiveToken).mockResolvedValue({
      token: "ephemeral-test-token",
      model: "gemini-3.8-live",
      expireTime: "2026-12-04T01:00:00.000Z",
      newSessionExpireTime: "2026-12-04T00:42:00.000Z",
    });

    const response = await request(startServer());

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      success: true,
      session: {
        token: "ephemeral-test-token",
        model: "gemini-3.8-live",
      },
    });
    expect(createGeminiLiveToken).toHaveBeenCalledOnce();
  });

  it("rejects unauthenticated requests", async () => {
    const response = await request(startServer(), false);

    expect(response.status).toBe(401);
    expect(createGeminiLiveToken).not.toHaveBeenCalled();
  });

  it("returns a safe service error when token creation fails", async () => {
    vi.mocked(createGeminiLiveToken).mockRejectedValue(
      new Error("Sensitive provider detail"),
    );

    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await request(startServer());

    expect(response.status).toBe(503);
    const body = await response.json();

    expect(body).toEqual({
      success: false,
      message: "Voice service is temporarily unavailable.",
    });
    expect(JSON.stringify(body)).not.toContain("Sensitive provider detail");

    consoleSpy.mockRestore();
  });
});
