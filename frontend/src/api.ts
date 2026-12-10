export interface User {id:string;email:string;name:string;avatar:string|null}
export type EmailStatus='scheduled'|'sending'|'sent'|'failed'|'uncertain';
export interface Email {id:string;senderId:string;sender:string;to:string;subject:string;body:string;scheduledAt:string;status:EmailStatus;sentAt:string|null;delaySeconds:number;hourlyLimit:number;attempts:number;previewUrl:string|null;error:string|null}
export interface EmailsResponse {emails:Email[];total:number;source?:'postgres'|'elasticsearch'}
export interface Sender {id:string;email:string;name:string}
export interface SenderSettings {senders:Sender[];minDelaySeconds:number;maxHourlyLimit:number;maxRecipients:number}
export interface Stats {counts:Record<EmailStatus,number>;events:{id:string;sender_email:string;hour_start:string;hourly_limit:number;notify_status:string;created_at:string}[];queue:Record<string,number>|null;concurrency:number;bullBoard:string|null}
export interface SlackStatus {configured:boolean;connection:{team_name:string|null;channel_name:string|null;connected_at:string}|null}
export interface ScheduleInput {senderId:string;recipients:string[];subject:string;body:string;startAt:string;delaySeconds:number;hourlyLimit:number}
export class ApiError extends Error {constructor(message:string,public status:number){super(message)}}
export async function api<T>(url:string,options:RequestInit={}):Promise<T>{
 const response=await fetch('/api'+url,{...options,credentials:'same-origin',headers:{'Content-Type':'application/json',...options.headers}});
 const data=await response.json().catch(()=>({error:'Invalid server response'}));
 if(!response.ok)throw new ApiError(data.error||'Request failed',response.status);
 return data as T;
}
export const parseEmails=(text:string)=>[...new Set((text.match(/[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)||[]).map(e=>e.toLowerCase()))];
export const formatDate=(value:string)=>new Date(value).toLocaleString(undefined,{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'});
export function localDate(value:number){const d=new Date(value);d.setMinutes(d.getMinutes()-d.getTimezoneOffset());return d.toISOString().slice(0,16)}
