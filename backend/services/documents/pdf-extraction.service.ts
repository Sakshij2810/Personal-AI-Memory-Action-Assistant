import { spawn } from "node:child_process";
import {
  mkdtemp,
  rm,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { env } from "../../lib/env.js";

const SERVICE_DIRECTORY = path.dirname(fileURLToPath(import.meta.url));
const PYTHON_SCRIPT = path.resolve(
  SERVICE_DIRECTORY,
  "../../document_processor/pdf_extractor.py",
);

const PROCESS_TIMEOUT_MS = 120_000;
const MAX_STDOUT_BYTES = 10 * 1024 * 1024;
const MAX_STDERR_BYTES = 16 * 1024;

interface PDFPageResult {
  page_number: number;
  text: string;
  character_count: number;
  requires_ocr: boolean;
  rendered_image_path: string | null;
  image_width: number | null;
  image_height: number | null;
}

export interface PDFExtractionResult {
  success: true;
  source_filename: string;
  page_count: number;
  pages_requiring_ocr: number;
  pages: PDFPageResult[];
}

interface PythonErrorResult {
  success: false;
  error: string;
}

export interface PDFExtractionOutput {
  result: PDFExtractionResult;
  temporaryDirectory: string;
}

export class PDFExtractionServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PDFExtractionServiceError";
  }
}

const isValidResult = (value: unknown): value is PDFExtractionResult => {
  if (!value || typeof value !== "object") return false;

  const result = value as Record<string, unknown>;

  return (
    result.success === true &&
    typeof result.source_filename === "string" &&
    typeof result.page_count === "number" &&
    typeof result.pages_requiring_ocr === "number" &&
    Array.isArray(result.pages) &&
    result.pages.every((page: unknown) => {
      if (!page || typeof page !== "object") return false;

      const item = page as Record<string, unknown>;

      return (
        typeof item.page_number === "number" &&
        typeof item.text === "string" &&
        typeof item.character_count === "number" &&
        typeof item.requires_ocr === "boolean" &&
        (typeof item.rendered_image_path === "string" ||
          item.rendered_image_path === null) &&
        (typeof item.image_width === "number" ||
          item.image_width === null) &&
        (typeof item.image_height === "number" ||
          item.image_height === null)
      );
    })
  );
};

const runPythonExtractor = (
  inputPath: string,
  outputDirectory: string,
): Promise<PDFExtractionResult> => {
  return new Promise((resolve, reject) => {
    const configuredPython = env.DOCUMENT_PYTHON_PATH.trim();

    // Resolve paths such as .venv/bin/python from the backend directory.
    // Keep commands such as python3 unchanged so the operating system
    // can locate them through PATH on Render.
    const pythonExecutable = path.isAbsolute(configuredPython)
      ? configuredPython
      : configuredPython.includes("/")
        ? path.resolve(process.cwd(), configuredPython)
        : configuredPython;

    const child = spawn(
      pythonExecutable,
      [
        PYTHON_SCRIPT,
        "--input",
        inputPath,
        "--output-dir",
        outputDirectory,
      ],
      {
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      },
    );

    let stdout = "";
    let stderr = "";
    let settled = false;

    const finish = (
      error?: Error,
      result?: PDFExtractionResult,
    ) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);

      if (error) {
        reject(error);
      } else if (result) {
        resolve(result);
      } else {
        reject(
          new PDFExtractionServiceError(
            "Python PDF extraction returned no result.",
          ),
        );
      }
    };

    const timeout = setTimeout(() => {
      child.kill("SIGKILL");
      finish(
        new PDFExtractionServiceError(
          "PDF extraction exceeded the 120-second time limit.",
        ),
      );
    }, PROCESS_TIMEOUT_MS);

    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");

      if (Buffer.byteLength(stdout, "utf8") > MAX_STDOUT_BYTES) {
        child.kill("SIGKILL");
        finish(
          new PDFExtractionServiceError(
            "PDF extraction output exceeded the allowed size.",
          ),
        );
      }
    });

    child.stderr.on("data", (chunk: Buffer) => {
      if (Buffer.byteLength(stderr, "utf8") < MAX_STDERR_BYTES) {
        stderr += chunk.toString("utf8");
      }
    });

    child.on("error", (error) => {
      finish(
        new PDFExtractionServiceError(
          `Unable to start Python document processor: ${error.message}`,
        ),
      );
    });

    child.on("close", (code) => {
      if (settled) return;

      if (code !== 0) {
        let message = stderr.trim() || "Python PDF extraction failed.";

        try {
          const parsed = JSON.parse(stderr) as PythonErrorResult;
          if (parsed.success === false && parsed.error) {
            message = parsed.error;
          }
        } catch {
          // Preserve stderr when it is not JSON.
        }

        finish(new PDFExtractionServiceError(message));
        return;
      }

      try {
        const parsed: unknown = JSON.parse(stdout);

        if (!isValidResult(parsed)) {
          throw new Error("Unexpected extraction response structure.");
        }

        finish(undefined, parsed);
      } catch (error) {
        finish(
          new PDFExtractionServiceError(
            `Invalid response from Python document processor: ${
              error instanceof Error ? error.message : "Unknown error"
            }`,
          ),
        );
      }
    });
  });
};

export const extractPDF = async (
  inputPath: string,
): Promise<PDFExtractionOutput> => {
  const temporaryDirectory = await mkdtemp(
    path.join(os.tmpdir(), "memosphere-pdf-"),
  );

  try {
    const result = await runPythonExtractor(
      path.resolve(inputPath),
      temporaryDirectory,
    );

    return {
      result,
      temporaryDirectory,
    };
  } catch (error) {
    await rm(temporaryDirectory, { recursive: true, force: true });

    if (error instanceof PDFExtractionServiceError) {
      throw error;
    }

    throw new PDFExtractionServiceError(
      error instanceof Error
        ? error.message
        : "Unexpected PDF extraction error.",
    );
  }
};

export const cleanupPDFExtraction = async (
  temporaryDirectory: string,
): Promise<void> => {
  await rm(temporaryDirectory, {
    recursive: true,
    force: true,
  });
};
