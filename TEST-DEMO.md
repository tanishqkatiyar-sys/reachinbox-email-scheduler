# ReachInbox — Testing and Demonstration Guide

## 1. Overview

This document provides step-by-step instructions for testing and demonstrating the ReachInbox Full-Stack Email Scheduler.

The guide covers authentication, email scheduling, CSV import, rate limiting, persistent job recovery, duplicate prevention, Elasticsearch search, Slack notifications, and queue monitoring.

All email delivery tests use Ethereal Email, which captures test messages without delivering them to real recipient inboxes.

---

## 2. Start the Application

### Start Infrastructure

Ensure Docker Desktop is running.

From the project root, execute:

```bash
docker compose up -d
docker compose ps
```

Required infrastructure:

| Service | Port |
|---|---:|
| PostgreSQL | 5433 |
| Redis | 6379 |
| Elasticsearch | 9200 |

Ensure `backend/.env` is configured according to the README.

### Terminal 1 — Backend API

```bash
npm run dev -w backend
```

### Terminal 2 — Email Worker

```bash
npm run worker:dev -w backend
```

### Terminal 3 — Frontend

```bash
npm run dev -w frontend
```

### Application URLs

| Service | URL |
|---|---|
| Frontend | http://localhost:5173 |
| Backend API | http://localhost:4000 |
| Health API | http://localhost:5173/api/health |
| Bull Board | http://localhost:5173/admin/queues |
| Elasticsearch | http://localhost:9200 |

Keep all three terminals and Docker services running during testing.

---

## 3. Test 1 — Google OAuth Authentication

### Steps

1. Open http://localhost:5173.
2. Click the Google sign-in button.
3. Select an authorized Google account.
4. Complete authentication.
5. Open the dashboard and workspace settings.

### Expected Result

- User successfully signs in.
- Google profile information is displayed.
- Scheduled and sent email dashboards are accessible.
- Google account status appears as Connected.

---

## 4. Test 2 — Individual Email Scheduling

Open **Compose new email**.

### Test Data

| Field | Value |
|---|---|
| Sender | Outreach 1 |
| Recipient | test@example.com |
| Subject | Test Email Scheduler |
| Body | Hello, this is my first scheduled email. |
| Start time | Current time + 1 minute |
| Sending delay | 5 seconds |
| Hourly limit | 20 |

### Steps

1. Enter the test data.
2. Schedule the email.
3. Open the Scheduled Emails dashboard.
4. Wait until the scheduled execution time.
5. Open the Sent Emails dashboard.
6. Open the email details and Ethereal preview.

### Expected Result

- Email appears in the scheduled dashboard.
- Worker processes the email at or after its scheduled time.
- Status changes from Scheduled to Sending and then Sent.
- Ethereal preview displays the captured message.

---

## 5. Test 3 — Bulk Email Scheduling

### Test Data

```text
test1@example.com
test2@example.com
test3@example.com
test4@example.com
test5@example.com
```

| Field | Value |
|---|---|
| Sender | Outreach 1 |
| Subject | Bulk Email Scheduling Test |
| Body | This is a test of bulk email scheduling. |
| Start time | Current time + 1 minute |
| Sending delay | 10 seconds |
| Hourly limit | 20 |

### Steps

1. Open the compose window.
2. Enter all five recipients.
3. Configure the scheduling parameters.
4. Schedule the campaign.
5. Monitor the scheduled and sent email dashboards.

### Expected Result

- Five email records are created.
- Emails are processed with the configured minimum spacing.
- Delivery status is updated for each recipient.
- All eligible emails are processed successfully under normal SMTP conditions.

---

## 6. Test 4 — CSV Recipient Import

Use the `sample-leads.csv` file available in the project root or create a CSV file containing:

```csv
email
csv1@example.com
csv2@example.com
csv3@example.com
csv4@example.com
csv5@example.com
```

### Test Data

| Field | Value |
|---|---|
| Sender | Outreach 1 |
| Subject | CSV Upload Test |
| Body | Testing CSV recipient import and automatic scheduling. |
| Start time | Current time + 1 minute |
| Sending delay | 5 seconds |
| Hourly limit | 20 |

### Steps

1. Open Compose new email.
2. Upload the CSV file.
3. Verify the imported recipients.
4. Enter the subject and message.
5. Configure the scheduling parameters.
6. Schedule the campaign.

### Expected Result

- CSV recipients are imported successfully.
- Valid recipients are accepted.
- Email jobs are created for the imported recipients.
- Delivery outcomes are visible in the dashboard.

