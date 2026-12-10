import { z } from 'zod';
const emailPattern=/[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
export function parseEmails(text:string):string[]{
 return [...new Set((text.match(emailPattern)??[]).map(e=>e.toLowerCase()).filter(e=>z.string().email().safeParse(e).success))];
}
export const scheduleSchema=z.object({
 senderId:z.string().min(1).max(60), recipients:z.array(z.string().email().max(254)).min(1).max(10000).transform(xs=>[...new Set(xs.map(x=>x.toLowerCase()))]),
 subject:z.string().trim().min(1).max(250).refine(s=>!/[\r\n]/.test(s),'Subject cannot contain line breaks'),
 body:z.string().trim().min(1).max(50000),
 startAt:z.string().datetime({offset:true}), delaySeconds:z.number().int().min(1).max(86400),
 hourlyLimit:z.number().int().min(1).max(100000)
});
export function scheduleTimes(start:number,n:number,delaySeconds:number):number[]{
 return Array.from({length:n},(_,i)=>start+i*delaySeconds*1000);
}
export function isFinal(status:string){return ['sent','failed','uncertain'].includes(status)}
