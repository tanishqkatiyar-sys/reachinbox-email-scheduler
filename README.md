# ReachInbox — Full-stack Email Job Scheduler

A full-stack email scheduling application developed for the ReachInbox Software Development Intern hiring assignment. React + TypeScript dashboard, Express + TypeScript APIs, BullMQ delayed jobs, Redis, PostgreSQL, Ethereal test SMTP, Elasticsearch and Slack OAuth.

**Developer:** Tanishq Katiyar  
**Repository:** [ADD_GITHUB_REPOSITORY_URL]  
**Demo video:** [ADD_DEMO_VIDEO_URL]

Emails are captured by Ethereal test SMTP; no real recipient inbox receives them.

## Features

- Google OAuth login and authenticated email scheduling API
- CSV recipient import and duplicate prevention
- Persistent BullMQ delayed jobs with Redis and PostgreSQL
- Concurrent workers, per-sender pacing and hourly rate limits
- Scheduled and sent email dashboards, Elasticsearch search and Bull Board
- Slack OAuth integration for rate-limit notifications

## 1. Prerequisites

Install:

| Software | Purpose |
|---|---|
| Node.js 22 LTS or newer, npm | Frontend, API and worker |
| Docker Desktop (WSL2 on Windows) or Docker Engine + Compose v2 | PostgreSQL, Redis, Elasticsearch |
| Git | Private repository for submission |
| Google Cloud account/project | Real Google OAuth client |
| Ethereal Email test accounts | SMTP credentials (two or more) |
| Slack app and test workspace | Real notifications via incoming webhooks |
| Public HTTPS URL for Slack integration | Authorized OAuth callbacks; use your own trusted HTTPS reverse proxy/tunnel for testing |

This is a Node.js project: **do not use pip**. requirements.txt is a human-readable list. package.json and package-lock.json contain actual dependency versions.

## 2. Run locally (Windows PowerShell)

Clone the repository using your GitHub repository URL, open `reachinbox-email-scheduler` in VS Code, and start Docker Desktop. Prefer a folder path without `&` to avoid Windows npm command-shim issues.

```powershell
node -v
npm -v
docker --version
docker compose version
npm ci
docker compose up -d
docker compose ps
if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
```

The local PostgreSQL host port is 5433 (container port 5432). Ensure docker-compose.yml and backend/.env.example match this configuration. Wait until PostgreSQL, Redis and Elasticsearch are healthy. Docker uses named persistent volumes and loopback-published ports. Elasticsearch may take a minute to start; allocate at least 4 GB to Docker Desktop. If Elasticsearch exits complaining about virtual memory on Linux, follow Docker/Elastic's vm.max_map_count setup instructions for your host. Nothing in this repository requires Docker to run the Node processes themselves.

Generate two independent random application secrets, one for cookie sessions and one for Slack webhook encryption:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Generate two distinct Ethereal test accounts:

```powershell
npm run ethereal:accounts
```

Copy the printed ETHEREAL_SENDERS line into backend/.env. The command contacts Ethereal to provision fake SMTP accounts and prints sensitive test credentials only to your terminal. If the service is temporarily unavailable, create two accounts manually at https://ethereal.email/create and populate the JSON with their usernames and passwords. Sender IDs must be unique and stable. The username and From address must match.

## 3. What you must edit

Edit **backend/.env**, not backend/.env.example. The template is tracked; your real .env is ignored by Git.

| Name | What to put |
|---|---|
| SESSION_SECRET | First generated 64-character hex string |
| ENCRYPTION_KEY | Second generated 64-character hex string; do not rotate casually or stored Slack webhooks become unreadable |
| GOOGLE_CLIENT_ID | Google Cloud web application OAuth client ID |
| GOOGLE_CLIENT_SECRET | Google Cloud OAuth client secret |
| GOOGLE_REDIRECT_URI | http://localhost:5173/api/auth/google/callback for local dev |
| ETHEREAL_SENDERS | JSON array from the account generator; use at least 2 accounts |
| ADMIN_EMAILS | Your Google account email; comma-separate other authorized demo administrators if needed |
| SLACK_CLIENT_ID / SLACK_CLIENT_SECRET | Slack app credentials (required to demo Slack, otherwise optional) |
| SLACK_REDIRECT_URI | Exact Slack app redirect URL; use HTTPS for the integrated demo |
| APP_ORIGIN | http://localhost:5173 locally; HTTPS public app origin for full OAuth demo |
| WORKER_CONCURRENCY | Number of simultaneous jobs per worker, default 5 |
| MIN_SEND_DELAY_SECONDS | Global sender minimum spacing, default 2 seconds |
| MAX_EMAILS_PER_HOUR | Upper bound per physical sender per UTC hour, default 200 |
| DATABASE_URL / REDIS_URL / ELASTICSEARCH_URL | PostgreSQL: `postgresql://scheduler:scheduler_dev@127.0.0.1:5433/scheduler`; Redis: `redis://localhost:6379`; Elasticsearch: `http://localhost:9200` |
| OUTBOX_POLL_MS | DB outbox dispatch/retry interval, default 1000 milliseconds |

