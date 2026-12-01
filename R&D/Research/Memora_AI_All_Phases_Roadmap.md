# MemoSphereAI — Complete Development Roadmap

**Repository:** [Personal-AI-Memory-Action-Assistant](https://github.com/Sakshij2810/Personal-AI-Memory-Action-Assistant)  
**Product:** MemoSphereAI  
**Roadmap purpose:** Build a production-oriented, privacy-first, multimodal personal AI memory and action assistant while developing practical experience in modern AI engineering.

---

# 1. Product Vision

MemoSphereAI is a personal AI assistant that helps users understand, organize, search and interact with information stored across their photographs, screenshots, documents, videos and audio recordings.

The application should connect files with people, events, dates, places and useful facts. Users should be able to ask questions in natural language, retrieve relevant memories, understand the evidence behind answers and eventually perform approved actions through conversational or voice interfaces.

The long-term goal is to build a unified personal memory system rather than a collection of disconnected AI features.

## Core Product Principles

1. **Privacy first:** Every user's files, embeddings, extracted information and conversations must remain isolated.
2. **User-controlled identity:** AI may suggest similar faces, but users must confirm identities and relationships.
3. **Evidence-based answers:** The assistant must ground its answers in retrieved records and original media.
4. **Honest uncertainty:** If information is missing or evidence is insufficient, the assistant must say so instead of inventing facts.
5. **Traceable information:** Extracted facts should retain references to their original files, document pages or media timestamps.
6. **Human approval:** Important actions such as deleting, moving, exporting or sharing information must require explicit confirmation.
7. **Modular architecture:** AI models, retrieval systems, tools and workflows should have clear responsibilities and replaceable integrations.
8. **Production-minded engineering:** Security, testing, observability, reliability and evaluation must be part of development rather than last-minute additions.

## How to Use This Roadmap

- Complete the current working phases in order unless a dependency requires otherwise.
- Each phase should produce a working, testable capability.
- Implement technologies only where they have a meaningful architectural responsibility.
- Keep model providers and AI frameworks behind suitable application interfaces.
- Test with realistic data, including mixed photographs, screenshots, documents and recordings.
- Maintain database migrations, automated tests and clear implementation checkpoints.
- Future requirements remain separate until the relevant core capabilities are stable.
- A phase is complete only when its definition of done has been verified.

---

# PART A — COMPLETED FOUNDATION

These phases establish the application's core infrastructure, media-processing pipeline, image understanding and people-recognition capabilities.

# Phase 1 — Project Foundation & Media Upload

**Status:** Completed  
**Level:** Beginner  
**Primary outcome:** A working application that securely manages uploaded photographs.

## 1. What Was Built

Established the frontend and backend foundation, user authentication, media upload, local file storage and gallery functionality.

Users can authenticate, upload photographs, view their media and delete their own files.

## 2. Completed Checkpoints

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

## 3. Technologies Used

React, TypeScript, Tailwind CSS, Node.js, Express, PostgreSQL, Firebase Authentication, Multer and local file storage.

## 4. Skills Gained

- Full-stack application architecture.
- REST API development.
- Authentication and authorization.
- Database design and relational data modelling.
- File upload handling and validation.
- Secure media access and ownership enforcement.
- React component development and frontend-backend integration.

## 5. Definition of Done

- [x] Users can authenticate securely.
- [x] Users can upload multiple photographs.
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

## 1. What Was Built

Introduced background processing so that expensive operations do not block upload requests.

The application can enqueue media-processing jobs, execute them through independent workers, track processing status and retry failed jobs.

## 2. Completed Checkpoints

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

## 3. Technologies Used

Node.js, TypeScript, BullMQ, Redis, PostgreSQL, Sharp and background workers.

## 4. Skills Gained

- Asynchronous job processing.
- Message queues and worker architecture.
- Redis fundamentals.
- Job retries and failure handling.
- Idempotency and recovery concepts.
- Image processing and thumbnail generation.
- Separating API responsibilities from background workloads.
- Building reliable asynchronous workflows.

## 5. Definition of Done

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

## 1. What Was Built

Integrated a vision-capable AI model to analyse photographs and generate descriptions and useful visual labels.

The analysis runs asynchronously and stores its results separately from the original media.

## 2. Completed Checkpoints

- [x] Integrated the Gemini SDK.
- [x] Created an abstraction for image-analysis operations.
- [x] Configured the selected Gemini model.
- [x] Created the `media_analysis` database structure.
- [x] Implemented an image-analysis background worker.
- [x] Connected the image-analysis worker to the processing pipeline.
- [x] Generated descriptions for uploaded photographs.
- [x] Extracted useful visual labels.
- [x] Stored analysis results against their original media records.
- [x] Implemented analysis status tracking.
- [x] Added polling support to retrieve analysis results.
- [x] Displayed generated descriptions and labels in the frontend.
- [x] Handled model failures and unsuccessful analysis jobs.

## 3. Technologies Used

Google Gemini, `@google/genai`, Node.js, TypeScript, BullMQ, Redis, PostgreSQL and React.

## 4. Skills Gained

- Multimodal AI fundamentals.
- Vision model integration.
- Prompt design for structured analysis.
- AI response processing and validation.
- Asynchronous AI pipelines.
- Model-provider abstraction.
- Handling API errors, rate limits and temporary model failures.
- Storing AI-generated metadata with source references.

## 5. Definition of Done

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

## 1. What Was Built

Introduced a separate Python face-processing service to detect faces, generate face crops and calculate numerical face embeddings.

These embeddings allow the application to compare faces and suggest which photographs may contain the same person.

Face similarity must never be treated as confirmed identity.

## 2. Completed Checkpoints

- [x] Created a separate Python FastAPI face-processing service.
- [x] Configured the Python environment.
- [x] Integrated OpenCV-based face detection.
- [x] Configured the YuNet face detector.
- [x] Integrated the SFace face-recognition model.
- [x] Detected faces and extracted bounding-box information.
- [x] Generated face crops.
- [x] Generated 128-dimensional face embeddings.
- [x] Created the database structure for detected faces.
- [x] Linked detected faces to their original media records.
- [x] Integrated the face-processing service with the Node.js backend.
- [x] Configured the `face-processing` BullMQ queue.
- [x] Implemented background face-processing jobs.
- [x] Added processing status and error handling.
- [x] Tested face detection and similarity comparison.

## 3. Technologies Used

Python, FastAPI, OpenCV, YuNet, SFace, PostgreSQL, pgvector, Node.js, TypeScript, BullMQ and Redis.

## 4. Skills Gained

- Computer vision fundamentals.
- Face detection and face embeddings.
- Python microservice development.
- FastAPI and service-to-service communication.
- Vector representation fundamentals.
- Similarity calculations and distance metrics.
- Integrating Python AI services with Node.js applications.
- Managing AI processing through background workers.

## 5. Definition of Done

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

## 1. What Was Built

Introduced face grouping and a people-management workflow.

The application compares face embeddings, creates suggested groups and allows users to review, confirm and correct identities.

The user remains responsible for confirming who a person is and how that person is related to them.

## 2. Completed Checkpoints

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
- [x] Verified the test suite with **198 passing test cases** at the Phase 5 completion milestone.

## 3. Technologies Used

Python, FastAPI, OpenCV, YuNet, SFace, PostgreSQL, pgvector, Node.js, Express, TypeScript, BullMQ, Redis, React, TanStack Query and automated testing tools.

## 4. Skills Gained

- Face clustering and similarity-based grouping.
- Designing user-confirmed AI workflows.
- Complex relational database modelling.
- Database constraints, indexes and triggers.
- Transaction-safe repository operations.
- Data integrity and consistency.
- Designing correction, merge and split operations.
- Secure multi-user data management.
- Building complex React interfaces.
- Writing automated backend tests.
- Handling edge cases in AI-assisted identity workflows.

## 5. Definition of Done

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

# PART B — CURRENT WORKING ROADMAP

The following phases form the active development sequence. They extend MemoSphereAI from a media-management application into a multimodal, retrieval-augmented and agentic personal memory platform.

# Phase 6 — AI Memory Search, Hybrid Retrieval & RAG

**Status:** Not Started — Current Next Phase  
**Level:** Advanced  
**Primary outcome:** A production-oriented multimodal memory retrieval and conversational RAG system.

## 1. What Are We Building?

Build an AI memory assistant that understands natural-language questions and retrieves relevant information from a user's personal media library.

The assistant must combine structured database queries, keyword search and semantic vector retrieval. It should then use retrieved evidence to generate grounded answers.

For example:

- "Find pictures of shoes I uploaded last month."
- "Show me the photos where my father is wearing a blue shirt."
- "Find the screenshot containing my laptop purchase details."
- "Show me the pictures related to my recent trip."

A search for "shoes" should also be able to find relevant records described as "sneakers", "footwear" or "Nike collection" when the available evidence supports that relationship.

## 2. Architecture and Features

### A. Embedding and Knowledge Indexing

- Create a dedicated indexing pipeline for searchable memory information.
- Generate text embeddings for image descriptions, labels and extracted text.
- Keep face embeddings separate from general-purpose image and text embeddings.
- Evaluate a compatible image-text embedding model for visual semantic search.
- Store embedding model names, versions and dimensions.
- Link every indexed record to its original media and user.
- Support re-indexing when an embedding model or extraction pipeline changes.

### B. Vector Search with pgvector

- Use PostgreSQL with pgvector as the initial vector storage and retrieval layer.
- Store searchable embeddings with user ownership and source metadata.
- Evaluate HNSW and IVFFlat indexes where appropriate.
- Implement similarity search with configurable top-K results.
- Support metadata filtering during retrieval.
- Benchmark retrieval latency and quality.
- Keep the retrieval layer modular so a dedicated vector database such as Qdrant, Weaviate or Pinecone can be evaluated later if measured requirements justify it.

### C. Hybrid Retrieval

Implement multiple retrieval methods with clearly defined responsibilities:

1. **Structured SQL retrieval:** Exact person, relationship, date, media type and other known metadata filters.
2. **Keyword retrieval:** PostgreSQL full-text search for exact words and phrases.
3. **Vector retrieval:** Semantic similarity search over embeddings.
4. **Hybrid retrieval:** Combine the results of structured, keyword and semantic search.
5. **Reranking:** Evaluate a reranker to improve the relevance of retrieved results.

### D. RAG Pipeline

- Convert the user's question into a structured search intent.
- Decide which retrieval methods are appropriate.
- Retrieve relevant memory records.
- Merge, deduplicate and rank the evidence.
- Pass selected evidence to the LLM.
- Generate answers grounded in retrieved records.
- Return source media references with the answer.
- Support insufficient-evidence and clarification responses.
- Prevent the model from inventing facts that are not supported by retrieved evidence.

### E. Chat Interface

- Build the conversational memory interface.
- Display retrieved photographs and relevant records.
- Show evidence references and source details.
- Maintain conversation history.
- Support follow-up questions.
- Allow users to open original media from an answer.

## 3. LangChain Integration

Use LangChain where it provides meaningful reusable abstractions:

- LLM and embedding model integrations.
- Structured output and prompt templates.
- Retriever interfaces.
- Vector-store integrations.
- Document and text-processing components.
- Model-provider abstraction where useful.

Keep application-specific business logic, authorization and retrieval policies in MemoSphereAI's own services rather than hiding them inside framework abstractions.

## 4. LangGraph Orchestration

Use LangGraph to coordinate the multi-step retrieval and answer-generation workflow.

The initial workflow should support:

1. Receive the user's question.
2. Validate and classify the request.
3. Extract structured filters and semantic intent.
4. Route the request to appropriate retrieval methods.
5. Execute SQL, keyword and vector retrieval.
6. Merge and rerank retrieved evidence.
7. Check whether the evidence is sufficient.
8. Ask for clarification or generate a grounded answer.
9. Return evidence references and the final response.

The graph should support conditional branches, retries, state management and future checkpointing.

## 5. Tool / Function Calling

Introduce typed application tools that the assistant can select when appropriate.

Initial tools may include:

- `search_memories`
- `semantic_search`
- `search_people`
- `get_person_gallery`
- `get_media_details`
- `search_memory_by_date`
- `search_document_content` (when Phase 7 is implemented)
- `get_memory_timeline`

Tools must call existing application services rather than allowing the LLM to execute arbitrary SQL.

The authenticated user context must be injected by the backend. The model must never decide or override the user ID used for authorization.

## 6. Technologies

PostgreSQL, pgvector, PostgreSQL full-text search, an embedding model, Gemini or another selected LLM provider, LangChain, LangGraph, Node.js, TypeScript, React, Redis and BullMQ.

## 7. Implementation Checkpoints

- [x] Define the searchable memory data model.
- [x] Design embedding and indexing tables with source references.
- [ ] Select and evaluate suitable text and image-text embedding models.
- [x] Implement the embedding generation pipeline.
- [x] Implement pgvector storage and indexing.
- [x] Implement structured SQL retrieval.
- [x] Implement keyword retrieval.
- [x] Implement semantic vector retrieval.
- [x] Implement hybrid retrieval and result merging.
- [ ] Evaluate reranking strategies.
- [ ] Integrate LangChain for appropriate model and retrieval components.
- [ ] Implement structured query-intent extraction.
- [ ] Build the LangGraph retrieval workflow.
- [ ] Implement typed application tools and function calling.
- [ ] Build the RAG answer-generation pipeline.
- [ ] Add evidence references and uncertainty handling.
- [ ] Build the conversational chat interface.
- [ ] Implement conversation persistence and follow-up context.
- [x] Test semantic searches with realistic and varied user queries.
- [x] Test cross-user data isolation.
- [x] Create a small retrieval evaluation dataset.

## 8. Skills to Gain

- Retrieval-Augmented Generation (RAG).
- Vector databases and pgvector.
- Text and multimodal embeddings.
- Semantic search and hybrid retrieval.
- PostgreSQL full-text search.
- Similarity metrics and vector indexing.
- Retrieval evaluation and reranking.
- LangChain architecture and integrations.
- LangGraph stateful workflow orchestration.
- LLM structured output and intent extraction.
- Tool/function calling.
- Prompt engineering and evidence-grounded generation.
- Conversational AI architecture.
- Multi-tenant retrieval security.

## 9. Definition of Done

- [ ] Users can ask natural-language questions about their memories.
- [ ] Exact queries can use structured database retrieval.
- [ ] Semantic queries can use vector retrieval.
- [ ] Hybrid retrieval combines relevant results.
- [ ] Retrieved records belong only to the authenticated user.
- [ ] The assistant generates answers from retrieved evidence.
- [ ] Answers include references to original media.
- [ ] The assistant handles missing or uncertain evidence honestly.
- [ ] LangGraph coordinates the retrieval workflow.
- [ ] Tool calling invokes validated application services.
- [ ] Conversation history and follow-up questions work.
- [ ] Retrieval quality can be measured against an evaluation dataset.

**Deliverable:** A conversational personal memory assistant powered by hybrid retrieval, pgvector, RAG, LangChain, LangGraph and tool calling.

---

# Phase 7 — Screenshots, PDFs & Document Intelligence

**Status:** Not Started  
**Level:** Advanced  
**Primary outcome:** Searchable and structured intelligence extracted from personal documents.

## 1. What Are We Building?

Expand the application beyond photographs to support screenshots, PDFs, receipts, tickets, handwritten notes, business cards and other useful documents.

The system should extract text and structured information, preserve the original source and make the extracted information available to the Phase 6 retrieval system.

The extraction pipeline must support both digital documents and scanned or image-based documents.

## 2. Features and Architecture

### A. Document Ingestion

- Extend media upload validation to support selected document formats.
- Add document-specific processing jobs.
- Extract file metadata, page counts and document properties.
- Handle file-size limits and unsupported formats safely.

### B. Text Extraction and OCR

- Extract embedded text from digital PDFs.
- Run OCR on scanned documents and screenshots.
- Evaluate OCR support for handwritten notes.
- Preserve page numbers and text locations when available.
- Handle multi-page documents.
- Store extracted text separately from original files.

### C. Structured Information Extraction

Use an LLM where it provides value to extract structured fields such as:

- Names and contact information.
- Dates and booking details.
- Receipt amounts and currencies.
- Ticket numbers and confirmation details.
- Addresses and other relevant information.

Extracted values must remain reviewable and must retain references to their source page or document.

### D. Document Chunking and RAG

- Split long documents into meaningful chunks.
- Preserve document IDs, page numbers and section information.
- Generate embeddings for searchable document chunks.
- Index chunks in the existing vector retrieval infrastructure.
- Retrieve relevant document passages through hybrid search.
- Return page-level evidence in generated answers.

### E. Document Interface

- Build a document library.
- Show extracted text and structured fields.
- Allow users to review and correct extracted information.
- Link search results to the original document and relevant page.

## 3. Technologies

Python, FastAPI, PaddleOCR or another evaluated OCR solution, PDF extraction libraries, Gemini or another LLM, LangChain document loaders where useful, PostgreSQL, pgvector, BullMQ and Redis.

## 4. Implementation Checkpoints

- [ ] Define supported document formats and upload limits.
- [ ] Extend media validation and ingestion.
- [ ] Create document-processing jobs and workers.
- [ ] Implement PDF text extraction.
- [ ] Implement OCR for screenshots and scanned documents.
- [ ] Evaluate handwritten text extraction.
- [ ] Extract useful structured fields.
- [ ] Store document text with page-level source references.
- [ ] Implement document chunking.
- [ ] Generate embeddings for document chunks.
- [ ] Integrate document chunks into hybrid retrieval.
- [ ] Build the document review interface.
- [ ] Display extracted fields and source pages.
- [ ] Add document search to the assistant's retrieval tools.
- [ ] Test receipts, tickets, screenshots, notes and multi-page PDFs.
- [ ] Test extraction failures and document reprocessing.

## 5. Skills to Gain

- OCR and document intelligence.
- PDF parsing and text extraction.
- Structured information extraction.
- Document chunking strategies.
- Document-oriented RAG.
- Source attribution and page-level citations.
- Background document-processing pipelines.
- LangChain document loaders and retrievers.
- Multimodal ingestion architecture.
- Evaluating extraction accuracy.

## 6. Definition of Done

- [ ] Users can upload supported document formats.
- [ ] Digital PDFs and scanned documents can be processed.
- [ ] OCR extracts useful text.
- [ ] Structured fields can be extracted and reviewed.
- [ ] Extracted information retains source-page references.
- [ ] Documents and their contents are searchable.
- [ ] The AI assistant can answer document-related questions using RAG.
- [ ] Answers can link to the original document and relevant page.

**Deliverable:** A searchable document intelligence system integrated with the existing personal memory and RAG architecture.

---

# Phase 8 — Video & Audio Memory Intelligence

**Status:** Not Started  
**Level:** Advanced  
**Primary outcome:** Searchable memories extracted from video and audio recordings.

## 1. What Are We Building?

Allow users to upload videos and audio recordings and retrieve meaningful information from their contents.

The application should extract video frames, generate descriptions, transcribe audio and preserve timestamps so that every search result can link back to the relevant part of the original recording.

## 2. Features and Architecture

### A. Video Processing

- Support selected video formats.
- Extract duration, resolution and technical metadata.
- Extract representative frames using configurable sampling strategies.
- Analyse selected frames using a vision model.
- Generate descriptions and useful labels.
- Preserve frame timestamps and source references.

### B. Audio Processing

- Support selected audio formats.
- Convert speech into text using a speech-to-text model.
- Preserve transcript segments and timestamps.
- Evaluate speaker diarization where it adds meaningful value.
- Handle long recordings through chunked processing.

### C. Unified Multimodal Retrieval

- Store video descriptions and frame metadata.
- Store transcript segments with timestamps.
- Generate embeddings for transcript text and frame descriptions.
- Integrate these records into the existing vector retrieval system.
- Support searches across photographs, documents, videos and audio.
- Return results that point to the original recording and relevant timestamp.

### D. Media Playback Interface

- Display extracted video frames.
- Show transcripts alongside audio and video.
- Allow users to open playback at the relevant timestamp.
- Display processing status and failures.

## 3. Technologies

FFmpeg, Python, FastAPI, Whisper or another evaluated speech-to-text service, Gemini or another vision model, BullMQ, Redis, PostgreSQL, pgvector and LangChain where useful.

## 4. Implementation Checkpoints

- [ ] Define supported video and audio formats.
- [ ] Define file-size and duration limits.
- [ ] Extend media ingestion and validation.
- [ ] Implement video metadata extraction.
- [ ] Implement audio metadata extraction.
- [ ] Implement video frame extraction using FFmpeg.
- [ ] Analyse selected frames and generate descriptions.
- [ ] Implement speech-to-text transcription.
- [ ] Store timestamped transcript segments.
- [ ] Evaluate speaker diarization.
- [ ] Generate embeddings for searchable segments.
- [ ] Integrate video and audio records into hybrid retrieval.
- [ ] Update AI retrieval tools to support video and audio.
- [ ] Build transcript and playback interfaces.
- [ ] Support timestamp-based navigation.
- [ ] Handle long recordings, retries and processing failures.
- [ ] Test different video and audio recording types.

## 5. Skills to Gain

- Video and audio processing.
- FFmpeg and media pipelines.
- Speech-to-text integration.
- Timestamp-aware transcription.
- Speaker diarization fundamentals.
- Video frame extraction.
- Multimodal AI workflows.
- Time-aware retrieval and RAG.
- Background processing of large media.
- Building unified multimodal search systems.

## 6. Definition of Done

- [ ] Users can upload supported video and audio files.
- [ ] Video and audio metadata is extracted.
- [ ] Video keyframes can be analysed.
- [ ] Audio can be transcribed.
- [ ] Transcript segments retain timestamps.
- [ ] Users can navigate to relevant recording timestamps.
- [ ] Video and audio information is searchable.
- [ ] The assistant can retrieve evidence from recordings.
- [ ] Processing is asynchronous and handles failures.

**Deliverable:** A searchable video and audio memory system integrated with the unified RAG architecture.

---

# Phase 9 — MCP Integration & Extensible Agentic Tool Platform

**Status:** Not Started  
**Level:** Advanced  
**Primary outcome:** A secure, interoperable tool platform that allows external AI clients to interact with MemoSphereAI.

## 1. What Are We Building?

Expose selected MemoSphereAI capabilities through the Model Context Protocol (MCP).

MCP provides a standard way for compatible AI clients to discover and use tools and resources exposed by an application.

The internal assistant will continue to use its application services and tool-calling workflow. The MCP server will provide a separate interoperability layer over those same services.

MCP must not become a replacement for the application's authorization, retrieval or business logic.

## 2. MCP Architecture

Create a separate MCP server or adapter that calls the existing application services.

The architecture should follow this separation:

1. The application service owns business logic and data access.
2. The internal agent uses validated application tools.
3. The MCP adapter exposes selected capabilities through the MCP protocol.
4. External AI clients can discover and invoke permitted MCP tools.
5. Every operation is authenticated, authorized and audited.

## 3. Initial MCP Tools and Resources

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

Destructive or sensitive operations must require explicit approval and must never execute solely because an external model requested them.

## 4. Security Requirements

- Authenticate MCP clients.
- Enforce per-user authorization.
- Scope every tool invocation to the authenticated user's account.
- Never expose direct database access to the model.
- Validate all tool arguments.
- Apply rate limits.
- Audit sensitive operations.
- Use explicit permission boundaries for external clients.
- Require confirmation for important actions.

## 5. Technologies

Model Context Protocol SDK, Node.js, TypeScript, Express or a suitable MCP transport adapter, existing application services and authentication infrastructure.

## 6. Implementation Checkpoints

- [ ] Study MCP architecture, tools, resources and prompts.
- [ ] Define the MCP server boundary.
- [ ] Create the MCP server using the official SDK.
- [ ] Implement read-only memory-search tools.
- [ ] Implement person and media retrieval tools.
- [ ] Implement document retrieval tools.
- [ ] Connect MCP tools to existing application services.
- [ ] Configure an appropriate development transport.
- [ ] Evaluate a suitable authenticated remote transport for deployment.
- [ ] Test MCP tool discovery and invocation.
- [ ] Implement authentication and authorization.
- [ ] Add validation, rate limiting and audit logging.
- [ ] Test access isolation between users.
- [ ] Connect a compatible external AI client.
- [ ] Document the exposed tools and their permissions.
- [ ] Evaluate future approval-based action tools.

## 7. Skills to Gain

- Model Context Protocol (MCP).
- MCP server development.
- Tool and resource design.
- AI interoperability.
- Secure tool exposure.
- Authentication and authorization for external AI clients.
- API and service abstraction.
- Agent-tool integration.
- Protocol-based system integration.
- Auditing and permission management.

## 8. Definition of Done

- [ ] MemoSphereAI exposes selected capabilities through an MCP server.
- [ ] Compatible external clients can discover and invoke permitted tools.
- [ ] MCP tools reuse existing application services.
- [ ] Every operation enforces authenticated user ownership.
- [ ] Tool arguments are validated.
- [ ] Sensitive operations are protected by explicit approval.
- [ ] Tool usage can be audited.
- [ ] MCP integration does not bypass the application's security boundaries.

**Deliverable:** A secure MCP integration that makes MemoSphereAI's personal memory capabilities available to compatible AI clients.

---

# Phase 10 — Voice Agent & Conversational Interface

**Status:** Not Started  
**Level:** Advanced  
**Primary outcome:** A voice-enabled personal memory assistant using the existing AI retrieval and agent architecture.

## 1. What Are We Building?

Allow users to interact with MemoSphereAI through natural speech instead of typing.

The voice assistant should reuse the existing retrieval, RAG, LangGraph and tool-calling infrastructure. It must not introduce a separate memory engine.

For example, a user should be able to ask:

"Find the video where I discussed my project last week."

The system should transcribe the request, retrieve relevant memories, generate an answer and speak the response.

## 2. Features and Architecture

### A. Voice Input

- Capture audio from the user's microphone.
- Convert speech into text.
- Display recognized text for correction.
- Handle transcription errors and unclear requests.

### B. Voice-to-Agent Integration

- Send the recognized request to the existing LangGraph workflow.
- Reuse structured intent extraction and retrieval.
- Allow the agent to select permitted tools.
- Preserve conversation context across voice interactions.

### C. Spoken Responses

- Convert generated responses into speech.
- Support audio playback and streaming where appropriate.
- Allow users to stop playback.
- Handle interruptions and cancellation.
- Preserve the textual answer alongside spoken output.

### D. Safe Actions

- Require explicit user confirmation for important actions.
- Make pending actions visible.
- Allow users to cancel before execution.
- Keep voice and text interfaces consistent in authorization behaviour.

## 3. Technologies

Speech-to-text provider, Whisper or another evaluated transcription service, text-to-speech provider, browser audio APIs or a suitable real-time voice SDK, LangGraph, existing tool-calling services and React.

## 4. Implementation Checkpoints

- [ ] Define the voice interaction architecture.
- [ ] Select speech-to-text and text-to-speech providers.
- [ ] Build the microphone interface.
- [ ] Implement audio capture.
- [ ] Convert speech into text.
- [ ] Display recognized text for correction.
- [ ] Connect voice input to the existing agent workflow.
- [ ] Generate spoken responses.
- [ ] Implement audio streaming where appropriate.
- [ ] Add stop, cancel and interruption handling.
- [ ] Preserve conversation context.
- [ ] Implement confirmation for sensitive actions.
- [ ] Test different accents, noisy environments and transcription errors.
- [ ] Measure response latency and voice interaction quality.

## 5. Skills to Gain

- Voice agent architecture.
- Speech-to-text and text-to-speech.
- Audio capture and streaming.
- Conversational state management.
- Real-time interaction design.
- Voice-to-tool orchestration.
- Interruption and cancellation handling.
- Latency optimization.
- Human approval in agentic workflows.

## 6. Definition of Done

- [ ] Users can ask questions through voice.
- [ ] Speech is transcribed correctly for supported cases.
- [ ] The existing agent and retrieval system processes voice requests.
- [ ] Answers can be spoken aloud.
- [ ] Users can stop or cancel playback.
- [ ] Conversation context is preserved.
- [ ] Important actions require explicit confirmation.

**Deliverable:** A voice-enabled personal AI assistant powered by the same RAG and agent infrastructure as the chat interface.

---

# Phase 11 — AI Evaluation, Security, Reliability & Production Deployment

**Status:** Not Started  
**Level:** Advanced  
**Primary outcome:** A measurable, secure and production-ready application.

## 1. What Are We Building?

Prepare MemoSphereAI for real users and production workloads.

This phase focuses on the reliability of the complete application, including authentication, storage, background workers, AI workflows, retrieval quality, tool permissions, observability and deployment.

Production readiness must include measurable AI quality rather than relying only on successful API responses.

## 2. AI Evaluation and Observability

### A. Retrieval Evaluation

- Create a representative dataset of natural-language memory questions.
- Define expected relevant records for each question.
- Measure retrieval precision and recall.
- Evaluate ranking quality using metrics such as MRR and nDCG.
- Compare structured, keyword, vector and hybrid retrieval.
- Benchmark retrieval latency.

### B. Answer Evaluation

- Evaluate whether answers are grounded in retrieved evidence.
- Measure citation and source-reference correctness.
- Test whether the assistant correctly handles insufficient evidence.
- Detect unsupported claims and hallucinations.
- Evaluate consistency across model providers and prompt changes.

### C. Agent and Workflow Observability

- Trace LangGraph workflow execution.
- Record tool calls and execution results.
- Monitor model latency and token usage.
- Track processing failures and retries.
- Measure cost per query.
- Monitor queue health and worker performance.
- Identify slow retrieval and generation stages.

Use LangSmith where it adds value to LangChain and LangGraph workflows. Keep application-wide metrics and logs available through appropriate observability infrastructure such as OpenTelemetry.

## 3. Security and Privacy

- Audit authentication and session management.
- Enforce ownership checks across every API and retrieval operation.
- Evaluate PostgreSQL Row-Level Security where appropriate.
- Prevent cross-user retrieval and embedding leakage.
- Protect original media and face crops.
- Secure file access using private storage and controlled access mechanisms.
- Validate file uploads and document-processing inputs.
- Protect tools against prompt injection and unsafe arguments.
- Keep secrets out of source control.
- Add rate limits and abuse protection.
- Audit sensitive operations.
- Define data retention, deletion and account-removal procedures.

## 4. Reliability and Deployment

- Separate development and production configurations.
- Containerize the frontend, backend and supporting services.
- Move original files to private object storage.
- Configure managed PostgreSQL and Redis where appropriate.
- Configure production background workers.
- Implement structured logging and health checks.
- Configure database and file backups.
- Test recovery procedures.
- Configure CI/CD.
- Deploy the application and monitor production behaviour.

## 5. Technologies

Docker, PostgreSQL, Redis, private object storage such as Cloudflare R2 or an equivalent service, a suitable cloud provider, GitHub Actions, OpenTelemetry, LangSmith where useful, structured logging and managed infrastructure.

## 6. Implementation Checkpoints

- [ ] Create an AI retrieval evaluation dataset.
- [ ] Implement retrieval quality metrics.
- [ ] Evaluate answer grounding and citation correctness.
- [ ] Test insufficient-evidence responses.
- [ ] Add tracing for LangGraph workflows.
- [ ] Track LLM latency, token usage and cost.
- [ ] Monitor background queues and workers.
- [ ] Audit authentication and authorization.
- [ ] Test cross-user isolation.
- [ ] Test prompt injection and unsafe tool arguments.
- [ ] Review file storage and access security.
- [ ] Configure production environment variables and secrets.
- [ ] Configure private object storage.
- [ ] Containerize application services.
- [ ] Configure production PostgreSQL and Redis.
- [ ] Implement CI/CD.
- [ ] Deploy frontend, backend and workers.
- [ ] Add health checks and monitoring.
- [ ] Configure backups and recovery procedures.
- [ ] Run end-to-end production tests.
- [ ] Document operational procedures and known limitations.

## 7. Skills to Gain

- AI evaluation and observability.
- Retrieval metrics and benchmarking.
- LLM quality measurement.
- Agent tracing and debugging.
- Prompt-injection defence.
- Multi-tenant application security.
- Docker and containerization.
- CI/CD and deployment.
- Cloud infrastructure.
- Object storage.
- Database backups and recovery.
- Production monitoring.
- Reliability engineering.
- AI cost and latency optimization.

## 8. Definition of Done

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

**Deliverable:** A deployed, observable, secure and measurable personal AI memory platform.

---

# PART C — FUTURE REQUIREMENTS (PAUSED)

These requirements are intentionally excluded from the current working sequence.

They remain part of the long-term product vision but should only be resumed when the core AI memory, retrieval, document and agent infrastructure is stable.

The requirements below are not considered completed merely because related database fields or partial interfaces already exist. Each will need its own implementation review before being resumed.

# FR-1 — Event & Ceremony Recognition

**Status:** Paused  
**Priority:** Future Requirement  
**Reason for postponement:** Focus first on unified memory retrieval and multimodal intelligence.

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
**Priority:** Future Requirement  
**Reason for postponement:** Complete the core multimodal retrieval foundation before expanding the structured personal knowledge model.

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
**Priority:** Future Requirement  
**Reason for postponement:** The initial search experience will be developed through the RAG and hybrid retrieval architecture. A dedicated advanced filter experience can be resumed when the product's search requirements are clearer.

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
- [ ] Identify filter requirements that are not covered by conversational search.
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
**Priority:** Future Requirement  
**Reason for postponement:** Implement after the core retrieval and agent-tool infrastructure is stable.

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

# PART D — TECHNOLOGY AND SKILL DEVELOPMENT MAP

This section maps the major technologies to their architectural responsibilities. The purpose is to ensure that each technology is used for a meaningful reason and can be explained clearly during technical interviews.

| Technology                  | Responsibility in MemoSphereAI                                                  |
| --------------------------- | ------------------------------------------------------------------------------- |
| React + TypeScript          | Frontend and user interfaces                                                    |
| Node.js + Express           | Main backend and application APIs                                               |
| Python + FastAPI            | Dedicated AI and media-processing services                                      |
| PostgreSQL                  | Primary relational database                                                     |
| Redis + BullMQ              | Background jobs and asynchronous processing                                     |
| Gemini / Vision models      | Image and multimodal understanding                                              |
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
| Text-to-Speech              | Spoken assistant responses                                                      |
| Voice Agent                 | Voice-based interaction with the existing AI assistant                          |
| LangSmith                   | AI workflow tracing and evaluation where useful                                 |
| OpenTelemetry               | Application-wide observability                                                  |
| Docker                      | Containerization                                                                |
| GitHub Actions              | Automated testing and CI/CD                                                     |
| Cloud Object Storage        | Private storage for original media and generated assets                         |

## Important Architectural Decisions

1. **PostgreSQL remains the primary source of truth.** It stores users, media metadata, relationships, extracted facts and application records.

2. **pgvector is the initial vector retrieval solution.** A dedicated vector database should only be introduced if benchmarks or operational requirements justify the additional infrastructure.

3. **Face embeddings and semantic embeddings are different.** SFace embeddings are used for face similarity and identity grouping. They must not be reused for general-purpose semantic image or text search.

4. **RAG is a retrieval-and-generation architecture, not a database.** It combines relevant retrieved evidence with an LLM to produce grounded responses.

5. **LangChain and LangGraph have different responsibilities.** LangChain provides useful model and retrieval integrations; LangGraph coordinates stateful, branching and multi-step workflows.

6. **Tool calling and MCP are not interchangeable.** Tool calling allows the model to invoke application functions. MCP standardizes how compatible clients discover and interact with exposed tools and resources.

7. **The internal assistant and MCP server should reuse application services.** Neither should bypass the backend's authentication, authorization or business logic.

8. **Voice is another interface to the same intelligence layer.** It should reuse the existing retrieval and agent workflows instead of creating a separate assistant.

9. **Multi-agent architecture is not an automatic requirement.** Specialized agents or subgraphs should be introduced only when independent responsibilities and measurable benefits justify them.

10. **AI quality must be measurable.** Retrieval quality, groundedness, citation correctness, latency, token usage and tool execution should be evaluated systematically.

---

# PART E — OVERALL ROADMAP STATUS

| Category            | Phase | Milestone                                                    | Status      |
| ------------------- | ----- | ------------------------------------------------------------ | ----------- |
| Completed           | 1     | Project Foundation & Media Upload                            | Completed   |
| Completed           | 2     | Background Media Processing Foundation                       | Completed   |
| Completed           | 3     | Image Understanding & Basic Visual Analysis                  | Completed   |
| Completed           | 4     | Face Detection & Face Embeddings                             | Completed   |
| Completed           | 5     | People Grouping & User Identity Confirmation                 | Completed   |
| Current Working     | 6     | AI Memory Search, Hybrid Retrieval & RAG                     | Not Started |
| Current Working     | 7     | Screenshots, PDFs & Document Intelligence                    | Not Started |
| Current Working     | 8     | Video & Audio Memory Intelligence                            | Not Started |
| Current Working     | 9     | MCP Integration & Extensible Agentic Tool Platform           | Not Started |
| Current Working     | 10    | Voice Agent & Conversational Interface                       | Not Started |
| Current Working     | 11    | AI Evaluation, Security, Reliability & Production Deployment | Not Started |
| Future Requirements | FR-1  | Event & Ceremony Recognition                                 | Paused      |
| Future Requirements | FR-2  | Expanded Personal Memory & Relationship Graph                | Paused      |
| Future Requirements | FR-3  | Dedicated Structured Search & Advanced Filters               | Paused      |
| Future Requirements | FR-4  | Albums, Collections & Safe Memory Actions                    | Paused      |

---

# PART F — NEXT DEVELOPMENT MILESTONE

## Start with Phase 6 — AI Memory Search, Hybrid Retrieval & RAG

The next milestone is to transform the existing media and people-recognition foundation into a searchable personal memory system.

The implementation should begin with architecture and data modelling rather than immediately building the chat interface.

Recommended implementation order:

1. Review the existing database and media-analysis structures.
2. Define the searchable memory and embedding data model.
3. Select appropriate text and image-text embedding models.
4. Implement the embedding and indexing pipeline.
5. Implement SQL, keyword and vector retrieval independently.
6. Combine them into hybrid retrieval.
7. Evaluate retrieval quality.
8. Integrate LangChain where it provides useful abstractions.
9. Build the LangGraph orchestration workflow.
10. Introduce validated tool/function calling.
11. Implement evidence-grounded RAG responses.
12. Build the chat interface and evidence presentation.
13. Add automated tests for retrieval accuracy, security and answer quality.

**Do not begin by introducing every AI technology at once.** Build and verify each architectural layer before connecting it to the next. This will make the final system easier to debug, evaluate, explain and extend.

---

# Final Product Goal

MemoSphereAI should ultimately become a privacy-first multimodal personal memory platform that can:

- Understand photographs and recognize user-confirmed people.
- Extract useful information from screenshots and documents.
- Understand videos and audio recordings.
- Connect memories with people, events, dates, places and facts.
- Search across all supported media using structured, keyword and semantic retrieval.
- Answer natural-language questions using RAG and traceable evidence.
- Execute permitted operations through validated agent tools.
- Expose selected capabilities to external AI clients through MCP.
- Support natural voice conversations.
- Protect personal information through strong security and user-controlled permissions.

**Engineering principle:** Every technology should have a clear responsibility, every AI-generated answer should have evidence, every sensitive action should have an authorization boundary, and every major capability should be tested before becoming part of the product.

The objective is not simply to integrate many AI frameworks. It is to build a coherent, modular and measurable AI system while developing the engineering depth required to understand and defend every architectural decision.
