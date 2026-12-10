# Phase 10 — Post-Voice-Agent Testing, Retrieval Improvements & Stabilization

**Status:** In Progress  
**Priority:** Critical — Required before Beta Launch  
**Scope:** Post-Voice-Agent implementation, manual testing, retrieval fixes, UI improvements, and regression validation.

**Goal:** Stabilize the complete multimodal memory experience after the Voice Agent phase. Ensure the agent can retrieve information from filenames, manual descriptions, AI-generated analysis, labels, metadata, embeddings, and People Directory records. Improve upload interfaces and validate the system before Beta Launch.

---

## Current Testing Summary

The following results are from the latest UI testing against the existing uploaded media.

### Working or Partially Working

| Test area                          | Observed result                                                  | Status                        |
| ---------------------------------- | ---------------------------------------------------------------- | ----------------------------- |
| Show all photos                    | Returned 13 image filenames                                      | Partial — verify completeness |
| Search Swarajya Nagar by location  | Returned SURWASE NIWAS                                           | Pass                          |
| Find Swarajya Nagar image          | Returned SURWASE NIWAS                                           | Pass                          |
| Exact PAGIRE filename              | Returned PAGIRE image                                            | Pass                          |
| Search ONKAR PATIL                 | Returned ONKAR PATIL image                                       | Pass                          |
| Search filenames containing SHINDE | Returned both matching images                                    | Pass                          |
| Search JOSHI NIWAS                 | Returned JOSHI NIWAS image                                       | Pass                          |
| Search exact screenshot filename   | Found the screenshot                                             | Pass                          |
| Find all projects in Beed          | Returned 9 relevant projects                                     | Pass                          |
| Search Padalshingi                 | Returned 3 relevant projects                                     | Pass                          |
| Search Parbhani                    | Returned 2 relevant projects                                     | Pass                          |
| Search Selu                        | Returned 2 relevant projects                                     | Pass                          |
| Search Uttarakhand                 | Returned SING RESORT                                             | Pass                          |
| Visual description search          | Retrieved relevant architectural images                          | Pass                          |
| Negative search                    | Did not invent nonexistent wedding photos or Mumbai project data | Pass                          |

### Failing Tests

| Test area                             | Observed result                                                                   | Status  |
| ------------------------------------- | --------------------------------------------------------------------------------- | ------- |
| Exact SURWASE NIWAS image query       | One exact-name query returned no results, although location-based retrieval works | Fail    |
| Project rate from manual description  | Agent said the information was unavailable                                        | Fail    |
| Built-up area lookup                  | Agent could not identify the 2100 SQFT projects                                   | Fail    |
| Daily site visits                     | Agent could not retrieve contract details                                         | Fail    |
| 15 engineer site visits               | Agent could not retrieve contract details                                         | Fail    |
| Consultancy rate                      | Agent could not retrieve the rate                                                 | Fail    |
| 2750 SQFT lookup                      | Agent could not identify the project                                              | Fail    |
| 40 rupees per SQFT lookup             | Agent could not retrieve matching projects                                        | Fail    |
| Lock & Key contract                   | Agent could not identify the project                                              | Fail    |
| Projects above 2000 SQFT              | Agent could not retrieve matching projects                                        | Fail    |
| Compare project areas                 | Agent could not retrieve the required measurements                                | Fail    |
| List names, locations, and areas      | Names and locations were available, but areas were missing                        | Partial |
| People Directory retrieval            | Not yet validated successfully                                                    | Pending |
| Voice Agent reliability for new users | Requires dedicated validation and diagnostics                                     | Pending |

### Confirmed Code Gap

The current `MemoryEvidence` interface and `toEvidence()` implementation in:

`services/ai/rag/generation/memory-answer.service.ts`

currently pass the following fields:

- `mediaId`
- `filename`
- `mimeType`
- `uploadedAt`
- `description`
- `score`
- `sources`
- `documentMatches`
- `audioMatches`
- `videoMatches`

