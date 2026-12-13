import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import type { PoolClient } from "pg";

const migrationsDirectory = fileURLToPath(
  new URL("../migrations/versions/", import.meta.url),
);

export interface MigrationFile {
  version: string;
  filename: string;
  checksum: string;
  sql: string;
}

export interface AppliedMigration {
  version: string;
  filename: string;
  checksum: string;
  applied_at: Date;
}

export async function discoverMigrations(): Promise<MigrationFile[]> {
  const entries = await readdir(migrationsDirectory, {
    withFileTypes: true,
  });

  const files: MigrationFile[] = [];

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".sql")) {
      continue;
    }

    const match = entry.name.match(/^(\d{4,})_([a-z0-9_-]+)\.sql$/);

    if (!match) {
      throw new Error(
        `Invalid migration filename: ${entry.name}. Expected NNNN_description.sql`,
      );
    }

    const version = match[1];
    const sql = await readFile(
      `${migrationsDirectory}/${entry.name}`,
      "utf8",
    );

    if (!sql.trim()) {
      throw new Error(`Migration ${entry.name} is empty.`);
    }

    if (/^\s*(BEGIN|COMMIT|ROLLBACK)\s*;/im.test(sql)) {
      throw new Error(
        `${entry.name} contains a transaction statement. The runner manages transactions.`,
      );
    }

    files.push({
      version,
      filename: entry.name,
      checksum: createHash("sha256").update(sql).digest("hex"),
      sql,
    });
  }

  files.sort((a, b) => a.version.localeCompare(b.version));

  for (let index = 1; index < files.length; index += 1) {
    if (files[index - 1].version === files[index].version) {
      throw new Error(`Duplicate migration version: ${files[index].version}`);
    }
  }

  return files;
}

export async function hasMigrationLedger(
  client: PoolClient,
): Promise<boolean> {
  const result = await client.query<{ exists: boolean }>(`
    SELECT to_regclass('public.schema_migrations') IS NOT NULL AS exists
  `);

  return result.rows[0].exists;
}

export async function countApplicationTables(
  client: PoolClient,
): Promise<number> {
  const result = await client.query<{ count: number }>(`
    SELECT COUNT(*)::int AS count
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_type = 'BASE TABLE'
      AND table_name <> 'schema_migrations'
  `);

  return result.rows[0].count;
}

export async function readAppliedMigrations(
  client: PoolClient,
): Promise<AppliedMigration[]> {
  const result = await client.query<AppliedMigration>(`
    SELECT version, filename, checksum, applied_at
    FROM public.schema_migrations
    ORDER BY version
  `);

  return result.rows;
}

export function validateMigrationHistory(
  files: MigrationFile[],
  applied: AppliedMigration[],
): string[] {
  const errors: string[] = [];
  const fileByVersion = new Map(files.map((file) => [file.version, file]));

  for (const record of applied) {
    const file = fileByVersion.get(record.version);

    if (!file) {
      errors.push(
        `Applied migration ${record.version} (${record.filename}) has no matching file.`,
      );
      continue;
    }

    if (file.filename !== record.filename) {
      errors.push(
        `Filename mismatch for migration ${record.version}: database=${record.filename}, file=${file.filename}.`,
      );
    }

    if (file.checksum !== record.checksum) {
      errors.push(
        `Checksum mismatch for migration ${record.version} (${record.filename}).`,
      );
    }
  }

  return errors;
}
