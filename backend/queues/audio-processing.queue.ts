import { Queue } from "bullmq";
import bullmqRedis from "../shared/redis/bullmq-connection.js";

export interface ProcessAudioJobData {
  mediaId: string;
  userId: string;
}

const audioProcessingQueue = new Queue<ProcessAudioJobData>(
  "audio-processing",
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

export default audioProcessingQueue;
