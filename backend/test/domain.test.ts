import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseEmails,scheduleSchema,scheduleTimes,isFinal} from '../src/domain.js';
test('deduplicates case-insensitive leads parsed from CSV/text',()=>{
 const input='name,email\nA,ALICE@example.com\nB,bob@example.net\nC,alice@example.com\ninvalid';
 assert.deepEqual(parseEmails(input),['alice@example.com','bob@example.net']);
});
test('initial schedule retains recipient ordering and spacing',()=>{
 assert.deepEqual(scheduleTimes(10000,4,2),[10000,12000,14000,16000]);
});
const good={senderId:'sender-1',recipients:['ALICE@example.com','alice@example.com','bob@example.net'],subject:'Test',body:'Test message',startAt:'2030-12-10T12:00:00.000Z',delaySeconds:2,hourlyLimit:2};
test('schedule payload validates and deduplicates addresses',()=>{
 const result=scheduleSchema.parse(good);assert.deepEqual(result.recipients,['alice@example.com','bob@example.net']);
});
test('rejects invalid leads, injection, timing, and throttling fields',()=>{
 for(const bad of [{recipients:['not-an-email']},{recipients:[]},{subject:'Text\r\nBcc: injected@example.com'},{startAt:'tomorrow'},{delaySeconds:0},{delaySeconds:1.2},{hourlyLimit:0},{body:' '}])assert.equal(scheduleSchema.safeParse({...good,...bad}).success,false);
});
test('final/ambiguous outcomes are terminal; in-progress scheduled jobs are not',()=>{
 assert.equal(isFinal('uncertain'),true);assert.equal(isFinal('sent'),true);assert.equal(isFinal('failed'),true);assert.equal(isFinal('scheduled'),false);assert.equal(isFinal('sending'),false);
});
