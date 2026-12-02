import pool from "../config/db.js";

async function main() {
  try {
    const result = await pool.query(`
      SELECT
        m.id,
        m.user_id,
        m.filename,
        m.mime_type,
        m.storage_key,
        a.description,
        a.labels
      FROM media_files m
      INNER JOIN media_analysis a
        ON a.media_file_id = m.id
      WHERE a.status = 'completed'::analysis_status
      ORDER BY m.uploaded_at;
    `);

    console.log(`Total evaluation media: ${result.rowCount}`);
    console.table(result.rows);
  } finally {
    await pool.end();
  }
}

main().catch(console.error);
