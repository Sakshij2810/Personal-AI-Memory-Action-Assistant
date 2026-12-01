// backend/queues/embedding.queue.ts

import { Queue } from "bullmq";
import bullmqRedis from "../shared/redis/bullmq-connection.js";

export interface GenerateEmbeddingJobData {
  mediaId: string;
  userId: string;
}

const embeddingQueue = new Queue<GenerateEmbeddingJobData>("memory-embedding", {
  connection: bullmqRedis,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: "exponential",
      delay: 2000,
    },
    removeOnComplete: 1000,
    removeOnFail: 5000,
  },
});

export default embeddingQueue;
