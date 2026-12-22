import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {generateFromEditor,handleAiNative,trustedAiSender,imageForAi} from '../src/platform/ai-background';
import {nativeRequest} from '../src/platform/ai-native';
import {loadDatabase} from '../src/platform/storage';
import {defaultDatabase} from '../src/core/defaults';
import {DEFAULT_AI_SETTINGS,type AiDraft} from '../src/core/ai-writing';
import {DemoEditor} from '../src/platform/demo';
vi.mock('../src/platform/ai-native',()=>({nativeRequest:vi.fn(async()=>({ok:true,result:{output:{}}}))}));
vi.mock('../src/platform/storage',()=>({loadDatabase:vi.fn()}));
const draft:AiDraft={title:'주제',sections:[{afterPhoto:0,paragraphs:[{kind:'body',text:'커피의 산미는 약했어요.'}]}]};
const input={topic:'주제',keywords:'',required:'본문 10~100자',experience:'커피의 산미는 약했어요.',length:'medium'};
function editor(){const snapshot=new DemoEditor().snapshot();snapshot.blocks=snapshot.blocks.filter(b=>!b.photo);return snapshot;}
beforeEach(()=>{vi.stubGlobal('chrome',{runtime:{id:'ours',sendMessage:vi.fn(async()=>{})}});vi.mocked(loadDatabase).mockResolvedValue(defaultDatabase());vi.mocked(nativeRequest).mockReset().mockImplementation(async request=>({ok:true,result:request.action==='status'?{features:['writing-flexible-v1']}:request.action==='cancel'?{}:{output:{status:'ready',message:'',...draft}}}));});
afterEach(()=>vi.unstubAllGlobals());
it('allows only extension pages to access AI account and generation',()=>{expect(trustedAiSender({id:'ours',url:'chrome-extension://ours/sidepanel.html'})).toBe(true);expect(trustedAiSender({id:'ours',url:'https://blog.naver.com/mine/postwrite',tab:{id:1} as chrome.tabs.Tab})).toBe(false);expect(trustedAiSender({id:'other',url:'chrome-extension://other/options.html'})).toBe(false);});
it('rejects remote photos and does not contact the network',async()=>{const fetch=vi.fn();vi.stubGlobal('fetch',fetch);await expect(imageForAi('https://evil.test/a.jpg',new AbortController().signal)).rejects.toThrow();expect(fetch).not.toHaveBeenCalled();});
it('reports an unreadable existing photo before contacting the selected AI',async()=>{
 const snapshot=new DemoEditor().snapshot();
 const photo=snapshot.blocks.find(block=>block.photo)?.photo;
 if(!photo)throw new Error('Expected a test photo');
 photo.src='https://postfiles.pstatic.net/unavailable.jpg';
 delete photo.items;
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(null,{status:404})));
 const result=await generateFromEditor({id:'unreadable-photo',input,settings:DEFAULT_AI_SETTINGS(),blogUrl:'',expected:snapshot},async()=>snapshot);
 expect(result).toMatchObject({ok:false,error:{code:'photo',message:expect.stringContaining('사진을 읽지 못했어요')}});
 expect(nativeRequest).not.toHaveBeenCalled();
});
it('rejects unsupported AI tasks and nonempty photo inputs for settings',async()=>{await expect(handleAiNative({id:'x',action:'generate',task:'draft',prompt:'x',photos:[]})).rejects.toThrow();expect(nativeRequest).not.toHaveBeenCalled();});
it('checks the exact document again before sending any generation',async()=>{const before=new DemoEditor().snapshot();before.blocks=before.blocks.filter(b=>!b.photo);const read=vi.fn().mockResolvedValueOnce(before).mockResolvedValueOnce({...before,revision:'changed'});await expect(generateFromEditor({id:'write',input:{topic:'주제',keywords:'',required:'',experience:'',length:'medium'},settings:DEFAULT_AI_SETTINGS(),blogUrl:'',expected:before},read)).rejects.toThrow('바뀌었어요');expect(nativeRequest).not.toHaveBeenCalled();});
it('composes once using knowledge and research without sending the existing whole body',async()=>{
 const snapshot=editor();const result=await generateFromEditor({id:'write',input,settings:DEFAULT_AI_SETTINGS(),blogUrl:'',expected:snapshot},async()=>snapshot);
 expect(result).toMatchObject({ok:true,result:{output:draft,quality:{status:'ready'}}});
 const requests=vi.mocked(nativeRequest).mock.calls.map(c=>c[0]);expect(requests.map(r=>r.task)).toEqual([undefined,'compose']);expect(requests[1].prompt).toContain('공개');expect(requests[1].prompt).not.toContain(snapshot.blocks[0].text);
});
it.each(['default','custom'] as const)('uses only the active recipe and does not resend interview answers in %s mode',async promptMode=>{
 const snapshot=editor(),oldAnswer="본문 999~999자. 첫 줄은 '옛 인터뷰 답변'으로 시작. 이모지 금지.",customPrompt='현재 저장한 프롬프트예요.';
 const settings={...DEFAULT_AI_SETTINGS(),promptMode,customPrompt,answers:[oldAnswer,'','','','','','']};
 const result=await generateFromEditor({id:'old-answer',input:{...input,required:''},settings,blogUrl:'',expected:snapshot},async()=>snapshot);
 const prompt=vi.mocked(nativeRequest).mock.calls.find(([r])=>r.task==='compose')?.[0].prompt;
 expect(prompt).not.toContain('옛 인터뷰 답변');expect(prompt).not.toContain('"noEmoji":true');
 if(promptMode==='custom')expect(prompt).toContain(customPrompt);else expect(prompt).not.toContain(customPrompt);
 expect(result).toMatchObject({ok:true,result:{quality:{target:[1200,1800]}}});
});
it('returns short and imperfect text with advisories and never asks for mandatory source material',async()=>{
 const snapshot=editor();const result=await generateFromEditor({id:'short',input:{...input,topic:'통풍에 안 좋은 음식',experience:'',required:'본문 1200~1800자. 소제목 3개'},settings:DEFAULT_AI_SETTINGS(),blogUrl:'',expected:snapshot},async()=>snapshot);
 expect(result).toMatchObject({ok:true,result:{output:draft,quality:{status:'advisory',rewrites:0}}});expect(nativeRequest).toHaveBeenCalledTimes(2);
});
it('respects provider safety refusal without rewriting or switching providers',async()=>{
 const snapshot=editor();vi.mocked(nativeRequest).mockResolvedValueOnce({ok:true,result:{features:['writing-flexible-v1']}}).mockResolvedValueOnce({ok:true,result:{output:{status:'refused',message:'안전 정책 안내',title:'',sections:[]}}});
 expect(await generateFromEditor({id:'refused',input,settings:DEFAULT_AI_SETTINGS(),blogUrl:'',expected:snapshot},async()=>snapshot)).toEqual({ok:false,error:{code:'safety',message:'안전 정책 안내'}});expect(nativeRequest).toHaveBeenCalledTimes(2);
});
it('rejects malformed model output even though content goals are advisory',async()=>{
 const snapshot=editor();vi.mocked(nativeRequest).mockResolvedValueOnce({ok:true,result:{features:['writing-flexible-v1']}}).mockResolvedValueOnce({ok:true,result:{output:{status:'unknown',...draft}}});
 await expect(generateFromEditor({id:'bad',input,settings:DEFAULT_AI_SETTINGS(),blogUrl:'',expected:snapshot},async()=>snapshot)).rejects.toThrow('응답 형식');
});
it('cancels composition and rejects a late reply',async()=>{
 const snapshot=editor();let resolve!:(value:Awaited<ReturnType<typeof nativeRequest>>)=>void;let started!:()=>void;const ready=new Promise<void>(r=>started=r);
 vi.mocked(nativeRequest).mockImplementation(async request=>{if(request.task==='compose'){started();return new Promise(r=>resolve=r);}return {ok:true,result:request.action==='status'?{features:['writing-flexible-v1']}: {}};});
 const generating=generateFromEditor({id:'cancel-parent',input,settings:DEFAULT_AI_SETTINGS(),blogUrl:'',expected:snapshot},async()=>snapshot),rejected=expect(generating).rejects.toThrow();await ready;
 const active=vi.mocked(nativeRequest).mock.calls.at(-1)![0].id;await handleAiNative({id:'cancel',action:'cancel',targetId:'cancel-parent'});expect(vi.mocked(nativeRequest).mock.calls.at(-1)![0].targetId).toBe(active);resolve({ok:true,result:{output:{status:'ready',message:'',...draft}}});await rejected;expect(vi.mocked(nativeRequest).mock.calls.filter(c=>c[0].task==='compose')).toHaveLength(1);
});
it('rejects a completed draft when the original document changed during generation',async()=>{
 const snapshot=editor(),read=vi.fn().mockResolvedValueOnce(snapshot).mockResolvedValueOnce(snapshot).mockResolvedValueOnce({...snapshot,revision:'edited'});
 await expect(generateFromEditor({id:'edited',input,settings:DEFAULT_AI_SETTINGS(),blogUrl:'',expected:snapshot},read)).rejects.toThrow('원고가 바뀌어');
});
it('detects an older native helper and preserves quota errors',async()=>{
 const snapshot=editor();vi.mocked(nativeRequest).mockResolvedValueOnce({ok:true,result:{state:'connected'}});expect(await generateFromEditor({id:'old',input,settings:DEFAULT_AI_SETTINGS(),blogUrl:'',expected:snapshot},async()=>snapshot)).toMatchObject({ok:false,error:{code:'host-update'}});
 vi.mocked(nativeRequest).mockResolvedValueOnce({ok:true,result:{features:['writing-flexible-v1']}}).mockResolvedValueOnce({ok:false,error:{code:'quota',message:'한도'}});expect(await generateFromEditor({id:'quota',input,settings:DEFAULT_AI_SETTINGS(),blogUrl:'',expected:snapshot},async()=>snapshot)).toEqual({ok:false,error:{code:'quota',message:'한도'}});
});
it('keeps composition on on the selected Claude provider',async()=>{
 const snapshot=editor();vi.mocked(nativeRequest).mockImplementation(async request=>({ok:true,result:request.action==='status'?{provider:'claude',features:['writing-flexible-v1','claude-provider-v1']}:{output:{status:'ready',message:'',...draft}}}));
 const result=await generateFromEditor({id:'claude-write',input,settings:{...DEFAULT_AI_SETTINGS(),provider:'claude'},blogUrl:'',expected:snapshot},async()=>snapshot);expect(result).toMatchObject({ok:true,result:{quality:{status:'ready'}}});expect(vi.mocked(nativeRequest).mock.calls.every(c=>c[0].provider==='claude')).toBe(true);
});
it('refuses a legacy host that silently responds as Codex to a Claude request',async()=>{const snapshot=editor();const result=await generateFromEditor({id:'legacy-claude',input,settings:{...DEFAULT_AI_SETTINGS(),provider:'claude'},blogUrl:'',expected:snapshot},async()=>snapshot);expect(result).toMatchObject({ok:false,error:{code:'host-update'}});expect(nativeRequest).toHaveBeenCalledOnce();});
