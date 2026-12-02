import { Queue } from "bullmq";
import bullmqRedis from "../shared/redis/bullmq-connection.js";

export interface ProcessDocumentJobData {
  mediaId: string;
  userId: string;
}

const documentProcessingQueue = new Queue<ProcessDocumentJobData>(
  "document-processing",
  {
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
  },
);

export default documentProcessingQueue;
