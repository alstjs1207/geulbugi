import type { EditorCategory } from './types';
import { normalizeCategoryNo } from './blog-categories';

export const NATIVE_CATEGORY_META = 'geulbugi-editor-category';
export const NATIVE_CATEGORY_TEXT_LIMIT = 2 * 1024 * 1024;
export type NativeCategoryState = { requestId:number; phase:'loading'|'ready'|'unknown'; documentId:string; blogUrl:string; category?:EditorCategory };
export type NativeCategoryRequest = { url:string; blogUrl:string; documentId:string; kind:'initial'|'temp'; logNo?:string };
const object = (value:unknown):Record<string,unknown>|undefined => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string,unknown> : undefined;

export function writingBlogUrl(input:string):string|undefined {
 try {
  const url=new URL(input);
  if(url.origin!=='https://blog.naver.com'||url.username||url.password)return;
  const profile=url.pathname.match(/^\/([a-z0-9_-]+)\/postwrite\/?$/iu);
  if(!profile&&!/^\/(?:PostWriteForm|PostUpdateForm)\.naver$/u.test(url.pathname))return;
  const params=url.searchParams.getAll('blogId'),pathId=profile?.[1].toLowerCase();
  if(params.length>1||pathId&&params.length===1&&params[0].toLowerCase()!==pathId)return;
  const id=pathId??params[0]?.toLowerCase()??'';
  if(/^[a-z0-9_-]{2,60}$/u.test(id))return 'https://blog.naver.com/'+id;
 } catch { /* Not a supported writing frame. */ }
}

export function nativeCategoryRequest(input:string,frameUrl:string,method:string):NativeCategoryRequest|undefined {
 try {
  const blogUrl=writingBlogUrl(frameUrl);if(!blogUrl||method.toUpperCase()!=='GET')return;
  const url=new URL(input,frameUrl);
  if(url.origin!=='https://blog.naver.com'||url.username||url.password||url.hash||url.searchParams.getAll('blogId').length!==1||url.searchParams.get('blogId')!==blogUrl.split('/').at(-1))return;
  const kind=url.pathname==='/PostWriteFormManagerOptions.naver'?'initial':url.pathname==='/RabbitTempPostRead.naver'?'temp':undefined;
  if(!kind||url.searchParams.getAll('logNo').length>1)return;
  const logNo=url.searchParams.get('logNo')??undefined;
  if(logNo!==undefined&&!/^\d{1,30}$/u.test(logNo)||kind==='temp'&&!logNo)return;
  return {url:url.href,blogUrl,kind,documentId:kind==='temp'?'temp:'+logNo:logNo?'post:'+logNo:'new',...(logNo?{logNo}:{})};
 } catch { /* Ignore unrelated native traffic. */ }
}

/** Extract only native category fields. Document content and tokens never leave this function. */
export function nativeCategoryResponse(value:unknown,request:NativeCategoryRequest):EditorCategory|undefined {
 try {
  const envelope=object(value),result=object(envelope?.result);
  if(envelope?.isSuccess!==true||!result)return;
  const ownId=request.blogUrl.split('/').at(-1);
  if(result.blogId!==undefined&&result.blogId!==ownId)return;
  let rawId:unknown,name:unknown;
  if(request.kind==='temp') {
   const form=object(result.tempPostFormView),meta=object(form?.postFormMeta);
   if(!meta||String(meta.logNo)!==request.logNo)return;
   rawId=meta.categoryId;
  } else {
   if(result.blogId!==ownId)return;
   const form=object(result.formView),meta=object(form?.postFormMeta),list=object(form?.categoryListFormView);
   rawId=meta?.categoryId;
   if(rawId==null&&request.documentId==='new')rawId=list?.defaultCategoryId;
   if(rawId==null)return;
   const entries=Array.isArray(list?.categoryFormViewList)?list.categoryFormViewList.slice(0,500):[];
   const selected=entries.map(object).find(item=>item&&String(item.categoryNo)===String(rawId));
   name=selected?.categoryName;
  }
  if(rawId==null)return;
  const id=normalizeCategoryNo(rawId);
  return {blogUrl:request.blogUrl,id,...(typeof name==='string'&&name.trim()?{name:name.replace(/\s+/gu,' ').trim().slice(0,200)}:{})};
 } catch { /* Changed or invalid response means unknown, never a guessed category. */ }
}

export function readNativeCategoryMetadata(doc:Document,frameUrl:string):NativeCategoryState|undefined {
 try {
  const blogUrl=writingBlogUrl(frameUrl);if(!blogUrl)return;
  const nodes=doc.head?.querySelectorAll<HTMLMetaElement>('meta[name="'+NATIVE_CATEGORY_META+'"]');
  if(nodes?.length!==1||nodes[0].content.length>2048)return;
  const state=object(JSON.parse(nodes[0].content));
  if(!state||Object.keys(state).some(key=>!['requestId','phase','documentId','blogUrl','category'].includes(key))||state.blogUrl!==blogUrl)return;
  const {requestId,phase,documentId}=state;
  if(typeof requestId!=='number'||!Number.isSafeInteger(requestId)||requestId<1||!['loading','ready','unknown'].includes(String(phase))||typeof documentId!=='string'||!/^(?:new|(?:post|temp):\d{1,30})$/u.test(documentId))return;
  const base={requestId,phase:phase as NativeCategoryState['phase'],documentId,blogUrl};
  if(phase!=='ready')return state.category===undefined?base:undefined;
  const category=object(state.category);
  if(!category||Object.keys(category).some(key=>!['blogUrl','id','name'].includes(key))||category.blogUrl!==blogUrl||typeof category.id!=='string')return;
  const id=normalizeCategoryNo(category.id),name=category.name;
  if(name!==undefined&&(typeof name!=='string'||name.length>200||/[\u0000-\u001f]/u.test(name)))return;
  return {...base,category:{blogUrl,id,...(typeof name==='string'?{name}:{})}};
 } catch { /* Treat page metadata as untrusted data. */ }
}
