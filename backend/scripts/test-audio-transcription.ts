import "dotenv/config";
import { GoogleGenAI } from "@google/genai";
import { env } from "../lib/env.js";

const audioPath = "/tmp/memosphere-audio-test.wav";

const ai = new GoogleGenAI({
  apiKey: env.GEMINI_API_KEY,
  httpOptions: {
    apiVersion: "v1beta",
    timeout: 120_000,
    retryOptions: { attempts: 1 },
  },
});

async function main() {
  let uploadedFileName: string | undefined;

  try {
    console.log("Uploading audio to Gemini...");

    const uploaded = await ai.files.upload({
      file: audioPath,
      config: { mimeType: "audio/wav" },
    });

    if (!uploaded.uri || !uploaded.name) {
      throw new Error("Gemini upload did not return a file URI or name.");
    }

    uploadedFileName = uploaded.name;

    console.log("Upload successful:", uploaded.name);
    console.log("Starting transcription with word timestamps...");

    const response = await ai.interactions.create({
      model: "gemini-3.5-transcribe",
      input: [
        {
          type: "audio",
          uri: uploaded.uri,
          mime_type: uploaded.mimeType ?? "audio/wav",
        },
      ],
      generation_config: {
        transcription_config: {
          mode: {
            type: "verbatim",
            timestamp_granularities: ["word"],
          },
        },
      },
    });

    console.log("\n========== TRANSCRIPT ==========\n");
    console.log(response.output_text ?? "(No transcript returned)");

    console.log("\n========== RESPONSE STEPS ==========\n");
    console.log(JSON.stringify(response.steps ?? [], null, 2));

    console.log("\n========== RESULT ==========");
    console.log("Status:", response.status);
    console.log("Interaction ID:", response.id);
  } finally {
    if (uploadedFileName) {
      console.log("\nCleaning up Gemini upload...");
      await ai.files.delete({ name: uploadedFileName });
      console.log("Temporary Gemini file deleted.");
    }
  }
}

main().catch((error: unknown) => {
  console.error("Transcription smoke test failed:");
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
