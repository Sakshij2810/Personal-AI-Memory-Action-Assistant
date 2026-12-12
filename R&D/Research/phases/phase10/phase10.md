# Phase 10 — Post-Voice-Agent Testing, Retrieval Improvements & Stabilization

**Status:** In Progress  
**Priority:** Critical — Required before Beta Launch

**Goal:** Stabilize multimodal retrieval, People Directory, Voice Agent reliability, and upload workflows before Beta Launch.

---

## Current Testing Summary

| Test Area                       | Latest Status     | Observations                                                                 |
| ------------------------------- | ----------------- | ---------------------------------------------------------------------------- |
| Manual-description retrieval    | Partial           | Evidence integration implemented; factual retrieval tests show improvements. |
| Filename-based retrieval        | Pass              | Exact, partial, and multi-term filename searches mostly work.                |
| Database-aware hybrid retrieval | Partial           | Location, project, and rate queries work; some numeric queries miss results. |
| Negative retrieval              | Pass              | Avoids inventing unsupported memories in tested queries.                     |
| People Directory                | Fail              | Person names and relationships are not reliably resolved.                    |
| Voice Agent                     | Pending           | New-user reliability and diagnostics require dedicated validation.           |
| Audio/video upload UI           | Ready for testing | UI is ready; complete regression validation remains.                         |
| Document Intelligence UI        | Ready for testing | UI is ready; PDF processing currently fails.                                 |

## Confirmed Issues

### 1. PDF Upload — Failed

**Error:**

```text
there is no unique or exclusion constraint matching the ON CONFLICT specification
```

The document-processing job fails during database persistence. The conflicting `ON CONFLICT` query and its corresponding migration need investigation.

### 2. Query Intent Extraction — Failed

Query:

```text
Give me all photos of ruchika
```

**Error:**

```text
OutputParserException
Failed to parse. Text: ""
Unexpected end of JSON input
```

Location:
`services/ai/orchestration/nodes/query-intent.service.ts`

The LLM returned empty output, causing intent extraction and the entire memory request to fail with HTTP 500.

**Required:** Investigate empty model responses and implement safe error handling or fallback behavior.

### 3. People Directory — Failed

| Query                         | Observed Result                          |
| ----------------------------- | ---------------------------------------- |
| Photos with my father         | Relationship could not be resolved       |
| Photos with my mom            | Relationship could not be resolved       |
| Mom's photos from Haldi       | Person and event could not be combined   |
| Photos of Ruchika             | Intent extraction error                  |
| Person not saved in directory | Directory status could not be determined |

**Required:** Audit directory records, relationship mapping, face associations, media links, retrieval filters, and user isolation.

### 4. Numeric Retrieval — Partial

Previously tested:

- Exact 2300 SQFT lookup returned Shiv Ghadge Sir.
- 40 rupees per SQFT query returned six matching projects.
- Projects above 2000 SQFT returned eight projects but missed Shiv Ghadge Sir (2300 SQFT).

Further testing is required for complete numeric filtering, comparisons, and multi-record retrieval.

---

## Implementation Priorities

1. Fix and validate manual-description retrieval across all media types.
2. Complete reliable filename-based retrieval.
3. Improve database-aware hybrid retrieval and multi-record reasoning.
4. Fix People Directory and relationship-based retrieval.
5. Stabilize Voice Agent, especially for new users, with backend diagnostics.
6. Validate audio/video upload UI and processing.
7. Fix Document Intelligence PDF upload and enforce PDF-only validation.
8. Complete regression testing and final validation.

---

## 10.1 — Manual Descriptions

- [x] Trace manual descriptions through retrieval and evidence generation.
- [x] Add `manualDescription` to `MemoryEvidence` and `toEvidence()`.
- [x] Include manual descriptions in answer-generation context.
- [ ] Validate keyword and semantic retrieval.
- [ ] Validate add, edit, and clear operations for images, videos, audio, and PDFs.
- [ ] Verify embeddings refresh when descriptions change.
- [ ] Ensure AI reprocessing preserves user descriptions.
- [ ] Verify user data isolation.

## 10.2 — Filename-Based Retrieval

- [x] Exact and partial filename retrieval working in tested cases.
- [x] Case-insensitive and multi-term filename searches working in tested cases.
- [ ] Fix intermittent exact-name retrieval failures.
- [ ] Verify normalization of spaces, underscores, hyphens, and punctuation.
- [ ] Ensure exact filename matches survive weak semantic scores.
- [ ] Validate complete matching results.

## 10.3 — Database-Aware Hybrid Retrieval

- [x] Location and project-name retrieval working in tested cases.
- [x] Manual-description evidence reaches response generation.
- [ ] Audit searchable database fields and indexes.
- [ ] Improve numeric and structured metadata filtering.
- [ ] Verify candidate merging, ranking, and deduplication.
- [ ] Validate all matching records and comparison queries.
- [ ] Add retrieval diagnostics and verify source attribution.
- [ ] Validate document, audio, and video retrieval.