---

## 7. Test 5 — Recipient Deduplication

### Test Data

```text
duplicate@example.com
duplicate@example.com
DUPLICATE@example.com
```

### Steps

1. Open the compose window.
2. Enter the duplicate recipient addresses.
3. Enter a subject and message.
4. Schedule the email.

### Expected Result

- Duplicate addresses are removed using case-insensitive comparison.
- Only one unique recipient is scheduled.
- Duplicate recipient entries do not create multiple email jobs.

---

## 8. Test 6 — Input Validation

Test the application using invalid scheduling inputs.

| Input | Expected Behavior |
|---|---|
| Invalid email address | Request rejected |
| Missing recipient | Validation error |
| Missing required subject | Validation error |
| Invalid scheduling timestamp | Request rejected |
| Delay below allowed minimum | Request rejected |
| Invalid hourly limit | Request rejected |
| Injection characters in restricted fields | Request rejected |

Invalid requests should not create valid scheduled email jobs.

Automated validation tests are available in the backend test suite.

---

## 9. Test 7 — Hourly Rate Limiting

### Test Data

```text
rate1@example.com
rate2@example.com
rate3@example.com
rate4@example.com
rate5@example.com
```

| Field | Value |
|---|---|
| Sender | Outreach 2 |
| Subject | Hourly Rate Limit Test |
| Body | Testing hourly rate limiting. |
| Start time | Current time + 1 minute |
| Sending delay | 10 seconds |
| Hourly limit | 2 |

### Steps

1. Schedule the five recipients.
2. Open the Scheduled Emails dashboard.
3. Monitor email delivery.
4. Open Queue Monitor.
5. Observe the rate-limit events and deferred jobs.

### Expected Result

- The sender respects the configured hourly limit.
- Remaining emails are automatically deferred.
- Deferred emails remain scheduled instead of being marked as failed.
- Processing resumes during subsequent eligible hourly windows.

### Example

Assuming a fresh hourly window with no previously consumed permits:

| Hourly Window | Eligible Email Attempts |
|---|---:|
| First window | 2 |
| Second window | 2 |
| Third window | 1 |

The application uses fixed UTC hourly windows. In Indian Standard Time, these boundaries occur at 30 minutes past each hour.

Previously consumed permits and stricter sender limits can affect the number of emails processed in the current window.

---

## 10. Test 8 — Multiple SMTP Senders

### Steps

1. Schedule an email using Outreach 1.
2. Schedule another email using Outreach 2.
3. Configure similar execution times.
4. Monitor both email records.
5. Open their Ethereal previews after successful processing.

### Expected Result

- Both sender accounts process eligible emails.
- Each physical sender has independent rate-limit tracking.
- Different senders can process jobs concurrently.
- The correct sender appears in each captured email.

---

## 11. Test 9 — Restart Recovery

### Test Data

| Field | Value |
|---|---|
| Recipient | restarttest@example.com |
| Subject | Server Restart Recovery Test |
| Body | Testing email delivery after restarting the backend. |
| Start time | Current time + 3 minutes |
| Sending delay | 5 seconds |
| Hourly limit | 20 |

### Steps

1. Schedule the email.
2. Verify that it appears in Scheduled Emails.
3. Stop the backend API and email worker using Ctrl+C before the email begins sending.
4. Keep PostgreSQL, Redis and Elasticsearch running.
5. Restart the backend API:

```bash
npm run dev -w backend
```

6. Restart the email worker:

```bash
npm run worker:dev -w backend
```

7. Refresh the application.
8. Verify that the scheduled email still exists.
9. Wait until the email becomes eligible for processing.
10. Check its delivery status and Ethereal preview.

### Expected Result

- Email records remain stored in PostgreSQL.
- Persistent delayed jobs survive the application restart.
- The worker resumes processing eligible jobs.
- Rate-limited jobs may be deferred until the next eligible window.
- The recovered job is not duplicated during queue dispatch.

Avoid interrupting an active SMTP attempt unless specifically testing uncertain delivery handling.

---

## 12. Test 10 — API Idempotency

### Endpoint

```http
POST /api/emails/schedule
```

### Required Headers

```http
Content-Type: application/json
Idempotency-Key: UNIQUE_TEST_KEY
Origin: http://localhost:5173
```

An authenticated user session is required.

### Request Body

