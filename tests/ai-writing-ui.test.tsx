// @vitest-environment jsdom
import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import {act} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {AiWritingPanel} from '../src/ui/AiWritingPanel';
import {AiSettingsPanel} from '../src/ui/AiSettingsPanel';
import {AiHeader} from '../src/ui/AiHeader';
import {defaultDatabase} from '../src/core/defaults';
import {DemoEditor} from '../src/platform/demo';
import {DEFAULT_AI_SETTINGS,type AiConnection,type AiDraft,type AiStyle} from '../src/core/ai-writing';
import {AiError,aiCall,checkAi,generateDraft,generatePrompt,analyzeStyle,loginAi} from '../src/platform/ai-bridge';
import {loadRecentBlog} from '../src/platform/bridge';
import type {Database,EditorRequest,Snapshot} from '../src/core/types';
vi.mock('../src/platform/ai-bridge',()=>({AiError:class AiError extends Error{constructor(public code:string,message:string){super(message);}},checkAi:vi.fn(async()=>({state:'connected'})),aiCall:vi.fn(async()=>({})),generateDraft:vi.fn(),generatePrompt:vi.fn(),loginAi:vi.fn(),analyzeStyle:vi.fn()}));
vi.mock('../src/platform/bridge',()=>({loadRecentBlog:vi.fn()}));
let host:HTMLDivElement,root:Root;
const draft:AiDraft={title:'제목',sections:[{afterPhoto:0,paragraphs:[{kind:'body',text:'생성한 글이에요.'}]}]};
beforeEach(()=>{vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);const store=new Map<string,string>();vi.stubGlobal('localStorage',{getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>store.set(k,v),removeItem:(k:string)=>store.delete(k)});host=document.createElement('div');document.body.append(host);root=createRoot(host);vi.mocked(checkAi).mockReset().mockResolvedValue({state:'connected'});vi.mocked(loginAi).mockReset();vi.mocked(generateDraft).mockReset();vi.mocked(generatePrompt).mockReset();vi.mocked(analyzeStyle).mockReset();vi.mocked(loadRecentBlog).mockReset();vi.mocked(aiCall).mockClear();});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.useRealTimers();vi.unstubAllGlobals();});
function button(text:string){return [...host.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.textContent===text)!;}
async function fill(input:HTMLInputElement|HTMLTextAreaElement,value:string){await act(async()=>{Object.getOwnPropertyDescriptor(input instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value')!.set!.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));});}
function renderPanel(snapshot:Snapshot,onExecute=(async()=>true) as (r:EditorRequest,s:string)=>Promise<boolean>){return <AiWritingPanel active db={defaultDatabase()} snapshot={snapshot} busy={false} onExecute={onExecute} onSettings={vi.fn()} onTab={vi.fn()} notify={vi.fn()}/>;}
it('uses the short form with the current photos in order',async()=>{await act(async()=>root.render(renderPanel(new DemoEditor().snapshot())));expect(host.textContent).toContain('기본 프롬프트');expect(host.textContent).toContain('사진 4장을 지금 순서 그대로');expect(host.textContent).toContain('참고 정보');expect(host.textContent).not.toContain('핵심 키워드');expect(host.querySelectorAll('input, textarea')).toHaveLength(3);expect(host.querySelector('input[type=file]')).toBeNull();expect(button('초안 만들기').disabled).toBe(true);});
it('shows connection guidance only after a status check confirms it is needed',async()=>{
 let finishCheck!:(connection:AiConnection)=>void;
 vi.mocked(checkAi).mockImplementation(()=>new Promise(resolve=>{finishCheck=resolve;}));
 const snapshot=new DemoEditor().snapshot(),db=defaultDatabase();
 const onSettings=vi.fn(),onStatusChange=vi.fn();
 const draw=(settingsOpen:boolean,connectionRefresh=0)=>root.render(<AiWritingPanel active={!settingsOpen} connectionRefresh={connectionRefresh} db={db} snapshot={snapshot} busy={false} onExecute={vi.fn()} onSettings={onSettings} onTab={vi.fn()} onStatusChange={onStatusChange} notify={vi.fn()}/>);

 await act(async()=>draw(false));
 await fill(host.querySelector('input')!,'테스트 주제');
 expect(button('AI 연결 확인')).toBeUndefined();
 expect(button('초안 만들기').disabled).toBe(true);

 await act(async()=>finishCheck({state:'signed-out'}));
 expect(host.textContent).toContain('글부기를 깨워 볼까요?');
 expect(host.querySelector('input')).toBeNull();
 expect(button('AI를 연결하면 시작할 수 있어요').disabled).toBe(true);
 expect(onStatusChange).toHaveBeenLastCalledWith('setup');
 for(const [label,section] of [['연결하기','connection'],['나만의 글부기 만들기 시작','prompt'],['내 블로그 문체 익히기 시작','style']]){
  const action=[...host.querySelectorAll('button')].find(b=>b.textContent===label||b.getAttribute('aria-label')===label)!;
  await act(async()=>action.click());
  expect(onSettings).toHaveBeenLastCalledWith(section);
 }

 await act(async()=>draw(true));
 await act(async()=>draw(false,1));
 expect(button('AI 연결 확인 중').disabled).toBe(true);

 await act(async()=>finishCheck({state:'connected'}));
 expect(onStatusChange).toHaveBeenLastCalledWith('idle');
 expect(button('글쓰기 시작').disabled).toBe(false);
 await act(async()=>button('글쓰기 시작').click());
 expect(host.querySelector('input')!.value).toBe('테스트 주제');
 expect(button('초안 만들기').disabled).toBe(false);
});
it('keeps the mascot hint stable during activity and follows the reduced motion preference',async()=>{
 vi.useFakeTimers();
 const dispatchPreference=new EventTarget();
 let reduce=false;
 vi.stubGlobal('matchMedia',()=>({get matches(){return reduce;},addEventListener:dispatchPreference.addEventListener.bind(dispatchPreference),removeEventListener:dispatchPreference.removeEventListener.bind(dispatchPreference)}));
 const onClick=vi.fn();
 const draw=(status:'idle'|'writing'|'done')=>root.render(<AiHeader status={status} photos={4} hasDraft onClick={onClick}/>);
 await act(async()=>draw('idle'));
 await act(async()=>vi.advanceTimersByTime(29_000));
 await act(async()=>host.querySelector('button')!.click());
 expect(onClick).toHaveBeenCalledOnce();
 await act(async()=>vi.advanceTimersByTime(29_999));
 expect(host.textContent).toBe('AI 글쓰기 도와드릴게요');
 await act(async()=>vi.advanceTimersByTime(1));
 expect(host.textContent).toBe('사진 4장 보고 써 드릴까요?');
 reduce=true;
 await act(async()=>{dispatchPreference.dispatchEvent(new Event('change'));});
 await act(async()=>vi.advanceTimersByTime(60_000));
 expect(host.textContent).toBe('AI 글쓰기 도와드릴게요');
 await act(async()=>draw('writing'));
 await act(async()=>vi.advanceTimersByTime(60_000));
 expect(host.textContent).toBe('쓰는 중');
 await act(async()=>draw('done'));
 expect(host.textContent).toBe('다 썼어요 · 본문 확인');
});
it('reports a photo issue while retaining input and skips editor insertion',async()=>{
 vi.mocked(generateDraft).mockRejectedValue(new AiError('photo','글에 있는 사진을 읽지 못했어요.'));
 const snapshot=new DemoEditor().snapshot(),onExecute=vi.fn(),onStatusChange=vi.fn();
 await act(async()=>root.render(<AiWritingPanel active db={defaultDatabase()} snapshot={snapshot} busy={false} onExecute={onExecute} onSettings={vi.fn()} onTab={vi.fn()} onStatusChange={onStatusChange} notify={vi.fn()}/>));
 await fill(host.querySelector('input')!,'테스트 주제');
 await act(async()=>button('초안 만들기').click());
 expect(host.textContent).toContain('글에 있는 사진을 확인해 주세요');
 expect(host.querySelector('input')!.value).toBe('테스트 주제');
 expect(onStatusChange).toHaveBeenLastCalledWith('photo');
 expect(onExecute).not.toHaveBeenCalled();
});
it('deduplicates fast clicks and applies the result directly once',async()=>{let resolve!:(d:AiDraft)=>void;vi.mocked(generateDraft).mockReturnValue(new Promise(r=>resolve=r));const snapshot=new DemoEditor().snapshot(),onExecute=vi.fn(async(_request:EditorRequest,_success:string)=>true);await act(async()=>root.render(renderPanel(snapshot,onExecute)));await fill(host.querySelector('input')!,'주제');await act(async()=>{button('초안 만들기').click();button('초안 만들기')?.click();});expect(generateDraft).toHaveBeenCalledOnce();expect(host.textContent).toContain('초안을 만들고 있어요');await act(async()=>resolve(draft));expect(onExecute).toHaveBeenCalledOnce();expect(onExecute.mock.calls[0][0]).toMatchObject({type:'ai-insert',draft,expected:{revision:snapshot.revision}});});
it('cancels without applying a late result',async()=>{let resolve!:(d:AiDraft)=>void;vi.mocked(generateDraft).mockReturnValue(new Promise(r=>resolve=r));const onExecute=vi.fn(async(_request:EditorRequest,_success:string)=>true);await act(async()=>root.render(renderPanel(new DemoEditor().snapshot(),onExecute)));await fill(host.querySelector('input')!,'주제');await act(async()=>button('초안 만들기').click());await act(async()=>button('만들기 취소').click());await act(async()=>resolve(draft));expect(aiCall).toHaveBeenCalledWith('cancel',expect.anything());expect(onExecute).not.toHaveBeenCalled();expect((host.querySelector('input') as HTMLInputElement).value).toBe('주제');});
it('protects changes made while generating and retains the input',async()=>{let resolve!:(d:AiDraft)=>void;vi.mocked(generateDraft).mockReturnValue(new Promise(r=>resolve=r));const snapshot=new DemoEditor().snapshot(),onExecute=vi.fn(async(_request:EditorRequest,_success:string)=>true);await act(async()=>root.render(renderPanel(snapshot,onExecute)));await fill(host.querySelector('input')!,'주제');await act(async()=>button('초안 만들기').click());await act(async()=>root.render(renderPanel({...snapshot,revision:'edited'},onExecute)));await act(async()=>resolve(draft));expect(onExecute).not.toHaveBeenCalled();expect(host.textContent).toContain('원고가 바뀌어');expect((host.querySelector('input') as HTMLInputElement).value).toBe('주제');});
it('restores answers when navigating backward and saves a directly entered prompt',async()=>{let db:Database={...defaultDatabase(),settings:{...defaultDatabase().settings,ai:DEFAULT_AI_SETTINGS()}};const save=vi.fn(async(update:(current:Database)=>Database)=>{db=update(db);});await act(async()=>root.render(<AiSettingsPanel db={db} save={save} notify={vi.fn()}/>));await act(async()=>button('프롬프트').click());await act(async()=>button('인터뷰 시작하기').click());await fill(host.querySelector('textarea')!,'부모에게 전하는 나들이');await act(async()=>button('다음 질문').click());expect(db.settings.ai?.answers[0]).toBe('부모에게 전하는 나들이');await act(async()=>button('이전 질문').click());expect(host.querySelector('textarea')!.value).toBe('부모에게 전하는 나들이');});
it('supports entering a custom prompt without taking the interview',async()=>{let db=defaultDatabase();const save=vi.fn(async(update:(current:Database)=>Database)=>{db=update(db);});await act(async()=>root.render(<AiSettingsPanel db={db} save={save} notify={vi.fn()}/>));await act(async()=>button('프롬프트').click());await act(async()=>button('프롬프트 직접 입력').click());await fill(host.querySelector('textarea')!,'내가 직접 정한 글쓰기 규칙');await act(async()=>button('저장').click());expect(db.settings.ai).toMatchObject({promptMode:'custom',customPrompt:'내가 직접 정한 글쓰기 규칙'});});
it('blocks creation for quota state without fabricating a reset time',async()=>{vi.mocked(checkAi).mockResolvedValue({state:'quota',message:'사용 한도에 도달했어요.'});await act(async()=>root.render(renderPanel(new DemoEditor().snapshot())));await fill(host.querySelector('input')!,'주제');expect(button('초안 만들기').disabled).toBe(true);expect(host.textContent).toContain('한도와 초기화 시각은 AI 서비스에서 확인');expect(host.querySelector('a')?.href).toBe('https://chatgpt.com/codex');expect(generateDraft).not.toHaveBeenCalled();});
it('applies a draft with advisories and shows the guidance after insertion',async()=>{
 const advised={...draft,advisories:['본문이 목표 분량보다 짧아요.']};vi.mocked(generateDraft).mockResolvedValue(advised);const snapshot=new DemoEditor().snapshot();
 const onExecute=vi.fn(async(request:EditorRequest)=>{if(request.type==='ai-insert')root.render(renderPanel({...snapshot,aiInsertion:{requestId:request.requestId,paragraphs:1,titleInserted:true,canRemove:true}},onExecute));return true;});
 await act(async()=>root.render(renderPanel(snapshot,onExecute)));await fill(host.querySelector('input')!,'주제');await act(async()=>button('초안 만들기').click());
 expect(onExecute).toHaveBeenCalledOnce();expect(host.textContent).toContain('작성 안내');expect(host.textContent).toContain('목표 분량보다 짧아요');
});
it('restores writing input after an AI title changes the document key and the panel is reopened',async()=>{
 vi.mocked(generateDraft).mockResolvedValue(draft);
 let snapshot={...new DemoEditor().snapshot(),title:'',documentKey:'untitled',revision:'before-titling'};
 const onExecute=vi.fn(async(request:EditorRequest)=>{if(request.type==='ai-insert'){
  snapshot={...snapshot,title:draft.title,documentKey:'titled',revision:'after-titling',aiInsertion:{requestId:request.requestId,paragraphs:1,titleInserted:true,canRemove:true}};
  root.render(renderPanel(snapshot,onExecute));
 }return true;});
 await act(async()=>root.render(renderPanel(snapshot,onExecute)));await fill(host.querySelector('input')!,'제목이 없던 글의 입력');await act(async()=>button('초안 만들기').click());
 expect(button('입력 고쳐 다시 만들기')).toBeDefined();
 await act(async()=>root.render(<div/>));await act(async()=>root.render(renderPanel(snapshot,onExecute)));
 expect(host.querySelector('input')!.value).toBe('제목이 없던 글의 입력');
});
it('saves the Claude choice and checks each provider independently',async()=>{
 let db=defaultDatabase();const save=vi.fn(async(update:(current:Database)=>Database)=>{db=update(db);});vi.mocked(checkAi).mockImplementation(async provider=>({state:provider==='claude'?'signed-out':'connected'}));await act(async()=>root.render(<AiSettingsPanel db={db} save={save} notify={vi.fn()}/>));
 expect(host.textContent).toContain('Claude (Anthropic)');expect(host.textContent).not.toContain('준비 중');const select=host.querySelector('select')!;await act(async()=>{select.value='claude';select.dispatchEvent(new Event('change',{bubbles:true}));});expect(db.settings.ai?.provider).toBe('claude');expect(checkAi).toHaveBeenCalledWith('codex');expect(checkAi).toHaveBeenCalledWith('claude');
});
it('cancels a pending Codex result when the selected provider changes to Claude',async()=>{
 let resolve!:(d:AiDraft)=>void;vi.mocked(generateDraft).mockReturnValue(new Promise(r=>resolve=r));const snapshot=new DemoEditor().snapshot(),onExecute=vi.fn(async(_request:EditorRequest,_success:string)=>true);const db=defaultDatabase();await act(async()=>root.render(<AiWritingPanel active db={db} snapshot={snapshot} busy={false} onExecute={onExecute} onSettings={vi.fn()} onTab={vi.fn()} notify={vi.fn()}/>));await fill(host.querySelector('input')!,'주제');await act(async()=>button('초안 만들기').click());
 const changed={...db,settings:{...db.settings,ai:{...DEFAULT_AI_SETTINGS(),provider:'claude' as const}}};await act(async()=>root.render(<AiWritingPanel active db={changed} snapshot={snapshot} busy={false} onExecute={onExecute} onSettings={vi.fn()} onTab={vi.fn()} notify={vi.fn()}/>));await act(async()=>resolve(draft));expect(onExecute).not.toHaveBeenCalled();expect(aiCall).toHaveBeenCalledWith('cancel',expect.anything());expect((host.querySelector('input') as HTMLInputElement).value).toBe('주제');
});
async function settingsView(initial:Database){
 let db=initial;const notify=vi.fn();const draw=()=>root.render(<AiSettingsPanel db={db} save={save} notify={notify}/>);const save=vi.fn(async(update:(current:Database)=>Database)=>{db=update(db);draw();});
 await act(async()=>draw());return {get db(){return db;},notify,save,remount:async()=>{await act(async()=>root.render(<div/>));await act(async()=>draw());}};
}
it('starts the interview from empty persisted answers and removes the old custom prompt',async()=>{
 const initial=defaultDatabase(),style:AiStyle={enabled:true,rules:'문체 보존',traits:{},sources:[],updatedAt:''};initial.settings.ai={...DEFAULT_AI_SETTINGS(),provider:'claude',promptMode:'custom',customPrompt:'이전 커스텀 프롬프트',answers:Array(7).fill('이전 답변'),styles:{'https://blog.naver.com/mine':style}};
 const view=await settingsView(initial);await act(async()=>button('프롬프트').click());await act(async()=>button('인터뷰 처음부터 다시').click());
 expect(host.querySelector('textarea')!.value).toBe('');expect(view.db.settings.ai).toMatchObject({provider:'claude',promptMode:'default',customPrompt:'',answers:Array(7).fill(''),styles:{'https://blog.naver.com/mine':style}});expect(host.textContent).not.toContain('이전 답변');
 await act(async()=>button('다음 질문').click());expect(host.querySelector('textarea')!.value).toBe('');await view.remount();await act(async()=>button('프롬프트').click());expect(button('인터뷰 시작하기')).toBeDefined();expect(view.db.settings.ai?.customPrompt).toBe('');
});
it('replaces the saved custom prompt with the new interview result without another save click',async()=>{
 const initial=defaultDatabase();initial.settings.ai={...DEFAULT_AI_SETTINGS(),promptMode:'custom',customPrompt:'기존 직접 입력',answers:Array(7).fill('옛 답변')};vi.mocked(generatePrompt).mockResolvedValue('새 인터뷰로 만든 프롬프트');
 const view=await settingsView(initial);await act(async()=>button('프롬프트').click());await act(async()=>button('인터뷰 처음부터 다시').click());await fill(host.querySelector('textarea')!,'새로운 독자');await act(async()=>button('다음 질문').click());for(let i=1;i<7;i++)await act(async()=>button('이 질문 건너뛰기').click());await act(async()=>button('프롬프트 만들기').click());
 expect(generatePrompt).toHaveBeenCalledOnce();expect(vi.mocked(generatePrompt).mock.calls[0][0]).toMatchObject({customPrompt:'',answers:['새로운 독자','','','','','','']});expect(view.db.settings.ai).toMatchObject({promptMode:'custom',customPrompt:'새 인터뷰로 만든 프롬프트'});expect(host.querySelector('textarea')!.value).toBe('새 인터뷰로 만든 프롬프트');
 await view.remount();await act(async()=>button('프롬프트').click());expect(host.querySelector('textarea')!.value).toBe('새 인터뷰로 만든 프롬프트');
});
const styleBlog='https://blog.naver.com/stylemine';
const stylePosts=Array.from({length:4},(_,i)=>({blogId:'stylemine',postId:String(123+i),url:styleBlog+'/'+(123+i),title:'문체 글 '+i,tags:[],excerpt:'본문',publishedAt:'2026-12-17',publishedLabel:'2026. 12. 17.',collectedAt:'2026-12-17'}));
async function styleView(saved?:AiStyle){const initial=defaultDatabase();initial.settings.blogUrl=styleBlog;initial.settings.ai={...DEFAULT_AI_SETTINGS(),styles:saved?{[styleBlog]:saved}:{}};vi.mocked(loadRecentBlog).mockResolvedValue({blogUrl:styleBlog,posts:stylePosts});const view=await settingsView(initial);await act(async()=>button('내 문체').click());for(const checkbox of [...host.querySelectorAll<HTMLInputElement>('input[type=checkbox]')].slice(0,3))await act(async()=>checkbox.click());return view;}
it('locks a completed style analysis for the same selection and unlocks after selecting different posts',async()=>{
 const style:AiStyle={enabled:true,rules:'분석 규칙',traits:{},sources:stylePosts.slice(0,3).map(p=>p.url),updatedAt:'2026-12-17'};vi.mocked(analyzeStyle).mockResolvedValue(style);await styleView();expect(button('선택한 글로 문체 분석').disabled).toBe(false);await act(async()=>button('선택한 글로 문체 분석').click());expect(button('문체 분석 완료').disabled).toBe(true);await act(async()=>button('문체 분석 완료').click());expect(analyzeStyle).toHaveBeenCalledOnce();
 await act(async()=>host.querySelectorAll<HTMLInputElement>('input[type=checkbox]')[3].click());expect(button('선택한 글로 문체 분석').disabled).toBe(false);await act(async()=>host.querySelectorAll<HTMLInputElement>('input[type=checkbox]')[3].click());expect(button('문체 분석 완료').disabled).toBe(true);
});
it('remembers saved analyzed sources across remounts and permits retry after analysis failure',async()=>{
 const style:AiStyle={enabled:true,rules:'저장 규칙',traits:{},sources:stylePosts.slice(0,3).map(p=>p.url).reverse(),updatedAt:'2026-12-17'};await styleView(style);expect(button('문체 분석 완료').disabled).toBe(true);await act(async()=>host.querySelectorAll<HTMLInputElement>('input[type=checkbox]')[3].click());vi.mocked(analyzeStyle).mockRejectedValue(new Error('분석 실패'));await act(async()=>button('선택한 글로 문체 분석').click());expect(button('선택한 글로 문체 분석').disabled).toBe(false);expect(host.textContent).toContain('분석 실패');
});
it('updates Claude to connected from the official login event without clicking connection check',async()=>{
 const listeners=new Set<(m:{type:string})=>void>();vi.stubGlobal('chrome',{runtime:{id:'ours',onMessage:{addListener:(fn:(m:{type:string})=>void)=>listeners.add(fn),removeListener:(fn:(m:{type:string})=>void)=>listeners.delete(fn)}}});let authenticated=false;
 vi.mocked(checkAi).mockImplementation(async provider=>({state:provider==='claude'&&!authenticated?'signed-out':'connected'}));vi.mocked(loginAi).mockResolvedValue({externalLogin:true,launched:true,command:'official claude auth login',autoCheck:true});await settingsView(defaultDatabase());await act(async()=>button('Claude 연결').click());expect(host.textContent).toContain('연결 상태를 자동으로 확인해요');authenticated=true;
 await act(async()=>{for(const listener of listeners)listener({type:'AI_ACCOUNT_CHANGED'});});const card=[...host.querySelectorAll('.ai-provider')].find(e=>e.textContent?.includes('Claude (Anthropic)'))!;expect(card.textContent).toContain('로그인됨');expect(card.textContent).toContain('연결됨');expect(card.querySelector('button[aria-label="Claude 로그아웃"]')).not.toBeNull();expect(loginAi).toHaveBeenCalledWith('claude');
});
