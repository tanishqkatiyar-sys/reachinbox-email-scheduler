# Verification results (development workspace)

## Passed

- Installed all npm dependencies with the lockfile generated from the manifests.
- React/Vite production build succeeded; Express/worker TypeScript compilation succeeded.
- All five domain unit tests passed (lead deduplication, schedule timing/order, payload validation, rejected inputs and terminal outcomes).
- PostgreSQL schema migration ran successfully on a temporary PostgreSQL server.
- Using a temporary PostgreSQL server and real Redis 7.4.2:
  - Authenticated fixture API accepted a 1,000-recipient campaign.
  - Same idempotency key and request body returned the same campaign, while a changed body returned HTTP 409.
  - Unauthorized API calls and invalid origins were rejected; another tenant could not see the campaign or message.
  - Pagination and configured two-second initial schedule spacing were correct.
  - PostgreSQL outbox dispatched exactly 1,000 delayed jobs to real BullMQ.
  - Twenty-five concurrent Redis Lua admission requests allowed only the first permit; pacing, the hourly cap and next-hour deferral behaved as expected.
  - A delayed job remained available after closing/reopening the queue connection and was processed once despite a duplicate job ID.
  - The actual email worker detected a prefilled hourly cap, kept the email scheduled, moved the BullMQ job into the next hour, and marked a disconnected Slack notification as skipped without attempting SMTP.
  - Slack webhook encryption/decryption round-tripped.
- Integration fixtures were inserted into isolated disposable databases; there is no mock-login or fixture endpoint in the application.

## Not yet verified end-to-end

- Docker Desktop is not available in the development workspace. The supplied Compose configuration targets PostgreSQL 16, Redis 7.4, Elasticsearch 8; the database smoke tests used a temporary embedded PostgreSQL 19 server.
- The real Elasticsearch service, Google OAuth consent/callback, Ethereal SMTP acknowledgement and actual Slack webhook delivery require running infrastructure and the user's configured credentials. They are implemented but must be exercised using TEST-DEMO.md.
- A frontend production build passed, but the full React application has not been browser-tested with a real user OAuth session.
- The SMTP acceptance/crash ambiguity is handled conservatively: a possibly delivered message becomes uncertain and is not automatically resent. Review this outcome manually in Ethereal.
