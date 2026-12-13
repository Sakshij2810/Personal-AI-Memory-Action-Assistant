import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const mocks = vi.hoisted(() => ({
  adminEmails: " ADMIN@example.com, second@example.com ",
  redisGet: vi.fn(),
}));

vi.mock("../lib/env.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/env.js")>();

  return {
    ...actual,
    env: {
      ...actual.env,
      get ADMIN_EMAILS() {
        return mocks.adminEmails;
      },
    },
  };
});

vi.mock("../shared/redis/redis.js", () => ({
  default: {
    get: mocks.redisGet,
  },
}));

import pool from "../config/db.js";
import { assertTestDatabase } from "./setup/test-db.js";
import { isAdminEmail } from "../lib/admin.js";
import { isAuth } from "../middleware/isAuth.js";
import { isAdmin } from "../middleware/isAdmin.js";
import adminRouter from "../routes/admin.routes.js";

const app = express();

app.use(express.json());
app.use(cookieParser());
app.use("/api/v1/admin", isAuth, isAdmin, adminRouter);

const sessions: Record<string, string> = {};

describe("Admin authorization and API integration tests", () => {
  beforeAll(async () => {
    await assertTestDatabase();
  });

  beforeEach(() => {
    mocks.adminEmails = " ADMIN@example.com, second@example.com ";
    mocks.redisGet.mockReset();

    for (const key of Object.keys(sessions)) {
      delete sessions[key];
    }

    mocks.redisGet.mockImplementation(async (key: string) => {
      const sessionId = key.replace("session:", "");
      return sessions[sessionId] ?? null;
    });
  });

  afterAll(async () => {
    await pool.end();
  });

  const createSession = (
    sessionId: string,
    email: string,
    emailVerified: boolean,
  ) => {
    sessions[sessionId] = JSON.stringify({
      id: "test-user-id",
      email,
      display_name: "Admin Integration Test",
      firebase_uid: "admin-integration-test",
      created_at: new Date().toISOString(),
      email_verified: emailVerified,
    });
  };

  it("matches admin emails case-insensitively and trims whitespace", () => {
    expect(isAdminEmail("admin@example.com", true)).toBe(true);
    expect(isAdminEmail(" ADMIN@EXAMPLE.COM ", true)).toBe(true);
    expect(isAdminEmail("second@example.com", true)).toBe(true);
  });

  it("denies emails that are not in the allowlist", () => {
    expect(isAdminEmail("ordinary@example.com", true)).toBe(false);
  });

  it("never grants admin access to an unverified email", () => {
    expect(isAdminEmail("admin@example.com", false)).toBe(false);
  });

  it("denies admin access when the allowlist is empty", () => {
    mocks.adminEmails = " , , ";
    expect(isAdminEmail("admin@example.com", true)).toBe(false);
  });

  it("rejects unauthenticated requests with 401", async () => {
    const response = await request(app)
      .get("/api/v1/admin/overview");

    expect(response.status).toBe(401);
    expect(mocks.redisGet).not.toHaveBeenCalled();
  });

  it("rejects authenticated non-admin users with 403", async () => {
    createSession("ordinary-session", "ordinary@example.com", true);

    const response = await request(app)
      .get("/api/v1/admin/overview")
      .set("Cookie", "session=ordinary-session");

    expect(response.status).toBe(403);
    expect(response.body.message).toBe("Admin access is required.");
  });

  it("rejects an allowlisted user whose email is unverified", async () => {
    createSession("unverified-session", "admin@example.com", false);

    const response = await request(app)
      .get("/api/v1/admin/overview")
      .set("Cookie", "session=unverified-session");

    expect(response.status).toBe(403);
  });

  it("returns the admin overview for a verified admin", async () => {
    createSession("admin-session", "ADMIN@example.com", true);

    const response = await request(app)
      .get("/api/v1/admin/overview")
      .set("Cookie", "session=admin-session");

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);

    expect(response.body.overview.users).toEqual(
      expect.objectContaining({
        registered: expect.any(Number),
        betaLimit: expect.any(Number),
        remainingSlots: expect.any(Number),
      }),
    );

    expect(response.body.overview.media).toEqual(
      expect.objectContaining({
        total: expect.any(Number),
        images: expect.any(Number),
        audio: expect.any(Number),
        video: expect.any(Number),
        documents: expect.any(Number),
      }),
    );

    expect(response.body.overview.storage).toEqual(
      expect.objectContaining({
        originalBytes: expect.any(String),
        generatedBytes: expect.any(String),
        actualStoredBytes: expect.any(String),
        pendingReservationBytes: expect.any(String),
        pendingReservations: expect.any(Number),
      }),
    );
  });

  it("returns paginated users for a verified admin", async () => {
    createSession("admin-users-session", "admin@example.com", true);

    const response = await request(app)
      .get("/api/v1/admin/users?page=1&limit=5")
      .set("Cookie", "session=admin-users-session");

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.users.length).toBeLessThanOrEqual(5);

    expect(response.body.pagination).toEqual(
      expect.objectContaining({
        page: 1,
        limit: 5,
        total: expect.any(Number),
        totalPages: expect.any(Number),
      }),
    );
  });
});
