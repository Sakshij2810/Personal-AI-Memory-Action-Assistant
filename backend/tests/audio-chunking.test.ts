import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  transcribeAudio: vi.fn(),
}));

vi.mock("../services/ai/audio/audio-transcription.service.js", () => ({
  transcribeAudio: mocks.transcribeAudio,
}));

import {
  getAudioChunkRanges,
  mergeChunkWords,
  transcribeAudioWithChunks,
} from "../services/ai/audio/audio-chunking.service.js";

import type { TranscribedWord } from "../services/ai/audio/audio-transcription.service.js";

const word = (
  text: string,
  startSeconds: number,
  endSeconds: number,
): TranscribedWord => ({ text, startSeconds, endSeconds });

describe("Audio chunking service", () => {
  beforeEach(() => {
    mocks.transcribeAudio.mockReset();
    mocks.transcribeAudio.mockResolvedValue({
      transcript: "Hello MemoSphere.",
      words: [
        word("Hello", 0.1, 0.4),
        word("MemoSphere.", 0.5, 1.2),
      ],
    });
  });


  it("covers the complete 60-minute recording with overlapping chunks", () => {
    const ranges = getAudioChunkRanges(3600);

    expect(ranges).toHaveLength(3);
    expect(ranges[0]).toEqual({
      boundarySeconds: 0,
      extractionStartSeconds: 0,
      durationSeconds: 1680,
    });
    expect(ranges[1]).toEqual({
      boundarySeconds: 1680,
      extractionStartSeconds: 1679,
      durationSeconds: 1681,
    });
    expect(ranges[2]).toEqual({
      boundarySeconds: 3360,
      extractionStartSeconds: 3359,
      durationSeconds: 241,
    });

    const finalRange = ranges[ranges.length - 1];
    expect(
      finalRange.extractionStartSeconds + finalRange.durationSeconds,
    ).toBe(3600);

    expect(
      ranges.every((range) => range.durationSeconds <= 1800),
    ).toBe(true);
  });

  it("creates one chunk for a recording shorter than 28 minutes", () => {
    expect(getAudioChunkRanges(1200)).toEqual([
      {
        boundarySeconds: 0,
        extractionStartSeconds: 0,
        durationSeconds: 1200,
      },
    ]);
  });

  it("rejects invalid chunk range durations", () => {
    expect(() => getAudioChunkRanges(0)).toThrow(
      "Invalid audio duration",
    );
    expect(() => getAudioChunkRanges(3601)).toThrow(
      "60-minute processing limit",
    );
  });

  it("keeps repeated words away from chunk boundaries", () => {
    const existing = [
      word("yes", 10, 10.2),
      word("yes", 100, 100.2),
    ];

    const incoming = [
      word("yes", 10.1, 10.3),
      word("yes", 100.1, 100.3),
    ];

    const merged = mergeChunkWords(existing, incoming, 100);

    expect(merged).toHaveLength(3);
    expect(merged.map((item) => item.startSeconds)).toEqual([
      10,
      10.1,
      100,
    ]);
  });

  it("removes duplicate words around an overlapping chunk boundary", () => {
    const existing = [
      word("meeting", 1679.2, 1679.6),
      word("starts", 1679.7, 1680),
    ];

    const incoming = [
      word("meeting", 1679.2, 1679.6),
      word("starts", 1679.7, 1680),
      word("tomorrow", 1680.1, 1680.5),
    ];

    const merged = mergeChunkWords(existing, incoming, 1680);

    expect(merged.map((item) => item.text)).toEqual([
      "meeting",
      "starts",
      "tomorrow",
    ]);
  });

  it("preserves the earlier chunk speaker label for duplicate overlap words", () => {
    const existing: TranscribedWord[] = [{
      text: "meeting",
      startSeconds: 1679.2,
      endSeconds: 1679.6,
      speaker: "chunk:0:spk:0",
    }];

    const incoming: TranscribedWord[] = [{
      text: "meeting",
      startSeconds: 1679.2,
      endSeconds: 1679.6,
      speaker: "chunk:1:spk:0",
    }, {
      text: "continues",
      startSeconds: 1680.1,
      endSeconds: 1680.4,
      speaker: "chunk:1:spk:0",
    }];

    const merged = mergeChunkWords(existing, incoming, 1680);

    expect(merged).toHaveLength(2);
    expect(merged[0].speaker).toBe("chunk:0:spk:0");
    expect(merged[1].speaker).toBe("chunk:1:spk:0");
  });

  it("preserves words with different text at the chunk boundary", () => {
    const merged = mergeChunkWords(
      [word("meeting", 1679.7, 1680)],
      [word("begins", 1680.1, 1680.4)],
      1680,
    );

    expect(merged).toHaveLength(2);
  });

  it("uses direct transcription for recordings within 28 minutes", async () => {
    const result = await transcribeAudioWithChunks(
      "/tmp/sample.wav",
      "audio/wav",
      1200,
    );

    expect(mocks.transcribeAudio).toHaveBeenCalledOnce();
    expect(mocks.transcribeAudio).toHaveBeenCalledWith(
      "/tmp/sample.wav",
      "audio/wav",
    );
    expect(result).toEqual([
      word("Hello", 0.1, 0.4),
      word("MemoSphere.", 0.5, 1.2),
    ]);
  });

  it("rejects invalid audio durations", async () => {
    await expect(
      transcribeAudioWithChunks("/tmp/sample.wav", "audio/wav", 0),
    ).rejects.toThrow("Invalid audio duration");

    expect(mocks.transcribeAudio).not.toHaveBeenCalled();
  });

  it("rejects recordings longer than 60 minutes", async () => {
    await expect(
      transcribeAudioWithChunks("/tmp/sample.wav", "audio/wav", 3601),
    ).rejects.toThrow("60-minute processing limit");

    expect(mocks.transcribeAudio).not.toHaveBeenCalled();
  });
});