They do **not** pass `manualDescription`.

This means manual descriptions are not included in the evidence object delivered to the response-generation stage.

**Required fix:** Trace the manual description from the database through hybrid retrieval and evidence assembly, then include it in the response generator's context. Do not assume that adding the field to the interface alone will fix retrieval; validate every stage.

---

## Implementation Priority

1. Fix manual-description retrieval and response generation.
2. Complete filename-based retrieval and normalization.
3. Implement complete database-aware hybrid retrieval.
4. Integrate People Directory and relationship-based image retrieval.
5. Stabilize Voice Agent, especially for new users, with backend diagnostics.
6. Improve audio/video and Document Intelligence upload interfaces.
7. Restrict Document Intelligence uploads to PDF files.
8. Complete regression testing and final validation.

---

## 10.1 — Manual Descriptions for All Media Types

**Priority:** Critical

### Problem

AI-generated descriptions may not contain all the information users know about their memories.

Users must be able to add their own descriptions and context. The agent must use this information when searching and generating responses.

The current testing confirms that the database contains populated `manual_description` values for several uploaded images, but queries about rates, built-up areas, contracts, and site visits fail.

The response-generation evidence currently omits `manualDescription`, which is a confirmed implementation gap.

### Supported Media

- Images
- Videos
- Audio recordings
- PDF documents

### Implementation Tasks

#### A. Description Management

- [ ] Add an optional `manual_description` field to media records.
- [ ] Store manual descriptions separately from AI-generated analysis.
- [ ] Allow users to add descriptions during uploads wherever appropriate.
- [ ] Allow users to add or edit descriptions for existing images.
- [ ] Allow users to add or edit descriptions for existing videos.
- [ ] Allow users to add or edit descriptions for existing audio recordings.
- [ ] Allow users to add or edit descriptions for existing PDF documents.
- [ ] Allow users to clear or update descriptions.
- [ ] Validate description length and sanitize user input.
- [ ] Associate descriptions with the correct media record and authenticated user.
- [ ] Preserve descriptions when AI analysis or processing is rerun.
- [ ] Display manual descriptions in the relevant media details interfaces.

#### B. Retrieval and Generation Integration

- [ ] Trace `manual_description` from the database through repository and retrieval layers.
- [ ] Confirm that keyword search includes manual descriptions.
- [ ] Confirm that semantic embedding generation includes manual descriptions where appropriate.
- [ ] Regenerate or update relevant embeddings when manual descriptions change.
- [ ] Add `manualDescription` to the `MemoryEvidence` interface.
- [ ] Update `toEvidence()` to pass the manual description.
- [ ] Include manual descriptions in the answer-generation prompt/context.
- [ ] Ensure the generator distinguishes user-provided information from AI-generated descriptions.
- [ ] Ensure manual descriptions can answer factual questions about rates, areas, contracts, dates, services, and other details.
- [ ] Ensure manual descriptions are not lost during RRF or other candidate-merging operations.
- [ ] Verify that empty or null descriptions do not break existing retrieval.

### Acceptance Criteria

- Users can add, edit, and clear manual descriptions for all supported media types.
- Manual descriptions remain separate from AI-generated analysis.
- Manual descriptions are searchable through keyword and semantic retrieval.
- The response generator receives the manual description as evidence.
- Updating a description refreshes the relevant retrieval data.
- AI reprocessing never overwrites user-provided descriptions.
- Existing media without manual descriptions continues working normally.

---

## 10.2 — Filename-Based Retrieval

**Priority:** Critical

### Problem

The agent sometimes fails to retrieve images even when the requested information is explicitly available in their filenames.

Examples:

- "Give me Swarajya Nagar, Beed image."
- "Find PAGIRE SIR PROJECT - MONDHA BEED.png."
- "Find the JOSHI NIWAS image."
- "Show me all images with SHINDE in their filename."

