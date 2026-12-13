-- A fresh token is assigned whenever a deletion job is claimed.
-- Completion and retry operations must match this token so an expired
-- worker cannot overwrite the result of a newer worker.
ALTER TABLE media_deletion_jobs
ADD COLUMN lease_token UUID;

-- Efficiently locate processing jobs whose leases have expired.
CREATE INDEX media_deletion_jobs_processing_lease_idx
ON media_deletion_jobs (available_at, id)
WHERE status = 'processing';
