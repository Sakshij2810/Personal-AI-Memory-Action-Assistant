import { useEffect, useState, type FormEvent } from "react";
import {
  FiAlertCircle,
  FiArrowUp,
  FiFileText,
  FiImage,
  FiMessageCircle,
  FiPlus,
  FiUser,
} from "react-icons/fi";
import { toast } from "sonner";
import {
  askMemoryQuestion,
  getMemoryConversations,
  getMemoryConversationMessages,
  type MemoryEvidence,
  type SavedConversation,
} from "../../apis/memory.api";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  evidence?: MemoryEvidence[];
  uncertainty?: string | null;
}

const SUGGESTIONS = [
  "Find my travel photos",
  "What documents have I uploaded?",
  "Find the image containing sunflowers",
  "Show me my screenshots",
];
function EvidenceCard({ item }: { item: MemoryEvidence }) {
  const isImage = item.mimeType.startsWith("image/");
  const backendUrl = import.meta.env.VITE_BACKEND_URL;

  const thumbnailUrl = `${backendUrl}/api/v1/media/${item.mediaId}/thumbnail`;
  const originalUrl = `${backendUrl}/api/v1/media/${item.mediaId}/file`;

  return (
    <div className="overflow-hidden rounded-xl border border-black/10 bg-white">
      {isImage && (
        <a
          href={originalUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="block bg-gray-100"
          title="Open original image"
        >
          <img
            src={thumbnailUrl}
            alt={item.description || item.filename}
            loading="lazy"
            className="max-h-80 w-full object-contain transition hover:opacity-90"
            onError={(event) => {
              event.currentTarget.style.display = "none";
            }}
          />
        </a>
      )}

      <div className="flex items-start gap-2 p-3">
        <div className="mt-0.5 rounded-lg bg-black/5 p-2">
          {isImage ? <FiImage size={16} /> : <FiFileText size={16} />}
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-gray-900">
            {item.filename}
          </p>

          {item.description && (
            <p className="mt-1 text-xs leading-5 text-gray-600">
              {item.description}
            </p>
          )}

          <p className="mt-2 text-[11px] text-gray-400">
            {new Date(item.uploadedAt).toLocaleDateString()}
            {" · "}
            {item.sources.join(", ")}
          </p>
        </div>
      </div>
    </div>
  );
}

export default function MemoryChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<SavedConversation[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  const refreshConversations = async () => {
    try {
      setConversations(await getMemoryConversations());
    } catch (error) {
      console.error("Unable to load conversations:", error);
    }
  };

  useEffect(() => {
    void refreshConversations();
  }, []);

  const openConversation = async (id: string) => {
    if (!id || isLoading || isLoadingHistory) return;
    setIsLoadingHistory(true);
    try {
      const history = await getMemoryConversationMessages(id);
      setMessages(history.map((message) => ({
        id: message.id,
        role: message.role,
        content: message.content,
        evidence: message.evidence ?? [],
        uncertainty: message.uncertainty,
      })));
      setConversationId(id);
      setQuestion("");
    } catch (error) {
      console.error("Unable to load conversation:", error);
      toast.error("Unable to load this conversation.");
    } finally {
      setIsLoadingHistory(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const query = question.trim();

    if (!query || isLoading) return;

    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: query,
    };

    setMessages((current) => [...current, userMessage]);
    setQuestion("");
    setIsLoading(true);

    try {
      const response = await askMemoryQuestion(query, conversationId);

      setConversationId(response.conversationId);
      setMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: response.answer,
          evidence: response.evidence ?? [],
          uncertainty: response.uncertainty,
        },
      ]);
      await refreshConversations();
    } catch (error) {
      console.error("Memory chat request failed:", error);
      toast.error("Unable to get an answer. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const startNewChat = () => {
    if (isLoading) return;
    setMessages([]);
    setQuestion("");
    setConversationId(null);
  };

  return (
    <div className="flex h-screen min-h-[600px] flex-col bg-[#f8f9fb]">
      <header className="flex items-center justify-between border-b border-black/8 bg-white px-5 py-4 md:px-8">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-black p-2 text-white">
            <FiMessageCircle size={19} />
          </div>

          <div>
            <h1 className="text-base font-bold text-gray-900">Memory Chat</h1>
            <p className="text-xs text-gray-500">
              Ask questions about your personal memories
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
        <select
          value={conversationId ?? ""}
          onChange={(event) => {
            if (event.target.value) void openConversation(event.target.value);
          }}
          disabled={isLoading || isLoadingHistory || conversations.length === 0}
          className="max-w-44 rounded-lg border border-black/10 bg-white px-3 py-2 text-xs text-gray-700 outline-none disabled:opacity-50"
          aria-label="Load previous conversation"
        >
          <option value="">Recent conversations</option>
          {conversations.map((conversation) => (
            <option key={conversation.id} value={conversation.id}>
              {conversation.title}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={startNewChat}
          disabled={isLoading}
          className="flex items-center gap-2 rounded-lg border border-black/10 bg-white px-3 py-2 text-xs font-semibold text-gray-700 transition hover:bg-gray-50 disabled:opacity-50"
        >
          <FiPlus size={14} />
          New chat
        </button>
        </div>
      </header>

      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-8 md:px-8">
          {messages.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center py-10">
              <div className="mb-5 rounded-2xl bg-black p-4 text-white">
                <FiMessageCircle size={30} />
              </div>

              <h2 className="text-2xl font-bold tracking-tight text-gray-900">
                Your memories, one conversation away.
              </h2>

              <p className="mt-2 max-w-md text-center text-sm text-gray-500">
                Search your photos, documents, screenshots and other uploaded
                memories using natural language.
              </p>

              <div className="mt-8 grid w-full max-w-xl grid-cols-1 gap-3 sm:grid-cols-2">
                {SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => setQuestion(suggestion)}
                    className="rounded-xl border border-black/10 bg-white p-4 text-left text-sm text-gray-700 transition hover:border-black/30 hover:bg-gray-50"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-7 pb-6">
              {messages.map((message) => (
                <div
                  key={message.id}
                  className={`flex gap-3 ${
                    message.role === "user" ? "justify-end" : "justify-start"
                  }`}
                >
                  {message.role === "assistant" && (
                    <div className="mt-1 h-8 w-8 shrink-0 rounded-lg bg-black p-2 text-white">
                      <FiMessageCircle size={16} />
                    </div>
                  )}

                  <div
                    className={`min-w-0 max-w-[90%] space-y-3 ${
                      message.role === "user" ? "items-end" : ""
                    }`}
                  >
                    <div
                      className={`rounded-2xl px-4 py-3 text-sm leading-6 ${
                        message.role === "user"
                          ? "bg-black text-white"
                          : "border border-black/8 bg-white text-gray-800"
                      }`}
                    >
                      {message.content}
                    </div>

                    {message.role === "assistant" && message.uncertainty && (
                      <div className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-800">
                        <FiAlertCircle className="mt-0.5 shrink-0" />
                        {message.uncertainty}
                      </div>
                    )}

                    {message.role === "assistant" &&
                      message.evidence &&
                      message.evidence.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                            Supporting memories ({message.evidence.length})
                          </p>

                          {message.evidence.map((item) => (
                            <EvidenceCard key={item.mediaId} item={item} />
                          ))}
                        </div>
                      )}
                  </div>

                  {message.role === "user" && (
                    <div className="mt-1 h-8 w-8 shrink-0 rounded-full bg-gray-200 p-2 text-gray-600">
                      <FiUser size={16} />
                    </div>
                  )}
                </div>
              ))}

              {isLoading && (
                <div className="flex items-center gap-3 text-sm text-gray-500">
                  <div className="rounded-lg bg-black p-2 text-white">
                    <FiMessageCircle size={16} />
                  </div>
                  Searching your memories...
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      <footer className="border-t border-black/8 bg-white px-4 py-4 md:px-8">
        <form
          onSubmit={handleSubmit}
          className="mx-auto flex max-w-3xl items-end gap-3 rounded-2xl border border-black/15 bg-white p-2 shadow-sm focus-within:border-black/40"
        >
          <textarea
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder="Ask anything about your memories..."
            rows={1}
            disabled={isLoading || isLoadingHistory}
            className="max-h-32 min-h-10 flex-1 resize-y bg-transparent px-3 py-2.5 text-sm text-gray-900 outline-none placeholder:text-gray-400 disabled:opacity-50"
          />

          <button
            type="submit"
            disabled={!question.trim() || isLoading || isLoadingHistory}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-black text-white transition hover:bg-gray-800 disabled:cursor-not-allowed disabled:bg-gray-300"
            aria-label="Send message"
          >
            <FiArrowUp size={19} />
          </button>
        </form>

        <p className="mt-2 text-center text-[10px] text-gray-400">
          Answers are generated from your uploaded memories and may be
          incomplete.
        </p>
      </footer>
    </div>
  );
}
