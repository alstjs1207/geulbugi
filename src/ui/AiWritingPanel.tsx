import {hash} from '../core/hash';
import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {BookOpen,Image,Type,WrapText,Sparkles,CheckCircle2} from 'lucide-react';
import type {Database,EditorRequest,Snapshot,TabName} from '../core/types';
import {aiDocumentId,currentPhotos,DEFAULT_AI_SETTINGS,EMPTY_AI_INPUT,type AiConnection,type AiInput,type AiDraft,AI_PROVIDER_LABELS,AI_REFERENCE_LIMIT} from '../core/ai-writing';
import {AiError,aiCall,checkAi,generateDraft} from '../platform/ai-bridge';
import {loadAiInput,saveAiInput} from '../platform/ai-inputs';
import {isExtension} from '../platform/storage';
import {Notice,Busy} from './components';
import type {AiHeaderStatus} from './AiHeader';
import type {AiSettingsSection} from './AiSettingsPanel';

type Props={active:boolean;connectionRefresh?:number;db:Database;snapshot:Snapshot|null;busy:boolean;onExecute:(request:EditorRequest,success:string)=>Promise<boolean>;onSettings:(section:AiSettingsSection)=>void;onTab:(tab:TabName)=>void;onStatusChange?:(status:AiHeaderStatus)=>void;notify:(text:string,error?:boolean)=>void};
export function AiWritingPanel({active,connectionRefresh=0,db,snapshot,busy,onExecute,onSettings,onTab,onStatusChange,notify}:Props){
 const [input,setInput]=useState<AiInput>(EMPTY_AI_INPUT),[connection,setConnection]=useState<AiConnection>({state:'connecting'}),[phase,setPhase]=useState<'input'|'generating'|'applying'|'done'|'error'>('input'),[error,setError]=useState<{message:string;code?:string}|null>(null),[ready,setReady]=useState(false);
 const [stage,setStage]=useState<'draft'|'checking'>('draft'),[advisories,setAdvisories]=useState<string[]>([]);
 const [showSetup,setShowSetup]=useState(false);
 const current=useRef(snapshot);current.current=snapshot;const cached=useRef<{key:string;draft:AiDraft}|null>(null);
 const job=useRef<string|null>(null),pendingRun=useRef(false),mounted=useRef(true),documentId=useRef(''),inputRevision=useRef(0),saveTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const settings=db.settings.ai??DEFAULT_AI_SETTINGS(),provider=settings.provider??'codex',providerName=AI_PROVIDER_LABELS[provider],photos=snapshot?currentPhotos(snapshot):[],style=settings.styles[db.settings.blogUrl];
 const connectionVersion=useRef(0),previousProvider=useRef(provider),selectedProvider=useRef(provider);selectedProvider.current=provider;
 const previousView=useRef<{active:boolean;connectionRefresh:number;provider:typeof provider}|null>(null);
 const pendingInput=useRef<{id:string;input:AiInput}|null>(null);
 function flushInput(){clearTimeout(saveTimer.current);const pending=pendingInput.current;pendingInput.current=null;if(pending)void saveAiInput(pending.id,pending.input).catch(e=>notify(e instanceof Error?e.message:'입력 보관에 실패했어요.',true));}
 const id=snapshot?aiDocumentId(snapshot):'';
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;flushInput();if(job.current&&pendingRun.current)void aiCall('cancel',{targetId:job.current}).catch(()=>{});};},[]);
 useEffect(()=>{
  if(id===documentId.current)return;
  // Our own title insertion changes documentKey. Keep this run's input/result.
  if(snapshot?.aiInsertion?.requestId===job.current){
   documentId.current=id;
   void saveAiInput(id,input).catch(e=>notify(e instanceof Error?e.message:'입력 보관에 실패했어요.',true));
   return;
  }
  if(job.current){void aiCall('cancel',{targetId:job.current}).catch(()=>{});job.current=null;pendingRun.current=false;}
  flushInput();cached.current=null;documentId.current=id;inputRevision.current++;const version=inputRevision.current;
  setReady(false);setInput(EMPTY_AI_INPUT());setPhase('input');setError(null);setAdvisories([]);
  if(!id)return;
  void loadAiInput(id).then(saved=>{if(mounted.current&&documentId.current===id&&version===inputRevision.current){if(saved)setInput(saved);setReady(true);}}).catch(()=>{if(mounted.current&&documentId.current===id&&version===inputRevision.current)setReady(true);});
 },[id]);
 const refreshConnection=useCallback(async()=>{
  const version=++connectionVersion.current;
  setConnection({state:'connecting'});
  const result=await checkAi(provider);
  if(mounted.current&&version===connectionVersion.current)setConnection(result);
 },[provider]);
 useLayoutEffect(()=>{
  const previous=previousView.current;
  previousView.current={active,connectionRefresh,provider};
  const entering=active&&!previous?.active;
  const accountBlocked=connection.state==='quota'||connection.state==='expired';
  if(!previous||previous.provider!==provider||previous.connectionRefresh!==connectionRefresh||entering&&!accountBlocked)void refreshConnection();
 },[active,connectionRefresh,provider,refreshConnection]);
 const needsSetup=connection.state==='signed-out'||connection.state==='missing';
 useLayoutEffect(()=>{if(active&&needsSetup&&phase==='input')setShowSetup(true);},[active,needsSetup,phase]);
 useEffect(()=>{if(previousProvider.current!==provider){previousProvider.current=provider;cached.current=null;if(pendingRun.current)cancel();}},[provider]);
 useEffect(()=>{if(phase!=='generating'||!isExtension())return;const listener=(m:{type:string;id?:string;stage?:'draft'|'checking'})=>{if(m.type==='AI_WRITING_PROGRESS'&&m.id===job.current&&pendingRun.current&&m.stage&&['draft','checking'].includes(m.stage))setStage(m.stage);};chrome.runtime.onMessage.addListener(listener);return()=>chrome.runtime.onMessage.removeListener(listener);},[phase]);
 function change(patch:Partial<AiInput>){const next={...input,...patch};inputRevision.current++;setInput(next);clearTimeout(saveTimer.current);pendingInput.current={id:documentId.current,input:next};saveTimer.current=setTimeout(flushInput,250);}
 async function generate(){
  if(pendingRun.current||!snapshot||!input.topic.trim()||!ready||phase==='generating'||phase==='applying'||busy||connection.state!=='connected')return;
  pendingRun.current=true;
  const requestId=crypto.randomUUID(),expected={sessionId:snapshot.sessionId,documentKey:snapshot.documentKey,revision:snapshot.revision},source=documentId.current,form={...input};job.current=requestId;setError(null);setAdvisories([]);setStage('draft');setPhase('generating');
  // Start synchronously from the click so Chrome can ask for optional image access.
  const cacheKey=hash({document:source,settings,form,photos:currentPhotos(snapshot)});
  const generation=cached.current?.key===cacheKey?Promise.resolve(cached.current.draft):generateDraft(settings,form,db.settings.blogUrl,snapshot,requestId);
  void saveAiInput(source,form).catch(e=>notify(e instanceof Error?e.message:'입력 보관에 실패했어요.',true));
  try{
   const draft=await generation;if(!mounted.current||job.current!==requestId)return;if(selectedProvider.current!==provider)throw new Error('사용할 AI가 바뀌어 본문에 넣지 않았어요.');cached.current={key:cacheKey,draft};setAdvisories(draft.advisories??[]);
   const now=current.current;if(!now||documentId.current!==source||now.sessionId!==expected.sessionId||now.documentKey!==expected.documentKey||now.revision!==expected.revision)throw new Error('생성하는 동안 원고가 바뀌어 본문에 넣지 않았어요. 입력은 보관했어요. 원고를 확인한 뒤 다시 시도해 주세요.');
   setPhase('applying');const applied=await onExecute({type:'ai-insert',requestId,draft,expected},'AI 글을 본문에 넣었어요. 네이버 화면에서 확인해 주세요.');
   if(!mounted.current||job.current!==requestId)return;
   if(!applied)throw new Error('본문 적용 결과를 확인하지 못했어요. 네이버 원고를 확인해 주세요. 입력은 그대로 남아 있어요.');
   cached.current=null;setPhase('done');
  }catch(e){
   if(!mounted.current||job.current!==requestId)return;
   const message=e instanceof Error?e.message:String(e),code=e instanceof AiError?e.code:undefined;
   if(code==='expired'||code==='quota'||code==='missing'||code==='signed-out'||code==='host-update'){
    connectionVersion.current++;
    setConnection({state:code==='host-update'?'missing':code,message});
   }
   setError({message,code});setPhase('error');
  }finally{if(job.current===requestId)pendingRun.current=false;}
 }
 function cancel(){pendingRun.current=false;const targetId=job.current;job.current=null;if(targetId)void aiCall('cancel',{targetId}).catch(()=>{});setPhase('input');setError(null);}
 const canGenerate=ready&&!!snapshot?.capabilities?.includes('ai-writing')&&!!snapshot?.editable&&!snapshot.issue&&!snapshot.uploadBusy&&!snapshot.mediaPending&&!snapshot.mediaPreparing&&!!input.topic.trim()&&connection.state==='connected'&&!busy;
 const checkingConnection=connection.state==='connecting';
 const insertion=snapshot?.aiInsertion;
 const running=phase==='generating'||phase==='applying';
 const accountIssue=connection.state==='quota'||connection.state==='expired';
 let headerStatus:AiHeaderStatus='idle';
 if(phase==='applying')headerStatus='applying';
 else if(phase==='generating')headerStatus=stage==='checking'?'verifying':'writing';
 else if(phase==='done'&&insertion)headerStatus='done';
 else if(accountIssue)headerStatus='account';
 else if(error?.code==='photo'||error?.code==='permission')headerStatus='photo';
 else if(needsSetup)headerStatus='setup';
 else if(phase==='error')headerStatus='error';
 else if(checkingConnection)headerStatus='checking';
 useLayoutEffect(()=>{onStatusChange?.(headerStatus);},[onStatusChange,headerStatus]);
 return <section className="ai-writing" aria-label="AI 글쓰기">
  {phase==='done'&&insertion?<>
   <Notice tone="success"><CheckCircle2 size={16}/>본문에 {insertion.titleInserted?'제목과 ':''}문단 {insertion.paragraphs}개를 넣었어요. 네이버 화면에서 바로 확인해 보세요. 사진 {photos.length}장은 원래 자리 그대로예요.</Notice>
   {advisories.length>0&&<Notice><b>작성 안내</b><ul>{advisories.map((text,i)=><li key={i}>{text}</li>)}</ul></Notice>}
   <dl className="ai-summary"><dt>이번 입력</dt><dd>{input.topic} · {input.length==='short'?'짧게':input.length==='long'?'길게':'보통'}</dd></dl>
   <h3>이어서 다듬기</h3>
   {([{tab:'format',icon:Type,title:'소제목 서식 적용',description:'서식 탭에서 소제목을 선택해 프리셋 적용'},{tab:'breaks',icon:WrapText,title:'모바일 줄바꿈 정리',description:`내 설정(${db.settings.rules.longLength}자 · 빈 줄 ${db.settings.rules.blankLines}줄)으로 미리보기`},{tab:'photos',icon:Image,title:'사진 위치 조정',description:'사진 탭에서 문단 앞/뒤로 이동'},{tab:'posts',icon:BookOpen,title:'관련 내 글 넣기',description:'내 글 탭에서 관련 글 찾기'}] as const).map(item=><button className="ai-polish" key={item.tab} onClick={()=>onTab(item.tab)}><item.icon size={19}/><span><b>{item.title}</b><small>{item.description}</small></span></button>)}
   <Notice>저장과 발행은 네이버 글쓰기 화면에서 직접 눌러 주세요.</Notice>
   <div className="button-row"><button className="secondary" disabled={busy||!insertion.canRemove} onClick={()=>{if(!snapshot)return;void onExecute({type:'ai-remove',requestId:insertion.requestId,expected:{sessionId:snapshot.sessionId,documentKey:snapshot.documentKey,revision:snapshot.revision}},'이번에 넣은 AI 글을 뺐어요.').then(ok=>{if(ok){job.current=null;setPhase('input');}});}}>넣은 글 빼기</button><button className="outline-green" disabled={busy} onClick={()=>setPhase('input')}>입력 고쳐 다시 만들기</button></div>
   <p className="helper">다시 만들면 이번 입력이 채워진 글 정보 화면으로 돌아가요. 넣은 글을 고치지 않았으면 새 글로 바꾸고, 고쳤으면 지우지 않고 아래에 넣어요.</p>
  </>:running?<>
   <div className="section-title"><h2>{phase==='applying'?'본문에 넣고 있어요':stage==='checking'?'본문 형식을 확인하고 있어요':'초안을 만들고 있어요'}</h2><span className="ai-chip">{providerName}</span></div><div className="ai-progress indeterminate"><i/></div>
   <ol className="ai-generation-steps"><li>입력 정보·프롬프트와 사진 살펴보기</li><li>일반 지식·필요한 공개 검색으로 글 만들기</li><li><Busy label={phase==='applying'?'완성된 문단을 본문에 넣기':stage==='checking'?'원고 상태·삽입 형식 확인 중':'필요한 자료를 찾아 제목·본문 쓰는 중'}/></li></ol><Notice>다른 탭을 써도 괜찮아요. 원고가 그대로이고 삽입 형식이 맞으면 본문에 넣어요.</Notice><button className="secondary full" disabled={phase==='applying'} onClick={cancel}>만들기 취소</button>
  </>:phase==='input'&&!accountIssue&&(needsSetup||showSetup)?<>
   <div className="ai-setup-hero"><img src="/icons/geulbugi-mascot.png" alt=""/><h2>글부기를 깨워 볼까요?</h2><p>AI 계정만 연결하면 글을 쓸 수 있어요. 나머지는 나중에 해도 괜찮아요.</p></div>
   {([{section:'connection',title:'AI 계정 연결',description:'Codex 또는 Claude 계정으로 로그인',done:connection.state==='connected'},
      {section:'prompt',title:'나만의 글부기 만들기',description:'7가지 질문으로 내 프롬프트를 만들어요.',done:settings.promptMode==='custom'},
      {section:'style',title:'내 블로그 문체 익히기',description:'내 블로그 최근 글로 말투를 분석해요.',done:!!style?.enabled}] as const).map((step,i)=><div className="ai-setup-step" key={step.section}>
    <span className="ai-setup-number" aria-hidden="true">{i+1}</span><div><strong>{step.title}</strong> <span className="ai-chip">{step.done?'완료':i===0?'필수':'선택'}</span><small>{step.description}</small></div>
    {!step.done&&<button type="button" className={i===0?'primary small':'secondary small'} disabled={i===0&&checkingConnection} aria-label={i===0?'AI 계정 연결하기':`${step.title} 시작`} onClick={()=>onSettings(step.section)}>{i===0?'연결하기':'시작'}</button>}
   </div>)}
   {needsSetup&&connection.message&&<Notice>{connection.message}</Notice>}
   <button type="button" className="primary ai-primary full" disabled={connection.state!=='connected'} onClick={()=>setShowSetup(false)}><Sparkles size={17}/>{checkingConnection?'AI 연결 확인 중':connection.state==='connected'?'글쓰기 시작':'AI를 연결하면 시작할 수 있어요'}</button>
   <p className="helper ai-setup-note">준비한 내용은 설정의 ‘AI 글쓰기’에서 바꿀 수 있어요.</p>
  </>:<>
   <div className="ai-recipe"><span className="ai-chip">{providerName}</span><span>+</span><span className="ai-chip">{settings.promptMode==='custom'?'내 프롬프트':'기본 프롬프트'}</span>{style?.enabled&&<><span>+</span><span className="ai-chip">내 문체 · {db.settings.blogUrl.split('/').at(-1)}</span></>}<button className="text-btn" onClick={()=>onSettings('connection')}>변경</button></div>
   {error&&<><h3>{error.code==='photo'||error.code==='permission'?'글에 있는 사진을 확인해 주세요':'초안을 만들지 못했어요'}</h3>{error.message!==connection.message&&<Notice tone="warning">{error.message}</Notice>}</>}
   {!checkingConnection&&connection.state!=='connected'&&<Notice tone="warning">{connection.message??'AI 연결이 필요해요.'} <button className="text-btn" onClick={()=>onSettings('connection')}>{connection.state==='expired'?'다시 연결':'AI 연결 확인'}</button></Notice>}
   {connection.state==='quota'&&<p className="helper">한도와 초기화 시각은 AI 서비스에서 확인해요. <a href={provider==='claude'?'https://claude.ai/settings/usage':'https://chatgpt.com/codex'} target="_blank" rel="noopener noreferrer">계정 화면 열기</a></p>}
   <label className="stacked-label">주제 <small>필수</small><input disabled={!ready||busy} value={input.topic} maxLength={200} placeholder="어떤 이야기를 쓰고 싶으세요?" onChange={e=>change({topic:e.target.value})}/></label>
   <label className="stacked-label">꼭 포함할 내용<textarea disabled={!ready||busy} rows={3} value={input.required} maxLength={4000} placeholder="주차, 가격, 위치 등 꼭 담을 정보를 적어 주세요." onChange={e=>change({required:e.target.value})}/></label>
   <label className="stacked-label">참고 정보<textarea disabled={!ready||busy} rows={4} value={input.experience} maxLength={AI_REFERENCE_LIMIT} placeholder="직접 겪은 일이나 글에 참고할 정보를 적어 주세요." onChange={e=>change({experience:e.target.value})}/></label>
   <fieldset className="ai-length" disabled={!ready||busy}><legend>글 분량</legend><div className="segmented">{([{value:'short',label:'짧게 · 800자'},{value:'medium',label:'보통 · 1,500자'},{value:'long',label:'길게 · 2,500자'}] as const).map(item=><button key={item.value} aria-pressed={input.length===item.value} className={input.length===item.value?'active':''} onClick={()=>change({length:item.value})}>{item.label}</button>)}</div></fieldset>
   <p className="helper">약 ±20% 범위로 써요. 프롬프트나 이번 입력에 구체적인 분량·형식이 있으면 우선해요.</p>
   <div className="section-title"><h3>사진</h3><small>네이버 글에 있는 사진 · 자동</small></div><div className="ai-photos"><span>{photos.slice(0,4).map((photo,i)=><img key={i} src={photo.url} alt="" referrerPolicy="no-referrer"/>)}</span><p>{photos.length?'사진 '+photos.length+'장을 지금 순서 그대로 써요':'사진이 없으면 글만 만들어요'}</p></div><p className="helper">따로 고르거나 올리지 않아요. 사진은 최대 20장까지 참고해요.</p>
   <button className="primary ai-primary full" disabled={!canGenerate} onClick={()=>void generate()}><Sparkles size={17}/>{phase==='error'?'다시 시도':'초안 만들기'}</button>
   {phase==='error'&&!checkingConnection&&connection.state==='connected'&&<button className="text-btn" onClick={()=>void refreshConnection()}>AI 연결 확인</button>}<p className="helper">입력·프롬프트·문체와 사진 축소본을 {providerName}로 보내요. 필요한 공개 자료를 검색하고 완성된 초안을 본문에 넣어요. 내용과 출처는 네이버 화면에서 최종 확인해 주세요.</p>
  </>}
 </section>;
}
