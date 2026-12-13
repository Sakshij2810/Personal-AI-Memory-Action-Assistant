export type VoicePreference = "male" | "female";

const STORAGE_KEY = "memosphere_voice_preference";

export function getVoicePreference(): VoicePreference {
  return localStorage.getItem(STORAGE_KEY) === "female" ? "female" : "male";
}

export function saveVoicePreference(voice: VoicePreference): void {
  localStorage.setItem(STORAGE_KEY, voice);
}