Recent testing confirms that several filename searches work, but the SURWASE NIWAS exact-name query failed once even though location-based searches successfully retrieved the same image.

Filename retrieval must be reliable and independent of vector similarity.

### Implementation Tasks

- [ ] Make original media filenames first-class searchable fields.
- [ ] Implement case-insensitive filename matching.
- [ ] Support exact filename matching.
- [ ] Support partial filename matching.
- [ ] Support matching multiple filename terms.
- [ ] Normalize spaces, underscores, hyphens, punctuation, and capitalization.
- [ ] Support location and project-name combinations.
- [ ] Add filename matches directly to the retrieval candidate pipeline.
- [ ] Ensure exact filename matches receive strong ranking priority.
- [ ] Ensure filename retrieval does not depend on semantic embeddings.
- [ ] Include filename matches in final evidence passed to the response generator.
- [ ] Verify filename filtering does not accidentally exclude valid records.
- [ ] Support queries such as:
  - "Find all images whose filenames contain Beed."
  - "Give me the Swarajya Nagar image."
  - "Show me the Pagire Sir Project in Mondha, Beed."
  - "Find all Padalshingi project images."
  - "Find the Joshi Niwas image from Georai."
  - "Show me all images with SHINDE in their filename."

### Acceptance Criteria

- Exact filename searches consistently retrieve the corresponding media.
- Partial filename searches work reliably.
- Location and project-name searches work using filename information.
- Exact filename matches are not discarded because of weak semantic scores.
- The agent does not report that no matching memory exists when the filename matches a database record.

---

## 10.3 — Complete Database-Aware Hybrid Retrieval

**Priority:** Critical

### Problem

The agent does not consistently use all available information in the database before generating a response.

Some searches work through semantic descriptions, filenames, or structured metadata, but manual-description questions fail.

The retrieval pipeline must combine all relevant evidence instead of relying primarily on vector similarity.

### Information Sources

The agent must be able to search relevant information from:

1. Original media filenames.
2. Manual descriptions.
3. AI-generated descriptions and analysis.
4. Media labels and tags.
5. Image and media metadata.
6. Media type and MIME type.
7. Project names and location information.
8. People Directory associations.
9. PostgreSQL keyword/full-text search.
10. Semantic embeddings using pgvector.
11. Document content and extracted text.
12. Audio transcripts.
13. Video scene descriptions and extracted content.
14. Other relevant structured database fields.

### Implementation Tasks

#### A. Retrieval Audit

- [ ] Audit the complete media and memory retrieval pipeline.
- [ ] Identify all database tables and searchable fields.
- [ ] Verify which fields are currently indexed and searchable.
- [ ] Verify the data passed between intent extraction, query embedding, keyword search, structured search, vector search, and answer generation.
- [ ] Identify where relevant results are dropped.
- [ ] Review metadata filters and their effect on semantic and keyword candidates.
- [ ] Verify MIME prefix filtering and exact MIME matching.
- [ ] Review candidate limits and pagination.

#### B. Hybrid Retrieval

- [ ] Implement exact filename matching.
- [ ] Implement partial filename matching.
- [ ] Implement PostgreSQL keyword/full-text search.
- [ ] Implement structured metadata filtering.
- [ ] Implement semantic vector search using pgvector.
- [ ] Include manual descriptions and AI-generated descriptions.
- [ ] Include labels, tags, and relevant metadata.
- [ ] Merge candidates from all retrieval sources before final ranking.
- [ ] Avoid allowing weak semantic similarity to eliminate exact filename matches.
- [ ] Avoid strict metadata filtering that accidentally discards valid keyword or semantic candidates.
- [ ] Improve ranking using filename relevance, manual descriptions, AI descriptions, labels, metadata, and semantic similarity.
- [ ] Remove duplicate media records after candidate merging.
- [ ] Ensure "all" queries retrieve all relevant candidates within supported limits.
- [ ] Improve location and project-name recognition.
- [ ] Ensure the answer generator receives sufficient evidence from every relevant retrieval source.
- [ ] Distinguish between no matching database records and records that exist but were not retrieved.
- [ ] Add retrieval diagnostics showing which sources produced candidates and why candidates were ranked or excluded.
- [ ] Ensure development and production behavior is consistent when data and configurations are equivalent.

