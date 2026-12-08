import sharp from "sharp";
import os from "node:os";
import path from "node:path";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { getMediaStorage } from "../storage/storage.service.js";
import type { DetectedFaceInput } from "./types.js";

type FaceCropInput = Omit<DetectedFaceInput, "cropKey">;

export interface GeneratedFaceCrop {
  faceNumber: number;
  cropKey: string;
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), max);

const getCropRegion = (
  boundingBox: DetectedFaceInput["boundingBox"],
  imageWidth: number,
  imageHeight: number,
) => {
  const centerX = boundingBox.x + boundingBox.width / 2;
  const centerY = boundingBox.y + boundingBox.height / 2;
  const desiredSize = Math.ceil(
    Math.max(boundingBox.width, boundingBox.height) * 1.6,
  );
  const size = Math.max(1, Math.min(desiredSize, imageWidth, imageHeight));

  return {
    left: Math.round(clamp(centerX - size / 2, 0, imageWidth - size)),
    top: Math.round(clamp(centerY - size / 2, 0, imageHeight - size)),
    width: size,
    height: size,
  };
};

export const generateFaceCrops = async (
  imageBuffer: Buffer,
  mediaId: string,
  faces: FaceCropInput[],
): Promise<GeneratedFaceCrop[]> => {
  if (faces.length === 0) return [];

  const metadata = await sharp(imageBuffer).metadata();
  if (!metadata.width || !metadata.height) {
    throw new Error("Unable to determine original image dimensions.");
  }

  const storage = getMediaStorage();
  const temporaryDirectory = await mkdtemp(
    path.join(os.tmpdir(), "memosphere-face-crops-"),
  );
  const generatedCrops: GeneratedFaceCrop[] = [];

  try {
    for (const face of faces) {
      const region = getCropRegion(
        face.boundingBox,
        metadata.width,
        metadata.height,
      );
      const filename = `face-${face.faceNumber}.webp`;
      const cropKey = path.posix.join(mediaId, filename);
      const temporaryPath = path.join(temporaryDirectory, filename);

      const cropBuffer = await sharp(imageBuffer)
        .extract(region)
        .resize(256, 256, { fit: "cover", position: "centre" })
        .webp({ quality: 82 })
        .toBuffer();

      await writeFile(temporaryPath, cropBuffer);
      await storage.putFile({
        area: "face-crops",
        key: cropKey,
        sourcePath: temporaryPath,
        contentType: "image/webp",
      });

      generatedCrops.push({ faceNumber: face.faceNumber, cropKey });
    }

    return generatedCrops;
  } catch (error) {
    await Promise.allSettled(
      generatedCrops.map((crop) =>
        storage.deleteFile("face-crops", crop.cropKey),
      ),
    );
    throw error;
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
};

export const deleteFaceCropsForMedia = async (mediaId: string) => {
  if (
    !mediaId ||
    mediaId.includes("/") ||
    mediaId.includes("\\\\") ||
    mediaId === "." ||
    mediaId === ".."
  ) {
    throw new Error("Invalid face crop media ID.");
  }

  await getMediaStorage().deletePrefix("face-crops", mediaId);
};
