import {useState,useEffect,useCallback,useRef} from 'react';
import {type User,type Stats,type SenderSettings} from './api';
import type {View} from './types';
import {Sidebar} from './components/Sidebar';
import {Loading,ErrorBox} from './components/UI';
import {usePolling} from './hooks/usePolling';
import {EmailList} from './pages/EmailList';
import {Compose} from './pages/Compose';
import {QueueView} from './pages/QueueView';
import {SettingsView} from './pages/SettingsView';
import {Detail} from './pages/Detail';
export function Dashboard({user,admin,onLogout}:{user:User;admin:boolean;onLogout:()=>void}){
 const [view,setView]=useState<View>('scheduled'),[previous,setPrevious]=useState<View>('scheduled'),[detailId,setDetailId]=useState(''),[toast,setToast]=useState('');
 const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const stats=usePolling<Stats>('/queue',3000);
 const senders=usePolling<SenderSettings>('/senders',0);
 const notify=useCallback((message:string)=>{setToast(message);clearTimeout(timer.current);timer.current=setTimeout(()=>setToast(''),4000)},[]);
 useEffect(()=>{const q=new URLSearchParams(location.search);if(q.has('slack')){const result=q.get('slack');notify(result==='connected'?'Slack connected successfully.':'Slack connection failed. Check configuration and retry.');setView('settings');history.replaceState(null,'',location.pathname)}return()=>clearTimeout(timer.current)},[notify]);
 const navigate=(v:View)=>{setView(v);window.scrollTo(0,0)};
 const onScheduled=(count:number)=>{notify(count+' email(s) scheduled.');stats.reload();navigate('scheduled')};
 return <div className="shell"><Sidebar user={user} view={view} stats={stats.data} onNavigate={navigate} onLogout={onLogout}/><main className="main">{view==='scheduled'||view==='sent'?<EmailList key={view} view={view} stats={stats.data} onCompose={()=>navigate('compose')} onDetail={e=>{setPrevious(view);setDetailId(e.id);navigate('detail')}}/>:view==='compose'?senders.loading?<Loading/>:senders.data?<Compose settings={senders.data} onScheduled={onScheduled} onBack={()=>navigate('scheduled')}/>:<ErrorBox message={senders.error||'Sender list unavailable'} retry={senders.reload}/>:view==='queue'?<QueueView stats={stats.data} loading={stats.loading} error={stats.error} reload={stats.reload}/>:view==='settings'?<SettingsView user={user} admin={admin} notify={notify}/>:<Detail id={detailId} onBack={()=>navigate(previous)}/>}</main>{toast&&<div role="status" className="toast">{toast}</div>}</div>
}
