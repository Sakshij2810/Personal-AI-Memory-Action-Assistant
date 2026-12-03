import { GoogleGenAI } from "@google/genai/web";
import { askMemoryQuestion, type MemoryAnswerResponse } from "../../apis/memory.api";

export type VoiceStatus =
  | "connecting"
  | "listening"
  | "processing"
  | "speaking"
  | "error"
  | "disconnected";

export interface VoiceClientCallbacks {
  onStatus: (status: VoiceStatus) => void;
  onTranscript: (text: string, source: "user" | "assistant", interim?: boolean) => void;
  onConversationId: (conversationId: string) => void;
  onMemoryResult?: (query: string, result: MemoryAnswerResponse) => void;
  onError: (message: string) => void;
}

export interface VoiceSessionOptions {
  token: string;
  model: string;
  conversationId?: string | null;
  callbacks: VoiceClientCallbacks;
  signal?: AbortSignal;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;

  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }

  return btoa(binary);
}

function decodePcm(
  base64: string,
  sampleRate: number,
  context: AudioContext,
): AudioBuffer {
  const binary = atob(base64);
  const samples = new Int16Array(binary.length / 2);

  for (let i = 0; i < samples.length; i += 1) {
    const low = binary.charCodeAt(i * 2);
    const high = binary.charCodeAt(i * 2 + 1);
    let value = (high << 8) | low;
    if (value >= 0x8000) value -= 0x10000;
    samples[i] = value;
  }

  const buffer = context.createBuffer(1, samples.length, sampleRate);
  const channel = buffer.getChannelData(0);

  for (let i = 0; i < samples.length; i += 1) {
    channel[i] = samples[i] / 32768;
  }

  return buffer;
}

