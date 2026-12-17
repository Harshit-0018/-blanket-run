# Submission draft

Two volunteers can see the same campus pickup and both leave to collect it. Blanket Run gives the collection desk a shared list of blanket bundles and shelter needs. Volunteers claim a pickup, confirm collection and record delivery. A conditional DynamoDB update chooses one owner even when requests overlap. Uncollected reservations reopen after 15 minutes. Delivery requires the assigned volunteer and a single-use handover code. The desk can distinguish assigned blankets from completed deliveries. A coordinator can split a donation by carrying capacity, inspect campus routes and see confirmed shelter coverage. An isolated cold-wave exercise shows which requests wait when supply runs short. The prototype uses fictional records. Local tests against Dynalite produced one winner in each race with 2, 10 and 100 requests.

Deployment target: API Gateway, Lambda and DynamoDB in Mumbai. Replace this sentence with verified AWS results after the cloud rehearsal. ChatGPT with Codex assisted with planning, code, tests and writing. Dependency credits are in README.

## Recording plan · 2 minutes 30 seconds

| Clock | Show | Narration cue |
| --- | --- | --- |
| 0:00–0:18 | Cold wave, donation set to 48 | “Three shelters need 76 blankets. Riverbend opened an emergency hall. Who gets the first trip?” |
| 0:18–0:34 | Allocation comparison and map | “In this exercise Riverbend gets 38 instead of 32. Cedar House has to wait. Both plans still leave 28 blankets uncovered.” |
| 0:34–0:53 | Real drive, Plan with a 15-blanket limit, then Review and List | “The coordinator sets urgency, sees the proposed loads and approves them one at a time.” |
| 0:53–1:16 | Two volunteer sessions and the Board race | “These sessions can both see Ready. The isolated test sends two writes through the same claim logic. Only one passes the database condition.” |
| 1:16–1:36 | Pickup deadline, collection and masked handover | “If nobody collects in 15 minutes, the hold expires. After pickup only the assigned volunteer can complete the handoff with the code.” |
| 1:36–1:51 | Map and Impact | “Confirmed delivery changes the coverage here. Extra stock at one shelter cannot hide another shelter’s shortage.” |
| 1:51–2:22 | Actual deployed endpoint, Lambda invocation and delivered DynamoDB item | Explain the API path, owner check and code removal. Hide account identifiers and all credentials. Only show verified AWS results. |
| 2:22–2:30 | Final board | “The desk knows who is on the way, what arrived, and who still needs the next blanket.” |

Use fictional records. Obtain the handover code off-camera. Verify the video and repository signed out before submitting.
