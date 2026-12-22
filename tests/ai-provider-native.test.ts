import {afterEach,expect,it,vi} from 'vitest';
function connection(legacy=false){
 const sent:{id:string;action:string;provider?:string}[]=[],listeners:((m:unknown)=>void)[]=[];
 const port={onMessage:{addListener:(fn:(m:unknown)=>void)=>listeners.push(fn)},onDisconnect:{addListener:vi.fn()},postMessage:(m:{id:string;action:string;provider?:string})=>{sent.push(m);queueMicrotask(()=>listeners.forEach(fn=>fn({id:m.id,ok:true,result:m.action==='status'?legacy?{state:'connected',features:['writing-review-v1']}:{state:'connected',provider:m.provider,features:['writing-review-v1','claude-provider-v1']}:{cancelled:true}})));}};
 vi.stubGlobal('chrome',{runtime:{connectNative:()=>port}});return sent;
}
afterEach(()=>vi.unstubAllGlobals());
it('does not forward Claude login, logout or generation to an older Codex-only host',async()=>{vi.resetModules();const sent=connection(true),{nativeRequest}=await import('../src/platform/ai-native');for(const action of ['login','logout','generate'] as const){const result=await nativeRequest({id:action,provider:'claude',action,task:'prompt',prompt:'x',photos:[]});expect(result).toMatchObject({ok:false,error:{code:'host-update'}});}expect(sent.map(m=>m.action)).toEqual(['status','status','status']);});
it('verifies a Claude-capable connection once and routes cancellation without an extra status delay',async()=>{vi.resetModules();const sent=connection(),{nativeRequest}=await import('../src/platform/ai-native');await nativeRequest({id:'status',provider:'claude',action:'status'});await nativeRequest({id:'cancel',provider:'claude',action:'cancel',targetId:'running'});expect(sent.map(m=>m.action)).toEqual(['status','cancel']);expect(sent[1].provider).toBe('claude');});
