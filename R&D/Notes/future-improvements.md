# MemoSphere AI — Future Improvements

- [ ] **Gemini API Rate Limits & Quota:** Handle 429, 503, and 504 errors with provider-aware retries and request throttling.
- [ ] **Analysis Failure & Reprocessing:** Add a mechanism to retry failed image-analysis jobs.
- [ ] **Transactional Outbox:** Ensure reliable job scheduling between PostgreSQL and Redis.
- [ ] **Distributed Worker Recovery:** Prevent duplicate recovery operations across multiple worker instances.
- [ ] **Media Deletion & Active Jobs:** Handle media deletion safely while workers are processing jobs.
- [ ] **Worker Logging & Monitoring:** Improve structured logs, queue metrics, and error tracking.
- [ ] **Graceful Worker Shutdown:** Handle active jobs and connections safely during restarts.
- [ ] **Add bulk delete button on frontend**

Thanks, this conversation reveals an important gap in the current video-gallery intent detection. The underlying video memories do exist—your Jack Sparrow and Game of Thrones queries successfully retrieved them. The problem is that some broad inventory questions are being sent through normal semantic RAG instead of the gallery retrieval path.
What I found
Your query Actual behavior Assessment
videos Says no video memories Gallery intent not detected
How many video files do I have in my gallery? Says no videos found Gallery intent not detected
Do I have Game of Thrones video? Finds the video Correct semantic retrieval
Find Jack Sparrow video Finds two videos Correct semantic retrieval
Check dialogue in this video Says transcript unavailable Correct limitation based on available evidence
Rachel images Finds no matching memories Separate people/image retrieval issue

What we should fix now
The gallery intent classifier should recognize:

- Bare videos and show me videos as gallery requests.
- How many videos do I have? as a gallery inventory/count request.
- List my video files and show uploaded videos as gallery requests.
- Specific questions such as What happens in my video? and Find my Game of Thrones video as normal semantic retrieval.
  Important: We should not make every query containing the word video return the entire gallery. That would break semantic retrieval.

The Rachel issue is separate. We can investigate people-name matching after fixing video inventory behavior.
