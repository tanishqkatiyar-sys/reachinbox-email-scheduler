# Test plan and 5-minute demo recording checklist

## Automated tests

From the root after installing dependencies:

```powershell
npm run typecheck
npm run build
npm test
```

The unit tests verify deduplication, initial schedule spacing and ordering, API payload validation and terminal idempotency semantics.

After copying backend/.env.example, configuring credentials, running `docker compose up -d` and `npm run db:init`, run:

```powershell
npm run test:infra
```

This smoke test checks PostgreSQL, Redis and Elasticsearch connectivity, verifies atomic Redis rate permits under concurrent calls, and creates a temporary BullMQ queue to confirm delayed-job persistence and stable job-ID deduplication across producer restart. It does not send an email or connect to Slack; it cleans up its test jobs/keys. 

## Manual verification

- Google login: Sign in using the real test-user account; check displayed name/email/avatar. Log out and try accessing /api/emails; it should reject unauthenticated requests.
- Compose: Upload sample-leads.csv. Confirm three unique addresses, add subject and body, choose the start time 1–2 minutes into the future, delay 2s, hourly limit 10 or greater. Schedule. Confirm three scheduled rows and future times.
- Restart scenario: While scheduled rows are still pending, stop the API and worker (Ctrl+C). Keep PostgreSQL and Redis containers running. Restart the API and worker. The jobs should still appear and complete at their due times.
- Delivery: Open sent rows and click the Ethereal preview URL. Verify recipient, subject, body. Confirm no duplicate sent rows. Repeat with second SMTP sender.
- Search: After indexing, search scheduled and sent messages by subject or recipient. Verify result counts, clear search and test empty state.
- Live Bull Board: Add your Google email to ADMIN_EMAILS, restart API, log in and open Queue monitor → Bull Board. Verify delayed/completed jobs.
- Slack: In Settings use real Connect Slack OAuth, select a permitted test channel. Choose a sender that has not already reached a cap during this hour. Schedule at least three test emails with hourly limit 1 and spacing 2s, choose an immediate upcoming time. Verify actual Slack rate warning and remaining jobs deferred to the next hour. The cap is sender-global during a UTC hour; if already used, wait for the next hour or use a fresh second test sender. Disconnect and confirm new events skip notifications, reconnect and verify future cap hits notify. Do not reset real Redis counters solely to manipulate a demo.
- Load handling: Upload a generated 1,000-line list of reserved example.com addresses and schedule for a far-future date (so the test does not actually send 1,000 messages). Check row count and queue lengths; use a dedicated test database for this. Do not delete a persistent volume that contains your real demo data.

## Recording plan (max 5 minutes)

1. 0:00–0:45 Google login, dashboard profile and sidebar.
2. 0:45–1:30 Compose/upload, set start time and limit, schedule.
3. 1:30–2:15 Show scheduled rows, stop/start backend & worker, confirm pending jobs survive.
4. 2:15–3:10 Show sent history, Ethereal preview, Elasticsearch search and Bull Board.
5. 3:10–4:20 Real Slack authorization (do not record secrets), cap hit, live Slack message, remaining jobs deferred.
6. 4:20–5:00 Explain concurrency (different senders), per-sender rate limiting, Redis AOF and database idempotency; acknowledge ambiguous SMTP crash-window trade-off.

Do not record sensitive environment credentials, session cookies, or actual lead lists.
