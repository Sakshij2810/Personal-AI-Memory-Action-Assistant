
CREATE INDEX IF NOT EXISTS idx_media_analysis_memory_search
ON media_analysis
USING GIN (
  (
    setweight(
      to_tsvector('english', COALESCE(description, '')),
      'A'
    ) ||
    setweight(
      to_tsvector('english', COALESCE(labels::text, '')),
      'B'
    )
  )
);
