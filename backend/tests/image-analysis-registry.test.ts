import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  getImageAnalysisProvider,
  registerImageAnalysisProvider,
} from "../services/ai/image-analysis/registry.js";

import type { ImageAnalysisProvider } from "../services/ai/image-analysis/types.js";

describe("Image analysis provider registry", () => {
  const createProvider = (): ImageAnalysisProvider => ({
    analyzeImage: vi.fn(),
  });

  beforeEach(() => {
    // Each test uses a unique module registry to avoid shared singleton state.
    vi.resetModules();
  });

  it("allows registering the same provider instance more than once", async () => {
    const registry = await import(
      "../services/ai/image-analysis/registry.js"
    );
    const provider = createProvider();

    registry.registerImageAnalysisProvider("gemini", provider);
    expect(() =>
      registry.registerImageAnalysisProvider("gemini", provider),
    ).not.toThrow();

    expect(registry.getImageAnalysisProvider("gemini")).toBe(provider);
  });

  it("rejects a different implementation for an already registered name", async () => {
    const registry = await import(
      "../services/ai/image-analysis/registry.js"
    );

    registry.registerImageAnalysisProvider("gemini", createProvider());

    expect(() =>
      registry.registerImageAnalysisProvider("gemini", createProvider()),
    ).toThrow(/already registered with a different implementation/);
  });

  it("throws when retrieving an unregistered provider", async () => {
    const registry = await import(
      "../services/ai/image-analysis/registry.js"
    );

    expect(() => registry.getImageAnalysisProvider("gemini")).toThrow(
      'Provider "gemini" is not registered.',
    );
  });
});
