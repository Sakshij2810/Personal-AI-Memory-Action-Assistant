import { describe, expect, it } from "vitest";
import {
  segmentTranscribedWords,
} from "../services/ai/audio/audio-transcript-segmentation.service.js";
import type { TranscribedWord } from "../services/ai/audio/audio-transcription.service.js";

const words: TranscribedWord[] = [
  { text: "Hello", startSeconds: 0.1, endSeconds: 0.4 },
  { text: "there.", startSeconds: 0.5, endSeconds: 0.9 },
  { text: "How", startSeconds: 1.1, endSeconds: 1.3 },
  { text: "are", startSeconds: 1.4, endSeconds: 1.6 },
  { text: "you?", startSeconds: 1.7, endSeconds: 2.0 },
];

describe("Audio transcript segmentation", () => {
  it("groups words into sentence-level segments", () => {
    const result = segmentTranscribedWords(words, 10);

    expect(result).toHaveLength(2);
    expect(result[0].transcriptText).toBe("Hello there.");
    expect(result[1].transcriptText).toBe("How are you?");
  });

  it("splits segments when the speaker changes and preserves labels", () => {
    const result = segmentTranscribedWords([
      { text: "Hello", startSeconds: 0.1, endSeconds: 0.4, speaker: "speaker_1" },
      { text: "there.", startSeconds: 0.5, endSeconds: 0.9, speaker: "speaker_1" },
      { text: "Hi", startSeconds: 1.0, endSeconds: 1.2, speaker: "speaker_2" },
      { text: "everyone.", startSeconds: 1.3, endSeconds: 1.8, speaker: "speaker_2" },
    ], 10);

    expect(result).toHaveLength(2);
    expect(result.map((segment) => segment.transcriptText)).toEqual([
      "Hello there.",
      "Hi everyone.",
    ]);
    expect(result.map((segment) => segment.speaker)).toEqual([
      "speaker_1",
      "speaker_2",
    ]);
  });

  it("preserves zero-duration words inside a sentence", () => {
    const result = segmentTranscribedWords([
      { text: "This", startSeconds: 0.1, endSeconds: 0.3 },
      { text: "is", startSeconds: 0.4, endSeconds: 0.5 },
      { text: "a", startSeconds: 0.5, endSeconds: 0.5 },
      { text: "test.", startSeconds: 0.6, endSeconds: 0.9 },
    ], 10);

    expect(result).toHaveLength(1);
    expect(result[0].transcriptText).toBe("This is a test.");
    expect(result[0].startSeconds).toBe(0.1);
    expect(result[0].endSeconds).toBe(0.9);
  });

  it("creates a valid range for a group containing only zero-duration words", () => {
    const result = segmentTranscribedWords([
      { text: "Hello.", startSeconds: 2, endSeconds: 2 },
    ], 10);

    expect(result).toEqual([
      {
        segmentIndex: 0,
        startSeconds: 2,
        endSeconds: 2.001,
        transcriptText: "Hello.",
      },
    ]);
  });

  it("splits segments when the gap between words is too large", () => {
    const result = segmentTranscribedWords([
      { text: "First", startSeconds: 0, endSeconds: 0.4 },
      { text: "part", startSeconds: 0.5, endSeconds: 0.8 },
      { text: "Second", startSeconds: 4, endSeconds: 4.4 },
      { text: "part.", startSeconds: 4.5, endSeconds: 5 },
    ], 10);

    expect(result).toHaveLength(2);
    expect(result.map((item) => item.transcriptText)).toEqual([
      "First part",
      "Second part.",
    ]);
  });

  it("sorts words chronologically", () => {
    const result = segmentTranscribedWords([
      { text: "world.", startSeconds: 0.5, endSeconds: 0.9 },
      { text: "Hello", startSeconds: 0.1, endSeconds: 0.4 },
    ], 10);

    expect(result[0].transcriptText).toBe("Hello world.");
  });

  it("preserves punctuation without inserting unwanted spaces", () => {
    const result = segmentTranscribedWords([
      { text: "Hello", startSeconds: 0, endSeconds: 0.2 },
      { text: ",", startSeconds: 0.2, endSeconds: 0.3 },
      { text: "world!", startSeconds: 0.4, endSeconds: 0.8 },
    ], 10);

    expect(result[0].transcriptText).toBe("Hello, world!");
  });

  it("returns no segments for an empty transcript", () => {
    expect(segmentTranscribedWords([], 10)).toEqual([]);
  });

  it("rejects invalid duration or segmentation options", () => {
    expect(() => segmentTranscribedWords(words, 0)).toThrow(
      "Invalid audio segmentation options.",
    );

    expect(() => segmentTranscribedWords(words, 10, 0)).toThrow(
      "Invalid audio segmentation options.",
    );
  });

  it("rejects invalid word timestamps", () => {
    expect(() => segmentTranscribedWords([
      { text: "Invalid", startSeconds: 3, endSeconds: 2 },
    ], 10)).toThrow("Invalid transcribed word.");
  });

  it("rejects timestamps beyond the recording duration", () => {
    expect(() => segmentTranscribedWords([
      { text: "Beyond", startSeconds: 9, endSeconds: 11 },
    ], 10)).toThrow("Invalid transcribed word.");
  });

  it("ensures every segment satisfies the database time constraint", () => {
    const result = segmentTranscribedWords(words, 10);

    for (const segment of result) {
      expect(segment.endSeconds).toBeGreaterThan(segment.startSeconds);
      expect(segment.startSeconds).toBeGreaterThanOrEqual(0);
      expect(segment.endSeconds).toBeLessThanOrEqual(10);
      expect(segment.transcriptText.trim().length).toBeGreaterThan(0);
    }
  });
});
