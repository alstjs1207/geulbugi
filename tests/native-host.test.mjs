import {dirname,delimiter} from 'node:path';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {FrameReader,encodeFrame,validateMessage,classifyError,OUTPUT_SCHEMAS} from '../native/protocol.mjs';
import {NativeHost,CodexClient,codexEnvironment} from '../native/host.mjs';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

test('native framing handles fragmentation and multiple messages',()=>{const reader=new FrameReader(),a=encodeFrame({id:'a',ok:true}),b=encodeFrame({id:'b',ok:true});assert.deepEqual(reader.push(a.subarray(0,3)),[]);assert.deepEqual(reader.push(Buffer.concat([a.subarray(3),b])).map(v=>v.id),['a','b']);});
test('native framing refuses oversized packets',()=>{const h=Buffer.alloc(4);h.writeUInt32LE(64*1024*1024);assert.throws(()=>new FrameReader().push(h));});
test('messages reject arbitrary actions, file paths, remote photos and unknown tasks',()=>{for(const message of [{id:'x',action:'exec'},{id:'x',action:'generate',task:'draft',prompt:'p',photos:[{group:1,data:'file:///etc/passwd'}]},{id:'x',action:'generate',task:'shell',prompt:'p',photos:[]}])assert.throws(()=>validateMessage(message));});
test('error messages do not leak tokens, paths or model output',()=>{assert.equal(classifyError(new Error('429 quota token=secret')).code,'quota');assert.equal(classifyError(new Error('401 invalid token=secret')).code,'expired');assert.ok(!classifyError(new Error('/private/token=secret')).message.includes('secret'));});
class FakeClient{
 listeners=new Set();calls=[];
 async start(){}
 close(){}
 async request(method,params){this.calls.push({method,params});if(method==='account/read')return {account:{type:'chatgpt'}};if(method==='model/list')return {data:[{id:'available',model:'available',isDefault:true}]};if(method==='thread/start')return {thread:{id:'thread'}};if(method==='turn/start'){
  queueMicrotask(()=>{for(const listener of this.listeners){if(params.outputSchema===OUTPUT_SCHEMAS.compose)listener({method:'item/started',params:{threadId:'thread',item:{type:'webSearch'}}});listener({method:'item/completed',params:{threadId:'thread',item:{type:'agentMessage',text:JSON.stringify({prompt:'작성 규칙'})}}});listener({method:'turn/completed',params:{threadId:'thread',turn:{id:'turn',status:'completed'}}});}});return {turn:{id:'turn'}};
 }if(method==='account/login/start')return {loginId:'login',authUrl:'https://auth.openai.com/authorize?state=test'};return {};}
}
test('structured generation consumes authoritative result without requiring a turn/start response first',async()=>{const client=new FakeClient(),sent=[],host=new NativeHost({client,send:m=>sent.push(m)});await host.handle({id:'req',action:'generate',task:'prompt',prompt:'인터뷰 답변',photos:[]});assert.deepEqual(sent[0],{id:'req',ok:true,result:{output:{prompt:'작성 규칙'}}});const start=client.calls.find(c=>c.method==='thread/start').params;assert.equal(start.approvalPolicy,'never');assert.equal(start.ephemeral,true);assert.equal(start.sandbox,'read-only');const turn=client.calls.find(c=>c.method==='turn/start').params;assert.equal(turn.sandboxPolicy.networkAccess,false);assert.equal(start.config.web_search,'disabled');host.close();});
test('login returns an official URL but no credentials',async()=>{const client=new FakeClient(),host=new NativeHost({client});const result=await host.run({id:'login',action:'login'});assert.ok(result.authUrl.startsWith('https://auth.openai.com/'));assert.equal(result.accessToken,undefined);assert.deepEqual(client.calls.find(c=>c.method==='account/login/start').params,{type:'chatgpt',useHostedLoginSuccessPage:true,appBrand:'codex'});host.close();});
test('login refuses a URL outside official OpenAI auth',async()=>{const client=new FakeClient();client.request=async()=>({loginId:'x',authUrl:'https://evil.test/auth'});const host=new NativeHost({client});await assert.rejects(()=>host.run({id:'login',action:'login'}));host.close();});
test('Codex credentials and environment are isolated and tools cannot gain approval',async()=>{
 const home=await mkdtemp(join(tmpdir(),'geulbugi-native-test-'));let spawnOptions;const child=new EventEmitter();child.stdin=new PassThrough();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>{};
 child.stdin.on('data',data=>{const m=JSON.parse(String(data));if(m.id)queueMicrotask(()=>child.stdout.write(JSON.stringify({id:m.id,result:{}})+'\n'));});
 const previous=process.env.OPENAI_API_KEY;process.env.OPENAI_API_KEY='never-inherit';
 const client=new CodexClient({home,spawnProcess:(_bin,_args,options)=>{spawnOptions=options;return child;}});
 try{await client.start();assert.equal(spawnOptions.env.CODEX_HOME,home);assert.equal(spawnOptions.env.OPENAI_API_KEY,undefined);let response;child.stdin.removeAllListeners('data');child.stdin.on('data',data=>response=JSON.parse(String(data)));client.receive({id:99,method:'item/commandExecution/requestApproval',params:{command:'cat secret'}});assert.equal(response.error.code,-32601);}finally{client.close();if(previous===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=previous;await rm(home,{recursive:true,force:true});}
});
test('a cancellation that arrives during thread setup prevents the model turn',async()=>{const client=new FakeClient();let resume,started;const ready=new Promise(resolve=>started=resolve);const original=client.request.bind(client);client.request=async(method,params)=>{if(method==='thread/start'){started();await new Promise(resolve=>resume=resolve);}return original(method,params);};const host=new NativeHost({client});const generating=host.run({id:'write',action:'generate',task:'prompt',prompt:'답변',photos:[]});await ready;await host.run({id:'cancel',action:'cancel',targetId:'write'});resume();await assert.rejects(generating,/cancelled/);assert.equal(client.calls.some(c=>c.method==='turn/start'),false);host.close();});

test('login remains pending beyond five minutes and cancels at the explicit fifteen-minute limit',async t=>{t.mock.timers.enable({apis:['setTimeout']});const client=new FakeClient(),host=new NativeHost({client});await host.run({id:'login',action:'login'});t.mock.timers.tick(301000);assert.equal(client.calls.some(c=>c.method==='account/login/cancel'),false);t.mock.timers.tick(599000);await Promise.resolve();assert.equal(client.calls.some(c=>c.method==='account/login/cancel'),true);host.close();});

test('GUI launches find Node and the official CLI without inheriting keys or adding the working directory',()=>{const env=codexEnvironment('/isolated/home','/custom/bin/codex',{PATH:'/usr/bin:/bin',OPENAI_API_KEY:'do-not-inherit',CODEX_HOME:'/original'});assert.equal(env.CODEX_HOME,'/isolated/home');assert.equal(env.OPENAI_API_KEY,undefined);assert.deepEqual(env.PATH.split(delimiter).slice(0,2),[dirname(process.execPath),'/custom/bin']);assert.equal(codexEnvironment('/isolated/home','codex',{PATH:'/usr/bin'}).PATH.split(delimiter).includes('.'),false);});
test('review-capable status does not force-refresh the official login',async()=>{const client=new FakeClient(),host=new NativeHost({client});const status=await host.run({id:'status',action:'status'});assert.ok(status.features.includes('writing-review-v1'));assert.equal(client.calls.find(c=>c.method==='account/read').params.refreshToken,false);host.close();});
test('review generation uses a dedicated structured schema',async()=>{const client=new FakeClient(),host=new NativeHost({client});const message=validateMessage({id:'review',action:'generate',task:'review',prompt:'가상 글의 검수',photos:[]});await host.run(message);assert.deepEqual(client.calls.find(c=>c.method==='turn/start').params.outputSchema,OUTPUT_SCHEMAS.review);host.close();});

test('Codex compose enables public search while files, commands and approvals remain unavailable',async()=>{
 const client=new FakeClient(),host=new NativeHost({client});try{
 const result=await host.run(validateMessage({id:'compose',action:'generate',task:'compose',prompt:'정보 글',photos:[]}));assert.equal(result.researchUsed,true);
 const start=client.calls.find(c=>c.method==='thread/start').params;assert.equal(start.config.web_search,'live');assert.equal(start.config['features.shell_tool'],false);assert.equal(start.config['features.unified_exec'],false);assert.equal(start.config['features.view_image'],false);assert.equal(start.approvalPolicy,'never');assert.deepEqual(start.config.mcp_servers,{});
 const turn=client.calls.find(c=>c.method==='turn/start').params;assert.equal(turn.sandboxPolicy.networkAccess,false);assert.deepEqual(turn.outputSchema,OUTPUT_SCHEMAS.compose);
 }finally{host.close();}
});
