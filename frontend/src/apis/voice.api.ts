import api from "../utils/axios";
import { server_base_endpoints } from "../utils/server_base_endpoints";

export interface VoiceSessionCredentials {
  token: string;
  model: string;
  expireTime?: string;
  newSessionExpireTime?: string;
}

interface VoiceSessionTokenResponse {
  success: boolean;
  session: VoiceSessionCredentials;
}

export async function createVoiceSessionToken(voice: "male" | "female" = "male"): Promise<VoiceSessionCredentials> {
  const { data } = await api.post<VoiceSessionTokenResponse>(
    server_base_endpoints.memories.voiceToken,
    { voice },
  );
  return data.session;
}
