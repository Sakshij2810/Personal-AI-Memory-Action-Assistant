import pool from "../config/db.js";

async function main() {
  try {
    const result = await pool.query(`
      SELECT
        t.typname AS enum_name,
        e.enumlabel AS enum_value
      FROM pg_type t
      JOIN pg_enum e ON e.enumtypid = t.oid
      WHERE t.typname IN ('media_status', 'analysis_status')
      ORDER BY t.typname, e.enumsortorder
    `);

    console.table(result.rows);
  } finally {
    await pool.end();
  }
}

main().catch(console.error);
