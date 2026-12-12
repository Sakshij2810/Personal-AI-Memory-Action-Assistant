# Phase 10 — Post-Voice-Agent Testing, Retrieval Improvements & Stabilization

**Status:** In Progress  
**Priority:** Critical — Required before Beta Launch

**Goal:** Stabilize multimodal retrieval, People Directory, Voice Agent reliability, and upload workflows before Beta Launch.

---

## Current Testing Summary

| Test Area                                 | Latest Status                  | Observations                                                                                                     |
| ----------------------------------------- | ------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| Manual-description retrieval              | Partial                        | Evidence integration implemented; further cross-media validation required.                                       |
| Filename-based retrieval                  | Pass with follow-up checks     | Exact, partial, case-insensitive, and multi-term searches work in tested cases.                                  |
| Database-aware hybrid retrieval           | Partial                        | Location and project retrieval work; numeric filtering and complete multi-record retrieval need more validation. |
| Negative retrieval                        | Pass in tested cases           | Avoids inventing unsupported memories in tested queries.                                                         |
| People Directory — exact-name retrieval   | Partial / Improving            | Ruchika and Prerana retrieval verified live.                                                                     |
| People Directory — relationship retrieval | Fail / Partial                 | Mom and mother work; nana, nani, mama, father, and self queries remain inconsistent.                             |
| Person + event retrieval                  | Fail / Partial                 | Some combined queries return no results despite relevant person and event memories.                              |
| Conversational follow-up retrieval        | Pending                        | Pronoun-based follow-ups such as "her" and "him" do not reliably resolve the previous person.                    |
| Voice Agent                               | Pending                        | New-user reliability and diagnostics require dedicated validation.                                               |
| Audio/video upload UI                     | Ready for testing              | UI is ready; complete regression validation remains.                                                             |
| Document Intelligence UI                  | Ready for testing              | UI is ready; PDF processing currently fails.                                                                     |
| Backend automated tests                   | Pass                           | Latest complete serial test run: 57 files and 557 tests passed.                                                  |
| Backend production build                  | Pass on latest validated build | Build passed during the latest implementation cycle; rerun after subsequent code changes.                        |

---

## Confirmed Implementation Progress

### 1. Person-Aware Memory Retrieval

Implemented and committed:

- Added person mention resolution and relationship-aware retrieval.
- Added person-constrained vector, keyword, and metadata retrieval.
- Added ambiguity handling for person queries.
- Integrated person resolution into the memory retrieval graph.
- Added `personQuery` to keep the latest user query separate from the full conversation history.
- Prevented earlier conversation mentions from incorrectly overriding the person in the latest query.
- Added regression tests for person resolution and conversation-history isolation.

### 2. Embedding Queue Recovery

Implemented and committed:

- Fixed stale embedding recovery cleanup behavior.
- Refreshes database state before removing completed queue jobs.
- Added regression coverage for the recovery race condition.

### 3. Complete Person-Photo Evidence Retrieval

Implemented and committed:

- Increased the person-only retrieval limit to 50 when the query resolves to a person without additional search terms.
- Added a dedicated response path for person-only results.
- Prevented answer-generation citation filtering from dropping valid person-photo evidence.
- Added a regression test ensuring all 12 person-associated photos are returned rather than only one.

### 4. Automated Test Validation

Latest complete serial backend test run:

```text
Test Files  57 passed (57)
Tests       557 passed (557)
```

The latest implementation was committed to `main`.

Relevant commits:

| Commit    | Description                                         |
| --------- | --------------------------------------------------- |
| `2e0b081` | Add person-aware memory retrieval                   |
| `1227226` | Prevent stale embedding recovery cleanup            |
| `008e720` | Isolate person resolution from conversation history |
| `f538e2e` | Return all person-matched memory photos             |

---

## Latest Live UI Acceptance Test Results

The following results were tested through the actual MemoSphereAI chat interface after the latest retrieval changes.

### Person-Only Retrieval

