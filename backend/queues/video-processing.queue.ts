import { Queue } from "bullmq";
import bullmqRedis from "../shared/redis/bullmq-connection.js";

export interface ProcessVideoJobData {
  mediaId: string;
  userId: string;
}

const videoProcessingQueue = new Queue<ProcessVideoJobData>(
  "video-processing",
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

export default videoProcessingQueue;
