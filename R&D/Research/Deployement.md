# MemoSphereAI — Deployment Plan

## 1. Deployment Objectives

Deploy MemoSphereAI using free-tier services initially, with the following goals:

- Keep initial infrastructure cost at **$0/month**.
- Deploy the frontend, backend, AI microservice, database, Redis and media storage.
- Preserve the existing modular architecture.
- Keep user data isolated and securely stored.
- Support automated deployments through GitHub.
- Avoid vendor lock-in wherever possible.
- Make future migration to paid infrastructure straightforward.

**Important:** Free-tier infrastructure is intended for development, testing and an initial limited-access release. It does not provide production-grade availability, performance or backup guarantees.

---

## 2. Recommended Free-Tier Technology Stack

| Component      | Recommended service     | Purpose                                   |
| -------------- | ----------------------- | ----------------------------------------- |
| Frontend       | vercel                  | React application hosting                 |
| Backend API    | Render                  | Node.js + Express API                     |
| Face Service   | Render                  | Python + FastAPI                          |
| PostgreSQL     | Neon                    | Managed PostgreSQL + pgvector             |
| Redis          | Upstash                 | BullMQ queues and job coordination        |
| Media Storage  | AWS S3                  | Original media, thumbnails and face crops |
| Authentication | Firebase Authentication | Google authentication                     |
| Source Control | GitHub                  | Repository and deployment integration     |
| CI/CD          | GitHub Actions          | Automated testing and deployment checks   |
| AI             | Gemini API              | Image understanding and other AI tasks    |

All services must be checked against their current free-tier quotas before deployment. No paid trials or automatic billing should be enabled.

---

## 3. High-Level Deployment Architecture

```mermaid
flowchart TD
    U[User / Browser]

    subgraph Frontend
        CF[Cloudflare Pages]
    end

    subgraph Backend Infrastructure
        API[Render - Express API]
        FACE[Render - FastAPI Face Service]
        WORKER[Media / Analysis / Face Workers]
    end

    subgraph Managed Data Services
        DB[(Neon PostgreSQL + pgvector)]
        REDIS[(Upstash Redis)]
        S3[(AWS S3)]
    end

    subgraph External Services
        AUTH[Firebase Authentication]
        GEMINI[Gemini API]
    end

    U --> CF
    CF --> AUTH
    CF --> API

    API --> DB
    API --> REDIS
    API --> S3

    REDIS --> WORKER
    WORKER --> DB
    WORKER --> S3
    WORKER --> FACE
    WORKER --> GEMINI

    FACE --> API
```

### Service responsibilities

**Cloudflare Pages**

- Hosts the React frontend.
- Provides HTTPS and CDN delivery.
- Connects to the backend through environment-configured API URLs.

**Render — Backend**

- Hosts the Express API.
- Handles authentication verification, authorization, media metadata, people management and application APIs.
- Initially starts the existing BullMQ workers alongside the API process if necessary to stay within free-tier constraints.

**Render — Face Service**

- Hosts the existing Python FastAPI service.
- Handles face detection, embeddings and face-related processing.
- Remains a separate service so it can be scaled or migrated independently.

**Neon**

- Stores application data.
- Supports PostgreSQL and pgvector.
- Stores users, media metadata, people, face records, analysis results and future memory embeddings.

**Upstash**

- Provides managed Redis for BullMQ.
- Handles asynchronous job queues and job coordination.
- Use a Redis connection compatible with BullMQ, not merely a REST-based Redis integration. Verify the connection protocol and required Redis commands before adopting it.

**AWS S3**

- Stores original uploaded files, generated thumbnails and face crops.
- Replaces deployment-local media storage.
- Provides S3-compatible object storage.

**Firebase Authentication**

- Continues handling Google authentication.
- Backend verifies Firebase ID tokens and maintains the existing session strategy.

---

## 4. Persistent Storage Strategy

This is one of the most important deployment requirements.

### Current local storage

The backend currently has:

```text
backend/
├── UploadMediaLocalStorage/
├── UploadMediaThumbnails/
└── UploadFaceCrops/
```

These directories work during local development but must not be treated as persistent production storage.

Free Render web services have ephemeral filesystems. Files can disappear after restarts, redeployments or service spin-down.

### Target cloud storage

Move these storage responsibilities to a private AWS S3 bucket.

