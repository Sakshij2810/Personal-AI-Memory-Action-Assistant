import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { LocalStorageAdapter } from "../services/storage/local-storage.adapter.js";

const adapter = new LocalStorageAdapter();

let fixtureDirectory: string;
let sourcePath: string;
let storageKey: string;

describe("LocalStorageAdapter", () => {
  beforeAll(async () => {
    fixtureDirectory = await fs.mkdtemp(
      path.join(os.tmpdir(), "memosphere-storage-test-"),
    );

    sourcePath = path.join(fixtureDirectory, "source.txt");
    storageKey = `storage-adapter-test/${Date.now()}/sample.txt`;

    await fs.writeFile(sourcePath, "MemoSphereAI storage test");
  });

  afterAll(async () => {
    await adapter.deletePrefix("originals", "storage-adapter-test");
    await fs.rm(fixtureDirectory, { recursive: true, force: true });
  });

  it("uploads and retrieves a file", async () => {
    await adapter.putFile({
      area: "originals",
      key: storageKey,
      sourcePath,
      contentType: "text/plain",
    });

    const content = await adapter.getFile("originals", storageKey);

    expect(content.toString()).toBe("MemoSphereAI storage test");
  });

  it("creates nested directories automatically", async () => {
    expect(await adapter.fileExists("originals", storageKey)).toBe(true);
  });

  it("reads a requested byte range", async () => {
    const stream = await adapter.getReadStream("originals", storageKey, {
      start: 0,
      end: 9,
    });

    const chunks: Buffer[] = [];

    for await (const chunk of stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }

    expect(Buffer.concat(chunks).toString()).toBe("MemoSphere");
  });

  it("rejects invalid byte ranges", async () => {
    await expect(
      adapter.getReadStream("originals", storageKey, {
        start: -1,
      }),
    ).rejects.toThrow("Invalid byte range.");

    await expect(
      adapter.getReadStream("originals", storageKey, {
        start: 10,
        end: 5,
      }),
    ).rejects.toThrow("Invalid byte range.");
  });

  it("lists stored files with their actual sizes", async () => {
    const result = await adapter.listFiles(
      "originals",
      "storage-adapter-test",
    );

    const stored = result.find((item) => item.key === storageKey);

    expect(stored).toBeDefined();
    expect(stored?.sizeBytes).toBe(
      Buffer.byteLength("MemoSphereAI storage test"),
    );
    expect(stored?.lastModified).toBeInstanceOf(Date);
  });

  it("matches directory prefix boundaries consistently with S3", async () => {
    const siblingKey = `storage-adapter-testing/${path.posix.basename(storageKey)}`;

    await adapter.putFile({
      area: "originals",
      key: siblingKey,
      sourcePath,
    });

    try {
      const result = await adapter.listFiles(
        "originals",
        "storage-adapter-test/",
      );

      expect(result.some((item) => item.key === storageKey)).toBe(true);
      expect(result.some((item) => item.key === siblingKey)).toBe(false);
    } finally {
      await adapter.deleteFile("originals", siblingKey);
    }
  });

  it("returns an empty inventory for a missing prefix", async () => {
    await expect(
      adapter.listFiles("originals", "missing-inventory-prefix"),
    ).resolves.toEqual([]);
  });

  it("checks whether a file exists", async () => {
    expect(await adapter.fileExists("originals", storageKey)).toBe(true);
    expect(
      await adapter.fileExists("originals", `${storageKey}.missing`),
    ).toBe(false);
  });

  it("provides the stored path to withLocalFile", async () => {
    const result = await adapter.withLocalFile(
      "originals",
      storageKey,
      async (filePath) => {
        return fs.readFile(filePath, "utf8");
      },
    );

    expect(result).toBe("MemoSphereAI storage test");
  });

  it("deletes an individual file", async () => {
    const key = `${path.posix.dirname(storageKey)}/delete-me.txt`;

    await adapter.putFile({
      area: "originals",
      key,
      sourcePath,
    });

    await adapter.deleteFile("originals", key);

    expect(await adapter.fileExists("originals", key)).toBe(false);
  });

  it("deletes a prefix recursively", async () => {
    const prefix = `${path.posix.dirname(storageKey)}/prefix-test`;

    await adapter.putFile({
      area: "originals",
      key: `${prefix}/nested/file.txt`,
      sourcePath,
    });

    await adapter.deletePrefix("originals", prefix);

    expect(
      await adapter.fileExists(
        "originals",
        `${prefix}/nested/file.txt`,
      ),
    ).toBe(false);
  });

  it("rejects path traversal and invalid storage areas", async () => {
    await expect(
      adapter.getFile("originals", "../outside.txt"),
    ).rejects.toThrow("Invalid storage key.");

    await expect(
      adapter.getFile("originals", "nested/../../outside.txt"),
    ).rejects.toThrow("Invalid storage key.");

    await expect(
      adapter.getFile("originals", "/absolute.txt"),
    ).rejects.toThrow("Invalid storage key.");

    await expect(
      adapter.getFile("invalid" as "originals", "file.txt"),
    ).rejects.toThrow("Invalid storage area.");
  });

  it("deletes an entire storage area when the prefix is empty", async () => {
    const key = `storage-area-delete-test/${Date.now()}/file.txt`;

    await adapter.putFile({
      area: "video-frames",
      key,
      sourcePath,
    });

    await adapter.deletePrefix("video-frames", "");

    expect(await adapter.fileExists("video-frames", key)).toBe(false);
  });
});
