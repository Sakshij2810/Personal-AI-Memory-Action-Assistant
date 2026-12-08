
import { aiService } from "../image-analysis/ai.service.js";
import { getMediaStorage } from "../../storage/storage.service.js";
import type { ExtractedVideoFrame } from "./video-frame-extraction.service.js";
import type { VideoSceneInput } from "../../audio-video/video-scene.repository.js";

export async function analyzeVideoFrames(input: {
  frames: ExtractedVideoFrame[];
  durationSeconds: number;
}): Promise<VideoSceneInput[]> {
  if (
    !Number.isFinite(input.durationSeconds) ||
    input.durationSeconds <= 0 ||
    input.frames.length === 0
  ) {
    throw new Error("Video scene analysis requires frames and valid duration.");
  }

  const scenes: VideoSceneInput[] = [];

  for (const [index, frame] of input.frames.entries()) {
    const nextFrame = input.frames[index + 1];

    const startSeconds = Number(frame.timestampSeconds.toFixed(3));
    const endSeconds = Number(
      Math.min(
        nextFrame?.timestampSeconds ?? input.durationSeconds,
        input.durationSeconds,
      ).toFixed(3),
    );

    if (
      !Number.isFinite(startSeconds) ||
      !Number.isFinite(endSeconds) ||
      startSeconds < 0 ||
      endSeconds <= startSeconds
    ) {
      throw new Error("Invalid frame timestamps for video scene analysis.");
    }

    const frameBuffer = await getMediaStorage().getFile(
      "video-frames",
      frame.storageKey,
    );

    if (frameBuffer.length === 0) {
      throw new Error(`Extracted video frame ${index} is empty.`);
    }

    const analysis = await aiService.analyzeImage({
      imageBuffer: frameBuffer,
      mimeType: "image/jpeg",
    });

    if (!analysis.description.trim()) {
      throw new Error(`Frame ${index} analysis returned an empty description.`);
    }

    scenes.push({
      sceneIndex: index,
      startSeconds,
      endSeconds,
      description: analysis.description.trim(),
      frameStorageKey: frame.storageKey,
    });
  }

  return scenes;
}
