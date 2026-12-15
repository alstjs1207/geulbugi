import { nativeCategoryRequest, nativeCategoryResponse, NATIVE_CATEGORY_META, NATIVE_CATEGORY_TEXT_LIMIT, writingBlogUrl, type NativeCategoryRequest, type NativeCategoryState } from '../core/native-category';
import { readPublishCategory } from '../editor/category';

/** Observe existing native reads. Never issue a request, read credentials or mutate an editor. */
export function installNativeCategoryObserver(win:typeof window=window):()=>void {
 if(!writingBlogUrl(win.location.href))return ()=>{};
 const doc=win.document,prototype=win.XMLHttpRequest.prototype;
 const originalOpen=prototype.open,originalSend=prototype.send;
 const requests=new WeakMap<XMLHttpRequest,NativeCategoryRequest>();
 let sequence=0,current:NativeCategoryState|undefined,disposed=false;
 let ownedMeta:HTMLMetaElement|undefined;
 const publish=()=>{
  if(disposed||!current||!doc.head)return;
  if(!ownedMeta?.isConnected){
   // Only the observer's own head element is written, never a body embed.
   ownedMeta=doc.createElement('meta');ownedMeta.name=NATIVE_CATEGORY_META;doc.head.append(ownedMeta);
  }
  const text=JSON.stringify(current);if(ownedMeta.content!==text)ownedMeta.content=text;
 };
 const open=function(this:XMLHttpRequest,...args:Parameters<XMLHttpRequest['open']>){
  const returned=Reflect.apply(originalOpen,this,args);
  requests.delete(this);
  if(args[2]!==false){const request=nativeCategoryRequest(String(args[1]),win.location.href,args[0]);if(request)requests.set(this,request);}
  return returned;
 } as XMLHttpRequest['open'];
 const send=function(this:XMLHttpRequest,...args:Parameters<XMLHttpRequest['send']>){
  const request=requests.get(this);
  if(!request||disposed)return Reflect.apply(originalSend,this,args);
  // Refreshing form defaults is not another document load after a draft was
  // chosen. Its default category must not replace that draft's own metadata.
  if(request.kind==='initial'&&request.documentId==='new'&&current?.documentId.startsWith('temp:'))return Reflect.apply(originalSend,this,args);
  const requestId=++sequence;
  const base={requestId,blogUrl:request.blogUrl,documentId:request.documentId};
  current={...base,phase:'loading'};publish();
  const completed=()=>{
   if(disposed||requestId!==sequence)return;
   let category;
   try {
    const actual=nativeCategoryRequest(this.responseURL||request.url,win.location.href,'GET');
    if(this.status>=200&&this.status<300&&actual?.url===request.url){
     const value=this.responseType==='json'?this.response:this.responseType===''||this.responseType==='text'?(this.responseText.length<=NATIVE_CATEGORY_TEXT_LIMIT?JSON.parse(this.responseText):undefined):undefined;
     category=nativeCategoryResponse(value,request);
    }
   } catch { /* Native failures still reach the native caller unchanged. */ }
   current=category?{...base,phase:'ready',category}:{...base,phase:'unknown'};publish();
  };
  this.addEventListener('loadend',completed,{once:true});
  try{return Reflect.apply(originalSend,this,args);}
  catch(error){this.removeEventListener('loadend',completed);if(requestId===sequence){current={...base,phase:'unknown'};publish();}throw error;}
 } as XMLHttpRequest['send'];
 prototype.open=open;prototype.send=send;
 // A current publish control can be changed after restore. Only changes to
 // that control can supersede native metadata; stale untouched controls cannot.
 const selected='button[data-click-area="tpb*i.category"]';
 const relevant=(node:Node):boolean=>{
  const element=node instanceof win.Element?node:node.parentElement;
  return !!element&&(!!element.closest(selected)||!!element.querySelector(selected));
 };
 const observer=new win.MutationObserver(records=>{
  if(disposed||!current||current.phase==='loading')return;
  if(records.some(record=>!!(record.target instanceof win.Element?record.target:record.target.parentElement)?.closest(selected)||[...record.addedNodes].some(relevant))){
   const category=readPublishCategory(doc,win.location.href);
   if(category&&category.blogUrl===current.blogUrl){current={...current,phase:'ready',category};publish();}
  }
 });
 observer.observe(doc,{subtree:true,childList:true,attributes:true,characterData:true});
 doc.addEventListener('DOMContentLoaded',publish,{once:true});
 return ()=>{
  disposed=true;observer.disconnect();doc.removeEventListener('DOMContentLoaded',publish);
  if(prototype.open===open)prototype.open=originalOpen;if(prototype.send===send)prototype.send=originalSend;
  ownedMeta?.remove();
 };
}
