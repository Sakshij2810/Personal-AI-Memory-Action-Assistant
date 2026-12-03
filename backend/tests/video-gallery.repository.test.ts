import { beforeEach, describe, expect, it, vi } from "vitest";

const { query } = vi.hoisted(() => ({
  query: vi.fn(),
}));

vi.mock("../config/db.js", () => ({
  default: { query },
}));

import { getVideoGalleryEvidence } from "../services/audio-video/video-gallery.repository.js";

describe("getVideoGalleryEvidence", () => {
  beforeEach(() => {
    query.mockReset();
  });

  it("requires an authenticated user", async () => {
    await expect(getVideoGalleryEvidence("")).rejects.toThrow(
      "Authenticated userId is required.",
    );
    expect(query).not.toHaveBeenCalled();
  });

  it("groups all owned videos with their ordered scenes", async () => {
    query.mockResolvedValue({
      rows: [
        {
          mediaId: "video-1",
          filename: "trip.mp4",
          mimeType: "video/mp4",
          uploadedAt: new Date("2026-12-01T10:00:00Z"),
          sceneId: "scene-1",
          sceneIndex: 0,
          sceneDescription: "A mountain landscape.",
          startSeconds: "0.000",
          endSeconds: "10.000",
          frameStorageKey: "trip/frame-0.jpg",
        },
        {
          mediaId: "video-1",
          filename: "trip.mp4",
          mimeType: "video/mp4",
          uploadedAt: new Date("2026-12-01T10:00:00Z"),
          sceneId: "scene-2",
          sceneIndex: 1,
          sceneDescription: "A person walking.",
          startSeconds: "10.000",
          endSeconds: "20.000",
          frameStorageKey: "trip/frame-1.jpg",
        },
        {
          mediaId: "video-2",
          filename: "unprocessed.mp4",
          mimeType: "video/mp4",
          uploadedAt: new Date("2026-12-02T10:00:00Z"),
          sceneId: null,
          sceneIndex: null,
          sceneDescription: null,
          startSeconds: null,
          endSeconds: null,
          frameStorageKey: null,
        },
      ],
    });

    const result = await getVideoGalleryEvidence("user-123");

    expect(result).toHaveLength(2);
    expect(result[0].mediaId).toBe("video-1");
    expect(result[0].videoMatches).toHaveLength(2);
    expect(result[0].videoMatches[1]).toMatchObject({
      sceneId: "scene-2",
      sceneIndex: 1,
      startSeconds: 10,
      endSeconds: 20,
    });
    expect(result[1]).toMatchObject({
      mediaId: "video-2",
      filename: "unprocessed.mp4",
      videoMatches: [],
    });

    expect(query).toHaveBeenCalledWith(
      expect.stringContaining("m.user_id = $1"),
      ["user-123"],
    );
  });

  it("returns an empty list when the user has no videos", async () => {
    query.mockResolvedValue({ rows: [] });

    await expect(getVideoGalleryEvidence("user-123")).resolves.toEqual([]);
  });
});