Sample (values are placeholders, not usable credentials):

```dotenv
ETHEREAL_SENDERS=[{"id":"sender-1","email":"FIRST_USERNAME","user":"FIRST_USERNAME","pass":"FIRST_PASSWORD","name":"Outreach 1"},{"id":"sender-2","email":"SECOND_USERNAME","user":"SECOND_USERNAME","pass":"SECOND_PASSWORD","name":"Outreach 2"}]
```

Never commit .env or paste real OAuth/SMTP secrets into screenshots, frontend source, or a demo video. The backend serves sender email and name only, never their SMTP credentials or Slack webhook URL.

### Google OAuth configuration

1. Visit https://console.cloud.google.com/ and create/select a project.
2. In Google Auth Platform (or OAuth consent screen), configure Branding, Audience and the application's test-user list as needed. Add your Google email if using testing mode.
3. Create an OAuth client of type **Web application**.
4. Add the authorized origin `http://localhost:5173` and authorized redirect URI exactly `http://localhost:5173/api/auth/google/callback`.
5. Put the client ID and client secret in backend/.env. The backend uses the real authorization-code flow, validates the returned identity token's audience and verified email, and creates a server-side PostgreSQL session. No mock login or development bypass exists.
6. For the public HTTPS demo, also register the public HTTPS origin and its callback URL, then update APP_ORIGIN and GOOGLE_REDIRECT_URI.

Google official guide: https://developers.google.com/identity/protocols/oauth2/web-server

### Slack OAuth configuration (required for assignment)

1. Create an app at https://api.slack.com/apps in your own Slack workspace. Choose **From scratch** (or use an existing app you control).
2. Turn on incoming webhooks. In **OAuth & Permissions**, add the bot scope `incoming-webhook`.
3. Register the exact callback URL, for example `https://YOUR-HTTPS-APP-DOMAIN/api/auth/slack/callback`. Prefer a trusted HTTPS URL over a localhost callback.
4. Copy **Client ID** and **Client Secret** from Basic Information → App Credentials into backend/.env.
5. To run the entire app via that HTTPS URL, first build it and serve the production React bundle from Express (see section 5). Configure your HTTPS reverse proxy/tunnel to forward to port 4000. Set APP_ORIGIN, GOOGLE_REDIRECT_URI and SLACK_REDIRECT_URI using that same HTTPS domain. Configure your reverse proxy to terminate HTTPS and send X-Forwarded-Proto: https; use the trusted proxy setting in server.ts only for your controlled proxy.
6. Sign in through Google on the HTTPS app domain. Open Settings → **Connect Slack**, authorize the app and select your test channel. The callback exchanges the code and persists an AES-256-GCM encrypted incoming webhook tied to the signed-in user. No token/webhook is exposed to the frontend.
7. Schedule a campaign with an hourly limit of 1 (or 2) and at least 3 example recipients. When the cap is reached, the worker records a unique sender/hour event and an independent notification dispatcher sends an actual HTTPS POST to Slack. Verify the channel message and Queue monitor.
8. Disconnect removes the stored webhook immediately; future notifications are skipped. Reconnect authorizes a new webhook and future hits notify without a redeploy. A skipped event can be rearmed upon a new cap hit in the same hour after connecting.

Slack official guides: https://docs.slack.dev/authentication/installing-with-oauth/ and https://docs.slack.dev/messaging/sending-messages-using-incoming-webhooks/

No hardcoded Slack connection or simulated notification is used. Workspace admins may require app approval.

## 4. Start development

From the root, after editing .env and ensuring Docker services are healthy:

```powershell
npm run db:init
npm run dev
```

Open **http://localhost:5173**. Click Login with Google.

The root dev command starts three separate processes. To run them individually, use three terminals:

```powershell
npm run dev -w backend
npm run worker:dev -w backend
npm run dev -w frontend
```

