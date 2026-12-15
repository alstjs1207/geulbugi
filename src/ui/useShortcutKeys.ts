import {useEffect,useState} from 'react';
import {readShortcutKeys} from '../platform/shortcuts';
import {isExtension} from '../platform/storage';

export function useShortcutKeys(enabled=true){
 const [keys,setKeys]=useState<Record<string,string>|null>(null),[status,setStatus]=useState<'loading'|'ready'|'unavailable'|'error'>('loading'),[retry,setRetry]=useState(0);
 useEffect(()=>{
  if(!enabled)return;
  let active=true,generation=0;
  const refresh=async()=>{
   const request=++generation;setStatus('loading');
   try{const current=await readShortcutKeys();if(active&&request===generation){setKeys(current);setStatus(current===null?'unavailable':'ready');}}
   catch{if(active&&request===generation)setStatus('error');}
  };
  const onFocus=()=>{void refresh();};
  const onVisible=()=>{if(document.visibilityState==='visible')void refresh();};
  const tabActivation=isExtension()?chrome.tabs?.onActivated:undefined;
  void refresh();
  window.addEventListener('focus',onFocus);document.addEventListener('visibilitychange',onVisible);tabActivation?.addListener(onFocus);
  return()=>{active=false;generation++;window.removeEventListener('focus',onFocus);document.removeEventListener('visibilitychange',onVisible);tabActivation?.removeListener(onFocus);};
 },[retry,enabled]);
 return {keys,status,retry:()=>setRetry(value=>value+1)};
}
