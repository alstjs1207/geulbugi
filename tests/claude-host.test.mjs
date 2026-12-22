import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {ClaudeHost,claudeEnvironment,claudeLoginCommand} from '../native/claude.mjs';
import {NativeHost} from '../native/host.mjs';
import {OUTPUT_SCHEMAS,validateMessage} from '../native/protocol.mjs';
function fakeSpawn({hold=false,fail=false}={}){
 const calls=[];let spawned;const ready=new Promise(resolve=>spawned=resolve);
 const spawnProcess=(binary,args,options)=>{
  const child=new EventEmitter();child.stdin=new PassThrough();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>{child.emit('close',143);};
  const call={binary,args,options,child,input:''};calls.push(call);
  if(binary==='/usr/bin/osascript'){queueMicrotask(()=>child.emit('close',0));return child;}
  child.stdin.on('data',chunk=>{call.input+=chunk;});
  child.stdin.on('finish',()=>{spawned();if(hold)return;queueMicrotask(()=>{
   if(args[0]==='auth'){
    if(args[1]==='status')child.stdout.write(JSON.stringify({loggedIn:true,authMethod:'claude.ai',email:'private@example.test',accessToken:'never-relay'}));else child.stdout.write('Successfully logged out.');child.emit('close',0);
   }else{
    const compose=JSON.parse(args[args.indexOf('--json-schema')+1]).properties.status;
    if(compose)child.stdout.write(JSON.stringify({type:'assistant',message:{content:[{type:'tool_use',name:'WebSearch'}]}})+'\n');
    const message={type:'result',subtype:fail?'error_during_execution':'success',is_error:fail,errors:fail?['429 quota private-secret']:[],structured_output:compose?{status:'ready',message:'',title:'정보 글',sections:[{afterPhoto:0,paragraphs:[{kind:'body',text:'공개 자료를 참고한 설명입니다.'}]}]}:{prompt:'한국어 글쓰기 규칙'}};
    const bytes=Buffer.from(JSON.stringify(message)+'\n');const split=bytes.indexOf(Buffer.from('한국'))+1;child.stdout.write(bytes.subarray(0,split));child.stdout.write(bytes.subarray(split));child.emit('close',fail?1:0);
   }
  });});return child;
 };return {spawnProcess,calls,ready};
}
async function fixture(t,options={}){const home=await mkdtemp(join(tmpdir(),'geulbugi-claude-test-')),fake=fakeSpawn(options),host=new ClaudeHost({home,binary:'/official/claude',spawnProcess:fake.spawnProcess,os:'linux'});t.after(async()=>{host.close();await rm(home,{recursive:true,force:true});});return {home,host,...fake};}
test('Claude status exposes connection state without credentials or account identity',async t=>{const {host,calls}=await fixture(t);const status=await host.run({action:'status'});assert.equal(status.state,'connected');assert.ok(status.features.includes('claude-provider-v1'));assert.equal(JSON.stringify(status).includes('never-relay'),false);assert.equal(JSON.stringify(status).includes('private@'),false);assert.deepEqual(calls[0].args,['auth','status']);});
test('Claude generation sends inline images and a schema with tools and persistence disabled',async t=>{
 const {host,calls,home}=await fixture(t);const result=await host.run(validateMessage({id:'write',provider:'claude',action:'generate',task:'prompt',prompt:'사진 자료',photos:[{group:2,data:'data:image/png;base64,YQ=='}]}));assert.deepEqual(result,{output:{prompt:'한국어 글쓰기 규칙'}});
 const c=calls[0];assert.equal(c.options.env.CLAUDE_CONFIG_DIR,home);assert.equal(c.args[c.args.indexOf('--tools')+1],'');for(const flag of ['--safe-mode','--restricted','--strict-mcp-config','--no-session-persistence','--no-chrome'])assert.ok(c.args.includes(flag));assert.equal(c.args.includes('--bare'),false);assert.equal(c.args.includes('--dangerously-skip-permissions'),false);assert.deepEqual(JSON.parse(c.args[c.args.indexOf('--json-schema')+1]),OUTPUT_SCHEMAS.prompt);
 assert.ok(c.args[c.args.indexOf('--system-prompt')+1].includes('StructuredOutput formatter'));
 const input=JSON.parse(c.input);assert.equal(input.message.content[2].source.data,'YQ==');assert.equal(input.message.content[2].source.media_type,'image/png');assert.ok(input.message.content[1].text.includes('2'));
});
test('Claude cancellation interrupts the selected run and prevents late success',async t=>{const {host,ready,calls}=await fixture(t,{hold:true});const running=host.run({id:'write',action:'generate',task:'prompt',prompt:'p',photos:[]});const rejected=assert.rejects(running,/cancelled/);await ready;await host.run({action:'cancel',targetId:'write'});await rejected;assert.equal(host.running,null);assert.equal(calls.length,1);});
test('Claude errors classify quota without exposing the private server message',async t=>{const {host}=await fixture(t,{fail:true});await assert.rejects(host.run({id:'write',action:'generate',task:'prompt',prompt:'p',photos:[]}),error=>error.message==='quota');});
test('official Claude login remains in the CLI and logout accepts its plain-text output',async t=>{const {host,home,calls}=await fixture(t);const login=await host.run({action:'login'});assert.equal(login.externalLogin,true);assert.equal(login.launched,false);assert.equal(login.loginCommand,claudeLoginCommand('/official/claude',home,'linux'));assert.equal(login.accessToken,undefined);assert.deepEqual(await host.run({action:'logout'}),{state:'signed-out'});assert.deepEqual(calls.at(-1).args,['auth','logout']);});
test('macOS login opens only the official CLI command in Terminal',async t=>{const {host,calls}=await fixture(t);host.os='darwin';const result=await host.run({action:'login'});assert.equal(result.launched,true);assert.equal(calls.at(-1).binary,'/usr/bin/osascript');assert.ok(calls.at(-1).args[1].includes('auth login'));assert.ok(calls.at(-1).args[1].includes('tell application "Terminal"'));});
test('provider routing never initializes or logs out Codex for a Claude request',async()=>{let codexStarts=0;const client={listeners:new Set(),start:async()=>{codexStarts++;},close(){}};const requests=[],claude={run:async m=>{requests.push(m);return {state:'connected'};},close(){}};const host=new NativeHost({client,claude});assert.deepEqual(await host.run({provider:'claude',action:'status'}),{state:'connected',provider:'claude'});await host.run({provider:'claude',action:'logout'});assert.equal(codexStarts,0);assert.deepEqual(requests.map(m=>m.action),['status','logout']);assert.throws(()=>validateMessage({id:'x',provider:'other',action:'status'}));host.close();});
test('Claude environment isolates auth homes and inherited endpoint or credential overrides',()=>{const env=claudeEnvironment('/isolated/claude','/official/claude',{PATH:'/usr/bin',ANTHROPIC_API_KEY:'secret',ANTHROPIC_BASE_URL:'https://wrong.test',CLAUDE_CODE_OAUTH_TOKEN:'secret',CLAUDECODE:'1',CLAUDE_CONFIG_DIR:'/original'});assert.equal(env.CLAUDE_CONFIG_DIR,'/isolated/claude');for(const key of ['ANTHROPIC_API_KEY','ANTHROPIC_BASE_URL','CLAUDE_CODE_OAUTH_TOKEN','CLAUDECODE'])assert.equal(env[key],undefined);assert.ok(env.PATH.includes('/official'));});
test('Claude rejects images above its transport budget without reducing Codex limits',()=>{const message={id:'images',action:'generate',task:'draft',prompt:'p',photos:[{group:1,data:'data:image/jpeg;base64,'+'Y'.repeat(9*1024*1024)}]};assert.throws(()=>validateMessage({...message,provider:'claude'}),/Photos too large/);assert.equal(validateMessage({...message,provider:'codex'}).provider,'codex');});
test('official login automatically reports success and stops polling',async t=>{
 const {host}=await fixture(t);t.mock.timers.enable({apis:['setTimeout']});let checks=0;const events=[];host.onAccount=e=>events.push(e);host.status=async()=>({state:++checks===1?'signed-out':'connected'});
 host.startLoginWatch();t.mock.timers.tick(3000);await Promise.resolve();assert.equal(checks,1);assert.equal(events.length,0);t.mock.timers.tick(3000);await Promise.resolve();assert.deepEqual(events,[{success:true}]);assert.equal(host.loginWatch,null);t.mock.timers.tick(60000);assert.equal(checks,2);
});
test('login checks never overlap and a late success cannot revive a closed watcher',async t=>{
 const {host}=await fixture(t);t.mock.timers.enable({apis:['setTimeout']});let checks=0,resolveStatus,signal;const events=[];host.onAccount=e=>events.push(e);host.status=s=>{signal=s;checks++;return new Promise(resolve=>resolveStatus=resolve);};
 host.startLoginWatch();t.mock.timers.tick(3000);t.mock.timers.tick(15000);assert.equal(checks,1);host.close();assert.equal(signal.aborted,true);resolveStatus({state:'connected'});await Promise.resolve();t.mock.timers.tick(60000);assert.equal(checks,1);assert.deepEqual(events,[]);
});
test('login polling ends after fifteen minutes and aborts a pending status check',async t=>{
 const {host}=await fixture(t);t.mock.timers.enable({apis:['setTimeout']});const events=[];let signal,resolveStatus;host.onAccount=e=>events.push(e);host.status=s=>{signal=s;return new Promise(resolve=>resolveStatus=resolve);};
 host.startLoginWatch();t.mock.timers.tick(3000);t.mock.timers.tick(15*60*1000-3000);assert.equal(signal.aborted,true);assert.equal(host.loginWatch,null);assert.deepEqual(events,[{success:false}]);resolveStatus({state:'connected'});await Promise.resolve();assert.deepEqual(events,[{success:false}]);
});
test('logout clears automatic checks and prevents stale connected notifications',async t=>{
 const {host}=await fixture(t);t.mock.timers.enable({apis:['setTimeout']});let resolveStatus;const events=[];host.onAccount=e=>events.push(e);host.status=()=>new Promise(resolve=>resolveStatus=resolve);host.startLoginWatch();t.mock.timers.tick(3000);await host.run({action:'logout'});resolveStatus({state:'connected'});await Promise.resolve();assert.equal(host.loginWatch,null);assert.deepEqual(events,[]);
});
test('aborting a status request terminates its official CLI process',async t=>{
 const {host,ready}=await fixture(t,{hold:true});const controller=new AbortController(),request=host.command(['auth','status'],{signal:controller.signal}),rejected=assert.rejects(request,/cancelled/);await ready;controller.abort();await rejected;
});
test('Claude automatic login emits only a provider-tagged account event through the native host',()=>{
 const events=[],client={listeners:new Set(),close(){}},claude={close(){}};const host=new NativeHost({client,claude,send:e=>events.push(e)});claude.onAccount({success:true,accessToken:'must-not-forward'});assert.deepEqual(events,[{event:'account',provider:'claude',success:true}]);host.close();
});
test('logout during login setup prevents a delayed login response from starting automatic checks',async t=>{
 const {host}=await fixture(t);let resolveStatus;host.status=()=>new Promise(resolve=>resolveStatus=resolve);const login=host.run({action:'login'}),rejected=assert.rejects(login,/cancelled/);await host.run({action:'logout'});resolveStatus({state:'signed-out'});await rejected;assert.equal(host.loginWatch,null);
});

test('Claude compose allows only public research and structured output while other tools remain unavailable',async t=>{
 const {host,calls}=await fixture(t);const result=await host.run(validateMessage({id:'compose',provider:'claude',action:'generate',task:'compose',prompt:'일반 정보 글',photos:[]}));
 assert.equal(result.output.status,'ready');assert.equal(result.researchUsed,true);
 const {args}=calls[0];assert.equal(args[args.indexOf('--tools')+1],'WebSearch,WebFetch');assert.equal(args[args.indexOf('--allowedTools')+1],'WebSearch,WebFetch,StructuredOutput');assert.equal(args[args.indexOf('--permission-mode')+1],'dontAsk');
 assert.ok(args.includes('--restricted'));assert.ok(args.includes('--no-chrome'));assert.equal(args.includes('--dangerously-skip-permissions'),false);assert.deepEqual(JSON.parse(args[args.indexOf('--json-schema')+1]),OUTPUT_SCHEMAS.compose);
});
