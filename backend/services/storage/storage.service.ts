import { env } from "../../lib/env.js";

import { LocalStorageAdapter } from "./local-storage.adapter.js";
import { S3StorageAdapter } from "./s3-storage.adapter.js";

import type { MediaStorage } from "./storage.types.js";

let storageInstance: MediaStorage | undefined;

export function getMediaStorage(): MediaStorage {
  if (storageInstance) {
    return storageInstance;
  }

  storageInstance =
    env.MEDIA_STORAGE_PROVIDER === "s3"
      ? new S3StorageAdapter()
      : new LocalStorageAdapter();

  return storageInstance;
}