```json
{
  "senderId": "sender-1",
  "recipients": [
    "idempotency@example.com"
  ],
  "subject": "API Idempotency Test",
  "body": "Testing duplicate API request prevention.",
  "startAt": "2027-01-01T10:00:00.000Z",
  "delaySeconds": 5,
  "hourlyLimit": 20
}
```

Replace the sender ID with a configured sender ID and use a valid future UTC timestamp.

### Steps

1. Send the scheduling request with a unique idempotency key.
2. Record the returned campaign ID.
3. Repeat the identical request using the same idempotency key.
4. Compare both responses.

### Expected First Response

```json
{
  "campaignId": "generated-campaign-id",
  "count": 1,
  "replayed": false
}
```

HTTP status: 202 Accepted.

### Expected Repeated Response

```json
{
  "campaignId": "generated-campaign-id",
  "count": 1,
  "replayed": true
}
```

HTTP status: 200 OK.

Both responses should contain the same campaign ID. A duplicate campaign should not be created.

Do not include actual authentication cookies or credentials in testing documentation.

---

## 13. Test 11 — Elasticsearch Search

### Dashboard Search

1. Open Scheduled Emails or Sent Emails.
2. Search for `CSV`.
3. Search using a recipient email address.
4. Search using a word from an email message.
5. Verify the matching results.

### Cluster Health

Open:

```text
http://localhost:9200/_cluster/health?pretty
```

### Available Indices

```text
http://localhost:9200/_cat/indices?v
```

### Search Indexed Emails

```text
http://localhost:9200/reachinbox-emails-v1/_search?q=subject:CSV&pretty
```

### Expected Result

- Elasticsearch is accessible.
- Email records are indexed.
- Search returns relevant matching records.
- Search results respect the authenticated user's access.
- Newly updated records appear after indexing completes.

Elasticsearch indexing is eventually consistent, so recent changes may require a short synchronization delay.

---

## 14. Test 12 — Bull Board and Queue Monitoring

### Steps

1. Sign in using an authorized administrator account.
2. Open Settings.
3. Click Open Bull Board.
4. Inspect the available queue states.
5. Schedule additional test emails.
6. Observe changes in queue activity.

### Bull Board URL

```text
http://localhost:5173/admin/queues
```

### Queue States

- Waiting
- Active
- Delayed
- Completed
- Failed
- Paused

### Expected Result

- Authorized administrators can access Bull Board.
- Scheduled and delayed jobs are visible.
- Queue states update as workers process jobs.
- Completed and failed queue jobs can be inspected.

The application Queue Monitor also displays email statistics, worker activity, rate-limit events and Slack notification status.

---

## 15. Test 13 — Slack OAuth Integration

### Steps

1. Open Workspace Settings.
2. Click Connect Slack.
3. Select the configured Slack workspace.
4. Select a notification channel.
5. Authorize the application.
6. Return to Workspace Settings.

### Expected Result

- Slack status changes to Connected.
- The selected workspace and channel are displayed.
- Reconnect and Disconnect options become available.
- Google authentication remains active.

---

## 16. Test 14 — Slack Rate-Limit Notifications

### Test Data

```text
slack1@example.com
slack2@example.com
slack3@example.com
```

| Field | Value |
|---|---|
| Sender | Outreach 2 |
| Subject | Slack Notification Test |
| Body | Testing Slack rate-limit notifications. |
| Start time | Current time + 1 minute |
| Sending delay | 5 seconds |
| Hourly limit | 2 |

### Steps

1. Ensure Slack is connected.
2. Schedule the test campaign.
3. Wait for the sender to reach its hourly limit.
4. Open the connected Slack channel.
5. Open Queue Monitor.

### Expected Result

- The hourly limit is enforced.
- Remaining jobs are automatically deferred.
- A Slack notification is delivered to the configured channel.
- The notification includes the sender, hourly limit and deferral time.

### Example Notification

```text
ReachInbox scheduler: sender reached its hourly limit
of 2 sends. Remaining jobs are deferred until the
next eligible hourly window.
```

The actual notification includes the sender address and UTC deferral timestamp.

---

## 17. Test 15 — Slack Disconnect and Reconnect

### Steps

1. Open Workspace Settings.
2. Click Disconnect under Slack notifications.
3. Verify that the status changes to Not connected.
4. Refresh the application.
5. Click Connect Slack.
6. Authorize the workspace and channel again.
7. Verify the Connected status.
8. Schedule another campaign that triggers a new hourly rate-limit event.
9. Check the connected Slack channel.

