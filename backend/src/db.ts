import pg, { type PoolClient } from 'pg';
import { config } from './config.js';
export const pool = new pg.Pool({connectionString:config.DATABASE_URL,max:20});
export async function tx<T>(fn:(c:PoolClient)=>Promise<T>):Promise<T>{
  const c=await pool.connect();
  try {await c.query('BEGIN');const result=await fn(c);await c.query('COMMIT');return result;}
  catch(err){await c.query('ROLLBACK');throw err;} finally{c.release();}
}
export type Status='scheduled'|'sending'|'sent'|'failed'|'uncertain';
export interface EmailRow {
 id:string; user_id:string; sender_id:string; sender_email:string; recipient:string; subject:string; body:string;
 scheduled_at:Date; status:Status; sent_at:Date|null; delay_seconds:number; hourly_limit:number;
 attempts:number; smtp_message_id:string|null; preview_url:string|null; error:string|null;
 revision:string; queued:boolean; indexed_revision:string; created_at:Date; claimed_at:Date|null;
}
export function serialize(row:EmailRow) {
 return {id:row.id,senderId:row.sender_id,sender:row.sender_email,to:row.recipient,subject:row.subject,body:row.body,
 scheduledAt:row.scheduled_at.toISOString(),status:row.status,sentAt:row.sent_at?.toISOString()??null,
 delaySeconds:row.delay_seconds,hourlyLimit:row.hourly_limit,attempts:row.attempts,
 previewUrl:row.preview_url,error:row.error};
}
