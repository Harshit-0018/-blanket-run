# Submission draft

Two volunteers can see the same campus pickup and both leave to collect it. Blanket Run gives the collection desk a shared list of blanket bundles and shelter needs. Volunteers claim a pickup, confirm collection and record delivery. A conditional DynamoDB update chooses one owner even when requests overlap. Uncollected reservations reopen after 15 minutes. Delivery requires the assigned volunteer and a single-use handover code. The desk can distinguish assigned blankets from completed deliveries. The prototype uses fictional records. Local tests against Dynalite produced one winner in each race with 2, 10 and 100 requests.

Deployment target: API Gateway, Lambda and DynamoDB in Mumbai. Replace this sentence with verified AWS results after the cloud rehearsal. ChatGPT with Codex assisted with planning, code, tests and writing. Dependency credits are in README.

## Recording plan · 2 minutes 30 seconds

- 0:00–0:15 Show two volunteers viewing the same pickup. “If both leave now, another collection point may have nobody.”
- 0:15–0:40 Show the desk creating a new Library steps bundle. List 12 blankets and explain why a smaller outstanding request is selected to preserve larger slots.
- 0:40–1:05 Use the two volunteer windows side by side. Claim once and show the other window update. Run the coordinator’s isolated claim race to show the two simultaneous database writes and one conflict.
- 1:05–1:25 Show the 15-minute deadline. Confirm pickup and enter the masked handover code you obtained off-camera. Show the updated delivered count.
- 1:25–2:00 Show the actual delivered AWS table record, Lambda invocation and condition in api.mjs. Hide account identifiers. Explain why reading first and writing later leaves time for a competing claim.
- 2:00–2:20 Run npm test. Explain the local emulator and the expected conflict count.
- 2:20–2:30 “The desk can see what still needs a volunteer and what actually reached the shelter.”

Upload under three minutes to YouTube public or unlisted. Open video and repo signed out, verify AWS evidence and disclosure, then submit once on the event form. Keep the confirmation.
