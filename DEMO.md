# Blanket Run · submission draft

A campus volunteer leaves West Gate with 18 blankets. The shelter on the label only needs six. Blanket Run lets the collection desk redirect the whole trip to a shelter with enough space, get the volunteer’s acknowledgment and count delivery only after handover. The desk can also see which requests remain open for blankets and jackets separately.

In a fictional drive running on AWS in Mumbai, that handover took confirmed coverage from 24 to 42 of 120 blankets. DynamoDB conditional writes prevent double claims. In local races against Dynalite with 2, 10 and 100 competing requests, exactly one succeeded in each run. EventBridge schedules missed pickup recovery, and CloudWatch shows when that recovery happens.

Built by Harshit Singh. ChatGPT with Codex assisted with planning, implementation, tests and documentation. See the README for dependency credits.

[Open the demo](https://mwih2uqy0d.execute-api.ap-south-1.amazonaws.com/) · [Source](https://github.com/Harshit-0018/-blanket-run) · [Winter Hacks](https://www.wemakedevs.org/aws/winter)

## Recording plan · 2 minutes 40 seconds

Start a fresh sample drive as Coordinator. Open Dev in a new tab of the same profile. Match the drive labels. Place Coordinator on the left and Dev on the right. Prepare the Impact view for the closing shot. Hide account identifiers, session handles and codes throughout. Use a fresh drive for each take.

**Record the first 77 seconds in one take.** Start with the same West Gate trip visible in both windows. Keep the trip label and destination readable. Show the coordinator changing the destination, then let viewers see Dev’s screen update before touching it. Keep recording through acknowledgment, handover and the Impact refresh. Mask the code area during entry without cutting the recording. If the update needs a manual refresh, show it and describe it.

| Time | Show | Voiceover |
| --- | --- | --- |
| 0:00–0:16 | Show West Gate and Riverbend’s projected 42/30 alongside Dev’s original route. | “Dev is already on the road with 18 blankets. Riverbend has received 24 of the 30 it requested. If Dev goes there, 12 arrive beyond the request while another shelter waits.” |
| 0:16–0:37 | Show Cedar House, then confirm the reroute. | “Cedar House still needs 24 after its assigned pickups. It can accept all 18. The desk redirects the trip, and Riverbend’s remaining six go back on the request list.” |
| 0:37–0:58 | Show Dev receiving and acknowledging the change. | “Dev has to acknowledge the new destination. The old code expires. A connection update tells the volunteer’s tab to fetch the latest assignment.” |
| 0:58–1:17 | Enter the masked code, confirm and reload Impact. Show 42/120. | “Only the assigned volunteer can confirm this handover. Now we have two completed trips. Coverage has climbed from 20 to 35 percent. That’s 42 blankets received out of 120 requested.” |
| 1:17–1:32 | Switch to Jackets and back. Show the separate totals. | “The sample also has eight jackets waiting at Student Centre. They have their own requests, so no jacket can fill a blanket shortage.” |
| 1:32–1:55 | Run the board’s isolated race. Show both response codes. | “What if two volunteers claim the same pickup? Both requests reach the same conditional write in DynamoDB. One succeeds. The other gets a conflict and can choose another job.” |
| 1:55–2:25 | Show the architecture and the dated, redacted missed-pickup alert. | “API Gateway routes requests to Lambda in Mumbai. Holds expire after 15 minutes. Every five minutes EventBridge triggers a check for overdue pickups. Lambda verifies that the original reservation still matches before reopening it. In our December 19 rehearsal, CloudWatch counted one missed pickup. Amazon SNS delivered the alert to our inbox.” |
| 2:25–2:40 | Close on the shelter breakdown in Impact. | “These are fictional records. What matters for a campus desk is knowing who has a pickup, what actually arrived and where to send the next load.” |

If a demonstration differs from the rehearsal, describe the visible result. Show the live update indicator before mentioning WebSockets. Label the email as rehearsal evidence. Hide account IDs, ARNs, email addresses and links. The drive uses fictional data. We verified the SQS destination settings and skipped the failure test.

## First-time user check

Give each tester a new sample and the task “Help Dev deliver all 18 blankets where they can be used, then tell me how many arrived across the drive.” Avoid coaching. Record completion, elapsed time, first hesitation and whether they distinguish assigned from delivered. Ask volunteers for permission before quoting them. Report the actual number of participants and results.

## Before submitting

- Check event registration and AWS Builder Center student verification.
- Open the repository, demo and video signed out. Verify audio, captions and readable screen text. Keep the recording under three minutes.
- Confirm the form contains the correct project, repository, write-up and video. Save the submission receipt.