| Query                                   | Directory Photo Count | Live Result                | Status  |
| --------------------------------------- | --------------------: | -------------------------- | ------- |
| Show me photos of Ruchika               |                    12 | 12 photos returned         | Pass    |
| Show me pictures of Ruchika             |                    12 | 12 photos returned         | Pass    |
| Show me all photos of Ruchika           |                    12 | 12 photos returned         | Pass    |
| Find all images of prerana              |                     8 | 8 photos returned          | Pass    |
| Show me pictures of my mother           |                     8 | 8 photos returned          | Pass    |
| Show me photos of my mom                |                     8 | 8 photos returned          | Pass    |
| Show me photos of my nana               |                     9 | No relevant memories       | Fail    |
| Show me photos of my nani               |                    11 | Only 1 semantic result     | Fail    |
| Show me pictures of my mama             |                    13 | 4 semantic results         | Partial |
| Show me pictures of my mother           |                     8 | 8 person-associated photos | Pass    |
| Find photos containing my mom           |                     8 | 1 semantic result          | Partial |
| Find all my pictures where I am present |                     4 | No relevant memories       | Fail    |
| Now show me all photos of my father     |                     7 | Only 1 semantic result     | Fail    |

**Important:** Directory photo counts are the currently observed People Directory counts. They establish the expected association counts for person-only retrieval, not the expected results for every event-filtered query.

### Person + Event Retrieval

| Query                                             | Live Result                                         | Status              |
| ------------------------------------------------- | --------------------------------------------------- | ------------------- |
| Show me Ruchika's Haldi photos                    | No matching memories                                | Fail                |
| Show me photos of my mami from her wedding        | 3 semantic/structured results                       | Partial             |
| Show me photos of my mom from Diwali              | 1 result, with uncertainty about mom's presence     | Partial             |
| Show me photos of my father from Independence Day | 2 results, with uncertainty about father's presence | Partial             |
| Find my family's Haldi photos                     | No matching memories                                | Fail                |
| Find my family's Diwali photos                    | No matching memories                                | Needs investigation |
| Show me her photos from the wedding               | No matching memories                                | Needs investigation |

### Event and Semantic Retrieval

| Query                                   | Live Result          | Status              |
| --------------------------------------- | -------------------- | ------------------- |
| Show me all Haldi moments               | 2 photos             | Pass                |
| Show me all Haldi photos                | No matching memories | Fail                |
| Show me all Haldi ceremony photos       | 2 photos             | Pass                |
| Find photos from the Haldi ceremony     | 2 photos             | Pass                |
| Show me wedding photos                  | 5 photos             | Partial             |
| Show me engagement photos               | 2 photos             | Pass                |
| Show me Diwali photos                   | 1 photo              | Pass                |
| Show me Rakhi celebration photos        | 1 photo              | Pass                |
| Show me Independence Day photos         | 1 photo              | Pass                |
| Show me Kedarnath photos                | 1 photo              | Pass                |
| Show me all family photos               | 6 results            | Partial             |
| Find photos with children               | 5 results            | Pass                |
| Show me outdoor family pictures         | 5 results            | Partial             |
| Show me pictures from December 12, 2026 | 10 results           | Pass in tested case |

### Conversational Follow-Up Retrieval

| Query                      | Observed Result                                    | Status              |
| -------------------------- | -------------------------------------------------- | ------------------- |
| Show me more photos of her | Could not reliably resolve the person from context | Pending             |
| Show me more photos of him | Ambiguous between father, nana, and mama           | Pending             |
| Show me the first photo    | Returned an image from broader image context       | Needs investigation |

**Finding:** Person-only retrieval works for exact names and selected relationship aliases, but conversational reference resolution is not yet reliable.

---

## Confirmed Issues

### 1. PDF Upload — Failed

**Error:**

```text
there is no unique or exclusion constraint matching the ON CONFLICT specification
```

The document-processing job fails during database persistence. The conflicting `ON CONFLICT` query and its corresponding migration need investigation.

**Required:**

