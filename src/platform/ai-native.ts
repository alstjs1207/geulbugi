import type {AiConnection,AiProvider} from '../core/ai-writing';
export const AI_HOST_NAME='com.geulbugi.codex';
export type NativeMessage={id:string;provider?:AiProvider;action:'status'|'login'|'logout'|'generate'|'cancel';task?:'compose'|'draft'|'review'|'prompt'|'style';prompt?:string;photos?:{group:number;data:string}[];targetId?:string};
export type NativeResponse={ok:true;result:Record<string,unknown>}|{ok:false;error:{code:string;message:string}};
let port:chrome.runtime.Port|undefined;
let claudeVerified=false;
const pending=new Map<string,{resolve:(value:NativeResponse)=>void;timer:ReturnType<typeof setTimeout>}>();
export async function nativeRequest(message:NativeMessage):Promise<NativeResponse>{
 if(message.provider==='claude'&&(message.action==='status'||!claudeVerified)){
  const status=await requestRaw(message.action==='status'?message:{id:crypto.randomUUID(),provider:'claude',action:'status'});if(!status.ok)return status;
  if(status.result.provider!=='claude'||!Array.isArray(status.result.features)||!status.result.features.includes('claude-provider-v1'))return {ok:false,error:{code:'host-update',message:'Claude 연결을 사용하려면 AI 연결 프로그램을 업데이트해 주세요.'}};
  claudeVerified=true;
  if(message.action==='status')return status;
 }
 return requestRaw(message);
}
function requestRaw(message:NativeMessage):Promise<NativeResponse>{
 if(pending.has(message.id))return Promise.resolve({ok:false,error:{code:'busy',message:'같은 요청을 이미 실행하고 있어요.'}});
 return new Promise(resolve=>{
  const timer=setTimeout(()=>{pending.delete(message.id);resolve({ok:false,error:{code:'connection',message:'AI 응답을 확인하지 못했어요. 연결 확인 후 다시 시도해 주세요.'}});},message.action==='generate'?200000:30000);
  pending.set(message.id,{resolve,timer});
  try{
   if(!port){
    const connected=chrome.runtime.connectNative(AI_HOST_NAME);port=connected;claudeVerified=false;
    connected.onMessage.addListener((reply:{id?:string;event?:string}&NativeResponse)=>{
     if(reply.event==='account'){void chrome.runtime.sendMessage({type:'AI_ACCOUNT_CHANGED'}).catch(()=>{});return;}
     const entry=reply.id?pending.get(reply.id):undefined;if(!entry)return;pending.delete(reply.id!);clearTimeout(entry.timer);entry.resolve(reply);
    });
    connected.onDisconnect.addListener(()=>{const error=chrome.runtime.lastError?.message??'';if(port===connected){port=undefined;claudeVerified=false;}for(const entry of pending.values()){clearTimeout(entry.timer);entry.resolve({ok:false,error:{code:/host.*not found|not registered|specified native messaging host/i.test(error)?'missing':'connection',message:/host.*not found|not registered|specified native messaging host/i.test(error)?'AI 연결 프로그램이 필요해요. 설치 안내를 확인해 주세요.':'AI 연결이 끊겼어요. 입력은 유지돼요. 연결을 확인해 주세요.'}});}pending.clear();});
   }
   port.postMessage(message);
  }catch{clearTimeout(timer);pending.delete(message.id);resolve({ok:false,error:{code:'missing',message:'AI 연결 프로그램이 필요해요. 설치 안내를 확인해 주세요.'}});}
 });
}
export const disconnected=(message:string):AiConnection=>({state:'missing',message});
