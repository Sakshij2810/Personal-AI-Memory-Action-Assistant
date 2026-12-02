import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import crypto from "node:crypto";

import pool from "../config/db.js";
import { assertTestDatabase } from "./setup/test-db.js";
import {
  createAnalysisRecord,
  updateAnalysisResult,
} from "../services/ai/image-analysis/analysis.repository.js";
import {
  saveMemoryEmbedding,
  findMediaNeedingEmbeddings,
  searchMemoriesByVector,
  searchMemoriesByKeyword,
  searchMemoriesByMetadata,
} from "../services/ai/rag/vector-store/embedding.repository.js";

describe("Memory embedding repository integration tests", () => {
  let userId: string;
  let mediaId: string;

  const createEmbedding = (hash: string) => ({
    values: Array.from({ length: 768 }, (_, index) => index / 768),
    contentHash: hash.repeat(64).slice(0, 64),
    model: "gemini-embedding-2",
    provider: "gemini" as const,
    dimensions: 768 as const,
  });

  beforeAll(async () => {
    await assertTestDatabase();
  });

  beforeEach(async () => {
    const uid = `embedding-test-${crypto.randomUUID()}`;

    const user = await pool.query(
      `INSERT INTO users (firebase_uid, email, display_name)
       VALUES ($1, $2, $3) RETURNING id`,
      [uid, `${uid}@example.com`, "Embedding Test"],
    );

    userId = user.rows[0].id;

    const media = await pool.query(
      `INSERT INTO media_files
       (user_id, filename, storage_key, mime_type, file_size)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [userId, "embedding.jpg", `${uid}.jpg`, "image/jpeg", 1024],
    );

    mediaId = media.rows[0].id;

    await createAnalysisRecord(mediaId, "gemini", "gemini-3.5-flash-lite");

    await updateAnalysisResult(
      mediaId,
      {
        description: "A family celebrating a birthday indoors.",
        labels: [{ name: "birthday", confidence: 0.95 }],
      },
      "gemini",
      "gemini-3.5-flash-lite",
    );
  });

  afterEach(async () => {
    await pool.query("DELETE FROM users WHERE id = $1", [userId]);
  });

  afterAll(async () => {
    await pool.end();
  });

  it("saves a text embedding", async () => {
    await saveMemoryEmbedding({
      userId,
      mediaId,
      type: "text",
      content: "A family celebrating a birthday indoors.",
      embedding: createEmbedding("a"),
    });

    const result = await pool.query(
      `SELECT embedding_type, status, dimensions, content
       FROM memory_embeddings WHERE media_file_id = $1`,
      [mediaId],
    );

    expect(result.rowCount).toBe(1);
    expect(result.rows[0]).toMatchObject({
      embedding_type: "text",
      status: "completed",
      dimensions: 768,
      content: "A family celebrating a birthday indoors.",
    });
  });

  it("saves an image embedding", async () => {
    await saveMemoryEmbedding({
      userId,
      mediaId,
      type: "image",
      content: null,
      embedding: createEmbedding("b"),
    });

    const result = await pool.query(
      `SELECT embedding_type, status, dimensions
       FROM memory_embeddings WHERE media_file_id = $1`,
      [mediaId],
    );

    expect(result.rowCount).toBe(1);
    expect(result.rows[0]).toMatchObject({
      embedding_type: "image",
      status: "completed",
      dimensions: 768,
    });
  });

  it("updates an embedding when its content hash changes", async () => {
    const first = createEmbedding("c");

    await saveMemoryEmbedding({
      userId,
      mediaId,
      type: "text",
      content: "Original description",
      embedding: first,
    });

    await saveMemoryEmbedding({
      userId,
      mediaId,
      type: "text",
      content: "Updated description",
      embedding: createEmbedding("d"),
    });

    const result = await pool.query(
      `SELECT content, attempt_count
       FROM memory_embeddings
       WHERE media_file_id = $1 AND embedding_type = 'text'`,
      [mediaId],
    );

    expect(result.rowCount).toBe(1);
    expect(result.rows[0].content).toBe("Updated description");
    expect(result.rows[0].attempt_count).toBe(1);
  });

  it("does not update an unchanged completed embedding", async () => {
    const embedding = createEmbedding("e");

    const input = {
      userId,
      mediaId,
      type: "text" as const,
      content: "Same description",
      embedding,
    };

    await saveMemoryEmbedding(input);
    await saveMemoryEmbedding(input);

    const result = await pool.query(
      `SELECT attempt_count FROM memory_embeddings
       WHERE media_file_id = $1 AND embedding_type = 'text'`,
      [mediaId],
    );

    expect(result.rows[0].attempt_count).toBe(0);
  });

  it("finds media missing required embeddings", async () => {
    let pending = await findMediaNeedingEmbeddings();
    expect(pending.some((item) => item.id === mediaId)).toBe(true);

    await saveMemoryEmbedding({
      userId,
      mediaId,
      type: "text",
      content: "A family celebrating a birthday indoors.",
      embedding: createEmbedding("f"),
    });

    await saveMemoryEmbedding({
      userId,
      mediaId,
      type: "image",
      content: null,
      embedding: createEmbedding("g"),
    });

    pending = await findMediaNeedingEmbeddings();
    expect(pending.some((item) => item.id === mediaId)).toBe(false);
  });

  it("returns semantically similar memories", async () => {
    const values = Array(768).fill(0);
    values[0] = 1;

    await saveMemoryEmbedding({
      userId,
      mediaId,
      type: "text",
      content: "A family celebrating a birthday indoors.",
      embedding: {
        ...createEmbedding("h"),
        values,
      },
    });

    const results = await searchMemoriesByVector({
      userId,
      embedding: values,
      limit: 10,
      minSimilarity: 0.9,
    });

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      mediaId,
      content: "A family celebrating a birthday indoors.",
      embeddingType: "text",
    });
    expect(results[0].similarity).toBeGreaterThanOrEqual(0.9);
  });

  it("does not return another user's memories", async () => {
    const otherUid = `embedding-other-${crypto.randomUUID()}`;

    const otherUser = await pool.query(
      `INSERT INTO users (firebase_uid, email, display_name)
       VALUES ($1, $2, $3) RETURNING id`,
      [otherUid, `${otherUid}@example.com`, "Other User"],
    );

    const otherUserId = otherUser.rows[0].id;

    try {
      const otherMedia = await pool.query(
        `INSERT INTO media_files
         (user_id, filename, storage_key, mime_type, file_size)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [otherUserId, "other.jpg", `${otherUid}.jpg`, "image/jpeg", 1024],
      );

      const values = Array(768).fill(0);
      values[0] = 1;

      await saveMemoryEmbedding({
        userId: otherUserId,
        mediaId: otherMedia.rows[0].id,
        type: "text",
        content: "Private memory belonging to another user.",
        embedding: {
          ...createEmbedding("i"),
          values,
        },
      });

      const results = await searchMemoriesByVector({
        userId,
        embedding: values,
        minSimilarity: 0,
      });

      expect(results).toHaveLength(0);
    } finally {
      await pool.query("DELETE FROM users WHERE id = $1", [otherUserId]);
    }
  });

  it("enforces minimum similarity", async () => {
    const stored = Array(768).fill(0);
    stored[0] = 1;

    await saveMemoryEmbedding({
      userId,
      mediaId,
      type: "text",
      content: "Birthday celebration.",
      embedding: {
        ...createEmbedding("j"),
        values: stored,
      },
    });

    const query = Array(768).fill(0);
    query[1] = 1;

    const results = await searchMemoriesByVector({
      userId,
      embedding: query,
      minSimilarity: 0.9,
    });

    expect(results).toHaveLength(0);
  });

  it("rejects invalid query embeddings", async () => {
    await expect(
      searchMemoriesByVector({
        userId,
        embedding: [1, 2, 3],
      }),
    ).rejects.toThrow("768-dimensional");
  });

  it("rejects invalid search limits", async () => {
    await expect(
      searchMemoriesByVector({
        userId,
        embedding: Array(768).fill(0),
        limit: 100,
      }),
    ).rejects.toThrow("between 1 and 50");
  });

  it("returns keyword-matched memories from descriptions and labels", async () => {
    const results = await searchMemoriesByKeyword({
      userId,
      query: "birthday celebration",
      limit: 10,
    });

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      mediaId,
      filename: "embedding.jpg",
      description: "A family celebrating a birthday indoors.",
    });
    expect(results[0].rank).toBeGreaterThan(0);
  });

  it("does not return another user's keyword matches", async () => {
    const otherUid = `keyword-other-${crypto.randomUUID()}`;

    const otherUser = await pool.query(
      `INSERT INTO users (firebase_uid, email, display_name)
       VALUES ($1, $2, $3) RETURNING id`,
      [otherUid, `${otherUid}@example.com`, "Other User"],
    );

    const otherUserId = otherUser.rows[0].id;

    try {
      const otherMedia = await pool.query(
        `INSERT INTO media_files
         (user_id, filename, storage_key, mime_type, file_size)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [otherUserId, "private.jpg", `${otherUid}.jpg`, "image/jpeg", 1024],
      );

      await createAnalysisRecord(
        otherMedia.rows[0].id,
        "gemini",
        "gemini-3.5-flash-lite",
      );

      await updateAnalysisResult(
        otherMedia.rows[0].id,
        {
          description: "A private birthday celebration.",
          labels: [{ name: "birthday", confidence: 0.99 }],
        },
        "gemini",
        "gemini-3.5-flash-lite",
      );

      const results = await searchMemoriesByKeyword({
        userId,
        query: "birthday",
      });

      expect(
        results.some((item) => item.mediaId === otherMedia.rows[0].id),
      ).toBe(false);
    } finally {
      await pool.query("DELETE FROM users WHERE id = $1", [otherUserId]);
    }
  });

  it("rejects empty keyword queries", async () => {
    await expect(
      searchMemoriesByKeyword({ userId, query: "   " }),
    ).rejects.toThrow("cannot be empty");
  });

  it("rejects invalid keyword search limits", async () => {
    await expect(
      searchMemoriesByKeyword({
        userId,
        query: "birthday",
        limit: 100,
      }),
    ).rejects.toThrow("between 1 and 50");
  });

  it("filters memories by MIME type", async () => {
    const results = await searchMemoriesByMetadata({
      userId,
      mimeType: "image/jpeg",
    });

    expect(results).toHaveLength(1);
    expect(results[0].mediaId).toBe(mediaId);
  });

  it("filters memories by filename", async () => {
    const results = await searchMemoriesByMetadata({
      userId,
      filename: "embedding",
    });

    expect(results).toHaveLength(1);
    expect(results[0].filename).toBe("embedding.jpg");
  });

  it("filters memories by upload date range", async () => {
    const results = await searchMemoriesByMetadata({
      userId,
      fromDate: new Date(Date.now() - 60_000),
      toDate: new Date(Date.now() + 60_000),
    });

    expect(results).toHaveLength(1);
    expect(results[0].mediaId).toBe(mediaId);
  });

  it("does not return another user's media", async () => {
    const results = await searchMemoriesByMetadata({
      userId,
      limit: 50,
    });

    expect(results.every((item) => item.mediaId === mediaId)).toBe(true);
  });

  it("rejects invalid date ranges", async () => {
    await expect(
      searchMemoriesByMetadata({
        userId,
        fromDate: new Date("2026-12-03"),
        toDate: new Date("2026-12-01"),
      }),
    ).rejects.toThrow("fromDate cannot be later than toDate");
  });

  it("rejects invalid structured search limits", async () => {
    await expect(
      searchMemoriesByMetadata({
        userId,
        limit: 100,
      }),
    ).rejects.toThrow("between 1 and 50");
  });
});
