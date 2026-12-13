import { createHash } from "node:crypto";
import pool from "../config/db.js";
import { env } from "../lib/env.js";
import {
  discoverMigrations,
  validateMigrationHistory,
} from "./migration-utils.js";

const LOCK_NAMESPACE = 20261213;
const LOCK_ID = 1101;

const QUOTA_TABLES = [
  "user_media_quota_locks",
  "media_storage_objects",
  "media_deletion_jobs",
  "media_storage_reservations",
];

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has("--dry-run");

  for (const arg of args) {
    if (
      arg !== "--dry-run" &&
      arg !== "--confirm-development-database-adoption"
    ) {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (!args.has("--confirm-development-database-adoption")) {
    throw new Error(
      "Explicit confirmation required: --confirm-development-database-adoption",
    );
  }

  if (env.NODE_ENV !== "development") {
    throw new Error("Refusing adoption: NODE_ENV must be development.");
  }

  if (!env.DATABASE_URL.includes("memora_ai")) {
    throw new Error("Refusing adoption: DATABASE_URL is not the development database.");
  }

  const client = await pool.connect();
  let lockAcquired = false;

  try {
    await client.query("SELECT pg_advisory_lock($1, $2)", [
      LOCK_NAMESPACE,
      LOCK_ID,
    ]);
    lockAcquired = true;

    const database = await client.query(
      "SELECT current_database() AS name",
    );

    if (database.rows[0]?.name !== "memora_ai") {
      throw new Error(
        `Refusing adoption: connected to ${database.rows[0]?.name}.`,
      );
    }

    console.log("\n========== DEVELOPMENT DATABASE CONFIRMED ==========");
    console.log("Database: memora_ai");
    console.log("Environment: development");

    const existing = await client.query(`
      SELECT tablename
      FROM pg_tables
      WHERE schemaname = 'public'
        AND tablename = ANY($1::text[])
    `, [[
      "schema_migrations",
      "schema_baselines",
      ...QUOTA_TABLES,
    ]]);

    if (existing.rows.length > 0) {
      throw new Error(
        `Refusing adoption: existing migration/baseline/quota tables found: ${
          existing.rows.map((row) => row.tablename).join(", ")
        }`,
      );
    }

    const requiredColumns = await client.query(`
      SELECT table_name, column_name, data_type
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND (
          (table_name = 'users' AND column_name = 'id')
          OR
          (table_name = 'media_files'
            AND column_name IN ('id', 'user_id'))
        )
    `);

    const foundColumns = new Set(
      requiredColumns.rows.map(
        (row) => `${row.table_name}.${row.column_name}:${row.data_type}`,
      ),
    );

    for (const required of [
      "users.id:uuid",
      "media_files.id:uuid",
      "media_files.user_id:uuid",
    ]) {
      if (!foundColumns.has(required)) {
        throw new Error(`Required legacy schema column missing: ${required}`);
      }
    }

    const constraints = await client.query(`
      SELECT
        conname,
        contype,
        pg_get_constraintdef(oid) AS definition
      FROM pg_constraint
      WHERE conrelid IN (
        'public.users'::regclass,
        'public.media_files'::regclass
      )
    `);

    const definitions = new Map(
      constraints.rows.map((row) => [row.conname, row.definition]),
    );

    const requiredConstraints = [
      ["users_pkey", "PRIMARY KEY (id)"],
      ["media_files_pkey", "PRIMARY KEY (id)"],
      [
        "media_files_user_id_fkey",
        "FOREIGN KEY (user_id) REFERENCES users(id)",
      ],
      [
        "media_files_id_user_id_unique",
        "UNIQUE (id, user_id)",
      ],
    ];

    for (const [name, expected] of requiredConstraints) {
      const actual = definitions.get(name);

      if (!actual || !actual.includes(expected)) {
        throw new Error(
          `Required constraint missing or mismatched: ${name}`,
        );
      }
    }

    const orphanCheck = await client.query(`
      SELECT COUNT(*)::int AS count
      FROM media_files m
      LEFT JOIN users u ON u.id = m.user_id
      WHERE u.id IS NULL
    `);

    if (orphanCheck.rows[0].count !== 0) {
      throw new Error("Orphaned media_files records detected.");
    }

    const columns = await client.query(`
      SELECT table_name, column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_schema = 'public'
      ORDER BY table_name, ordinal_position
    `);

    const allConstraints = await client.query(`
      SELECT
        conrelid::regclass::text AS table_name,
        conname,
        contype,
        pg_get_constraintdef(oid) AS definition
      FROM pg_constraint
      WHERE connamespace = 'public'::regnamespace
      ORDER BY conrelid::regclass::text, conname
    `);

    const indexes = await client.query(`
      SELECT tablename, indexname, indexdef
      FROM pg_indexes
      WHERE schemaname = 'public'
      ORDER BY tablename, indexname
    `);

    const fingerprint = createHash("sha256")
      .update(JSON.stringify({
        columns: columns.rows,
        constraints: allConstraints.rows,
        indexes: indexes.rows,
      }))
      .digest("hex");

    const migrations = await discoverMigrations();

    const expectedMigrations = [
      "0001_beta_media_quotas.sql",
      "0002_media_deletion_leases.sql",
    ];

    const actualMigrations = migrations.map((migration) => migration.filename);

    if (
      JSON.stringify(actualMigrations) !==
      JSON.stringify(expectedMigrations)
    ) {
      throw new Error(
        `Unexpected migration set: ${actualMigrations.join(", ")}`,
      );
    }


    if (migrations.length === 0) {
      throw new Error("No versioned migrations were found.");
    }

    const historyErrors = validateMigrationHistory(migrations, []);

    if (historyErrors.length > 0) {
      throw new Error(historyErrors.join("\n"));
    }

    console.log("\n========== BASELINE VALIDATION ==========");
    console.log(`Required columns: ${foundColumns.size}`);
    console.log(`Existing constraints: ${constraints.rows.length}`);
    console.log("Orphaned media records: 0");
    console.log(`Schema fingerprint: ${fingerprint}`);
    console.log(`Pending migrations: ${migrations.length}`);

    if (dryRun) {
      console.log("\nDRY RUN: No database changes were made.");
      console.log("Would create schema_baselines and schema_migrations.");
      for (const migration of migrations) {
        console.log(`Would apply: ${migration.filename}`);
      }
      return;
    }

    await client.query("BEGIN");

    try {
      await client.query(`
        CREATE TABLE public.schema_baselines (
          baseline_key VARCHAR(64) PRIMARY KEY,
          description TEXT NOT NULL,
          schema_fingerprint CHAR(64) NOT NULL,
          adopted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);

      await client.query(`
        CREATE TABLE public.schema_migrations (
          version VARCHAR(32) PRIMARY KEY,
          filename VARCHAR(255) NOT NULL UNIQUE,
          checksum CHAR(64) NOT NULL,
          applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);

      await client.query(`
        INSERT INTO public.schema_baselines (
          baseline_key,
          description,
          schema_fingerprint
        )
        VALUES ($1, $2, $3)
      `, [
        "legacy-public-schema-v1",
        "Validated adoption of the pre-existing development database schema. Historical migrations were not replayed.",
        fingerprint,
      ]);

      for (const migration of migrations) {
        console.log(`Applying: ${migration.filename}`);

        await client.query(migration.sql);

        await client.query(`
          INSERT INTO public.schema_migrations
            (version, filename, checksum)
          VALUES ($1, $2, $3)
        `, [
          migration.version,
          migration.filename,
          migration.checksum,
        ]);
      }

      await client.query("COMMIT");

      console.log("\nSUCCESS: Development database baseline adopted.");
      console.log("SUCCESS: Pending migrations applied.");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
  } finally {
    if (lockAcquired) {
      await client.query("SELECT pg_advisory_unlock($1, $2)", [
        LOCK_NAMESPACE,
        LOCK_ID,
      ]);
    }

    client.release();
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(
    "\nDEVELOPMENT DATABASE ADOPTION STOPPED:",
    error instanceof Error ? error.message : error,
  );
  process.exitCode = 1;
});
