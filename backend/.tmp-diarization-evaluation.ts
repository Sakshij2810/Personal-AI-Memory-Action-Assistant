import { transcribeAudio } from "./services/ai/audio/audio-transcription.service.js";

const audioPath = "tests/fixtures/diarization-sample.wav";

async function main() {
  console.log("\nStarting live Gemini diarization evaluation...\n");

  const result = await transcribeAudio(audioPath, "audio/wav");

  const speakers = new Map<string, number>();
  let missingSpeakerLabels = 0;
  let invalidTimestamps = 0;

  for (const word of result.words) {
    if (word.speaker) {
      speakers.set(word.speaker, (speakers.get(word.speaker) ?? 0) + 1);
    } else {
      missingSpeakerLabels++;
    }

    if (
      !Number.isFinite(word.startSeconds) ||
      !Number.isFinite(word.endSeconds) ||
      word.startSeconds < 0 ||
      word.endSeconds < word.startSeconds ||
      word.endSeconds > 25.071
    ) {
      invalidTimestamps++;
    }
  }

  console.log("--- TRANSCRIPT ---");
  console.log(result.transcript);

  console.log("\n--- EVALUATION ---");
  console.log("Total words:", result.words.length);
  console.log("Distinct speakers:", speakers.size);
  console.log("Speaker distribution:", Object.fromEntries(speakers));
  console.log("Words without speaker labels:", missingSpeakerLabels);
  console.log("Invalid timestamps:", invalidTimestamps);

  console.log("\n--- FIRST 30 WORD ANNOTATIONS ---");
  console.table(
    result.words.slice(0, 30).map((word) => ({
      word: word.text,
      start: word.startSeconds,
      end: word.endSeconds,
      speaker: word.speaker ?? "UNLABELLED",
    })),
  );

  console.log("\n--- RESULT ---");
  if (speakers.size >= 2 && invalidTimestamps === 0) {
    console.log("PASS: Multiple speaker labels detected with valid timestamps.");
  } else if (speakers.size === 1 && invalidTimestamps === 0) {
    console.log("PARTIAL: One speaker label detected. Verify the recording contains multiple speakers.");
  } else if (speakers.size === 0) {
    console.log("FAIL: No speaker labels returned by Gemini.");
  } else {
    console.log("FAIL: Invalid timestamps detected.");
  }
}

main().catch((error) => {
  console.error("\nLive diarization evaluation failed:");
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
