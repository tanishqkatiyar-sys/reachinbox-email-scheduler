# ReachInbox — Full-Stack Email Scheduler

A full-stack email scheduling and management application built using React, TypeScript, Node.js, Express.js, PostgreSQL, Redis, and BullMQ.

The application allows users to schedule individual and bulk emails, import recipients through CSV files, configure sending delays and hourly limits, monitor email delivery, search email records, and receive Slack notifications.

Emails are sent using Ethereal Email, a test SMTP service that captures messages without delivering them to real recipient inboxes.

---

## Features

- Google OAuth 2.0 authentication.
- Individual and bulk email scheduling.
- CSV recipient import and validation.
- Automatic recipient deduplication.
- Configurable scheduling time and sending delay.
- Sender-specific hourly rate limiting.
- Multiple SMTP sender accounts.
- Concurrent email processing.
- Persistent job scheduling using BullMQ and Redis.
- Automatic job deferral when hourly limits are reached.
- Scheduled and sent email dashboards.
- Server restart persistence and job recovery.
- API idempotency and duplicate prevention.
- Elasticsearch-powered email search.
- Live queue monitoring using Bull Board.
- Slack OAuth integration and rate-limit notifications.
- Ethereal email previews.
- Responsive user interface.

---

## Technology Stack

| Technology | Purpose |
|---|---|
| React.js | Frontend development |
| TypeScript | Type-safe application development |
| Vite | Frontend development and build tool |
| CSS | User interface styling |
| Node.js | Backend runtime |
| Express.js | REST API development |
| PostgreSQL | Persistent database |
| Redis | Queue storage and rate limiting |
| BullMQ | Background job scheduling |
| Bull Board | Queue monitoring |
| Nodemailer | SMTP email sending |
| Ethereal Email | Test SMTP service |
| Elasticsearch | Email indexing and search |
| Google OAuth | User authentication |
| Slack OAuth | Slack integration |
| Zod | Request and configuration validation |
| Docker Compose | Infrastructure management |

---

## System Architecture

```text
                React Frontend
                      |
                      v
               Express REST API
                      |
                      v
                 PostgreSQL
                      |
             Transactional Outbox
                      |
                      v
                BullMQ + Redis
                      |
                      v
                Email Workers
                      |
            Distributed Rate Limiter
                      |
                      v
                Ethereal SMTP
                      |
                      v
             Update Delivery Status
```

Additional integrations:

```text
PostgreSQL --> Elasticsearch --> Email Search

Rate Limit Events --> Slack Notifications

BullMQ + Redis --> Bull Board
```

### Application Workflow

1. Users authenticate using Google OAuth.
2. Users compose emails and configure scheduling parameters.
3. The backend validates recipients and stores records in PostgreSQL.
4. The transactional outbox dispatches jobs to BullMQ.
5. Workers process scheduled jobs while respecting sender-specific limits.
6. Emails are sent through Ethereal SMTP.
7. Delivery status is updated in PostgreSQL.
8. Elasticsearch indexes email records for searching.
9. Slack notifications are dispatched when hourly limits are reached.

---

## Project Structure

```text
reachinbox-email-scheduler/
├── backend/
│   ├── src/
│   │   ├── config.ts
│   │   ├── db.ts
│   │   ├── server.ts
│   │   ├── domain.ts
│   │   ├── queue.ts
│   │   ├── worker.ts
│   │   ├── outbox.ts
│   │   ├── elastic.ts
│   │   ├── crypto.ts
│   │   ├── migrate.ts
│   │   ├── create-ethereal.ts
│   │   └── infra-smoke.ts
│   ├── test/
│   ├── .env.example
│   ├── schema.sql
│   ├── package.json
│   └── tsconfig.json
├── frontend/
│   ├── public/
│   ├── src/
│   ├── package.json
│   ├── vite.config.ts
│   └── index.html
├── docker-compose.yml
├── package.json
├── package-lock.json
├── requirements.txt
├── sample-leads.csv
├── TEST-DEMO.md
├── TEST-RESULTS.md
├── .gitignore
└── README.md
```

---

## Prerequisites

- Node.js 22 LTS or compatible version.
- npm.
- Git.
- Docker Desktop with Docker Compose.
- WSL 2 for Docker Desktop on Windows.
- Google Cloud account.
- Ethereal Email accounts.
- Slack workspace and application.

