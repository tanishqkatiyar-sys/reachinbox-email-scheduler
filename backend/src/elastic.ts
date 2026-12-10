import { Client } from '@elastic/elasticsearch';
import { config } from './config.js';
import { pool, type EmailRow } from './db.js';
export const es=new Client({node:config.ELASTICSEARCH_URL});
export const INDEX='reachinbox-emails-v1';
export async function ensureIndex(){
 try{
  await es.indices.create({index:INDEX,mappings:{properties:{
    userId:{type:'keyword'},status:{type:'keyword'},recipient:{type:'text',fields:{raw:{type:'keyword'}}},sender:{type:'text'},subject:{type:'text'},body:{type:'text'},scheduledAt:{type:'date'},sentAt:{type:'date'}
  }}});
  await pool.query('UPDATE emails SET indexed_revision=0');
 }catch(e:any){if(e?.meta?.body?.error?.type!=='resource_already_exists_exception')throw e}
}
export async function syncIndex(){
 const {rows}=await pool.query<EmailRow>('SELECT * FROM emails WHERE revision>indexed_revision ORDER BY id LIMIT 100');
 if (!rows.length)return;

 const result=await es.bulk({operations:rows.flatMap(row=>[
   {index:{_index:INDEX,_id:row.id,version:Number(row.revision),version_type:'external_gte' as const}},
   {userId:row.user_id,status:row.status,recipient:row.recipient,sender:row.sender_email,subject:row.subject,body:row.body,scheduledAt:row.scheduled_at.toISOString(),sentAt:row.sent_at?.toISOString()??null}
 ])});
 const accepted=rows.filter((row,i)=>{const item=result.items[i]?.index;return !!item&&(item.status===409||!item.error)});
 if(accepted.length)await pool.query('UPDATE emails e SET indexed_revision=GREATEST(indexed_revision,r.revision) FROM unnest($1::uuid[],$2::bigint[]) AS r(id,revision) WHERE e.id=r.id',[accepted.map(r=>r.id),accepted.map(r=>r.revision)]);
 if(accepted.length!==rows.length)throw Error('One or more search index documents failed; retrying');

}
export async function searchIds(userId:string,q:string,statuses:string[],limit:number,offset:number){
 const r=await es.search({index:INDEX,from:offset,size:limit,track_total_hits:true,query:{bool:{filter:[{term:{userId}},{terms:{status:statuses}}],must:[{multi_match:{query:q,fields:['recipient^3','sender','subject^2','body'],type:'phrase_prefix'}}]}},sort:[{scheduledAt:{order:statuses.includes('sent')?'desc':'asc'}},{_score:{order:'desc'}}]});
 return {ids:r.hits.hits.map(h=>h._id).filter((id):id is string=>!!id),total:typeof r.hits.total==='number'?r.hits.total:r.hits.total?.value??0};
}