#### C. Response Generation

- [ ] Pass filenames and manual descriptions to the response generator.
- [ ] Pass relevant AI descriptions and structured metadata.
- [ ] Pass document, audio, and video evidence when relevant.
- [ ] Preserve source attribution and media IDs.
- [ ] Ensure the answer generator does not claim information is unavailable when it exists in the supplied evidence.
- [ ] Ensure the generator does not invent details absent from the evidence.
- [ ] Improve multi-record reasoning and comparison questions.
- [ ] Ensure answers involving multiple projects are based on all relevant retrieved records.

### Acceptance Criteria

- The agent checks all relevant searchable database fields before concluding that no results exist.
- Exact filenames, manual descriptions, AI descriptions, labels, and metadata contribute to retrieval.
- Semantic search complements keyword and structured search.
- Relevant images are not missed because of weak embedding similarity.
- "All" queries return all relevant results within supported limits.
- Specific location and project queries do not return unrelated results.
- Comparison and aggregation queries use all relevant evidence.
- Development and production behavior is consistent when their data and configurations are equivalent.

---

## 10.4 — People Directory, Face Recognition & Relationship-Based Retrieval

**Priority:** High

### Problem

The agent cannot reliably retrieve images using people saved in the People Directory.

If a user saves someone's name and relationship in the directory, the agent should use that information to retrieve the corresponding images.

It must also combine people recognition with other memory context, such as events, ceremonies, locations, dates, and visual descriptions.

### Implementation Tasks

#### A. People Directory Integration

- [ ] Audit the existing People Directory, face recognition, face embeddings, and media associations.
- [ ] Ensure saved people names resolve to their corresponding directory records.
- [ ] Ensure relationship information is stored and searchable.
- [ ] Ensure face recognition associations are searchable during image retrieval.
- [ ] Connect people directory records with the correct media and detected faces.
- [ ] Ensure all directory queries are scoped to the authenticated user.

#### B. Name-Based Retrieval

Support queries such as:

- "Give me all photos of Ross."
- "Show me all photos of Monica."
- "Find all pictures of Rachel."

Tasks:

- [ ] Resolve names using People Directory records.
- [ ] Retrieve media associated with the matching person.
- [ ] Combine face associations with keyword, metadata, and semantic evidence.
- [ ] Handle duplicate names and ambiguous people safely.

#### C. Relationship-Based Retrieval

Support queries such as:

- "Give me all my images with my father."
- "Show me all photos with my mother."

Tasks:

- [ ] Resolve relationship names using the user's saved People Directory data.
- [ ] Never assume or invent a relationship.
- [ ] Retrieve images associated with the resolved person.
- [ ] Handle missing or uncertain face associations.

#### D. Combined Person and Event Retrieval

Support queries such as:

- "Give me all my mother's photos from the Haldi ceremony."
- "Show me pictures of my father at the wedding."
- "Find all photos of Ross from my birthday."

Tasks:

- [ ] Identify the relevant person using People Directory data.
- [ ] Identify event context using filenames, manual descriptions, labels, metadata, and embeddings.
- [ ] Retrieve matching media using face associations and event-related evidence.
- [ ] Combine people, event, date, location, keyword, and vector-search results.
- [ ] Merge results and remove duplicate media records.
- [ ] Handle uncertain identity or event matches without inventing information.

### Acceptance Criteria

