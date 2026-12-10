import 'dotenv/config';
import { z } from 'zod';
import { createHash } from 'node:crypto';

const int = (def: number, min: number, max: number) => z.coerce.number().int().min(min).max(max).default(def);
const senderSchema = z.object({ id: z.string().regex(/^[a-zA-Z0-9_-]{1,60}$/), email: z.string().email(), user: z.string().email(), pass: z.string().min(1), name: z.string().min(1).default('Outreach') });
const env = z.object({
  NODE_ENV: z.enum(['development','production','test']).default('development'),
  PORT: int(4000,1,65535), APP_ORIGIN: z.string().url().default('http://localhost:5173'),
  DATABASE_URL: z.string().url(), REDIS_URL: z.string().url(), ELASTICSEARCH_URL: z.string().url(),
  SESSION_SECRET: z.string().min(32).refine(s => !s.startsWith('replace-'),'Generate a real session secret'),
  ENCRYPTION_KEY: z.string().regex(/^[0-9a-f]{64}$/i,'Generate a 32-byte hex encryption key'),
  GOOGLE_CLIENT_ID: z.string().min(1), GOOGLE_CLIENT_SECRET: z.string().min(1), GOOGLE_REDIRECT_URI: z.string().url(),
  SLACK_CLIENT_ID: z.string().optional(), SLACK_CLIENT_SECRET: z.string().optional(), SLACK_REDIRECT_URI: z.string().url().optional(),
  ADMIN_EMAILS: z.string().default(''), ETHEREAL_SENDERS: z.string().default('[]'),
  WORKER_CONCURRENCY: int(5,1,100), MIN_SEND_DELAY_SECONDS: int(2,1,3600),
  MAX_EMAILS_PER_HOUR: int(200,1,100000), MAX_RECIPIENTS_PER_REQUEST: int(5000,1,10000),
  SMTP_TIMEOUT_MS: int(30000,1000,120000), OUTBOX_POLL_MS: int(1000,250,30000)
}).parse(process.env);
const senders = z.array(senderSchema).min(1).parse(JSON.parse(env.ETHEREAL_SENDERS));
if (new Set(senders.map(s=>s.id)).size !== senders.length || new Set(senders.map(s=>s.user.toLowerCase())).size !== senders.length) throw Error('Ethereal sender IDs and account usernames must be distinct');
for (const sender of senders) if (sender.email.toLowerCase() !== sender.user.toLowerCase()) throw Error('Sender email must match its Ethereal account username');
const origin = new URL(env.APP_ORIGIN).origin;
if(env.NODE_ENV === 'production' && !origin.startsWith('https://')) throw Error('Use HTTPS APP_ORIGIN in production');
if (new URL(env.GOOGLE_REDIRECT_URI).origin !== origin || (env.SLACK_REDIRECT_URI && new URL(env.SLACK_REDIRECT_URI).origin !== origin)) throw Error('OAuth callback origin must match APP_ORIGIN');
export const config = {...env, APP_ORIGIN:origin, senders, adminEmails:env.ADMIN_EMAILS.split(',').map(s=>s.trim().toLowerCase()).filter(Boolean), key:Buffer.from(env.ENCRYPTION_KEY,'hex')};
export const senderIdentity = (user: string) => createHash('sha256').update(user.toLowerCase()).digest('hex').slice(0,32);
