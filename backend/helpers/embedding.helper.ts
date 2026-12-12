import { createHash } from "node:crypto";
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

export async function enqueueEmbeddingJob(
  mediaId: string,
  userId: string,
  options?: { manualDescription: string | null },
) {
  // Each manual-description revision gets its own job. This prevents an
  // already-active general embedding job from swallowing a newer edit.
  const jobId = options
    ? `embedding-${mediaId}-manual-${createHash("sha256")
        .update(options.manualDescription ?? "")
        .digest("hex")
        .slice(0, 24)}`
    : `embedding-${mediaId}`;

  const existing = await embeddingQueue.getJob(jobId);

  if (existing) {
    const state = await existing.getState();

    if (ACTIVE_STATES.includes(state)) {
      return existing;
    }

    if (state === "failed" || state === "completed") {
      await existing.remove();
    } else {
      return existing;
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
      const manualDescription = item.manual_description?.trim();

      if (manualDescription) {
        const manualHash = createHash("sha256")
          .update(manualDescription)
          .digest("hex")
          .slice(0, 24);
        const manualJob = await embeddingQueue.getJob(
          `embedding-${item.id}-manual-${manualHash}`,
        );

        if (manualJob && (await manualJob.getState()) !== "completed") {
          continue;
        }
      }

      const jobId = `embedding-${item.id}`;
      const existing = await embeddingQueue.getJob(jobId);

      if (existing) {
        const state = await existing.getState();

        // Never automatically retry permanently failed jobs.
        if (state !== "completed") continue;

        // The initial recovery query may be stale: the worker could have
        // completed this media while recovery was inspecting the queue.
        // Refresh the database state before removing a completed job.
        const stillNeedsEmbeddings = await findMediaNeedingEmbeddings();

        const isStillMissing = stillNeedsEmbeddings.some(
          (candidate) =>
            candidate.id === item.id &&
            candidate.user_id === item.user_id,
        );

        if (!isStillMissing) continue;

        await existing.remove();
      }

      await enqueueEmbeddingJob(item.id, item.user_id);
    } catch (error) {
      console.error(`Embedding recovery failed for ${item.id}:`, error);
    }
  }

  return media.length;
}
