import type { Request, Response } from "express";
import pool from "../config/db.js";
import { env } from "../lib/env.js";

const parsePositiveInteger = (
  value: unknown,
  fallback: number,
  maximum: number,
): number => {
  const parsed = Number(value);

  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    return fallback;
  }

  return Math.min(parsed, maximum);
};

export const getAdminOverview = async (_req: Request, res: Response) => {
  try {
    const [usersResult, mediaResult, storageResult] = await Promise.all([
      pool.query(`
        SELECT COUNT(*)::text AS registered_users
        FROM users
      `),

      pool.query(`
        SELECT
          COUNT(*)::text AS total_media,
          COUNT(*) FILTER (
            WHERE mime_type LIKE 'image/%'
          )::text AS images,
          COUNT(*) FILTER (
            WHERE mime_type LIKE 'audio/%'
          )::text AS audio,
          COUNT(*) FILTER (
            WHERE mime_type LIKE 'video/%'
          )::text AS video,
          COUNT(*) FILTER (
            WHERE mime_type = 'application/pdf'
          )::text AS documents,
          COUNT(*) FILTER (
            WHERE status = 'failed'
          )::text AS failed_media,
          COUNT(*) FILTER (
            WHERE status = 'uploaded'
          )::text AS uploaded_media,
          COALESCE(SUM(file_size), 0)::text AS original_storage_bytes
        FROM media_files
      `),

      pool.query(`
        SELECT
          COALESCE((
            SELECT SUM(size_bytes)
            FROM media_storage_objects
          ), 0)::text AS generated_storage_bytes,

          COALESCE((
            SELECT SUM(size_bytes)
            FROM media_storage_reservations
            WHERE expires_at > NOW()
          ), 0)::text AS pending_reservation_bytes,

          (
            SELECT COUNT(*)::text
            FROM media_storage_reservations
            WHERE expires_at > NOW()
          ) AS pending_reservations
      `),
    ]);

    const users = usersResult.rows[0];
    const media = mediaResult.rows[0];
    const storage = storageResult.rows[0];

    const originalBytes = BigInt(media.original_storage_bytes);
    const generatedBytes = BigInt(storage.generated_storage_bytes);

    return res.status(200).json({
      success: true,
      overview: {
        users: {
          registered: Number(users.registered_users),
          betaLimit: env.BETA_MAX_USERS,
          remainingSlots: Math.max(
            0,
            env.BETA_MAX_USERS - Number(users.registered_users),
          ),
        },
        media: {
          total: Number(media.total_media),
          images: Number(media.images),
          audio: Number(media.audio),
          video: Number(media.video),
          documents: Number(media.documents),
          uploaded: Number(media.uploaded_media),
          failed: Number(media.failed_media),
        },
        storage: {
          originalBytes: originalBytes.toString(),
          generatedBytes: generatedBytes.toString(),
          actualStoredBytes: (originalBytes + generatedBytes).toString(),
          pendingReservationBytes: storage.pending_reservation_bytes,
          pendingReservations: Number(storage.pending_reservations),
        },
      },
    });
  } catch (error) {
    console.error("Admin overview error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to load admin overview.",
    });
  }
};

export const getAdminUsers = async (req: Request, res: Response) => {
  try {
    const page = parsePositiveInteger(req.query.page, 1, 1000000);
    const limit = parsePositiveInteger(req.query.limit, 20, 100);
    const offset = (page - 1) * limit;

    const search =
      typeof req.query.search === "string"
        ? req.query.search.trim().slice(0, 100)
        : "";

    const [countResult, usersResult] = await Promise.all([
      pool.query(
        `
        SELECT COUNT(*)::text AS total
        FROM users
        WHERE
          $1 = ''
          OR COALESCE(email, '') ILIKE '%' || $1 || '%'
          OR COALESCE(display_name, '') ILIKE '%' || $1 || '%'
        `,
        [search],
      ),

      pool.query(
        `
        WITH original_usage AS (
          SELECT
            user_id,
            COUNT(*)::text AS media_count,
            COALESCE(SUM(file_size), 0)::text AS original_bytes
          FROM media_files
          GROUP BY user_id
        ),
        generated_usage AS (
          SELECT
            user_id,
            COALESCE(SUM(size_bytes), 0)::text AS generated_bytes
          FROM media_storage_objects
          GROUP BY user_id
        )
        SELECT
          u.id,
          u.email,
          u.display_name,
          u.created_at,
          COALESCE(ou.media_count, '0') AS media_count,
          COALESCE(ou.original_bytes, '0') AS original_storage_bytes,
          COALESCE(gu.generated_bytes, '0') AS generated_storage_bytes,
          (
            COALESCE(ou.original_bytes, '0')::numeric +
            COALESCE(gu.generated_bytes, '0')::numeric
          )::text AS actual_stored_bytes
        FROM users u
        LEFT JOIN original_usage ou ON ou.user_id = u.id
        LEFT JOIN generated_usage gu ON gu.user_id = u.id
        WHERE
          $1 = ''
          OR COALESCE(u.email, '') ILIKE '%' || $1 || '%'
          OR COALESCE(u.display_name, '') ILIKE '%' || $1 || '%'
        ORDER BY u.created_at DESC NULLS LAST
        LIMIT $2 OFFSET $3
        `,
        [search, limit, offset],
      ),
    ]);

    const total = Number(countResult.rows[0].total);

    return res.status(200).json({
      success: true,
      users: usersResult.rows,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    console.error("Admin users error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to load users.",
    });
  }
};
