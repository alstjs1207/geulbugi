import {spawn} from 'node:child_process';
import {mkdir,mkdtemp,rm} from 'node:fs/promises';
import {homedir,tmpdir,platform} from 'node:os';
import {dirname,join,delimiter,isAbsolute} from 'node:path';
import {OUTPUT_SCHEMAS,writingInstructions} from './protocol.mjs';

export const shellQuote=value=>"'"+value.replace(/'/g,"'\\''")+"'";
export function claudeEnvironment(home,binary,parent=process.env){
 const env=Object.fromEntries(Object.entries(parent).filter(([key])=>!(/^(OPENAI_|AZURE_|ANTHROPIC_|CLAUDE_|CODEX_|CHATGPT_)/.test(key))&&key!=='CLAUDECODE'));
 env.CLAUDE_CONFIG_DIR=home;
 env.PATH=[dirname(process.execPath),...(isAbsolute(binary)?[dirname(binary)]:[]),parent.PATH??''].filter(Boolean).join(delimiter);
 return env;
}
export function claudeLoginCommand(binary,home,os=platform()){
 if(os==='win32')return `$env:CLAUDE_CONFIG_DIR='${home.replace(/'/g,"''")}'; & '${binary.replace(/'/g,"''")}' auth login`;
 return `CLAUDE_CONFIG_DIR=${shellQuote(home)} ${shellQuote(binary)} auth login`;
}
export class ClaudeHost{
 jobs=new Map();cancelled=new Set();running=null;loginWatch=null;loginEpoch=0;
 constructor({binary='claude',home=join(homedir(),'.geulbugi','claude'),spawnProcess=spawn,os=platform(),onAccount=()=>{}}={}){this.binary=binary;this.home=home;this.spawnProcess=spawnProcess;this.os=os;this.onAccount=onAccount;}
 async command(args,{input='',cwd=this.home,timeout=20000,id,stream=false,json=true,signal,reportResearch=false}={}){
  await mkdir(this.home,{recursive:true,mode:0o700});
  signal?.throwIfAborted();
  if(id&&this.cancelled.has(id))throw new Error('cancelled');
  return new Promise((resolve,reject)=>{
   let child;try{child=this.spawnProcess(this.binary,args,{cwd,env:claudeEnvironment(this.home,this.binary),stdio:['pipe','pipe','pipe'],windowsHide:true});}catch(error){reject(error);return;}
   let output='',buffer='',result,bytes=0,done=false,onAbort,researchUsed=false;
   const settle=(error,value)=>{if(done)return;done=true;clearTimeout(timer);if(onAbort)signal?.removeEventListener('abort',onAbort);if(id)this.jobs.delete(id);error?reject(error):resolve(value);};
   const stop=error=>{settle(error);child.kill();};
   const timer=setTimeout(()=>stop(new Error('Claude request timeout')),timeout);
   if(id)this.jobs.set(id,{cancel:()=>stop(new Error('cancelled'))});
   child.on('error',error=>settle(error));child.stdin.on('error',()=>{});
   child.stdout.setEncoding('utf8');
   // stderr can contain account details or prompt contents. Never relay it.
   child.stderr.on('data',()=>{});
   const consume=line=>{if(!line.trim())return;try{const item=JSON.parse(line);if(item.type==='assistant'&&item.message?.content?.some(block=>block.type==='tool_use'&&['WebSearch','WebFetch'].includes(block.name)))researchUsed=true;if(item.type==='result')result=item;}catch{stop(new Error('Invalid Claude output'));}};
   child.stdout.on('data',chunk=>{
    bytes+=Buffer.byteLength(chunk);if(bytes>8*1024*1024){stop(new Error('Claude output too large'));return;}
    if(stream){buffer+=chunk.toString('utf8');let at;while((at=buffer.indexOf('\n'))>=0){consume(buffer.slice(0,at));buffer=buffer.slice(at+1);}}
    else output+=chunk.toString('utf8');
   });
   child.on('close',code=>{
    if(done)return;
    if(stream){if(buffer.trim())consume(buffer);if(done)return;
     if(result?.is_error||result?.subtype!=='success'||code!==0){const detail=JSON.stringify(result??{});settle(new Error(/rate.?limit|quota|usage.?limit|429/i.test(detail)?'quota':/auth|login|sign.?in|401/i.test(detail)?'login required':'Claude generation failed'));return;}
     if(!result.structured_output||typeof result.structured_output!=='object'){settle(new Error('Missing Claude structured output'));return;}
     settle(null,{output:result.structured_output,...(reportResearch?{researchUsed}:{})});
    }else{try{settle(null,{code,output:json?(output.trim()?JSON.parse(output):{}):output});}catch{settle(new Error('Invalid Claude command output'));}}
   });
   onAbort=()=>stop(new Error('cancelled'));signal?.addEventListener('abort',onAbort,{once:true});if(signal?.aborted){onAbort();return;}
   child.stdin.end(input);
  });
 }
 async status(signal){
  const result=await this.command(['auth','status'],{signal});
  if(![0,1].includes(result.code)||typeof result.output.loggedIn!=='boolean')throw new Error('Invalid Claude authentication status');
  return {state:result.output.loggedIn?'connected':'signed-out',checkedAt:new Date().toISOString(),features:['writing-review-v1','writing-flexible-v1','claude-provider-v1','login-auto-check-v1']};
 }
 stopLoginWatch(){
  this.loginEpoch++;const watch=this.loginWatch;this.loginWatch=null;if(!watch)return;
  clearTimeout(watch.timer);clearTimeout(watch.deadline);watch.controller.abort();
 }
 startLoginWatch(){
  this.stopLoginWatch();const watch={controller:new AbortController(),timer:null,deadline:null};this.loginWatch=watch;
  const poll=async()=>{
   if(this.loginWatch!==watch)return;
   try{const status=await this.status(watch.controller.signal);if(this.loginWatch!==watch)return;if(status.state==='connected'){this.stopLoginWatch();this.onAccount({success:true});return;}}catch{if(this.loginWatch!==watch)return;}
   // Schedule only after the previous query finishes; never overlap CLI checks.
   watch.timer=setTimeout(()=>void poll(),3000);
  };
  watch.deadline=setTimeout(()=>{if(this.loginWatch!==watch)return;this.stopLoginWatch();this.onAccount({success:false});},15*60*1000);
  watch.timer=setTimeout(()=>void poll(),3000);
 }
 async run(message){
  if(message.action==='cancel'){
   this.cancelled.add(message.targetId);if(this.cancelled.size>100)this.cancelled.delete(this.cancelled.values().next().value);
   this.jobs.get(message.targetId)?.cancel();return {cancelled:true};
  }
  if(message.action==='status')return this.status();
  if(message.action==='login'){
   if(this.running)throw new Error('Generation in progress');
   this.stopLoginWatch();const epoch=this.loginEpoch;
   // Verify the official CLI exists before presenting a login action.
   await this.run({action:'status'});
   if(epoch!==this.loginEpoch)throw new Error('cancelled');
   const command=claudeLoginCommand(this.binary,this.home,this.os);
   let launched=false;
   if(this.os==='darwin'){
    const script=`tell application "Terminal"\nactivate\ndo script ${JSON.stringify(command)}\nend tell`;
    launched=await new Promise(resolve=>{let child;try{child=this.spawnProcess('/usr/bin/osascript',['-e',script],{stdio:'ignore'});}catch{resolve(false);return;}const timer=setTimeout(()=>{child.kill();resolve(false);},5000);child.once('error',()=>{clearTimeout(timer);resolve(false);});child.once('close',code=>{clearTimeout(timer);resolve(code===0);});});
   }
   if(epoch!==this.loginEpoch)throw new Error('cancelled');
   this.startLoginWatch();return {externalLogin:true,launched,loginCommand:command,autoCheck:true};
  }
  if(message.action==='logout'){
   if(this.running)throw new Error('Generation in progress');this.stopLoginWatch();const result=await this.command(['auth','logout'],{json:false});if(result.code!==0)throw new Error('Claude logout failed');return {state:'signed-out'};
  }
  if(message.action!=='generate')throw new Error('Invalid request');
  if(this.running)throw new Error('Generation in progress');if(this.cancelled.has(message.id))throw new Error('cancelled');
  this.running=message.id;let directory;
  try{
   directory=await mkdtemp(join(tmpdir(),'geulbugi-claude-'));
   const content=[{type:'text',text:message.prompt}];
   for(let i=0;i<message.photos.length;i++){
    const photo=message.photos[i],matched=photo.data.match(/^data:(image\/(?:jpeg|png|webp));base64,(.*)$/);
    if(!matched)throw new Error('Invalid photo');content.push({type:'text',text:`사진 묶음 ${photo.group} · 이미지 ${i+1}`},{type:'image',source:{type:'base64',media_type:matched[1],data:matched[2]}});
   }
   const research=message.task==='compose';
   const args=['--safe-mode','--restricted','--setting-sources','','--strict-mcp-config','--mcp-config','{"mcpServers":{}}','--tools',research?'WebSearch,WebFetch':'',...(research?['--allowedTools','WebSearch,WebFetch,StructuredOutput','--permission-mode','dontAsk']:[]),'--no-chrome','--disable-slash-commands','--no-session-persistence','--system-prompt',writingInstructions(message.task),'--input-format','stream-json','--output-format','stream-json','--verbose','--json-schema',JSON.stringify(OUTPUT_SCHEMAS[message.task]),'-p'];
   return await this.command(args,{id:message.id,cwd:directory,timeout:180000,stream:true,reportResearch:research,input:JSON.stringify({type:'user',message:{role:'user',content},parent_tool_use_id:null})+'\n'});
  }finally{this.running=null;this.cancelled.delete(message.id);if(directory)await rm(directory,{recursive:true,force:true});}
 }
 close(){this.stopLoginWatch();for(const job of [...this.jobs.values()])job.cancel();}
}
