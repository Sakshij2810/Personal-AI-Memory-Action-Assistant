import type { TranscribedWord } from "./audio-transcription.service.js";

export interface AudioTranscriptSegment {
  segmentIndex: number;
  startSeconds: number;
  endSeconds: number;
  transcriptText: string;
  speaker?: string;
}

const SENTENCE_ENDING = /[.!?]["')\]]?$/;
const CLOSING_PUNCTUATION = /^[,.;:!?%)\]}]/;
const OPENING_PUNCTUATION = /[(\[{]$/;

function joinWords(words: TranscribedWord[]): string {
  return words.reduce((text, word, index) => {
    const token = word.text.trim();

    if (!token) return text;
    if (index === 0) return token;

    const previous = words[index - 1].text.trim();
    const needsSpace =
      !CLOSING_PUNCTUATION.test(token) &&
      !OPENING_PUNCTUATION.test(previous);

    return text + (needsSpace ? " " : "") + token;
  }, "");
}

export function segmentTranscribedWords(
  words: TranscribedWord[],
  durationSeconds: number,
  maxGapSeconds = 1.5,
): AudioTranscriptSegment[] {
  if (
    !Number.isFinite(durationSeconds) ||
    durationSeconds <= 0 ||
    !Number.isFinite(maxGapSeconds) ||
    maxGapSeconds <= 0
  ) {
    throw new Error("Invalid audio segmentation options.");
  }

  if (!Array.isArray(words)) {
    throw new Error("Transcribed words must be an array.");
  }

  const ordered = [...words].sort(
    (a, b) =>
      a.startSeconds - b.startSeconds ||
      a.endSeconds - b.endSeconds,
  );

  for (const word of ordered) {
    if (
      !word.text?.trim() ||
      !Number.isFinite(word.startSeconds) ||
      !Number.isFinite(word.endSeconds) ||
      word.startSeconds < 0 ||
      word.endSeconds < word.startSeconds ||
      word.endSeconds > durationSeconds
    ) {
      throw new Error("Invalid transcribed word.");
    }
  }

  const groups: TranscribedWord[][] = [];
  let current: TranscribedWord[] = [];

  for (const word of ordered) {
    const previous = current[current.length - 1];

    const gap = previous
      ? word.startSeconds - previous.endSeconds
      : 0;

    const speakerChanged =
      previous && previous.speaker !== word.speaker;

    const shouldSplit =
      previous &&
      (speakerChanged ||
        SENTENCE_ENDING.test(previous.text.trim()) ||
        gap > maxGapSeconds);

    if (shouldSplit) {
      groups.push(current);
      current = [];
    }

    current.push(word);
  }

  if (current.length) {
    groups.push(current);
  }

  return groups.flatMap((group, segmentIndex) => {
    const transcriptText = joinWords(group);
    if (!transcriptText) return [];

    let startSeconds = Math.min(...group.map((word) => word.startSeconds));
    let endSeconds = Math.max(...group.map((word) => word.endSeconds));

    // The database requires a strictly positive segment duration.
    // Preserve zero-duration words in the text while ensuring a valid range.
    if (endSeconds <= startSeconds) {
      startSeconds = Math.min(
        startSeconds,
        Math.max(0, durationSeconds - 0.001),
      );
      endSeconds = startSeconds + 0.001;
    }

    return [{
      segmentIndex,
      startSeconds: Number(startSeconds.toFixed(3)),
      endSeconds: Number(endSeconds.toFixed(3)),
      transcriptText,
      ...(group[0].speaker
        ? { speaker: group[0].speaker }
        : {}),
    }];
  });
}
