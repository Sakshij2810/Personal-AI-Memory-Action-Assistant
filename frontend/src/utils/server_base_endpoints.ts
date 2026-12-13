export const server_base_endpoints = {
  admin: {
    overview: "/api/v1/admin/overview",
    users: "/api/v1/admin/users",
  },
  auth: {
    login: "/api/v1/auth/login",
    logout: "/api/v1/auth/logout",
    me: "/api/v1/auth/me",
  },
  media: {
    upload_limits: "/api/v1/media/limits",
    upload_single_img: "/api/v1/media/upload/single",
    upload_multiple_img: "/api/v1/media/upload/multiple",
    get_all_images: "/api/v1/media",
    get_audio_video: "/api/v1/media/audio-video",
    get_audio_video_details: (id: string) => `/api/v1/media/${id}/audio-video`,
    update_manual_description: (id: string) => `/api/v1/media/${id}/description`,
    stream_audio_video: (id: string) => `/api/v1/media/${id}/stream`,
    video_scene_frame: (id: string, sceneId: string) =>
      `/api/v1/media/${id}/frames/${sceneId}`,
    delete_img: (id: string) => `/api/v1/media/${id}`,
    get_analysis: (id: string) => `/api/v1/media/${id}/analysis`,
    upload_documents: "/api/v1/media/upload/documents",
    get_documents: "/api/v1/media/documents",
    get_document: (id: string) => `/api/v1/media/${id}/document`,
  },
  memories: {
    ask: "/api/v1/memories/ask",
    voiceToken: "/api/v1/memories/voice/token",
  },
};