Application dependencies are managed through `package.json` and `package-lock.json`. Python and pip are not required.

---

## Installation and Setup

### 1. Clone the Repository

```bash
git clone YOUR_REPOSITORY_URL
cd reachinbox-email-scheduler
```

### 2. Install Dependencies

```bash
npm ci
```

### 3. Start Docker Services

```bash
docker compose up -d
docker compose ps
```

| Service | Host Port |
|---|---:|
| PostgreSQL | 5433 |
| Redis | 6379 |
| Elasticsearch | 9200 |

### 4. Create the Environment File

Windows PowerShell:

```powershell
Copy-Item backend/.env.example backend/.env
```

Linux or macOS:

```bash
cp backend/.env.example backend/.env
```

---

## Environment Variables

Configure `backend/.env` with the following values:

```dotenv
NODE_ENV=development
PORT=4000
APP_ORIGIN=http://localhost:5173

DATABASE_URL=postgresql://scheduler:scheduler_dev@127.0.0.1:5433/scheduler
REDIS_URL=redis://localhost:6379
ELASTICSEARCH_URL=http://localhost:9200

SESSION_SECRET=YOUR_SESSION_SECRET
ENCRYPTION_KEY=YOUR_ENCRYPTION_KEY

GOOGLE_CLIENT_ID=YOUR_GOOGLE_CLIENT_ID
GOOGLE_CLIENT_SECRET=YOUR_GOOGLE_CLIENT_SECRET
GOOGLE_REDIRECT_URI=http://localhost:5173/api/auth/google/callback

SLACK_CLIENT_ID=YOUR_SLACK_CLIENT_ID
SLACK_CLIENT_SECRET=YOUR_SLACK_CLIENT_SECRET
SLACK_REDIRECT_URI=http://localhost:5173/api/auth/slack/callback

ADMIN_EMAILS=YOUR_GOOGLE_EMAIL

ETHEREAL_SENDERS=[]

WORKER_CONCURRENCY=5
MIN_SEND_DELAY_SECONDS=2
MAX_EMAILS_PER_HOUR=200
MAX_RECIPIENTS_PER_REQUEST=5000
SMTP_TIMEOUT_MS=30000
OUTBOX_POLL_MS=1000
```

### Generate Security Secrets

Run the following command twice:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Use separate generated values for `SESSION_SECRET` and `ENCRYPTION_KEY`.

Never commit the actual `.env` file or private credentials to GitHub.

---

## Google OAuth Configuration

