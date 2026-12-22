import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {homedir,tmpdir} from 'node:os';
import {join,resolve,dirname,delimiter,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {FrameReader,encodeFrame,validateMessage,OUTPUT_SCHEMAS,classifyError,writingInstructions} from './protocol.mjs';
import {ClaudeHost} from './claude.mjs';

export function codexEnvironment(home,binary,parent=process.env){
 const env=Object.fromEntries(Object.entries(parent).filter(([key])=>!(/^(OPENAI_|AZURE_|ANTHROPIC_|CODEX_|CHATGPT_)/.test(key))));
 env.CODEX_HOME=home;
 // GUI-launched Chrome does not inherit the terminal's Node search path.
 // Official npm Codex launchers use /usr/bin/env node even with an absolute CLI path.
 env.PATH=[dirname(process.execPath),...(isAbsolute(binary)?[dirname(binary)]:[]),parent.PATH??''].filter(Boolean).join(delimiter);
 return env;
}

// Credentials are managed only by the official binary in a separate home.
export class CodexClient{
 pending=new Map();listeners=new Set();sequence=0;child=null;ready=null;
 constructor({binary='codex',home=join(homedir(),'.geulbugi','codex'),spawnProcess=spawn}={}){this.binary=binary;this.home=home;this.spawnProcess=spawnProcess;}
 async start(){
  this.ready??=(async()=>{
   await mkdir(this.home,{recursive:true,mode:0o700});
   // Do not inherit API keys, endpoints, or the user's Codex home/config.
   const env=codexEnvironment(this.home,this.binary);
   this.child=this.spawnProcess(this.binary,['app-server','-c','features.view_image=false','-c','features.shell_snapshot=false','-c','features.shell_tool=false','-c','features.unified_exec=false','-c','features.multi_agent=false','-c','web_search="disabled"'],{env,stdio:['pipe','pipe','pipe'],windowsHide:true});
   const fail=()=>{for(const item of this.pending.values()){clearTimeout(item.timer);item.reject(new Error('Codex connection closed'));}this.pending.clear();this.ready=null;};
   this.child.on('error',fail);this.child.on('exit',fail);this.child.stdin.on('error',fail);
   this.child.stderr.on('data',()=>{}); // Never print credentials or user content.
   createInterface({input:this.child.stdout}).on('line',line=>{try{this.receive(JSON.parse(line));}catch{}});
   await this.request('initialize',{clientInfo:{name:'geulbugi',title:'Geulbugi AI Writing',version:'1.4.0'}});
   this.send({method:'initialized',params:{}});
  })();return this.ready;
 }
 send(value){if(!this.child?.stdin.writable)throw new Error('Codex connection closed');this.child.stdin.write(JSON.stringify(value)+'\n');}
 request(method,params,timeout=20000){const id=++this.sequence;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{this.pending.delete(id);reject(new Error('Codex request timeout'));},timeout);this.pending.set(id,{resolve,reject,timer});try{this.send({id,method,params});}catch(e){clearTimeout(timer);this.pending.delete(id);reject(e);}});}
 receive(message){
  const pending=this.pending.get(message.id);if(pending){this.pending.delete(message.id);clearTimeout(pending.timer);message.error?pending.reject(new Error(message.error.message??'Codex error')):pending.resolve(message.result);return;}
  // The writer never grants filesystem, command, tool, or approval requests.
  if(message.id!==undefined&&message.method){this.send({id:message.id,error:{code:-32601,message:'Tools and approvals are not available in Geulbugi writing'}});return;}
  for(const listener of this.listeners)listener(message);
 }
 close(){this.child?.kill();for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(new Error('Codex connection closed'));}this.pending.clear();this.listeners.clear();}
}
export class CodexHost{
 jobs=new Map();cancelled=new Set();loginId=null;loginTimer=null;running=null;
 constructor({client=new CodexClient(),send=()=>{}}={}){this.client=client;this.send=send;client.listeners.add(m=>this.notification(m));}
 notification(message){
  if(message.method==='account/login/completed'){this.loginId=null;clearTimeout(this.loginTimer);this.send({event:'account',success:!!message.params?.success});}
  for(const job of this.jobs.values()){
   if(message.params?.threadId!==job.threadId)continue;
   if(['item/started','item/completed'].includes(message.method)&&message.params.item?.type==='webSearch')job.researchUsed=true;
   if(message.method==='item/completed'&&message.params.item?.type==='agentMessage')job.text=message.params.item.text;
   if(message.method==='item/agentMessage/delta')job.delta=(job.delta??'')+message.params.delta;
   if(message.method==='turn/started'){job.turnId=message.params.turn?.id;}
   if(message.method==='turn/completed'){
    const turn=message.params.turn;if(turn?.status==='completed'){try{job.resolve(JSON.parse(job.text??job.delta??''));}catch{job.reject(new Error('Invalid Codex output'));}}
    else job.reject(new Error(turn?.error?.message??turn?.status??'Codex generation failed'));
   }
  }
 }
 async handle(raw){let message;try{message=validateMessage(raw);const result=await this.run(message);this.send({id:message.id,ok:true,result});}catch(error){this.send({id:message?.id??(typeof raw?.id==='string'?raw.id.slice(0,100):''),ok:false,error:classifyError(error)});}}
 async run(message){
  await this.client.start();
  if(message.action==='status'){const result=await this.client.request('account/read',{refreshToken:false});return {state:result.account?'connected':'signed-out',checkedAt:new Date().toISOString(),features:['writing-review-v1','writing-flexible-v1']};}
  if(message.action==='login'){
   if(this.running)throw new Error('Generation in progress');
   if(this.loginId)await this.client.request('account/login/cancel',{loginId:this.loginId});
   const result=await this.client.request('account/login/start',{type:'chatgpt',useHostedLoginSuccessPage:true,appBrand:'codex'});const url=new URL(result.authUrl);
   if(url.protocol!=='https:'||!['auth.openai.com','chatgpt.com','auth0.openai.com'].includes(url.hostname))throw new Error('Invalid login URL');
   this.loginId=result.loginId;clearTimeout(this.loginTimer);this.loginTimer=setTimeout(()=>{if(this.loginId)void this.client.request('account/login/cancel',{loginId:this.loginId}).catch(()=>{});this.loginId=null;},15*60*1000);
   return {authUrl:url.href}; // No tokens are returned to Chrome.
  }
  if(message.action==='logout'){if(this.running)throw new Error('Generation in progress');if(this.loginId)await this.client.request('account/login/cancel',{loginId:this.loginId});this.loginId=null;clearTimeout(this.loginTimer);await this.client.request('account/logout',{});return {state:'signed-out'};}
  if(message.action==='cancel'){this.cancelled.add(message.targetId);if(this.cancelled.size>100)this.cancelled.delete(this.cancelled.values().next().value);const job=this.jobs.get(message.targetId);if(job){job.cancelled=true;job.reject(new Error('cancelled'));if(job.threadId&&job.turnId)await this.client.request('turn/interrupt',{threadId:job.threadId,turnId:job.turnId}).catch(()=>this.client.close());}return {cancelled:true};}
  if(this.running)throw new Error('Generation in progress');
  if(this.cancelled.has(message.id))throw new Error('cancelled');
  this.running=message.id;
  let directory,timer,job;
  try{
   directory=await mkdtemp(join(tmpdir(),'geulbugi-writing-'));
   const account=await this.client.request('account/read',{refreshToken:false});if(!account.account)throw new Error('login required');
   const models=await this.client.request('model/list',{});const available=models.data??[];const model=available.find(m=>m.isDefault)??available[0];if(!model)throw new Error('No available model');
   const result=await this.client.request('thread/start',{cwd:directory,model:model.model??model.id,approvalPolicy:'never',sandbox:'read-only',ephemeral:true,baseInstructions:writingInstructions(message.task),config:{'features.view_image':false,'features.shell_snapshot':false,'features.shell_tool':false,'features.unified_exec':false,'features.multi_agent':false,web_search:message.task==='compose'?'live':'disabled',mcp_servers:{}}});
   if(this.cancelled.has(message.id))throw new Error('cancelled');
   let resolveJob,rejectJob;
   const completed=new Promise((resolve,reject)=>{resolveJob=resolve;rejectJob=reject;});void completed.catch(()=>{});
   // A turn can complete before turn/start resolves, so register first.
   job={threadId:result.thread.id,resolve:resolveJob,reject:rejectJob};this.jobs.set(message.id,job);
   const input=[{type:'text',text:message.prompt}];
   for(let i=0;i<message.photos.length;i++){const photo=message.photos[i],path=join(directory,`photo-${i}.jpg`);await writeFile(path,Buffer.from(photo.data.split(',')[1],'base64'),{mode:0o600});input.push({type:'text',text:`사진 묶음 ${photo.group} · 이미지 ${i+1}`},{type:'localImage',path});}
   if(this.cancelled.has(message.id))throw new Error('cancelled');
   timer=setTimeout(()=>{job.cancelled=true;if(job.turnId)void this.client.request('turn/interrupt',{threadId:job.threadId,turnId:job.turnId}).catch(()=>{});job.reject(new Error('Codex request timeout'));},180000);
   const start=this.client.request('turn/start',{threadId:job.threadId,input,approvalPolicy:'never',sandboxPolicy:{type:'readOnly',networkAccess:false},outputSchema:OUTPUT_SCHEMAS[message.task]});
   void start.then(r=>{job.turnId=r.turn.id;if(job.cancelled)void this.client.request('turn/interrupt',{threadId:job.threadId,turnId:job.turnId}).catch(()=>{});},rejectJob);
   const output=await completed;if(job.cancelled)throw new Error('cancelled');return {output,...(message.task==='compose'?{researchUsed:!!job.researchUsed}:{})};
  }finally{clearTimeout(timer);this.jobs.delete(message.id);this.cancelled.delete(message.id);this.running=null;if(directory)await rm(directory,{recursive:true,force:true});}
 }
 close(){clearTimeout(this.loginTimer);for(const job of this.jobs.values())job.reject(new Error('cancelled'));this.client.close();}
}
export class NativeHost{
 constructor({client=new CodexClient(),claude=new ClaudeHost({binary:process.env.GEULBUGI_CLAUDE_BIN||'claude'}),send=()=>{}}={}){
  this.send=send;this.claude=claude;this.claude.onAccount=result=>send({event:'account',provider:'claude',success:!!result.success});this.codex=new CodexHost({client,send:m=>send({...m,provider:'codex'})});
 }
 async run(message){
  const provider=message.provider??'codex';if(!['codex','claude'].includes(provider))throw new Error('Invalid provider');
  const result=await (provider==='claude'?this.claude:this.codex).run(message);
  return message.action==='status'?{...result,provider}:result;
 }
 async handle(raw){let message;try{message=validateMessage(raw);this.send({id:message.id,ok:true,result:await this.run(message)});}catch(error){this.send({id:message?.id??(typeof raw?.id==='string'?raw.id.slice(0,100):''),ok:false,error:classifyError(error,message?.provider)});}}
 close(){this.codex.close();this.claude.close();}
}
async function main(){
 const origin=process.argv[2],allowed=process.env.GEULBUGI_EXTENSION_ID;
 if(!allowed||origin!==`chrome-extension://${allowed}/`){process.stderr.write('Geulbugi extension origin is not allowed.\n');process.exitCode=1;return;}
 const host=new NativeHost({client:new CodexClient({binary:process.env.GEULBUGI_CODEX_BIN||'codex'}),send:value=>process.stdout.write(encodeFrame(value))});
 const reader=new FrameReader();process.stdin.on('data',chunk=>{try{for(const message of reader.push(chunk))void host.handle(message);}catch{host.close();process.exitCode=1;process.stdin.destroy();}});
 process.stdin.on('end',()=>host.close());process.on('SIGTERM',()=>{host.close();process.exit();});
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))void main();
