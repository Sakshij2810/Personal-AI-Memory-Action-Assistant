import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  send: vi.fn(),
  uploadDone: vi.fn(),
}));

vi.mock("@aws-sdk/client-s3", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@aws-sdk/client-s3")>();

  return {
    ...actual,
    S3Client: class {
      send = mocks.send;
    },
  };
});

vi.mock("@aws-sdk/lib-storage", () => ({
  Upload: class {
    constructor() {}
    done = mocks.uploadDone;
  },
}));

vi.mock("../lib/env.js", () => ({
  env: {
    AWS_REGION: "ap-southeast-2",
    AWS_S3_BUCKET: "memosphereai-test-bucket",
    AWS_ACCESS_KEY_ID: "test-access-key",
    AWS_SECRET_ACCESS_KEY: "test-secret-key",
  },
}));

import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
} from "@aws-sdk/client-s3";
import { S3StorageAdapter } from "../services/storage/s3-storage.adapter.js";

const adapter = new S3StorageAdapter();

let fixtureDirectory: string;
let sourcePath: string;

describe("S3StorageAdapter", () => {
  beforeEach(async () => {
    mocks.send.mockReset();
    mocks.uploadDone.mockReset();
    mocks.uploadDone.mockResolvedValue({});
    mocks.send.mockResolvedValue({});
    
    fixtureDirectory = await fs.mkdtemp(
      path.join(os.tmpdir(), "memosphere-s3-test-"),
    );

    sourcePath = path.join(fixtureDirectory, "source.txt");
    await fs.writeFile(sourcePath, "MemoSphereAI S3 test");
  });

  afterEach(async () => {
    await fs.rm(fixtureDirectory, { recursive: true, force: true });
  });

  it("uploads a file using multipart upload", async () => {
    await adapter.putFile({
      area: "originals",
      key: "user-1/file.txt",
      sourcePath,
      contentType: "text/plain",
    });

    expect(mocks.uploadDone).toHaveBeenCalledOnce();
  });

  it("downloads a file as a buffer", async () => {
    mocks.send.mockResolvedValueOnce({
      Body: Readable.from([Buffer.from("downloaded content")]),
    });

    const result = await adapter.getFile("originals", "user-1/file.txt");

    expect(result.toString()).toBe("downloaded content");

    const command = mocks.send.mock.calls[0][0];
    expect(command).toBeInstanceOf(GetObjectCommand);
    expect(command.input).toMatchObject({
      Bucket: expect.any(String),
      Key: "originals/user-1/file.txt",
    });
  });

  it("requests a byte range when streaming", async () => {
    mocks.send.mockResolvedValueOnce({
      Body: Readable.from([Buffer.from("partial")]),
    });

    const stream = await adapter.getReadStream(
      "originals",
      "user-1/file.txt",
      { start: 10, end: 20 },
    );

    expect(stream).toBeInstanceOf(Readable);

    const command = mocks.send.mock.calls[0][0];
    expect(command).toBeInstanceOf(GetObjectCommand);
    expect(command.input.Range).toBe("bytes=10-20");
  });

  it("rejects invalid byte ranges", async () => {
    await expect(
      adapter.getReadStream("originals", "file.txt", { start: -1 }),
    ).rejects.toThrow("Invalid byte range.");

    await expect(
      adapter.getReadStream("originals", "file.txt", {
        start: 10,
        end: 5,
      }),
    ).rejects.toThrow("Invalid byte range.");

    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("deletes an individual object", async () => {
    await adapter.deleteFile("originals", "user-1/file.txt");

    const command = mocks.send.mock.calls[0][0];

    expect(command).toBeInstanceOf(DeleteObjectCommand);
    expect(command.input.Key).toBe("originals/user-1/file.txt");
  });

  it("deletes objects using paginated prefix listing", async () => {
    mocks.send
      .mockResolvedValueOnce({
        Contents: [{ Key: "originals/user-1/a.txt" }],
        IsTruncated: true,
        NextContinuationToken: "next-page",
      })
      .mockResolvedValueOnce({ Errors: [] })
      .mockResolvedValueOnce({
        Contents: [{ Key: "originals/user-1/b.txt" }],
        IsTruncated: false,
      })
      .mockResolvedValueOnce({ Errors: [] });

    await adapter.deletePrefix("originals", "user-1");

    expect(mocks.send).toHaveBeenCalledTimes(4);

    expect(mocks.send.mock.calls[0][0]).toBeInstanceOf(
      ListObjectsV2Command,
    );
    expect(mocks.send.mock.calls[2][0].input.ContinuationToken).toBe(
      "next-page",
    );

    expect(mocks.send.mock.calls[1][0]).toBeInstanceOf(
      DeleteObjectsCommand,
    );
    expect(mocks.send.mock.calls[3][0]).toBeInstanceOf(
      DeleteObjectsCommand,
    );
  });

  it("throws when batch deletion reports errors", async () => {
    mocks.send
      .mockResolvedValueOnce({
        Contents: [{ Key: "originals/user-1/a.txt" }],
        IsTruncated: false,
      })
      .mockResolvedValueOnce({
        Errors: [{ Key: "originals/user-1/a.txt", Code: "AccessDenied" }],
      });

    await expect(
      adapter.deletePrefix("originals", "user-1"),
    ).rejects.toThrow("S3 failed to delete 1 object(s)");
  });

  it("returns false when an object does not exist", async () => {
    const notFound = Object.assign(new Error("Not found"), {
      name: "NotFound",
      $metadata: { httpStatusCode: 404 },
    });

    mocks.send.mockRejectedValueOnce(notFound);

    await expect(
      adapter.fileExists("originals", "missing.txt"),
    ).resolves.toBe(false);

    expect(mocks.send.mock.calls[0][0]).toBeInstanceOf(HeadObjectCommand);
  });

  it("propagates unexpected existence-check errors", async () => {
    mocks.send.mockRejectedValueOnce(new Error("Access denied"));

    await expect(
      adapter.fileExists("originals", "private.txt"),
    ).rejects.toThrow("Access denied");
  });

  it("downloads to a temporary file and cleans it up", async () => {
    mocks.send.mockResolvedValueOnce({
      Body: Readable.from([Buffer.from("temporary content")]),
    });

    let temporaryPath = "";

    const result = await adapter.withLocalFile(
      "originals",
      "user-1/file.txt",
      async (filePath) => {
        temporaryPath = filePath;
        return fs.readFile(filePath, "utf8");
      },
    );

    expect(result).toBe("temporary content");
    expect(temporaryPath).not.toBe("");

    await expect(fs.access(temporaryPath)).rejects.toThrow();
  });

  it("cleans up the temporary file when the callback fails", async () => {
    mocks.send.mockResolvedValueOnce({
      Body: Readable.from([Buffer.from("temporary content")]),
    });

    let temporaryPath = "";

    await expect(
      adapter.withLocalFile(
        "originals",
        "user-1/file.txt",
        async (filePath) => {
          temporaryPath = filePath;
          throw new Error("Processing failed");
        },
      ),
    ).rejects.toThrow("Processing failed");

    await expect(fs.access(temporaryPath)).rejects.toThrow();
  });

  it("rejects unsafe storage keys", async () => {
    await expect(
      adapter.getFile("originals", "../outside.txt"),
    ).rejects.toThrow("Invalid storage key.");

    await expect(
      adapter.getFile("originals", "nested/../../outside.txt"),
    ).rejects.toThrow("Invalid storage key.");

    expect(mocks.send).not.toHaveBeenCalled();
  });
});
