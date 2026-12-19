# Deploy Blanket Run in Mumbai

[Back to the project](../README.md) · [Source template](../template.yaml)

## Update the existing Mumbai stack from the console

1. Save the current working template for rollback. Choose **CloudFormation → Mumbai → blanket-run → Update stack → Create a change set**. Select **Replace current template → Upload a template file**. Upload the single YAML produced by `npm run console`. Do not upload the source template by itself.
2. Enter your own operations email in **EscalationEmail** or retain an existing recipient. A blank address skips the email subscription. Keep other settings and rollback enabled. Acknowledge IAM and the SAM transform if prompted. Name the change set **BlanketRun-Ops**.
3. From the allocation release expect additions for RecoveryQueue, RecoveryQueuePolicy, AsyncFailureCapture, RecoveryBacklogAlarm, DriveErrorAlarm and ApiFaultAlarm. OperationsEmail appears only with an address. Expect Drive, DriveRole, DriveCheckHolds and OperationsDashboard to update. The role gains trace publishing and permission to send to this queue. Stop if a table or API would be replaced, resources unexpectedly removed or a plan upgrade requested.
4. Execute once. Wait for **UPDATE_COMPLETE** in the latest operation. Confirm the SNS subscription from your inbox. Keep the address, stack identifiers and trace details out of public screenshots. No manual queue, trigger, IAM policy or tracing setup is required.
5. Open **Outputs → Board** in a new private window. Choose Sample drive → Coordinator → AWS Operations. Check region, round trip and sync. Run the claim test once. Expect one 200 and one 409 with unchanged inventory. This isolated trial should not trigger the missed pickup alarm.
6. In CloudWatch select the operations dashboard for the last hour. Check Lambda errors, HTTP 5xx, queue depth and delivery failures. Sparse metrics may show no samples. Open X-Ray traces after a few normal requests and allow for sampling. Check the rule target and Lambda asynchronous destination both point to the recovery queue. No need to induce a failure.
7. Optional recovery check in a separate practice drive: list a pickup, claim it and leave it for 15 minutes. The UI may show availability before the next five-minute sweep persists it. Check the reopened count before reclaiming. Check alarm history. Emails fire on transition into ALARM and require a confirmed recipient.
8. If the queue alarm fires, inspect the message privately in SQS, compare the timestamp with the EventBridge and Lambda logs and check that later sweeps succeeded. Do not blindly replay or purge messages. The queue retains failures for four days. A failed Lambda asynchronous invocation includes the invocation record. EventBridge delivery failures instead include the event and delivery metadata.

The update uses standard metrics on the existing dashboard, three more alarms, sampled Lambda tracing and an encrypted standard queue. It adds no always-running worker, new polling in the browser, detailed API metrics or SMS. Check plan eligibility and remaining credits. Budgets send alerts and do not cap use. Keep the prior package until verification is complete.

## Deploy a new stack from the AWS console

