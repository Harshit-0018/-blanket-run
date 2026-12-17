# Field guide · Blanket Run V3

[Back to README](../README.md) · [Scoring and metrics](../relief.ts) · [Automated examples](../relief.test.mjs)

## One donation, several trips

The library has 36 blankets. A volunteer can carry 15 per trip. Open **Plan** as the coordinator, select Library steps and set Riverbend to Critical. Urgency is a human decision for this planning session. A shelter cannot be marked critical by a volunteer.

![Coordinator planning a donation with individual trip limits](images/plan.png)

The planner subtracts every listed assignment from each shelter's request before proposing more. It ranks the remaining shelters, then fills each one in order. A load is the smallest of available stock, unmet request and trip capacity. Surplus stays in reserve.

**Review** opens the ordinary listing form for one load. Check the destination before saving. A successful listing deducts that quantity from the preview. Leaving Plan clears the local planning inputs. Listing is a real change to the drive. A preview does not reserve stock. When demand changes during submission, refresh and review the new quantity. Extra blankets require an explicit confirmation from the desk. The ordinary New bundle form still uses the single-bundle closest-fit rule.

### Safely retrying a listing

If the confirmation is lost, choose **Retry same listing** with the original form open. The request ID is scoped to that shelter. The server returns the existing bundle without resetting any claim. Closing the dialog or reloading loses the in-memory retry ID. Check existing listings before creating a new one.

The server reads the small drive, checks the expected assigned count, and conditionally inserts at a key based on shelter and next sequence number. Existing UUID records still count toward assigned stock. This assumes no deletes, edits to quantities, or older writers running concurrently. A gap in the sequence blocks creation until reviewed.

### Why a shelter comes first

| Input | Points | Rationale |
| --- | ---: | --- |
| Routine / High / Critical | 0 / 100 / 200 | A manual escalation outweighs other factors on this grid. |
| Hours since most recent delivery | +1 per full hour, capped at 24 | Give preference to places that have waited. No recorded delivery gets 24. |
| Outstanding blankets | +0.5 each, capped at 20 | Consider the size of the gap without letting large requests dominate. |
| Straight-line distance | −3 per km | Prefer a shorter trip when other needs are similar. |

Equal scores retain directory order. These are explicit demo weights, not clinical thresholds or learned predictions. The greedy rule is easy to explain but does not find a globally shortest route. With S shelters and L loads, ranking and splitting cost O(S log S + L) after totals are available.

## From a list to a route

![Campus map with three active assignments and shelter gaps](images/routes.png)

Choose a marker to filter assignments, then choose it again to clear. **Active** covers open, reserved and collected bundles. Switch to **All** for completed deliveries too. A dashed line is pending, a solid line is delivered. Lines between the same two points can overlap. Read the assignment list for individual trips.

The fictional grid has four pickup points and three shelters. A hundred drawing units represent one kilometre. Distances are calculated between endpoints, not along the decorative curves. Custom collection points stay in the list without a fabricated location. No GPS tracking is involved.

## Who received blankets?

![Impact view with per-shelter delivered and pending quantities](images/impact.png)

Demand fulfilled is the sum of confirmed blankets capped at each shelter's request, divided by the 120 requested. For example, sending 60 to Cedar House covers 40 of the 120 requests. The extra 20 do not count for Riverbend or North Street.

Time is measured from listing to verified delivery. Distance sums completed mapped trips once each, excluding return journeys. The dashboard reports how many trips were mapped. It uses current records, so no permanent history of expired claims or rejected attempts is assumed.

## Cold wave exercise

Try **Cold wave → Start cold wave → Add donation**. The drill is local to the tab. It suspends normal polling while open and sends no simulation writes. The first-claim choice illustrates ordering. Use the separate Board race for actual database contention.

The requested quantities jump from 26 to 76. At the default supply of 48, with 20 per trip, the two policies serve the same total but different people.

| Shelter | Requested | Directory order | Priority order |
| --- | ---: | ---: | ---: |
| Cedar House · Routine | 16 | 16 | 0 |
| Riverbend · Critical | 38 | 32 | 38 |
| North Street · High | 22 | 0 | 10 |
| **Still unassigned across all shelters** | | **28** | **28** |

Riverbend can cover its emergency hall, but Cedar House waits. Move the slider to 90 to cover all requests and leave 14 in reserve. Choose the first volunteer, confirm arrivals, then reset. The comparison is illustrative and does not establish real-world impact.

## Overnight dispatch in Plan

Use the reference New Delhi forecast from [Open-Meteo](https://open-meteo.com/) or explicitly select **Simulate 4°C**. The campus is fictional and its shelters share the city forecast. The server retrieves no visitor location. It caches current conditions and the overnight hourly minimum through 06:00 IST for up to 15 minutes. Before 06:00, it uses only the remaining night. If live data is unavailable, manual planning still works.

Open **Review suggestions**, optionally enter aggregate counts of people without indoor shelter, then select **Apply to preview**. The score is an illustrative dispatch rule. It is not a medical assessment. The coordinator can override each selection and must review loads before listing. No exposure counts are stored. See the [forecast API](https://open-meteo.com/en/docs) and [terms](https://open-meteo.com/en/terms) before commercial use.