- Vite frontend: http://localhost:5173
- Express API: http://localhost:4000
- Health via frontend proxy: http://localhost:5173/api/health
- Live Bull Board: http://localhost:5173/admin/queues (Google login + ADMIN_EMAILS required)

If you change the API port, update the Vite proxy in frontend/vite.config.ts. Do not mix localhost and 127.0.0.1 during Google login; cookies and registered redirects must use the same hostname.

Stop the app with Ctrl+C. Docker volumes preserve PostgreSQL/Redis data:

```powershell
docker compose stop
docker compose start
```

Do not run `docker compose down -v` unless you deliberately want to destroy all saved databases and queue data.

## 5. Build / production-style run

```powershell
npm run typecheck -w backend
npm run build -w backend
npm run build -w frontend
npm test -w backend
npm run test:infra -w backend
```

For a real HTTPS demo, put NODE_ENV=production in backend/.env, set APP_ORIGIN to the HTTPS URL, and adjust both exact OAuth redirect URIs. Configure your reverse proxy/tunnel to forward to localhost:4000. Run API and worker in two terminals:

```powershell
npm start
npm run worker
```

Express serves the built frontend and its API from the same origin; only the worker needs to run continuously in the background for scheduled delivery. For real production deployment, use authenticated TLS-enabled PostgreSQL/Redis/Elasticsearch, secret management, monitoring, backups, managed process supervision, and a properly restricted network. Docker Compose here is development infrastructure, not a hardened public service.

## 6. Architecture

```
React dashboard ── HTTP ── Express API
                                │
                                ▼
                         PostgreSQL (source of truth)
                   campaigns / emails / users / rate events
                                │
               transactional outbox: pending DB records
                                │
                                ▼
                         BullMQ delayed queue
                          Redis durable AOF
                                │
                                ▼
                       Concurrent BullMQ workers
                    PostgreSQL sender advisory lock
                     + atomic Redis Lua rate permit
                     ├─ Ethereal SMTP (fake delivery)
                     ├─ Update PostgreSQL status
                     └─ Persistent Slack rate event → actual webhook POST

               PostgreSQL revision outbox → Elasticsearch index
                     Search API → Elasticsearch → current DB rows
```

### Scheduler and persistence

- POST /api/emails/schedule validates the tenant, sender, unique recipients, start time, delay, hourly limit and Idempotency-Key.
- Within one PostgreSQL transaction, insert a campaign and one email row per unique recipient with initial scheduled_at = startAt + recipient position × delay.
- A separate outbox loop dispatches committed scheduled records to BullMQ with stable IDs `mail-<email UUID>`. It marks the records queued only after Redis succeeds. If the process crashes between insertion and dispatch, the worker finds pending DB records on its next run. A reconciliation loop repairs missing queue jobs.
- **No cron jobs**: BullMQ manages due times via delayed jobs. Background loops only synchronize committed DB outbox records, repair missing jobs, index changed records or deliver notifications; they do not calculate due times by scanning and sending emails.
- Redis append-only persistence and PostgreSQL volumes preserve state on process restart. If a job is overdue while workers are stopped, it runs as soon as a worker resumes, subject to throttling. Future jobs keep their next scheduled time.
- A unique (user_id, idempotency_key) campaign plus stable BullMQ job IDs prevent duplicate creation from API retries; a reused key with changed payload returns HTTP 409.
- A database sending claim is recorded before SMTP, terminal states never deliver again, and each SMTP attempt uses a deterministic Message-ID. A confirmed temporary SMTP rejection may safely retry; uncertain results are not automatically retried. SMTP has no transactional idempotency guarantee. A process failure after remote acceptance but before writing 'sent' creates an uncertain outcome instead of risking a duplicate. Inspect Ethereal and reconcile manually. Do not claim mathematically guaranteed exactly-once SMTP.

### Concurrency, spacing and hourly rate limit

