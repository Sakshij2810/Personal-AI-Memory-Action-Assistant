import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../services/ai/embedding.service.js", () => ({
  generateQueryEmbedding: vi.fn(),
}));

vi.mock("../services/ai/embedding.repository.js", () => ({
  searchMemoriesByVector: vi.fn(),
}));

import { generateQueryEmbedding } from "../services/ai/embedding.service.js";
import { searchMemoriesByVector } from "../services/ai/embedding.repository.js";
import { semanticMemorySearch } from "../services/ai/memory-search.service.js";

const mockEmbedding = {
  values: Array(768).fill(0.1),
  contentHash: "a".repeat(64),
  model: "gemini-embedding-2",
  provider: "gemini" as const,
  dimensions: 768 as const,
};

describe("Semantic memory search service", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("generates a query embedding and searches user memories", async () => {
    vi.mocked(generateQueryEmbedding).mockResolvedValue(mockEmbedding);
    vi.mocked(searchMemoriesByVector).mockResolvedValue([]);

    await semanticMemorySearch({
      userId: "user-123",
      query: "Where did I celebrate my birthday?",
      limit: 5,
      minSimilarity: 0.6,
    });

    expect(generateQueryEmbedding).toHaveBeenCalledWith(
      "Where did I celebrate my birthday?",
    );

    expect(searchMemoriesByVector).toHaveBeenCalledWith({
      userId: "user-123",
      embedding: mockEmbedding.values,
      limit: 5,
      minSimilarity: 0.6,
    });
  });

  it("trims the query before embedding generation", async () => {
    vi.mocked(generateQueryEmbedding).mockResolvedValue(mockEmbedding);
    vi.mocked(searchMemoriesByVector).mockResolvedValue([]);

    await semanticMemorySearch({
      userId: "user-123",
      query: "  birthday photos  ",
    });

    expect(generateQueryEmbedding).toHaveBeenCalledWith("birthday photos");
  });

  it("rejects empty queries", async () => {
    await expect(
      semanticMemorySearch({
        userId: "user-123",
        query: "   ",
      }),
    ).rejects.toThrow("Search query cannot be empty.");

    expect(generateQueryEmbedding).not.toHaveBeenCalled();
  });

  it("rejects missing user IDs", async () => {
    await expect(
      semanticMemorySearch({
        userId: "",
        query: "birthday",
      }),
    ).rejects.toThrow("userId is required");

    expect(generateQueryEmbedding).not.toHaveBeenCalled();
  });

  it("propagates embedding generation errors", async () => {
    vi.mocked(generateQueryEmbedding).mockRejectedValue(
      new Error("Embedding provider unavailable"),
    );

    await expect(
      semanticMemorySearch({
        userId: "user-123",
        query: "birthday",
      }),
    ).rejects.toThrow("Embedding provider unavailable");
  });
});
