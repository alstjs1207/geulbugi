import {useEffect,useRef,useState} from 'react';
import {Sparkles,CheckCircle2,ExternalLink,ChevronLeft,ArrowUp} from 'lucide-react';
import type {Database,Post} from '../core/types';
import {DEFAULT_AI_SETTINGS,INTERVIEW,STYLE_KEYS,type AiConnection,type AiSettings,type AiProvider,AI_PROVIDER_LABELS} from '../core/ai-writing';
import {analyzeStyle,aiCall,checkAi,generatePrompt,loginAi} from '../platform/ai-bridge';
import {loadRecentBlog} from '../platform/bridge';
import {registeredBlogs} from '../core/blog-profiles';
import {canonicalPost} from '../core/security';
import {isExtension} from '../platform/storage';
import {clearAiInputs} from '../platform/ai-inputs';
import {Notice,Busy} from './components';

export type AiSettingsSection='connection'|'prompt'|'style';
type Props={db:Database;save:(update:(db:Database)=>Database)=>Promise<void>;notify:(text:string,error?:boolean)=>void;initialSection?:AiSettingsSection};
function selectionKey(urls:string[]):string{return JSON.stringify([...new Set(urls.map(url=>{try{return canonicalPost(url).url;}catch{return url;}}))].sort());}
export function AiSettingsPanel({db,save,notify,initialSection='connection'}:Props){
 const settings=db.settings.ai??DEFAULT_AI_SETTINGS(),provider=settings.provider??'codex';
 const [section,setSection]=useState<AiSettingsSection>(initialSection),[connections,setConnections]=useState<Record<AiProvider,AiConnection>>({codex:{state:'connecting'},claude:{state:'connecting'}}),[loginCommands,setLoginCommands]=useState<Partial<Record<AiProvider,string>>>({}),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [question,setQuestion]=useState<number|null>(null),[answers,setAnswers]=useState(settings.answers),[answer,setAnswer]=useState(''),[custom,setCustom]=useState(settings.customPrompt),[editing,setEditing]=useState(settings.promptMode==='custom'),[interviewFinished,setInterviewFinished]=useState(false);
 const [blog,setBlog]=useState(db.settings.blogUrl),[posts,setPosts]=useState<Post[]>([]),[selected,setSelected]=useState<string[]>([]);
 const [analyzedSelections,setAnalyzedSelections]=useState<Record<string,string>>({});
 const running=useRef(false),mounted=useRef(true),job=useRef<string|null>(null),blogRef=useRef(blog);blogRef.current=blog;
 const connection=connections[provider],checks=useRef({codex:0,claude:0});
 const update=(patch:Partial<AiSettings>)=>save(current=>({...current,settings:{...current.settings,ai:{...(current.settings.ai??DEFAULT_AI_SETTINGS()),...patch}}}));
 const report=(e:unknown)=>{if(mounted.current)setError(e instanceof Error?e.message:String(e));};
 async function check(target:AiProvider=provider){const version=++checks.current[target];try{const c=await checkAi(target);if(mounted.current&&version===checks.current[target])setConnections(old=>({...old,[target]:c}));}catch(e){report(e);}}
 async function checkAll(){await Promise.all([check('codex'),check('claude')]);}
 useEffect(()=>{mounted.current=true;void checkAll();const listener=(m:{type:string})=>{if(m.type==='AI_ACCOUNT_CHANGED')void checkAll();};if(isExtension())chrome.runtime.onMessage.addListener(listener);return()=>{mounted.current=false;if(isExtension())chrome.runtime.onMessage.removeListener(listener);};},[]);
 useEffect(()=>{setPosts([]);setSelected([]);if(section!=='style'||!blog)return;let active=true;void loadRecentBlog(blog).then(r=>{if(active)setPosts(r.posts);}).catch(e=>{if(active)report(e);});return()=>{active=false;};},[section,blog]);
 async function run(action:()=>Promise<void>){if(running.current)return;running.current=true;setBusy(true);setError('');try{await action();}catch(e){report(e);}finally{running.current=false;if(mounted.current)setBusy(false);}}
 async function next(skip=false){if(question===null)return;const nextAnswers=[...answers];nextAnswers[question]=skip?'':answer;setAnswers(nextAnswers);await update({answers:nextAnswers});if(question===6){setInterviewFinished(true);setQuestion(6);}else{setQuestion(question+1);setAnswer(nextAnswers[question+1]);}}
 async function startInterview(){
  const fresh=Array(INTERVIEW.length).fill('') as string[];
  await update({answers:fresh,customPrompt:'',promptMode:'default'});
  if(!mounted.current)return;
  setAnswers(fresh);setAnswer('');setCustom('');setEditing(false);setInterviewFinished(false);setQuestion(0);
 }
 async function makePrompt(){
  const id=crypto.randomUUID();job.current=id;const p=await generatePrompt({...settings,promptMode:'default',customPrompt:'',answers},id);
  if(!mounted.current)return;
  setCustom(p);setEditing(true);setQuestion(null);setInterviewFinished(false);
  await update({promptMode:'custom',customPrompt:p,answers});
  if(mounted.current)notify('인터뷰로 만든 새 프롬프트를 저장했어요.');
 }
 const connected=connection.state==='connected';
 const analyzedSelection=analyzedSelections[blog]??selectionKey(settings.styles[blog]?.sources??[]);
 const analysisComplete=selected.length>=3&&selectionKey(selected)===analyzedSelection;
 return <section className="ai-settings">
  <div className="ai-subtabs" role="tablist" aria-label="AI 글쓰기 설정">{([{id:'connection',label:'AI 연결'},{id:'prompt',label:'프롬프트'},{id:'style',label:'내 문체'}] as const).map(item=><button key={item.id} role="tab" aria-selected={section===item.id} onClick={()=>{setSection(item.id);setError('');}}>{item.label}</button>)}</div>
  {error&&<Notice tone="warning">{error}</Notice>}
  {section==='connection'&&<>
   <div className="section-title"><h3>AI 연결</h3><span className="ai-chip">사용 중: {AI_PROVIDER_LABELS[provider]}</span></div>
   {(['codex','claude'] as const).map(target=>{const c=connections[target],signedIn=c.state==='connected';return <div key={target} className={'ai-provider '+(signedIn?'connected':'')}>
    <div className="ai-provider-row"><span className={'ai-provider-logo '+(target==='claude'?'claude':'')}>{target==='codex'?'CX':'CL'}</span><div><b>{target==='codex'?'Codex (OpenAI)':'Claude (Anthropic)'}</b><small>{signedIn?'로그인됨':c.state==='connecting'?'연결 확인 중':c.state==='missing'?'연결 프로그램 필요':'로그인 필요'}{c.checkedAt&&' · 마지막 확인 '+new Date(c.checkedAt).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'})}</small></div><span className="ai-chip">{signedIn?'● 연결됨':'연결 대기'}</span></div>
    <div className="button-row"><button className="secondary" disabled={busy} aria-label={AI_PROVIDER_LABELS[target]+' 연결 확인'} onClick={()=>void run(()=>check(target))}>연결 확인</button>{signedIn?<button className="secondary" disabled={busy} aria-label={AI_PROVIDER_LABELS[target]+' 로그아웃'} onClick={()=>void run(async()=>{await aiCall('logout',{provider:target});setConnections(old=>({...old,[target]:{state:'signed-out'}}));})}>로그아웃</button>:<button className="primary ai-primary" disabled={busy||c.state==='missing'||!isExtension()} onClick={()=>void run(async()=>{const login=await loginAi(target);if(!mounted.current)return;if(login?.command)setLoginCommands(old=>({...old,[target]:login.command}));setConnections(old=>({...old,[target]:{state:'signed-out',message:target==='claude'?(login?.autoCheck?(login.launched?'터미널에 열린 공식 Claude Code 로그인을 완료하면 연결 상태를 자동으로 확인해요.':'아래 명령을 터미널에서 실행해 공식 로그인을 완료하면 연결 상태를 자동으로 확인해요.'):(login?.launched?'터미널에 열린 공식 Claude Code 로그인을 완료한 뒤 연결 확인을 눌러 주세요.':'아래 명령을 터미널에서 실행해 공식 Claude Code 로그인을 완료한 뒤 연결 확인을 눌러 주세요.')):'공식 로그인 화면에서 연결을 마친 뒤 연결 확인을 눌러 주세요.'}}));})}>{AI_PROVIDER_LABELS[target]} 연결</button>}</div>
    {c.message&&<Notice tone={signedIn?'info':'warning'}>{c.message}</Notice>}
    {loginCommands[target]&&!signedIn&&<details open className="ai-install"><summary>공식 로그인 명령</summary><code>{loginCommands[target]}</code><p>공식 프로그램에서 직접 로그인하세요. 인증 코드나 토큰을 글부기에 입력하지 않아요.</p></details>}
   </div>;})}
   <label className="stacked-label">글쓰기에 사용할 AI<select value={provider} disabled={busy} onChange={e=>void run(async()=>{await update({provider:e.target.value as AiProvider});notify('사용할 AI를 변경했어요.');})}><option value="codex">Codex</option><option value="claude">Claude</option></select></label>
   <Notice>입력·프롬프트·문체와 사진 축소본은 생성·검수·재작성할 때 선택한 AI로 보내요. 네이버 비밀번호·쿠키는 보내지 않아요.</Notice>
   <details className="ai-install"><summary>AI 연결 프로그램 설치 안내</summary><p>사용할 공식 Codex CLI 또는 Claude Code와 글부기 연결 프로그램이 필요해요. 아래 명령을 실행한 뒤 확장을 새로고침하세요.</p><code>npm run ai:install -- --extension-id {isExtension()?chrome.runtime.id:'확장_ID'}</code><p>글부기 전용 공식 로그인으로 연결하고 기존 Codex·Claude 로그인은 유지해요.</p><a href="https://developers.openai.com/codex/cli" target="_blank" rel="noopener noreferrer">Codex 설치 안내 <ExternalLink size={12}/></a> · <a href="https://code.claude.com/docs/en/quickstart" target="_blank" rel="noopener noreferrer">Claude Code 설치 안내 <ExternalLink size={12}/></a></details>
   <button className="text-btn" onClick={()=>void run(async()=>{await clearAiInputs();notify('보관한 AI 글 입력을 지웠어요.');})}>보관한 글쓰기 입력 지우기</button>
  </>}
  {section==='prompt'&&<>
   <div className="section-title"><h3>{question===null?'글쓰기 프롬프트':'나만의 프롬프트 만들기'}</h3><span className="ai-chip">{question!==null?'질문 '+(question+1)+' / 7':settings.promptMode==='custom'?'지금: 내 프롬프트':'지금: 기본 프롬프트'}</span></div>
   {question===null&&!editing&&<><div className="ai-interview-hero"><Sparkles size={24}/><h3>나만의 글부기를 만들어 볼까요?</h3><p>7가지 질문에 답하면 내 블로그에 맞게 글을 써 주는 글부기로 맞춰 드려요. 5분 정도 걸려요.</p></div><b>이런 걸 물어봐요</b><ol className="ai-interview-list">{INTERVIEW.map(q=><li key={q.title}>{q.question}</li>)}</ol><p className="helper">답하기 어려운 질문은 건너뛸 수 있고, 다 만든 뒤에도 답을 고칠 수 있어요.</p><button className="primary ai-primary full" disabled={busy} onClick={()=>void run(startInterview)}>인터뷰 시작하기</button><button className="text-btn" disabled={busy} onClick={()=>setEditing(true)}>프롬프트 직접 입력</button><button className="text-btn" onClick={()=>void run(async()=>{await update({promptMode:'default'});notify('기본 프롬프트를 사용해요.');})}>지금은 기본 프롬프트로 쓸게요</button></>}
   {question!==null&&<>
    <div className="ai-progress" role="progressbar" aria-label="인터뷰 진행" aria-valuenow={question+1} aria-valuemin={1} aria-valuemax={7}><i style={{width:(question+1)/7*100+'%'}}/></div>
    <details><summary>내 답변 펼쳐 보기</summary>{INTERVIEW.map((q,i)=><div className="ai-answer-row" key={q.title}><span>{i+1} {q.title}</span><span>{answers[i]||'건너뜀'}</span><button className="text-btn" disabled={busy} onClick={()=>{setQuestion(i);setAnswer(answers[i]);setInterviewFinished(false);}}>수정</button></div>)}</details>
    <div className="ai-question"><b>질문 {question+1}</b><p>{INTERVIEW[question].question}</p><small>{INTERVIEW[question].hint}</small></div>
    {interviewFinished?<><div className="ai-question">답변을 모두 받았어요 🙌<p>이 내용으로 내 프롬프트를 만들까요?</p><small>만든 뒤에도 답변과 프롬프트를 고칠 수 있어요.</small></div><button className="primary ai-primary full" disabled={busy||!connected} onClick={()=>void run(makePrompt)}>{busy?<Busy label="프롬프트 만드는 중"/>:<><Sparkles size={16}/>프롬프트 만들기</>}</button>{!connected&&<button className="text-btn" onClick={()=>setSection('connection')}>AI 연결 확인</button>}</>:<form onSubmit={e=>{e.preventDefault();void run(()=>next());}}><label className="stacked-label">답변<textarea rows={3} maxLength={1500} value={answer} onChange={e=>setAnswer(e.target.value)} placeholder="답변을 입력하세요"/></label><button className="primary ai-primary" disabled={busy} type="submit"><ArrowUp size={16}/>{question===6?'답변 마치기':'다음 질문'}</button></form>}
    <div className="section-title"><button className="text-btn" disabled={question===0||busy} onClick={()=>{setInterviewFinished(false);setQuestion(question-1);setAnswer(answers[question-1]);}}><ChevronLeft size={14}/>이전 질문</button><button className="text-btn" disabled={busy||interviewFinished} onClick={()=>void run(()=>next(true))}>이 질문 건너뛰기</button></div><p className="helper">답변은 이 PC에 저장돼요. 프롬프트를 만들 때만 연결한 AI로 보내요.</p>
   </>}
   {question===null&&editing&&<>
    {answers.some(Boolean)&&<><Notice tone="success">내 답변으로 만든 프롬프트를 직접 고칠 수 있어요.</Notice><div>{INTERVIEW.map((q,i)=><div className="ai-answer-row" key={q.title}><span>{i+1} {q.title}</span><span>{answers[i]||'건너뜀'}</span><button className="text-btn" disabled={busy} onClick={()=>{setQuestion(i);setAnswer(answers[i]);setInterviewFinished(false);}}>수정</button></div>)}</div></>}
    <label className="stacked-label">내 프롬프트 <small>{custom.length.toLocaleString()} / 4,000자</small><textarea rows={8} maxLength={4000} value={custom} onChange={e=>setCustom(e.target.value)} placeholder="글부기가 따를 글쓰기 프롬프트를 입력하세요."/></label>
    <div className="button-row"><button className="secondary" disabled={busy} onClick={()=>void run(startInterview)}>인터뷰 처음부터 다시</button><button className="secondary" disabled={busy} onClick={()=>void run(async()=>{await update({promptMode:'default'});setEditing(false);notify('기본 프롬프트로 되돌렸어요.');})}>기본 프롬프트로 되돌리기</button></div><p className="helper">처음부터 다시 시작하면 이전 답변과 프롬프트를 비워요. 사실 보존 규칙은 항상 적용하고 개인 형식은 기본값보다 우선해요.</p>
    <div className="button-row"><button className="secondary" disabled={busy} onClick={()=>{setCustom(settings.customPrompt);setEditing(false);}}>취소</button><button className="primary ai-primary" disabled={busy||!custom.trim()} onClick={()=>void run(async()=>{await update({promptMode:'custom',customPrompt:custom,answers});notify('내 프롬프트를 저장했어요.');})}>저장</button></div>
   </>}
  </>}
  {section==='style'&&<>
   <div className="section-title"><h3>내 문체 <span className="ai-chip">선택 기능</span></h3></div>
   <label className="stacked-label">문체를 저장할 블로그<select value={blog} onChange={e=>setBlog(e.target.value)}><option value="" disabled>내 블로그를 먼저 등록해 주세요</option>{registeredBlogs(db.settings).map(url=><option key={url} value={url}>{url.split('/').at(-1)}</option>)}</select></label>
   <p className="helper">대표 글 3~5개를 고르면 말투와 구성을 분석해 이 블로그에만 저장해요. 원문은 분석할 때만 AI로 보내요.</p>
   {posts.length?<div className="ai-style-posts">{posts.map(post=><label key={post.url}><input type="checkbox" checked={selected.includes(post.url)} disabled={busy||selected.length>=5&&!selected.includes(post.url)} onChange={e=>setSelected(e.target.checked?[...selected,post.url]:selected.filter(url=>url!==post.url))}/><span>{post.title}</span><small>{post.publishedAt.slice(5)}</small></label>)}</div>:<p className="helper">최근 공개 글을 확인하고 있어요. 선택한 블로그를 내 블로그 탭에서도 확인할 수 있어요.</p>}
   {settings.styles[blog]&&<div className="ai-style-result"><div className="section-title"><h3>분석한 문체</h3><span className="ai-chip">{settings.styles[blog].sources.length}개 글 기준</span></div><dl>{STYLE_KEYS.map(key=><div key={key}><dt>{key}</dt><dd>{settings.styles[blog].traits[key]}</dd></div>)}</dl><div className="segmented">{[true,false].map(enabled=><button key={String(enabled)} className={settings.styles[blog].enabled===enabled?'active':''} disabled={busy} onClick={()=>void run(()=>save(current=>{const ai=current.settings.ai??DEFAULT_AI_SETTINGS();return {...current,settings:{...current.settings,ai:{...ai,styles:{...ai.styles,[blog]:{...ai.styles[blog],enabled}}}}};}))}>{enabled?'글쓰기에 반영':'반영 안 함'}</button>)}</div></div>}
   <button className="primary ai-primary full" disabled={busy||!connected||selected.length<3||selected.length>5||blog!==db.settings.blogUrl||analysisComplete} onClick={()=>void run(async()=>{if(analysisComplete)return;const target=blog,key=selectionKey(selected),id=crypto.randomUUID();job.current=id;const style=await analyzeStyle(posts.filter(p=>selected.includes(p.url)),target,id,provider);await save(current=>{const ai=current.settings.ai??DEFAULT_AI_SETTINGS();return {...current,settings:{...current.settings,ai:{...ai,styles:{...ai.styles,[target]:style}}}};});if(mounted.current){setAnalyzedSelections(old=>({...old,[target]:key}));if(blogRef.current===target)notify('내 블로그 문체를 저장했어요.');}})}>{busy?<Busy label="문체 분석 중"/>:analysisComplete?<><CheckCircle2 size={16}/>문체 분석 완료</>:<><Sparkles size={16}/>선택한 글로 문체 분석</>}</button>
   {analysisComplete&&<p className="helper">선택한 글의 분석을 마쳤어요. 글 선택을 바꾸면 다시 분석할 수 있어요.</p>}
   {blog!==db.settings.blogUrl&&<p className="helper">내 블로그 설정에서 사용할 블로그를 전환한 뒤 분석해 주세요.</p>}<p className="helper">문체를 설정하지 않아도 프롬프트만으로 글을 쓸 수 있어요.</p>
  </>}
 </section>;
}
