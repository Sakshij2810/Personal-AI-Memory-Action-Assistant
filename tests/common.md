////////////////////////////////////////// Final implementation order //////////////////////////////////////////
I recommend the following order because later tasks depend on earlier data changes.

1. Step 1 — Database and types --- done
   Add people.relationship, update backend/frontend types and preserve existing data.

2. Step 2 — Face groups and singleton support --- done
   Return ungrouped face records, show individual cards and allow confirming a single face.

3. Step 3 — Relationship confirmation --- done
   Update POST /people/confirm, modal fields, repository insertion and People Directory display.

4. Step 4 — Media listing API
   Extend GET /api/v1/media with server-side search, filters, pagination and person information.

5. Step 5 — People APIs
   Extend GET /people and /people/:personId/gallery with search and pagination.

6. Step 6 — Your Memories UI
   Implement pagination, filters and debounced search.

7. Step 7 — Image details popup
   Display all identified people and their relationships.

8. Step 8 — Performance and regression testing
   Test database queries, ownership isolation, pagination boundaries, combined filters and existing Phase 5 operations.
