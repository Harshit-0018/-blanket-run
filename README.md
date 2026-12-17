# Blanket Run

A campus collection desk, two volunteer sessions and a shared board for winter blanket deliveries. All people, places and quantities are fictional.

## Run locally

Use Node 24 and npm. Run `npm ci`, then `npm start`. Open http://127.0.0.1:4173 in three tabs. Use **desk**, **mira** and **dev** respectively. These local codes only work with the local server. Local data persists in .drive. For a fresh simulation stop the server and rename that directory.

1. At the desk list 12 blankets from Library steps. The destination defaults to the largest outstanding request. The desk can override it and overallocate, so check quantities.
2. Let both volunteers load the same Ready card. Claim from one tab, then try the other before the five-second refresh. If the second board refreshed already, it will show the owner instead. Use npm test for repeatable concurrent requests.
3. The winner confirms pickup and then delivery. Check the journey and the delivered count at the desk.

## Why exactly one pickup wins

React sends a command to the Node handler. In AWS the path is API Gateway HTTP API → Lambda → DynamoDB. The same handler serves the built assets and JSON API. Locally a loopback server and Dynalite run the same commands.

Each bundle has a UUID key. A claim writes the owner and timestamp only when the stored state is Ready. DynamoDB checks the condition as part of the update. After one succeeds, stale requests get HTTP 409. Collection and delivery also require the same volunteer. Totals derive from records so repeated delivery attempts cannot increment a counter twice. A duplicate create request could create a second bundle. Refresh before retrying.

## Checks

Run `npm test` for validation, access controls and 2, 10 and 100 concurrent claim attempts against an in-memory DynamoDB emulator. Each run requires one success and all other responses to be conflicts. It also rejects skipped steps, the wrong volunteer and repeat delivery. This is a correctness test, not an AWS throughput benchmark.

For browser coverage install Python Playwright with `python -m pip install playwright` and `python -m playwright install chromium`. With a fresh local drive running, use `python browser_test.py`. The test writes one fictional delivery.

## AWS rehearsal

Use a signed-in shell with Node 24, AWS SAM CLI and permission to deploy CloudFormation in ap-south-1. Check credit coverage and billing alerts first. Run `bash prepare.sh` from the repository root. It stages only api.mjs and dist and uses the runtime AWS SDK. Choose three different random alphanumeric codes of at least 24 characters in the guided prompts, store privately, decline saving parameters and inspect the change set before confirming. The public HTTP endpoint serves the interface. API requests require a drive code. Never record codes or account details.

Open the Board output and repeat the walkthrough. Inspect the matching table item and Lambda invocation in CloudWatch. Record the actual results before claiming deployment. To tear down after judging run `sam delete --stack-name blanket-run --region ap-south-1` and review residual artifacts and logs. Deletion removes drive data.

This is a small private demonstration with shared persona codes stored in session storage, not individual user accounts. Keep codes private. Do not use beneficiary data. The board scans the drive every five seconds per session. Larger deployments need indexed queries, individual authentication, revocation and idempotent creation. The shelter recommendation uses outstanding quantities only. No GPS or independent recipient verification is implied.

## Credits

Harshit Singh · Winter Hacks solo entry. Based on the Blanket Run prompt from WeMakeDevs. ChatGPT with Codex assisted with planning, implementation, testing and documentation. React, Vite and Dynalite (MIT), Lucide icons (ISC and MIT), TypeScript, AWS SDK for JavaScript and Playwright (Apache 2.0). See package-lock.json and upstream packages for dependency notices.

## Reading the board

Use **Board** to filter by workflow stage or search a pickup, destination, volunteer or bundle ID. Volunteers can use **Mine** to find their assignments. **Activity** shows the complete drive in reverse chronological order. **Shelters** compares requests with pending assignments (amber) and deliveries (green). A listing reduces unmet demand immediately, but it only counts as delivered after the assigned volunteer confirms the final handoff. If a request is exceeded, the form warns the desk and the shelter panel reports the extra quantity.
