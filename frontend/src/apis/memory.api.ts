import api from "../utils/axios";
import { server_base_endpoints } from "../utils/server_base_endpoints";

export interface MemoryEvidence {
  mediaId: string;
  filename: string;
  mimeType: string;
  uploadedAt: string;
  description: string | null;
  score: number;
  sources: string[];
}

export interface MemoryAnswerResponse {
  success: boolean;
  query: string;
  answer: string;
  evidence: MemoryEvidence[];
  uncertainty: string | null;
}

export async function askMemoryQuestion(
  query: string,
): Promise<MemoryAnswerResponse> {
  const { data } = await api.post<MemoryAnswerResponse>(
    server_base_endpoints.memories.ask,
    { query, limit: 10 },
  );

  return data;
}