- Searching for a saved person's name retrieves associated images.
- Relationship-based searches resolve the correct person through the directory.
- Combined person-and-event searches return relevant images.
- The agent combines face recognition with semantic, keyword, and metadata retrieval.
- Duplicate images are not returned as separate results.
- The agent never invents a person's identity when recognition evidence is missing or uncertain.
- User data isolation is maintained.

---

## 10.5 — Voice Agent Diagnostics & Reliability

**Priority:** High

### Problem

The Voice Agent is not working reliably, particularly for new users.

When a connection or session fails, it is difficult to identify exactly where the problem occurs.

Backend-side diagnostics must make the complete Voice Agent lifecycle observable.

### Implementation Tasks

- [ ] Add structured backend-side diagnostic logs for the complete Voice Agent lifecycle.
- [ ] Track voice token generation requests and outcomes.
- [ ] Log authentication and session validation results.
- [ ] Track Gemini Live API connection attempts.
- [ ] Track successful connections, disconnections, and failures.
- [ ] Capture session initialization and expiration issues.
- [ ] Log provider errors, timeout errors, and API failures.
- [ ] Track Redis session and authentication failures.
- [ ] Add request correlation IDs across the voice lifecycle.
- [ ] Add diagnostic stages to identify exactly where a session fails.
- [ ] Ensure logs never expose API keys, authentication tokens, cookies, or private user content.
- [ ] Improve frontend error handling and user-facing messages.
- [ ] Verify the complete Voice Agent flow for new users.
- [ ] Verify the complete Voice Agent flow for existing users.
- [ ] Test token generation, session initialization, connection, audio exchange, and disconnection.

### Acceptance Criteria

- Backend logs identify where a Voice Agent session fails.
- Token generation, authentication, Gemini connection, and session failures are distinguishable.
- New users can initialize and use the Voice Agent successfully.
- Existing users can continue using the Voice Agent without regressions.
- Sensitive credentials and private user data never appear in logs.

---

## 10.6 — Audio/Video Upload UI Improvements

**Priority:** Medium

### Problem

The current "Upload a recording" section needs a cleaner and more consistent interface.

It should follow the existing "Upload your memories" image-upload experience.

### Implementation Tasks

- [ ] Redesign the "Upload a recording" section to match the "Upload your memories" UI.
- [ ] Use a clean, minimal, consistent upload layout.
- [ ] Improve spacing, typography, borders, and visual hierarchy.
- [ ] Make audio and video file selection clear and intuitive.
- [ ] Simplify upload progress, processing status, and error messages.
- [ ] Avoid unnecessary UI elements and visual clutter.
- [ ] Preserve existing upload validation and processing functionality.
- [ ] Ensure compatibility with light and dark themes.
- [ ] Ensure responsive behavior on desktop and mobile.

### Acceptance Criteria

- Audio/video upload UI follows the design language of "Upload your memories".
- The interface is clean, consistent, and responsive.
- Existing upload and processing functionality is preserved.
- Progress, success, and error states are clear.

---

## 10.7 — Document Intelligence UI & PDF-Only Uploads

**Priority:** Medium

### Problem

Document Intelligence should have the same clean upload experience as the image upload page.

It should accept PDFs only because images already have a dedicated upload and management page.

### Implementation Tasks

#### A. Document Upload UI

- [ ] Redesign the Document Intelligence upload section to follow the "Upload your memories" design.
- [ ] Use a consistent upload area and file-selection experience.
- [ ] Improve spacing, typography, and visual hierarchy.
- [ ] Simplify upload progress, processing, success, and error states.
- [ ] Preserve existing document processing and intelligence functionality.
- [ ] Ensure compatibility with light and dark themes.
- [ ] Ensure responsive behavior on desktop and mobile.

#### B. PDF-Only Restrictions

