import express, { type ErrorRequestHandler } from "express";
import multer from "multer";
import request from "supertest";
import fs from "node:fs/promises";
import path from "node:path";

import { beforeEach, afterEach, describe, expect, it } from "vitest";

import {
  uploadDocuments,
  documentStorageDir,
} from "../middleware/document-multer.js";

const app = express();

app.post("/upload", uploadDocuments.array("documents", 10), (req, res) => {
  const files = req.files as Express.Multer.File[];

  res.status(201).json({
    success: true,
    files: files.map((file) => ({
      filename: file.filename,
      originalname: file.originalname,
      mimetype: file.mimetype,
      size: file.size,
    })),
  });
});

const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;

    res.status(status).json({
      success: false,
      message: err.message,
    });
    return;
  }

  if (
    err instanceof Error &&
    err.message === "Only PDF documents are allowed."
  ) {
    res.status(400).json({
      success: false,
      message: err.message,
    });
    return;
  }

  res.status(500).json({
    success: false,
    message: "Internal server error.",
  });
};

app.use(errorHandler);

const filesBeforeTest = new Set<string>();

beforeEach(async () => {
  await fs.mkdir(documentStorageDir, { recursive: true });

  const files = await fs.readdir(documentStorageDir);

  filesBeforeTest.clear();

  for (const file of files) {
    filesBeforeTest.add(file);
  }
});

afterEach(async () => {
  const files = await fs.readdir(documentStorageDir);

  await Promise.all(
    files
      .filter((file) => !filesBeforeTest.has(file))
      .map((file) =>
        fs.rm(path.join(documentStorageDir, file), { force: true }),
      ),
  );
});

describe("Document upload middleware", () => {
  describe("Supported formats", () => {
    it.each([
      ["PDF", "document.pdf", "application/pdf"],
    ])("accepts %s files", async (_format, filename, contentType) => {
      const response = await request(app)
        .post("/upload")
        .attach("documents", Buffer.from("test document content"), {
          filename,
          contentType,
        });

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.files).toHaveLength(1);
      expect(response.body.files[0].mimetype).toBe(contentType);

      const storedFile = response.body.files[0];

      await expect(
        fs.access(path.join(documentStorageDir, storedFile.filename)),
      ).resolves.toBeUndefined();
    });
  });

  it.each([
    ["JPEG", "document.jpg", "image/jpeg"],
    ["PNG", "document.png", "image/png"],
    ["WEBP", "document.webp", "image/webp"],
  ])("rejects %s images from document uploads", async (_format, filename, contentType) => {
    const response = await request(app)
      .post("/upload")
      .attach("documents", Buffer.from("image content"), {
        filename,
        contentType,
      });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe("Only PDF documents are allowed.");
  });

  it("rejects unsupported MIME types", async () => {
    const response = await request(app)
      .post("/upload")
      .attach("documents", Buffer.from("plain text"), {
        filename: "document.txt",
        contentType: "text/plain",
      });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe(
      "Only PDF documents are allowed.",
    );
  });

  it("rejects files larger than 20 MB", async () => {
    const largeBuffer = Buffer.alloc(20 * 1024 * 1024 + 1);

    const response = await request(app)
      .post("/upload")
      .attach("documents", largeBuffer, {
        filename: "large-document.pdf",
        contentType: "application/pdf",
      });

    expect(response.status).toBe(413);
    expect(response.body.success).toBe(false);
  });

  it("rejects more than 10 files in one request", async () => {
    let uploadRequest = request(app).post("/upload");

    for (let i = 0; i < 11; i++) {
      uploadRequest = uploadRequest.attach(
        "documents",
        Buffer.from(`document ${i}`),
        {
          filename: `document-${i}.pdf`,
          contentType: "application/pdf",
        },
      );
    }

    const response = await uploadRequest;

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
  });
});
