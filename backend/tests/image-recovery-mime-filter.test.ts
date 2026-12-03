import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  poolQuery: vi.fn(),
  analysisAdd: vi.fn(),
  analysisAddBulk: vi.fn(),
  analysisGetJob: vi.fn(),
  faceAdd: vi.fn(),
  faceGetJob: vi.fn(),
  mediaAdd: vi.fn(),
  mediaAddBulk: vi.fn(),
  mediaGetJob: vi.fn(),
  updateAnalysisStatus: vi.fn(),
}));

vi.mock("../config/db.js", () => ({
  default: { query: mocks.poolQuery },
}));

vi.mock("../queues/analysis.queue.js", () => ({
  default: {
    add: mocks.analysisAdd,
    addBulk: mocks.analysisAddBulk,
    getJob: mocks.analysisGetJob,
  },
}));

vi.mock("../queues/face.queue.js", () => ({
  faceQueue: {
    add: mocks.faceAdd,
    getJob: mocks.faceGetJob,
  },
}));

vi.mock("../queues/media.queue.js", () => ({
  default: {
    add: mocks.mediaAdd,
    addBulk: mocks.mediaAddBulk,
    getJob: mocks.mediaGetJob,
  },
}));

vi.mock("../services/ai/image-analysis/analysis.repository.js", () => ({
  updateAnalysisStatus: mocks.updateAnalysisStatus,
}));

import {
  recoverUnqueuedImageAnalysisJobs,
  recoverStuckImageAnalysisJobs,
} from "../helpers/analysis.helper.js";
import {
  recoverUnqueuedFaceProcessingJobs,
  recoverStuckFaceProcessingJobs,
} from "../helpers/face.helper.js";
import {
  recoverUnqueuedMediaJobs,
  recoverStuckProcessingJobs,
} from "../helpers/thumbnail.helper.js";

const IMAGE_MIME_FILTER =
  /mime_type\s+IN\s*\(\s*'image\/jpeg'\s*,\s*'image\/png'\s*,\s*'image\/webp'\s*\)/i;

describe("image pipeline recovery MIME filters", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.poolQuery.mockResolvedValue({ rows: [], rowCount: 0 });
  });

  it.each([
    ["unqueued image analysis", recoverUnqueuedImageAnalysisJobs],
    ["stuck image analysis", recoverStuckImageAnalysisJobs],
    ["unqueued face processing", recoverUnqueuedFaceProcessingJobs],
    ["stuck face processing", recoverStuckFaceProcessingJobs],
    ["unqueued thumbnail processing", recoverUnqueuedMediaJobs],
    ["stuck thumbnail processing", recoverStuckProcessingJobs],
  ])("%s recovery selects only supported image MIME types", async (_name, recover) => {
    await recover();

    expect(mocks.poolQuery).toHaveBeenCalledOnce();
    expect(mocks.poolQuery.mock.calls[0][0]).toMatch(IMAGE_MIME_FILTER);
  });
});
