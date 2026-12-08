import fs from "node:fs/promises";
import { createReadStream } from "node:fs";
import path from "node:path";
import type { Readable } from "node:stream";

import {
  faceCropStorageDir,
  mediaStorageDir,
  mediaThumbnailDir,
  videoFrameStorageDir,
} from "../../config/media-storage.js";

import type {
  ByteRange,
  MediaStorage,
  PutFileInput,
  StorageArea,
} from "./storage.types.js";

const storageRoots: Record<StorageArea, string> = {
  originals: mediaStorageDir,
  thumbnails: mediaThumbnailDir,
  "face-crops": faceCropStorageDir,
  "video-frames": videoFrameStorageDir,
};

function validateArea(area: StorageArea): void {
  if (!Object.hasOwn(storageRoots, area)) {
    throw new Error("Invalid storage area.");
  }
}

function validateKey(key: string, allowEmpty = false): string {
  if (allowEmpty && key === "") {
    return key;
  }

  if (
    !key ||
    key.includes("\0") ||
    key.includes("\\") ||
    path.posix.isAbsolute(key)
  ) {
    throw new Error("Invalid storage key.");
  }

  const segments = key.split("/");

  if (
    segments.some(
      (segment) => !segment || segment === "." || segment === "..",
    )
  ) {
    throw new Error("Invalid storage key.");
  }

  return key;
}

function resolveStoragePath(
  area: StorageArea,
  key: string,
  allowEmpty = false,
): string {
  validateArea(area);

  const safeKey = validateKey(key, allowEmpty);
  const root = path.resolve(storageRoots[area]);

  if (!safeKey) {
    return root;
  }

  const resolved = path.resolve(root, ...safeKey.split("/"));
  const relative = path.relative(root, resolved);

  if (
    !relative ||
    relative === ".." ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  ) {
    throw new Error("Storage key resolves outside its storage area.");
  }

  return resolved;
}

export class LocalStorageAdapter implements MediaStorage {
  async putFile(input: PutFileInput): Promise<void> {
    const destination = resolveStoragePath(input.area, input.key);

    await fs.mkdir(path.dirname(destination), { recursive: true });
    await fs.copyFile(input.sourcePath, destination);
  }

  async getFile(area: StorageArea, key: string): Promise<Buffer> {
    return fs.readFile(resolveStoragePath(area, key));
  }

  async getReadStream(
    area: StorageArea,
    key: string,
    range?: ByteRange,
  ): Promise<Readable> {
    const filePath = resolveStoragePath(area, key);

    if (range && (!Number.isSafeInteger(range.start) || range.start < 0)) {
      throw new Error("Invalid byte range.");
    }

    if (
      range?.end !== undefined &&
      (!Number.isSafeInteger(range.end) || range.end < range.start)
    ) {
      throw new Error("Invalid byte range.");
    }

    return createReadStream(
      filePath,
      range
        ? {
            start: range.start,
            ...(range.end !== undefined ? { end: range.end } : {}),
          }
        : undefined,
    );
  }

  async deleteFile(area: StorageArea, key: string): Promise<void> {
    await fs.rm(resolveStoragePath(area, key), { force: true });
  }

  async deletePrefix(area: StorageArea, prefix: string): Promise<void> {
    const directory = resolveStoragePath(area, prefix, true);
    await fs.rm(directory, { recursive: true, force: true });
  }

  async fileExists(area: StorageArea, key: string): Promise<boolean> {
    try {
      await fs.access(resolveStoragePath(area, key));
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return false;
      }

      throw error;
    }
  }

  async withLocalFile<T>(
    area: StorageArea,
    key: string,
    callback: (filePath: string) => Promise<T>,
  ): Promise<T> {
    return callback(resolveStoragePath(area, key));
  }
}
