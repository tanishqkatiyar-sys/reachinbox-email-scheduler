import {ArrowLeft,ExternalLink} from 'lucide-react';
import {type Email,formatDate} from '../api';
import {Icon,PageHead,Pill,ErrorBox,Loading} from '../components/UI';
import {usePolling} from '../hooks/usePolling';
export function Detail({id,onBack}:{id:string;onBack:()=>void}){
 const {data:email,error,loading,reload}=usePolling<Email>('/emails/'+encodeURIComponent(id));
 return <><button className="back" onClick={onBack}><Icon icon={ArrowLeft}/>Back to emails</button><ErrorBox message={error} retry={reload}/>{loading?<Loading/>:email&&<><PageHead title={email.subject} subtitle="Message details"/><article className="detail"><div className="detail-header"><div className="avatar">{email.sender[0].toUpperCase()}</div><div className="grow"><strong>{email.sender}</strong><div className="detail-meta">To: {email.to}<br/>{formatDate(email.sentAt||email.scheduledAt)}</div></div><Pill status={email.status}/></div><p className="details-body">{email.body}</p><div className="note">Job {email.id}<br/>Minimum {email.delaySeconds} second spacing · {email.hourlyLimit} emails/hour · {email.attempts} delivery attempt(s)</div>{email.error&&<ErrorBox message={email.error}/>} {email.previewUrl&&email.previewUrl.startsWith('https://ethereal.email/')&&<a className="btn outline" href={email.previewUrl} target="_blank" rel="noreferrer">Open Ethereal message <Icon icon={ExternalLink}/></a>}</article></>}</>
}