- Worker concurrency configured in WORKER_CONCURRENCY (default 5 per process). Different senders may work in parallel. A PostgreSQL advisory lock serializes actual SMTP attempts for each physical sender across worker instances, even between tenants.
- The rate limiter is a single atomic Redis Lua script using Redis TIME. Keys are scoped to the hashed physical SMTP username. The hourly bucket is a fixed UTC hour. Count *reserved attempts* conservatively, including failures, and honor the strictest cap encountered during the current window, bounded by MAX_EMAILS_PER_HOUR. This is not a sliding 60-minute bucket.
- Default minimum delay **2 seconds between one sender's completed SMTP attempt and the next allowed attempt**. A campaign can request more. Redis records permission time before SMTP and completion time afterwards. This conservatively includes the sender lock and SMTP duration. On a crash before completion write, the recorded reservation still protects pacing.
- When a permit is unavailable, update PostgreSQL's scheduled_at and use BullMQ moveToDelayed + DelayedError; no job is failed for rate limiting. At hourly cap, defer until the next UTC hour. Stable IDs preserve identity, and the lowest original due times are enqueued first where possible. Parallel deferrals and lock contention mean strict global FIFO is not guaranteed.
- At 1000+ roughly simultaneous jobs, the API inserts all rows in one transaction, outbox dispatches batches of 100, concurrency bounds in-flight work, and excess jobs remain durably delayed across hour windows. A single SMTP sender is serialized; use multiple independent Ethereal accounts for concurrency. Redis persistent state is needed for hourly counter continuity; deliberate Redis volume loss resets counters, though PostgreSQL still protects against resend of terminal jobs.
- Slack rate event is unique per signed-in tenant + sender + UTC hour; it is written on the cap-reaching permit or subsequent blocked permit. Notification dispatch is independent from email sending and search indexing. The webhook call is real, retried separately after failures; in the webhook acknowledgement/DB crash window an alert can duplicate. The email is unaffected. Disconnect cannot undo a webhook call already in flight.

### Search

- PostgreSQL is authoritative. A revision number increments for changes to scheduled/sending/sent/failed/uncertain records.
- A bulk indexing outbox writes email metadata and text into Elasticsearch with external versioning. Search uses Elasticsearch, filtered by tenant and status, then fetches canonical rows from PostgreSQL. Indexing is eventually consistent (normally a few seconds). If ES is down, normal lists still work; the search UI displays a retryable error rather than pretending search worked.
- If the ES data volume is deliberately deleted while PostgreSQL is preserved, index creation resets the indexing checkpoint. For manual reindex, reset indexed_revision to zero and restart the worker. 
- Queue Monitor provides per-user status counts and Slack alert events. The real BullMQ Bull Board is read-only and restricted to Google email addresses in ADMIN_EMAILS, as it includes all tenant jobs.

## 7. API endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | /api/auth/google | Start OAuth |
| GET | /api/auth/google/callback | Real Google callback |
| GET | /api/auth/me | Session details |
| POST | /api/auth/logout | Destroy server-side session |
| GET | /api/senders | Multiple configured test senders, policy |
| POST | /api/emails/schedule | Persist and queue emails (Idempotency-Key required) |
| GET | /api/emails?view=scheduled | List scheduled/sending emails |
| GET | /api/emails?view=sent&q=hello | Search completed emails with Elasticsearch |
| GET | /api/emails/:id | Email detail + Ethereal preview |
| GET | /api/queue | Own stats, cap events, admin queue counts |
| GET | /api/slack | Connection status |
| GET | /api/auth/slack | Start Slack OAuth |
| GET | /api/auth/slack/callback | Exchange code/store webhook |
| DELETE | /api/slack | Disconnect |
| GET | /admin/queues | Live Bull Board (admin) |

Example request (authenticated browser session and same-origin Origin header; no unauthorized login bypass):

```json
{
  "senderId": "sender-1",
  "recipients": ["alice@example.com", "bob@example.net", "carol@example.org"],
  "subject": "Scheduler demonstration",
  "body": "This message will be captured by Ethereal.",
  "startAt": "2027-01-01T10:00:00.000Z",
  "delaySeconds": 2,
  "hourlyLimit": 2
}
```

Use a valid future UTC ISO timestamp, actual configured sender ID, and a unique UUID in the Idempotency-Key header. The React app generates one key and reuses it when retrying the same request. Requests changing data require an Origin header matching APP_ORIGIN and a session cookie. Use browser compose for the demo; for Postman, authenticate legitimately in the browser and use the session in your own private local test only. Never expose session cookies.

## 8. Project structure

