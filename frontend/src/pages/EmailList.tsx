import {useEffect,useState} from 'react';
import {Clock,Plus,Search,RefreshCw,Check,AlertCircle,ChevronLeft,ChevronRight} from 'lucide-react';
import {type Email,type EmailsResponse,type Stats,formatDate} from '../api';
import {Icon,Button,PageHead,Stat,ErrorBox,Empty,Pill} from '../components/UI';
import {usePolling} from '../hooks/usePolling';
function EmailListSkeleton() {
 return <div className="mail-skeleton" role="status" aria-live="polite">
   <span className="skeleton-label">Loading emails…</span>
   <div aria-hidden="true">
     {Array.from({length: 6}, (_, i) => <div className="skeleton-row" key={i}>
       <span className="skeleton-bar"/><span className="skeleton-bar"/>
       <span className="skeleton-bar"/><span className="skeleton-bar"/>
     </div>)}
   </div>
 </div>
}
export function EmailList({view,stats,onCompose,onDetail}:{view:'scheduled'|'sent';stats:Stats|null;onCompose:()=>void;onDetail:(email:Email)=>void}){
 const [search,setSearch]=useState(''),[q,setQ]=useState(''),[status,setStatus]=useState('all'),[page,setPage]=useState(0);
 useEffect(()=>{const id=setTimeout(()=>{setQ(search.trim());setPage(0)},300);return()=>clearTimeout(id)},[search]);
 const params=new URLSearchParams({view,status,q,limit:'25',offset:String(page*25)});
 const {data,loading,error,reload}=usePolling<EmailsResponse>('/emails?'+params.toString());
 const s=stats?.counts;const sent=view==='sent';const options=sent?['sent','failed','uncertain']:['scheduled','sending'];
 return <><PageHead title={sent?'Sent emails':'Scheduled emails'} subtitle={sent?'Review completed delivery attempts, outcomes and Ethereal previews.':'Manage upcoming emails and monitor your sending schedule.'}><Button icon={Plus} variant="primary" onClick={onCompose}>Compose new email</Button></PageHead><div className="stats"><Stat label="Scheduled" value={s?s.scheduled+s.sending:'—'} icon={Clock}/><Stat label="Sent" value={s?.sent??'—'} icon={Check}/><Stat label="Failed / uncertain" value={s?s.failed+s.uncertain:'—'} icon={AlertCircle}/></div><section className="panel"><div className="panel-heading"><h2>{sent?'Delivery history':'Upcoming emails'}</h2><span className="tag">{q?'Elasticsearch search':'Live workspace'}</span></div><div className="toolbar"><div className="search"><Icon icon={Search}/><input aria-label="Search emails" placeholder="Search recipient, subject or message" value={search} onChange={e=>setSearch(e.target.value)}/></div><select aria-label="Filter status" value={status} onChange={e=>{setStatus(e.target.value);setPage(0)}}><option value="all">All statuses</option>{options.map(s=><option key={s} value={s}>{s[0].toUpperCase()+s.slice(1)}</option>)}</select><button className="iconbtn" aria-label="Refresh emails" onClick={reload}><Icon icon={RefreshCw}/></button></div><ErrorBox message={error} retry={reload}/>{loading?<EmailListSkeleton/>:data?.emails.length?<div className="tablewrap"><table><thead><tr><th>Recipient</th><th>Subject</th><th>{sent?'Sent time':'Scheduled time'}</th><th>Status</th><th></th></tr></thead><tbody>{data.emails.map(email=><tr key={email.id} tabIndex={0} role="button" onClick={()=>onDetail(email)} onKeyDown={e=>{if(e.key==='Enter')onDetail(email)}}><td><strong>{email.to}</strong><div className="excerpt">From: {email.sender}</div></td><td><div className="subject">{email.subject}</div><div className="excerpt">{email.body}</div></td><td>{sent?(email.sentAt?formatDate(email.sentAt):'—'):formatDate(email.scheduledAt)}</td><td><Pill status={email.status}/></td><td><Icon icon={ChevronRight}/></td></tr>)}</tbody></table></div>:!error&&<Empty title={q?'No matching emails':sent?'No sent emails yet':'No scheduled emails'} description={q?'Try another keyword or status.':'Your email jobs will appear here.'}>{!sent&&!q&&<Button variant="outline" icon={Plus} onClick={onCompose}>Compose email</Button>}</Empty>}<div className="foot footer-row"><span>{data?.total??0} emails {data?.source==='elasticsearch'?'· indexed results (eventually consistent)':''}</span><div className="pagination"><button aria-label="Previous page" disabled={page===0} className="iconbtn" onClick={()=>setPage(p=>p-1)}><Icon icon={ChevronLeft}/></button><span>Page {page+1}</span><button aria-label="Next page" disabled={!data||(page+1)*25>=data.total} className="iconbtn" onClick={()=>setPage(p=>p+1)}><Icon icon={ChevronRight}/></button></div></div></section></>
}
