import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
}));

vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    authTokens = {
      create: mocks.create,
    };
  },
  Modality: {
    AUDIO: "AUDIO",
  },
  Type: {
    OBJECT: "OBJECT",
    STRING: "STRING",
  },
}));

import {
  createGeminiLiveToken,
  GEMINI_LIVE_MODEL,
} from "../services/ai/voice/gemini-live-token.service.js";

describe("Gemini Live token service", () => {
  beforeEach(() => {
    mocks.create.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("creates a single-use token with constrained audio-only Live configuration", async () => {
    mocks.create.mockResolvedValue({
      name: "ephemeral-test-token",
      expireTime: "2026-12-04T01:00:00.000Z",
      newSessionExpireTime: "2026-12-04T00:42:00.000Z",
    });

    const before = Date.now();
    const result = await createGeminiLiveToken();
    const after = Date.now();

    expect(result).toMatchObject({
      token: "ephemeral-test-token",
      model: GEMINI_LIVE_MODEL,
    });

    const [{ config }] = mocks.create.mock.calls[0];

    expect(config.uses).toBe(1);
    expect(Date.parse(config.newSessionExpireTime)).toBeGreaterThanOrEqual(
      before + 60_000,
    );
    expect(Date.parse(config.newSessionExpireTime)).toBeLessThanOrEqual(
      after + 60_000,
    );
    expect(Date.parse(config.expireTime)).toBeGreaterThanOrEqual(
      before + 30 * 60_000,
    );
    expect(Date.parse(config.expireTime)).toBeLessThanOrEqual(
      after + 30 * 60_000,
    );

    expect(config.liveConnectConstraints.model).toBe(GEMINI_LIVE_MODEL);
    expect(config.liveConnectConstraints.config.responseModalities).toEqual([
      "AUDIO",
    ]);
    expect(config.liveConnectConstraints.config.inputAudioTranscription).toEqual(
      {},
    );
    expect(config.liveConnectConstraints.config.outputAudioTranscription).toEqual(
      {},
    );

    const systemInstruction = String(
      config.liveConnectConstraints.config.systemInstruction,
    ).replace(/\s+/g, " ");

    expect(systemInstruction).toContain(
      "speak one short, natural acknowledgement aloud",
    );
    expect(systemInstruction).toContain(
      "Tailor the acknowledgement to the user's actual question",
    );
    expect(systemInstruction).toContain(
      "using the same Gemini Live voice",
    );
    expect(systemInstruction).toContain(
      "Do not repeat a fixed acknowledgement",
    );

    const declarations =
      config.liveConnectConstraints.config.tools[0].functionDeclarations;

    expect(declarations).toHaveLength(1);
    expect(declarations[0].name).toBe("search_memosphere_memory");
    expect(declarations[0].parameters.required).toEqual(["query"]);
    // Avoid SDK-generated invalid field masks for Live API token setup.
    expect(config.lockAdditionalFields).toBeUndefined();
});

  it("rejects a provider response without a token name", async () => {
    mocks.create.mockResolvedValue({
      expireTime: "2026-12-04T01:00:00.000Z",
    });

    await expect(createGeminiLiveToken()).rejects.toThrow(
      "Gemini did not return an ephemeral Live API token.",
    );
  });

  it("propagates provider errors", async () => {
    mocks.create.mockRejectedValue(new Error("Provider unavailable"));

    await expect(createGeminiLiveToken()).rejects.toThrow(
      "Provider unavailable",
    );
  });
});
