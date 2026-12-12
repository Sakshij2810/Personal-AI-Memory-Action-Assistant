import { beforeEach, describe, expect, it, vi } from "vitest";

const { invokeMock } = vi.hoisted(() => ({
  invokeMock: vi.fn(),
}));

vi.mock("@langchain/google-genai", () => ({
  ChatGoogleGenerativeAI: class {
    withStructuredOutput() {
      return { invoke: invokeMock };
    }
  },
}));

import { extractQueryIntent } from "../services/ai/orchestration/nodes/query-intent.service.js";

describe("extractQueryIntent", () => {
  beforeEach(() => {
    invokeMock.mockReset();
  });

  it("returns a normalized structured intent", async () => {
    invokeMock.mockResolvedValue({
      searchQuery: " photos of Ruchika ",
      fromDate: "",
      toDate: "",
      mimeType: "image/jpeg",
      filename: "",
    });

    await expect(extractQueryIntent("Give me all photos of Ruchika")).resolves.toEqual({
      searchQuery: "photos of Ruchika",
      fromDate: null,
      toDate: null,
      mimeType: "image/jpeg",
      filename: null,
    });
  });

  it("falls back to the original query when structured output parsing fails", async () => {
    invokeMock.mockRejectedValue(
      new Error("Unexpected end of JSON input"),
    );

    await expect(extractQueryIntent("Give me all photos of Ruchika")).resolves.toEqual({
      searchQuery: "Give me all photos of Ruchika",
      fromDate: null,
      toDate: null,
      mimeType: null,
      filename: null,
    });
  });

  it("falls back when structured output is incomplete", async () => {
    invokeMock.mockResolvedValue({
      searchQuery: "photos of Ruchika",
    });

    await expect(extractQueryIntent("Give me all photos of Ruchika")).resolves.toEqual({
      searchQuery: "Give me all photos of Ruchika",
      fromDate: null,
      toDate: null,
      mimeType: null,
      filename: null,
    });
  });

  it("rejects an empty query without invoking Gemini", async () => {
    await expect(extractQueryIntent("   ")).rejects.toThrow(
      "Query must contain between 1 and 2000 characters.",
    );

    expect(invokeMock).not.toHaveBeenCalled();
  });

  it("rejects queries longer than 2000 characters", async () => {
    await expect(extractQueryIntent("a".repeat(2001))).rejects.toThrow(
      "Query must contain between 1 and 2000 characters.",
    );

    expect(invokeMock).not.toHaveBeenCalled();
  });
});
