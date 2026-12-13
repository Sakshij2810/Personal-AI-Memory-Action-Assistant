import pool from "../config/db.js";
import {
  countApplicationTables,
  discoverMigrations,
  hasMigrationLedger,
  readAppliedMigrations,
  validateMigrationHistory,
} from "./migration-utils.js";

async function main(): Promise<void> {
  const client = await pool.connect();

  try {
    const files = await discoverMigrations();
    const ledgerExists = await hasMigrationLedger(client);

    console.log("\n--- DATABASE MIGRATION STATUS ---");

    if (!ledgerExists) {
      const tableCount = await countApplicationTables(client);

      if (tableCount > 0) {
        console.log("Status: LEGACY / UNMANAGED DATABASE");
        console.log(`Application tables: ${tableCount}`);
        console.log(
          "No migration ledger exists. Automatic migration is blocked.",
        );
        console.log(
          "An explicit, schema-validated baseline adoption is required.",
        );
      } else {
        console.log("Status: EMPTY DATABASE");
        console.log("No migration ledger exists.");
        console.log("Fresh database initialization is possible.");
      }

      console.log(`Versioned migration files: ${files.length}`);
      return;
    }

    const applied = await readAppliedMigrations(client);
    const errors = validateMigrationHistory(files, applied);
    const appliedVersions = new Set(applied.map((item) => item.version));
    const pending = files.filter(
      (file) => !appliedVersions.has(file.version),
    );

    console.log("Status: MIGRATION LEDGER FOUND");
    console.log(`Applied migrations: ${applied.length}`);
    console.log(`Pending migrations: ${pending.length}`);

    if (applied.length > 0) {
      console.table(
        applied.map((item) => ({
          version: item.version,
          filename: item.filename,
          applied_at: item.applied_at,
        })),
      );
    }

    if (pending.length > 0) {
      console.log("\nPending files:");
      for (const migration of pending) {
        console.log(`  ${migration.version} ${migration.filename}`);
      }
    }

    if (errors.length > 0) {
      console.error("\nMIGRATION HISTORY VALIDATION FAILED:");
      for (const error of errors) {
        console.error(`- ${error}`);
      }
      process.exitCode = 1;
    } else {
      console.log("\nMigration history checks passed.");
    }
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch(async (error: unknown) => {
  console.error(
    "Migration status inspection failed:",
    error instanceof Error ? error.message : error,
  );
  process.exitCode = 1;
});
