import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  putFile: vi.fn(),
  deleteFile: vi.fn(),
  getMediaStorage: vi.fn(),
}));

vi.mock("../services/storage/storage.service.js", () => ({
  getMediaStorage: mocks.getMediaStorage,
}));

import {
  cleanupStagedFiles,
  storeStagedFiles,
} from "../services/storage/upload-staging.service.js";

describe("upload staging service", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mocks.getMediaStorage.mockReturnValue({
      putFile: mocks.putFile,
      deleteFile: mocks.deleteFile,
    });

    mocks.putFile.mockResolvedValue(undefined);
    mocks.deleteFile.mockResolvedValue(undefined);
  });

  it("stores all staged files with their original keys and MIME types", async () => {
    const files = [
      {
        path: "/tmp/first.jpg",
        filename: "first.jpg",
        originalname: "first.jpg",
        mimetype: "image/jpeg",
        size: 100,
      },
      {
        path: "/tmp/second.png",
        filename: "second.png",
        originalname: "second.png",
        mimetype: "image/png",
        size: 200,
      },
    ];

    await storeStagedFiles(files, "originals");

    expect(mocks.putFile).toHaveBeenCalledTimes(2);
    expect(mocks.putFile).toHaveBeenNthCalledWith(1, {
      area: "originals",
      key: "first.jpg",
      sourcePath: "/tmp/first.jpg",
      contentType: "image/jpeg",
    });
    expect(mocks.putFile).toHaveBeenNthCalledWith(2, {
      area: "originals",
      key: "second.png",
      sourcePath: "/tmp/second.png",
      contentType: "image/png",
    });
    expect(mocks.deleteFile).not.toHaveBeenCalled();
  });

  it("rolls back previously stored files when a later upload fails", async () => {
    mocks.putFile
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("S3 upload failed"));

    const files = [
      {
        path: "/tmp/first.jpg",
        filename: "first.jpg",
        originalname: "first.jpg",
        mimetype: "image/jpeg",
        size: 100,
      },
      {
        path: "/tmp/second.png",
        filename: "second.png",
        originalname: "second.png",
        mimetype: "image/png",
        size: 200,
      },
    ];

    await expect(storeStagedFiles(files, "originals")).rejects.toThrow(
      "S3 upload failed",
    );

    expect(mocks.deleteFile).toHaveBeenCalledTimes(2);
    expect(mocks.deleteFile).toHaveBeenNthCalledWith(
      1,
      "originals",
      "first.jpg",
    );
    expect(mocks.deleteFile).toHaveBeenNthCalledWith(
      2,
      "originals",
      "second.png",
    );
  });

  it("rolls back the file whose upload operation fails", async () => {
    mocks.putFile.mockRejectedValueOnce(new Error("Partial upload failure"));

    const files = [
      {
        path: "/tmp/failed.jpg",
        filename: "failed.jpg",
        originalname: "failed.jpg",
        mimetype: "image/jpeg",
        size: 100,
      },
    ];

    await expect(storeStagedFiles(files, "originals")).rejects.toThrow(
      "Partial upload failure",
    );

    expect(mocks.deleteFile).toHaveBeenCalledOnce();
    expect(mocks.deleteFile).toHaveBeenCalledWith(
      "originals",
      "failed.jpg",
    );
  });

  it("cleans staged files without failing when a file is already missing", async () => {
    const files = [
      {
        path: "/tmp/nonexistent-memosphere-file",
        filename: "missing.jpg",
        originalname: "missing.jpg",
        mimetype: "image/jpeg",
        size: 100,
      },
    ];

    await expect(cleanupStagedFiles(files)).resolves.toBeUndefined();
  });
});
