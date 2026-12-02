import documentProcessingQueue from "../queues/document-processing.queue.js";
import {
  findDocumentsNeedingProcessing,
  type DocumentJob,
} from "../services/documents/document.repository.js";

const ACTIVE_JOB_STATES = [
  "waiting",
  "active",
  "delayed",
  "waiting-children",
  "paused",
  "prioritized",
];

export interface UploadedDocument {
  id: string;
  user_id: string;
}

export const enqueueDocumentProcessingJobs = async (
  documents: UploadedDocument[],
) => {
  const jobs = documents.map((document) => ({
    name: "process-document",
    data: {
      mediaId: document.id,
      userId: document.user_id,
    },
    opts: {
      jobId: `document-${document.id}`,
    },
  }));

  return documentProcessingQueue.addBulk(jobs);
};

export const enqueueDocumentProcessingJob = async (
  mediaId: string,
  userId: string,
) => {
  const jobId = `document-${mediaId}`;
  const existingJob = await documentProcessingQueue.getJob(jobId);

  if (existingJob) {
    const state = await existingJob.getState();

    if (ACTIVE_JOB_STATES.includes(state)) {
      return existingJob;
    }

    await existingJob.remove();
  }

  return documentProcessingQueue.add(
    "process-document",
    { mediaId, userId },
    { jobId },
  );
};

export const recoverUnqueuedDocumentJobs = async (): Promise<number> => {
  const documents: DocumentJob[] =
    await findDocumentsNeedingProcessing();

  let enqueued = 0;

  for (const document of documents) {
    try {
      await enqueueDocumentProcessingJob(
        document.mediaId,
        document.userId,
      );

      enqueued += 1;
    } catch (error) {
      console.error(
        `Document processing recovery failed for ${document.mediaId}:`,
        error,
      );
    }
  }

  return enqueued;
};
