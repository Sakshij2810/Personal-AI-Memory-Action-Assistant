import pool from "../config/db.js";
import { getMediaStorage } from "../services/storage/storage.service.js";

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

    const storage = getMediaStorage();
    const rows = await Promise.all(result.rows.map(async (media) => {
      const exists = await storage.fileExists("originals", media.storage_key);
      const file = exists ? await storage.getFile("originals", media.storage_key) : null;
      return { id: media.id, filename: media.filename, exists, sizeMB: file ? Number((file.length / 1024 / 1024).toFixed(2)) : null, storageKey: media.storage_key };
    }));

    console.table(rows);

    const found = rows.filter((row) => row.exists).length;
    console.log(`\nVerified: ${found}/${rows.length} original files`);
  } finally {
    await pool.end();
  }
}

main().catch(console.error);
