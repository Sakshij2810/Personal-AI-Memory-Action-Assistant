import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import { createReadStream, createWriteStream } from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  S3Client,
} from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";

import { env } from "../../lib/env.js";

import type {
  ByteRange,
  MediaStorage,
  PutFileInput,
  StorageArea,
  StoredObject,
} from "./storage.types.js";

const MULTIPART_PART_SIZE = 8 * 1024 * 1024;
const MULTIPART_QUEUE_SIZE = 4;
const DELETE_BATCH_SIZE = 1000;

const VALID_AREAS = new Set<StorageArea>([
  "originals",
  "thumbnails",
  "face-crops",
  "video-frames",
]);

interface S3Config {
  region: string;
  bucket: string;
}

let cachedConfig: S3Config | undefined;
let cachedClient: S3Client | undefined;

function getConfig(): S3Config {
  if (cachedConfig) {
    return cachedConfig;
  }

  const {
    AWS_REGION,
    AWS_S3_BUCKET,
  } = env;

  if (!AWS_REGION || !AWS_S3_BUCKET) {
    throw new Error("S3 storage configuration is incomplete.");
  }

  cachedConfig = {
    region: AWS_REGION,
    bucket: AWS_S3_BUCKET,
  };

  return cachedConfig;
}

function getClient(): S3Client {
  if (!cachedClient) {
    const config = getConfig();

    cachedClient = new S3Client({
      region: config.region,
    });
  }

  return cachedClient;
}

function getBucket(): string {
  return getConfig().bucket;
}

function validateArea(area: StorageArea): void {
  if (!VALID_AREAS.has(area)) {
    throw new Error("Invalid storage area.");
  }
}

function validateKey(key: string): string {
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

function objectKey(area: StorageArea, key: string): string {
  validateArea(area);
  return `${area}/${validateKey(key)}`;
}

function toNodeReadable(body: unknown): Readable {
  if (body instanceof Readable) {
    return body;
  }

  throw new Error("S3 returned an unsupported response stream.");
}

function rangeHeader(range: ByteRange): string {
  if (!Number.isSafeInteger(range.start) || range.start < 0) {
    throw new Error("Invalid byte range.");
  }

  if (
    range.end !== undefined &&
    (!Number.isSafeInteger(range.end) || range.end < range.start)
  ) {
    throw new Error("Invalid byte range.");
  }

  return `bytes=${range.start}-${range.end ?? ""}`;
}

function isNotFound(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }

  const candidate = error as {
    name?: string;
    $metadata?: { httpStatusCode?: number };
  };

  return (
    candidate.name === "NotFound" ||
    candidate.name === "NoSuchKey" ||
    candidate.$metadata?.httpStatusCode === 404
  );
}

export class S3StorageAdapter implements MediaStorage {
  async putFile(input: PutFileInput): Promise<void> {
    const Key = objectKey(input.area, input.key);
    const config = getConfig();

    const upload = new Upload({
      client: getClient(),
      params: {
        Bucket: config.bucket,
        Key,
        Body: createReadStream(input.sourcePath),
        ...(input.contentType ? { ContentType: input.contentType } : {}),
      },
      partSize: MULTIPART_PART_SIZE,
      queueSize: MULTIPART_QUEUE_SIZE,
      leavePartsOnError: false,
    });

    await upload.done();
  }

  async getFile(area: StorageArea, key: string): Promise<Buffer> {
    const result = await getClient().send(
      new GetObjectCommand({
        Bucket: getBucket(),
        Key: objectKey(area, key),
      }),
    );

    const body = toNodeReadable(result.Body);
    const chunks: Buffer[] = [];

    for await (const chunk of body) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }

