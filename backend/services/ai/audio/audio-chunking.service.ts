import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

import { env } from "../../../lib/env.js";

import {
  transcribeAudio,
  type TranscribedWord,
} from "./audio-transcription.service.js";

const CHUNK_SECONDS = 28 * 60;
const CHUNK_OVERLAP_SECONDS = 1;
const CHUNK_MIME_TYPE = "audio/mpeg";
const FFMPEG_TIMEOUT_MS = 5 * 60 * 1000;
const MAX_AUDIO_DURATION_SECONDS = env.MAX_AUDIO_DURATION_MINUTES * 60;

export interface AudioChunkRange {
  boundarySeconds: number;
  extractionStartSeconds: number;
  durationSeconds: number;
}

export function getAudioChunkRanges(
  durationSeconds: number,
): AudioChunkRange[] {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new Error("Invalid audio duration for chunk transcription.");
  }

  if (durationSeconds > MAX_AUDIO_DURATION_SECONDS) {
    throw new Error(`Audio duration exceeds the ${env.MAX_AUDIO_DURATION_MINUTES}-minute processing limit.`);
  }

  const ranges: AudioChunkRange[] = [];

  for (
    let boundarySeconds = 0;
    boundarySeconds < durationSeconds;
    boundarySeconds += CHUNK_SECONDS
  ) {
    const extractionStartSeconds = Math.max(
      0,
      boundarySeconds - (boundarySeconds > 0 ? CHUNK_OVERLAP_SECONDS : 0),
    );

    ranges.push({
      boundarySeconds,
      extractionStartSeconds,
      durationSeconds: Math.min(
        CHUNK_SECONDS +
          (boundarySeconds > 0 ? CHUNK_OVERLAP_SECONDS : 0),
        durationSeconds - extractionStartSeconds,
      ),
    });
  }

  return ranges;
}

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("ffmpeg", args, {
      stdio: ["ignore", "ignore", "pipe"],
    });

    let stderr = "";
    let settled = false;

    const timeout = setTimeout(() => {
      try {
        child.kill("SIGKILL");
      } finally {
        finish(new Error("FFmpeg audio chunk extraction timed out."));
      }
    }, FFMPEG_TIMEOUT_MS);

    timeout.unref();

    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);

      if (error) reject(error);
      else resolve();
    };

    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      stderr = (stderr + chunk).slice(-8192);
    });

    child.on("error", finish);
    child.on("close", (code) => {
      if (code !== 0) {
        finish(
          new Error(stderr.trim() || "FFmpeg audio chunk extraction failed."),
        );
        return;
      }

      finish();
    });
  });
}

async function extractChunk(
  inputPath: string,
  outputPath: string,
  startSeconds: number,
  durationSeconds: number,
): Promise<void> {
  await runFfmpeg([
    "-hide_banner",
    "-loglevel", "error",
    "-ss", startSeconds.toFixed(3),
    "-i", inputPath,
    "-t", durationSeconds.toFixed(3),
    "-vn",
    "-ac", "1",
    "-ar", "16000",
    "-c:a", "libmp3lame",
    "-b:a", "64k",
    "-y",
    outputPath,
  ]);

  const stat = await fs.stat(outputPath);

  if (!stat.isFile() || stat.size === 0) {
    throw new Error("FFmpeg produced an empty audio chunk.");
  }
}

function normalizeWord(value: string): string {
  return value.toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

export function mergeChunkWords(
  existing: TranscribedWord[],
  incoming: TranscribedWord[],
  boundarySeconds: number,
): TranscribedWord[] {
  const merged = [...existing];

  for (const word of incoming) {
    const isNearBoundary =
      Math.abs(word.startSeconds - boundarySeconds) <= 1.5;

    const duplicate =
      isNearBoundary &&
      merged.some(
        (previous) =>
          Math.abs(previous.startSeconds - boundarySeconds) <= 1.5 &&
          normalizeWord(previous.text) === normalizeWord(word.text) &&
          Math.abs(previous.startSeconds - word.startSeconds) <= 1.5,
      );

    if (!duplicate) merged.push(word);
  }

  return merged.sort(
    (a, b) =>
      a.startSeconds - b.startSeconds ||
      a.endSeconds - b.endSeconds,
  );
}

export async function transcribeAudioWithChunks(
  audioPath: string,
  mimeType: string,
  durationSeconds: number,
): Promise<TranscribedWord[]> {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new Error("Invalid audio duration for chunk transcription.");
  }

  if (durationSeconds > MAX_AUDIO_DURATION_SECONDS) {
    throw new Error(`Audio duration exceeds the ${env.MAX_AUDIO_DURATION_MINUTES}-minute processing limit.`);
  }

  if (durationSeconds <= CHUNK_SECONDS) {
    const result = await transcribeAudio(audioPath, mimeType);
    return result.words;
  }

  const temporaryDirectory = await fs.mkdtemp(
    path.join(os.tmpdir(), "memosphere-audio-chunks-"),
  );

  let words: TranscribedWord[] = [];

  try {
    const ranges = getAudioChunkRanges(durationSeconds);

    for (const [chunkIndex, range] of ranges.entries()) {
      const chunkPath = path.join(
        temporaryDirectory,
        `chunk-${chunkIndex}.mp3`,
      );

      await extractChunk(
        audioPath,
        chunkPath,
        range.extractionStartSeconds,
        range.durationSeconds,
      );

      const result = await transcribeAudio(chunkPath, CHUNK_MIME_TYPE);

      // Gemini speaker IDs are local to each transcription request.
      // Namespace them so equal IDs across chunks are never treated as
      // the same person without cross-chunk identity reconciliation.
      const adjustedWords = result.words.map((word) => ({
        ...word,
        ...(word.speaker
          ? { speaker: `chunk:${chunkIndex}:${word.speaker}` }
          : {}),
        startSeconds: word.startSeconds + range.extractionStartSeconds,
        endSeconds: word.endSeconds + range.extractionStartSeconds,
      }));

      words = mergeChunkWords(
        words,
        adjustedWords,
        range.boundarySeconds,
      );
    }

    return words;
  } finally {
    await fs.rm(temporaryDirectory, {
      recursive: true,
      force: true,
    });
  }
}
