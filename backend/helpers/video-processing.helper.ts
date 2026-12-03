import videoProcessingQueue from "../queues/video-processing.queue.js";
import { findAudioVideoNeedingProcessing } from "../services/audio-video/audio-video.repository.js";

const ACTIVE_JOB_STATES = [
  "waiting",
  "active",
  "delayed",
  "waiting-children",
  "paused",
  "prioritized",
];

export const enqueueVideoProcessingJob = async (
  mediaId: string,
  userId: string,
) => {
  const jobId = `video-${mediaId}`;
  const existingJob = await videoProcessingQueue.getJob(jobId);

  if (existingJob) {
    const state = await existingJob.getState();

    if (ACTIVE_JOB_STATES.includes(state)) {
      return existingJob;
    }

    await existingJob.remove();
  }

  return videoProcessingQueue.add(
    "process-video",
    { mediaId, userId },
    { jobId },
  );
};

export const recoverUnqueuedVideoJobs = async (): Promise<number> => {
  const media = await findAudioVideoNeedingProcessing("video");
  let enqueued = 0;

  for (const item of media) {
    try {
      await enqueueVideoProcessingJob(item.mediaId, item.userId);
      enqueued += 1;
    } catch (error) {
      console.error(
        `Video processing recovery failed for ${item.mediaId}:`,
        error,
      );
    }
  }

  return enqueued;
};