```text
MemoSphereAI AWS S3 Bucket
│
├── users/
│   └── {userId}/
│       ├── media/
│       │   └── {mediaId}/
│       │       └── original
│       │
│       ├── thumbnails/
│       │   └── {mediaId}.webp
│       │
│       └── face-crops/
│           └── {faceId}.webp
```

### Storage requirements

- Keep the bucket private.
- Never expose permanent public object URLs for private user media.
- Stream private media through authenticated backend endpoints after validating ownership.
- Validate ownership before reading, updating or deleting objects.
- Preserve the existing media deletion lifecycle.
- Delete related thumbnails and face crops when their original media is deleted.
- Use object keys rather than local filesystem paths in application records.
- Keep storage operations behind a dedicated storage abstraction.

### Migration requirement

Introduce a storage interface so that local storage and AWS S3 can use the same application-level operations.

```text
StorageService
    |
    ├── LocalStorageAdapter
    |
    └── S3StorageAdapter
```

This prevents cloud-storage logic from spreading throughout the application.

---

## 5. Database Deployment

### Provider: Neon PostgreSQL

Use Neon for the initial hosted PostgreSQL database.

Required setup:

1. Create a Neon project.
2. Create the application database.
3. Enable pgvector:

```sql
CREATE EXTENSION IF NOT EXISTS vector;
```

4. Configure the production connection string.
5. Run existing migrations against the hosted database.
6. Verify all required indexes, constraints and triggers.
7. Test database connection pooling.

### Database requirements

- Keep development, test and production databases separate.
- Never run automated test cleanup against production.
- Use parameterized SQL queries.
- Preserve user ownership checks.
- Use transactions for operations that modify related records.
- Monitor storage and compute consumption.
- Export periodic database backups independently.

**Important:** Neon Free currently includes limited compute and storage. Its free database should not be treated as a substitute for an independent backup.

---

## 6. Redis and Background Jobs

### Provider: Upstash Redis

The application currently uses BullMQ for:

- Media processing
- Image analysis
- Face processing

Deployment requirements:

1. Create a Redis database.
2. Configure a BullMQ-compatible Redis connection.
3. Store Redis credentials as backend secrets.
4. Configure queue retry policies and exponential backoff.
5. Preserve job recovery and failure handling.
6. Test Redis restarts and worker recovery.

### Initial worker deployment

The free Render plan does not provide free background-worker instances.

For the initial deployment, we can run the API and existing workers within the same backend web-service process, subject to resource limits.

```text
Render Backend Service
│
├── Express API
├── Media Worker
├── Image Analysis Worker
└── Face Processing Worker
```

This is a temporary cost-saving deployment arrangement, not the desired long-term production topology.

Keep worker initialization modular so that workers can later move into independent services.

**Important limitations:**

- Free web services can spin down after inactivity.
- Service restarts can interrupt active processing.
- Workers may not process queued jobs promptly while the service is asleep.
- Queue state must be stored in Redis, not process memory.
- Job processing must remain idempotent and recoverable.

---

## 7. AI and Face Processing Deployment

### Gemini API

Continue using the existing Gemini abstraction.

Requirements:

- Store API keys as environment secrets.
- Add retry handling for transient failures.
- Handle rate limits and quota exhaustion.
- Track model usage and processing failures.
- Keep model selection configurable.

Free AI quotas are subject to change and should be treated as limited development capacity.

### Python Face Service

Deploy the FastAPI service separately on Render.

Requirements:

- Use a production ASGI server.
- Configure health-check endpoints.
- Restrict access to trusted backend callers.
- Validate request payloads and uploaded image sizes.
- Configure timeouts and error handling.
- Keep model files and required dependencies available during deployment.

**Resource warning:** OpenCV and face-recognition models can be memory-intensive. Render's free resources may not be sufficient for reliable face processing. Benchmark the service before moving all face workloads to the hosted environment.

---

## 8. Environment Configuration

Never commit production secrets to GitHub.

### Frontend

```env
VITE_API_BASE_URL=
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
```

Only public Firebase client configuration belongs in frontend variables. Never expose private credentials or service-account keys.

### Backend

```env
NODE_ENV=production
PORT=

DATABASE_URL=

REDIS_URL=

FIREBASE_PROJECT_ID=

GEMINI_API_KEY=
GEMINI_MODEL=

AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
AWS_S3_BUCKET=
AWS_REGION=

FACE_SERVICE_URL=
FACE_SERVICE_SECRET=

SESSION_SECRET=
FRONTEND_URL=
```

