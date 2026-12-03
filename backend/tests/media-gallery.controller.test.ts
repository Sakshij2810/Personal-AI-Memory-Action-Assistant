import { beforeEach, describe, expect, it, vi } from "vitest";

const { query } = vi.hoisted(() => ({
  query: vi.fn(),
}));

vi.mock("../config/db.js", () => ({
  default: { query },
}));

import { getUserImages } from "../controllers/media.controller.js";

const createResponse = () => ({
  status: vi.fn().mockReturnThis(),
  json: vi.fn().mockReturnThis(),
});

describe("getUserImages", () => {
  beforeEach(() => {
    query.mockReset();
  });

  it("returns only uploaded images belonging to the authenticated user", async () => {
    const images = [
      {
        id: "image-1",
        filename: "photo.jpg",
        mime_type: "image/jpeg",
      },
    ];

    query.mockResolvedValue({ rows: images });

    const req = { user: { id: "user-123" } } as never;
    const res = createResponse();

    await getUserImages(req, res as never);

    expect(query).toHaveBeenCalledOnce();

    const [sql, params] = query.mock.calls[0];

    expect(sql).toMatch(/WHERE user_id = \$1/i);
    expect(sql).toMatch(/status = 'uploaded'/i);
    expect(sql).toMatch(/mime_type LIKE 'image\/%'/i);
    expect(params).toEqual(["user-123"]);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      count: 1,
      images,
    });
  });

  it("rejects requests without an authenticated user", async () => {
    const req = { user: undefined } as never;
    const res = createResponse();

    await getUserImages(req, res as never);

    expect(query).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(401);
  });

  it("returns an empty image list when no images exist", async () => {
    query.mockResolvedValue({ rows: [] });

    const req = { user: { id: "user-123" } } as never;
    const res = createResponse();

    await getUserImages(req, res as never);

    expect(res.json).toHaveBeenCalledWith({
      success: true,
      count: 0,
      images: [],
    });
  });
});
