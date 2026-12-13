# Phase 11 — Outstanding Issues & Beta Launch Checklist

**Status:** In Progress  
**Priority:** High  
**Goal:** Complete configurable upload limits, resolve production database errors and verify AWS S3 before opening the beta to users.

## 1. Environment-Based Upload Limits

**Goal:** Manage all upload and storage limits through environment variables without changing backend code whenever limits need to increase or decrease.

### Required Configuration

| Environment Variable         | Initial Beta Value | Purpose                            |
| ---------------------------- | -----------------: | ---------------------------------- |
| `BETA_MAX_USERS`             |                100 | Maximum registered beta users      |
| `MAX_IMAGES_PER_USER`        |                100 | Maximum images per user            |
| `MAX_AUDIO_PER_USER`         |                 10 | Maximum audio files per user       |
| `MAX_VIDEOS_PER_USER`        |                  5 | Maximum videos per user            |
| `MAX_DOCUMENTS_PER_USER`     |                 10 | Maximum documents/PDFs per user    |
| `MAX_STORAGE_MB_PER_USER`    |               1024 | Total storage allowed per user     |
| `MAX_IMAGE_SIZE_MB`          |                 10 | Maximum size of one image          |
| `MAX_VIDEO_SIZE_MB`          |                100 | Maximum size of one video          |
| `MAX_DOCUMENT_SIZE_MB`       |                 20 | Maximum size of one document       |
| `MAX_AUDIO_DURATION_MINUTES` |                 60 | Maximum duration of one audio file |

**Additional configuration to inspect and consider:**

- Maximum audio file size.
- Maximum number of files allowed in one upload request.
- Maximum concurrent uploads per user.
- Maximum multipart upload size and chunk size, if applicable.

### Implementation Checklist

- [ ] Inspect existing upload limits and identify hardcoded values.
- [ ] Add all approved limits to the central environment configuration.
- [ ] Add default values and validation for every setting.
- [ ] Update `.env.example` with descriptions and initial beta values.
- [ ] Update upload validation to read limits from environment configuration.
- [ ] Ensure original and generated media count toward storage usage.
- [ ] Ensure quota checks work for simultaneous uploads.
- [ ] Ensure changing environment values does not require code changes.
- [ ] Test smaller and larger limits using different environment configurations.
- [ ] Verify invalid or missing environment values are handled safely.

**Expected Result:** Administrators can adjust upload and storage limits through environment settings whenever platform capacity changes.

---

## 2. Render Production Database Errors

<badge color="danger">Production issue — investigation required</badge>

**Goal:** Make the production Neon database match the database structure expected by the deployed backend.

### Errors Observed in Render Logs

**Error 1: Missing media deletion table**

```text
relation "media_deletion_jobs" does not exist
```

**Error 2: Missing media column**

```text
column media.manual_description does not exist
```

### Investigation and Fix Checklist

- [ ] Identify which migrations create `media_deletion_jobs`.
- [ ] Identify which migration adds `media.manual_description`.
- [ ] Check migration status on the production Neon database.
- [ ] Compare production database structure with development.
- [ ] Take a production database backup before applying changes.
- [ ] Apply missing migrations using the existing migration system.
- [ ] Confirm all required tables and columns exist.
- [ ] Restart or redeploy the backend if required.
- [ ] Verify deletion worker starts without database errors.
- [ ] Verify embedding recovery starts without missing-column errors.
- [ ] Check Render logs for any remaining database errors.

**Important:** Do not manually create tables or columns before identifying the correct migration files.

**Expected Result:** All production workers can access the required database tables and columns without repeated errors.

---

## 3. AWS S3 Storage Verification

**Goal:** Verify that all supported media operations work correctly using AWS S3 in production.

- [ ] Confirm production storage provider is configured as S3.
- [ ] Verify AWS credentials and bucket permissions.
- [ ] Test image uploads and downloads.
- [ ] Test audio uploads and downloads.
- [ ] Test video uploads and downloads.
- [ ] Test document and PDF uploads and downloads.
- [ ] Verify generated thumbnails and other processed media.
- [ ] Verify face crops and video frames where applicable.
- [ ] Verify presigned URLs and multipart uploads.
- [ ] Confirm media deletion removes the correct S3 objects.
- [ ] Verify failed uploads do not leave unwanted objects.
- [ ] Confirm database records and S3 objects remain consistent.

**Expected Result:** All supported media is stored, retrieved and deleted correctly through S3.

---

## 4. Storage Accounting and Quota Enforcement

**Goal:** Ensure users cannot exceed their configured upload or storage limits.

- [ ] Verify per-user media counts.
- [ ] Verify original media storage accounting.
- [ ] Verify generated media storage accounting.
- [ ] Verify total storage usage per user.
- [ ] Verify pending upload reservations.
- [ ] Test concurrent upload quota protection.
- [ ] Test rejection when a user's storage limit is reached.
- [ ] Test rejection when a media category limit is reached.
- [ ] Verify failed uploads release reserved storage.
- [ ] Verify deleted files release storage usage.
- [ ] Compare dashboard totals with database records and actual S3 usage.

**Expected Result:** Storage usage and upload limits remain accurate, including during concurrent uploads and failed operations.

---

## 5. Beta Registration and Administrator Access

**Goal:** Safely manage the first 100 beta users.

- [x] Implement configurable beta registration capacity.
- [x] Implement environment-based administrator email allowlist.
- [x] Protect administrator APIs.
- [x] Add admin overview and registered-user APIs.
- [x] Implement the admin dashboard frontend.
- [x] Verify the dashboard locally.
- [ ] Verify the 100-user registration limit in production.
- [ ] Verify existing users can still log in when beta capacity is full.
- [ ] Verify ordinary users cannot access administrator features.
- [ ] Verify administrator access requires a verified email.
- [ ] Verify user management and dashboard data in production.

**Expected Result:** Only authorized administrators can manage and monitor the beta platform.

---

## 6. Reliability and Security Testing

- [ ] Test failed S3 uploads.
- [ ] Test interrupted multipart uploads.
- [ ] Test abandoned storage reservations.
- [ ] Test failed media deletion and retry handling.
- [ ] Test concurrent uploads.
- [ ] Test unauthorized media access.
- [ ] Verify user-to-user data isolation.
- [ ] Verify upload and registration rate limits.
- [ ] Verify environment secrets are not exposed.
- [ ] Review AWS bucket access and permissions.
- [ ] Review production logs for recurring errors.

**Expected Result:** Upload failures, unexpected requests and unauthorized access do not compromise user data or storage accounting.

---

## 7. Final Beta Acceptance

- [ ] All environment-based limits work correctly.
- [ ] Production database migrations are complete.
- [ ] Render workers run without recurring database errors.
- [ ] AWS S3 operations pass end-to-end tests.
- [ ] Storage accounting matches actual application records.
- [ ] Upload quotas are enforced under concurrent requests.
- [ ] Failed uploads and deletions are handled safely.
- [ ] Beta registration capacity is enforced.
- [ ] Admin dashboard works in production.
- [ ] Backend and frontend production builds pass.
- [ ] Final beta acceptance tests pass.

## Final Goal

Launch MemoSphereAI for up to 100 beta users with configurable resource limits, reliable AWS S3 storage, accurate storage tracking, secure administrator access and stable background processing.
