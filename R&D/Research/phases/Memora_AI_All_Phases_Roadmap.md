# MemoSphereAI — Complete Development Roadmap

**Repository:** [Personal-AI-Memory-Action-Assistant](https://github.com/Sakshij2810/Personal-AI-Memory-Action-Assistant)  
**Product:** MemoSphereAI  
**Roadmap purpose:** Build, deploy and operate a privacy-first, multimodal personal AI memory and action assistant while developing practical experience in modern AI engineering.

---

# 1. Product Vision

MemoSphereAI is a privacy-first personal AI assistant that helps users understand, organize, search and interact with information stored across photographs, screenshots, documents, videos and audio recordings.

The application connects files with people, dates, places, events and useful facts. Users can ask questions in natural language, retrieve relevant memories, understand the evidence behind answers and interact with their personal information through conversational and voice interfaces.

The long-term goal is to build a unified personal memory system rather than a collection of disconnected AI features.

## Core Product Principles

1. **Privacy first:** Every user's files, embeddings, extracted information and conversations must remain isolated.
2. **User-controlled identity:** AI may suggest similar faces, but users must confirm identities and relationships.
3. **Evidence-based answers:** The assistant must ground its answers in retrieved records and original media.
4. **Honest uncertainty:** If information is missing or evidence is insufficient, the assistant must say so rather than invent facts.
5. **Traceable information:** Extracted facts must retain references to their original files, document pages or media timestamps.
6. **Human approval:** Important actions such as deleting, moving, exporting or sharing information must require explicit confirmation.
7. **Modular architecture:** AI models, retrieval systems, tools and workflows should have clear responsibilities and replaceable integrations.
8. **Production-minded engineering:** Security, testing, observability, reliability and evaluation must be part of development.
9. **Controlled beta access:** Initial access must be limited to a manageable number of users, with clear usage and storage limits.
10. **Operational visibility:** Administrators must be able to monitor user activity, storage consumption, media processing and application health without exposing private memory content unnecessarily.

## How to Use This Roadmap

- Completed phases represent capabilities already implemented.
- The current in-progress phase is the immediate development priority.
- Paused phases remain part of the long-term plan but should not interrupt the current milestone.
- Each phase should produce a working, testable capability.
- Maintain database migrations, automated tests and implementation checkpoints.
- Do not mark a phase complete merely because some related database fields or UI components exist.
- Verify implementation, authorization, tests and deployment requirements before declaring a milestone complete.

---

# PART A — COMPLETED DEVELOPMENT PHASES

These phases establish the application's authentication, media-processing, people-recognition, multimodal intelligence, retrieval and voice capabilities.

# Phase 1 — Project Foundation & Media Upload

**Status:** Completed  
**Level:** Beginner  
**Primary outcome:** A working application that securely manages uploaded photographs.

## What Was Built

Established the frontend and backend foundation, user authentication, media upload, local file storage and gallery functionality.

Users can authenticate, upload photographs, view their media and delete their own files.

## Completed Checkpoints

- [x] Created the frontend using React and TypeScript.
- [x] Configured Tailwind CSS and the initial application structure.
- [x] Created the backend using Node.js, Express and TypeScript.
- [x] Configured PostgreSQL and established the initial database structure.
- [x] Integrated Firebase Google authentication.
- [x] Implemented protected backend routes and authenticated user sessions.
- [x] Implemented media upload APIs with file validation.
- [x] Configured local media storage.
- [x] Saved media metadata in PostgreSQL.
- [x] Built the media gallery.
- [x] Implemented media deletion.
- [x] Enforced ownership checks when accessing and deleting media.

## Technologies Used

React, TypeScript, Tailwind CSS, Node.js, Express, PostgreSQL, Firebase Authentication, Multer and local file storage.

## Definition of Done

- [x] Users can authenticate securely.
- [x] Users can upload photographs.
- [x] Original media files are stored and their metadata is saved.
- [x] The gallery displays uploaded photographs after refreshing.
- [x] Users can delete their own media.
- [x] Backend routes enforce media ownership.

**Deliverable:** A functional application foundation with secure personal media management.

---

# Phase 2 — Background Media Processing Foundation

**Status:** Completed  
**Level:** Beginner to Intermediate  
**Primary outcome:** A reliable asynchronous processing pipeline.

## What Was Built

Introduced background processing so expensive operations do not block upload requests.

The application can enqueue media-processing jobs, execute them through independent workers, track processing status and retry failed jobs.

## Completed Checkpoints

- [x] Integrated Redis for queue infrastructure.
- [x] Configured BullMQ for background job processing.
- [x] Created the `media-processing` queue.
- [x] Implemented a separate media-processing worker.
- [x] Added processing status tracking.
- [x] Enqueued jobs after successful media uploads.
- [x] Used Sharp to read image metadata and generate thumbnails.
- [x] Generated 300-pixel WebP thumbnails at quality 80.
- [x] Configured worker concurrency and retry behaviour.
- [x] Implemented three job attempts with exponential backoff.
- [x] Added recovery handling for interrupted or unfinished jobs.
- [x] Implemented periodic recovery checks.
- [x] Tested processing failures, retries and worker recovery.

## Technologies Used

Node.js, TypeScript, BullMQ, Redis, PostgreSQL, Sharp and background workers.

## Definition of Done

- [x] Upload requests do not wait for image processing to finish.
- [x] Uploaded images are added to the queue.
- [x] Workers process jobs independently.
- [x] Original images remain unchanged.
- [x] Thumbnails are generated successfully.
- [x] Processing status is persisted in PostgreSQL.
- [x] Failed jobs can be retried.
- [x] Interrupted processing can be recovered.

**Deliverable:** A reusable background-processing foundation for future AI workloads.

---

# Phase 3 — Image Understanding & Basic Visual Analysis

**Status:** Completed  
**Level:** Intermediate  
**Primary outcome:** AI-generated descriptions and visual metadata for photographs.

## What Was Built

Integrated Gemini-based image analysis to generate descriptions and useful visual labels.

The analysis runs asynchronously and stores its results separately from original media.

## Completed Checkpoints

- [x] Integrated the Gemini SDK.
- [x] Created an abstraction for image-analysis operations.
- [x] Configured the selected Gemini model.
- [x] Created the `media_analysis` database structure.
- [x] Implemented an image-analysis background worker.
- [x] Connected the worker to the processing pipeline.
- [x] Generated descriptions for uploaded photographs.
- [x] Extracted useful visual labels.
- [x] Stored analysis results against original media records.
- [x] Implemented analysis status tracking.
- [x] Added polling support to retrieve analysis results.
- [x] Displayed generated descriptions and labels in the frontend.
- [x] Handled model failures and unsuccessful analysis jobs.

## Technologies Used

Google Gemini, `@google/genai`, Node.js, TypeScript, BullMQ, Redis, PostgreSQL and React.

## Definition of Done

- [x] Images can be analysed in the background.
- [x] AI-generated descriptions and labels are saved.
- [x] Original media remains unchanged.
- [x] Failed analysis does not break the gallery.
- [x] Users can view generated descriptions and labels.

**Deliverable:** Photographs have machine-generated descriptions and visual metadata.

---

# Phase 4 — Face Detection & Face Embeddings

**Status:** Completed  
**Level:** Intermediate  
**Primary outcome:** Face detection and numerical representations for face comparison.

## What Was Built

Introduced a separate Python face-processing service to detect faces, generate face crops and calculate numerical face embeddings.

These embeddings allow the application to compare faces and suggest which photographs may contain the same person.

Face similarity is not treated as confirmed identity.

## Completed Checkpoints

- [x] Created a separate Python FastAPI face-processing service.
- [x] Configured the Python environment.
- [x] Integrated OpenCV-based face detection.
- [x] Configured the YuNet face detector.
- [x] Integrated the SFace face-recognition model.
- [x] Detected faces and extracted bounding-box information.
- [x] Generated face crops.
- [x] Generated 128-dimensional face embeddings.
- [x] Created the database structure for detected faces.
- [x] Linked detected faces to original media records.
- [x] Integrated the face-processing service with the Node.js backend.
- [x] Configured the `face-processing` BullMQ queue.
- [x] Implemented background face-processing jobs.
- [x] Added processing status and error handling.
- [x] Tested face detection and similarity comparison.

## Technologies Used

Python, FastAPI, OpenCV, YuNet, SFace, PostgreSQL, pgvector, Node.js, TypeScript, BullMQ and Redis.

## Definition of Done

- [x] Faces can be detected in photographs.
- [x] Face crops and bounding boxes can be generated.
- [x] Face embeddings are generated and stored.
- [x] Face records link to their original media.
- [x] Similarity comparison works on sample data.
- [x] The application does not automatically assume a person's identity.

**Deliverable:** A face-processing system that can detect and compare faces without claiming to know who they are.

---

# Phase 5 — People Grouping & User Identity Confirmation

**Status:** Completed  
**Level:** Intermediate to Advanced  
**Primary outcome:** User-controlled people recognition and identity management.

## What Was Built

Introduced face grouping and a people-management workflow.

The application compares face embeddings, creates suggested groups and allows users to review, confirm and correct identities.

The user remains responsible for confirming who a person is and how that person is related to them.

## Completed Checkpoints

- [x] Implemented similarity-based face grouping.
- [x] Implemented complete-link grouping logic.
- [x] Added similarity threshold configuration.
- [x] Prevented duplicate media records inside the same group.
- [x] Added limits to protect grouping operations from excessively large datasets.
- [x] Implemented APIs to retrieve suggested face groups.
- [x] Added support for retrieving individual ungrouped faces.
- [x] Built the People Recognition interface.
- [x] Built the People Directory.
- [x] Built individual Person Gallery pages.
- [x] Implemented user-confirmed identity creation.
- [x] Added duplicate-name prevention using normalized names.
- [x] Implemented face assignment and removal.
- [x] Implemented face movement between confirmed people.
- [x] Implemented group merging and splitting.
- [x] Added database-level protection against invalid people records.
- [x] Implemented cleanup for empty person records.
- [x] Added support for confirming individual faces.
- [x] Added support for storing user-confirmed relationship information.
- [x] Added ownership validation for people and face records.
- [x] Implemented face-crop retrieval.
- [x] Added face-crop cleanup requirements to media deletion workflows.
- [x] Added automated backend tests for face and people-management workflows.
- [x] Verified the Phase 5 test milestone with 198 passing test cases.

## Technologies Used

Python, FastAPI, OpenCV, YuNet, SFace, PostgreSQL, pgvector, Node.js, Express, TypeScript, BullMQ, Redis, React, TanStack Query and automated testing tools.

## Definition of Done

- [x] Similar faces can be grouped.
- [x] Users can review and confirm identities.
- [x] Users can correct incorrect groupings.
- [x] Users can move faces between confirmed people.
- [x] Users can merge and split groups.
- [x] Individual faces can be confirmed.
- [x] People can have user-confirmed relationship information.
- [x] Confirmed people have their own galleries.
- [x] Duplicate normalized names are prevented.
- [x] Empty person records are cleaned up.
- [x] Ownership and data-integrity checks are enforced.
- [x] The Phase 5 test milestone reached 198 passing test cases.

**Deliverable:** A user-controlled people-recognition system with identity management, correction workflows and a tested backend.

---

# Phase 6 — AI Memory Search, Hybrid Retrieval & RAG

**Status:** Completed  
**Level:** Advanced  
**Primary outcome:** A multimodal memory retrieval and conversational RAG system.

## What Was Built

Developed the memory retrieval and conversational intelligence foundation so users can ask natural-language questions and retrieve relevant information from their personal media.

The retrieval architecture combines structured database queries, keyword search and semantic vector retrieval.

The system uses retrieved evidence to generate grounded responses.

## Completed Capabilities

### Embedding and Knowledge Indexing

- [x] Defined the searchable memory data model.
- [x] Designed embedding and indexing tables with source references.
- [x] Integrated Gemini Embedding 2 for searchable memory representations.
- [x] Implemented embedding generation and indexing workflows.
- [x] Implemented text and image embedding support.
- [x] Stored embedding metadata and source references.
- [x] Kept face embeddings separate from general-purpose semantic embeddings.

### Vector Search and Retrieval

- [x] Integrated PostgreSQL with pgvector.
- [x] Implemented vector storage and indexing.
- [x] Implemented structured SQL retrieval.
- [x] Implemented keyword retrieval.
- [x] Implemented semantic vector retrieval.
- [x] Implemented hybrid retrieval and result merging.
- [x] Implemented ranking and reranking logic.
- [x] Added metadata filtering and source references.

### RAG and Orchestration

- [x] Integrated LangChain where appropriate.
- [x] Implemented structured query-intent extraction.
- [x] Built LangGraph retrieval orchestration.
- [x] Implemented typed application tools and function calling.
- [x] Built the RAG answer-generation pipeline.
- [x] Added evidence references and uncertainty handling.
- [x] Connected retrieval results to original media records.

### Conversational Interface

- [x] Built the conversational memory interface.
- [x] Implemented conversation persistence.
- [x] Added follow-up question support.
- [x] Displayed retrieved media and relevant records.
- [x] Added evidence references and source details.
- [x] Connected search results to original media.

### Security and Testing

- [x] Implemented authenticated user context for retrieval.
- [x] Added cross-user data isolation checks.
- [x] Tested semantic searches with realistic queries.
- [x] Created retrieval evaluation examples.

## Technologies Used

PostgreSQL, pgvector, PostgreSQL full-text search, Gemini, Gemini Embedding 2, LangChain, LangGraph, Node.js, TypeScript, React, Redis and BullMQ.

## Definition of Done

- [x] Users can ask natural-language questions about their memories.
- [x] Exact queries can use structured database retrieval.
- [x] Semantic queries can use vector retrieval.
- [x] Hybrid retrieval combines relevant results.
- [x] Retrieved records are scoped to the authenticated user.
- [x] The assistant generates answers from retrieved evidence.
- [x] Answers include references to original media.
- [x] The assistant handles missing or uncertain evidence honestly.
- [x] LangGraph coordinates the retrieval workflow.
- [x] Tool calling invokes validated application services.
- [x] Conversation history and follow-up questions work.

**Deliverable:** A conversational personal memory assistant powered by hybrid retrieval, pgvector, RAG, LangChain, LangGraph and tool calling.

---

# Phase 7 — Screenshots, PDFs & Document Intelligence

**Status:** Completed  
**Level:** Advanced  
**Primary outcome:** Searchable and structured intelligence extracted from personal documents.

## What Was Built

Extended MemoSphereAI beyond photographs to support screenshots, PDFs, receipts, tickets, notes and other documents.

The document pipeline extracts text and useful structured information, preserves the original source and makes extracted content available to the memory retrieval system.

## Completed Capabilities

### Document Ingestion

- [x] Defined supported document formats.
- [x] Implemented document upload validation.
- [x] Implemented document-specific processing.
- [x] Configured a 20 MB document upload limit.
- [x] Configured document processing limits.
- [x] Added document metadata and processing status.
- [x] Implemented document-processing APIs and workers.

### Text Extraction and OCR

- [x] Implemented PDF text extraction.
- [x] Implemented OCR for scanned documents and screenshots.
- [x] Integrated Gemini-based document intelligence.
- [x] Extracted text from supported document types.
- [x] Preserved document and page-level source information where available.
- [x] Handled multi-page documents.
- [x] Added extraction failure handling.

### Structured Information Extraction

- [x] Implemented structured information extraction.
- [x] Extracted useful fields from supported documents.
- [x] Stored extracted information separately from original files.
- [x] Retained references to the original document.

### Document RAG

- [x] Implemented document chunking.
- [x] Generated embeddings for searchable document chunks.
- [x] Integrated document content into hybrid retrieval.
- [x] Added document retrieval capabilities to the assistant.
- [x] Linked document search results to their source documents.

### Document Interface

- [x] Implemented the document intelligence interface.
- [x] Added document upload functionality.
- [x] Displayed processing and extraction results.
- [x] Connected document results to the original document.

## Technologies Used

Node.js, TypeScript, Gemini, PostgreSQL, pgvector, BullMQ, Redis, PDF extraction libraries, OCR and React.

## Definition of Done

- [x] Users can upload supported document formats.
- [x] Digital PDFs and scanned documents can be processed.
- [x] OCR extracts useful text.
- [x] Structured fields can be extracted.
- [x] Extracted information retains source references.
- [x] Documents and their contents are searchable.
- [x] The AI assistant can retrieve document-related evidence.
- [x] Users can access the original document from relevant results.

**Deliverable:** A searchable document intelligence system integrated with the personal memory and RAG architecture.

---

# Phase 8 — Video & Audio Memory Intelligence

**Status:** Completed  
**Level:** Advanced  
**Primary outcome:** Searchable memories extracted from video and audio recordings.

## What Was Built

Implemented video and audio ingestion, media processing, video-frame analysis, speech transcription and timestamp-aware retrieval.

The system can extract meaningful information from recordings and connect search results to the relevant parts of the original media.

## Completed Capabilities

### Video Processing

- [x] Defined supported video formats.
- [x] Implemented video upload validation.
- [x] Implemented video metadata extraction.
- [x] Integrated FFmpeg for media processing.
- [x] Extracted representative video frames.
- [x] Configured frame extraction at 10-second intervals.
- [x] Configured a maximum of 30 extracted frames.
- [x] Generated JPEG frames.
- [x] Analysed extracted frames using Gemini.
- [x] Generated scene descriptions.
- [x] Stored video scene information and timestamps.

### Audio Processing

- [x] Defined supported audio formats.
- [x] Implemented audio upload validation.
- [x] Integrated Gemini transcription.
- [x] Implemented chunked processing for long recordings.
- [x] Configured 28-minute chunks with overlap.
- [x] Configured the maximum supported recording duration.
- [x] Stored transcript segments and timestamps.
- [x] Implemented transcription error handling.

### Unified Retrieval

- [x] Generated embeddings for transcript segments.
- [x] Generated embeddings for video scene descriptions.
- [x] Integrated audio and video information into hybrid retrieval.
- [x] Connected video and audio retrieval to the assistant.
- [x] Preserved original media references.
- [x] Implemented timestamp-aware media navigation.

### Interface and Reliability

- [x] Implemented audio and video upload interfaces.
- [x] Implemented media processing status handling.
- [x] Added video streaming support.
- [x] Implemented timestamp-based navigation.
- [x] Added failure and retry handling.
- [x] Tested audio/video processing and deletion workflows.

## Technologies Used

FFmpeg, Gemini, Gemini 3.5 Transcribe, PostgreSQL, pgvector, BullMQ, Redis, Node.js, TypeScript and React.

## Definition of Done

- [x] Users can upload supported video and audio files.
- [x] Video and audio metadata is extracted.
- [x] Video frames can be analysed.
- [x] Audio can be transcribed.
- [x] Transcript segments retain timestamps.
- [x] Users can navigate to relevant recording timestamps.
- [x] Video and audio information is searchable.
- [x] The assistant can retrieve evidence from recordings.
- [x] Processing is asynchronous and handles failures.

**Deliverable:** A searchable video and audio memory system integrated with the unified RAG architecture.

---

# Phase 9 — Voice Agent & Conversational Interface

**Status:** Completed  
**Level:** Advanced  
**Primary outcome:** A voice-enabled personal memory assistant using the existing AI retrieval and agent architecture.

## What Was Built

Implemented the voice interaction experience using the existing assistant infrastructure.

The voice interface reuses the application's memory and conversation capabilities rather than introducing a separate memory engine.

## Completed Capabilities

- [x] Implemented the voice interaction interface.
- [x] Implemented the voice assistant visual experience.
- [x] Integrated the Gemini Live API.
- [x] Implemented backend voice token generation.
- [x] Added the voice token API.
- [x] Connected voice interaction to the existing assistant architecture.
- [x] Implemented voice connection and error handling.
- [x] Added voice diagnostics.
- [x] Integrated the voice diagnostics route.
- [x] Preserved the existing text-based conversational experience.

## Technologies Used

React, TypeScript, Gemini Live API, Node.js, Express, LangGraph and the existing MemoSphereAI retrieval infrastructure.

## Definition of Done

- [x] Users can interact with the assistant through the voice interface.
- [x] The application can establish the configured real-time voice connection.
- [x] Voice authentication tokens are generated by the backend.
- [x] Voice failures can be diagnosed.
- [x] The existing memory and assistant architecture remains the foundation.

**Deliverable:** A voice-enabled interface for interacting with MemoSphereAI.

---

# PART B — CURRENT DEVELOPMENT PRIORITY

# Phase 10 — Retrieval Improvements & System Stabilization

**Status:** In Progress  
**Level:** Advanced  
**Primary outcome:** Stabilize multimodal memory retrieval, People Directory integration, Voice Agent reliability, and media/document upload workflows before Beta Launch.

## What Was Built

Improved the existing memory retrieval architecture with person-aware search, relationship resolution, conversation-context isolation, and complete person-photo evidence retrieval.

Also fixed an embedding queue recovery race condition and strengthened automated regression coverage.

## Completed Capabilities

- [x] Implemented person-aware memory retrieval.
- [x] Integrated People Directory resolution into the retrieval graph.
- [x] Added relationship-based person resolution.
- [x] Added person-constrained retrieval across supported search methods.
- [x] Separated the latest user query from conversation history for person resolution.
- [x] Fixed stale embedding queue recovery cleanup.
- [x] Improved person-only retrieval to preserve all associated photo evidence.
- [x] Verified retrieval of all 12 Ruchika-associated photos through the live UI.
- [x] Verified retrieval of all 8 Prerana-associated photos through the live UI.
- [x] Added regression tests for person retrieval and conversation-history isolation.
- [x] Passed the complete backend test suite (57 files, 557 tests).

## Remaining Work

- [ ] Fix relationship aliases for nana, nani, mama, father, and self.
- [ ] Complete person-and-event combined retrieval.
- [ ] Improve conversational follow-up and pronoun resolution.
- [ ] Improve event phrase normalization and retrieval consistency.
- [ ] Complete manual-description and filename retrieval validation.
- [ ] Improve numeric and multi-record database retrieval.
- [ ] Stabilize Voice Agent diagnostics and new-user flows.
- [ ] Validate audio/video upload workflows.
- [ ] Fix PDF processing and enforce PDF-only validation.
- [ ] Complete frontend/backend regression testing and production builds.

## Technologies Used

React, TypeScript, Node.js, Express, PostgreSQL, Redis, BullMQ, LangGraph, Gemini, vector search, and the existing MemoSphereAI retrieval infrastructure.

## Definition of Done

- [ ] Multimodal retrieval returns complete and relevant results.
- [ ] People Directory names and relationships resolve reliably.
- [ ] Person-and-event searches work correctly.
- [ ] Conversational follow-ups resolve references when unambiguous.
- [ ] Voice Agent works reliably for new and existing users.
- [ ] Audio/video uploads and PDF processing are validated.
- [ ] Backend/frontend tests and production builds pass.
- [ ] Database migrations, indexes, and user isolation are validated.

**Deliverable:** A stable multimodal personal memory assistant with reliable retrieval, People Directory integration, and validated voice and upload workflows.

---

# Phase 11 — Beta Launch, S3 Storage & Admin Dashboard

**Status:** In Progress  
**Level:** Advanced  
**Primary outcome:** Prepare MemoSphereAI for a controlled 100-user beta with durable media storage, per-user usage limits and administrator management.

## What We Are Building

Preparing MemoSphereAI for its first beta release, supporting up to 100 registered users.

This phase focuses on completing S3 storage integration, enforcing per-user upload and storage quotas, introducing beta access management and building a protected administrator dashboard.

Detailed implementation requirements, configurations and acceptance criteria are maintained separately in `BETA_LAUNCH_PLAN.md`.

## Key Capabilities

### Beta Access Management

- [ ] Enforce a maximum of 100 registered beta users.
- [ ] Prevent new registrations when beta capacity is reached.
- [ ] Preserve login access for existing users.
- [ ] Implement beta-full messaging and access requests.
- [ ] Add administrator-controlled account management.

### S3 Storage Integration

- [x] Implemented local and S3 storage adapters.
- [x] Added storage provider configuration.
- [x] Implemented multipart uploads and presigned URLs.
- [ ] Complete S3 integration across all media operations.
- [ ] Verify storage and retrieval of originals, thumbnails, face crops and video frames.
- [ ] Complete deletion, cleanup and storage migration verification.

### User Quotas and Usage Tracking

- [ ] Enforce per-user media upload limits.
- [ ] Implement a 1,024 MB storage quota per user.
- [ ] Count original and generated media toward storage usage.
- [ ] Track media counts and storage consumption in PostgreSQL.
- [ ] Implement concurrency-safe quota enforcement.
- [ ] Display upload limits and remaining storage in the frontend.

### Administrator Dashboard

- [ ] Build a protected `/admin` dashboard.
- [ ] Display beta registration and account statistics.
- [ ] Implement user search and account management.
- [ ] Display per-user media counts and storage consumption.
- [ ] Display storage analytics and processing activity.
- [ ] Add administrator action auditing.
- [ ] Provide operational and AWS storage-cost visibility where available.

### Beta Reliability and Security

- [ ] Enforce backend authorization and tenant isolation.
- [ ] Add upload and registration rate limits.
- [ ] Implement storage usage reconciliation.
- [ ] Handle failed uploads and abandoned storage operations.
- [ ] Add storage quota warnings and emergency upload controls.
- [ ] Complete beta end-to-end and concurrency testing.

## Initial Beta Limits

| Resource               | Limit per user |
| ---------------------- | -------------: |
| Registered beta users  |            100 |
| Images                 |            100 |
| Audio files            |             10 |
| Videos                 |              5 |
| Documents / PDFs       |             10 |
| Total storage          |       1,024 MB |
| Maximum image size     |          10 MB |
| Maximum video size     |         100 MB |
| Maximum document size  |          20 MB |
| Maximum audio duration |     60 minutes |

Audio file-size limits will be finalized separately.

## Technologies Used

AWS S3, AWS SDK, PostgreSQL, Redis, BullMQ, Node.js, Express, TypeScript and React.

## Definition of Done

- [ ] The 100-user beta registration limit is enforced.
- [ ] S3 storage works across all supported media categories.
- [ ] Per-user upload and storage quotas are enforced by the backend.
- [ ] Storage usage is accurately tracked and reconciled.
- [ ] Users can view their upload and storage usage.
- [ ] Administrators can securely manage beta users.
- [ ] The admin dashboard provides storage and processing analytics.
- [ ] Security, reliability and beta end-to-end tests pass.

## **Deliverable:** A controlled 100-user MemoSphereAI beta with durable S3 storage, enforced user quotas and a protected administrator dashboard.

# PART C — PAUSED DEVELOPMENT PHASES

These phases remain part of the long-term product roadmap. They are paused while the beta access, storage, administration and deployment work is completed.

# Phase 11 — MCP Integration & Extensible Agentic Tool Platform

**Status:** Paused  
**Priority:** Future development  
**Primary outcome:** A secure, interoperable tool platform that allows external AI clients to interact with MemoSphereAI.

## Objective

Expose selected MemoSphereAI capabilities through the Model Context Protocol (MCP).

MCP provides a standard way for compatible AI clients to discover and use tools and resources exposed by an application.

The internal assistant will continue to use its application services and tool-calling workflow. The MCP server will provide a separate interoperability layer over those same services.

MCP must not replace the application's authorization, retrieval or business logic.

## Planned Architecture

1. Application services own business logic and data access.
2. The internal agent uses validated application tools.
3. The MCP adapter exposes selected capabilities through the MCP protocol.
4. External AI clients can discover and invoke permitted MCP tools.
5. Every operation is authenticated, authorized and audited.

## Planned MCP Tools

### Read-Only Tools

- `search_memories`
- `semantic_search`
- `search_people`
- `get_person_gallery`
- `get_media_details`
- `search_document_content`
- `get_memory_timeline`

### Resources

Expose suitable user-authorized memory information and metadata through MCP resources where appropriate.

### Future Action Tools

Potential operations include creating collections, exporting selected memories or organizing media.

Destructive or sensitive operations must require explicit approval.

## Security Requirements

- Authenticate MCP clients.
- Enforce per-user authorization.
- Scope every tool invocation to the authenticated user's account.
- Never expose direct database access to the model.
- Validate all tool arguments.
- Apply rate limits.
- Audit sensitive operations.
- Use explicit permission boundaries for external clients.
- Require confirmation for important actions.

## Technologies

Model Context Protocol SDK, Node.js, TypeScript, Express or a suitable MCP transport adapter, existing application services and authentication infrastructure.

## Implementation Checkpoints

- [ ] Study MCP architecture, tools, resources and prompts.
- [ ] Define the MCP server boundary.
- [ ] Create the MCP server using the official SDK.
- [ ] Implement read-only memory-search tools.
- [ ] Implement person and media retrieval tools.
- [ ] Implement document retrieval tools.
- [ ] Connect MCP tools to existing application services.
- [ ] Configure a suitable development transport.
- [ ] Evaluate authenticated remote transport for deployment.
- [ ] Test MCP tool discovery and invocation.
- [ ] Implement authentication and authorization.
- [ ] Add validation, rate limiting and audit logging.
- [ ] Test access isolation between users.
- [ ] Connect a compatible external AI client.
- [ ] Document exposed tools and permissions.
- [ ] Evaluate approval-based action tools.

## Definition of Done

- [ ] MemoSphereAI exposes selected capabilities through an MCP server.
- [ ] Compatible external clients can discover and invoke permitted tools.
- [ ] MCP tools reuse existing application services.
- [ ] Every operation enforces authenticated user ownership.
- [ ] Tool arguments are validated.
- [ ] Sensitive operations require explicit approval.
- [ ] Tool usage can be audited.
- [ ] MCP does not bypass application security boundaries.

**Deliverable:** A secure MCP integration that makes MemoSphereAI's personal memory capabilities available to compatible AI clients.

---

# Phase 12 — Production Readiness, AI Evaluation, Security & Deployment

**Status:** Paused  
**Priority:** After the current beta implementation  
**Primary outcome:** A measurable, secure and production-ready application.

## Objective

Complete the operational and production-readiness requirements needed to move beyond a controlled beta.

This phase focuses on the reliability of the complete application, including authentication, storage, background workers, AI workflows, retrieval quality, tool permissions, observability and deployment.

Some deployment and storage work is already being addressed in Phase 10. This phase covers the remaining production-readiness work and final verification.

## AI Evaluation and Observability

### Retrieval Evaluation

- [ ] Create a representative dataset of natural-language memory questions.
- [ ] Define expected relevant records for each question.
- [ ] Measure retrieval precision and recall.
- [ ] Evaluate ranking quality using MRR and nDCG.
- [ ] Compare structured, keyword, vector and hybrid retrieval.
- [ ] Benchmark retrieval latency.

### Answer Evaluation

- [ ] Evaluate whether answers are grounded in retrieved evidence.
- [ ] Measure citation and source-reference correctness.
- [ ] Test insufficient-evidence responses.
- [ ] Detect unsupported claims and hallucinations.
- [ ] Evaluate consistency across model providers and prompt changes.

### Agent and Workflow Observability

- [ ] Trace LangGraph workflow execution.
- [ ] Record tool calls and execution results.
- [ ] Monitor model latency and token usage.
- [ ] Track processing failures and retries.
- [ ] Measure cost per query.
- [ ] Monitor queue health and worker performance.
- [ ] Identify slow retrieval and generation stages.

Use LangSmith where it adds value to LangChain and LangGraph workflows. Keep application-wide metrics and logs available through appropriate observability infrastructure such as OpenTelemetry.

## Security and Privacy

- [ ] Audit authentication and session management.
- [ ] Enforce ownership checks across every API and retrieval operation.
- [ ] Evaluate PostgreSQL Row-Level Security where appropriate.
- [ ] Prevent cross-user retrieval and embedding leakage.
- [ ] Protect original media and face crops.
- [ ] Secure original media using private storage and controlled access.
- [ ] Validate file uploads and document-processing inputs.
- [ ] Protect tools against prompt injection and unsafe arguments.
- [ ] Keep secrets out of source control.
- [ ] Add rate limits and abuse protection.
- [ ] Audit sensitive operations.
- [ ] Define data retention, deletion and account-removal procedures.

## Reliability and Deployment

- [ ] Separate development and production configurations.
- [ ] Containerize the frontend, backend and supporting services.
- [ ] Configure production PostgreSQL.
- [ ] Configure production Redis.
- [ ] Configure production background workers.
- [ ] Implement structured logging and health checks.
- [ ] Configure database and file backups.
- [ ] Test recovery procedures.
- [ ] Configure CI/CD.
- [ ] Deploy the main backend.
- [ ] Deploy required worker services.
- [ ] Verify frontend-backend production integration.
- [ ] Monitor production behaviour.
- [ ] Run load and concurrency tests.
- [ ] Document operational procedures and known limitations.

## Definition of Done

- [ ] The application is deployed in a production environment.
- [ ] User data and media remain private.
- [ ] Retrieval and tool calls enforce ownership.
- [ ] AI answers can be evaluated against a test dataset.
- [ ] Retrieval quality and latency are measurable.
- [ ] Agent workflows and background jobs are observable.
- [ ] Production errors can be investigated through logs and traces.
- [ ] Backups and recovery procedures have been tested.
- [ ] Upload, processing, search, chat and deletion workflows work in production.
- [ ] Security and authorization tests pass.
- [ ] The system has been load-tested against its intended user capacity.

**Deliverable:** A deployed, observable, secure and measurable personal AI memory platform.

---

# PART D — FUTURE PRODUCT REQUIREMENTS

These requirements are intentionally paused. They should be resumed after the beta and production foundations are stable.

# FR-1 — Event & Ceremony Recognition

**Status:** Paused  
**Priority:** Future requirement

## Objective

Allow users to organize photographs around events such as weddings, birthdays, trips, celebrations and family gatherings.

The system should suggest event categories using visual information and user-confirmed metadata.

## Planned Features

- Event suggestions from photographs.
- Wedding ceremony classification such as Haldi, Mehendi, Sangeet, Varmala, Wedding and Reception.
- User-created events.
- Event editing and renaming.
- Review and correction of AI-generated event labels.
- Event galleries.
- Many-to-many relationships between photographs and events.
- Support for one photograph appearing in multiple collections.

## Future Checkpoints

- [ ] Define the event and ceremony data model.
- [ ] Implement event creation and management APIs.
- [ ] Generate event suggestions.
- [ ] Add user review and correction workflows.
- [ ] Implement media-to-event relationships.
- [ ] Support multiple event memberships.
- [ ] Build event galleries.
- [ ] Test with varied real-world event collections.

## Technologies and Skills

PostgreSQL, React, TypeScript, Gemini or another vision model, computer vision, classification, relational modelling and human-in-the-loop AI.

---

# FR-2 — Expanded Personal Memory & Relationship Graph

**Status:** Paused  
**Priority:** Future requirement

## Objective

Build a richer structured representation of a user's personal memories by connecting people, photographs, events, dates, places and facts.

The system should distinguish between user-confirmed facts, extracted information and AI-generated suggestions.

## Planned Features

- User-confirmed person relationships.
- Person-to-media relationships.
- Person-to-event relationships.
- Event dates and locations.
- Memory facts with original source references.
- Editable and removable relationships.
- Timeline-oriented memory connections.
- A structured relationship graph for complex memory queries.

## Future Checkpoints

- [ ] Review the existing people and relationship schema.
- [ ] Define supported memory relationship types.
- [ ] Design the extended memory-fact model.
- [ ] Link facts to source media or explicit user input.
- [ ] Add date and location relationships.
- [ ] Implement editing and deletion.
- [ ] Evaluate graph-oriented representations for complex relationships.
- [ ] Integrate structured memory facts with retrieval.
- [ ] Test ownership and data integrity.

## Technologies and Skills

PostgreSQL, relational modelling, graph data modelling, knowledge representation, entity relationships, provenance tracking and structured memory systems.

---

# FR-3 — Dedicated Structured Search & Advanced Filters

**Status:** Paused  
**Priority:** Future requirement

## Objective

Provide a dedicated interface for users who prefer selecting filters instead of asking questions through chat.

## Planned Features

- Search by confirmed person.
- Search by event.
- Search by date or date range.
- Search by labels and metadata.
- Filter by media type.
- Combine multiple filters.
- Sort and paginate results.
- Display original media and relevant metadata.
- Save frequently used filters where appropriate.

## Future Checkpoints

- [ ] Review the search capabilities implemented in Phase 6.
- [ ] Identify filter requirements not covered by conversational search.
- [ ] Design dedicated search APIs.
- [ ] Implement combined filters.
- [ ] Build an advanced search interface.
- [ ] Add pagination and sorting.
- [ ] Test complex combinations and large result sets.

## Technologies and Skills

PostgreSQL, SQL, indexing, query optimization, React, TypeScript, API design and search UX.

---

# FR-4 — Albums, Collections & Safe Memory Actions

**Status:** Paused  
**Priority:** Future requirement

## Objective

Allow users to organize memories into albums and collections, including collections proposed by the AI assistant.

The assistant must preview proposed changes and wait for user approval before performing important actions.

## Planned Features

- Create, rename and delete albums.
- Add and remove photographs.
- Support one photograph appearing in multiple albums.
- Generate AI collection proposals.
- Preview proposed album contents.
- Approve or reject proposed actions.
- Export albums as downloadable files.
- Track important action requests.
- Require confirmation for destructive operations.

## Future Checkpoints

- [ ] Design album and album-media relationships.
- [ ] Implement album management APIs.
- [ ] Build album galleries.
- [ ] Implement AI-generated collection proposals.
- [ ] Connect proposals to validated agent tools.
- [ ] Implement approval and rejection workflows.
- [ ] Add action audit records.
- [ ] Implement secure album export.
- [ ] Test authorization and destructive-action safeguards.

## Technologies and Skills

PostgreSQL, Node.js, React, TypeScript, LangGraph, tool calling, MCP where appropriate, approval workflows, audit logging and secure file export.

---

# PART E — TECHNOLOGY AND SKILL DEVELOPMENT MAP

This section maps the major technologies to their architectural responsibilities.

| Technology                  | Responsibility in MemoSphereAI                                                  |
| --------------------------- | ------------------------------------------------------------------------------- |
| React + TypeScript          | Frontend and user interfaces                                                    |
| Node.js + Express           | Main backend and application APIs                                               |
| Python + FastAPI            | Dedicated AI and media-processing services                                      |
| PostgreSQL                  | Primary relational database                                                     |
| Redis + BullMQ              | Background jobs and asynchronous processing                                     |
| Gemini / Vision models      | Image and multimodal understanding                                              |
| Gemini Live                 | Real-time voice interaction                                                     |
| OpenCV + SFace              | Face detection and face embeddings                                              |
| pgvector                    | Vector storage and similarity retrieval                                         |
| Embedding models            | Semantic representations of searchable content                                  |
| PostgreSQL full-text search | Keyword-based retrieval                                                         |
| RAG                         | Grounded answers generated from retrieved personal memories                     |
| LangChain                   | Model, embedding, retriever and document-processing integrations                |
| LangGraph                   | Stateful and conditional AI workflow orchestration                              |
| Tool / Function Calling     | Controlled access to application capabilities                                   |
| MCP                         | Standardized exposure of application tools and resources to external AI clients |
| FFmpeg                      | Video and audio processing                                                      |
| Speech-to-Text              | Audio transcription                                                             |
| Text-to-Speech / Live Voice | Spoken assistant interaction                                                    |
| LangSmith                   | AI workflow tracing and evaluation where useful                                 |
| OpenTelemetry               | Application-wide observability                                                  |
| Docker                      | Containerization                                                                |
| GitHub Actions              | Automated testing and CI/CD                                                     |
| AWS S3                      | Private object storage for original media and generated assets                  |
| AWS SDK                     | Backend integration with S3                                                     |
| AWS IAM                     | Access control for AWS resources                                                |
| Admin Dashboard             | Beta user, storage and operational monitoring                                   |

## Important Architectural Decisions

1. **PostgreSQL remains the primary source of truth.** It stores users, media metadata, relationships, extracted facts and application records.

2. **pgvector is the initial vector retrieval solution.** A dedicated vector database should only be introduced if benchmarks or operational requirements justify it.

3. **Face embeddings and semantic embeddings are different.** SFace embeddings are used for face similarity and identity grouping. They must not be reused for general-purpose semantic image or text search.

4. **RAG is a retrieval-and-generation architecture, not a database.** It combines relevant retrieved evidence with an LLM to produce grounded responses.

5. **LangChain and LangGraph have different responsibilities.** LangChain provides useful model and retrieval integrations; LangGraph coordinates stateful, branching and multi-step workflows.

6. **Tool calling and MCP are not interchangeable.** Tool calling allows the model to invoke application functions. MCP standardizes how compatible clients discover and interact with exposed tools and resources.

7. **The internal assistant and MCP server should reuse application services.** Neither should bypass backend authentication, authorization or business logic.

8. **Voice is another interface to the same intelligence layer.** It should reuse the existing retrieval and agent workflows instead of creating a separate assistant.

9. **Multi-agent architecture is not an automatic requirement.** Specialized agents or subgraphs should be introduced only when independent responsibilities and measurable benefits justify them.

10. **AI quality must be measurable.** Retrieval quality, groundedness, citation correctness, latency, token usage and tool execution should be evaluated systematically.

11. **S3 is object storage, not the application's metadata database.** PostgreSQL tracks media ownership, storage keys, usage and processing metadata.

12. **Storage quotas must include generated assets.** Thumbnails, face crops and video frames consume storage and must be included in per-user usage.

13. **Backend enforcement is mandatory.** Registration limits, upload counts, file-size limits, storage quotas and admin permissions must be validated server-side.

14. **Admin analytics should minimize exposure of personal data.** Administrators need operational metadata, not unrestricted access to private user memories.

15. **The beta user limit is an access-control rule, not a performance guarantee.** Load testing is required before making claims about maximum concurrent users.

---

# PART F — OVERALL ROADMAP STATUS

| Category            | Phase | Milestone                                                  | Status      |
| ------------------- | ----- | ---------------------------------------------------------- | ----------- |
| Completed           | 1     | Project Foundation & Media Upload                          | Completed   |
| Completed           | 2     | Background Media Processing Foundation                     | Completed   |
| Completed           | 3     | Image Understanding & Basic Visual Analysis                | Completed   |
| Completed           | 4     | Face Detection & Face Embeddings                           | Completed   |
| Completed           | 5     | People Grouping & User Identity Confirmation               | Completed   |
| Completed           | 6     | AI Memory Search, Hybrid Retrieval & RAG                   | Completed   |
| Completed           | 7     | Screenshots, PDFs & Document Intelligence                  | Completed   |
| Completed           | 8     | Video & Audio Memory Intelligence                          | Completed   |
| Completed           | 9     | Voice Agent & Conversational Interface                     | Completed   |
| Current Development | 10    | Beta Launch, S3 Storage, User Limits & Admin Dashboard     | In Progress |
| Paused              | 11    | MCP Integration & Extensible Agentic Tool Platform         | Paused      |
| Paused              | 12    | Production Readiness, AI Evaluation, Security & Deployment | Paused      |
| Future Requirement  | FR-1  | Event & Ceremony Recognition                               | Paused      |
| Future Requirement  | FR-2  | Expanded Personal Memory & Relationship Graph              | Paused      |
| Future Requirement  | FR-3  | Dedicated Structured Search & Advanced Filters             | Paused      |
| Future Requirement  | FR-4  | Albums, Collections & Safe Memory Actions                  | Paused      |

---

# PART G — CURRENT DEVELOPMENT MILESTONE

## Phase 10 — Beta Launch, S3 Storage, User Limits & Admin Dashboard

The immediate objective is to prepare MemoSphereAI for its first controlled beta release.

### Agreed Initial Beta Configuration

| Setting                  | Initial value |
| ------------------------ | ------------: |
| Maximum registered users |           100 |
| Images per user          |           100 |
| Audio files per user     |            10 |
| Videos per user          |             5 |
| Documents per user       |            10 |
| Total storage per user   |      1,024 MB |
| Maximum image size       |         10 MB |
| Maximum video size       |        100 MB |
| Maximum document size    |         20 MB |
| Maximum audio duration   |    60 minutes |
| Storage warning          |           80% |
| Storage critical warning |           90% |

The initial beta capacity is a controlled launch target. It is not a claim that the current infrastructure has been load-tested for 100 simultaneous users.

### Recommended Implementation Order

1. Review the existing backend environment configuration.
2. Add and validate the beta and upload-limit environment variables.
3. Review existing user, media and storage database structures.
4. Design the per-user usage tracking model.
5. Implement the central quota and usage service.
6. Implement concurrency-safe registration limits.
7. Implement concurrency-safe upload reservations.
8. Complete S3 storage integration for originals and generated assets.
9. Verify media retrieval and deletion through storage adapters.
10. Add usage updates for successful uploads and deletions.
11. Add storage reconciliation and cleanup jobs.
12. Expose an authenticated user usage API.
13. Update upload interfaces to display limits and remaining quota.
14. Implement backend administrator authorization.
15. Build the admin dashboard overview.
16. Implement user listing and user usage details.
17. Add storage and processing analytics.
18. Add administrator account-management actions and audit logs.
19. Add the beta-full registration experience.
20. Run tests for registration limits, quotas, storage and authorization.
21. Deploy the main backend and required workers.
22. Run end-to-end beta tests before inviting users.

**Development rule:** Work incrementally. Inspect existing code before editing, preserve existing architecture, use named SQL migrations, run targeted tests after each change and commit only at verified checkpoints.

---

# Final Product Goal

MemoSphereAI should ultimately become a privacy-first multimodal personal memory platform that can:

- Understand photographs and recognize user-confirmed people.
- Extract useful information from screenshots and documents.
- Understand videos and audio recordings.
- Connect memories with people, events, dates, places and facts.
- Search across supported media using structured, keyword and semantic retrieval.
- Answer natural-language questions using RAG and traceable evidence.
- Execute permitted operations through validated agent tools.
- Expose selected capabilities to external AI clients through MCP.
- Support natural voice conversations.
- Store personal media using private, durable object storage.
- Enforce per-user storage and upload limits.
- Provide administrators with secure operational visibility.
- Support controlled beta access and future user growth.
- Protect personal information through strong security and user-controlled permissions.

**Engineering principle:** Every technology should have a clear responsibility, every AI-generated answer should have evidence, every sensitive action should have an authorization boundary, every resource limit should be enforced by the backend, and every major capability should be tested before becoming part of the product.

The objective is not simply to integrate many AI frameworks. It is to build a coherent, modular and measurable AI system while developing the engineering depth required to understand and defend every architectural decision.
