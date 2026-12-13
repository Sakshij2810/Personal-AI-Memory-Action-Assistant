import { getAuth } from "firebase-admin/auth";
import crypto from "crypto";
import type { Request, Response } from "express";

import { app } from "../config/firebase.js";
import pool from "../config/db.js";
import redis from "../shared/redis/redis.js";
import { env } from "../lib/env.js";
import { isAdminEmail } from "../lib/admin.js";

// login
export const GoogleAuth = async (req: Request, res: Response) => {
  try {
    const { token } = req.body;

    if (!token) {
      return res
        .status(400)
        .json({ success: false, error: "Firebase ID token is required" });
    }

    // 1. Verify Firebase ID token
    const decoded = await getAuth(app).verifyIdToken(token);

    // 2. Find or create the user, enforcing the beta cap atomically.
    // The transaction-level lock serializes new registrations across instances.
    // Existing users can still log in when the beta is full.
    const client = await pool.connect();
    let user;

    try {
      await client.query("BEGIN");

      const existingUser = await client.query(
        `SELECT id FROM users WHERE firebase_uid = $1 FOR UPDATE`,
        [decoded.uid],
      );

      if (existingUser.rowCount) {
        const updated = await client.query(
          `
          UPDATE users
          SET
            email = COALESCE($2, email),
            display_name = COALESCE($3, display_name)
          WHERE firebase_uid = $1
          RETURNING id, firebase_uid, email, display_name, created_at
          `,
          [decoded.uid, decoded.email ?? null, decoded.name ?? null],
        );
        user = updated.rows[0];
      } else {
        await client.query(
          "SELECT pg_advisory_xact_lock(721904261001::bigint)",
        );

        // Recheck after acquiring the lock to handle duplicate concurrent logins.
        const userAfterLock = await client.query(
          `SELECT id FROM users WHERE firebase_uid = $1 FOR UPDATE`,
          [decoded.uid],
        );

        if (userAfterLock.rowCount) {
          const updated = await client.query(
            `
            UPDATE users
            SET
              email = COALESCE($2, email),
              display_name = COALESCE($3, display_name)
            WHERE firebase_uid = $1
            RETURNING id, firebase_uid, email, display_name, created_at
            `,
            [decoded.uid, decoded.email ?? null, decoded.name ?? null],
          );
          user = updated.rows[0];
        } else {
          const countResult = await client.query(
            `SELECT COUNT(*)::int AS total FROM users`,
          );
          const totalUsers = countResult.rows[0].total as number;

          if (totalUsers >= env.BETA_MAX_USERS) {
            await client.query("ROLLBACK");
            return res.status(403).json({
              success: false,
              code: "BETA_FULL",
              message: "The beta is currently full. Please try again later.",
            });
          }

          const inserted = await client.query(
            `
            INSERT INTO users (firebase_uid, email, display_name)
            VALUES ($1, $2, $3)
            RETURNING id, firebase_uid, email, display_name, created_at
            `,
            [decoded.uid, decoded.email ?? null, decoded.name ?? null],
          );
          user = inserted.rows[0];
        }
      }

      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }

    // 3. Generate unique session ID
    const sessionId = crypto.randomUUID();

    // 4. Store session in Redis for 7 days
    await redis.set(
      `session:${sessionId}`,
      JSON.stringify({
        id: user.id,
        email: user.email,
        display_name: user.display_name,
        firebase_uid: user.firebase_uid,
        created_at: user.created_at,
        email_verified: decoded.email_verified === true,
      }),
      "EX",
      7 * 24 * 60 * 60,
    );

    // 5. Store session ID in HTTP-only cookie
    const isProduction = env.NODE_ENV === "production";

    res.cookie("session", sessionId, {
      httpOnly: true,
      secure: isProduction,
      sameSite: isProduction ? "none" : "lax",
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return res.status(200).json({
      success: true,
      user: {
        ...user,
        is_admin: isAdminEmail(user.email, decoded.email_verified === true),
      },
    });
  } catch (error) {
    console.error("Google authentication error:", error);

    return res.status(500).json({
      success: false,
      message: "Authentication failed",
    });
  }
};

// logout
export const logOut = async (req: Request, res: Response) => {
  try {
    const sessionId = req.cookies?.session;

    // 1.Delete session from Redis if it exists
    if (sessionId) {
      await redis.del(`session:${sessionId}`);
    }

    // 2. Clear session cookie
    const isProduction = env.NODE_ENV === "production";

    res.clearCookie("session", {
      httpOnly: true,
      secure: isProduction,
      sameSite: isProduction ? "none" : "lax",
    });

    return res.status(200).json({
      success: true,
      message: "Logout successful",
    });
  } catch (error) {
    console.error("Logout error:", error);

    return res.status(500).json({
      success: false,
      message: "Logout failed",
    });
  }
};

// get current user
export const getCurrentUser = async (req: Request, res: Response) => {
  try {
    const user = req.user;

    return res.status(200).json({
      success: true,
      user: user
        ? {
            ...user,
            is_admin: isAdminEmail(user.email, user.email_verified),
          }
        : null,
    });
  } catch (error) {
    console.log("get current user error: ", error);
    return res
      .status(500)
      .json({ success: false, message: "Internal Server Error" });
  }
};
