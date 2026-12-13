import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";

const mocks = vi.hoisted(() => ({
  findFaceCropForUser: vi.fn(),
  fileExists: vi.fn(),
  getFile: vi.fn(),
}));

vi.mock("../../services/faces/face.repository.js", () => ({
  findFaceCropForUser: mocks.findFaceCropForUser,
  findFaceGroups: vi.fn(),
  findSimilarFaces: vi.fn(),
}));

vi.mock("../../services/storage/storage.service.js", () => ({
  getMediaStorage: () => ({
    fileExists: mocks.fileExists,
    getFile: mocks.getFile,
  }),
}));

import { getFaceImage } from "../../controllers/face.controller.js";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const FACE_ID = "44444444-4444-4444-8444-444444444444";
const CROP_KEY = "face-crops/example.webp";

const createMocks = (options: { userId?: string; faceId?: string } = {}) => {
  const req = {
    user: options.userId ? { id: options.userId } : undefined,
    params: options.faceId === undefined ? {} : { faceId: options.faceId },
  } as unknown as Request;

  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    send: vi.fn().mockReturnThis(),
    setHeader: vi.fn().mockReturnThis(),
  } as unknown as Response;

  return { req, res };
};

describe("getFaceImage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findFaceCropForUser.mockResolvedValue(CROP_KEY);
    mocks.fileExists.mockResolvedValue(true);
    mocks.getFile.mockResolvedValue(Buffer.from("face-image"));
  });

  it("rejects unauthenticated requests", async () => {
    const { req, res } = createMocks({ faceId: FACE_ID });

    await getFaceImage(req, res);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(mocks.findFaceCropForUser).not.toHaveBeenCalled();
    expect(mocks.fileExists).not.toHaveBeenCalled();
  });

  it("rejects a missing face ID", async () => {
    const { req, res } = createMocks({ userId: USER_ID });

    await getFaceImage(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(mocks.findFaceCropForUser).not.toHaveBeenCalled();
  });

  it("returns 404 when the face does not belong to the user", async () => {
    mocks.findFaceCropForUser.mockResolvedValue(null);
    const { req, res } = createMocks({ userId: USER_ID, faceId: FACE_ID });

    await getFaceImage(req, res);

    expect(mocks.findFaceCropForUser).toHaveBeenCalledWith(FACE_ID, USER_ID);
    expect(res.status).toHaveBeenCalledWith(404);
    expect(mocks.fileExists).not.toHaveBeenCalled();
  });

  it("returns 404 when the owned crop is missing from storage", async () => {
    mocks.fileExists.mockResolvedValue(false);
    const { req, res } = createMocks({ userId: USER_ID, faceId: FACE_ID });

    await getFaceImage(req, res);

    expect(mocks.fileExists).toHaveBeenCalledWith("face-crops", CROP_KEY);
    expect(mocks.getFile).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(404);
  });

  it("returns the owned face crop without allowing it to be cached", async () => {
    const image = Buffer.from("face-image");
    mocks.getFile.mockResolvedValue(image);
    const { req, res } = createMocks({ userId: USER_ID, faceId: FACE_ID });

    await getFaceImage(req, res);

    expect(mocks.findFaceCropForUser).toHaveBeenCalledWith(FACE_ID, USER_ID);
    expect(mocks.fileExists).toHaveBeenCalledWith("face-crops", CROP_KEY);
    expect(mocks.getFile).toHaveBeenCalledWith("face-crops", CROP_KEY);
    expect(res.setHeader).toHaveBeenCalledWith("Content-Type", "image/webp");
    expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "private, no-store");
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.send).toHaveBeenCalledWith(image);
  });

  it("returns 500 when storage retrieval fails", async () => {
    mocks.getFile.mockRejectedValue(new Error("Storage unavailable"));
    const { req, res } = createMocks({ userId: USER_ID, faceId: FACE_ID });
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      await getFaceImage(req, res);
      expect(res.status).toHaveBeenCalledWith(500);
    } finally {
      consoleError.mockRestore();
    }
  });
});
