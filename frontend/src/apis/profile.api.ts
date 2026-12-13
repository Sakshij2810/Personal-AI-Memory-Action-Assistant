import api from "../utils/axios";
import { server_base_endpoints } from "../utils/server_base_endpoints";

export interface UploadLimits {
  images: { perUser: number; maxFileSizeMB: number; maxFilesPerUpload: number };
  documents: { perUser: number; maxFileSizeMB: number; maxFilesPerUpload: number };
  audio: { perUser: number; maxFileSizeMB: number; maxDurationMinutes: number };
  videos: { perUser: number; maxFileSizeMB: number; maxDurationMinutes: number };
  storage: { maxMB: number };
}

export async function getUploadLimits(): Promise<UploadLimits> {
  const { data } = await api.get(server_base_endpoints.media.upload_limits);
  return data.limits;
}