- [ ] Restrict Document Intelligence uploads to PDF files only.
- [ ] Remove image upload support from the Document Intelligence interface.
- [ ] Update frontend file input accept filters to PDF only.
- [ ] Add backend MIME type and file validation to reject non-PDF uploads.
- [ ] Validate actual file content where appropriate instead of relying only on client-provided MIME types.
- [ ] Ensure existing PDF upload and processing functionality continues working.
- [ ] Keep image uploads and image management exclusively on the dedicated image page.
- [ ] Display clear validation messages for unsupported file types.

### Acceptance Criteria

- Document Intelligence UI follows the same visual design as the image upload experience.
- PDF uploads succeed and are processed correctly.
- Images, audio, and other unsupported files are rejected by Document Intelligence.
- Image uploads remain available through the dedicated image page.
- Existing document functionality is not broken.

---

## 10.8 — Regression Testing & Final Validation

**Priority:** Critical

### A. Manual Description Tests

- [ ] Test adding, editing, and clearing image descriptions.
- [ ] Test adding, editing, and clearing video descriptions.
- [ ] Test adding, editing, and clearing audio descriptions.
- [ ] Test adding, editing, and clearing PDF descriptions.
- [ ] Test manual-description keyword retrieval.
- [ ] Test manual-description semantic retrieval.
- [ ] Test manual-description response generation.
- [ ] Verify descriptions survive AI reprocessing.
- [ ] Verify updated descriptions refresh relevant retrieval data.
- [ ] Verify users cannot access another user's descriptions.

### B. Filename & Hybrid Retrieval Tests

- [ ] Test exact filename retrieval.
- [ ] Test partial filename retrieval.
- [ ] Test case-insensitive filename matching.
- [ ] Test filename normalization.
- [ ] Test location and project-name searches.
- [ ] Test manual-description retrieval.
- [ ] Test AI-generated description retrieval.
- [ ] Test labels and metadata retrieval.
- [ ] Test hybrid candidate merging and ranking.
- [ ] Test multiple matching images and "all" queries.
- [ ] Test empty results and irrelevant-result filtering.
- [ ] Test candidate limits and pagination.
- [ ] Test metadata filters with semantic and keyword candidates.
- [ ] Test that exact filename matches survive weak semantic scores.

### C. People Directory Tests

- [ ] Test searching for people by saved name.
- [ ] Test relationship-based image retrieval.
- [ ] Test face association and directory matching.
- [ ] Test combined person-and-event searches.
- [ ] Test queries involving locations and ceremonies.
- [ ] Test missing or uncertain face-recognition evidence.
- [ ] Verify duplicate removal and user data isolation.

### D. Voice Agent Tests

- [ ] Test backend diagnostics for token generation.
- [ ] Test session initialization.
- [ ] Test authentication and Redis failure paths.
- [ ] Test Gemini Live connection and disconnection handling.
- [ ] Test new-user Voice Agent flows.
- [ ] Test existing-user Voice Agent flows.
- [ ] Simulate failures and verify that logs identify the failing stage.
- [ ] Verify that logs contain no sensitive credentials or private user content.

### E. UI & Upload Tests

- [ ] Test audio/video upload UI in light and dark themes.
- [ ] Test Document Intelligence upload UI in light and dark themes.
- [ ] Test responsive behavior.
- [ ] Verify PDF uploads succeed.
- [ ] Verify image, audio, and other unsupported files are rejected by Document Intelligence.
- [ ] Verify image upload functionality remains available on the dedicated image page.

### F. System Validation

- [ ] Compare development and production retrieval behavior using equivalent datasets and configurations.
- [ ] Run the complete backend test suite.
- [ ] Run frontend tests and production build.
- [ ] Run backend production build.
- [ ] Verify database migrations and indexes.
- [ ] Fix regressions before proceeding to beta deployment.

---

## Final Validation Scenarios

