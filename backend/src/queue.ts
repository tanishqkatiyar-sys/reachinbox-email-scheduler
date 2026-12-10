import { Redis as IORedis } from 'ioredis';
import { Queue } from 'bullmq';
import { config } from './config.js';
export const redis=new IORedis(config.REDIS_URL,{maxRetriesPerRequest:2,connectTimeout:5000});
export const workerConnection=()=>new IORedis(config.REDIS_URL,{maxRetriesPerRequest:null});
export const mailQueue = new Queue<{emailId:string}>('email-delivery',{connection:redis,defaultJobOptions:{attempts:6,backoff:{type:'exponential',delay:2000},removeOnComplete:{age:7*86400,count:20000},removeOnFail:{age:7*86400,count:20000}}});
export const jobId=(id:string)=>'mail-'+id;
// Atomic cross-process sender pacing. Redis TIME avoids clock skew between workers.
export const limiterLua = `
local t = redis.call('TIME')
local now = tonumber(t[1])*1000 + math.floor(tonumber(t[2])/1000)
local hour = math.floor(now/3600000)*3600000
local reset = hour+3600000
local existingHour = tonumber(redis.call('HGET', KEYS[1], 'hour') or '-1')
local count = 0
local cap = tonumber(ARGV[1])
if existingHour == hour then
  count = tonumber(redis.call('HGET', KEYS[1], 'count') or '0')
  cap = math.min(cap, tonumber(redis.call('HGET', KEYS[1], 'cap') or cap))
end
redis.call('HSET', KEYS[1], 'hour', hour, 'count', count, 'cap', cap)
redis.call('PEXPIRE', KEYS[1], 7200000)
if count >= cap then return {0, reset, hour, cap, 1} end
local last = tonumber(redis.call('HGET', KEYS[2], 'last') or '0')
local oldDelay = tonumber(redis.call('HGET', KEYS[2], 'delay') or '0')
local delay = tonumber(ARGV[2])
local nextAt = last + math.max(oldDelay, delay)
if now < nextAt then return {0, nextAt, hour, cap, 0} end
count = count+1
redis.call('HSET', KEYS[1], 'count', count)
redis.call('HSET', KEYS[2], 'last', now, 'delay', delay)
redis.call('PEXPIRE', KEYS[2], math.max(7200000, delay+60000))
return {1, now, hour, cap, count >= cap and 1 or 0}
`;
export interface Permit {allowed:boolean; nextAt:number; hour:number; cap:number; reached:boolean}
export async function reserve(senderKey:string,cap:number,delayMs:number):Promise<Permit>{
 const result=await redis.eval(limiterLua,2,'rate:{'+senderKey+'}:hour','rate:{'+senderKey+'}:pace',cap,delayMs) as number[];
 return {allowed:!!result[0],nextAt:result[1],hour:result[2],cap:result[3],reached:!!result[4]};
}

export async function finishPace(senderKey:string,delayMs:number){
 await redis.eval(`
 local t=redis.call('TIME')
 local now=tonumber(t[1])*1000+math.floor(tonumber(t[2])/1000)
 redis.call('HSET',KEYS[1],'last',now,'delay',ARGV[1])
 redis.call('PEXPIRE',KEYS[1],math.max(7200000,tonumber(ARGV[1])+60000))
 return now
 `,1,'rate:{'+senderKey+'}:pace',delayMs);
}
