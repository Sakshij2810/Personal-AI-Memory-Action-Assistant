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
  saveDocumentChunkEmbeddings,
  findMediaNeedingEmbeddings,
  searchMemoriesByVector,
  searchMemoriesByKeyword,
  searchMemoriesByMetadata,
} from "../services/ai/rag/vector-store/embedding.repository.js";

describe("Memory embedding repository integration tests", () => {
  let userId: string;
  let mediaId: string;
  let foreignUserIds: string[] = [];

  const createEmbedding = (hash: string) => ({
    values: Array.from({ length: 768 }, (_, index) => index / 768),
    contentHash: hash.repeat(64).slice(0, 64),
    model: "gemini-embedding-2",
    provider: "gemini" as const,
    dimensions: 768 as const,
  });

  const createPersonAssociation = async (
    targetMediaId: string,
    name: string,
    ownerUserId: string = userId,
  ): Promise<string> => {
    const personResult = await pool.query(
      `INSERT INTO people (user_id, name)
       VALUES ($1, $2) RETURNING id`,
      [ownerUserId, name],
    );
    const personId = personResult.rows[0].id;

    const faceEmbedding = Array.from(
      { length: 128 },
      (_, index) => (index + 1) / 128,
    );

    const faceResult = await pool.query(
      `INSERT INTO detected_faces (
         media_file_id, face_number, bounding_box,
         detection_confidence, embedding, crop_key
       )
       VALUES ($1, 1, $2::jsonb, 0.95, $3::vector, $4)
       RETURNING id`,
      [
        targetMediaId,
        JSON.stringify({ x: 10, y: 20, width: 100, height: 100 }),
        `[${faceEmbedding.join(",")}]`,
        `${crypto.randomUUID()}.webp`,
      ],
    );

    await pool.query(
      `INSERT INTO person_faces (person_id, face_id)
       VALUES ($1, $2)`,
      [personId, faceResult.rows[0].id],
    );

    return personId;
  };

  const createUnassignedBirthdayMedia = async (): Promise<string> => {
    const uid = crypto.randomUUID();
    const media = await pool.query(
      `INSERT INTO media_files
       (user_id, filename, storage_key, mime_type, file_size)
       VALUES ($1, $2, $3, 'image/jpeg', 1024)
       RETURNING id`,
      [userId, `unassigned-${uid}.jpg`, `${uid}.jpg`],
    );
    const unassignedMediaId = media.rows[0].id;

    await createAnalysisRecord(
      unassignedMediaId,
      "gemini",
      "gemini-3.5-flash-lite",
    );
    await updateAnalysisResult(
      unassignedMediaId,
      {
        description: "A family celebrating a birthday indoors.",
        labels: [{ name: "birthday", confidence: 0.95 }],
      },
      "gemini",
      "gemini-3.5-flash-lite",
    );

    return unassignedMediaId;
  };

  beforeAll(async () => {
    await assertTestDatabase();
  });

  beforeEach(async () => {
    foreignUserIds = [];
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

    for (const foreignUserId of foreignUserIds) {
      await pool.query("DELETE FROM users WHERE id = $1", [foreignUserId]);
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  it("rejects cross-user person-face associations in every retrieval strategy", async () => {
    const uid = `embedding-foreign-${crypto.randomUUID()}`;
    const foreignUser = await pool.query(
      `INSERT INTO users (firebase_uid, email, display_name)
       VALUES ($1, $2, $3) RETURNING id`,
      [uid, `${uid}@example.com`, "Foreign Embedding Test"],
    );

    const foreignUserId = foreignUser.rows[0].id;
    foreignUserIds.push(foreignUserId);

    // Deliberately associate this user's detected face with another
    // user's person. Retrieval must reject this inconsistent association.
    const foreignPersonId = await createPersonAssociation(
      mediaId,
      "Foreign Person",
      foreignUserId,
    );

    const values = Array(768).fill(0);
    values[0] = 1;

    await saveMemoryEmbedding({
      userId,
      mediaId,
      type: "text",
      content: "A family celebrating a birthday indoors.",
      embedding: {
        ...createEmbedding("x"),
        values,
      },
    });

    const [vectorResults, keywordResults, metadataResults] =
      await Promise.all([
        searchMemoriesByVector({
          userId,
          embedding: values,
          limit: 10,
          minSimilarity: 0.9,
          personId: foreignPersonId,
        }),
        searchMemoriesByKeyword({
          userId,
          query: "birthday celebration",
          limit: 10,
          personId: foreignPersonId,
        }),
        searchMemoriesByMetadata({
          userId,
          personId: foreignPersonId,
          limit: 10,
        }),
      ]);

    expect(vectorResults).toHaveLength(0);
    expect(keywordResults).toHaveLength(0);
    expect(metadataResults).toHaveLength(0);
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

  it("rejects a stale manual-description embedding after an edit", async () => {
    const currentDescription = "The family celebrated Diwali in Beed.";

    await pool.query(
      `UPDATE media_files SET manual_description = $1 WHERE id = $2`,
      [currentDescription, mediaId],
    );

    await saveMemoryEmbedding({
      userId,
      mediaId,
      type: "text",
      sourceType: "manual_description",
      content: "An older family description.",
      embedding: createEmbedding("p"),
    });

    const result = await pool.query(
      `SELECT id FROM memory_embeddings
       WHERE media_file_id = $1 AND source_type = 'manual_description'`,
      [mediaId],
    );

    expect(result.rowCount).toBe(0);
  });

  it("does not recreate a manual-description embedding after the description is cleared", async () => {
    await pool.query(
      `UPDATE media_files SET manual_description = NULL WHERE id = $1`,
      [mediaId],
    );

    await saveMemoryEmbedding({
      userId,
      mediaId,
      type: "text",
      sourceType: "manual_description",
      content: "A description that has since been cleared.",
      embedding: createEmbedding("q"),
    });

    const result = await pool.query(
      `SELECT id FROM memory_embeddings
       WHERE media_file_id = $1 AND source_type = 'manual_description'`,
      [mediaId],
    );

    expect(result.rowCount).toBe(0);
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

  it("saves and reprocesses document chunks using source-aware uniqueness", async () => {
    const firstChunks = [
      {
        chunkIndex: 0,
        pageNumber: 1,
        content: "Employee benefits and leave policy.",
        startOffset: 0,
        endOffset: 35,
        embedding: createEmbedding("r"),
      },
      {
        chunkIndex: 1,
        pageNumber: 2,
        content: "Health insurance and annual leave.",
        startOffset: 36,
        endOffset: 71,
        embedding: createEmbedding("s"),
      },
    ];

    await saveDocumentChunkEmbeddings({ userId, mediaId, chunks: firstChunks });
    await saveDocumentChunkEmbeddings({ userId, mediaId, chunks: firstChunks });

    let result = await pool.query(
      `SELECT source_type, embedding_type, chunk_index, content, content_hash
       FROM memory_embeddings
       WHERE media_file_id = $1 AND source_type = 'document_pages'
       ORDER BY chunk_index`,
      [mediaId],
    );

    expect(result.rows).toHaveLength(2);
    expect(result.rows.map((row) => row.chunk_index)).toEqual([0, 1]);
    expect(result.rows.every((row) => row.source_type === "document_pages")).toBe(true);

    await saveDocumentChunkEmbeddings({
      userId,
      mediaId,
      chunks: [
        {
          ...firstChunks[0],
          content: "Updated employee benefits and leave policy.",
          endOffset: 43,
          embedding: createEmbedding("t"),
        },
      ],
    });

    result = await pool.query(
      `SELECT source_type, chunk_index, content, content_hash
       FROM memory_embeddings
       WHERE media_file_id = $1 AND source_type = 'document_pages'
       ORDER BY chunk_index`,
      [mediaId],
    );

    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      source_type: "document_pages",
      chunk_index: 0,
      content: "Updated employee benefits and leave policy.",
      content_hash: createEmbedding("t").contentHash,
    });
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

  it("recovers completed audio media until every transcript segment is embedded", async () => {
    const media = await pool.query(
      `INSERT INTO media_files
       (user_id, filename, storage_key, mime_type, file_size,
        duration_seconds, audio_processing_status)
       VALUES ($1, $2, $3, $4, $5, $6, 'completed')
       RETURNING id`,
      [userId, "recovery-audio.mp3", `${crypto.randomUUID()}.mp3`, "audio/mpeg", 1024, 8],
    );
    const audioId = media.rows[0].id;

    await pool.query(
      `INSERT INTO audio_transcript_segments
       (media_file_id, user_id, segment_index, start_seconds, end_seconds, transcript_text)
       VALUES
       ($1, $2, 0, 0.000, 2.000, 'First audio segment.'),
       ($1, $2, 1, 2.000, 4.000, 'Second audio segment.')`,
      [audioId, userId],
    );

    let pending = await findMediaNeedingEmbeddings();
    expect(pending.some((item) => item.id === audioId)).toBe(true);

    await saveMemoryEmbedding({
      userId,
      mediaId: audioId,
      type: "text",
      sourceType: "audio_transcript",
      chunkIndex: 0,
      content: "First audio segment.",
      embedding: createEmbedding("k"),
    });

    pending = await findMediaNeedingEmbeddings();
    expect(pending.some((item) => item.id === audioId)).toBe(true);

    await saveMemoryEmbedding({
      userId,
      mediaId: audioId,
      type: "text",
      sourceType: "audio_transcript",
      chunkIndex: 1,
      content: "Second audio segment.",
      embedding: createEmbedding("l"),
    });

    pending = await findMediaNeedingEmbeddings();
    expect(pending.some((item) => item.id === audioId)).toBe(false);
  });

  it("recovers completed video media until every scene is embedded", async () => {
    const media = await pool.query(
      `INSERT INTO media_files
       (user_id, filename, storage_key, mime_type, file_size,
        duration_seconds, video_processing_status)
       VALUES ($1, $2, $3, $4, $5, $6, 'completed')
       RETURNING id`,
      [userId, "recovery-video.mp4", `${crypto.randomUUID()}.mp4`, "video/mp4", 2048, 20],
    );
    const videoId = media.rows[0].id;

    await pool.query(
      `INSERT INTO video_scenes
       (media_file_id, user_id, scene_index, start_seconds, end_seconds,
        description, frame_storage_key)
       VALUES
       ($1, $2, 0, 0.000, 10.000, 'First video scene.', $3),
       ($1, $2, 1, 10.000, 20.000, 'Second video scene.', $4)`,
      [
        videoId,
        userId,
        `${videoId}/frame-000.jpg`,
        `${videoId}/frame-001.jpg`,
      ],
    );

    let pending = await findMediaNeedingEmbeddings();
    expect(pending.some((item) => item.id === videoId)).toBe(true);

    await saveMemoryEmbedding({
      userId,
      mediaId: videoId,
      type: "text",
      sourceType: "video_scene",
      chunkIndex: 0,
      content: "First video scene.",
      embedding: createEmbedding("m"),
    });

    pending = await findMediaNeedingEmbeddings();
    expect(pending.some((item) => item.id === videoId)).toBe(true);

    await saveMemoryEmbedding({
      userId,
      mediaId: videoId,
      type: "text",
      sourceType: "video_scene",
      chunkIndex: 1,
      content: "Second video scene.",
      embedding: createEmbedding("n"),
    });

    pending = await findMediaNeedingEmbeddings();
    expect(pending.some((item) => item.id === videoId)).toBe(false);
  });

  it("restricts vector search to media associated with the confirmed person", async () => {
    const personId = await createPersonAssociation(mediaId, "Alice");
    const unassignedMediaId = await createUnassignedBirthdayMedia();

    const values = Array(768).fill(0);
    values[0] = 1;

    for (const [targetMediaId, hash] of [
      [mediaId, "v"],
      [unassignedMediaId, "w"],
    ] as const) {
      await saveMemoryEmbedding({
        userId,
        mediaId: targetMediaId,
        type: "text",
        content: "A family celebrating a birthday indoors.",
        embedding: {
          ...createEmbedding(hash),
          values,
        },
      });
    }

    const results = await searchMemoriesByVector({
      userId,
      embedding: values,
      minSimilarity: 0.9,
      personId,
    });

    expect(results.map((result) => result.mediaId)).toEqual([mediaId]);
    expect(results.some((result) => result.mediaId === unassignedMediaId)).toBe(false);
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

  it("returns the current manual description in semantic search results", async () => {
    const manualDescription =
      "Swarajya Nagar family celebration in Beed.";

    await pool.query(
      `UPDATE media_files SET manual_description = $1 WHERE id = $2`,
      [manualDescription, mediaId],
    );

    const values = Array(768).fill(0);
    values[0] = 1;

    await saveMemoryEmbedding({
      userId,
      mediaId,
      type: "text",
      sourceType: "manual_description",
      content: manualDescription,
      embedding: {
        ...createEmbedding("p"),
        values,
      },
    });

    const results = await searchMemoriesByVector({
      userId,
      embedding: values,
      limit: 10,
      minSimilarity: 0.9,
    });

    const manualResult = results.find(
      (result) => result.sourceType === "manual_description",
    );

    expect(manualResult).toMatchObject({
      mediaId,
      content: manualDescription,
      manualDescription,
      sourceType: "manual_description",
    });
    expect(manualResult?.similarity).toBeGreaterThanOrEqual(0.9);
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

  it("restricts keyword search to media associated with the confirmed person", async () => {
    const personId = await createPersonAssociation(mediaId, "Alice");
    const unassignedMediaId = await createUnassignedBirthdayMedia();

    const results = await searchMemoriesByKeyword({
      userId,
      query: "birthday celebration",
      limit: 10,
      personId,
    });

    expect(results.map((result) => result.mediaId)).toContain(mediaId);
    expect(results.some((result) => result.mediaId === unassignedMediaId)).toBe(false);
    expect(results.every((result) => result.mediaId === mediaId)).toBe(true);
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

  it("finds media using only its manual description", async () => {
    const manualDescription =
      "Swarajya Nagar street celebration with family in Beed.";

    await pool.query(
      `UPDATE media_files SET manual_description = $1 WHERE id = $2`,
      [manualDescription, mediaId],
    );

    const results = await searchMemoriesByKeyword({
      userId,
      query: "Swarajya Nagar",
      limit: 10,
    });

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      mediaId,
      manualDescription,
    });
    expect(results[0].rank).toBeGreaterThan(0);
  });

  it("returns manual descriptions in structured metadata results", async () => {
    const manualDescription = "Family Haldi ceremony photos.";

    await pool.query(
      `UPDATE media_files SET manual_description = $1 WHERE id = $2`,
      [manualDescription, mediaId],
    );

    const results = await searchMemoriesByMetadata({
      userId,
      filename: "embedding.jpg",
    });

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      mediaId,
      manualDescription,
    });
  });

  it("finds matching audio transcript text with timestamp evidence", async () => {
    const media = await pool.query(
      `INSERT INTO media_files
       (user_id, filename, storage_key, mime_type, file_size,
        duration_seconds, audio_processing_status)
       VALUES ($1, $2, $3, 'audio/mpeg', 1024, 30, 'completed')
       RETURNING id`,
      [userId, "keyword-audio.mp3", `${crypto.randomUUID()}.mp3`],
    );
    const audioId = media.rows[0].id;

    await pool.query(
      `INSERT INTO audio_transcript_segments
       (media_file_id, user_id, segment_index, start_seconds, end_seconds, transcript_text)
       VALUES ($1, $2, 2, 12.500, 18.250, 'The project launch is scheduled for Friday.')`,
      [audioId, userId],
    );

    const results = await searchMemoriesByKeyword({
      userId,
      query: "project launch Friday",
    });

    const match = results.find((item) => item.mediaId === audioId);
    expect(match).toBeDefined();
    expect(match?.audioMatches).toEqual([
      {
        segmentIndex: 2,
        transcript: "The project launch is scheduled for Friday.",
        startSeconds: 12.5,
        endSeconds: 18.25,
      },
    ]);
  });

  it("finds matching video scene descriptions with timestamp and frame evidence", async () => {
    const media = await pool.query(
      `INSERT INTO media_files
       (user_id, filename, storage_key, mime_type, file_size,
        duration_seconds, video_processing_status)
       VALUES ($1, $2, $3, 'video/mp4', 2048, 60, 'completed')
       RETURNING id`,
      [userId, "keyword-video.mp4", `${crypto.randomUUID()}.mp4`],
    );
    const videoId = media.rows[0].id;

    await pool.query(
      `INSERT INTO video_scenes
       (media_file_id, user_id, scene_index, start_seconds, end_seconds,
        description, frame_storage_key)
       VALUES ($1, $2, 3, 30.000, 40.000, 'A red car drives through a mountain road.', $3)`,
      [videoId, userId, `${videoId}/frame-003.jpg`],
    );

    const results = await searchMemoriesByKeyword({
      userId,
      query: "red car mountain road",
    });

    const match = results.find((item) => item.mediaId === videoId);
    expect(match).toBeDefined();
    expect(match?.videoMatches).toHaveLength(1);
    expect(match?.videoMatches[0]).toMatchObject({
      sceneIndex: 3,
      description: "A red car drives through a mountain road.",
      startSeconds: 30,
      endSeconds: 40,
      frameStorageKey: `${videoId}/frame-003.jpg`,
    });
    expect(match?.videoMatches[0].sceneId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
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

  it("restricts metadata search to media associated with the confirmed person", async () => {
    const personId = await createPersonAssociation(mediaId, "Alice");
    const unassignedMediaId = await createUnassignedBirthdayMedia();

    const results = await searchMemoriesByMetadata({
      userId,
      personId,
      limit: 50,
    });

    expect(results.map((result) => result.mediaId)).toEqual([mediaId]);
    expect(results.some((result) => result.mediaId === unassignedMediaId)).toBe(false);
  });

  it("filters memories by MIME type", async () => {
    const results = await searchMemoriesByMetadata({
      userId,
      mimeType: "image/jpeg",
    });

    expect(results).toHaveLength(1);
    expect(results[0].mediaId).toBe(mediaId);
  });

  it("matches MIME type prefixes while preserving exact MIME matching", async () => {
    const pngMedia = await pool.query(
      `INSERT INTO media_files
       (user_id, filename, storage_key, mime_type, file_size)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id`,
      [
        userId,
        "swarajya-nagar.png",
        `${crypto.randomUUID()}.png`,
        "image/png",
        1024,
      ],
    );

    const prefixResults = await searchMemoriesByMetadata({
      userId,
      mimeType: "image/",
    });

    expect(prefixResults).toHaveLength(2);
    expect(prefixResults.map((item) => item.mimeType)).toEqual(
      expect.arrayContaining(["image/jpeg", "image/png"]),
    );

    const exactResults = await searchMemoriesByMetadata({
      userId,
      mimeType: "image/png",
    });

    expect(exactResults).toHaveLength(1);
    expect(exactResults[0].mediaId).toBe(pngMedia.rows[0].id);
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