1. Build from this checkout with Node 24. Run `npm ci`, `npm test`, then `npm run console`. The last command builds the frontend, embeds the compressed assets and CommonJS handler, then tests the packaged handler against Dynalite.
2. Check AWS plan, credit coverage and billing alerts. In Mumbai (ap-south-1), open CloudFormation → Create stack → With new resources. Choose an existing template and upload **dist/BlanketRun-Mumbai.yaml**. The source template.yaml alone needs local packaging. The console stages uploads in S3.
3. Use the existing blanket-run stack’s **Update stack** option to keep its URL, or create a separate stack for a new URL. There are no role password parameters. Anyone with the link can act as Coordinator, Mira or Dev.
4. Review the permissions and resources. The stack creates a public HTTP API, Lambda, execution role, seven-day log group and three on-demand DynamoDB tables. Lambda can access only Sessions. Bundles and JudgeBundles remain untouched for compatibility. The new table uses a workspace partition, an item sort key and 24-hour expiry via expiresAt in epoch seconds. API Gateway targets 10 requests per second with burst 20. Throttling is not a spending limit. Acknowledge IAM creation and the SAM transform if prompted, then submit. If you already have the stack, update its template instead.
5. Wait for CREATE_COMPLETE or UPDATE_COMPLETE. In Outputs, open Board. Select Empty drive first. Use a separate tab per role in the same browser profile and follow the [local walkthrough](../README.md#run-locally). Check TableName and FunctionName against DynamoDB and Lambda. Record the successful claim, conflict and final item. Run high-volume races locally only.
6. If creation fails, inspect the first substantive CREATE_FAILED event. Keep stack IDs, account details and codes out of screenshots. After judging, delete the stack only when you no longer need the drive records. Review the S3 template object separately. Do not delete a shared bucket.

## Alternative deployment with AWS SAM CLI

Use a signed-in shell with Node 24, AWS SAM CLI and permission to deploy CloudFormation in ap-south-1. Check credit coverage and billing alerts first. Run `bash prepare.sh` from the repository root. It stages api.mjs, assets.mjs and dist and uses the runtime AWS SDK. Review the change set. Confirm that the original Bundles resource is preserved and Lambda permissions point only to Sessions.

Open the Board output and repeat the walkthrough. Inspect the matching table item and Lambda invocation in CloudWatch. Record the actual results before claiming deployment. To tear down after judging run `sam delete --stack-name blanket-run --region ap-south-1` and review residual artifacts and logs. Deletion removes drive data.

## Verify the deployment

- Open Board in a signed-out window. Verify all three role buttons, refresh persistence and Switch role. No sign-in code is required.
- Create one fictional bundle and use two volunteer sessions to claim it. Verify one owner in the DynamoDB table. The trial panel uses a separate row named `demo-race`.
- Confirm pickup. Retrieve the seven digits privately from the desk. Check that a wrong code fails, then use the right one and refresh. The delivered item should have a delivery timestamp and no `handoffCode`.
- In CloudWatch, find the invocation for the stack's FunctionName. Record the public UI and the delivered item only. Hide identifiers, role codes and Lambda configuration.

## Monitor the demo

The CloudFormation package provisions a sparse DueHolds index and a five-minute EventBridge schedule. Claim expiry remains enforced at 15 minutes independently of that schedule. A sweep can reopen up to 25 overdue pickups per invocation and checks the original owner, claim time and reservation ID. Local runs use read-time expiry and exercise the sweep in tests.

The DashboardName output identifies the CloudWatch dashboard. Dispatch counts exclude isolated races. Infrastructure metrics include them. MissedPickups counts holds reopened by the sweep, so it excludes pickups reclaimed beforehand. The alarm publishes on entering ALARM state. The MissedPickupTopicArn output is an SNS topic with no recipients by default. Add and confirm a subscription only if you want notifications. Review ongoing scheduling, metrics, alarm, dashboard, index and notification charges before deploying. Delete the demo stack only after saving any records you need.

## Verify live dispatch

The stack provisions an API Gateway WebSocket stage and the Lambda permission to post connection updates. Subscriptions use a separate DynamoDB partition per drive and supply with a maximum two-hour TTL. Only ready and changed signals travel back over the socket. Role-specific records are fetched over HTTP. Connection minutes, messages and additional reads can incur charges.

After the update, check for **Live updates** in two tabs. Reroute West Gate and verify the Dev prompt appears without refreshing. Switch one tab to Jackets and confirm its totals stay independent. Disconnect WebSockets to check **Auto refresh**. Reconnect and verify current assignments. Use fictional data only.

Leave EscalationEmail empty to skip email. To enable it, enter an authorised operations address when deploying and confirm the SNS email. Test with a practice reservation left untouched for 15 minutes. Verify its board alert, then check the next scheduled sweep, CloudWatch MissedPickups metric and SNS delivery on transition into ALARM. The alarm aggregates the stack. Consecutive misses during one alarm do not send separate emails.

## Historical dashboard-only update (older package only)

Keep the original deployment package. Use a change set against the existing Mumbai stack with the Phase 3 package. Preserve the current EscalationEmail value. Expect only OperationsDashboard to change in place. Review any additional changes before execution. The dashboard opens on 24 hours and uses the selected time range for event totals. Choose a custom range around the rehearsal for older activity. A missing sample is not evidence of zero failures. The dashboard aggregates demo drives and does not count people served.