### Python Face Service

```env
ENVIRONMENT=production
PORT=

FACE_SERVICE_SECRET=
```

The exact variable names should be aligned with the existing application configuration before deployment.

---

## 9. Deployment Roadmap

### Phase D1 — Deployment Preparation

- [ ] Review existing backend and frontend build scripts.
- [ ] Verify production environment configuration.
- [ ] Remove hardcoded localhost URLs.
- [ ] Add production CORS configuration.
- [ ] Add health-check endpoints.
- [ ] Verify graceful shutdown for API and workers.
- [ ] Review authentication and session-cookie settings.
- [ ] Verify production database migrations.
- [ ] Confirm no secrets or media files are tracked in Git.

**Completion:** Application is ready to run outside the local development environment.

### Phase D2 — Database and Redis

- [ ] Create Neon PostgreSQL project.
- [ ] Enable pgvector.
- [ ] Run production database migrations.
- [ ] Verify database constraints and indexes.
- [ ] Create Upstash Redis database.
- [ ] Verify BullMQ compatibility.
- [ ] Test queue creation and job processing.

**Completion:** Hosted database and Redis are working correctly.

### Phase D3 — Cloud Media Storage

- [ ] Create a private AWS S3 bucket.
- [ ] Configure AWS S3 region, bucket and IAM credentials.
- [ ] Configure and validate the existing AWS S3 storage adapter.
- [ ] Preserve local storage adapter for development.
- [ ] Verify authenticated backend streaming and ownership checks for media retrieval.
- [ ] Update upload and retrieval flows.
- [ ] Update thumbnail and face-crop storage.
- [ ] Verify media deletion and cleanup.
- [ ] Test storage ownership and access isolation.

**Completion:** All uploaded media and generated assets are stored persistently outside application servers.

### Phase D4 — Backend and Face Service

- [ ] Deploy Express API on Render.
- [ ] Configure backend environment variables.
- [ ] Deploy FastAPI face service.
- [ ] Configure secure service-to-service communication.
- [ ] Start workers using the initial deployment arrangement.
- [ ] Verify database and Redis connectivity.
- [ ] Test media processing and recovery.
- [ ] Test face detection and grouping.

**Completion:** Hosted backend and AI processing services are operational.

### Phase D5 — Frontend Deployment

- [ ] Deploy React frontend to Cloudflare Pages.
- [ ] Configure production API URL.
- [ ] Configure Firebase authorized domains.
- [ ] Configure backend CORS.
- [ ] Verify Google sign-in.
- [ ] Verify session-cookie behavior over HTTPS.
- [ ] Test frontend-to-backend communication.

**Completion:** Users can access MemoSphereAI through a hosted frontend.

### Phase D6 — Production Readiness Checks

- [ ] Test registration and login.
- [ ] Test media upload and retrieval.
- [ ] Test thumbnail generation.
- [ ] Test face processing.
- [ ] Test people confirmation and management.
- [ ] Test deletion across database and object storage.
- [ ] Verify per-user data isolation.
- [ ] Test queue retry and recovery.
- [ ] Verify error logging.
- [ ] Configure database export and backup procedures.
- [ ] Test service restart and cold-start behavior.
- [ ] Review free-tier usage and quotas.

**Completion:** Initial hosted release is ready for limited users and controlled testing.

---

## 10. Security Requirements

Security is mandatory even during the free deployment stage.

- Firebase authentication must be verified by the backend.
- Every database query involving personal data must enforce user ownership.
- Never trust a user-supplied user ID for authorization.
- Keep AWS S3 buckets private.
- Serve private media through authorized backend endpoints; never bypass ownership checks.
- Never expose database, Redis or storage credentials to the frontend.
- Use HTTPS for all external communication.
- Configure secure session cookies.
- Protect service-to-service endpoints.
- Validate file type, file size and upload content.
- Apply API rate limits.
- Avoid logging tokens, passwords or private media content.
- Keep production and test environments isolated.

---

## 11. Monitoring and Reliability

Initially, use the monitoring and logging features included in the selected free tiers.

Track:

