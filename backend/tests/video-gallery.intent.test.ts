import { describe, expect, it } from "vitest";
import { isVideoGalleryRequest } from "../services/audio-video/video-gallery.intent.js";

describe("isVideoGalleryRequest", () => {
  it.each([
    "Show all videos in my gallery",
    "Share my uploaded videos",
    "List all videos I've uploaded",
    "Display my video library",
    "Show every video",
    "Open my video gallery",
    "Browse the video library",
    "Show all uploaded videos",
  ])("recognizes gallery request: %s", (query) => {
    expect(isVideoGalleryRequest(query)).toBe(true);
  });

  it.each([
    "What happens in my video?",
    "Describe the mountain scene in my video",
    "Find the video where I am walking",
    "When was this video recorded?",
    "Summarize this recording",
    "Explain all video formats",
    "How does video compression work?",
    "What are every video's supported formats?",
    "How do video galleries work?",
  ])("does not intercept semantic or educational question: %s", (query) => {
    expect(isVideoGalleryRequest(query)).toBe(false);
  });
});
