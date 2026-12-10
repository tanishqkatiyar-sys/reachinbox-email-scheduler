import {useState,useEffect} from 'react';
import {api} from '../api';
export function usePolling<T>(endpoint:string,interval=5000){
 const [data,setData]=useState<T|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [refresh,setRefresh]=useState(0);
 useEffect(()=>{
  let gone=false;let controller:AbortController|undefined;let inFlight=false;
  const load=async()=>{if(inFlight||gone)return;inFlight=true;controller=new AbortController();
   try{const response=await api<T>(endpoint,{signal:controller.signal});if(!gone){setData(response);setError('');}}
   catch(e){if(!gone&&!(e instanceof DOMException&&e.name==='AbortError'))setError((e as Error).message);}
   finally{inFlight=false;if(!gone)setLoading(false);}
  };
  setLoading(true);setError('');setData(null);void load();const timer=interval?window.setInterval(load,interval):undefined;
  return()=>{gone=true;controller?.abort();if(timer!==undefined)clearInterval(timer)};
 },[endpoint,interval,refresh]);
 return {data,loading,error,reload:()=>setRefresh(n=>n+1)};
}