### Expected Result

- Slack disconnects successfully.
- Previous workspace and channel information is removed from the interface.
- Google authentication remains unaffected.
- Administrator access remains available.
- Slack reconnects successfully.
- Future rate-limit notifications are delivered to the connected channel.

---

## 18. Test 16 — Uncertain SMTP Outcome Handling

SMTP delivery and database status updates are separate operations. An interruption during an active delivery attempt can leave the SMTP outcome unknown.

### Expected Application Behavior

- The application identifies an ambiguous delivery attempt.
- The email is marked as Uncertain.
- The email is not incorrectly marked as successfully sent.
- Automatic resending is prevented to reduce duplicate-delivery risk.
- The outcome remains visible in delivery history.

### Example Application Message

```text
SMTP outcome unknown after interruption;
automatic duplicate prevention applied.
```

This behavior was observed during local testing.

An uncertain status does not establish whether SMTP accepted or rejected the email. Manual reconciliation is required before retrying.

---

## 19. Test 17 — SMTP Connectivity

### Windows PowerShell Command

```powershell
Test-NetConnection smtp.ethereal.email -Port 587
```

### Expected Output

```text
TcpTestSucceeded : True
```

This verifies TCP connectivity to the SMTP server.

To verify SMTP authentication and message acceptance, schedule a fresh test email and open its Ethereal preview after successful processing.

---

## 20. Automated Unit Tests

Run:

```bash
npm test -w backend
```

The unit tests cover:

- Case-insensitive recipient deduplication.
- Initial scheduling order and spacing.
- Scheduling payload validation.
- Invalid recipient and restricted field rejection.
- Terminal and in-progress email state handling.

### Expected Result

```text
Tests: 5
Passed: 5
Failed: 0
```

---

## 21. Infrastructure Smoke Tests

Run:

```bash
npm run test:infra -w backend
```

### Expected Output

```text
PostgreSQL, Redis, Elasticsearch available; schema exists.

Atomic limiter: concurrent admissions, minimum spacing,
hourly cap and deferral verified.

Delayed BullMQ job survived producer restart
and was processed once.
```

These tests verify infrastructure connectivity, atomic rate limiting, persistent delayed jobs and producer restart recovery.

---

## 22. TypeScript Validation and Production Builds

### Backend TypeScript Validation

```bash
npm run typecheck -w backend
```

### Backend Production Build

```bash
npm run build -w backend
```

### Frontend Production Build

```bash
npm run build -w frontend
```

### Expected Result

- No TypeScript validation errors.
- Backend compilation completes successfully.
- Frontend production assets are generated in the dist directory.

---

## 23. Five-Minute Demonstration Plan

Prepare previously completed test emails, deferred jobs, Slack notifications and terminal test results before recording.

| Duration | Demonstration |
|---|---|
| 0:00–0:25 | Project introduction and technology stack |
| 0:25–0:45 | Google authentication and dashboard |
| 0:45–1:20 | Email composition and CSV recipient import |
| 1:20–1:50 | Scheduled emails, sent emails and Ethereal preview |
| 1:50–2:25 | Hourly rate limiting and automatic deferral |
| 2:25–2:55 | Bull Board and Queue Monitor |
| 2:55–3:20 | Elasticsearch email search |
| 3:20–3:50 | Slack integration and notification delivery |
| 3:50–4:20 | Restart persistence and duplicate prevention |
| 4:20–4:45 | Automated test and build results |
| 4:45–5:00 | Project conclusion |

Use existing test evidence for scenarios that require longer execution times, such as hourly rate limiting and delayed-job recovery.

Do not expose environment variables, OAuth secrets, SMTP passwords, session cookies or private webhook URLs during the demonstration.

---

## 24. Final Verification Commands

Execute the following commands from the project root:

```bash
npm test -w backend
npm run test:infra -w backend
npm run typecheck -w backend
npm run build -w backend
npm run build -w frontend
```

All commands should complete successfully.

Recorded test results are available in `TEST-RESULTS.md`.

---

## 25. Conclusion

This guide demonstrates the core functionality of the ReachInbox Full-Stack Email Scheduler, including persistent scheduling, concurrent processing, distributed rate limiting, duplicate prevention, restart recovery, authentication, Elasticsearch search, Slack notifications and queue monitoring.

The tests are designed for a local development environment using Ethereal SMTP and Docker-based infrastructure.

---

**Developer:** Tanishq Katiyar

**Last updated:** December 11, 2026