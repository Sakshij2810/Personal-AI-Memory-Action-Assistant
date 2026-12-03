import fs from "node:fs";
import { GoogleGenAI } from "@google/genai";
import { env } from "../../../lib/env.js";

const TRANSCRIPTION_MODEL = "gemini-3.5-transcribe";

const transcriptionClient = new GoogleGenAI({
  apiKey: env.GEMINI_API_KEY,
  httpOptions: {
    apiVersion: "v1beta",
    timeout: 120_000,
    retryOptions: { attempts: 1 },
  },
});

export interface TranscribedWord {
  text: string;
  startSeconds: number;
  endSeconds: number;
  speaker?: string;
}

export interface AudioTranscriptionResult {
  transcript: string;
  words: TranscribedWord[];
}

interface WordAnnotation {
  type?: string;
  start_offset?: string;
  end_offset?: string;
  text?: string;
  speaker?: string;
}

const parseTimestamp = (value: string): number => {
  const match = value.trim().match(/^(\d+(?:\.\d+)?)s$/);

  if (!match) {
    throw new Error(`Invalid transcription timestamp: ${value}`);
  }

  const seconds = Number(match[1]);

  if (!Number.isFinite(seconds) || seconds < 0) {
    throw new Error("Transcription timestamp must be non-negative.");
  }

  return seconds;
};

function extractWordAnnotations(response: unknown): TranscribedWord[] {
  if (!response || typeof response !== "object") {
    return [];
  }

  const steps = (response as {
    steps?: Array<{
      content?: Array<{
        annotations?: WordAnnotation[];
      }>;
    }>;
  }).steps;

  if (!Array.isArray(steps)) {
    return [];
  }

  const words: TranscribedWord[] = [];

  for (const step of steps) {
    for (const content of step.content ?? []) {
      for (const annotation of content.annotations ?? []) {
        if (annotation.type !== "word_info") continue;

        if (
          typeof annotation.text !== "string" ||
          !annotation.text.trim() ||
          typeof annotation.start_offset !== "string" ||
          typeof annotation.end_offset !== "string"
        ) {
          continue;
        }

        const startSeconds = parseTimestamp(annotation.start_offset);
        const endSeconds = parseTimestamp(annotation.end_offset);

        if (endSeconds < startSeconds) {
          throw new Error("Transcription word has an invalid time range.");
        }

        words.push({
          text: annotation.text,
          startSeconds,
          endSeconds,
          ...(typeof annotation.speaker === "string"
            ? { speaker: annotation.speaker }
            : {}),
        });
      }
    }
  }

  return words.sort(
    (a, b) =>
      a.startSeconds - b.startSeconds ||
      a.endSeconds - b.endSeconds,
  );
}

export async function transcribeAudio(
  audioPath: string,
  mimeType: string,
): Promise<AudioTranscriptionResult> {
  if (!fs.existsSync(audioPath)) {
    throw new Error("Audio file does not exist.");
  }

  if (!mimeType.startsWith("audio/")) {
    throw new Error("Unsupported audio MIME type.");
  }

  let uploadedFileName: string | undefined;

  try {
    const uploaded = await transcriptionClient.files.upload({
      file: audioPath,
      config: { mimeType },
    });

    if (uploaded.name) {
      uploadedFileName = uploaded.name;
    }

    if (!uploaded.uri || !uploaded.name) {
      throw new Error(
        "Gemini upload did not return a file URI or name.",
      );
    }

    const response = await transcriptionClient.interactions.create({
      model: TRANSCRIPTION_MODEL,
      input: [
        {
          type: "audio",
          uri: uploaded.uri,
          mime_type: uploaded.mimeType ?? mimeType,
        },
      ],
      generation_config: {
        transcription_config: {
          mode: {
            type: "verbatim",
            diarization_mode: "speaker",
            timestamp_granularities: ["word"],
          },
        },
      },
    });

    const transcript = response.output_text?.trim() ?? "";

    if (!transcript) {
      throw new Error("Gemini returned an empty audio transcript.");
    }

    const words = extractWordAnnotations(response);

    if (!words.length) {
      throw new Error(
        "Gemini returned a transcript without word timestamps.",
      );
    }

    return { transcript, words };
  } finally {
    if (uploadedFileName) {
      try {
        await transcriptionClient.files.delete({
          name: uploadedFileName,
        });
      } catch (cleanupError) {
        console.error(
          "Failed to delete temporary Gemini audio upload:",
          cleanupError instanceof Error
            ? cleanupError.message
            : cleanupError,
        );
      }
    }
  }
}
