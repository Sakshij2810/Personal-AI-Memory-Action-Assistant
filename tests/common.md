1. i check that currently we are only showing grouped peoples inside People Recognition page, but it should be for all images...like in any image if there is a person that person face should be shown here, so that in future any other photos of same person gets added in gallery, then that can be grouped with this existing person..... our python face service is giving us all peroples bounding box images, so even person is single still show it on ui

basically on this api endpoint (http://localhost:3000/api/v1/faces/groups?minSimilarity) send ungrouped peoples array as well

2. then on UI show this ungrouped peoples as well

3. on UI add new filed in "Review candidate group" popup next to "Who is this person?" keep field as "relationship with you?" that should be saved same as person name "/faces/people/confirm" as new field in payload

4. on UI "Your Memories" page it self add pagination, all search filters use debouncing

5. inside "Your Memories" page of UI, on image popup show this person name and relationship as well just like we show analysis and metadata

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