- Identify the failing SQL statement.
- Inspect the corresponding PostgreSQL table constraints and indexes.
- Correct the query or migration.
- Verify the migration against the intended database.
- Upload and process a PDF successfully.

### 2. Query Intent Extraction — Previously Failed

Original query:

```text
Give me all photos of ruchika
```

**Observed error:**

```text
OutputParserException
Failed to parse. Text: ""
Unexpected end of JSON input
```

Location:

`services/ai/orchestration/nodes/query-intent.service.ts`

The LLM returned empty output, causing intent extraction and the memory request to fail with HTTP 500.

**Current status:** The Ruchika retrieval scenario now passes in the live UI. However, safe handling of empty model responses and fallback behavior still need independent validation.

**Required:**

- Investigate empty model responses.
- Implement safe parser error handling.
- Add fallback behavior where appropriate.
- Ensure transient model failures do not unnecessarily fail the entire memory request.
- Add regression tests for empty and malformed model responses.

### 3. People Directory — Partially Fixed, Still Incomplete

**Verified successes:**

- Ruchika: 12 associated photos returned.
- Prerana: 8 associated photos returned.
- Mom/mother relationship queries return the expected person-associated results.
- Person-only retrieval no longer drops most of the evidence during answer generation.

**Remaining failures:**

| Query                     | Expected Directory Count | Observed Result    |
| ------------------------- | -----------------------: | ------------------ |
| Photos of my nana         |                        9 | No results         |
| Photos of my nani         |                       11 | 1 semantic result  |
| Photos of my mama         |                       13 | 4 semantic results |
| Photos of my father       |                        7 | 1 semantic result  |
| Photos where I am present |                        4 | No results         |

**Required:**

- Audit relationship aliases and normalization.
- Verify that `nana`, `nani`, `mama`, `father`, and `me` resolve to the correct saved people.
- Inspect person resolver conditions and graph routing.
- Verify person ID propagation through retrieval.
- Verify face-to-person and person-to-media associations.
- Check SQL filters, user isolation, and duplicate removal.
- Ensure relationship-based queries use person retrieval rather than relying only on semantic matches.

### 4. Person + Event Retrieval — Failed / Partial

Examples:

```text
Show me Ruchika's Haldi photos
Find my family's Haldi photos
Show me photos of my mom from the wedding
```

Some queries return no results despite the presence of person-associated and event-related memories.

**Required:**

- Support intersection of person identity and event constraints.
- Preserve person IDs when event filters are applied.
- Verify that event metadata and manual descriptions are included in candidate retrieval.
- Avoid requiring a single exact phrase match.
- Return only supported associations and communicate uncertainty when the person's presence cannot be established.

### 5. Event Phrase Robustness — Inconsistent

The following equivalent queries produce different outcomes:

```text
Show me all Haldi moments
Show me all Haldi ceremony photos
Show me all Haldi photos
```

The first two return two photos, while the third returns no matches.

**Required:**

- Improve event intent normalization.
- Check keyword expansion and semantic candidate retrieval.
- Test synonyms and variations in natural-language phrasing.
- Ensure small wording changes do not cause complete retrieval failures.

### 6. Conversational Follow-Up Resolution — Pending

Examples:

```text
Show me more photos of her
Show me more photos of him
```

The system does not consistently resolve pronouns using the most recent relevant person context.

**Required:**

- Inspect conversation history and person context propagation.
- Resolve pronouns against the most recent explicit person reference when unambiguous.
- Preserve ambiguity handling when multiple candidates remain genuinely plausible.
- Ensure previous conversation mentions do not contaminate a new explicit person query.

### 7. Numeric Retrieval — Partial

Previously tested:

- Exact 2300 SQFT lookup returned Shiv Ghadge Sir.
- ₹40 per SQFT query returned six matching projects.
- Projects above 2000 SQFT returned eight projects but missed Shiv Ghadge Sir (2300 SQFT).

Further testing is required for complete numeric filtering, comparisons, and multi-record retrieval.

---

## Implementation Priorities

