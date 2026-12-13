import { getMediaStorage } from "../services/storage/storage.service.js";
import {
  claimMediaDeletionJob,
  completeMediaDeletionJob,
  retryMediaDeletionJob,
  renewMediaDeletionLease,
} from "../services/media-quota/media-deletion.repository.js";

const POLL_INTERVAL_MS = 5_000;

let pollInterval: ReturnType<typeof setInterval> | undefined;
let isRunning = false;
let isClosing = false;
let activeRun: Promise<void> | undefined;

async function processDeletionJob(): Promise<void> {
  const job = await claimMediaDeletionJob();

  if (!job) return;

  console.log(
    `Processing media deletion job ${job.id} for media ${job.mediaId} (attempt ${job.attempts}).`,
  );

  try {
    const storage = getMediaStorage();

    for (const object of job.objects) {
      await renewMediaDeletionLease(job.id, job.leaseToken);
      await storage.deleteFile(object.area, object.key);
    }

    for (const prefix of job.prefixes) {
      await renewMediaDeletionLease(job.id, job.leaseToken);
      await storage.deletePrefix(prefix.area, prefix.prefix);
    }

    await completeMediaDeletionJob(job.id, job.leaseToken);

    console.log(`Media deletion job ${job.id} completed.`);
  } catch (error) {
    console.error(`Media deletion job ${job.id} failed:`, error);

    try {
      await retryMediaDeletionJob(job.id, job.leaseToken, error);

      console.log(`Media deletion job ${job.id} scheduled for retry.`);
    } catch (retryError) {
      // A lost lease must not be overwritten by a stale worker.
      console.error(
        `Could not schedule retry for media deletion job ${job.id}:`,
        retryError,
      );
    }
  }
}

async function runDeletionWorker(): Promise<void> {
  if (isRunning || isClosing) return;

  isRunning = true;

  activeRun = (async () => {
    try {
      // Process one job per poll. The next poll picks up additional work.
      await processDeletionJob();
    } catch (error) {
      console.error("Media deletion worker polling failed:", error);
    }
  })();

  try {
    await activeRun;
  } finally {
    activeRun = undefined;
    isRunning = false;
  }
}

export function startMediaDeletionWorker(): void {
  if (pollInterval || isClosing) return;

  console.log("Media deletion worker started.");

  void runDeletionWorker();

  pollInterval = setInterval(() => {
    void runDeletionWorker();
  }, POLL_INTERVAL_MS);
}

export async function closeMediaDeletionWorker(): Promise<void> {
  isClosing = true;

  if (pollInterval) {
    clearInterval(pollInterval);
    pollInterval = undefined;
  }

  if (activeRun) {
    await activeRun;
  }

  console.log("Media deletion worker closed.");
}

// Importing this module starts the worker in the application process.
startMediaDeletionWorker();
