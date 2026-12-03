import pool from "../config/db.js";
import fs from "node:fs";
import path from "node:path";
import { mediaStorageDir } from "../config/media-storage.js";

async function main() {
  try {
    const result = await pool.query(`
      SELECT id, filename, mime_type, storage_key
      FROM media_files
      WHERE id IN (
        SELECT media_file_id
        FROM media_analysis
        WHERE status = 'completed'::analysis_status
      )
      ORDER BY uploaded_at;
    `);

    const rows = result.rows.map((media) => {
      const filePath = path.resolve(mediaStorageDir, media.storage_key);

      const exists = fs.existsSync(filePath);

      return {
        id: media.id,
        filename: media.filename,
        exists,
        sizeMB: exists
          ? Number((fs.statSync(filePath).size / 1024 / 1024).toFixed(2))
          : null,
        filePath,
      };
    });

    console.table(rows);

    const found = rows.filter((row) => row.exists).length;
    console.log(`\nVerified: ${found}/${rows.length} original files`);
  } finally {
    await pool.end();
  }
}

main().catch(console.error);
