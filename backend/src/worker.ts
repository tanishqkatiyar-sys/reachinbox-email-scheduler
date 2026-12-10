import { Worker, DelayedError, type Job } from 'bullmq';
import nodemailer from 'nodemailer';
import type { PoolClient } from 'pg';
import { pool, type EmailRow } from './db.js';
import { config,senderIdentity } from './config.js';
import { redis,mailQueue,reserve,finishPace,workerConnection } from './queue.js';
import { startOutbox } from './outbox.js';

const transporters=new Map(config.senders.map(s=>[s.id,nodemailer.createTransport({
 host:'smtp.ethereal.email',port:587,secure:false,requireTLS:true,auth:{user:s.user,pass:s.pass},connectionTimeout:config.SMTP_TIMEOUT_MS,greetingTimeout:config.SMTP_TIMEOUT_MS,socketTimeout:config.SMTP_TIMEOUT_MS
})]));

async function defer(c:PoolClient,job:Job<{emailId:string}>,row:EmailRow,at:number,token?:string){
 const time=Math.max(at,Date.now()+250);
 await c.query("UPDATE emails SET scheduled_at=$2,revision=revision+1 WHERE id=$1 AND status='scheduled'",[row.id,new Date(time)]);
 await job.moveToDelayed(time,token);
 throw new DelayedError();
}
async function processEmail(job:Job<{emailId:string}>,token?:string){
 const {rows}=await pool.query<EmailRow>('SELECT * FROM emails WHERE id=$1',[job.data.emailId]);
 const row=rows[0];if(!row||['sent','failed','uncertain'].includes(row.status))return;
 const sender=config.senders.find(s=>s.id===row.sender_id&&s.email===row.sender_email);
 if(!sender){await pool.query("UPDATE emails SET status='failed',error='Sender configuration unavailable',revision=revision+1 WHERE id=$1 AND status='scheduled'",[row.id]);return;}
 // A physical sender key serializes SMTP across tenants and worker processes.
 const senderKey=senderIdentity(sender.user);
 const c=await pool.connect();
 let locked=false;
 try{
  const lock=await c.query<{locked:boolean}>('SELECT pg_try_advisory_lock(hashtextextended($1,0)) AS locked',['smtp:'+senderKey]);
  locked=lock.rows[0].locked;
  if(!locked)await defer(c,job,row,Date.now()+300+Math.floor(Math.random()*200),token);
  const current=await c.query<EmailRow>('SELECT * FROM emails WHERE id=$1',[row.id]);
  const email=current.rows[0];
  if(!email||['sent','failed','uncertain'].includes(email.status))return;
  if(email.status==='sending'){
    await c.query("UPDATE emails SET status='uncertain',error='SMTP outcome unknown after interruption; automatic duplicate prevention applied',revision=revision+1 WHERE id=$1 AND status='sending'",[email.id]);return;
  }
  if(email.scheduled_at.getTime()>Date.now())await defer(c,job,email,email.scheduled_at.getTime(),token);
  const permit=await reserve(senderKey,Math.min(config.MAX_EMAILS_PER_HOUR,email.hourly_limit),Math.max(config.MIN_SEND_DELAY_SECONDS,email.delay_seconds)*1000);
  if(permit.reached)await c.query("INSERT INTO rate_events(user_id,sender_id,sender_email,hour_start,hourly_limit) VALUES($1,$2,$3,$4,$5) ON CONFLICT(user_id,sender_id,hour_start) DO UPDATE SET notify_status='pending',next_attempt=now() WHERE rate_events.notify_status='skipped' AND EXISTS(SELECT 1 FROM slack_connections WHERE user_id=rate_events.user_id)",[email.user_id,email.sender_id,email.sender_email,new Date(permit.hour),permit.cap]);
  if(!permit.allowed)await defer(c,job,email,permit.nextAt,token);
  const claimed=await c.query("UPDATE emails SET status='sending',claimed_at=now(),attempts=attempts+1,revision=revision+1 WHERE id=$1 AND status='scheduled' RETURNING id",[email.id]);
  if(!claimed.rowCount)return;
  const transporter=transporters.get(email.sender_id)!;
  // Claim before SMTP, use deterministic Message-ID, never retry ambiguous delivery.
  // SMTP cannot participate in the DB transaction, so exactly-once delivery is impossible
  // across the acknowledgement crash window. We choose at-most-once automatic attempts.
  let info;
  try{
    info=await transporter.sendMail({from:{name:sender.name,address:sender.email},to:email.recipient,subject:email.subject,text:email.body,messageId:'<'+email.id+'@reachinbox.scheduler>'});
  }catch(err:any){
    const knownReject=typeof err?.responseCode==='number'&&err.responseCode>=400&&err.responseCode<600;
    if(knownReject&&err.responseCode<500&&email.attempts<4){
      // SMTP explicitly rejected the transaction, so this attempt was not accepted.
      const retryAt=Date.now()+Math.min(60000,2000*2**email.attempts);
      await c.query("UPDATE emails SET status='scheduled',scheduled_at=$2,error='Transient SMTP rejection; retry scheduled',revision=revision+1 WHERE id=$1 AND status='sending'",[email.id,new Date(retryAt)]);
      await job.moveToDelayed(retryAt,token);throw new DelayedError();
    }
    await c.query("UPDATE emails SET status=$2,error=$3,revision=revision+1 WHERE id=$1 AND status='sending'",[email.id,knownReject?'failed':'uncertain',knownReject?'SMTP rejected delivery ('+err.responseCode+')':'SMTP outcome uncertain; automatic resend disabled']);
    return;
  }finally{
    // Start the next minimum waiting interval at SMTP completion, conservative throttling.
    // Lua also stores spacing at reservation: if this update fails, the initial reservation remains.
    try{await finishPace(senderKey,Math.max(config.MIN_SEND_DELAY_SECONDS,email.delay_seconds)*1000);}catch(e){console.error('Pace completion update failed')}
  }
  const preview=nodemailer.getTestMessageUrl(info);
  await c.query("UPDATE emails SET status='sent',sent_at=now(),smtp_message_id=$2,preview_url=$3,error=NULL,revision=revision+1 WHERE id=$1 AND status='sending'",[email.id,info.messageId,typeof preview==='string'?preview:null]);
 }finally{
  try{if(locked)await c.query('SELECT pg_advisory_unlock(hashtextextended($1,0))',['smtp:'+senderKey]);c.release();}catch(err){c.release(err as Error);throw err;}
 }
}
const workerRedis=workerConnection();
const worker=new Worker<{emailId:string}>('email-delivery',processEmail,{connection:workerRedis,concurrency:config.WORKER_CONCURRENCY,lockDuration:Math.max(60000,config.SMTP_TIMEOUT_MS*4),maxStalledCount:2});
worker.on('failed',(job,err)=>console.error('Job failed:',job?.id,err.message));
worker.on('error',err=>console.error('Worker error:',err.message));
console.log('Worker running; concurrency:',config.WORKER_CONCURRENCY);
const stopOutbox=startOutbox();
let closing=false;
async function shutdown(){if(closing)return;closing=true;await worker.close();await stopOutbox();await mailQueue.close();await workerRedis.quit();await redis.quit();await pool.end();process.exit(0)}
process.on('SIGINT',()=>void shutdown());process.on('SIGTERM',()=>void shutdown());
