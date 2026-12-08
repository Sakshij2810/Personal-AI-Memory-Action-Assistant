import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

vi.mock("../services/ai/image-analysis/ai.service.js", () => ({
  aiService: {
    analyzeImage: vi.fn(),
  },
}));

import { aiService } from "../services/ai/image-analysis/ai.service.js";
import { analyzeVideoFrames } from "../services/ai/video/video-scene-analysis.service.js";
import { getMediaStorage } from "../services/storage/storage.service.js";

describe("Video scene analysis service", () => {
  let directory: string;
  let frames: Array<{
    frameIndex: number;
    timestampSeconds: number;
    storageKey: string;
  }>;

  beforeEach(async () => {
    vi.mocked(aiService.analyzeImage).mockReset();
    directory = await fs.mkdtemp(path.join(os.tmpdir(), "video-scenes-"));

    frames = [];

    for (const [index, timestampSeconds] of [0, 10, 20].entries()) {
      const storageKey = `video-id/frame-${index}.jpg`;
      const sourcePath = path.join(directory, `frame-${index}.jpg`);
      await fs.writeFile(sourcePath, Buffer.from([0xff, 0xd8, 0xff, index]));
      await getMediaStorage().putFile({
        area: "video-frames",
        key: storageKey,
        sourcePath,
        contentType: "image/jpeg",
      });

      frames.push({
        frameIndex: index,
        timestampSeconds,
        storageKey,
      });
    }
  });

  afterEach(async () => {
    await fs.rm(directory, { recursive: true, force: true });
    await getMediaStorage().deletePrefix("video-frames", "video-id");
    vi.restoreAllMocks();
  });

  it("analyses frames sequentially and creates timestamped scene descriptions", async () => {
    vi.mocked(aiService.analyzeImage)
      .mockResolvedValueOnce({
        description: "A person enters the room.",
        labels: [{ name: "person", confidence: 0.95 }],
      })
      .mockResolvedValueOnce({
        description: "The person sits at a table.",
        labels: [{ name: "table", confidence: 0.9 }],
      })
      .mockResolvedValueOnce({
        description: "The person leaves the room.",
        labels: [{ name: "person", confidence: 0.9 }],
      });

    const scenes = await analyzeVideoFrames({
      frames,
      durationSeconds: 25,
    });

    expect(scenes).toEqual([
      {
        sceneIndex: 0,
        startSeconds: 0,
        endSeconds: 10,
        description: "A person enters the room.",
        frameStorageKey: "video-id/frame-0.jpg",
      },
      {
        sceneIndex: 1,
        startSeconds: 10,
        endSeconds: 20,
        description: "The person sits at a table.",
        frameStorageKey: "video-id/frame-1.jpg",
      },
      {
        sceneIndex: 2,
        startSeconds: 20,
        endSeconds: 25,
        description: "The person leaves the room.",
        frameStorageKey: "video-id/frame-2.jpg",
      },
    ]);

    expect(aiService.analyzeImage).toHaveBeenCalledTimes(3);

    for (const call of vi.mocked(aiService.analyzeImage).mock.calls) {
      expect(call[0].mimeType).toBe("image/jpeg");
      expect(Buffer.isBuffer(call[0].imageBuffer)).toBe(true);
    }
  });

  it("rejects empty frames and invalid duration", async () => {
    await expect(
      analyzeVideoFrames({ frames: [], durationSeconds: 20 }),
    ).rejects.toThrow("requires frames and valid duration");

    await expect(
      analyzeVideoFrames({ frames, durationSeconds: 0 }),
    ).rejects.toThrow("requires frames and valid duration");

    expect(aiService.analyzeImage).not.toHaveBeenCalled();
  });

  it("rejects an empty Gemini description", async () => {
    vi.mocked(aiService.analyzeImage).mockResolvedValue({
      description: "   ",
      labels: [],
    });

    await expect(
      analyzeVideoFrames({ frames: [frames[0]], durationSeconds: 25 }),
    ).rejects.toThrow("returned an empty description");
  });

  it("rejects an empty frame file", async () => {
    const emptyFramePath = path.join(directory, "empty-frame.jpg");
    await fs.writeFile(emptyFramePath, Buffer.alloc(0));
    await getMediaStorage().putFile({
      area: "video-frames",
      key: frames[0].storageKey,
      sourcePath: emptyFramePath,
      contentType: "image/jpeg",
    });

    await expect(
      analyzeVideoFrames({ frames: [frames[0]], durationSeconds: 25 }),
    ).rejects.toThrow("is empty");

    expect(aiService.analyzeImage).not.toHaveBeenCalled();
  });

  it("rejects invalid frame timestamp ranges", async () => {
    await expect(
      analyzeVideoFrames({
        frames: [
          { ...frames[0], timestampSeconds: 30 },
        ],
        durationSeconds: 25,
      }),
    ).rejects.toThrow("Invalid frame timestamps");
  });

  it("stops processing when Gemini analysis fails", async () => {
    vi.mocked(aiService.analyzeImage).mockRejectedValue(
      new Error("Gemini unavailable"),
    );

    await expect(
      analyzeVideoFrames({ frames, durationSeconds: 25 }),
    ).rejects.toThrow("Gemini unavailable");

    expect(aiService.analyzeImage).toHaveBeenCalledTimes(1);
  });
});
