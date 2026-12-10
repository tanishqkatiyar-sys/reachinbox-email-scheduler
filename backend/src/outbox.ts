import { config,senderIdentity } from './config.js';
import { pool,tx } from './db.js';
import { mailQueue,jobId } from './queue.js';
import { ensureIndex,syncIndex } from './elastic.js';
import { decrypt,validateSlackWebhook } from './crypto.js';

async function queueRow(id:string,scheduledAt:Date){
 const existing=await mailQueue.getJob(jobId(id));
 if(existing){
   const status=await existing.getState();
   if(status==='completed'||status==='failed'){
     // Canonical DB is still scheduled, so no SMTP claim was made. Repair an exhausted
     // pre-delivery job (a terminal DB status is never returned by the outbox).
     await existing.remove();
   } else {return;}
 }
 await mailQueue.add('send-email',{emailId:id},{jobId:jobId(id),delay:Math.max(0,scheduledAt.getTime()-Date.now())});
}
export async function dispatchPending(){
 // Row locks keep multiple dispatchers from adding the same outbox record simultaneously.
 await tx(async c=>{
   const {rows}=await c.query<{id:string;scheduled_at:Date}>("SELECT id,scheduled_at FROM emails WHERE status='scheduled' AND NOT queued ORDER BY scheduled_at,id FOR UPDATE SKIP LOCKED LIMIT 100");
   for(const row of rows){await queueRow(row.id,row.scheduled_at);await c.query('UPDATE emails SET queued=true WHERE id=$1',[row.id]);}
 });
}
async function reconcile(){
 // Recover jobs if Redis was lost or a process died between DB and queue updates.
 let cursor='00000000-0000-0000-0000-000000000000';
 for(;;){
  const {rows}=await pool.query<{id:string}>("SELECT id FROM emails WHERE status='scheduled' AND id>$1 ORDER BY id LIMIT 200",[cursor]);
  if(!rows.length)break;
  for(const row of rows)await tx(async c=>{
    const current=await c.query<{id:string;scheduled_at:Date}>("SELECT id,scheduled_at FROM emails WHERE id=$1 AND status='scheduled' FOR UPDATE SKIP LOCKED",[row.id]);
    if(!current.rows.length)return;
    await queueRow(current.rows[0].id,current.rows[0].scheduled_at);
    await c.query('UPDATE emails SET queued=true WHERE id=$1',[row.id]);
  });
  cursor=rows[rows.length-1].id;
 }
 // A vanished worker cannot provide a reliable SMTP acknowledgement. Never resend it.

 const stale=await pool.query<{id:string;sender_email:string}>("SELECT id,sender_email FROM emails WHERE status='sending' AND claimed_at < now() - ($1 * interval '1 millisecond') LIMIT 100",[config.SMTP_TIMEOUT_MS*4+120000]);
 for(const row of stale.rows){
  // Transaction-level advisory lock conflicts with a live sending worker's session lock.
  await tx(async c=>{
   const result=await c.query<{locked:boolean}>('SELECT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS locked',['smtp:'+senderIdentity(row.sender_email)]);
   if(result.rows[0].locked)await c.query("UPDATE emails SET status='uncertain',error='Worker stopped during SMTP attempt; delivery may have occurred. Not automatically retried.',revision=revision+1 WHERE id=$1 AND status='sending'",[row.id]);
  });
 }

}
async function notifyOne(){
 const event=await tx(async c=>{
  const {rows}=await c.query("SELECT * FROM rate_events WHERE (notify_status='pending' OR (notify_status='sending' AND next_attempt<=now())) AND next_attempt<=now() ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1");
  if(!rows.length)return null;
  const e=rows[0];await c.query("UPDATE rate_events SET notify_status='sending',notify_attempts=notify_attempts+1,next_attempt=now()+interval '2 minutes' WHERE id=$1",[e.id]);return e;
 });
 if(!event)return;
 try{
   const {rows}=await pool.query('SELECT encrypted_webhook FROM slack_connections WHERE user_id=$1',[event.user_id]);
   if(!rows.length){await pool.query("UPDATE rate_events SET notify_status='skipped' WHERE id=$1",[event.id]);return;}
   const url=validateSlackWebhook(decrypt(rows[0].encrypted_webhook));
   const hour=new Date(event.hour_start).getTime();
   const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:'ReachInbox scheduler: sender '+event.sender_email+' reached its hourly limit of '+event.hourly_limit+' sends. Remaining jobs are deferred until '+new Date(hour+3600000).toISOString()+'.',unfurl_links:false,unfurl_media:false}),signal:AbortSignal.timeout(10000),redirect:'error'});
   if(!res.ok|| (await res.text()).trim()!=='ok')throw Error('Slack webhook unavailable (HTTP '+res.status+')');
   await pool.query("UPDATE rate_events SET notify_status='sent',error=NULL WHERE id=$1",[event.id]);
 }catch(err){
   // A transient Slack failure cannot fail the email job. Retry independently.
   await pool.query("UPDATE rate_events SET notify_status=CASE WHEN notify_attempts>=5 THEN 'failed' ELSE 'pending' END,error='Slack delivery failed',next_attempt=now()+interval '30 seconds' WHERE id=$1",[event.id]);
 }
}
export function startOutbox(){
 let stopped=false;
 let lastRepair=0, indexReady=false;
 const loop=async(label:string,action:()=>Promise<void>,delay:number)=>{
   while(!stopped){
    try{await action()}catch(e){console.error(label+':',(e as Error).message)}
    if(!stopped)await new Promise(r=>setTimeout(r,delay));
   }
 };
 // Independent loops: an unavailable search cluster cannot block queue dispatch or Slack.
 const tasks=[
   loop('Queue dispatch retry',dispatchPending,config.OUTBOX_POLL_MS),
   loop('Queue reconciliation retry',async()=>{if(Date.now()-lastRepair>60000){await reconcile();lastRepair=Date.now()}},config.OUTBOX_POLL_MS),
   loop('Search index retry',async()=>{try{if(!indexReady){await ensureIndex();indexReady=true}await syncIndex()}catch(e){indexReady=false;throw e}},config.OUTBOX_POLL_MS),
   loop('Notification outbox retry',async()=>{await Promise.all(Array.from({length:5},()=>notifyOne()))},config.OUTBOX_POLL_MS)
 ];
 return async()=>{stopped=true;await Promise.allSettled(tasks)};
}
