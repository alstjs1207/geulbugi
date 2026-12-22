import {currentPhotos,isPhotoUrl,matchesExpected,boundedText,validateAiDraft,validateAiInput,validateAiSettings,writingPrompt,type AiProvider} from '../core/ai-writing';
import {draftQuality,writingContract} from '../core/ai-review';
import type {Snapshot} from '../core/types';
import {nativeRequest,type NativeMessage,type NativeResponse} from './ai-native';
import {loadDatabase} from './storage';
const preparing=new Map<string,AbortController>();
const activeNative=new Map<string,{id:string;provider:AiProvider}>();
class NativeFailure extends Error{constructor(public response:Extract<NativeResponse,{ok:false}>){super(response.error.message);}}
export function trustedAiSender(sender:chrome.runtime.MessageSender):boolean{return sender.id===chrome.runtime.id&&!!sender.url?.startsWith('chrome-extension://'+chrome.runtime.id+'/');}
export async function imageForAi(url:string,signal:AbortSignal):Promise<string>{
 if(!isPhotoUrl(url))throw new Error('네이버 원고에 있는 사진 주소만 사용할 수 있어요.');
 const response=await fetch(url,{credentials:'omit',redirect:'error',cache:'no-store',signal});
 if(!response.ok||!isPhotoUrl(response.url||url)||!/^image\/(jpeg|png|webp)/i.test(response.headers.get('content-type')??''))throw new Error('글에 있는 사진을 읽지 못했어요. 사진 접근 권한과 원고를 확인해 주세요.');
 const reader=response.body?.getReader();if(!reader)throw new Error('사진 자료를 읽지 못했어요.');
 const chunks:Uint8Array<ArrayBuffer>[]= [];let size=0;
 try{while(true){const r=await reader.read();if(r.done)break;size+=r.value.byteLength;if(size>12*1024*1024){await reader.cancel();throw new Error('사진 한 장은 12MB 이하로 사용해 주세요.');}chunks.push(new Uint8Array(r.value));}}finally{reader.releaseLock();}
 const bitmap=await createImageBitmap(new Blob(chunks));
 try{const ratio=Math.min(1,1024/Math.max(bitmap.width,bitmap.height)),canvas=new OffscreenCanvas(Math.max(1,Math.round(bitmap.width*ratio)),Math.max(1,Math.round(bitmap.height*ratio)));const ctx=canvas.getContext('2d');if(!ctx)throw new Error('사진을 준비하지 못했어요.');ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);const blob=await canvas.convertToBlob({type:'image/jpeg',quality:.8});const bytes=new Uint8Array(await blob.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));return 'data:image/jpeg;base64,'+btoa(binary);}finally{bitmap.close();}
}
export async function handleAiNative(request:NativeMessage){
 if(!request||typeof request.id!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(request.id)||!['status','login','logout','generate','cancel'].includes(request.action))throw new Error('AI 요청을 확인해 주세요.');
 if(request.provider!==undefined&&!['codex','claude'].includes(request.provider))throw new Error('사용할 AI를 확인해 주세요.');
 if(request.action==='cancel'){preparing.get(request.targetId??'')?.abort();const active=activeNative.get(request.targetId??'');return nativeRequest({...request,...(active?{provider:active.provider,targetId:active.id}:{})});}
 if(request.action==='generate'&&(!['prompt','style'].includes(request.task??'')||typeof request.prompt!=='string'||request.prompt.length>150000||!Array.isArray(request.photos)||request.photos.length!==0))throw new Error('AI 설정 요청을 확인해 주세요.');
 return nativeRequest(request);
}
export async function generateFromEditor(message:{id:string;input:unknown;settings:unknown;blogUrl:string;expected:Pick<Snapshot,'sessionId'|'documentKey'|'revision'>;windowId?:number},read:()=>Promise<Snapshot>){
 if(typeof message.id!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(message.id)||preparing.has(message.id))throw new Error('같은 생성을 이미 실행하고 있어요.');
 const controller=new AbortController();let timeout=setTimeout(()=>controller.abort(),40000);preparing.set(message.id,controller);
 try{
  const input=validateAiInput(message.input),settings=validateAiSettings(message.settings),db=await loadDatabase();
  if(!input.topic.trim()||message.blogUrl!==db.settings.blogUrl)throw new Error('주제와 선택한 블로그를 다시 확인해 주세요.');
  const snapshot=await read();if(!snapshot.editable||snapshot.issue||snapshot.uploadBusy||snapshot.mediaPending||!matchesExpected(snapshot,message.expected))throw new Error('본문이나 편집 탭이 바뀌었어요. 글 정보를 다시 확인해 주세요.');
  if(!snapshot.capabilities?.includes('ai-writing'))throw new Error('확장 프로그램과 네이버 글쓰기 탭을 새로고침해 주세요.');
  const photos=currentPhotos(snapshot);
  let total=0;const prepared:{group:number;data:string}[]=[];
  try{
   if(photos.length>20)throw new Error('AI 글쓰기는 사진 20장까지 사용할 수 있어요.');
   for(const photo of photos){
    controller.signal.throwIfAborted();
    const data=await imageForAi(photo.url,controller.signal);
    total+=data.length;
    if(total>(settings.provider==='claude'?8:16)*1024*1024)throw new Error('AI에 보낼 사진 자료가 너무 커요. 원고의 사진 수를 줄인 뒤 다시 시도해 주세요.');
    prepared.push({group:photo.group,data});
   }
  }catch(error){
   controller.signal.throwIfAborted();
   return {ok:false as const,error:{code:'photo',message:error instanceof Error?error.message:'글에 있는 사진을 읽지 못했어요.'}};
  }
  controller.signal.throwIfAborted();const current=await read();if(!matchesExpected(current,message.expected))throw new Error('사진을 준비하는 동안 본문이 바뀌었어요. 다시 확인해 주세요.');
  clearTimeout(timeout);
  const provider=settings.provider??'codex';
  timeout=setTimeout(()=>{controller.abort();const active=activeNative.get(message.id);if(active)void nativeRequest({id:crypto.randomUUID(),provider:active.provider,action:'cancel',targetId:active.id});},10*60*1000);
  async function request(request:Omit<NativeMessage,'id'>){
   controller.signal.throwIfAborted();const id=crypto.randomUUID();activeNative.set(message.id,{id,provider});
   try{const result=await nativeRequest({...request,id,provider});controller.signal.throwIfAborted();if(!result.ok)throw new NativeFailure(result);return result.result;}finally{if(activeNative.get(message.id)?.id===id)activeNative.delete(message.id);}
  }
  const status=await request({action:'status'});
  if(!Array.isArray(status.features)||!status.features.includes('writing-flexible-v1')||provider==='claude'&&status.provider!=='claude')return {ok:false as const,error:{code:'host-update',message:'새 AI 글쓰기를 사용하려면 연결 프로그램을 업데이트해 주세요.'}};
  const groups=snapshot.blocks.filter(b=>b.photo).length,contract=writingContract(settings,input),prompt=writingPrompt(settings,input,message.blogUrl,groups);
  function progress(stage:'draft'|'checking'){try{void chrome.runtime.sendMessage({type:'AI_WRITING_PROGRESS',id:message.id,stage}).catch(()=>{});}catch{}}
  progress('draft');
  const result=await request({action:'generate',task:'compose',photos:prepared,prompt:prompt+'\n분량·형식 목표(JSON, 삽입 차단 조건이 아님):\n'+JSON.stringify(contract)});
  controller.signal.throwIfAborted();
  const output=result.output as {status?:unknown;message?:unknown};
  if(!output||!['ready','refused'].includes(String(output.status)))throw new Error('AI 응답 형식을 확인하지 못했어요. 다시 시도해 주세요.');
  if(output.status==='refused')return {ok:false as const,error:{code:'safety',message:boundedText(output.message,1000,'AI 안내').trim()||'AI 서비스의 안전 정책에 따라 이 요청을 작성하지 않았어요.'}};
  const draft=validateAiDraft(output,groups),quality=draftQuality(draft,contract);
  progress('checking');
  const latest=await read();controller.signal.throwIfAborted();if(!matchesExpected(latest,message.expected))throw new Error('작성하는 동안 원고가 바뀌어 본문에 넣지 않았어요. 원고를 확인한 뒤 다시 시도해 주세요.');
  return {ok:true as const,result:{output:draft,quality}};
 }catch(error){if(error instanceof NativeFailure)return error.response;throw error;}finally{clearTimeout(timeout);preparing.delete(message.id);activeNative.delete(message.id);}
}