## 10.4 — People Directory & Relationship Retrieval

- [ ] Audit People Directory and face recognition.
- [ ] Resolve saved people by name.
- [ ] Resolve relationships using saved directory records.
- [ ] Retrieve associated images using face associations.
- [ ] Support combined person-and-event queries.
- [ ] Handle missing or uncertain identity evidence safely.
- [ ] Verify duplicate removal and user isolation.

## 10.5 — Voice Agent Reliability

- [ ] Add structured backend lifecycle diagnostics.
- [ ] Track token generation, authentication, and session initialization.
- [ ] Track Gemini Live connections, failures, and disconnections.
- [ ] Track Redis and session failures.
- [ ] Add correlation IDs.
- [ ] Ensure logs contain no secrets or private user content.
- [ ] Validate new-user and existing-user flows.

## 10.6 — Audio/Video Upload UI

- [x] Upload UI improvements implemented.
- [ ] Validate upload progress, errors, and processing states.
- [ ] Test light and dark themes.
- [ ] Test responsive layouts.
- [ ] Verify existing upload functionality.

## 10.7 — Document Intelligence & PDF Upload

- [x] Document Intelligence UI improvements implemented.
- [ ] Fix PostgreSQL `ON CONFLICT` constraint error.
- [ ] Verify document job lifecycle and status transitions.
- [ ] Ensure PDF uploads process successfully.
- [ ] Enforce PDF-only frontend and backend validation.
- [ ] Reject unsupported file types with clear errors.
- [ ] Test light/dark themes and responsive layouts.

## 10.8 — Regression Testing

- [ ] Manual-description CRUD and retrieval across all media types.
- [ ] Exact, partial, normalized, and multi-term filename searches.
- [ ] Hybrid retrieval, numeric filters, comparisons, and multi-record queries.
- [ ] People Directory name, relationship, and event retrieval.
- [ ] Voice Agent new-user and existing-user flows.
- [ ] Audio/video upload and processing.
- [ ] PDF upload success and non-PDF rejection.
- [ ] Backend tests and production build.
- [ ] Frontend tests and production build.
- [ ] Database migrations and indexes.
- [ ] Development/production behavior comparison.

---

## Final Validation Scenarios

| Query / Action                                    | Expected Result                                         |
| ------------------------------------------------- | ------------------------------------------------------- |
| Find all images with Beed in their filenames      | Return all matching images                              |
| Give me Swarajya Nagar, Beed image                | Return SURWASE NIWAS                                    |
| Find PAGIRE SIR PROJECT - MONDHA BEED.png         | Return PAGIRE image                                     |
| Find all images with SHINDE in their filename     | Return both matching images                             |
| Find all projects in Padalshingi                  | Return all matching projects                            |
| What is the project rate for PAGIRE SIR PROJECT?  | ₹40 per SQFT                                            |
| Which projects have a built-up area of 2100 SQFT? | Return all matching projects                            |
| Find projects above 2000 SQFT                     | Return all matching projects                            |
| Which project has 2750 SQFT built-up area?        | ONKAR PATIL SIR                                         |
| Which project has 5300 SQFT built-up area?        | SING RESORT                                             |
| Which projects have a rate of ₹40 per SQFT?       | Return all matching projects                            |
| Find projects with a Lock & Key contract          | Return only matching projects                           |
| Compare PAGIRE SIR and SURWASE NIWAS areas        | 1800 and 2100 SQFT                                      |
| Give me all photos of Ruchika                     | Return associated images if saved in directory          |
| Give me all my images with my father              | Resolve saved relationship and return associated images |
| Give me my mother's photos from Haldi             | Combine person and event retrieval                      |
| Search for an unknown person                      | Do not invent identity or associations                  |
| Start Voice Agent as a new user                   | Successfully establish a voice session                  |
| Start Voice Agent as an existing user             | Successfully establish a voice session                  |
| Upload a PDF                                      | Successfully upload and process                         |
| Upload an image in Document Intelligence          | Reject with a clear validation message                  |

---

## Phase Completion Criteria

- [ ] Manual descriptions work across all supported media types.
- [ ] Filename and hybrid retrieval are reliable and complete.
- [ ] Multi-record and numeric queries return all relevant records.
- [ ] People Directory and relationship retrieval work.
- [ ] Voice Agent works for new and existing users with observable diagnostics.
- [ ] Audio/video upload UI and functionality are validated.
- [ ] Document Intelligence accepts and processes PDFs only.
- [ ] Backend/frontend tests and production builds pass.
- [ ] Database migrations and indexes are validated.
- [ ] Development and production behavior is validated.

**Phase 10 Outcome:** A reliable multimodal memory assistant with accurate retrieval, People Directory integration, observable Voice Agent sessions, and validated upload workflows.

**Next Phase:** Phase 11 — Beta Launch, S3 Storage & Admin Dashboard (begin only after Phase 10 validation).
