import type { Readable } from "node:stream";

export type StorageArea =
  | "originals"
  | "thumbnails"
  | "face-crops"
  | "video-frames";

export interface ByteRange {
  start: number;
  end?: number;
}

export interface StoredObject {
  key: string;
  sizeBytes: number;
  lastModified: Date | null;
}

export interface PutFileInput {
  area: StorageArea;
  key: string;
  sourcePath: string;
  contentType?: string;
}

export interface MediaStorage {
  putFile(input: PutFileInput): Promise<void>;
  getFile(area: StorageArea, key: string): Promise<Buffer>;
  getReadStream(
    area: StorageArea,
    key: string,
    range?: ByteRange,
  ): Promise<Readable>;
  deleteFile(area: StorageArea, key: string): Promise<void>;
  deletePrefix(area: StorageArea, prefix: string): Promise<void>;
  listFiles(area: StorageArea, prefix?: string): Promise<StoredObject[]>;
  fileExists(area: StorageArea, key: string): Promise<boolean>;
  withLocalFile<T>(
    area: StorageArea,
    key: string,
    callback: (filePath: string) => Promise<T>,
  ): Promise<T>;
}
