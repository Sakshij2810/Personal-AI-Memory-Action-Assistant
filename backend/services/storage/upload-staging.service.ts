import fs from "node:fs/promises";

import { getMediaStorage } from "./storage.service.js";

import type { StorageArea } from "./storage.types.js";

export interface StagedUploadFile {
  path: string;
  filename: string;
  mimetype: string;
  originalname: string;
  size: number;
}

export const storeStagedFiles = async (
  files: StagedUploadFile[],
  area: StorageArea,
): Promise<void> => {
  const storage = getMediaStorage();
  const storedKeys: string[] = [];

  try {
    for (const file of files) {
      await storage.putFile({
        area,
        key: file.filename,
        sourcePath: file.path,
        contentType: file.mimetype,
      });

      storedKeys.push(file.filename);
    }
  } catch (error) {
    const cleanupResults = await Promise.allSettled(
      storedKeys.map((key) => storage.deleteFile(area, key)),
    );

    cleanupResults.forEach((result, index) => {
      if (result.status === "rejected") {
        console.error(
          `Storage rollback failed for ${area}/${storedKeys[index]}:`,
          result.reason,
        );
      }
    });

    throw error;
  }
};

export const cleanupStagedFiles = async (
  files: StagedUploadFile[],
): Promise<void> => {
  await Promise.all(
    files.map((file) => fs.unlink(file.path).catch((error: unknown) => {
      if (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code !== "ENOENT"
      ) {
        console.error(`Staging cleanup failed for ${file.path}:`, error);
      }
    })),
  );
};


export const deleteStoredFiles = async (
  files: StagedUploadFile[],
  area: StorageArea,
): Promise<void> => {
  const storage = getMediaStorage();

  const results = await Promise.allSettled(
    files.map((file) => storage.deleteFile(area, file.filename)),
  );

  results.forEach((result, index) => {
    if (result.status === "rejected") {
      console.error(
        `Storage rollback failed for ${area}/${files[index].filename}:`,
        result.reason,
      );
    }
  });
};
