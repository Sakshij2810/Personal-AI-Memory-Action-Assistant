import embeddingQueue from "../queues/embedding.queue.js";
import { findMediaNeedingEmbeddings } from "../services/ai/rag/vector-store/embedding.repository.js";

const ACTIVE_STATES = [
  "waiting",
  "active",
  "delayed",
  "waiting-children",
  "paused",
  "prioritized",
];

export async function enqueueEmbeddingJob(mediaId: string, userId: string) {
  const jobId = `embedding-${mediaId}`;
  const existing = await embeddingQueue.getJob(jobId);

  if (existing) {
    const state = await existing.getState();

    if (ACTIVE_STATES.includes(state)) {
      return existing;
    }

    if (state === "failed" || state === "completed") {
      await existing.remove();
    }
  }

  return embeddingQueue.add(
    "generate-memory-embeddings",
    { mediaId, userId },
    { jobId },
  );
}

export async function recoverUnqueuedEmbeddingJobs() {
  const media = await findMediaNeedingEmbeddings();

  for (const item of media) {
    try {
      const jobId = `embedding-${item.id}`;
      const existing = await embeddingQueue.getJob(jobId);

      if (existing) {
        const state = await existing.getState();

        // Never automatically retry permanently failed jobs.
        if (state !== "completed") continue;

        await existing.remove();
      }

      await enqueueEmbeddingJob(item.id, item.user_id);
    } catch (error) {
      console.error(`Embedding recovery failed for ${item.id}:`, error);
    }
  }

  return media.length;
}