- API errors and response times.
- Backend restarts and cold starts.
- Database connection failures.
- Redis connection failures.
- Queue waiting, active and failed jobs.
- Media processing failures.
- Face-service errors.
- Gemini API quota and rate-limit errors.
- Object-storage failures.
- Authentication and authorization failures.

Implement structured application logs with request IDs and job IDs.

Avoid storing sensitive user content in logs.

---

## 12. Free-Tier Limitations and Risks

| Service          | Important limitation                               | Mitigation                                |
| ---------------- | -------------------------------------------------- | ----------------------------------------- |
| Cloudflare Pages | Free-tier quotas and platform limits               | Monitor usage                             |
| Render           | Free services spin down and have limited resources | Accept cold starts during initial testing |
| Neon             | Limited compute and database storage               | Monitor usage and export backups          |
| Upstash          | Limited Redis storage, commands and bandwidth      | Monitor queue usage                       |
| AWS S3           | Usage-based storage and request charges            | Monitor AWS billing and media growth      |
| Firebase         | Product-specific usage quotas                      | Monitor authentication usage              |
| Gemini           | Model-specific free quotas and rate limits         | Add retries and usage tracking            |

### Critical considerations

1. Do not use Render's free Postgres for persistent production data because its free database expires after 30 days.
2. Do not store uploaded files on Render's local filesystem.
3. Do not assume a free web service can run continuously.
4. Do not assume free infrastructure provides automatic backups.
5. Do not assume OpenCV processing will fit within a small free instance.
6. Do not enable paid usage or automatic billing without explicitly reviewing the cost implications.
7. Review provider terms before using a free plan for commercial activity.

---

## 13. Future Infrastructure Evolution

The initial deployment should not become a permanent architectural limitation.

| Component      | Initial deployment      | Future option                             |
| -------------- | ----------------------- | ----------------------------------------- |
| Frontend       | Cloudflare Pages        | Cloudflare Pages / other CDN              |
| Backend        | Render                  | Dedicated container hosting               |
| Workers        | Co-located with backend | Independent worker services               |
| Face Service   | Render                  | Dedicated CPU/GPU infrastructure          |
| Database       | Neon                    | Managed PostgreSQL with backups and HA    |
| Redis          | Upstash                 | Dedicated managed Redis                   |
| Object Storage | AWS S3                  | AWS S3                                     |
| Monitoring     | Free-tier logs          | OpenTelemetry + centralized observability |
| CI/CD          | GitHub Actions          | Expanded deployment pipelines             |

### Future improvements

- Separate API and background workers.
- Add dedicated worker scaling.
- Introduce production-grade database backups and point-in-time recovery.
- Add staging and production environments.
- Add centralized observability.
- Add automated deployment rollback.
- Introduce infrastructure-as-code.
- Add CDN delivery for authorized media.
- Evaluate GPU infrastructure if face-processing demand requires it.

---

## 14. Definition of Deployment Completion

The initial deployment is considered complete when:

1. The frontend is accessible through a public HTTPS URL.
2. Users can authenticate through Google.
3. The backend API is publicly reachable and securely configured.
4. PostgreSQL and pgvector work on the hosted database.
5. Redis and BullMQ process jobs successfully.
6. Original media, thumbnails and face crops persist in AWS S3.
7. Image analysis and face processing work within available resources.
8. People recognition and management work after deployment.
9. Users cannot access another user's private data.
10. Media deletion cleans up database records and associated objects.
11. Workers recover from transient failures.
12. Deployment and free-tier usage can be monitored.

---

## 15. Official Provider Documentation

- Cloudflare Pages: https://developers.cloudflare.com/pages/
- AWS S3: https://docs.aws.amazon.com/AmazonS3/latest/userguide/Welcome.html
- Render Free Services: https://render.com/docs/free
- Neon Pricing: https://neon.com/pricing
- Neon pgvector: https://neon.com/docs/extensions/pgvector
- Upstash Redis Pricing: https://upstash.com/pricing/redis
- Firebase Pricing: https://firebase.google.com/pricing
- GitHub Actions: https://docs.github.com/en/actions

---

**Deployment Strategy:** Start with free-tier infrastructure, validate the complete application workflow, monitor resource consumption, and upgrade individual services only when actual usage or reliability requirements justify it.

**The priority is not to deploy MemoSphereAI as cheaply as possible at the expense of data safety. The priority is to establish a secure, modular and migration-friendly deployment that can grow with the product.**
