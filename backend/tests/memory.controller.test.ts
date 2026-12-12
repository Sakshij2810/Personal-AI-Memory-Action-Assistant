import express from "express";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../services/ai/orchestration/graphs/memory-retrieval.graph.js", () => ({
  retrieveMemoriesWithGraph: vi.fn(),
}));

import { retrieveMemoriesWithGraph } from "../services/ai/orchestration/graphs/memory-retrieval.graph.js";
import { searchMemories } from "../controllers/memory.controller.js";
import { PersonQueryAmbiguityError } from "../services/faces/person-query-resolver.service.js";

const app = express();
app.use(express.json());

app.use((req: any, _res, next) => {
  req.user = { id: "user-123" };
  next();
});

app.post("/search", searchMemories);

let server: ReturnType<typeof app.listen>;

const request = (body: unknown) =>
  fetch(`http://127.0.0.1:${(server.address() as any).port}/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

afterEach(() => {
  server?.close();
  vi.clearAllMocks();
});

describe("Memory search controller", () => {
  it("searches using the authenticated user's ID", async () => {
    vi.mocked(retrieveMemoriesWithGraph).mockResolvedValue([]);

    server = app.listen(0);

    const response = await request({
      query: "birthday photos",
      userId: "attacker-user",
      limit: 5,
    });

    expect(response.status).toBe(200);
    expect(retrieveMemoriesWithGraph).toHaveBeenCalledWith({
      userId: "user-123",
      query: "birthday photos",
      limit: 5,
      minSimilarity: undefined,
      fromDate: undefined,
      toDate: undefined,
      mimeType: undefined,
      filename: undefined,
    });

    expect(await response.json()).toMatchObject({
      success: true,
      count: 0,
      results: [],
    });
  });

  it("rejects an empty query", async () => {
    server = app.listen(0);
    const response = await request({ query: "   " });

    expect(response.status).toBe(400);
    expect(retrieveMemoriesWithGraph).not.toHaveBeenCalled();
  });

  it("rejects queries longer than 2000 characters", async () => {
    server = app.listen(0);
    const response = await request({ query: "a".repeat(2001) });

    expect(response.status).toBe(400);
    expect(retrieveMemoriesWithGraph).not.toHaveBeenCalled();
  });

  it("rejects invalid limits", async () => {
    server = app.listen(0);
    const response = await request({ query: "birthday", limit: 100 });

    expect(response.status).toBe(400);
    expect(retrieveMemoriesWithGraph).not.toHaveBeenCalled();
  });

  it("rejects invalid similarity thresholds", async () => {
    server = app.listen(0);
    const response = await request({
      query: "birthday",
      minSimilarity: 2,
    });

    expect(response.status).toBe(400);
    expect(retrieveMemoriesWithGraph).not.toHaveBeenCalled();
  });

  it("rejects invalid structured filters", async () => {
    server = app.listen(0);
    const response = await request({
      query: "birthday",
      mimeType: 123,
    });

    expect(response.status).toBe(400);
    expect(retrieveMemoriesWithGraph).not.toHaveBeenCalled();
  });

  it("returns a clarification response when a person mention is ambiguous", async () => {
    vi.mocked(retrieveMemoriesWithGraph).mockRejectedValue(
      new PersonQueryAmbiguityError(["Aarati Jadhav", "Sunita Jadhav"]),
    );

    server = app.listen(0);
    const response = await request({ query: "Show me photos of my mom" });

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      success: false,
      code: "AMBIGUOUS_PERSON",
      personNames: ["Aarati Jadhav", "Sunita Jadhav"],
    });
  });

  it("returns 500 when hybrid search fails", async () => {
    vi.mocked(retrieveMemoriesWithGraph).mockRejectedValue(
      new Error("Embedding provider unavailable"),
    );

    server = app.listen(0);
    const response = await request({ query: "birthday" });

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({
      success: false,
      message: "Failed to search memories.",
    });
  });
});