export async function startGeminiLiveSession(options: VoiceSessionOptions) {
  const { token, model, callbacks } = options;
  let conversationId = options.conversationId ?? null;
  let session: Awaited<ReturnType<GoogleGenAI["live"]["connect"]>> | null = null;
  let audioContext: AudioContext | null = null;
  let microphoneStream: MediaStream | null = null;
  let microphoneSource: MediaStreamAudioSourceNode | null = null;
  let workletNode: AudioWorkletNode | null = null;
  let silentGain: GainNode | null = null;
  let stopped = false;
  let nextPlaybackTime = 0;

  const activePlaybackNodes = new Set<AudioBufferSourceNode>();
  let memoryToolQueue: Promise<void> = Promise.resolve();

  const stopPlayback = () => {
    nextPlaybackTime = 0;

    for (const node of activePlaybackNodes) {
      try {
        node.stop();
      } catch {
        // The source may already have finished.
      }
      node.disconnect();
    }

    activePlaybackNodes.clear();
  };

  const shutdown = (
    status: VoiceStatus,
    closeSession = true,
  ) => {
    if (stopped) return;
    stopped = true;

    if (closeSession) {
      try {
        session?.close();
      } catch {
        // The connection may already be closed.
      }
    }

    stopPlayback();
    workletNode?.port.close();
    workletNode?.disconnect();
    silentGain?.disconnect();
    microphoneSource?.disconnect();
    microphoneStream?.getTracks().forEach((track) => track.stop());

    if (audioContext && audioContext.state !== "closed") {
      void audioContext.close().catch(() => undefined);
    }

    options.signal?.removeEventListener("abort", handleAbort);
    callbacks.onStatus(status);
  };

  const handleAbort = () => shutdown("disconnected");
  options.signal?.addEventListener("abort", handleAbort, { once: true });

  const inactiveController = {
    sendText: () => undefined,
    stop: () => undefined,
  };

  const playAudioChunk = (base64: string, mimeType?: string) => {
    if (!audioContext || stopped) return;

    const rateMatch = mimeType?.match(/rate=(\d+)/i);
    const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;

    try {
      const buffer = decodePcm(base64, sampleRate, audioContext);
      const source = audioContext.createBufferSource();
      source.buffer = buffer;
      source.connect(audioContext.destination);

      const startAt = Math.max(audioContext.currentTime, nextPlaybackTime);
      source.start(startAt);
      nextPlaybackTime = startAt + buffer.duration;

      activePlaybackNodes.add(source);
      source.onended = () => {
        activePlaybackNodes.delete(source);
        source.disconnect();

        if (activePlaybackNodes.size === 0 && !stopped) {
          callbacks.onStatus("listening");
        }
      };

      callbacks.onStatus("speaking");
    } catch {
      callbacks.onError("Could not play the voice response audio.");
    }
  };

  const handleMemoryToolCall = async (
    call: { id?: string; name?: string; args?: Record<string, unknown> },
  ) => {
    if (!session || stopped) return;

    const callId = call.id;
    const callName = call.name ?? "search_memosphere_memory";
    const query = call.args?.query;

    if (callName !== "search_memosphere_memory" || typeof query !== "string" || !query.trim()) {
      session.sendToolResponse({
        functionResponses: [{
          id: callId,
          name: callName,
          response: { success: false, error: "A valid memory search query is required." },
        }],
      });
      return;
    }

    if (query.trim().length > 2000) {
      session.sendToolResponse({
        functionResponses: [{
          id: callId,
          name: callName,
          response: { success: false, error: "The memory search query is too long." },
        }],
      });
      return;
    }

    callbacks.onStatus("processing");

    try {
      const result = await askMemoryQuestion(query.trim(), conversationId);
      if (stopped || !session) return;

      conversationId = result.conversationId;
      callbacks.onConversationId(result.conversationId);
      callbacks.onMemoryResult?.(query.trim(), result);

      session.sendToolResponse({
        functionResponses: [{
          id: callId,
          name: callName,
          response: {
            success: true,
            answer: result.answer,
            uncertainty: result.uncertainty,
            evidence: result.evidence.slice(0, 5).map((item) => ({
              mediaId: item.mediaId,
              filename: item.filename,
              mimeType: item.mimeType,
              uploadedAt: item.uploadedAt,
              description: item.description,
              score: item.score,
              sources: item.sources,
              audioMatches: item.audioMatches ?? [],
              videoMatches: item.videoMatches ?? [],
            })),
          },
        }],
      });
    } catch {
      if (!stopped && session) {
        session.sendToolResponse({
          functionResponses: [{
            id: callId,
            name: callName,
            response: {
              success: false,
              error: "The memory service could not complete that search. Please try again.",
            },
          }],
        });
      }
    }
  };

  try {
    if (stopped || options.signal?.aborted) {
      shutdown("disconnected");
      return inactiveController;
    }

    callbacks.onStatus("connecting");

    if (!window.isSecureContext) {
      throw new Error(
        "Voice access requires a secure connection (HTTPS or localhost).",
      );
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("This browser does not support microphone access.");
    }

    if (typeof AudioWorkletNode === "undefined") {
      throw new Error("This browser does not support real-time audio processing.");
    }

    const ai = new GoogleGenAI({
      apiKey: token,
      httpOptions: { apiVersion: "v1alpha" },
    });

    session = await ai.live.connect({
      model,
      callbacks: {
        onopen: () => {
          if (!stopped) callbacks.onStatus("listening");
        },
        onmessage: (message) => {
          if (stopped) return;

          const content = message.serverContent;

          if (content?.interrupted) {
            stopPlayback();
            callbacks.onStatus("listening");
          }

          const interimText = content?.interimInputTranscription?.text;
          if (interimText) {
            callbacks.onTranscript(interimText, "user", true);
          }

          const userText = content?.inputTranscription?.text;
          if (userText) {
            callbacks.onTranscript(userText, "user");
          }

          const assistantText = content?.outputTranscription?.text;
          if (assistantText) {
            callbacks.onTranscript(assistantText, "assistant");
          }

          const parts = content?.modelTurn?.parts ?? [];
          for (const part of parts) {
            if (part.inlineData?.data) {
              playAudioChunk(part.inlineData.data, part.inlineData.mimeType);
            }
          }

          if (content?.turnComplete && activePlaybackNodes.size === 0) {
            callbacks.onStatus("listening");
          }

          const functionCalls = message.toolCall?.functionCalls ?? [];
          for (const call of functionCalls) {
            memoryToolQueue = memoryToolQueue
              .then(() => handleMemoryToolCall(call))
              .catch(() => {
                if (!stopped) {
                  callbacks.onError(
                    "A memory request could not be completed. Please try again.",
                  );
                }
              });
          }
        },
        onerror: (event) => {
          if (stopped) return;

          callbacks.onError(
            event.message || "The real-time voice connection failed.",
          );
          shutdown("error");
        },
        onclose: () => {
          if (!stopped) shutdown("disconnected", false);
        },
      },
    });

    if (stopped || options.signal?.aborted) {
      session.close();
      shutdown("disconnected");
      return inactiveController;
    }

    microphoneStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    if (stopped || options.signal?.aborted) {
      microphoneStream.getTracks().forEach((track) => track.stop());
      shutdown("disconnected");
      return inactiveController;
    }

    audioContext = new AudioContext();
    await audioContext.audioWorklet.addModule("/pcm-processor.js");

    if (stopped || options.signal?.aborted) {
      shutdown("disconnected");
      return inactiveController;
    }

    microphoneSource = audioContext.createMediaStreamSource(microphoneStream);
    workletNode = new AudioWorkletNode(audioContext, "pcm-capture");

    // Keep the worklet connected to the audio graph without microphone feedback.
    silentGain = audioContext.createGain();
    silentGain.gain.value = 0;
    workletNode.connect(silentGain);
    silentGain.connect(audioContext.destination);

    workletNode.port.onmessage = (event: MessageEvent<ArrayBuffer>) => {
      if (stopped || !session) return;

      const bytes = new Uint8Array(event.data);
      session.sendRealtimeInput({
        audio: {
          data: bytesToBase64(bytes),
          mimeType: "audio/pcm;rate=16000",
        },
      });
    };

    microphoneSource.connect(workletNode);
    await audioContext.resume();
    callbacks.onStatus("listening");

    return {
      sendText: (text: string) => {
        if (!stopped && session && text.trim()) {
          session.sendRealtimeInput({ text: text.trim() });
        }
      },
      stop: () => {
        if (stopped) return;

        try {
          session?.sendRealtimeInput({ audioStreamEnd: true });
        } catch {
          // The connection may already be closed.
        }

        shutdown("disconnected");
      },
    };
  } catch (error) {
    const wasAborted = options.signal?.aborted;
    shutdown(wasAborted ? "disconnected" : "error");

    if (!wasAborted) {
      const message = error instanceof Error
        ? error.message
        : "Unable to start the voice session.";

      callbacks.onError(message);
    }

    throw error;
  }
}