    return Buffer.concat(chunks);
  }

  async getReadStream(
    area: StorageArea,
    key: string,
    range?: ByteRange,
  ): Promise<Readable> {
    const result = await getClient().send(
      new GetObjectCommand({
        Bucket: getBucket(),
        Key: objectKey(area, key),
        ...(range ? { Range: rangeHeader(range) } : {}),
      }),
    );

    return toNodeReadable(result.Body);
  }

  async deleteFile(area: StorageArea, key: string): Promise<void> {
    await getClient().send(
      new DeleteObjectCommand({
        Bucket: getBucket(),
        Key: objectKey(area, key),
      }),
    );
  }

  async deletePrefix(area: StorageArea, prefix: string): Promise<void> {
    validateArea(area);

    const trimmedPrefix = prefix.replace(/^\/+|\/+$/g, "");

    if (trimmedPrefix.includes("\\")) {
      throw new Error("Invalid storage prefix.");
    }

    const normalizedPrefix = trimmedPrefix
      ? `${area}/${validateKey(trimmedPrefix)}/`
      : `${area}/`;

    let continuationToken: string | undefined;

    do {
      const page = await getClient().send(
        new ListObjectsV2Command({
          Bucket: getBucket(),
          Prefix: normalizedPrefix,
          ContinuationToken: continuationToken,
        }),
      );

      const objects = (page.Contents ?? [])
        .filter((item) => item.Key)
        .map((item) => ({ Key: item.Key! }));

      for (let index = 0; index < objects.length; index += DELETE_BATCH_SIZE) {
        const batch = objects.slice(index, index + DELETE_BATCH_SIZE);

        const result = await getClient().send(
          new DeleteObjectsCommand({
            Bucket: getBucket(),
            Delete: {
              Objects: batch,
              Quiet: true,
            },
          }),
        );

        if (result.Errors?.length) {
          const failedKeys = result.Errors
            .map((item) => item.Key)
            .filter(Boolean);

          throw new Error(
            `S3 failed to delete ${failedKeys.length} object(s) under ${normalizedPrefix}.`,
          );
        }
      }

      continuationToken = page.IsTruncated
        ? page.NextContinuationToken
        : undefined;

      if (page.IsTruncated && !continuationToken) {
        throw new Error("S3 returned a truncated page without a continuation token.");
      }
    } while (continuationToken);
  }

  async listFiles(
    area: StorageArea,
    prefix = "",
  ): Promise<StoredObject[]> {
    validateArea(area);

    const normalizedPrefix = prefix.replace(/^\/+|\/+$/g, "");

    if (normalizedPrefix.includes("\\")) {
      throw new Error("Invalid storage prefix.");
    }

    if (normalizedPrefix) {
      validateKey(normalizedPrefix);
    }

    const objectPrefix = normalizedPrefix
      ? `${area}/${normalizedPrefix}`
      : `${area}/`;

    const results: StoredObject[] = [];
    let continuationToken: string | undefined;

    do {
      const page = await getClient().send(
        new ListObjectsV2Command({
          Bucket: getBucket(),
          Prefix: objectPrefix,
          ContinuationToken: continuationToken,
        }),
      );

      for (const item of page.Contents ?? []) {
        if (
          !item.Key ||
          !(
            normalizedPrefix
              ? item.Key.slice(area.length + 1) === normalizedPrefix ||
                item.Key.slice(area.length + 1).startsWith(`${normalizedPrefix}/`)
              : item.Key.startsWith(objectPrefix)
          ) ||
          typeof item.Size !== "number" ||
          !Number.isSafeInteger(item.Size) ||
          item.Size < 0
        ) {
          continue;
        }

        const key = item.Key.slice(area.length + 1);

        if (!key) {
          continue;
        }

        results.push({
          key,
          sizeBytes: item.Size,
          lastModified: item.LastModified ?? null,
        });
      }

      continuationToken = page.IsTruncated
        ? page.NextContinuationToken
        : undefined;

      if (page.IsTruncated && !continuationToken) {
        throw new Error(
          "S3 returned a truncated inventory page without a continuation token.",
        );
      }
    } while (continuationToken);

    return results.sort((a, b) => a.key.localeCompare(b.key));
  }

  async fileExists(area: StorageArea, key: string): Promise<boolean> {
    try {
      await getClient().send(
        new HeadObjectCommand({
          Bucket: getBucket(),
          Key: objectKey(area, key),
        }),
      );

      return true;
    } catch (error) {
      if (isNotFound(error)) {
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
    const Key = objectKey(area, key);

    const tempDirectory = await fs.mkdtemp(
      path.join(os.tmpdir(), "memosphere-media-"),
    );

    const extension = path.extname(key);
    const tempFilePath = path.join(
      tempDirectory,
      `${randomUUID()}${extension}`,
    );

    try {
      const result = await getClient().send(
        new GetObjectCommand({
          Bucket: getBucket(),
          Key,
        }),
      );

      await pipeline(
        toNodeReadable(result.Body),
        createWriteStream(tempFilePath, { flags: "wx" }),
      );

      return await callback(tempFilePath);
    } finally {
      await fs.rm(tempDirectory, { recursive: true, force: true });
    }
  }
}