```
reachinbox-email-scheduler/
  backend/
    prisma/               # additional Prisma files present locally
    prisma.config.ts
    tests/                # additional tests present locally
    package.json
    tsconfig.json
    .gitignore
    .env.example          # copy to .env (credentials)
    schema.sql            # users, emails, campaigns, rate events, Slack
    src/
      config.ts           # validated environment config
      db.ts               # PostgreSQL pool, transactions and row types
      server.ts           # Express endpoints/OAuth/auth guards/Bull Board
      domain.ts           # validation, recipient parsing, scheduling helpers
      queue.ts            # BullMQ queue + atomic Redis Lua rate limiter
      worker.ts           # durable processing, pacing, SMTP
      outbox.ts           # enqueue recovery + notification/search dispatch
      elastic.ts          # Elasticsearch mapping, bulk index and search
      crypto.ts           # state validation, encrypted Slack webhook
      migrate.ts          # initialize PostgreSQL schema
      create-ethereal.ts  # create two test SMTP accounts
      infra-smoke.ts      # optional live infrastructure smoke test
    test/domain.test.ts
  frontend/
    public/
    package.json
    index.html
    vite.config.ts
    eslint.config.js
    tsconfig.json
    tsconfig.app.json
    tsconfig.node.json
    .gitignore
    src/
      api.ts              # shared types, HTTP client, helpers
      main.tsx            # login/session bootstrap
      Dashboard.tsx
      components/        # shared UI components, navigation
      hooks/              # reusable polling/data-loading hook
      pages/              # compose, lists, detail, settings, queue
      style.css           # responsive CSS inspired by assignment design
  .gitignore
  docker-compose.yml
  package.json
  package-lock.json
  requirements.txt
  sample-leads.csv
  README.md
  TEST-DEMO.md
  TEST-RESULTS.md
```

## 9. Assignment feature mapping

| Assignment requirement | Implementation |
|---|---|
| TypeScript / Express / relational DB | backend/src/server.ts, db.ts, schema.sql |
| Persistent delayed jobs, restart, idempotency | queue.ts, outbox.ts, worker.ts; PostgreSQL unique campaign and stable IDs |
| Concurrent worker and rate limits | worker.ts + Redis Lua, per-sender PG lock |
| Multiple Ethereal senders | config.ts and worker.ts; generated SMTP accounts |
| Elasticsearch search | elastic.ts, outbox revision index |
| Live BullMQ dashboard | /admin/queues, Bull Board |
| Real Google OAuth | server.ts actual secure callback and server session |
| Real Slack OAuth rate-limit message | incoming-webhook authorization, encrypted per-user storage and HTTPS notification worker |
| React / TypeScript dashboard | frontend/src; reusable components and CSS |
| Compose/upload/status/errors/loading | Compose.tsx, EmailList.tsx, Detail.tsx |
| Restart/throughput demo | TEST-DEMO.md instructions |

## 10. Local verification

| Check | Observed result |
|---|---|
| Backend unit tests | 5 passed, 0 failed |
| Infrastructure smoke test | PostgreSQL, Redis, Elasticsearch, atomic limiter and delayed-job recovery passed |
| Backend TypeScript check | Passed |
| Backend production build | Passed |
| Frontend Vite production build | Passed |
| Google login | Dashboard accessed successfully |
| Scheduling API | HTTP 202 Accepted |
| API idempotency | Repeated request returned same campaign ID and replayed: true |
| Elasticsearch | 5 CSV subject matches; cluster green after setting replicas to 0 for local single-node development |
| Bull Board | Completed and delayed jobs observed |
| Email delivery | Sent records observed in dashboard; Ethereal test environment |
| Restart recovery | Job retained and rescheduled; final delivery pending verification |
| Slack notification | [ADD_OBSERVED_RESULT] |
| Final pending email delivery | [ADD_OBSERVED_RESULT] |

The smoke test verifies delayed-job recovery after a producer restart, not every possible SMTP crash scenario. See TEST-DEMO.md and TEST-RESULTS.md for reproduction steps and evidence. For a single-node local Elasticsearch cluster, zero replicas is appropriate for development only; production redundancy requires replicas and multiple nodes.

## 11. Submission

- Create a private GitHub repository and commit the source, example environment file and npm lockfile.
- Never commit real .env files, credentials, node_modules or generated dist folders.
- Invite Mitrajit and Yadav036 as requested in the assignment.
- Record a maximum five-minute demonstration following TEST-DEMO.md.
- Submit the repository and video links through the assignment form.

## 12. Limitations

Ethereal is a test SMTP service. SMTP acceptance and database writes are not one atomic transaction; uncertain outcomes require manual reconciliation. Search is eventually consistent. Hourly throttling uses fixed UTC windows rather than rolling windows. Local Docker infrastructure is not hardened for production. Slack OAuth requires appropriate callback configuration and workspace authorization. Full-scale throughput and final end-to-end recovery should be verified before claiming those results.
