import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const mocks = vi.hoisted(() => ({
  transcribeAudio: vi.fn(),
}));

vi.mock("../services/ai/audio/audio-transcription.service.js", () => ({
  transcribeAudio: mocks.transcribeAudio,
}));

import { transcribeAudioWithChunks } from "../services/ai/audio/audio-chunking.service.js";

const FIXTURE_DURATION_SECONDS = 1681;

let fixtureDirectory: string;
let audioPath: string;

function probeDuration(filePath: string): number {
  const output = execFileSync(
    "ffprobe",
    [
      "-v", "error",
      "-show_entries", "format=duration",
      "-of", "default=noprint_wrappers=1:nokey=1",
      filePath,
    ],
    { encoding: "utf8" },
  );

  return Number(output.trim());
}

describe("Audio chunking FFmpeg integration", () => {
  beforeAll(async () => {
    fixtureDirectory = await fs.mkdtemp(
      path.join(os.tmpdir(), "memosphere-audio-integration-"),
    );

    audioPath = path.join(fixtureDirectory, "synthetic-audio.m4a");

    execFileSync("ffmpeg", [
      "-hide_banner",
      "-loglevel", "error",
      "-f", "lavfi",
      "-i", "anullsrc=channel_layout=mono:sample_rate=16000",
      "-t", String(FIXTURE_DURATION_SECONDS),
      "-c:a", "aac",
      "-b:a", "16k",
      "-y",
      audioPath,
    ]);

    expect(probeDuration(audioPath)).toBeGreaterThanOrEqual(
      FIXTURE_DURATION_SECONDS - 0.1,
    );
  }, 120_000);

  afterAll(async () => {
    if (fixtureDirectory) {
      await fs.rm(fixtureDirectory, { recursive: true, force: true });
    }
  });

  beforeEach(() => {
    mocks.transcribeAudio.mockReset();
  });

  it("extracts real overlapping chunks and offsets timestamps correctly", async () => {
    const chunkPaths: string[] = [];
    const chunkDurations: number[] = [];

    mocks.transcribeAudio.mockImplementation(
      async (chunkPath: string) => {
        chunkPaths.push(chunkPath);
        chunkDurations.push(probeDuration(chunkPath));

        const chunkIndex = chunkPaths.length - 1;

        return {
          transcript: "test",
          words: chunkIndex === 0
            ? [
                {
                  text: "boundary",
                  startSeconds: 1679.2,
                  endSeconds: 1679.6,
                  speaker: "spk:0",
                },
              ]
            : [
                {
                  text: "boundary",
                  startSeconds: 0.2,
                  endSeconds: 0.6,
                  speaker: "spk:0",
                },
                {
                  text: "continues",
                  startSeconds: 0.7,
                  endSeconds: 1,
                  speaker: "spk:0",
                },
              ],
        };
      },
    );

    const words = await transcribeAudioWithChunks(
      audioPath,
      "audio/mp4",
      FIXTURE_DURATION_SECONDS,
    );

    expect(mocks.transcribeAudio).toHaveBeenCalledTimes(2);
    expect(chunkDurations[0]).toBeGreaterThan(1679);
    expect(chunkDurations[0]).toBeLessThanOrEqual(1680.2);
    expect(chunkDurations[1]).toBeGreaterThan(1.5);
    expect(chunkDurations[1]).toBeLessThanOrEqual(2.2);

    expect(words).toHaveLength(2);
    expect(words.map((word) => word.text)).toEqual([
      "boundary",
      "continues",
    ]);
    expect(words[0].startSeconds).toBeCloseTo(1679.2, 1);
    expect(words[0].speaker).toBe("chunk:0:spk:0");
    expect(words[1].startSeconds).toBeCloseTo(1679.7, 1);
    expect(words[1].speaker).toBe("chunk:1:spk:0");

    const temporaryDirectory = path.dirname(chunkPaths[0]);

    await expect(fs.access(temporaryDirectory)).rejects.toThrow();
    for (const chunkPath of chunkPaths) {
      await expect(fs.access(chunkPath)).rejects.toThrow();
    }
  }, 120_000);

  it("cleans temporary chunks when transcription fails", async () => {
    const chunkPaths: string[] = [];

    mocks.transcribeAudio.mockImplementation(
      async (chunkPath: string) => {
        chunkPaths.push(chunkPath);

        if (chunkPaths.length === 2) {
          throw new Error("Synthetic transcription failure");
        }

        return {
          transcript: "test",
          words: [
            {
              text: "test",
              startSeconds: 0.1,
              endSeconds: 0.4,
            },
          ],
        };
      },
    );

    await expect(
      transcribeAudioWithChunks(
        audioPath,
        "audio/mp4",
        FIXTURE_DURATION_SECONDS,
      ),
    ).rejects.toThrow("Synthetic transcription failure");

    expect(chunkPaths).toHaveLength(2);

    const temporaryDirectory = path.dirname(chunkPaths[0]);
    await expect(fs.access(temporaryDirectory)).rejects.toThrow();
  }, 120_000);
});
