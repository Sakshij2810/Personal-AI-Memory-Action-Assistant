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

///
new testing after voice agent phase

priority
// UI changes

1. update "Upload a recording" audio / video section and make it more look alike "Upload your memories" this one, very neat clean no too much chaos
2. do the same UI update for "Document Intelligence" -> Upload documents section
3. also in documents we should keep only pdfs not iamges, as iamges has its sepaarte page
4. for each image, we need to give add manual image description filed, so that user can add image details if they want, which our agent can use will generating response
5. currently our agent is not able to check people recognition and directory data, like if i have saved my peoples name and my relationship with them and asked agent to give me all photos of ross or monica or rachel, its not giving me any result back, it should check in people directory and give me results
6. agent should also be able to give result like if i asked 1. give me all my images with my father 2. give me all my mother images from haldi ceremony (it should check my mother images from people directory data, then check for haldi related embeding and vector serach and give me result )

// next priority

5. voice agent is not working, specially on new users, add logs atleast on backend side to live see whats happenings and going wrong with it
6. when asked directly the "give me Swarajya Nagar, Beed image" it doesnt give answer, basically not checking image actual name, as this data is mentioned in image name
7. make sure our agent checks all available details from DB before giving response, as currently its not recognizing image from its name, some times it gives no response even though image is present there , make sure it check image names, its manual / ai analysis description, labels, embeddings , all necessary spots to give at max correct result
