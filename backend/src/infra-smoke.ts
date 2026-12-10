// Optional real-infrastructure smoke test. No emails are sent and all test keys/jobs are cleaned up.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Queue,Worker,QueueEvents} from 'bullmq';
import {pool} from './db.js';
import {es} from './elastic.js';
import {redis,mailQueue,reserve,workerConnection,finishPace} from './queue.js';
const id=randomUUID().replaceAll('-','');
const queueName='smoke-'+id;
const senderKey='smoke-'+id;
const sleep=(ms:number)=>new Promise(r=>setTimeout(r,ms));
const queue=new Queue(queueName,{connection:redis});
let worker:Worker|undefined,events:QueueEvents|undefined;
const workerRedis=workerConnection();
try{
 assert.equal((await pool.query('SELECT 1 AS ok')).rows[0].ok,1);
 assert.equal(await redis.ping(),'PONG');
 await es.ping();
 await pool.query('SELECT 1 FROM emails LIMIT 1');
 console.log('PostgreSQL, Redis, Elasticsearch available; schema exists.');
 // Atomic cross-client limiter behavior, using only disposable sender-specific keys.
 const remainder=Date.now()%3600000;if(remainder>3598000)await sleep(3600000-remainder+50);
 const permits=await Promise.all(Array.from({length:25},()=>reserve(senderKey,2,100)));
 assert.equal(permits.filter(p=>p.allowed).length,1);
 await finishPace(senderKey,100);await sleep(125);
 const second=await reserve(senderKey,2,100);
 assert.equal(second.allowed,true);assert.equal(second.reached,true);
 const third=await reserve(senderKey,2,100);
 assert.equal(third.allowed,false);assert.equal(third.reached,true);assert.equal(third.nextAt,third.hour+3600000);
 console.log('Atomic limiter: concurrent admissions, minimum spacing, hourly cap and deferral verified.');
 // Durable delayed job persists after the producer closes; stable ID deduplicates adds.
 const before=Date.now();
 await queue.add('test',{value:42},{jobId:'stable-job',delay:2000});
 await queue.add('test',{value:99},{jobId:'stable-job',delay:2000});
 assert.equal((await queue.getJob('stable-job'))?.data.value,42);
 await queue.close();
 const reopened=new Queue(queueName,{connection:redis});
 try{
   const job=await reopened.getJob('stable-job');assert.ok(job);
   events=new QueueEvents(queueName,{connection:workerRedis});await events.waitUntilReady();
   worker=new Worker(queueName,async job=>({value:job.data.value,processedAt:Date.now()}),{connection:workerRedis,concurrency:2});
   const result=await job.waitUntilFinished(events,12000);
   assert.equal(result.value,42);assert.ok(result.processedAt>=before+1900);
   assert.equal(await reopened.getCompletedCount(),1);
   console.log('Delayed BullMQ job survived producer restart and was processed once.');
 }finally{await worker?.close();await events?.close();await reopened.obliterate({force:true});await reopened.close()}
}finally{
 await queue.close();await redis.del('rate:{'+senderKey+'}:hour','rate:{'+senderKey+'}:pace');
 await mailQueue.close();await workerRedis.quit();await redis.quit();await pool.end();await es.close();
}