1. Complete People Directory relationship-alias resolution.
2. Fix person + event combined retrieval.
3. Improve conversational pronoun and follow-up resolution.
4. Improve event phrase normalization and semantic retrieval consistency.
5. Complete manual-description retrieval validation across media types.
6. Complete filename-based retrieval regression testing.
7. Improve database-aware hybrid retrieval and numeric filtering.
8. Stabilize Voice Agent, especially for new users, with backend diagnostics.
9. Validate audio/video upload UI and processing.
10. Fix Document Intelligence PDF upload and enforce PDF-only validation.
11. Complete full regression testing and final validation.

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

**Implementation progress:**

- [x] Add person mention resolution.
- [x] Integrate person-aware retrieval into the memory graph.
- [x] Add person-constrained retrieval.
- [x] Add person-only result handling to preserve all associated photo evidence.
- [x] Separate the latest user query from conversation history for person resolution.
- [x] Add regression tests for conversation-history isolation.
- [x] Verify Ruchika's 12 associated photos through the live UI.
- [x] Verify Prerana's 8 associated photos through the live UI.

**Remaining work:**

- [ ] Audit People Directory and face recognition.
- [ ] Fix relationship aliases for nana, nani, mama, father, and self.
- [ ] Resolve all saved people reliably by name.
- [ ] Resolve relationships using saved directory records.
- [ ] Retrieve all associated images using face associations.
- [ ] Support combined person-and-event queries.
- [ ] Improve conversational pronoun resolution.
- [ ] Handle missing or uncertain identity evidence safely.
- [ ] Verify duplicate removal and user isolation.
- [ ] Verify complete retrieval beyond the initial result limit.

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
- [ ] Person-only retrieval returns every associated photo.
- [ ] Conversational pronoun and follow-up resolution.
- [ ] Voice Agent new-user and existing-user flows.
- [ ] Audio/video upload and processing.
- [ ] PDF upload success and non-PDF rejection.
- [x] Backend automated test suite: 57 files / 557 tests passed.
- [ ] Rerun backend tests after remaining changes.
- [ ] Frontend tests and production build.
- [ ] Backend production build after remaining changes.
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
| Give me all photos of Ruchika                     | Return all 12 associated photos                         |
| Find all images of Prerana                        | Return all 8 associated photos                          |
| Give me all photos of my nana                     | Return all 9 associated photos                          |
| Give me all photos of my nani                     | Return all 11 associated photos                         |
| Give me all photos of my mama                     | Return all 13 associated photos                         |
| Give me all photos of my father                   | Return all 7 associated photos                          |
| Find all pictures where I am present              | Return all 4 associated photos                          |
| Give me all my images with my father              | Resolve saved relationship and return associated images |
| Give me my mother's photos from Haldi             | Combine person and event retrieval                      |
| Show me Ruchika's Haldi photos                    | Return matching person-associated Haldi photos          |
| Show me all Haldi photos                          | Return all matching Haldi photos                        |
| Show me all Haldi ceremony photos                 | Return the same relevant Haldi set                      |
| Show me more photos of her after a Ruchika query  | Resolve her to Ruchika when context is unambiguous      |
| Show me more photos of him after a father query   | Resolve him to father when context is unambiguous       |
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
- [ ] People Directory name and relationship retrieval work consistently.
- [ ] Person + event retrieval works correctly.
- [ ] Conversational follow-ups resolve references when context is unambiguous.
- [ ] Voice Agent works for new and existing users with observable diagnostics.
- [ ] Audio/video upload UI and functionality are validated.
- [ ] Document Intelligence accepts and processes PDFs only.
- [ ] Backend/frontend tests and production builds pass.
- [ ] Database migrations and indexes are validated.
- [ ] Development and production behavior is validated.

**Phase 10 Outcome:** A reliable multimodal memory assistant with accurate retrieval, complete People Directory integration, observable Voice Agent sessions, and validated upload workflows.

**Next Phase:** Phase 11 — Beta Launch, S3 Storage & Admin Dashboard (begin only after Phase 10 validation).