| Test query / action                                            | Expected result                                                    |
| -------------------------------------------------------------- | ------------------------------------------------------------------ |
| Find all images whose filenames contain Beed                   | Return all matching images                                         |
| Give me Swarajya Nagar, Beed image                             | Return SURWASE NIWAS image                                         |
| Find PAGIRE SIR PROJECT - MONDHA BEED.png                      | Return PAGIRE image                                                |
| Show me the Pagire Sir Project in Mondha, Beed                 | Return PAGIRE image                                                |
| Find all Padalshingi project images                            | Return all matching Padalshingi images                             |
| Find the Joshi Niwas image from Georai                         | Return JOSHI NIWAS image                                           |
| Find all images with SHINDE in their filename                  | Return both matching SHINDE images                                 |
| What is the project rate for PAGIRE SIR PROJECT?               | Return ₹40 per SQFT from manual description                        |
| Which project has a built-up area of 2100 SQFT?                | Return all matching projects                                       |
| Find the project where the engineer provides daily site visits | Return matching projects                                           |
| Which project includes 15 engineer site visits?                | Return matching projects                                           |
| What is the consultancy rate for SURWASE NIWAS?                | Return ₹40 per SQFT from manual description                        |
| Show me the project with a built-up area of 2750 SQFT          | Return ONKAR PATIL SIR project                                     |
| Which projects have a rate of 40 rupees per SQFT?              | Return all matching projects                                       |
| Find projects with a Lock & Key contract                       | Return matching projects                                           |
| Which project has a 5300 SQFT built-up area?                   | Return SING RESORT                                                 |
| Compare the built-up areas of PAGIRE SIR and SURWASE NIWAS     | Compare 1800 SQFT and 2100 SQFT                                    |
| List project names, locations, and built-up areas              | Return available information from all relevant project records     |
| Show me all residential building designs                       | Return relevant residential images                                 |
| Find images of buildings with cars parked outside              | Return images matching the visual descriptions                     |
| Give me all photos of Ross                                     | Return images associated with Ross in People Directory             |
| Give me all my images with my father                           | Resolve the saved father relationship and return associated images |
| Give me all my mother's photos from the Haldi ceremony         | Combine mother identity and Haldi-related retrieval                |
| Ask for an image that does not exist                           | Clearly report that no matching image was found                    |
| Start Voice Agent as a new user                                | Successfully authenticate and establish a voice session            |
| Start Voice Agent as an existing user                          | Successfully establish a voice session                             |
| Simulate a Voice Agent failure                                 | Backend logs identify the failing stage                            |
| Upload a PDF in Document Intelligence                          | Upload and process successfully                                    |
| Upload an image in Document Intelligence                       | Reject with a clear validation message                             |

---

## Phase Completion Criteria

- [ ] Manual descriptions work for images, videos, audio, and PDFs.
- [ ] Manual descriptions are included in retrieval and response-generation evidence.
- [ ] Filename-based retrieval works reliably.
- [ ] Hybrid retrieval checks all relevant database information.
- [ ] Exact filename matches cannot be lost due to weak semantic similarity.
- [ ] Multi-record queries and comparisons use complete relevant evidence.
- [ ] People Directory and relationship-based image retrieval work.
- [ ] Combined people-and-event queries return relevant results.
- [ ] Voice Agent works for new and existing users.
- [ ] Backend diagnostics make Voice Agent failures observable.
- [ ] Audio/video upload UI has been cleaned up.
- [ ] Document Intelligence upload UI has been cleaned up.
- [ ] Document Intelligence accepts PDFs only.
- [ ] Regression tests pass.
- [ ] Development and production behavior is validated.

---

**Phase 10 Outcome:** A reliable multimodal memory assistant that retrieves information using filenames, user-provided descriptions, AI analysis, labels, metadata, semantic embeddings, document content, and saved people relationships. The Voice Agent is observable and reliable, and all upload experiences are consistent, clean, and validated.

**Next Phase:** Phase 11 — Beta Launch, S3 Storage & Admin Dashboard (resume after Phase 10 validation).
