import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  FiAlertCircle,
  FiArrowUp,
  FiFileText,
  FiFilm,
  FiImage,
  FiMusic,
  FiMessageCircle,
  FiMic,
  FiMicOff,
  FiPlus,
  FiUser,
} from "react-icons/fi";
import Button from "../../components/form/Button";
import { toast } from "sonner";
import {
  askMemoryQuestion,
  getMemoryConversations,
  getMemoryConversationMessages,
  type MemoryEvidence,
} from "../../apis/memory.api";
import { createVoiceSessionToken } from "../../apis/voice.api";
import {
  startGeminiLiveSession,
  type VoiceStatus,
} from "../../services/voice/gemini-live.client";
import VoiceOrb from "./components/VoiceOrb";
import { getVoicePreference, saveVoicePreference } from "../../utils/voice-preference";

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

function formatMediaTimestamp(seconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const remainingSeconds = safeSeconds % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`
    : `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
}

function EvidenceCard({ item }: { item: MemoryEvidence }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const backendUrl = (import.meta.env.VITE_BACKEND_URL ?? "").replace(
    /\/$/,
    "",
  );
  const mediaBaseUrl = `${backendUrl}/api/v1/media/${item.mediaId}`;

  const isImage = item.mimeType.startsWith("image/");
  const isVideo = item.mimeType.startsWith("video/");
  const isAudio = item.mimeType.startsWith("audio/");
  const isPdf = item.mimeType === "application/pdf";

  const thumbnailUrl = `${mediaBaseUrl}/thumbnail`;
  const originalUrl = `${mediaBaseUrl}/file`;
  const streamUrl = `${mediaBaseUrl}/stream`;

  return (
    <div className="overflow-hidden rounded-xl border theme-border theme-surface">
      {isImage && (
        <a
          href={originalUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="block theme-bg-tertiary"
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

      {isVideo && (
        <video
          ref={videoRef}
          controls
          preload="metadata"
          crossOrigin="use-credentials"
          className="max-h-80 w-full theme-accent"
          aria-label={item.filename}
        >
          <source src={streamUrl} type={item.mimeType} />
          Your browser does not support video playback.
        </video>
      )}

      {isVideo && (item.videoMatches?.length ?? 0) > 0 && (
        <div className="space-y-2 border-t theme-border theme-bg-tertiary p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide theme-text-secondary">
            Matching scenes
          </p>
          {item.videoMatches!.map((match) => (
            <button
              key={match.sceneId}
              type="button"
              onClick={() => {
                if (!videoRef.current) return;
                videoRef.current.currentTime = match.startSeconds;
                void videoRef.current.play();
              }}
              className="flex w-full items-start gap-3 rounded-lg border theme-border theme-surface p-2 text-left transition hover:theme-border-secondary hover:theme-bg-tertiary"
              title={`Play from ${formatMediaTimestamp(match.startSeconds)}`}
            >
              <img
                src={`${mediaBaseUrl}/frames/${match.sceneId}`}
                alt={`Video scene at ${formatMediaTimestamp(match.startSeconds)}`}
                loading="lazy"
                className="h-16 w-24 shrink-0 rounded-md theme-bg-tertiary object-cover"
                onError={(event) => {
                  event.currentTarget.style.display = "none";
                }}
              />
              <span className="min-w-0 flex-1">
                <span className="mb-1 inline-block rounded-md theme-accent px-2 py-1 text-[11px] font-semibold tabular-nums">
                  {formatMediaTimestamp(match.startSeconds)}
                </span>
                <span className="block text-xs leading-5 theme-text-secondary">
                  {match.description}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}

      {isAudio && (
        <div className="theme-bg-tertiary px-3 py-4">
          <audio
            ref={audioRef}
            controls
            preload="metadata"
            crossOrigin="use-credentials"
            className="w-full"
            aria-label={item.filename}
          >
            <source src={streamUrl} type={item.mimeType} />
            Your browser does not support audio playback.
          </audio>
          {(item.audioMatches?.length ?? 0) > 0 && (
            <div className="mt-3 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide theme-text-secondary">
                Matching transcript segments
              </p>
              {item.audioMatches!.map((match) => (
                <button
                  key={`${match.segmentIndex}-${match.startSeconds}`}
                  type="button"
                  onClick={() => {
                    if (!audioRef.current) return;
                    audioRef.current.currentTime = match.startSeconds;
                    void audioRef.current.play();
                  }}
                  className="flex w-full items-start gap-3 rounded-lg border theme-border theme-surface p-2 text-left transition hover:theme-border-secondary hover:theme-bg-tertiary"
                  title={`Play from ${formatMediaTimestamp(match.startSeconds)}`}
                >
                  <span className="shrink-0 rounded-md theme-accent px-2 py-1 text-[11px] font-semibold tabular-nums">
                    {formatMediaTimestamp(match.startSeconds)}
                  </span>
                  <span className="text-xs leading-5 theme-text-secondary">
                    {match.transcript}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {isPdf && (
        <div className="theme-bg-tertiary">
          <iframe
            src={originalUrl}
            title={`PDF preview: ${item.filename}`}
            loading="lazy"
            className="h-[420px] w-full border-0 theme-surface"
          />
        </div>
      )}

      <div className="flex items-start gap-2 p-3">
        <div className="mt-0.5 rounded-lg theme-bg-tertiary p-2 theme-text-secondary">
          {isImage ? (
            <FiImage size={16} />
          ) : isVideo ? (
            <FiFilm size={16} />
          ) : isAudio ? (
            <FiMusic size={16} />
          ) : (
            <FiFileText size={16} />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold theme-text">
            {item.filename}
          </p>

          {item.description && (
            <p className="mt-1 text-xs leading-5 theme-text-secondary">
              {item.description}
            </p>
          )}

          <p className="mt-2 text-[11px] theme-text-muted">
            {new Date(item.uploadedAt).toLocaleDateString()}
            {" · "}
            {item.sources.join(", ")}
          </p>

          <a
            href={originalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-flex text-xs font-semibold theme-text-secondary underline decoration-[var(--border-strong)] underline-offset-4 hover:text-[var(--text-primary)]"
          >
            Open original
          </a>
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
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>("disconnected");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [selectedVoice, setSelectedVoice] = useState<"male" | "female">(getVoicePreference);
  const voiceControllerRef = useRef<Awaited<
    ReturnType<typeof startGeminiLiveSession>
  > | null>(null);
  const voiceAbortRef = useRef<AbortController | null>(null);
  const voiceAttemptRef = useRef(0);
  const voiceStatusActive = ["listening", "processing", "speaking"].includes(
    voiceStatus,
  );

  useEffect(() => {
    return () => {
      voiceAttemptRef.current += 1;
      voiceAbortRef.current?.abort();
      voiceAbortRef.current = null;
      voiceControllerRef.current?.stop();
      voiceControllerRef.current = null;
    };
  }, []);

  const { data: conversations = [], refetch: refreshConversations } = useQuery({
    queryKey: ["memory-conversations"],
    queryFn: getMemoryConversations,
    retry: false,
  });

  const openConversation = async (id: string) => {
    if (!id || isLoading || isLoadingHistory) return;

    voiceAttemptRef.current += 1;
    voiceAbortRef.current?.abort();
    voiceAbortRef.current = null;
    voiceControllerRef.current?.stop();
    voiceControllerRef.current = null;
    setVoiceStatus("disconnected");
    setVoiceError(null);

    setIsLoadingHistory(true);
    try {
      const history = await getMemoryConversationMessages(id);
      setMessages(
        history.map((message) => ({
          id: message.id,
          role: message.role,
          content: message.content,
          evidence: message.evidence ?? [],
          uncertainty: message.uncertainty,
        })),
      );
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

    if (voiceAbortRef.current || voiceControllerRef.current) {
      stopVoiceSession();
    }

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
    voiceAttemptRef.current += 1;
    voiceAbortRef.current?.abort();
    voiceAbortRef.current = null;
    voiceControllerRef.current?.stop();
    voiceControllerRef.current = null;
    setVoiceStatus("disconnected");
    setVoiceError(null);
    setMessages([]);
    setQuestion("");
    setConversationId(null);
  };

  const stopVoiceSession = () => {
    voiceAttemptRef.current += 1;
    voiceAbortRef.current?.abort();
    voiceAbortRef.current = null;
    voiceControllerRef.current?.stop();
    voiceControllerRef.current = null;
    setVoiceStatus("disconnected");
  };

  const startVoiceSession = async () => {
    if (voiceStatus === "connecting" || voiceControllerRef.current) return;

    const attempt = ++voiceAttemptRef.current;
    const abortController = new AbortController();
    voiceAbortRef.current = abortController;
    setVoiceError(null);
    setVoiceStatus("connecting");

    try {
      const credentials = await createVoiceSessionToken(selectedVoice);
      if (attempt !== voiceAttemptRef.current) return;

      const controller = await startGeminiLiveSession({
        token: credentials.token,
        model: credentials.model,
        conversationId,
        signal: abortController.signal,
        callbacks: {
          onStatus: (status) => {
            if (attempt !== voiceAttemptRef.current) return;

            setVoiceStatus(status);

            if (status === "error" || status === "disconnected") {
              voiceControllerRef.current = null;
              abortController.abort();
            }
          },
          onTranscript: (text, speaker, interim) => {
            if (
              attempt !== voiceAttemptRef.current ||
              interim ||
              speaker !== "user"
            )
              return;

            const cleanText = text.trim();
            if (!cleanText) return;

            setMessages((current) => [
              ...current,
              {
                id: crypto.randomUUID(),
                role: "user",
                content: cleanText,
              },
            ]);
          },
          onConversationId: (id) => {
            if (attempt === voiceAttemptRef.current) {
              setConversationId(id);
              void refreshConversations();
            }
          },
          onMemoryResult: (_query, result) => {
            if (attempt !== voiceAttemptRef.current) return;

            setConversationId(result.conversationId);
            setMessages((current) => [
              ...current,
              {
                id: crypto.randomUUID(),
                role: "assistant",
                content: result.answer,
                evidence: result.evidence ?? [],
                uncertainty: result.uncertainty,
              },
            ]);
            void refreshConversations();
          },
          onError: (message) => {
            if (attempt === voiceAttemptRef.current) setVoiceError(message);
          },
        },
      });

      if (
        attempt !== voiceAttemptRef.current ||
        abortController.signal.aborted
      ) {
        controller.stop();
        return;
      }

      voiceControllerRef.current = controller;
      if (voiceAbortRef.current === abortController) {
        voiceAbortRef.current = null;
      }
    } catch (error) {
      if (voiceAbortRef.current === abortController) {
        voiceAbortRef.current = null;
      }

      if (
        attempt === voiceAttemptRef.current &&
        !abortController.signal.aborted
      ) {
        setVoiceStatus("error");
        setVoiceError(
          error instanceof Error
            ? error.message
            : "Unable to start voice chat.",
        );
      }
    }
  };

  return (
    <div className="flex h-screen min-h-[600px] flex-col theme-bg-secondary">
      <header className="flex items-center justify-between border-b theme-border theme-surface px-5 py-4 md:px-8">
        <div className="flex items-center gap-3">
          <div className="rounded-xl theme-accent p-2">
            <FiMessageCircle size={19} />
          </div>

          <div>
            <h1 className="text-base font-bold theme-text">Memory Chat</h1>
            <p className="text-xs theme-text-secondary">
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
            disabled={
              isLoading || isLoadingHistory || conversations.length === 0
            }
            className="max-w-44 rounded-lg border theme-border theme-surface px-3 py-2 text-xs theme-text-secondary outline-none disabled:opacity-50"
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
            className="flex items-center gap-2 rounded-lg border theme-border theme-surface px-3 py-2 text-xs font-semibold theme-text-secondary transition hover:theme-bg-tertiary disabled:opacity-50"
          >
            <FiPlus size={14} />
            New chat
          </button>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[minmax(300px,0.82fr)_minmax(0,1.6fr)] lg:overflow-hidden">
        <aside className="relative flex min-h-[390px] flex-col items-center justify-center overflow-hidden border-b theme-border theme-bg-tertiary px-6 py-10 lg:min-h-0 lg:border-b-0 lg:border-r">
          <div className="pointer-events-none absolute inset-0 opacity-30">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(0,0,0,0.055),transparent_68%)]" />
            <div className="absolute inset-0 bg-[linear-gradient(rgba(0,0,0,0.025)_1px,transparent_1px),linear-gradient(90deg,rgba(0,0,0,0.025)_1px,transparent_1px)] bg-[size:34px_34px]" />
          </div>

          <div className="relative flex flex-col items-center">
            <p className="mb-12 text-[10px] font-semibold uppercase tracking-[0.38em] theme-text-secondary">
              MEMOSPHERE AI
            </p>

            <VoiceOrb status={voiceStatus} />

            <div className="mt-7 flex items-center gap-2">
              {(["male", "female"] as const).map((voice) => (
                <button
                  key={voice}
                  type="button"
                  onClick={() => { setSelectedVoice(voice); saveVoicePreference(voice); }}
                  disabled={voiceStatus !== "disconnected" && voiceStatus !== "error"}
                  aria-pressed={selectedVoice === voice}
                  className={`rounded-full border px-5 py-2 text-xs font-semibold capitalize transition disabled:cursor-not-allowed disabled:opacity-50 ${
                    selectedVoice === voice
                      ? "theme-accent border-transparent"
                      : "theme-border theme-surface theme-text-secondary"
                  }`}
                >
                  {voice}
                </button>
              ))}
            </div>

            <div className="mt-8 text-center">
              <h2 className="text-lg font-semibold tracking-[0.2em] theme-text">
                {voiceStatus === "speaking"
                  ? "SPEAKING"
                  : voiceStatus === "listening"
                    ? "LISTENING"
                    : voiceStatus === "processing"
                      ? "THINKING"
                      : voiceStatus === "connecting"
                        ? "CONNECTING"
                        : voiceStatus === "error"
                          ? "CONNECTION ERROR"
                          : "READY"}
              </h2>
              <p className="mt-2 max-w-xs text-xs leading-5 theme-text-secondary">
                {voiceStatus === "connecting"
                  ? "Establishing a secure voice connection..."
                  : voiceStatus === "listening"
                    ? "I'm listening. Speak naturally."
                    : voiceStatus === "processing"
                      ? "Searching your personal memories..."
                      : voiceStatus === "speaking"
                        ? "MemoSphere is responding to you."
                        : voiceStatus === "error"
                          ? "The voice connection needs attention."
                          : "Talk to your memories in real time."}
              </p>
            </div>

            <button
              type="button"
              onClick={() =>
                voiceStatusActive
                  ? stopVoiceSession()
                  : void startVoiceSession()
              }
              disabled={voiceStatus === "connecting"}
              className="mt-8 flex h-14 min-w-40 items-center justify-center gap-3 rounded-full theme-accent px-7 text-sm font-semibold shadow-lg transition hover:scale-[1.03] hover:opacity-90 disabled:cursor-wait disabled:opacity-50"
              aria-label={
                voiceStatusActive
                  ? "Stop voice conversation"
                  : "Start voice conversation"
              }
            >
              {voiceStatusActive ? <FiMicOff size={19} /> : <FiMic size={19} />}
              {voiceStatusActive
                ? "End session"
                : voiceStatus === "connecting"
                  ? "Connecting..."
                  : "Start talking"}
            </button>

            {voiceError && (
              <p
                role="alert"
                className="mt-4 max-w-xs text-center text-xs text-red-600"
              >
                {voiceError}
              </p>
            )}
          </div>
        </aside>

        <section className="flex min-h-[500px] min-w-0 flex-col theme-bg-secondary lg:min-h-0">
          <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-8 md:px-8">
              {messages.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center py-10">
                  <div className="mb-5 rounded-2xl theme-accent p-4">
                    <FiMessageCircle size={30} />
                  </div>

                  <h2 className="text-2xl font-bold tracking-tight theme-text">
                    Your memories, one conversation away.
                  </h2>

                  <p className="mt-2 max-w-md text-center text-sm theme-text-secondary">
                    Search your photos, documents, screenshots and other
                    uploaded memories using natural language.
                  </p>

                  <div className="mt-8 grid w-full max-w-xl grid-cols-1 gap-3 sm:grid-cols-2">
                    {SUGGESTIONS.map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        onClick={() => setQuestion(suggestion)}
                        className="rounded-xl border theme-border theme-surface p-4 text-left text-sm theme-text-secondary transition hover:theme-border-secondary hover:theme-bg-tertiary"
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
                        message.role === "user"
                          ? "justify-end"
                          : "justify-start"
                      }`}
                    >
                      {message.role === "assistant" && (
                        <div className="mt-1 h-8 w-8 shrink-0 rounded-lg theme-accent p-2">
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
                              ? "theme-accent"
                              : "border theme-border theme-surface theme-text"
                          }`}
                        >
                          {message.content}
                        </div>

                        {message.role === "assistant" &&
                          message.uncertainty && (
                            <div className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-800">
                              <FiAlertCircle className="mt-0.5 shrink-0" />
                              {message.uncertainty}
                            </div>
                          )}

                        {message.role === "assistant" &&
                          message.evidence &&
                          message.evidence.length > 0 && (
                            <div className="space-y-2">
                              <p className="text-xs font-semibold uppercase tracking-wider theme-text-muted">
                                Supporting memories ({message.evidence.length})
                              </p>

                              {message.evidence.map((item) => (
                                <EvidenceCard key={item.mediaId} item={item} />
                              ))}
                            </div>
                          )}
                      </div>

                      {message.role === "user" && (
                        <div className="mt-1 h-8 w-8 shrink-0 rounded-full theme-bg-tertiary p-2 theme-text-secondary">
                          <FiUser size={16} />
                        </div>
                      )}
                    </div>
                  ))}

                  {isLoading && (
                    <div className="flex items-center gap-3 text-sm theme-text-secondary">
                      <div className="rounded-lg theme-accent p-2">
                        <FiMessageCircle size={16} />
                      </div>
                      Searching your memories...
                    </div>
                  )}
                </div>
              )}
            </div>
          </main>

          <footer className="border-t theme-border theme-surface px-4 py-4 md:px-8">
            <form
              onSubmit={handleSubmit}
              className="mx-auto flex max-w-3xl items-end gap-3 rounded-2xl border theme-border-secondary theme-surface p-2 shadow-sm focus-within:border-[var(--border-strong)]"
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
                className="max-h-32 min-h-10 flex-1 resize-y bg-transparent px-3 py-2.5 text-sm theme-text outline-none placeholder:theme-text-muted disabled:opacity-50"
              />

              <Button
                type="submit"
                disabled={!question.trim() || isLoading || isLoadingHistory}
                aria-label="Send message"
              >
                <FiArrowUp size={19} />
              </Button>
            </form>

            <p className="mt-2 text-center text-[10px] theme-text-muted">
              Answers are generated from your uploaded memories and may be
              incomplete.
            </p>
          </footer>
        </section>
      </div>
    </div>
  );
}
