import { describe, expect, it } from "vitest";
import { chunkDocumentPages } from "../../services/documents/document-chunking.service.js";

describe("Document chunking", () => {
  it("splits long pages into overlapping chunks", () => {
    const text = Array.from({ length: 100 }, (_, i) => `word${i}`).join(" ");
    const chunks = chunkDocumentPages(
      [{ pageNumber: 1, text }],
      { maxCharacters: 250, overlapCharacters: 40 },
    );

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0].chunkIndex).toBe(0);
    expect(chunks[1].chunkIndex).toBe(1);
    expect(chunks.every((chunk) => chunk.pageNumber === 1)).toBe(true);
    expect(chunks.every((chunk) => chunk.content.length <= 250)).toBe(true);
    const firstChunkWords = new Set(chunks[0].content.split(/\s+/));
    expect(
      chunks[1].content.split(/\s+/).some((word) => firstChunkWords.has(word)),
    ).toBe(true);
  });

  it("preserves page boundaries and skips empty pages", () => {
    const chunks = chunkDocumentPages([
      { pageNumber: 1, text: "First page text." },
      { pageNumber: 2, text: "   " },
      { pageNumber: 3, text: "Third page text." },
    ]);

    expect(chunks).toHaveLength(2);
    expect(chunks.map((chunk) => chunk.pageNumber)).toEqual([1, 3]);
    expect(chunks.map((chunk) => chunk.chunkIndex)).toEqual([0, 1]);
  });

  it("rejects invalid options", () => {
    expect(() =>
      chunkDocumentPages([{ pageNumber: 1, text: "text" }], {
        maxCharacters: 100,
      }),
    ).toThrow("Invalid document chunking options.");
  });

  it("rejects duplicate or invalid page numbers", () => {
    expect(() =>
      chunkDocumentPages([
        { pageNumber: 1, text: "One" },
        { pageNumber: 1, text: "Duplicate" },
      ]),
    ).toThrow("unique positive integers");
  });

  it("returns no chunks for empty pages", () => {
    expect(
      chunkDocumentPages([{ pageNumber: 1, text: " " }]),
    ).toEqual([]);
  });
});
