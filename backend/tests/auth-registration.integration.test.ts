import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import crypto from "node:crypto";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

const mocks = vi.hoisted(() => ({
  betaMaxUsers: 17,
  verifyIdToken: vi.fn(),
  redisSet: vi.fn(),
  redisDel: vi.fn(),
}));

vi.mock("firebase-admin/auth", () => ({
  getAuth: () => ({
    verifyIdToken: mocks.verifyIdToken,
  }),
}));

vi.mock("../config/firebase.js", () => ({
  app: {},
}));

vi.mock("../shared/redis/redis.js", () => ({
  default: {
    set: mocks.redisSet,
    del: mocks.redisDel,
  },
}));

vi.mock("../lib/env.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/env.js")>();

  return {
    ...actual,
    env: {
      ...actual.env,
      get BETA_MAX_USERS() {
        return mocks.betaMaxUsers;
      },
    },
  };
});

import pool from "../config/db.js";
import authRouter from "../routes/auth.routes.js";
import { assertTestDatabase } from "./setup/test-db.js";

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use("/api/v1/auth", authRouter);

const createdUids: string[] = [];

const uniqueUid = () => `auth-beta-${crypto.randomUUID()}`;

const login = (uid: string) =>
  request(app)
    .post("/api/v1/auth/login")
    .send({ token: uid });

const countUsers = async (): Promise<number> => {
  const result = await pool.query(
    "SELECT COUNT(*)::int AS total FROM users",
  );
  return result.rows[0].total;
};

const insertUser = async (uid: string) => {
  await pool.query(
    `INSERT INTO users (firebase_uid, email, display_name)
     VALUES ($1, $2, $3)`,
    [uid, `${uid}@example.com`, "Existing Beta User"],
  );
  createdUids.push(uid);
};

describe("Beta registration integration tests", () => {
  beforeAll(async () => {
    await assertTestDatabase();
  });

  beforeEach(() => {
    mocks.betaMaxUsers = 17;
    mocks.verifyIdToken.mockReset();
    mocks.redisSet.mockReset();
    mocks.redisDel.mockReset();

    mocks.verifyIdToken.mockImplementation(async (token: string) => ({
      uid: token,
      email: `${token}@example.com`,
      name: "Beta Test User",
    }));

    mocks.redisSet.mockResolvedValue("OK");
    mocks.redisDel.mockResolvedValue(1);
  });

  afterEach(async () => {
    if (createdUids.length) {
      await pool.query(
        "DELETE FROM users WHERE firebase_uid = ANY($1::text[])",
        [createdUids.splice(0)],
      );
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  it("registers a new user below the beta cap", async () => {
    const uid = uniqueUid();
    createdUids.push(uid);

    mocks.betaMaxUsers = (await countUsers()) + 1;

    const response = await login(uid);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.user.firebase_uid).toBe(uid);
    expect(response.headers["set-cookie"]).toBeDefined();
    expect(mocks.redisSet).toHaveBeenCalledOnce();
  });

  it("allows an existing user to log in when the beta is full", async () => {
    const uid = uniqueUid();
    await insertUser(uid);

    mocks.betaMaxUsers = await countUsers();

    const response = await login(uid);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.user.firebase_uid).toBe(uid);
  });

  it("rejects a new user when the beta is full", async () => {
    mocks.betaMaxUsers = await countUsers();

    const uid = uniqueUid();
    const response = await login(uid);

    expect(response.status).toBe(403);
    expect(response.body.code).toBe("BETA_FULL");

    const result = await pool.query(
      "SELECT id FROM users WHERE firebase_uid = $1",
      [uid],
    );
    expect(result.rowCount).toBe(0);
    expect(mocks.redisSet).not.toHaveBeenCalled();
  });

  it("does not exceed the cap during concurrent registrations", async () => {
    const initialCount = await countUsers();
    mocks.betaMaxUsers = initialCount + 1;

    const firstUid = uniqueUid();
    const secondUid = uniqueUid();

    const [first, second] = await Promise.all([
      login(firstUid),
      login(secondUid),
    ]);

    const statuses = [first.status, second.status].sort();

    expect(statuses).toEqual([200, 403]);

    const finalCount = await countUsers();
    expect(finalCount).toBe(initialCount + 1);

    createdUids.push(firstUid, secondUid);
  });

  it("logs out and removes the Redis session", async () => {
    const response = await request(app)
      .post("/api/v1/auth/logout")
      .set("Cookie", "session=auth-test-session");

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(mocks.redisDel).toHaveBeenCalledWith(
      "session:auth-test-session",
    );
  });
});
