Manual testing queries for both clients
Below is a comprehensive test set based on the actual data you shared. Use these in MemoSphereAI's conversational search.
Client 1 — Construction / Business Intelligence
13 uploaded construction project images
A. Search by client, engineer or project name

1. Show me all photos of Jadhav Sir.
2. Find all projects belonging to Jadhav Sir.
3. Show me Jadhav Sir's project in Selu, Parbhani.
4. Find Jadhav Sir's project near Rajiv Gandhi Chowk, Beed.
5. Show me all photos of Shinde Sir's projects.
6. Find Amol Shinde Sir's project at Padalshingi, Beed.
7. Show me all projects of Pagire Sir.
8. Find Kale Sir's project in Dhande Nagar, Beed.
9. Show me Mane Sir's project in Selu, Parbhani.
10. Find Onkar Patil Sir's project in Solapur.
11. Show me Shiv Ghadge Sir's project.
12. Find Amar Bhaiya Patil's project in Kaij, Beed.
13. Show me Joshi Niwas in Georai, Beed.
14. Find the Sing Resort project in Uttarakhand.
15. Show me all projects located in Beed.
    B. Search by built-up area
    These queries are especially important because they test whether the AI understands numbers extracted from project descriptions.
16. Show me all projects with built-up area above 2100 square feet.
17. Find projects with built-up area greater than 2500 sqft.
18. Show me projects with built-up area below 2000 sqft.
19. Find all projects having exactly 2100 sqft built-up area.
20. Which project has the largest built-up area?
21. Show me the top 3 projects by built-up area.
22. Find projects between 2000 and 3000 sqft.
23. Show me projects having built-up area of at least 2300 sqft.
24. Which projects have built-up area above 5000 sqft?
25. Compare the built-up areas of all Jadhav Sir projects.
    Expected matching examples from your data:

- Above 2100 sqft: Onkar Patil (2750), Kale Sir (2500), Shiv Ghadge (2300), Jadhav Sir Project (5500), Sing Resort (5300).
- Above 2500 sqft: Onkar Patil, Jadhav Sir Project, Sing Resort.
- Below 2000 sqft: Pagire Sir (1800), Amol Shinde Sir (1300), Shinde Sir (1300), Jadhav Sir Selu (1200).
  C. Search by project rates

1. Show me all projects with a rate of ₹1800 per sqft.
2. Find projects with consultancy rates of ₹40 per sqft.
3. Which projects have rates above ₹1000 per sqft?
4. Show me all projects with rates below ₹100 per sqft.
5. Compare EPC contract projects and consultancy projects.
6. Find projects with a rate of ₹1700 per sqft.
7. Which projects have a rate of ₹1800 and built-up area above 2000 sqft?
   D. Search by contract and services
8. Show me all EPC contract projects.
9. Find all consultancy and planning contracts.
10. Which projects include material procurement?
11. Show me projects that include daily engineer site visits.
12. Find projects that include 15 engineer site visits.
13. Which projects include 2D drawings, 3D drawings and structural drawings?
14. Show me contracts signed in 2025.
15. Find contracts signed in 2026.
16. Show me projects with a one-year execution period.
17. Find projects with a two-year execution period.
    E. Complex reasoning queries
    These are the most important tests.
18. Find all projects in Beed with built-up area greater than 2000 sqft.
19. Show me EPC projects with rates above ₹1500 per sqft.
20. Find consultancy projects with built-up area greater than 2000 sqft.
21. Which projects have both structural drawings and daily site visits?
22. Show me all projects with built-up area above 2000 sqft, sorted from largest to smallest.
23. Find all projects belonging to Jadhav Sir and compare their rates and areas.
24. Which project has the highest built-up area and what is its contract type?
25. Find projects with built-up area above 2000 sqft and rates below ₹100 per sqft.

Client 2 — Personal Photo & People Recognition
25 uploaded personal photos

This client tests face recognition, people matching, event recognition and photo retrieval.
A. People-based searches

1. Show me all photos of Mom.
2. Show me all photos of Dad.
3. Find pictures where Mom and Dad are together.
4. Show me all photos of Ruchika.
5. Find all pictures of my family.
6. Show me photos where Mom, Dad and I are together.
7. Find pictures containing two or more family members.
8. Show me all photos of the same person.
9. Find photos where the same people appear together.
10. Show me all group photos.
    B. Relationship-based searches
11. Find all photos of my parents.
12. Show me pictures of my mother with my father.
13. Find photos of my family members together.
14. Show me pictures where my parents are attending a family function.
15. Find photos where Ruchika is with my family.
    These test queries assume the people have already been correctly identified and assigned names in the People section.
    C. Wedding-related searches
    Your uploaded dataset contains descriptions such as kanyadan ritual, wedding ritual and haldi function.
16. Show me all wedding photos.
17. Find pictures from the Kanyadan ceremony.
18. Show me photos from the Haldi function.
19. Find all wedding ritual photos.
20. Show me pictures taken during marriage ceremonies.
21. Find photos where family members are participating in wedding rituals.
22. Show me all photos from wedding functions.
23. Find pictures containing traditional wedding ceremonies.
    D. Festival-related searches
24. Show me all Holi photos.
25. Find pictures from Diwali celebrations.
26. Show me photos where my family is celebrating Holi.
27. Find pictures of my family celebrating Diwali.
28. Show me all festival celebration photos.
29. Find photos with people celebrating together.
30. Show me pictures from family celebrations.
    Note: Holi and Diwali photos must actually exist in the uploaded collection for these searches to return matches. These are also useful negative-result tests.
    E. Event and activity searches
31. Show me all house opening ceremony photos.
32. Find photos from the housewarming ceremony.
33. Show me all Haldi and wedding pictures.
34. Find photos from family functions.
35. Show me pictures where people are performing rituals.
36. Find all traditional ceremony photos.
37. Show me photos from important family occasions.
38. Find pictures where people are dressed for a function.
    F. Complex people + event searches
    These test whether people recognition and event recognition work together.
39. Show me all photos of Ruchika from wedding functions.
40. Find pictures of Mom and Dad at family functions.
41. Show me photos where Dad is participating in a wedding ceremony.
42. Find pictures of Mom during Haldi.
43. Show me photos containing Ruchika and Mom together.
44. Find photos where my parents are together during celebrations.
45. Show me all photos of my family from wedding events.
46. Find photos where Ruchika appears with other family members.

Testing checklist
Use this to record results as you test.
Manual test progress
0/17

Client 1 — Construction intelligence
[ ] Search by engineer/client name
[ ] Search by project name and location
[ ] Built-up area greater than / less than
[ ] Exact built-up area
[ ] Rate-based filtering
[ ] Contract type filtering
[ ] Services-based filtering
[ ] Combined filters and sorting

Client 2 — People recognition
[ ] Mom and Dad individually
[ ] Ruchika individually
[ ] Mom and Dad together
[ ] Family group photos
[ ] Wedding and Kanyadan
[ ] Haldi
[ ] House opening ceremony
[ ] Holi and Diwali
[ ] Combined person + event search
Reset checklist
What we should verify carefully
Feature What success looks like
People recognition Correct person's photos returned
Event recognition Correct wedding, Haldi, etc.
Semantic search Understands natural language
Numeric filtering Correct area and rate comparisons
Combined filtering All conditions applied together
No-match handling Clearly says when no photos match
User isolation Never returns another user's photos

One important testing rule: For Client 1, compare numerical answers against the actual project descriptions. For Client 2, first verify that Mom, Dad and Ruchika are correctly assigned in People Management. Otherwise, incorrect search results could be caused by missing identity labels rather than the search system.
