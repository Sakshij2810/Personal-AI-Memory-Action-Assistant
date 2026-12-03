import audioProcessingQueue from "../queues/audio-processing.queue.js";
import { findAudioVideoNeedingProcessing } from "../services/audio-video/audio-video.repository.js";

const ACTIVE_JOB_STATES = [
  "waiting",
  "active",
  "delayed",
  "waiting-children",
  "paused",
  "prioritized",
];

export const enqueueAudioProcessingJob = async (
  mediaId: string,
  userId: string,
) => {
  const jobId = `audio-${mediaId}`;
  const existingJob = await audioProcessingQueue.getJob(jobId);

  if (existingJob) {
    const state = await existingJob.getState();

    if (ACTIVE_JOB_STATES.includes(state)) {
      return existingJob;
    }

    await existingJob.remove();
  }

  return audioProcessingQueue.add(
    "process-audio",
    { mediaId, userId },
    { jobId },
  );
};

export const recoverUnqueuedAudioJobs = async (): Promise<number> => {
  const media = await findAudioVideoNeedingProcessing("audio");
  let enqueued = 0;

  for (const item of media) {
    try {
      await enqueueAudioProcessingJob(item.mediaId, item.userId);
      enqueued += 1;
    } catch (error) {
      console.error(
        `Audio processing recovery failed for ${item.mediaId}:`,
        error,
      );
    }
  }

  return enqueued;
};
