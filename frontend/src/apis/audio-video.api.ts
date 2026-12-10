
import api from "../utils/axios";
import { server_base_endpoints } from "../utils/server_base_endpoints";
import type {
  AudioVideoDetailsResponse,
  AudioVideoLibraryResponse,
  AudioVideoUploadResponse,
} from "../views/MediaLibrary/types";

export const fetchAudioVideoLibrary = async (): Promise<AudioVideoLibraryResponse> => {
  const { data } = await api.get<AudioVideoLibraryResponse>(
    server_base_endpoints.media.get_audio_video,
  );
  return data;
};

export const fetchAudioVideoDetails = async (
  mediaId: string,
): Promise<AudioVideoDetailsResponse> => {
  const { data } = await api.get<AudioVideoDetailsResponse>(
    server_base_endpoints.media.get_audio_video_details(mediaId),
  );
  return data;
};

export const uploadAudioVideo = async (
  file: File,
): Promise<AudioVideoUploadResponse> => {
  const isAudio = file.type.startsWith("audio/");
  const formData = new FormData();
  formData.append(isAudio ? "audio" : "video", file);

  const endpoint = isAudio
    ? "/api/v1/media/upload/audio"
    : "/api/v1/media/upload/video";

  const { data } = await api.post<AudioVideoUploadResponse>(
    endpoint,
    formData,
  );
  return data;
};

export const updateManualMediaDescription = async (
  mediaId: string,
  description: string,
): Promise<void> => {
  await api.patch(
    server_base_endpoints.media.update_manual_description(mediaId),
    { description },
  );
};
