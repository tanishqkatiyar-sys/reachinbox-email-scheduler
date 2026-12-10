CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), google_sub text UNIQUE NOT NULL,
  email text NOT NULL, name text NOT NULL, avatar text,
  created_at timestamptz DEFAULT now() NOT NULL
);
CREATE TABLE IF NOT EXISTS campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id),
  idempotency_key text NOT NULL, request_hash text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id,idempotency_key)
);
CREATE TABLE IF NOT EXISTS emails (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), campaign_id uuid NOT NULL REFERENCES campaigns(id),
  user_id uuid NOT NULL REFERENCES users(id), sender_id text NOT NULL, sender_email text NOT NULL,
  recipient text NOT NULL, subject text NOT NULL, body text NOT NULL,
  scheduled_at timestamptz NOT NULL, delay_seconds integer NOT NULL CHECK(delay_seconds>=1),
  hourly_limit integer NOT NULL CHECK(hourly_limit>=1), status text NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','sending','sent','failed','uncertain')),
  sent_at timestamptz, claimed_at timestamptz, attempts integer NOT NULL DEFAULT 0,
  smtp_message_id text, preview_url text, error text,
  revision bigint NOT NULL DEFAULT 1, indexed_revision bigint NOT NULL DEFAULT 0, queued boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(campaign_id,recipient)
);
CREATE INDEX IF NOT EXISTS emails_user_status_time ON emails(user_id,status,scheduled_at);
CREATE INDEX IF NOT EXISTS emails_queue_pending ON emails(scheduled_at) WHERE status='scheduled' AND NOT queued;
CREATE INDEX IF NOT EXISTS emails_index_pending ON emails(id) WHERE revision>indexed_revision;
CREATE TABLE IF NOT EXISTS slack_connections (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  encrypted_webhook text NOT NULL, team_name text, channel_name text, connected_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS rate_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES users(id),
  sender_id text NOT NULL, sender_email text NOT NULL, hour_start timestamptz NOT NULL,
  hourly_limit integer NOT NULL, notify_status text NOT NULL DEFAULT 'pending' CHECK(notify_status IN ('pending','sending','sent','skipped','failed')),
  error text, notify_attempts integer NOT NULL DEFAULT 0, next_attempt timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(user_id,sender_id,hour_start)
);
CREATE INDEX IF NOT EXISTS rate_events_pending ON rate_events(next_attempt) WHERE notify_status IN ('pending','sending');
