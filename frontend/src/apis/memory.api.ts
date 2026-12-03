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
  documentMatches?: Array<{
    pageNumber: number;
    content: string;
    startOffset: number;
    endOffset: number;
    similarity: number;
  }>;
  audioMatches?: Array<{
    segmentIndex: number;
    transcript: string;
    startSeconds: number;
    endSeconds: number;
    similarity: number;
  }>;
  videoMatches?: Array<{
    sceneId: string;
    sceneIndex: number;
    description: string;
    startSeconds: number;
    endSeconds: number;
    similarity: number;
  }>;
}

export interface MemoryAnswerResponse {
  success: boolean;
  query: string;
  conversationId: string;
  answer: string;
  evidence: MemoryEvidence[];
  uncertainty: string | null;
}

export interface SavedConversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface SavedConversationMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  evidence: MemoryEvidence[];
  uncertainty: string | null;
  createdAt: string;
}

export async function askMemoryQuestion(
  query: string,
  conversationId?: string | null,
): Promise<MemoryAnswerResponse> {
  const { data } = await api.post<MemoryAnswerResponse>(
    server_base_endpoints.memories.ask,
    { query, limit: 10, ...(conversationId ? { conversationId } : {}) },
  );
  return data;
}

export async function getMemoryConversations() {
  const { data } = await api.get<{ success: boolean; conversations: SavedConversation[] }>(
    `${server_base_endpoints.memories.ask.replace(/\/ask$/, "")}/conversations`,
  );
  return data.conversations;
}

export async function getMemoryConversationMessages(conversationId: string) {
  const base = server_base_endpoints.memories.ask.replace(/\/ask$/, "");
  const { data } = await api.get<{ success: boolean; messages: SavedConversationMessage[] }>(
    `${base}/conversations/${conversationId}/messages`,
  );
  return data.messages;
}