1. Open [Google Cloud Console](https://console.cloud.google.com/).
2. Create a project and configure the OAuth consent screen.
3. Create an OAuth client with application type **Web application**.
4. Add the authorized JavaScript origin:

```text
http://localhost:5173
```

5. Add the authorized redirect URI:

```text
http://localhost:5173/api/auth/google/callback
```

6. Copy the client ID and client secret into `backend/.env`.
7. Add your Google email to `ADMIN_EMAILS` for Bull Board access.

---

## Ethereal Email Configuration

Generate SMTP test accounts:

```bash
npm run ethereal:accounts -w backend
```

Copy the generated `ETHEREAL_SENDERS` configuration into `backend/.env`.

Alternatively, create accounts at [Ethereal Email](https://ethereal.email/create).

Example:

```dotenv
ETHEREAL_SENDERS=[{"id":"sender-1","email":"FIRST_USERNAME","user":"FIRST_USERNAME","pass":"FIRST_PASSWORD","name":"Outreach 1"},{"id":"sender-2","email":"SECOND_USERNAME","user":"SECOND_USERNAME","pass":"SECOND_PASSWORD","name":"Outreach 2"}]
```

Each sender must have a unique sender ID and valid SMTP credentials.

---

## Slack OAuth Configuration

1. Open [Slack API Applications](https://api.slack.com/apps).
2. Create a Slack application and select a workspace.
3. Enable incoming webhooks.
4. Add the `incoming-webhook` OAuth scope.
5. Configure the redirect URI:

```text
http://localhost:5173/api/auth/slack/callback
```

6. Copy the Slack client ID and client secret into `backend/.env`.
7. Open the application and navigate to **Settings → Connect Slack**.
8. Authorize the application and select a notification channel.

If HTTPS is required, configure a trusted HTTPS proxy and update the application origin and OAuth callback URLs accordingly.

Slack notifications are generated when a sender reaches its hourly sending limit. Webhook credentials are encrypted before being stored in PostgreSQL.

---

## Running the Application

### Initialize the Database

From the project root:

```bash
npm run db:init -w backend
```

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

Keep the backend API, email worker, frontend and Docker services running during application usage.

---

## Email Scheduling and CSV Import

Users can configure:

- Sender account.
- Recipient email addresses.
- Email subject and message.
- Scheduled start time.
- Delay between emails.
- Hourly sending limit.

Example CSV file:

```csv
email
alice@example.com
bob@example.com
charlie@example.com
david@example.com
emma@example.com
```

A sample file is available as `sample-leads.csv`.

To schedule emails, open the compose window, select a sender, enter recipients or upload a CSV file, configure scheduling parameters, and submit the campaign.

Invalid email addresses are rejected and duplicate recipients are removed.

---

## Scheduling and Rate Limiting

### Persistent Scheduling

BullMQ delayed jobs manage scheduled execution without using cron jobs.

PostgreSQL stores email records, while Redis maintains persistent queue jobs. The transactional outbox and reconciliation mechanisms support recovery after process restarts.

### Worker Concurrency

The default worker concurrency is five:

```dotenv
WORKER_CONCURRENCY=5
```

Multiple eligible jobs can be processed concurrently while respecting sender-specific limits.

### Minimum Sending Delay

Redis-based rate limiting and PostgreSQL advisory locks coordinate sending attempts for each physical sender.

The minimum allowed sending delay is configurable.

### Hourly Rate Limiting

An atomic Redis Lua script enforces sender-specific hourly limits across workers.

For example:

```text
Total recipients: 5
Hourly limit: 2
Sending delay: 5 seconds
```

When the hourly limit is reached, remaining jobs are automatically deferred to subsequent eligible hourly windows instead of being marked as failed.

The application uses fixed UTC hourly windows.

---

## Duplicate Prevention and Idempotency

The application implements duplicate prevention through:

- Case-insensitive recipient deduplication.
- API idempotency keys.
- Stable BullMQ job identifiers.
- Persistent sending claims.
- Terminal email status validation.

The scheduling API requires an `Idempotency-Key` header.

Original request response:

```json
{
  "campaignId": "example-campaign-id",
  "count": 1,
  "replayed": false
}
```

Repeated request response:

```json
{
  "campaignId": "example-campaign-id",
  "count": 1,
  "replayed": true
}
```

Repeating an identical request with the same idempotency key returns the existing campaign instead of creating a duplicate.

---

## Elasticsearch Integration

Elasticsearch supports searching email records by recipient address, subject and message content.

PostgreSQL remains the authoritative source of email data.

### Check Cluster Health

```text
http://localhost:9200/_cluster/health?pretty
```

### View Indexed Records

```text
http://localhost:9200/_cat/indices?v
```

### Search Emails

```text
http://localhost:9200/reachinbox-emails-v1/_search?q=subject:CSV&pretty
```

For single-node development environments, replica shards can be disabled to achieve green cluster health.

---

## Queue Monitoring

Bull Board provides real-time monitoring of background jobs.

```text
http://localhost:5173/admin/queues
```

Supported queue states include:

- Waiting.
- Active.
- Delayed.
- Completed.
- Failed.
- Paused.

The application also provides a Queue Monitor for email statistics, worker information, rate-limit events and Slack notifications.

Global Bull Board access is restricted to authenticated administrators.

---

## REST API Endpoints

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/health` | Application health |
| GET | `/api/auth/google` | Google OAuth login |
| GET | `/api/auth/google/callback` | Google OAuth callback |
| GET | `/api/auth/me` | Current authenticated user |
| POST | `/api/auth/logout` | Logout |
| GET | `/api/senders` | Configured sender accounts |
| POST | `/api/emails/schedule` | Schedule email campaign |
| GET | `/api/emails?view=scheduled` | Scheduled emails |
| GET | `/api/emails?view=sent` | Sent email history |
| GET | `/api/slack` | Slack connection status |
| GET | `/api/auth/slack` | Start Slack OAuth |
| GET | `/api/auth/slack/callback` | Slack OAuth callback |
| DELETE | `/api/slack` | Disconnect Slack |
| GET | `/admin/queues` | Bull Board dashboard |

### Example Scheduling Request

```http
POST /api/emails/schedule
Content-Type: application/json
Idempotency-Key: UNIQUE_UUID
Origin: http://localhost:5173
```

An authenticated user session is required.

```json
{
  "senderId": "sender-1",
  "recipients": [
    "alice@example.com",
    "bob@example.com"
  ],
  "subject": "Email Scheduler Test",
  "body": "Testing reliable email scheduling.",
  "startAt": "2027-01-01T10:00:00.000Z",
  "delaySeconds": 5,
  "hourlyLimit": 2
}
```

Use a valid future UTC timestamp when testing.

Successful response:

```json
{
  "campaignId": "generated-campaign-id",
  "count": 2,
  "replayed": false
}
```

HTTP status: `202 Accepted`.

---

## Testing

### Backend Unit Tests

```bash
npm test -w backend
```

Results:

```text
Tests: 5
Passed: 5
Failed: 0
```

Unit tests verified:

- Case-insensitive recipient deduplication.
- Initial scheduling order and spacing.
- Scheduling payload validation.
- Invalid recipient, injection and throttling field rejection.
- Terminal and in-progress email state handling.

### Infrastructure Tests

```bash
npm run test:infra -w backend
```

Successfully verified:

- PostgreSQL, Redis and Elasticsearch connectivity.
- Database schema availability.
- Atomic concurrent rate-limit admissions.
- Minimum sending delay.
- Hourly cap enforcement.
- Automatic job deferral.
- Delayed BullMQ job persistence after producer restart.
- Single processing of the infrastructure test job.

### Build and TypeScript Validation

```bash
npm run typecheck -w backend
npm run build -w backend
npm run build -w frontend
```

All three commands completed successfully.

### Verified Test Results

| Test | Result |
|---|---|
| Google OAuth authentication | Passed |
| Email scheduling | Passed |
| Ethereal SMTP sending | Passed |
| Bulk email scheduling | Passed |
| CSV recipient import | Passed |
| Recipient deduplication | Passed |
| Minimum sending delay | Passed |
| Hourly rate limiting | Passed |
| Automatic job deferral | Passed |
| API idempotency | Passed |
| PostgreSQL data persistence | Passed |
| Redis queue persistence | Passed |
| Scheduled job recovery after restart | Passed |
| Elasticsearch indexing | Passed |
| Elasticsearch search | Passed |
| Elasticsearch cluster health | Green |
| Bull Board monitoring | Passed |
| Slack OAuth integration | Passed |
| Backend unit tests | 5/5 Passed |
| Infrastructure smoke tests | Passed |
| Backend TypeScript validation | Passed |
| Backend production build | Passed |
| Frontend production build | Passed |

Additional testing documentation is available in `TEST-DEMO.md` and `TEST-RESULTS.md`.

---

## Security

- Google OAuth authentication.
- Server-side user sessions.
- Protected REST API endpoints.
- User-specific email access.
- Administrator-restricted queue monitoring.
- Same-origin request validation.
- Request and environment variable validation.
- Encrypted Slack webhook credentials.
- Private SMTP credentials.
- API idempotency protection.

Sensitive credentials and generated files are excluded from version control through `.gitignore`.

---

## Production Build

```bash
npm run build -w backend
npm run build -w frontend
```

For production, configure an HTTPS application origin, matching OAuth callback URLs, secure infrastructure connections and appropriate secret management.

The included Docker Compose configuration is intended for local development.

---

## Stopping and Restarting Services

Stop application processes using `Ctrl+C`.

Stop Docker containers:

```bash
docker compose stop
```

Restart Docker containers:

```bash
docker compose start
```

Restart the backend API, worker and frontend using their respective development commands.

Persistent Docker volumes preserve database and queue data during normal restarts.

---

## Limitations

- Ethereal Email is intended for SMTP testing rather than real email delivery.
- Absolute exactly-once SMTP delivery cannot be guaranteed across every possible failure scenario.
- Elasticsearch indexing is eventually consistent.
- Hourly rate limiting uses fixed UTC windows.
- Local Docker infrastructure is designed for development and testing.

---

## Developer

**Tanishq Katiyar**

B.Tech — Information Technology  
Harcourt Butler Technical University, Kanpur

**GitHub:** [tanishqkatiyar-sys](https://github.com/tanishqkatiyar-sys)