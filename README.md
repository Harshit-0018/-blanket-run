# Blanket Run

[![Verify Blanket Run](https://github.com/Harshit-0018/-blanket-run/actions/workflows/verify.yml/badge.svg)](https://github.com/Harshit-0018/-blanket-run/actions/workflows/verify.yml)

**One pickup, one volunteer, one confirmed handoff.** A campus winter drive built by [Harshit Singh](https://github.com/Harshit-0018) for Winter Hacks 2026.

Blanket Run helps campus volunteers collect winter supplies, prevent double pickups and redirect donations when a shelter fills up.

**[Open the AWS demo](https://mwih2uqy0d.execute-api.ap-south-1.amazonaws.com/) · [Architecture](#architecture) · [Start the walkthrough](#where-should-dev-take-18-blankets) · [Explore every screen](#visual-tour) · [AWS results](#verified-aws-walkthrough) · [See the AWS dashboard](#operations-dashboard)**

## AWS usage

| What happens during a drive | How AWS handles it |
| --- | --- |
| Two volunteers claim the same pickup | DynamoDB checks availability as it saves the claim. Only one volunteer can reserve it. |
| The coordinator changes a destination | API Gateway routes the request to Lambda. A WebSocket signal tells the volunteer’s screen to fetch the new route. |
| A volunteer misses the 15-minute pickup window | EventBridge runs a Lambda check every five minutes to reopen overdue reservations. |
| A coordinator needs to see what happened | CloudWatch counts reroutes, deliveries and reopened pickups. The missed-pickup alarm targets SNS. Email is optional. |

**Try it in the browser** — Choose **Sample drive → Coordinator → Can two volunteers claim one bundle? → Run claim race**. One claim succeeds and one is rejected. In the updated AWS build, the result names the holder only when DynamoDB returns a matching record for that trial. It also shows the region and write capacity consumed by the winning update. The local simulation reports no AWS usage.

**Inspect a live board read** — Open **Coordinator → Board → AWS Operations** in the updated build. The panel shows the browser round trip, sync time and saved reopenings still available in this drive. Switch supplies to see the other inventory. The panel uses the same board response, so opening it makes no monitoring requests. Use **Open the isolated claim test** to compare the two writes.

## Architecture

**Deployed in AWS Mumbai** (`ap-south-1`) with AWS SAM and CloudFormation. API Gateway sends both page and API requests to Lambda. DynamoDB stores the bundles and enforces pickup ownership.

![API Gateway routes requests to Lambda, which serves React, writes to DynamoDB under an IAM role and logs to CloudWatch](docs/images/architecture.svg)

### When a pickup is missed

```mermaid
flowchart TD
  A[EventBridge every five minutes] --> B[Lambda checks expired holds]
  B --> C[DynamoDB reopens matching holds]
  A -. Delivery retries exhausted .-> Q[SQS review queue]
  B -. Execution retries exhausted .-> Q
  B --> X[X-Ray sampled traces]
  Q --> M[CloudWatch alarms]
  C -->|Missed pickup metric via Lambda| M
  M --> S[SNS confirmed email]
```

The next check revisits overdue holds. The queue preserves failures for inspection for four days. It has no automatic replay worker. X-Ray and CloudWatch stay private. The browser shows drive data, not account-wide alarm or tracing status. [Deployment and verification](docs/deploy.md)

[React board](main.tsx) · [Request handler](api.mjs) · [SAM template](template.yaml) · [Console packaging](console-build.mjs) · [Deployment guide](docs/deploy.md)

## How rerouting prevented a surplus of 12 blankets

Riverbend had received 24 of the 30 blankets it requested. Cedar House could take all 18 on Dev’s van. Both routes deliver the same quantity. The difference is how many blankets meet an outstanding request.

| West Gate destination | Blankets from this trip that meet demand | Surplus | Drive coverage after delivery |
| --- | ---: | ---: | ---: |
| Riverbend · calculated alternative | 6 | 12 | 30 of 120 (25%) |
| Cedar House · verified in the AWS demo | 18 | 0 | 42 of 120 (35%) |

**The reroute adds 10 percentage points of coverage** compared with staying on the original route. The sample started at 20% before either delivery. The [coverage calculation](relief.ts) caps each shelter’s contribution at its request. [See the live test results](#verified-aws-walkthrough).

## Where should Dev take 18 blankets?

Riverbend needs only **6** more. Cedar House can take all **18**. Can the coordinator change the destination before Dev arrives?

**Judges:** Choose **Coordinator** to open a sample drive. Select **Show West Gate**. There, 18 blankets are heading to a shelter with space for only six. Reroute the trip, open a second tab as **Dev**, acknowledge the new destination and complete the handoff. The board includes a quick walkthrough. Choose **Empty drive** to build a scenario from scratch.

![Password-free start screen with Sample drive, Empty drive and three roles](docs/tour/start.jpg)

Every browser profile gets an isolated 24-hour workspace. Open the same site in another tab in that profile to share records with a different role. **Switch role → Start a new drive** creates a fresh workspace without erasing another tab's drive. Compare the short drive labels before testing. Use fictional data only. All roles are public within the workspace. If the hosted version lacks these controls, [run locally](#run-locally) or [update the stack](docs/deploy.md).

## Visual tour

These screenshots come from the app running locally with fictional data. Select any image to see it at full size.

[Board](#board) · [Volunteer dashboards](#volunteer-dashboards) · [Plan and map](#plan-and-map) · [Handover](#handover) · [Impact](#impact) · [Activity and shelters](#activity-and-shelters) · [Cold wave](#cold-wave)

### Board

The coordinator sees **70 blankets listed**. Only **24 have arrived**. The 18 on Dev’s van count as in transit until the shelter confirms receipt.

![Coordinator dashboard with pickup status, bundle filters and shelter needs](docs/tour/board.jpg)

<details>
<summary><strong>Adding donations and tracking jackets</strong> · Two more board views</summary>

Choose **New bundle** to record the pickup point, quantity and destination. The form suggests a shelter based on unmet demand.

![New bundle form with North Street Haven suggested](docs/tour/listing.jpg)

Switch to **Jackets** to see eight jackets at Student Centre. Blanket totals stay separate.

![Coordinator board showing jacket inventory](docs/tour/jackets.jpg)

</details>

### Volunteer dashboards

| Mira · Reserve and collect | Dev · Deliver a load | A reserved pickup |
| --- | --- | --- |
| ![Mira’s mobile pickup board](docs/tour/mira.jpg) | ![Dev’s mobile pickup board](docs/tour/dev.jpg) | ![Student Centre pickup with a countdown and release option](docs/tour/reserved.jpg) |
| Find a bundle to collect. | Check where the van should go. | Confirm pickup before time runs out or release it for another volunteer. |

### Plan and map

The board shows what is happening now. **Plan** helps the coordinator decide what should leave next. Preview a dispatch order and check which shelters would still need supplies.

![Dispatch priorities, routes and projected shortages](docs/tour/plan.jpg)

| Campus map | Geographic map |
| --- | --- |
| ![Campus sketch with pickups and shelter assignments](docs/tour/campus.jpg) | ![Geographic view with seven locations and direct connections](docs/tour/geographic.jpg) |
| Follow one bundle from pickup to shelter. | Select a marker to filter assignments. The lines show direct distances, not driving directions. |

### Handover

**1. Coordinator** — Open West Gate and redirect the whole load to Cedar House. Sending 18 to Riverbend would leave 12 extra there.

![West Gate warning and option to reroute to Cedar House](docs/tour/reroute.jpg)

| 2. Dev checks the new destination | 3. Dev confirms delivery |
| --- | --- |
| ![Dev sees Riverbend change to Cedar House](docs/tour/ack.jpg) | ![Blank handover code field after acknowledgment](docs/tour/code.jpg) |
| Acknowledge Cedar House in the second tab. | Get the handover code from the coordinator, enter it and choose **Mark delivered**. |

### Impact

The drive requested 120 blankets. Dev’s delivery brings the total from **24 to 42**, raising coverage from **20% to 35%**. Riverbend still needs six. Keeping that request visible lets the next volunteer help.

![Coverage after delivery with shelter breakdown and supplies still outstanding](docs/tour/impact.jpg)

### Activity and shelters

| Activity | Shelters |
| --- | --- |
| ![Timeline of changes to the drive](docs/tour/activity.jpg) | ![Shelter requests and delivery progress](docs/tour/shelters.jpg) |
| Check who changed the route and when the handover happened. | Compare each shelter’s request with what has arrived and what is on the way. |

### Cold wave

What if shelters need 76 blankets and only 48 are available? Try adding a donation in the simulation, then [compare the two allocation methods](#when-48-blankets-must-cover-76-requests).

![Cold wave exercise after adding a donation](docs/tour/drill.jpg)

## Reading the drive board

**Unassigned** means a shelter still needs a bundle allocated to it. **Pending** means a bundle has a destination and awaits handover. **Delivered** means the handover was confirmed. A shelter can have extra supplies while another still needs help.

In a fresh sample drive, Riverbend has 24 blankets delivered and 18 on the way against a request for 30. The 12 above its request are already included in those 18. Redirecting the full load to Cedar House reduces unassigned demand from 62 to 50. Pending stays at 46 until Dev confirms delivery. Then pending falls to 28 and delivered rises from 24 to 42.

## Operations dashboard

The app follows one drive. CloudWatch combines events from all demo drives. A delivery counts once even if the van carries 18 blankets.

![CloudWatch snapshot showing one handover, two reroutes, three expired holds reopened and no reservation sample](docs/tour/operations.svg)

*Redrawn from the deployed CloudWatch dashboard for the 24 hours ending around 12:55 pm IST on 18 December 2026. Account details are omitted. The counts capture multiple sessions.*

| What to check | What it tells us |
| --- | --- |
| Expired holds reopened | A volunteer missed the collection window. The bundle became available again. |
| Pickup reservations | A dash means no sample was reported. The separate two-volunteer race is excluded. |
| DynamoDB session table capacity (updated template) | Read and write units consumed in each five-minute period across drives, including trials. Index usage is separate. |
| HTTP API latency (p95) | About 95 out of 100 requests finished within the time shown for that interval. |
| Lambda invocations, errors and throttles | Scheduled checks also run when nobody is browsing. The error and throttle graphs help investigate failed or delayed requests. |

[Review the live checks](#verified-aws-walkthrough) · [See the architecture](#architecture) · [Back to the tour](#visual-tour)

## Verified AWS walkthrough

[Follow the two-window demo](DEMO.md) to see how the coordinator and volunteer share a drive.

### 19 December 2026 · Mumbai deployment

**Two volunteers, one pickup.** In the deployed claim test, Mira reserved the pickup (200, 60 ms). Dev received a conflict (409, 141 ms). DynamoDB returned Mira as the holder on the rejected write. The winning update consumed one write capacity unit. These timings include the database client round trip.

| AWS console observation | What the demo showed |
| --- | --- |
| CloudWatch · 24 hours ending around 11:20 am IST | Across demo drives, **3 handovers, 4 reroutes and 7 expired holds reopened**. These count bundle events. Pickup reservations had no reported sample. The isolated race is excluded. |
| X-Ray · one hour ending around 11:17 am IST | 21 traces retrieved with a mean response time of 0.13 seconds. This is a small rehearsal sample. |
| CloudWatch alarms | At 11:20 am IST, all four alarms showed OK with actions enabled for missed pickups, Lambda errors, HTTP 5xx and queue backlog. |
| Missed pickup → email | At 11:27:58 am IST, one missed pickup in a five-minute period moved the alarm from OK to ALARM. The SNS email arrived at 11:28 am. The other three alarms were still OK at 11:37 am. |
| Volunteer reservation | After a normal pickup claim, CloudWatch recorded **PickupsClaimed = 1** for 11:30–11:35 am IST (Sum). This was after the dashboard snapshot above. |
| Lambda → SQS configuration | Lambda showed a five-minute event age limit, two retries and the encrypted recovery queue as its asynchronous failure destination. The queue showed zero available and zero in flight when checked. |

**Test scope.** The missed-pickup email reached the subscribed inbox. We skipped deliberately failing a Lambda invocation, so delivery of failed events to SQS remains untested. [Repeat the checks](docs/deploy.md).

### 18 December 2026 · West Gate reroute

A sample trip carried **18 blankets** to Riverbend, which had room for six. Cedar House could accept the whole load. Reassigning that trip avoided a projected surplus of 12 at Riverbend. Its remaining six requests stayed visible.

| Live check | Observed result |
| --- | --- |
| Coordinator and Dev | Two passwordless tabs shared a drive. Dev acknowledged the new destination and confirmed the handover. |
| Coverage after reload | 24 → 42 of 120 blankets, or **20% → 35%**. Jackets remained a separate inventory with eight listed. |
| Synchronisation | The first run used automatic refresh. A second run received a WebSocket change signal on Dev’s tab after reconnecting. |
| AWS monitoring | CloudWatch recorded two reroutes and one delivery across the runs. The missed pickup alarm later crossed its threshold. Email delivery was not configured. |

These are deployed tests with fictional supplies. They demonstrate how allocations change, without measuring outcomes for actual shelters. [Rehearse the demo](DEMO.md).

<details>
<summary>Earlier deployment results</summary>

### 17 December 2026 · Earlier build

On 17 December 2026, I tested a fictional delivery on the deployed board in Mumbai. Three browser sessions followed the same bundle from the library to Riverbend Shelter.

| Step | What happened on AWS |
| --- | --- |
| List | The coordinator listed 12 blankets at Library steps. The board suggested Riverbend, and the listing survived a reload. |
| Claim | Mira reserved the pickup. Dev’s board updated automatically to show Mira as the owner. Only Mira could confirm collection. |
| Deliver | Mira confirmed pickup and entered the handover code. All three boards showed **Delivered**, including the coordinator board after a reload. |
| Check impact | Riverbend received 12 of 30 blankets **(40%)**. The drive recorded one confirmed trip and 12 of 120 blankets **(10%)**, leaving 108 still needed. |

A separate [claim race](#try-the-race) on AWS gave Dev **200 OK** and Mira **409 Conflict**. The race used its own test record and left the drive totals unchanged.

</details>

## More ways to explore

[Follow the demo script](DEMO.md) · [Field guide](docs/field-guide.md) · [Try the race](#try-the-race) · [Verified AWS walkthrough](#verified-aws-walkthrough)

## Live dispatch and winter supplies

- Open Coordinator and Dev in separate tabs of the same profile. **Live updates** indicates a connected WebSocket. Change West Gate’s destination and watch Dev’s acknowledgment prompt appear automatically.
- Switch to **Jackets** for an independent inventory, requests, planner and coverage report. The sample begins with eight jackets at Student Centre. Each tab remembers its supply on reload. Selecting a supply returns to its board and clears unsaved planning previews.
- Choose **Map → Geographic map** to explore four pickup sites and three shelters. Select a marker or route to filter assignments. These fictional coordinates around Delhi match the campus sketch at roughly 10 metres per diagram unit. Lines show direct distances. Custom pickups stay unlocated.
- A missed hold reopens the pickup and flags it on the selected supply board until reclaimed. See [deployment](docs/deploy.md) for optional operations email.

The geographic layer uses [Leaflet](https://leafletjs.com/) and [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Street tiles are fetched only when opening the layer. The markers and campus diagram work without them. Follow the [tile policy](https://operations.osmfoundation.org/policies/tiles/) for deployments.

## When plans change

**Before pickup**, the assigned volunteer can select **Release reservation**. Another volunteer can claim the bundle immediately. A unique reservation ID prevents a delayed release or pickup confirmation from changing a later claim by the same person.

**After pickup**, try this on a fresh local drive. The earlier hosted walkthrough predates these changes.

1. List 12 blankets for Riverbend Shelter. Have Mira claim and collect them.
2. As coordinator, open **Edit request for Riverbend Shelter**, change the total to 4 and save. Review the flagged trip on the board.
3. Confirm the suggested move to Cedar House. The closest whole-bundle fit wins. If no shelter has room, the board keeps the current trip intact for review.
4. Mira sees both destinations and selects **Acknowledge destination**. Check the acknowledgment at the desk and reveal the replacement code. Only the new code works for this route.
5. Confirm delivery and check **Impact**. Cedar House receives 12 of 40. Riverbend still needs 4.

## When 48 blankets must cover 76 requests

Riverbend has opened an emergency hall. Serving the shelters in directory order leaves it six blankets short. In **Cold wave**, switch from a routine evening to a sudden demand surge, add the donation and see who has to wait.

![Cold wave simulation comparing the two dispatch policies with the same supply](docs/images/cold-wave.png)

Both policies allocate 48 blankets. Priority dispatch covers all 38 requested by Riverbend, while Cedar House receives none in this round. The exercise uses isolated fictional records. It never creates real assignments.

| Try it | What to look for |
| --- | --- |
| [Plan](docs/field-guide.md#one-donation-several-trips) | Choose urgency and carrying capacity. Review and list one proposed load at a time. |
| [Map](docs/field-guide.md#from-a-list-to-a-route) | Select a shelter to see its assignments, owners and estimated distances. |
| [Impact](docs/field-guide.md#who-received-blankets) | Check confirmed coverage by shelter. A surplus at one location cannot conceal a shortfall elsewhere. |

## Try the race

Two volunteers see the same stack of blankets at the library. Both tap **Claim pickup** before either screen refreshes. Who should leave for the library? Blanket Run lets the database decide in a single write, then keeps the collection desk informed until the blankets reach a shelter.

From the coordinator board, expand **Can two volunteers claim one bundle?** and select **Run claim race**. The test leaves the drive totals unchanged.

![A real local trial showing Mira winning the claim and Dev receiving a conflict](docs/images/race.png)

One request launches two competing writes against an isolated record. Both use the [same transition function](api.mjs) as volunteer claims. The panel shows each result as **200** or **409** and measures the database client round trip. Either volunteer can win. The timing shown here comes from a local emulator.

## From pickup to delivery

<table>
<tr><th>1 · Find a pickup</th><th>2 · Reserve it</th><th>3 · Confirm delivery</th></tr>
<tr>
<td valign="top" width="33%"><img src="docs/images/pickup.png" alt="Mira sees 12 blankets ready at Library steps" width="100%"></td>
<td valign="top" width="33%"><img src="docs/images/reserved.png" alt="Mira owns the reservation and can see the collection deadline" width="100%"></td>
<td valign="top" width="33%"><img src="docs/images/delivery.png" alt="After collection Mira can enter the seven-digit handover code" width="100%"></td>
</tr>
</table>

- **Match the bundle.** With open requests for 30, 40 and 50 blankets, the desk suggests sending 12 to the shelter requesting 30. This leaves the larger requests open for bigger bundles. If no request fits, the desk suggests the largest remaining request and warns about the excess. A coordinator can override it.
- **Recover a missed pickup.** A volunteer has 15 minutes to collect. After that, the bundle automatically appears available again. Once collected, it stays with its owner.
- **Count a delivery once.** The assigned volunteer enters a single-use code at handoff. The desk counts blankets from delivered records, so a repeated confirmation cannot inflate the total.

<details>
<summary>Earlier coordinator board for comparison</summary>

![Coordinator dashboard showing 70 blankets listed, 24 delivered and one open pickup at Library steps](docs/images/board.png)

*Local demonstration with fictional records. The screenshot shows an earlier scenario. In the new sample, Riverbend has an incoming surplus, so unmet requests elsewhere remain visible.*

</details>

## Technical reference

[Test evidence](#test-evidence) · [Run locally](#run-locally) · [AWS deployment](docs/deploy.md)

### How one volunteer wins a claim

The browser listens for workspace and supply-specific invalidations, reconciles every 20 seconds and falls back to five-second polling when disconnected, so two screens can legitimately show the same bundle as available. The API maps the public demo role to one of three personas and checks action permissions on the server. DynamoDB checks the claim condition **inside the update**, even if both screens are stale.

```mermaid
sequenceDiagram
    participant M as Mira
    participant A as API handler
    participant D as DynamoDB
    participant V as Dev
    par Competing claims
        M->>A: Claim bundle
        A->>D: Set owner to Mira if available
    and
        V->>A: Claim same bundle
        A->>D: Set owner to Dev if available
    end
    Note over A,D: Example ordering with Mira first
    D-->>A: Write succeeds
    A-->>M: 200 · Pickup reserved
    D-->>A: Condition fails
    A-->>V: 409 · Already claimed
    V->>A: Refresh board
    A-->>V: Mira owns the pickup
```

| Transition | Guard enforced at write time |
| --- | --- |
| Ready → Claimed | Available, or the previous uncollected hold is at least 15 minutes old |
| Claimed → In transit | Same owner and unexpired hold |
| In transit → Delivered | Same owner and matching handover code. The write removes the code. |

Reads and writes enforce expiry immediately. Every five minutes EventBridge invokes Lambda to reopen overdue holds through the DueHolds index and report successful recoveries. Reads show an expired hold as available and the next successful claim replaces the previous owner and timestamp. The journey reflects the current assignment rather than a permanent audit log.

### What happens when the connection drops?

A coordinator taps **List bundle**. The server saves it, but the confirmation never reaches the phone. **Retry same listing** resends the same request ID and original details. In the test, eight simultaneous copies of one request produced a single new bundle. A new form is a new listing, so check the board first if you closed the original.

A second desk can change demand while the first is reviewing it. The API checks the assigned total and uses a conditional insert for the next slot at that shelter. If two listings compete for the same slot, one must refresh. Listing surplus blankets requires explicit confirmation tied to the quantity, shelter and assigned total.

## Test evidence

[Live AWS results](#verified-aws-walkthrough) · **36 automated checks passed locally**. The [GitHub Chromium run](https://github.com/Harshit-0018/-blanket-run/actions/runs/50222987304) passed the desktop and mobile walkthroughs.

| Local check | Result | Reproduce |
| --- | --- | --- |
| [Backend](test.mjs) | 13 passed, including passwordless role selection, reservation release, hold expiry, rejected handovers, duplicate retries and competing listings | `npm test` |
| [Workspaces](session.test.mjs) | 9 passed, covering supply and socket isolation, scheduled recovery, the forecast fallback, isolation, sample workflows, expiry and tab sharing | `npm test` |
| [Routing](routing.test.mjs) | 7 passed, covering capacity contention, competing delivery, acknowledgment, code rotation and legacy records | `npm test` |
| [Planning and impact](relief.test.mjs) | 4 passed, including 72 stock, demand and capacity combinations, ranking and capped coverage | `npm test` |
| [Packaged Lambda](console-test.mjs) | 2 passed, covering asset integrity and the delivery workflow | `npm run console` |
| [Browser walkthrough](browser_test.py) | Desktop and mobile script covering claim conflict, handoff, planner, map, impact and isolated drill | `python browser_test.py` |

The concurrency tests submitted **2, 10 and 100** attempts against a fresh bundle in each run. They observed **1 winner** and **1, 9 and 99 conflicts**, respectively. These tests check correctness against Dynalite. They do not measure AWS throughput.

For browser tests, install Python Playwright with `python -m pip install playwright` and `python -m playwright install chromium`. Start the local server in one terminal and run the test in another. Run `python sample_test.py` for the two-profile judge walkthrough. The separate browser_test.py walkthrough completes one fictional delivery, lists a planned load, then drops a saved listing’s network response and retries. The board must contain exactly three bundles.

For rerouting, run `TEST_REROUTE=desktop python browser_test.py` and `TEST_REROUTE=mobile python browser_test.py` on separate fresh local drives.

### Keeping shelter totals consistent

Listing IDs and retry checks use the original shelter and slot. Totals use the current destination. Older records default to their existing shelter. On AWS a DynamoDB transaction writes a listing or rerouted bundle together with a conditionally updated drive revision. Changing a request advances that revision too. A conflicting update forces a fresh review. This design favors a small drive where occasional retries are acceptable.

Dynalite lacks transactions, so the single-process local server queues these writes. It cannot reproduce AWS crash atomicity. Update the existing stack with the new template before using the new controls on AWS. The Lambda role also needs table-scoped GetItem access.

## Run locally

Use Node.js 24 and npm. The local server uses Dynalite and needs no AWS credentials.

```bash
git clone https://github.com/Harshit-0018/-blanket-run.git blanket-run
cd blanket-run
npm ci
npm start
```

Open [localhost:4173](http://127.0.0.1:4173). Select **Empty drive** and **Coordinator** first. Open two more tabs in the same browser profile for Mira and Dev.

| Tab | What to try |
| --- | --- |
| Coordinator | Create a bundle of 12 blankets at Library steps. Run the isolated race if you want to see both write results. |
| Mira | Claim the newly listed bundle, then confirm pickup. |
| Dev | Try to claim the same bundle before the five-second refresh, or see Mira listed as its owner afterward. |

Return to the desk, refresh and open **Reveal handover code**. In this simulation the desk privately passes the code to the shelter. Use those seven digits in Mira’s tab. Verify the delivery in **Activity** and the delivered quantity in **Shelters**.

Local records persist in `.drive`. Stop the server and rename that directory for a fresh walkthrough. The selected role persists across refreshes in the current tab.

## Scope and trade-offs

The prototype uses shared demo identities. A trusted coordinator distributes the handover code, which is stored on the in-transit item. There is no per-code attempt limit or independent shelter authentication. Use fictional data only. Before a real rollout, add individual accounts and rate limits on code attempts. The API queries a single workspace partition. Treat the workspace handle as a bearer secret. The server rejects expired drives immediately. DynamoDB TTL removes records asynchronously. Local Dynalite retains inaccessible expired rows until local data is cleared.

## Credits

Solo entry based on the [WeMakeDevs Winter Hacks](https://www.wemakedevs.org/aws/winter) Blanket Run brief. ChatGPT with Codex assisted with planning, implementation, testing, documentation and deployment packaging.

React, Vite and Dynalite (MIT) · Lucide icons (ISC and MIT) · TypeScript, AWS SDK for JavaScript and Playwright (Apache 2.0). See [dependency versions](package-lock.json) and upstream license notices.
