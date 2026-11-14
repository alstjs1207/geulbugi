import {useRef,useState} from 'react';
import {Notice} from './components';

export function BlogSwitcher({blogUrl,blogUrls,onSelect,disabled=false}:{blogUrl:string;blogUrls:string[];onSelect:(url:string)=>Promise<void>;disabled?:boolean}){
 const [saving,setSaving]=useState(false),[error,setError]=useState('');const pending=useRef(false);
 async function select(url:string){
  if(pending.current)return;
  pending.current=true;setSaving(true);setError('');
  try{await onSelect(url);}catch(error){setError(error instanceof Error?error.message:'블로그를 전환하지 못했어요.');}
  finally{pending.current=false;setSaving(false);}
 }
 return <><label className="post-category-filter blog-switcher"><span>내 블로그</span><select aria-label="사용할 블로그" value={blogUrl} disabled={disabled||saving} onChange={event=>void select(event.target.value)}>{blogUrls.map(url=><option key={url} value={url}>{url.split('/').at(-1)}</option>)}</select></label>{saving&&<p className="helper" role="status">블로그를 전환하고 있어요.</p>}{error&&<div role="alert"><Notice tone="warning">{error}</Notice></div>}</>;
}
