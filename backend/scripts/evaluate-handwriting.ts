import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

import { recognizeDocumentPage } from "../services/ai/documents/document-ocr.service.js";

const outputDirectory = path.resolve(".test-storage/handwriting-evaluation");

const samples = [
  {
    name: "print-handwriting",
    fontPath: "/System/Library/Fonts/Supplemental/Bradley Hand Bold.ttf",
    fontSize: 43,
    lines: [
      "Meeting Notes - 3 December 2026",
      "Client: Rahul Sharma",
      "Amount paid: Rs. 2,450",
      "Next appointment: 12/12/2026",
      "Call back on Friday at 4:30 PM",
      "Reference number: INV-2026-108",
    ],
  },
  {
    name: "cursive-handwriting",
    fontPath: "/System/Library/Fonts/Supplemental/SnellRoundhand.ttc",
    fontSize: 49,
    lines: [
      "Personal Notes",
      "Bought groceries for Rs. 850",
      "Doctor appointment on 15 January",
      "Remember to submit the project",
      "Phone number: 9876543210",
    ],
  },
];

const normalize = (value: string) =>
  value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

await fs.mkdir(outputDirectory, { recursive: true });

for (const sample of samples) {
  console.log(`\n===== ${sample.name} =====`);

  const font = await fs.readFile(sample.fontPath);
  const fontBase64 = font.toString("base64");

  const lineMarkup = sample.lines
    .map(
      (line, index) =>
        `<text x="90" y="${150 + index * 105}">${line
          .replaceAll("&", "&amp;")
          .replaceAll("<", "&lt;")
          .replaceAll(">", "&gt;")}</text>`,
    )
    .join("\n");

  const svg = `
    <svg width="1600" height="900" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <style>
          @font-face {
            font-family: "EvaluationHandwriting";
            src: url("data:font/ttf;base64,${fontBase64}") format("truetype");
          }
          text {
            font-family: "EvaluationHandwriting";
            font-size: ${sample.fontSize}px;
            fill: #17243a;
          }
        </style>
      </defs>
      <rect width="100%" height="100%" fill="#fffef7"/>
      ${Array.from(
        { length: 8 },
        (_, index) =>
          `<line x1="55" y1="${175 + index * 105}" x2="1540" y2="${175 + index * 105}" stroke="#d8e3f0" stroke-width="2"/>`,
      ).join("\n")}
      <line x1="65" y1="40" x2="65" y2="860" stroke="#e9aaaa" stroke-width="2"/>
      ${lineMarkup}
    </svg>
  `;

  const imagePath = path.join(outputDirectory, `${sample.name}.png`);

  const imageBuffer = await sharp(Buffer.from(svg)).png().toBuffer();
  await fs.writeFile(imagePath, imageBuffer);

  console.log(`Image: ${imagePath}`);
  console.log("Expected:");
  console.log(sample.lines.join("\n"));

  try {
    const result = await recognizeDocumentPage({
      imageBuffer,
      pageNumber: 1,
    });

    console.log("\nGemini OCR result:");
    console.log(result.text || "[No text extracted]");

    const expected = normalize(sample.lines.join(" "));
    const actual = normalize(result.text);

    const expectedWords = expected.split(" ");
    const actualWords = new Set(actual.split(" "));
    const matched = expectedWords.filter((word) =>
      actualWords.has(word),
    ).length;

    console.log(
      `\nWord coverage: ${matched}/${expectedWords.length} (${Math.round(
        (matched / expectedWords.length) * 100,
      )}%)`,
    );
  } catch (error) {
    console.error(
      "OCR evaluation failed:",
      error instanceof Error ? error.message : String(error),
    );
  }
}
