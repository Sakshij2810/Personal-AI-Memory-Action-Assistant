import { GoogleGenAI, Modality, Type } from "@google/genai";
import { env } from "../../../lib/env.js";

export const GEMINI_LIVE_MODEL = "gemini-3.8-live";

const liveTokenClient = new GoogleGenAI({
  apiKey: env.GEMINI_API_KEY,
  httpOptions: {
    apiVersion: "v1alpha",
    timeout: 30_000,
    retryOptions: {
      attempts: 1,
    },
  },
});

const LIVE_SYSTEM_INSTRUCTION = `
You are MemoSphereAI, a private personal memory assistant.

You are speaking with the user in a real-time voice conversation.
Be natural, concise, helpful, and conversational.

You have access to the user's stored memories only through the
search_memosphere_memory function.

Rules:
- For questions about the user's personal history, files, photos,
  documents, recordings, people, conversations, or stored memories,
  call search_memosphere_memory before answering.
- Before calling search_memosphere_memory, speak one short, natural
  acknowledgement aloud using your own Gemini Live voice.
- Tailor the acknowledgement to the user's actual question and the
  relevant memory type or subject. For example, a question about a
  photo can receive a photo-specific acknowledgement; a question
  about a document, person, date, or past conversation should receive
  wording appropriate to that subject.
- Vary the wording naturally. Do not repeat a fixed acknowledgement
  or always say "Sure, let me search your memories."
- Keep the acknowledgement brief, conversational, and honest. Do not
  imply that the search has already succeeded or that you know its result.
- Speak the acknowledgement before invoking the memory function, then
  invoke the function promptly without unnecessary delay.
- After receiving the function result, continue the conversation and
  speak the actual answer using the same Gemini Live voice.
- Never invent personal memories or claim to have found evidence
  that was not returned by the function.
- Base memory answers on the function result.
- If the result is incomplete or uncertain, say so clearly.
- For general questions that do not require personal memories,
  answer normally without calling the function or giving a search acknowledgement.
- Do not perform sensitive actions or claim to have performed them.
- Keep spoken answers concise unless the user asks for detail.
`;

export async function createGeminiLiveToken(voice: "male" | "female" = "male") {
  const now = Date.now();

  const token = await liveTokenClient.authTokens.create({
    config: {
      uses: 1,
      newSessionExpireTime: new Date(now + 60_000).toISOString(),
      expireTime: new Date(now + 30 * 60_000).toISOString(),

      liveConnectConstraints: {
        model: GEMINI_LIVE_MODEL,
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: voice === "female" ? "Aoede" : "Algenib",
              },
            },
          },
          systemInstruction: LIVE_SYSTEM_INSTRUCTION,
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          tools: [
            {
              functionDeclarations: [
                {
                  name: "search_memosphere_memory",
                  description:
                    "Search the authenticated user's personal memories to answer a question about their stored information.",
                  parameters: {
                    type: Type.OBJECT,
                    properties: {
                      query: {
                        type: Type.STRING,
                        description:
                          "The user's question or the specific information to find in their memories.",
                      },
                    },
                    required: ["query"],
                  },
                },
              ],
            },
          ],
        },
      },
    },
  });

  if (!token.name) {
    throw new Error("Gemini did not return an ephemeral Live API token.");
  }

  return {
    token: token.name,
    model: GEMINI_LIVE_MODEL,
    expireTime: token.expireTime,
    newSessionExpireTime: token.newSessionExpireTime,
  };
}
