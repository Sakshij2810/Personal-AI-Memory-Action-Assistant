import {
  afterAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const mocks = vi.hoisted(() => ({
  upload: vi.fn(),
  create: vi.fn(),
  delete: vi.fn(),
}));

vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    files = {
      upload: mocks.upload,
      delete: mocks.delete,
    };

    interactions = {
      create: mocks.create,
    };
  },
}));

import { transcribeAudio } from "../services/ai/audio/audio-transcription.service.js";

const fixtureDirectory = fs.mkdtempSync(
  path.join(os.tmpdir(), "memosphere-audio-tests-"),
);
const audioPath = path.join(fixtureDirectory, "sample.wav");

const createResponse = (
  annotations: Array<Record<string, unknown>>,
  transcript = "Hello MemoSphere AI.",
) => ({
  output_text: transcript,
  steps: [
    {
      content: [
        {
          annotations: annotations.map((annotation) => ({
            type: "word_info",
            ...annotation,
          })),
        },
      ],
    },
  ],
});

describe("Audio transcription service", () => {
  beforeEach(() => {
    fs.writeFileSync(audioPath, "test audio fixture");

    mocks.upload.mockReset();
    mocks.create.mockReset();
    mocks.delete.mockReset();

    mocks.upload.mockResolvedValue({
      name: "files/test-audio",
      uri: "https://example.com/test-audio",
      mimeType: "audio/wav",
    });

    mocks.create.mockResolvedValue(
      createResponse([
        { text: "Hello", start_offset: "0.1s", end_offset: "0.4s" },
        { text: "MemoSphere", start_offset: "0.5s", end_offset: "1.2s" },
        { text: "AI.", start_offset: "1.3s", end_offset: "1.6s" },
      ]),
    );

    mocks.delete.mockResolvedValue(undefined);
  });

  afterAll(() => {
    fs.rmSync(fixtureDirectory, { recursive: true, force: true });
  });

  it("transcribes audio and returns word-level timestamps", async () => {
    const result = await transcribeAudio(audioPath, "audio/wav");

    expect(result.transcript).toBe("Hello MemoSphere AI.");
    expect(result.words).toHaveLength(3);
    expect(result.words[0]).toEqual({
      text: "Hello",
      startSeconds: 0.1,
      endSeconds: 0.4,
    });

    expect(mocks.upload).toHaveBeenCalledOnce();
    expect(mocks.create).toHaveBeenCalledOnce();
    expect(mocks.delete).toHaveBeenCalledWith({
      name: "files/test-audio",
    });
  });

  it("sorts words by their timestamps", async () => {
    mocks.create.mockResolvedValue(
      createResponse([
        { text: "second", start_offset: "1s", end_offset: "1.5s" },
        { text: "first", start_offset: "0.2s", end_offset: "0.8s" },
      ]),
    );

    const result = await transcribeAudio(audioPath, "audio/wav");

    expect(result.words.map((word) => word.text)).toEqual([
      "first",
      "second",
    ]);
  });

  it("preserves zero-duration word annotations", async () => {
    mocks.create.mockResolvedValue(
      createResponse([
        { text: "a", start_offset: "1.1s", end_offset: "1.1s" },
      ]),
    );

    const result = await transcribeAudio(audioPath, "audio/wav");

    expect(result.words).toEqual([
      {
        text: "a",
        startSeconds: 1.1,
        endSeconds: 1.1,
      },
    ]);
  });

  it("requests speaker diarization and preserves multiple speaker labels", async () => {
    mocks.create.mockResolvedValue(
      createResponse([
        {
          text: "Hello",
          start_offset: "0.1s",
          end_offset: "0.5s",
          speaker: "speaker_1",
        },
        {
          text: "Hi",
          start_offset: "0.6s",
          end_offset: "0.9s",
          speaker: "speaker_2",
        },
      ], "Hello Hi"),
    );

    const result = await transcribeAudio(audioPath, "audio/wav");

    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        generation_config: {
          transcription_config: {
            mode: {
              type: "verbatim",
              diarization_mode: "speaker",
              timestamp_granularities: ["word"],
            },
          },
        },
      }),
    );

    expect(result.words.map((word) => word.speaker)).toEqual([
      "speaker_1",
      "speaker_2",
    ]);
  });

  it("rejects a missing audio file", async () => {
    await expect(
      transcribeAudio(path.join(fixtureDirectory, "missing.wav"), "audio/wav"),
    ).rejects.toThrow("Audio file does not exist.");

    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("rejects unsupported MIME types", async () => {
    await expect(
      transcribeAudio(audioPath, "video/mp4"),
    ).rejects.toThrow("Unsupported audio MIME type.");

    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("rejects an empty transcript", async () => {
    mocks.create.mockResolvedValue(createResponse([], "   "));

    await expect(
      transcribeAudio(audioPath, "audio/wav"),
    ).rejects.toThrow("Gemini returned an empty audio transcript.");

    expect(mocks.delete).toHaveBeenCalledOnce();
  });

  it("rejects a transcript without word timestamps", async () => {
    mocks.create.mockResolvedValue({
      output_text: "Transcript without annotations.",
      steps: [],
    });

    await expect(
      transcribeAudio(audioPath, "audio/wav"),
    ).rejects.toThrow("Gemini returned a transcript without word timestamps.");

    expect(mocks.delete).toHaveBeenCalledOnce();
  });

  it("rejects malformed timestamps", async () => {
    mocks.create.mockResolvedValue(
      createResponse([
        { text: "Hello", start_offset: "invalid", end_offset: "0.5s" },
      ]),
    );

    await expect(
      transcribeAudio(audioPath, "audio/wav"),
    ).rejects.toThrow("Invalid transcription timestamp");

    expect(mocks.delete).toHaveBeenCalledOnce();
  });

  it("rejects words whose end timestamp precedes their start", async () => {
    mocks.create.mockResolvedValue(
      createResponse([
        { text: "Hello", start_offset: "1s", end_offset: "0.5s" },
      ]),
    );

    await expect(
      transcribeAudio(audioPath, "audio/wav"),
    ).rejects.toThrow("Transcription word has an invalid time range.");

    expect(mocks.delete).toHaveBeenCalledOnce();
  });

  it("rejects an incomplete Gemini upload response", async () => {
    mocks.upload.mockResolvedValue({
      name: "files/test-audio",
    });

    await expect(
      transcribeAudio(audioPath, "audio/wav"),
    ).rejects.toThrow("Gemini upload did not return a file URI or name.");

    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.delete).toHaveBeenCalledWith({
      name: "files/test-audio",
    });
  });

  it("cleans up the uploaded file when transcription fails", async () => {
    mocks.create.mockRejectedValue(new Error("Gemini request failed"));

    await expect(
      transcribeAudio(audioPath, "audio/wav"),
    ).rejects.toThrow("Gemini request failed");

    expect(mocks.delete).toHaveBeenCalledOnce();
  });

  it("does not fail transcription when temporary upload cleanup fails", async () => {
    mocks.delete.mockRejectedValue(new Error("Cleanup failed"));
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await transcribeAudio(audioPath, "audio/wav");

    expect(result.transcript).toBe("Hello MemoSphere AI.");
    expect(consoleSpy).toHaveBeenCalledOnce();

    consoleSpy.mockRestore();
  });
});
