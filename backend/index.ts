import "dotenv/config";
import app from "./app.js";
import pool from "./config/db.js";
import redis from "./shared/redis/redis.js";
import bullmqRedis from "./shared/redis/bullmq-connection.js";
import { env } from "./lib/env.js";

const PORT = env.PORT || 8000;

const workerClosers: Array<() => Promise<void>> = [];

async function startWorkers(): Promise<void> {
  const media = await import("./workers/media.worker.js");
  workerClosers.push(media.closeMediaWorker);

  const analysis = await import("./workers/analysis.worker.js");
  workerClosers.push(analysis.closeAnalysisWorker);

  const face = await import("./workers/face.worker.js");
  workerClosers.push(face.closeFaceWorker);

  const embedding = await import("./workers/embedding.worker.js");
  workerClosers.push(embedding.closeEmbeddingWorker);

  const document = await import("./workers/document.worker.js");
  workerClosers.push(document.closeDocumentWorker);

  const audio = await import("./workers/audio.worker.js");
  workerClosers.push(audio.closeAudioWorker);

  const video = await import("./workers/video.worker.js");
  workerClosers.push(video.closeVideoWorker);

  const deletion = await import("./workers/media-deletion.worker.js");
  workerClosers.push(deletion.closeMediaDeletionWorker);
}

let httpServer: ReturnType<typeof app.listen> | undefined;
let shutdownPromise: Promise<void> | undefined;

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (shutdownPromise) return shutdownPromise;

  shutdownPromise = (async () => {
    console.log(`Received ${signal}. Starting graceful shutdown...`);

    let shutdownFailed = false;

    // Stop accepting new HTTP requests before draining background work.
    if (httpServer) {
      try {
        await new Promise<void>((resolve, reject) => {
          httpServer!.close((error) => {
            if (error) reject(error);
            else resolve();
          });
        });
        console.log("HTTP server closed.");
      } catch (error) {
        shutdownFailed = true;
        console.error("HTTP server shutdown failed:", error);
      }
    }

    // Stop workers and wait for their active jobs to finish.
    const workerResults = await Promise.allSettled(
      workerClosers.map((closeWorker) => closeWorker()),
    );

    workerResults.forEach((result, index) => {
      if (result.status === "rejected") {
        shutdownFailed = true;
        console.error(`Worker ${index + 1} shutdown failed:`, result.reason);
      }
    });

    // Close every queue independently, even if one import or close fails.
    const queueResults = await Promise.allSettled([
      import("./queues/media.queue.js").then((m) => m.default.close()),
      import("./queues/analysis.queue.js").then((m) => m.default.close()),
      import("./queues/face.queue.js").then((m) => m.faceQueue.close()),
      import("./queues/embedding.queue.js").then((m) => m.default.close()),
      import("./queues/document-processing.queue.js").then((m) =>
        m.default.close(),
      ),
      import("./queues/audio-processing.queue.js").then((m) =>
        m.default.close(),
      ),
      import("./queues/video-processing.queue.js").then((m) =>
        m.default.close(),
      ),
    ]);

    queueResults.forEach((result, index) => {
      if (result.status === "rejected") {
        shutdownFailed = true;
        console.error(`Queue ${index + 1} shutdown failed:`, result.reason);
      }
    });

    // Shared connections must remain available until workers and queues close.
    const connectionResults = await Promise.allSettled([
      redis.quit(),
      bullmqRedis.quit(),
      pool.end(),
    ]);

    connectionResults.forEach((result, index) => {
      if (result.status === "rejected") {
        shutdownFailed = true;
        console.error(
          `Connection ${index + 1} shutdown failed:`,
          result.reason,
        );
      }
    });

    process.exitCode = shutdownFailed ? 1 : 0;

    console.log(
      shutdownFailed
        ? "Graceful shutdown completed with errors."
        : "Graceful shutdown completed successfully.",
    );
  })();

  return shutdownPromise;
}

async function startServer() {
  if (!env.DATABASE_URL) {
    throw new Error("DATABASE_URL is missing. Add it to your .env file.");
  }

  if (!env.JWT_SECRET) {
    throw new Error("JWT_SECRET is missing. Add it to your .env file.");
  }

  const dbCheck = await pool.query(`
    SELECT
      current_database() AS database_name,
      current_user AS database_user,
      current_schema() AS current_schema,
      current_setting('search_path') AS search_path,
      to_regclass('public.users') AS users_table,
      to_regclass('public.media_files') AS media_files_table,
      to_regclass('public.media_analysis') AS media_analysis_table,
      to_regclass('public.media_deletion_jobs') AS deletion_jobs_table,
      to_regclass('public.media_storage_objects') AS storage_objects_table
  `);

  console.log("========== DATABASE DIAGNOSTICS ==========");
  console.log(dbCheck.rows[0]);
  console.log("==========================================");

  console.log("PostgreSQL connected successfully!");

  await startWorkers();

  console.log("All background workers initialized.");

  httpServer = app.listen(PORT, () => {
    console.log(`Server is running on PORT ${PORT}`);
  });
}

process.once("SIGTERM", () => {
  void shutdown("SIGTERM");
});

process.once("SIGINT", () => {
  void shutdown("SIGINT");
});

startServer().catch(async (error) => {
  console.error("Could not start the server:", error);
  await shutdown("SIGTERM");
  process.exitCode = 1;
});

// index.ts : starts the actual server.
