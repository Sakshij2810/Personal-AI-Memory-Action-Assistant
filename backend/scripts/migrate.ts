import pool from "../config/db.js";
import {
  countApplicationTables,
  discoverMigrations,
  hasMigrationLedger,
  readAppliedMigrations,
  validateMigrationHistory,
} from "./migration-utils.js";

const LOCK_NAMESPACE = 20261213;
const LOCK_ID = 1101;

async function main(): Promise<void> {
  const dryRun = process.argv.includes("--dry-run");
  const unknownArguments = process.argv.slice(2).filter(
    (argument) => argument !== "--dry-run",
  );

  if (unknownArguments.length > 0) {
    throw new Error(`Unknown arguments: ${unknownArguments.join(", ")}`);
  }

  const client = await pool.connect();
  let lockAcquired = false;

  try {
    await client.query("SELECT pg_advisory_lock($1, $2)", [
      LOCK_NAMESPACE,
      LOCK_ID,
    ]);
    lockAcquired = true;

    const files = await discoverMigrations();
    const ledgerExists = await hasMigrationLedger(client);

    if (!ledgerExists) {
      const tableCount = await countApplicationTables(client);

      if (tableCount > 0) {
        throw new Error(
          `Refusing to migrate an unmanaged database with ${tableCount} existing application tables. An explicit baseline adoption is required.`,
        );
      }

      if (dryRun) {
        console.log(
          "DRY RUN: would initialize schema_migrations on this empty database.",
        );
      } else {
        await client.query("BEGIN");

        try {
          await client.query(`
            CREATE TABLE public.schema_migrations (
              version VARCHAR(32) PRIMARY KEY,
              filename VARCHAR(255) NOT NULL UNIQUE,
              checksum CHAR(64) NOT NULL,
              applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )
          `);
          await client.query("COMMIT");
        } catch (error) {
          await client.query("ROLLBACK");
          throw error;
        }
      }
    }

    const ledgerNowExists = await hasMigrationLedger(client);

    const applied = ledgerNowExists
      ? await readAppliedMigrations(client)
      : [];

    const errors = validateMigrationHistory(files, applied);

    if (errors.length > 0) {
      throw new Error(
        `Migration history validation failed:\n${errors.join("\n")}`,
      );
    }

    const appliedVersions = new Set(applied.map((item) => item.version));
    const pending = files.filter(
      (file) => !appliedVersions.has(file.version),
    );

    console.log("\n--- MIGRATION EXECUTION ---");
    console.log(`Mode: ${dryRun ? "DRY RUN" : "APPLY"}`);
    console.log(`Already applied: ${applied.length}`);
    console.log(`Pending: ${pending.length}`);

    for (const migration of pending) {
      console.log(
        `${dryRun ? "WOULD APPLY" : "APPLYING"}: ${migration.filename}`,
      );

      if (dryRun) {
        continue;
      }

      await client.query("BEGIN");

      try {
        await client.query(migration.sql);

        await client.query(
          `
            INSERT INTO public.schema_migrations
              (version, filename, checksum)
            VALUES ($1, $2, $3)
          `,
          [
            migration.version,
            migration.filename,
            migration.checksum,
          ],
        );

        await client.query("COMMIT");
        console.log(`APPLIED: ${migration.filename}`);
      } catch (error) {
        await client.query("ROLLBACK");
        throw new Error(
          `Migration ${migration.filename} failed: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    console.log(
      dryRun
        ? "\nDry run completed. No migration SQL was executed."
        : "\nMigration execution completed.",
    );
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

main().catch(async (error: unknown) => {
  console.error(
    "Migration execution stopped:",
    error instanceof Error ? error.message : error,
  );
  process.exitCode = 1;
});
