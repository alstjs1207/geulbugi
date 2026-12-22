import {AiWritingPanel} from './AiWritingPanel';
import {AiSettingsPanel,type AiSettingsSection} from './AiSettingsPanel';
import {AiHeader,type AiHeaderStatus} from './AiHeader';
import {UpdateNotice} from './UpdateNotice';
import {currentPhotos} from '../core/ai-writing';
import {registeredBlogs,addBlog,validateRegisteredPost} from '../core/blog-profiles';
import {writingBlogUrl} from '../core/native-category';
import {RecoveryBanner,EditorRecoveryDialog} from './EditorRecovery';
import {PhotoAiControls} from './PhotoAiControls';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Sparkles, CalendarClock, Type, BookOpen, Image, WrapText, Settings as SettingsIcon, Plus, Search, ArrowUpRight, Link2, Check, RefreshCw, Undo2, ChevronDown, ChevronRight, Upload, Download, Quote, AlignLeft, AlignCenter, AlignRight, Bold, FileJson, Keyboard, ShieldCheck, ExternalLink, ArrowDown, LayoutPanelLeft, CheckCircle2, X } from 'lucide-react';
import type { Database, Snapshot, TabName, Preset, EditorRequest, EditorResponse, BreakPlan, Post, Backup, QuoteStyle } from '../core/types';
import { loadDatabase, saveDatabase, saveBlogAddress, selectBlogAddress, removeBlogAddress, isExtension, STORAGE_KEY } from '../platform/storage';
import { editorRequest, capturePost, fetchPost, openShortcuts, openExtensionManager } from '../platform/bridge';
import { demoEditor, demoPosts } from '../platform/demo';
import { extractedKeywords } from '../core/search';
import { buildBreakPlan } from '../core/linebreak';
import { groupBlocks } from '../core/grouping';
import { exportBackup, parseBackup, importBackup, validatePreset } from '../core/backup';
import { canonicalPost, upsertPosts, validatePost } from '../core/security';
import { RichText, Notice, Modal, Empty, WindowedBlocks, Busy, EventNotice, EventNoticeContext } from './components';
import { BlogSettings } from './BlogSettings';
import { FormatApplyControls } from './FormatApplyControls';
import {quoteTarget} from '../core/quote-target';
import {PresetDialog} from './PresetDialog';
import {QuotePreview,QuoteStylePicker} from './QuoteStylePicker';
import {resolveQuoteStyle} from '../core/naver-format-options';
import {OwnPostsPanel} from './OwnPostsPanel';
import {PhotoUploadButton} from './PhotoUploadButton';
import {movedPhotoTarget} from '../core/photo-move';
import {DEFAULT_SCHEDULE} from '../core/schedule';
import {SchedulePanel} from './SchedulePanel';
import {RulesEditor} from './RulesEditor';
import {ShortcutPresets} from './ShortcutPresets';
import {useShortcutKeys} from './useShortcutKeys';
import {BreakPreview,BreakExample} from './BreakPreview';

type BlogChange='add'|'select'|'remove';
type WritingBlog={url:string;sessionId:string};
const TABS=[{key:'ai' as const,label:'AI 쓰기',icon:Sparkles},{key:'format' as const,label:'서식',icon:Type},{key:'posts' as const,label:'내 글',icon:BookOpen},{key:'photos' as const,label:'사진',icon:Image},{key:'breaks' as const,label:'줄바꿈',icon:WrapText},{key:'schedule' as const,label:'예약',icon:CalendarClock}];
const privacyUrl=()=>isExtension()?chrome.runtime.getURL('privacy.html'):'/privacy.html';
const errorText=(e:unknown)=>e instanceof Error?e.message:String(e);
const download=(name:string,data:unknown)=>{const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);};
export function App(){
 const [blogSaving,setBlogSaving]=useState(false),blogPending=useRef(false);
 const [writingBlog,setWritingBlog]=useState<WritingBlog|null>(null),handledWritingBlog=useRef<WritingBlog|null>(null);
 const [db,setDb]=useState<Database|null>(null),[liveSnapshot,setLiveSnapshot]=useState<Snapshot|null>(null),[tab,setTab]=useState<TabName>('format');
 const documentEpoch=useRef(0),documentSession=useRef<string|null>(null),confirmedVersion=useRef(0);
 const setSnapshot=useCallback((value:Snapshot|null)=>{const session=value?.sessionId??null;if(session!==documentSession.current){documentSession.current=session;documentEpoch.current++;}setLiveSnapshot(value);},[]);
 const [recoveryLock,setRecoveryLock]=useState<{sessionId?:string;message:string}|null>(null),[showRecovery,setShowRecovery]=useState(false),[checkingConnection,setCheckingConnection]=useState(false);
 const snapshot=useMemo(()=>recoveryLock&&(!liveSnapshot||recoveryLock.sessionId===liveSnapshot.sessionId)?liveSnapshot?{...liveSnapshot,issue:liveSnapshot.issue??recoveryLock.message}:null:liveSnapshot,[liveSnapshot,recoveryLock]);
 useEffect(()=>{if(liveSnapshot&&recoveryLock&&liveSnapshot.sessionId!==recoveryLock.sessionId)setRecoveryLock(null);},[liveSnapshot?.sessionId,recoveryLock]);
 const [connection,setConnection]=useState('편집기에 연결하고 있어요.'),[busy,setBusy]=useState(false),[toast,setToast]=useState<{text:string;error?:boolean}|null>(null);
 const [presetId,setPresetId]=useState('heading'),[editingPreset,setEditingPreset]=useState<Preset|null>(null),[showRegister,setShowRegister]=useState(false),[showSettings,setShowSettings]=useState(location.pathname.endsWith('options.html'));
 const shortcutKeys=useShortcutKeys(tab==='format'&&!showSettings);
 const [settingsPage,setSettingsPage]=useState<'blog'|'ai'>('blog');
 const [aiSettingsSection,setAiSettingsSection]=useState<AiSettingsSection>('connection');
 const [aiStatus,setAiStatus]=useState<AiHeaderStatus>('checking');
 const [aiConnectionRefresh,setAiConnectionRefresh]=useState(0);
 const [photoId,setPhotoId]=useState(''),[targetId,setTargetId]=useState(''),[placement,setPlacement]=useState<'before'|'after'>('after'),[positionQuery,setPositionQuery]=useState(''),[expanded,setExpanded]=useState<Set<string>>(new Set());
 const [plan,setPlan]=useState<BreakPlan|null>(null),[selectedChanges,setSelectedChanges]=useState<Set<string>>(new Set()),[pendingBackup,setPendingBackup]=useState<Backup|null>(null),[replaceSettings,setReplaceSettings]=useState(false);
 const fileInput=useRef<HTMLInputElement>(null),saveQueue=useRef<Promise<void>>(Promise.resolve());
 const latestSnapshot=useRef(snapshot);latestSnapshot.current=snapshot;
 const snapshotSerial=useRef(0),saveSerial=useRef(0),pendingSaves=useRef(0);
 const latestDb=useRef(db);latestDb.current=db;
 const panelBody=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{if(panelBody.current)panelBody.current.scrollTop=0;},[tab]);
 useEffect(()=>{if(snapshot?.issue||recoveryLock)panelBody.current?.scrollTo?.({top:0});},[snapshot?.issue,recoveryLock]);
 const [cursorJump,setCursorJump]=useState(0);
 const demo=!isExtension(),optionsPage=location.pathname.endsWith('options.html');
 const extensionVersion=!demo?chrome.runtime.getManifest?.()?.version:undefined;
 const sidePanelPage=location.pathname.endsWith('/sidepanel.html');
 const previewWorkspace=demo&&!optionsPage&&!sidePanelPage;
 const notify=useCallback((text:string,error=false)=>setToast({text,error}),[]);
 // A delayed poll must not replace a newer read or a confirmed edit result.
 const refresh=useCallback(async(retryMedia=false)=>{
  const serial=++snapshotSerial.current;
  const result=await editorRequest({type:'snapshot',retryMedia});
  if(serial!==snapshotSerial.current)return;
  if(result?.ok){
   const {snapshot}=result,url=snapshot.editable?writingBlogUrl(snapshot.url):undefined;
   setWritingBlog(url?{url,sessionId:snapshot.sessionId}:null);
   setSnapshot(snapshot);setConnection('');
  }else{
   setWritingBlog(null);setSnapshot(null);setConnection(result?.error??'편집기에 연결되지 않았어요.');
  }
 },[setSnapshot]);
 useEffect(()=>()=>{snapshotSerial.current++;},[]);
 useEffect(()=>{void loadDatabase().then(setDb).catch(e=>notify(errorText(e),true));void refresh();},[refresh,notify]);
 useEffect(()=>{if(!toast)return;const timer=setTimeout(()=>setToast(null),6000);return()=>clearTimeout(timer);},[toast]);
 useEffect(()=>{
  if(demo)return;
  let refreshTimer:ReturnType<typeof setTimeout>|undefined;
  let active=true,refreshRunning=false,refreshAgain=false;
  const scheduleRefresh=()=>{if(refreshRunning){refreshAgain=true;return;}if(refreshTimer===undefined)refreshTimer=setTimeout(()=>void runRefresh(),80);};
  const runRefresh=async()=>{if(!active)return;if(refreshRunning){refreshAgain=true;return;}clearTimeout(refreshTimer);refreshTimer=undefined;refreshRunning=true;try{await refresh();}finally{refreshRunning=false;if(active&&refreshAgain){refreshAgain=false;scheduleRefresh();}}};
  const shortcutResult=(response:EditorResponse|undefined,serial:number,feature?:string)=>{
    if(serial!==snapshotSerial.current)return;
    clearTimeout(refreshTimer);refreshTimer=undefined;refreshAgain=false;
    notify(response?.ok?feature==='linebreak'?response.unchanged?'현재 규칙으로 변경할 줄바꿈이 없어요.':'단축키로 줄바꿈을 적용했어요.':'단축키로 서식을 적용했어요.':response?.error??'단축키를 실행하지 못했어요.',!response?.ok);
    if(response?.ok){confirmedVersion.current++;setSnapshot(response.snapshot);setConnection('');}
    else {if(response?.recoveryRequired)confirmedVersion.current++;if(response?.recoveryRequired)setRecoveryLock({sessionId:latestSnapshot.current?.sessionId,message:response.error});void refresh();}
  };
  const listener=(message:{type:string;response?:EditorResponse;windowId?:number;feature?:string})=>{
   if(message.type==='PANEL_REFRESH')scheduleRefresh();
   if(message.type==='AI_ACCOUNT_CHANGED')setAiConnectionRefresh(previous=>previous+1);
   if(message.type==='SHORTCUT_RESULT'){
    // Reserve ordering before the asynchronous window lookup.
    const serial=++snapshotSerial.current;clearTimeout(refreshTimer);refreshTimer=undefined;refreshAgain=false;
    if(message.windowId===undefined)shortcutResult(message.response,serial,message.feature);
    else void chrome.windows.getCurrent().then(window=>{if(active&&window.id===message.windowId)shortcutResult(message.response,serial,message.feature);}).catch(()=>{});
   }
  };
  const stored=(changes?:Record<string,unknown>,area?:string)=>{if(area&&area!=='local'||changes&&!(STORAGE_KEY in changes))return;const serial=saveSerial.current;void loadDatabase().then(value=>{if(!pendingSaves.current&&serial===saveSerial.current){latestDb.current=value;setDb(value);}}).catch(e=>notify(errorText(e),true));};
  const tabActivation=chrome.tabs?.onActivated;
  const onTabActivated=({windowId}:{windowId:number})=>{
   void chrome.windows.getCurrent().then(window=>{
    if(!active||window.id!==windowId)return;
    snapshotSerial.current++;
    scheduleRefresh();
   }).catch(()=>{});
  };
  tabActivation?.addListener(onTabActivated);
  chrome.runtime.onMessage.addListener(listener);chrome.storage.onChanged.addListener(stored);
  const interval=setInterval(()=>void runRefresh(),5000);
  return()=>{active=false;clearTimeout(refreshTimer);clearInterval(interval);tabActivation?.removeListener(onTabActivated);chrome.runtime.onMessage.removeListener(listener);chrome.storage.onChanged.removeListener(stored);};
 },[demo,refresh,notify]);
 useEffect(()=>{if(!snapshot)return;if(!snapshot.blocks.some(b=>b.id===photoId))setPhotoId(snapshot.blocks.find(b=>b.kind==='photo')?.id??'');if(!snapshot.blocks.some(b=>b.id===targetId)){const id=(snapshot.blocks.some(b=>b.id===snapshot.selection?.blockId&&['paragraph','heading'].includes(b.kind))?snapshot.selection?.blockId:undefined)??snapshot.blocks.find(b=>['paragraph','heading'].includes(b.kind))?.id??'';setTargetId(id);const g=groupBlocks(snapshot.blocks).find(group=>group.blocks.some(b=>b.id===id));if(g)setExpanded(new Set([g.id]));}},[snapshot,photoId,targetId]);

 const save=useCallback((update:(current:Database)=>Database)=>{
  // Show each intent immediately; only the newest persistence response can
  // replace it. The serialized write still starts from fresh stored data.
  let optimistic:Database|undefined;
  try{if(latestDb.current)optimistic=update(structuredClone(latestDb.current));}catch(e){return Promise.reject(e);}
  const serial=++saveSerial.current;pendingSaves.current++;
  if(optimistic){latestDb.current=optimistic;setDb(optimistic);}
  const task=saveQueue.current.catch(()=>{}).then(async()=>{
   try{const current=await loadDatabase(),next=update(structuredClone(current));await saveDatabase(next,current);const stored=await loadDatabase();if(serial===saveSerial.current){latestDb.current=stored;setDb(stored);}}
   catch(e){notify(errorText(e),true);if(serial===saveSerial.current)try{const stored=await loadDatabase();latestDb.current=stored;setDb(stored);}catch{}throw e;}
   finally{pendingSaves.current--;}
  });saveQueue.current=task;return task;
 },[notify]);
 const changeBlog=useCallback(async(mode:BlogChange,input:string):Promise<string>=>{
  if(blogPending.current)throw new Error('블로그 설정 저장이 끝난 뒤 다시 선택해 주세요.');
  blogPending.current=true;setBlogSaving(true);
  try{
   if(mode==='add')return await saveBlogAddress(input,save);
   if(mode==='select')await selectBlogAddress(input,save);else await removeBlogAddress(input,save);
   return '';
  }finally{blogPending.current=false;setBlogSaving(false);}
 },[save]);
 const sameWritingBlog=handledWritingBlog.current?.sessionId===writingBlog?.sessionId&&handledWritingBlog.current?.url===writingBlog?.url;
 const pendingWritingBlog=!demo&&!optionsPage&&!sameWritingBlog?writingBlog:null;
 const autoBlogUrl=pendingWritingBlog&&db&&db.settings.blogUrl!==pendingWritingBlog.url&&
  registeredBlogs(db.settings).includes(pendingWritingBlog.url)?pendingWritingBlog.url:undefined;
 const blogSwitching=blogSaving||!!autoBlogUrl;
 useEffect(()=>{
  if(!pendingWritingBlog||!db||blogSaving||blogPending.current)return;
  // Ordinary snapshots of the same editor must respect a manual choice.
  handledWritingBlog.current=pendingWritingBlog;
  if(autoBlogUrl)void changeBlog('select',autoBlogUrl).catch(error=>notify(errorText(error),true));
 },[pendingWritingBlog,db,blogSaving,autoBlogUrl,changeBlog,notify]);
 const execute=useCallback(async(request:EditorRequest,success:string)=>{const before=latestSnapshot.current,epoch=documentEpoch.current,confirmed=confirmedVersion.current;snapshotSerial.current++;setBusy(true);try{const r=await editorRequest(request);if(epoch!==documentEpoch.current||confirmed!==confirmedVersion.current)return r.ok;if(!r.ok){if(r.recoveryRequired)setRecoveryLock({sessionId:before?.sessionId,message:r.error});throw new Error(r.error);}if(request.type==='photo-move'&&before){const target=movedPhotoTarget(before,r.snapshot,request.targetId);if(target){setTargetId(target);setExpanded(new Set(groupBlocks(r.snapshot.blocks).filter(group=>group.blocks.some(block=>block.id===target)).map(group=>group.id)));}}snapshotSerial.current++;confirmedVersion.current++;setSnapshot(r.snapshot);setConnection('');if(request.type==='focus'&&!isExtension())document.querySelector<HTMLElement>('[data-demo-block="'+CSS.escape(request.blockId)+'"]')?.scrollIntoView({block:'center',behavior:'smooth'});notify(r.unchanged?request.type==='photo-ai-on'?'모든 사진의 AI 활용 설정이 이미 켜져 있어요.':request.type==='photo-move'?'사진이 이미 지정한 위치에 있어요.':'선택 영역에 이미 같은 서식이 적용되어 있어요.':success);return true;}catch(e){notify(errorText(e),true);await refresh();return false;}finally{setBusy(false);}},[notify,refresh]);
 const selectedPreset=db?.presets.find(p=>p.id===presetId)??db?.presets[0];
 let displaySelection=snapshot?.selection;
 if(tab==='format'&&selectedPreset?.format.paragraphStyle==='quote'&&snapshot){try{displaySelection=quoteTarget(snapshot);}catch{displaySelection=null;}}
 const selectionBlock=snapshot?.blocks.find(b=>b.id===displaySelection?.blockId);
 const selectedParagraphCount=displaySelection?.valid&&snapshot?snapshot.blocks.slice(snapshot.blocks.findIndex(b=>b.id===displaySelection.blockId),snapshot.blocks.findIndex(b=>b.id===displaySelection.endBlockId)+1).filter(b=>['paragraph','heading','quote'].includes(b.kind)).length:0;
 async function selectQuoteStyle(quoteStyle:QuoteStyle){
  if(!selectedPreset)return;
  const id=selectedPreset.id;setBusy(true);
  try{await save(current=>({...current,presets:current.presets.map(p=>{if(p.id!==id)return p;const format={...p.format,quoteStyle};delete format.align;return validatePreset({...p,format});})}));}catch{}finally{setBusy(false);}
 }
 const photoPositions=useMemo(()=>{let previous='';const result=new Map<string,string>();for(const b of snapshot?.blocks??[]){if(['paragraph','heading'].includes(b.kind)&&b.text.trim())previous=b.id;else if(b.kind==='photo')result.set(b.id,previous);}return result;},[snapshot?.revision]);
 const bodyText=snapshot?.blocks.filter(b=>['paragraph','heading'].includes(b.kind)).map(b=>b.text).join(' ')??'';
 const keywords=useMemo(()=>extractedKeywords(snapshot?.title??'',bodyText),[snapshot?.title,bodyText]);
 const ordinal=useMemo(()=>new Map((snapshot?.blocks??[]).filter(b=>['paragraph','heading'].includes(b.kind)&&b.text.trim()).map((b,i)=>[b.id,i+1])),[snapshot?.revision]);
 const groups=useMemo(()=>groupBlocks(snapshot?.blocks??[]),[snapshot?.revision]);
 const photos=snapshot?.blocks.filter(b=>b.kind==='photo')??[];
 const target=snapshot?.blocks.find(b=>b.id===targetId),selection=snapshot?.selection;
 const canEdit=!!snapshot?.editable&&!snapshot.issue&&!snapshot.uploadBusy&&!snapshot.mediaPending&&!snapshot.mediaPreparing;
 const scopeName=displaySelection?.valid?(tab==='format'&&selectedPreset?.format.paragraphStyle==='quote'?'적용할 문단':displaySelection.collapsed?'기억한 삽입 위치':'기억한 선택 영역'):'본문에서 위치를 선택해 주세요';
 const settings=()=>{setSettingsPage('blog');setShowSettings(true);};
 const aiSettings=(section:AiSettingsSection)=>{setAiSettingsSection(section);setSettingsPage('ai');setShowSettings(true);};
 async function seedDemo(){await save(current=>({...current,settings:addBlog(current.settings,'https://blog.naver.com/example_blog'),posts:upsertPosts(current.posts,demoPosts).posts}));notify('예시 글 3개를 로컬 미리보기에 등록했어요.');}
 async function registerOpened(){if(!db?.settings.blogUrl){setShowSettings(true);notify('내 블로그 주소를 먼저 등록해 주세요.',true);return;}setBusy(true);try{const post=await capturePost(db.settings.blogUrl);await save(current=>({...current,posts:upsertPosts(current.posts,[post]).posts}));notify('열린 내 글을 등록했어요.');}catch(e){notify(errorText(e),true);}finally{setBusy(false);}}
 async function saveListedPost(post:Post){
  const valid=validatePost(post,db?.settings.blogUrl);
  await save(current=>{
   validateRegisteredPost(valid,current.settings);
   if(current.posts.some(item=>item.url===valid.url))return current;
   return {...current,posts:upsertPosts(current.posts,[valid]).posts};
  });
  notify('저장한 글에 보관했어요.');
 }
 async function importFile(file:File|undefined){if(!file)return;try{if(file.size>20*1024*1024)throw new Error('20MB 이하의 JSON 파일을 선택해 주세요.');const raw=await file.text();let backup:Backup;const value=JSON.parse(raw);if(Array.isArray(value)){if(!db?.settings.blogUrl)throw new Error('내 블로그 주소를 먼저 등록해 주세요.');backup={format:'naver-blog-helper',version:1,exportedAt:new Date().toISOString(),posts:value.map(p=>validateRegisteredPost(p,db.settings))};}else backup=parseBackup(raw);setPendingBackup(backup);setReplaceSettings(false);setShowSettings(true);}catch(e){notify(errorText(e),true);}}
 async function previewBreaks(){if(!db||!snapshot)return;try{if(!demo&&db.settings.rules.reflow)throw new Error('선택 범위 다시 정리를 해제해 주세요. 이 편집기에서는 기존 줄을 유지하면서 줄바꿈을 추가해요.');const next=buildBreakPlan(snapshot,db.settings.rules);if(!next.changes.length){notify('현재 규칙으로 변경할 줄바꿈이 없어요.');return;}setPlan(next);setSelectedChanges(new Set(next.changes.map(c=>c.blockId)));}catch(e){notify(errorText(e),true);}}
 const demoSelection=(event:React.MouseEvent<HTMLElement>,id:string)=>{
  if(!demo)return;const node=event.currentTarget,sel=window.getSelection(),b=snapshot?.blocks.find(v=>v.id===id);if(!b||!['paragraph','heading','quote'].includes(b.kind))return;
  if(sel?.rangeCount){const range=sel.getRangeAt(0),element=(node:Node)=>(node.nodeType===Node.ELEMENT_NODE?node as Element:node.parentElement)?.closest<HTMLElement>('[data-demo-block]'),first=element(range.startContainer),last=element(range.endContainer);if(first&&last){const pre=document.createRange();pre.selectNodeContents(first);pre.setEnd(range.startContainer,range.startOffset);const start=pre.toString().length;pre.selectNodeContents(last);pre.setEnd(range.endContainer,range.endOffset);demoEditor.select(first.dataset.demoBlock!,start,pre.toString().length,last.dataset.demoBlock!);void refresh();return;}}
  demoEditor.select(id,b.text.length,b.text.length);void refresh();
 };
 if(!db)return <div className="loading"><Busy label="내 설정을 불러오고 있어요."/>{toast&&<Notice tone="warning">{toast.text}</Notice>}</div>;
 async function checkConnection(){setCheckingConnection(true);try{await refresh();}finally{setCheckingConnection(false);}}
 const recoveryIssue=snapshot?.issue??recoveryLock?.message;
 const photoCount=snapshot?currentPhotos(snapshot).length:0;
 const hasDraft=!!(snapshot?.title.trim()||bodyText.trim()||snapshot?.blocks.some(block=>block.kind==='quote'&&block.text.trim()));
 const currentLabel=snapshot?.editable?['현재 글',snapshot.title.trim()||(photoCount?`사진 ${photoCount}장`:hasDraft?'':'빈 글쓰기')].filter(Boolean).join(' · '):'글쓰기 연결 대기';
 const footerUndo=<button className="secondary undo" disabled={busy||!snapshot?.canUndo} onClick={()=>void execute({type:'undo'},'문구와 서식을 되돌렸어요.')}><Undo2 size={16}/>되돌리기</button>;
 const panel=<aside className="panel">
  <header className="panel-header"><span className="brand-icon geulbugi-brand"><img src="/icons/128.png" alt=""/></span><div className="brand-title"><h1>글부기</h1><p className="brand-subtitle">블로그 편집 도우미</p><span className="connection"><span className={'dot '+(!snapshot?.editable?'muted':'')}/><span title={currentLabel}>{currentLabel}</span></span></div><AiHeader status={aiStatus} photos={photoCount} hasDraft={hasDraft} onClick={()=>setTab('ai')}/><button className="icon-btn" title="설정" aria-label="설정" onClick={settings}><SettingsIcon size={19}/></button></header>
  {demo&&<div className="demo-badge"><LayoutPanelLeft size={14}/>사용 방법 미리보기 · 예시 문서</div>}
  <div className={'selection-card '+(!displaySelection?.valid?'needs-selection':'')}><div><small>{scopeName}</small><p>{displaySelection?.valid?(selectedParagraphCount>1?selectedParagraphCount+'개 문단':ordinal.has(displaySelection.blockId)?String(ordinal.get(displaySelection.blockId))+'번 문단':selectionBlock?.kind==='quote'?'인용구 문단':'선택한 본문')+' · '+(displaySelection.text||selectionBlock?.text||'빈 문단').slice(0,30):snapshot?'적용할 글자 또는 삽입 위치를 선택해 주세요.':connection}</p></div>{displaySelection?.valid&&<button onClick={()=>void execute({type:'focus',blockId:displaySelection.blockId},'본문 위치를 확인했어요.')} className="text-btn">본문에서 확인</button>}</div>
  <nav className="tabbar" aria-label="편집 기능">{TABS.map(({key,label,icon:Icon})=><button key={key} className={tab===key?'active':''} aria-pressed={tab===key} onClick={()=>setTab(key)}><Icon size={17}/>{label}</button>)}</nav>
  {(snapshot?.mediaPending||snapshot?.mediaPreparing)&&<Notice tone="warning">{snapshot.mediaPreparing?'사진 정보를 자동으로 확인하고 있어요. 끝나면 원래 위치로 돌아와요. 직접 입력하거나 스크롤하면 확인을 멈춰요.':<>{snapshot.mediaIssue??'사진 자동 확인을 마치지 못했어요.'} <button className="text-btn" onClick={()=>void refresh(true)}>사진 다시 확인</button></>}</Notice>}
  <div className="panel-body" ref={panelBody}>
   {(recoveryIssue||!snapshot?.editable)&&<RecoveryBanner issue={recoveryIssue} connecting={connection==='편집기에 연결하고 있어요.'} busy={busy||checkingConnection} onCheck={()=>void checkConnection()} onGuide={()=>setShowRecovery(true)}/>}
   <div hidden={tab!=='ai'}><AiWritingPanel active={tab==='ai'&&!showSettings} connectionRefresh={aiConnectionRefresh} db={db} snapshot={snapshot} busy={busy} onExecute={execute} onSettings={aiSettings} onTab={setTab} onStatusChange={setAiStatus} notify={notify}/></div>
   {tab==='format'&&<>
    <div className="section-title"><h2>자주 쓰는 서식</h2><button className="text-btn" onClick={()=>setEditingPreset({id:crypto.randomUUID(),name:'',description:'',format:{}})}><Plus size={14}/>추가</button></div>
    <div className="preset-grid">{db.presets.map(p=>{
     const shortcuts=shortcutKeys.status==='ready'||shortcutKeys.status==='loading'?Array.from({length:8},(_,i)=>String(i+1)).filter(slot=>db.settings.shortcutPresets[slot]===p.id&&shortcutKeys.keys?.[slot]).map(slot=>({slot,key:shortcutKeys.keys![slot]})):[];
     return <button key={p.id} className={'preset-card '+(selectedPreset?.id===p.id?'selected':'')} onClick={()=>setPresetId(p.id)}><span className="preset-name">{p.format.paragraphStyle==='quote'&&<Quote size={15}/>} {p.name}{selectedPreset?.id===p.id&&<CheckCircle2 size={16}/>}</span><span className="preset-description" style={{fontWeight:p.format.bold?700:undefined,color:p.format.color}}>{p.description||'내가 저장한 서식'}</span>{shortcuts.length>0&&<span className="preset-shortcuts" aria-label={p.name+' 등록된 단축키'}>{shortcuts.map(({slot,key})=><kbd key={slot} title={'단축키 '+slot} aria-label={'단축키 '+slot+': '+key}>{key}</kbd>)}</span>}</button>;
    })}</div>
    {selectedPreset&&<>
     <div className="section-title"><h3>{selectedPreset.name}</h3><button className="text-btn" onClick={()=>setEditingPreset(structuredClone(selectedPreset))}>수정</button></div>
     {selectedPreset.format.paragraphStyle==='quote'&&<QuoteStylePicker compact value={resolveQuoteStyle(selectedPreset.format,selectionBlock)} disabled={busy} onChange={style=>void selectQuoteStyle(style)}/>}
     <div className="format-properties"><div><small>글자 크기</small><b>{selectedPreset.format.fontSize??'유지'}</b></div><div><small>글자색</small>{selectedPreset.format.color?<span className="color-summary"><i style={{background:selectedPreset.format.color}}/>{selectedPreset.format.color}</span>:<b>유지</b>}</div><div><small>굵게</small><b className={selectedPreset.format.bold?'green':''}>{selectedPreset.format.bold===undefined?'유지':selectedPreset.format.bold?'굵게':'보통'}</b></div><div><small>배경색</small>{selectedPreset.format.background?<i className="color-chip" style={{background:selectedPreset.format.background}}/>:<b>유지</b>}</div><div><small>문단 정렬</small><b>{selectedPreset.format.paragraphStyle==='quote'&&selectedPreset.format.quoteStyle?'모양 기본 정렬':<>{({left:'왼쪽',center:'가운데',right:'오른쪽'} as const)[selectedPreset.format.align??'left']}{!selectedPreset.format.align&&' 유지'}</>}</b></div><div><small>문단 스타일</small><b>{selectedPreset.format.paragraphStyle==='quote'?'인용구':selectedPreset.format.paragraphStyle==='body'?'일반 문단':'유지'}</b></div></div>
     <p className="helper">지정하지 않은 속성은 유지해요.</p>
     <div className="preset-preview"><small>미리보기</small>{selectedPreset.format.paragraphStyle==='quote'?<QuotePreview quoteStyle={resolveQuoteStyle(selectedPreset.format,selectionBlock)}><p style={{whiteSpace:'pre-wrap',fontSize:selectedPreset.format.fontSize??16,color:selectedPreset.format.color,fontWeight:selectedPreset.format.bold===undefined?undefined:selectedPreset.format.bold?700:400}}>{displaySelection?.text.slice(0,80)||'천천히 걸어도 충분히 좋은 하루예요.'}</p></QuotePreview>:<p style={{whiteSpace:'pre-wrap',fontSize:selectedPreset.format.fontSize??16,color:selectedPreset.format.color,fontWeight:selectedPreset.format.bold?700:400,backgroundColor:selectedPreset.format.background,textAlign:selectedPreset.format.align}}>{selection?.text.slice(0,80)||'천천히 걸어도 충분히 좋은 하루예요.'}</p>}</div>
    </>}
   </>}
   <div hidden={tab!=='posts'} inert={blogSwitching||undefined}><OwnPostsPanel key={db.settings.blogUrl} active={tab==='posts'&&!blogSwitching} blogUrl={db.settings.blogUrl} blogUrls={registeredBlogs(db.settings)} onSelectBlog={async url=>{await changeBlog('select',url);}} posts={db.posts} onSave={saveListedPost} editorCategory={snapshot?.editable?snapshot.category:undefined} editorCategoryLoading={snapshot?.categoryPendingBlogUrl===db.settings.blogUrl} editorSessionId={snapshot?.sessionId} keywords={keywords} linkedUrls={snapshot?.linkedUrls??[]} busy={busy||blogSwitching} canInsert={canEdit&&!!selection?.valid&&selection.collapsed} demo={demo} onInsert={post=>void execute({type:'link',post},'링크 미리보기 카드를 삽입했어요.')} onSettings={settings} onRegister={()=>setShowRegister(true)} onOpened={()=>void registerOpened()} onImport={()=>fileInput.current?.click()} onDemo={()=>void seedDemo()}/></div>
   {tab==='photos'&&<>
    <PhotoAiControls snapshot={snapshot} busy={busy} onApply={execute} onReconnect={demo?undefined:()=>void openExtensionManager().catch(e=>notify(errorText(e),true))}/>
    <div className="section-title"><h2>사진 위치 정리</h2><PhotoUploadButton disabled={busy||!canEdit||!target} onUpload={files=>execute({type:'photo-add',targetId,placement,files,expected:{sessionId:snapshot!.sessionId,documentKey:snapshot!.documentKey,revision:snapshot!.revision}},'사진 '+files.length+'장을 네이버에 전달했어요. 업로드 완료를 기다려 주세요.')} onError={text=>notify(text,true)} onCancel={()=>notify('사진 선택을 취소했어요.')}/></div><p className="helper">위치를 선택하고 새 사진을 눌러 파일을 고르세요. 여러 사진은 개별 사진으로 순서대로 추가해요. 한 번에 20장·합계 20MB까지 선택할 수 있어요.</p>
    <div className="section-title"><h3>본문 사진 <span className="green">{photos.length}개</span></h3><button className="icon-btn" aria-label="사진 목록 새로고침" onClick={()=>void refresh()}><RefreshCw size={16}/></button></div>
    {photos.length?<div className="photo-list">{photos.map((b,i)=>{const previous=photoPositions.get(b.id);return <button key={b.id} className={'photo-row '+(photoId===b.id?'chosen':'')} onClick={()=>setPhotoId(b.id)}><span className="radio-dot">{photoId===b.id&&<i/>}</span><img src={b.photo!.src} alt={b.photo!.alt} loading="lazy" referrerPolicy="no-referrer"/><span><b>사진 {String(i+1).padStart(2,'0')}{b.photo!.groupSize>1?' · '+b.photo!.groupSize+'장 묶음':''}</b><small>{previous?ordinal.get(previous)+'번 문단 뒤':'본문 시작'}{b.photo!.caption&&<em>캡션: {b.photo!.caption.slice(0,30)}</em>}</small></span></button>;})}</div>:<Empty title="본문에 사진이 없어요" body="삽입 위치를 선택한 뒤 위의 새 사진 버튼으로 사진을 추가해 주세요."/>}
    <div className="section-title position-title"><h3>이동할 위치</h3><button className="text-btn" onClick={()=>{if(selection?.valid&&snapshot?.blocks.some(b=>b.id===selection.blockId&&['paragraph','heading'].includes(b.kind))){setTargetId(selection.blockId);setPositionQuery('');setCursorJump(n=>n+1);setExpanded(new Set(groups.filter(g=>g.blocks.some(b=>b.id===selection.blockId)).map(g=>g.id)));void execute({type:'focus',blockId:selection.blockId},'현재 위치를 확인했어요.');}else notify('사진을 배치할 일반 문단이나 소제목을 먼저 선택해 주세요.',true);}}>현재 커서 근처</button></div>
    <div className="searchbox compact"><Search size={16}/><input placeholder="문단 내용으로 위치 찾기" value={positionQuery} onChange={e=>setPositionQuery(e.target.value)} aria-label="사진 위치 검색"/></div>
    <div className="position-groups">{groups.map(group=>{const blocks=group.blocks.filter(b=>['paragraph','heading'].includes(b.kind)&&b.text.trim()&&(!positionQuery||b.text.includes(positionQuery)));if(!blocks.length)return null;const open=!!positionQuery||expanded.has(group.id);return <section className="position-group" key={group.id}><button className="group-heading" onClick={()=>setExpanded(prev=>{const next=new Set(prev);if(next.has(group.id))next.delete(group.id);else next.add(group.id);return next;})}>{open?<ChevronDown size={16}/>:<ChevronRight size={16}/>}<b>{group.title}</b><small>{group.paragraphCount}문단 · 사진 {group.photoCount}</small></button>{open&&<WindowedBlocks blocks={blocks} selected={targetId} focusToken={cursorJump} onSelect={setTargetId} ordinal={ordinal}/>}</section>;})}</div>
    <div className="segmented"><button className={placement==='before'?'active':''} onClick={()=>setPlacement('before')}>문단 앞</button><button className={placement==='after'?'active':''} onClick={()=>setPlacement('after')}>문단 뒤</button></div>
    {target&&<div className="placement-summary"><span>선택한 사진 <ArrowDown size={14}/> {ordinal.has(target.id)?ordinal.get(target.id)+'번 문단':'빈 문단'} {placement==='before'?'앞':'뒤'}</span><p>{target.text.slice(0,55)||'커서가 놓인 빈 문단'}</p></div>}
    {snapshot?.uploadBusy&&<Notice>사진 업로드가 끝날 때까지 기다려 주세요. 네이버 화면에서 사진이 표시되는지 확인할 수 있어요.</Notice>}
   </>}
   <div hidden={tab!=='schedule'}><SchedulePanel onReconnect={demo?undefined:()=>void openExtensionManager().catch(e=>notify(errorText(e),true))} snapshot={snapshot} preferences={db.settings.schedule} busy={busy} demo={demo} onApply={execute} onSave={schedule=>save(current=>({...current,settings:{...current.settings,schedule:{...(current.settings.schedule??DEFAULT_SCHEDULE),...schedule}}}))}/></div>
   {tab==='breaks'&&<>
    <h2>모바일 줄바꿈</h2><p className="subline">문구를 고치지 않고 읽기 좋은 간격으로 정리해요.</p>
    <section className="break-guide" aria-label="줄바꿈 사용 순서"><h3>처음이라면 이렇게 해 보세요</h3><ol><li>일부만 정리하려면 네이버 본문을 드래그하고, 전체를 정리하려면 아래에서 <strong>일반 본문</strong>을 고르세요.</li><li><strong>변경 전후 미리보기</strong>를 눌러 ↵ 위치를 확인하세요.</li><li>미리보기에서 <strong>선택한 부분에 적용</strong>을 누르면 본문에 반영돼요.</li></ol></section>
    <RulesEditor rules={db.settings.rules} canReflow={demo} onChange={patch=>save(current=>({...current,settings:{...current.settings,rules:{...current.settings.rules,...patch}}}))}/>
    <div className="excluded"><h4>자동 제외</h4><div className="keyword-chips">{['소제목','사진 · 캡션','표 · 목록','인용구 · 코드','링크 카드'].map(text=><span key={text}>{text}</span>)}</div></div>
    <BreakExample rules={db.settings.rules}/>
    <button className="text-btn" onClick={()=>void openShortcuts().catch(e=>notify(errorText(e),true))}><Keyboard size={14}/>줄바꿈 단축키 지정</button><p className="helper">설정 → 단축키에서 ‘줄바꿈’을 선택하고 같은 번호의 키 조합을 지정하세요.</p>
    <p className="helper">변경할 줄바꿈이 없다고 나오면 적용 범위와 긴 문장 기준을 확인해 주세요. 기존 줄바꿈을 보존하면 이미 나눈 줄은 그대로 유지해요.</p>
   </>}
  </div>
  {!(editingPreset||showRegister||showSettings||plan||showRecovery)&&<EventNotice/>}
  <footer className="panel-footer">{tab==='ai'?<small>저장과 발행은 네이버에서 직접 실행해 주세요.</small>:tab==='schedule'?<small>네이버 화면에서 확인 후 발행을 누르면 예약이 완료돼요.</small>:tab==='format'?<><small>{selectedPreset?.format.paragraphStyle==='quote'?selectedParagraphCount>1?'선택한 '+selectedParagraphCount+'개 문단을 하나의 인용구로 묶어요.':'문단을 클릭하거나 여러 문단을 드래그해 적용하세요.':'본문에서 글자를 드래그한 뒤 적용하세요.'}</small><FormatApplyControls snapshot={snapshot} preset={selectedPreset} busy={busy} onApply={()=>selectedPreset&&void execute({type:'format',preset:selectedPreset},selectedPreset.name+' 서식을 적용했어요.')} onEditPreset={()=>selectedPreset&&setEditingPreset(structuredClone(selectedPreset))} undo={footerUndo}/></>:tab==='photos'?<><small>사진·캡션·사진 묶음을 함께 이동해요.</small><div className="button-row"><button className="primary" disabled={busy||!photoId||!targetId||snapshot?.uploadBusy||!canEdit} onClick={()=>void execute({type:'photo-move',photoId,targetId,placement},'사진을 지정 위치로 옮겼어요.')}>지정 위치로 이동</button>{footerUndo}</div></>:tab==='breaks'?<><div className="button-row"><button className="primary" disabled={busy||!canEdit} onClick={()=>void previewBreaks()}>변경 전후 미리보기</button>{footerUndo}</div><small>최종 확인은 네이버 모바일 화면 미리보기에서 해 주세요.</small></>:<><small>첫 삽입 위치를 본문에서 선택하세요. 이후에는 카드 뒤에 이어서 넣을 수 있어요.</small>{footerUndo}</>}<button className="text-btn recovery-help" onClick={()=>setShowRecovery(true)}>연결·복구 도움말</button><span className="local-storage"><ShieldCheck size={13}/>설정과 내 글은 이 PC에 저장 · <a href={privacyUrl()} target="_blank" rel="noopener noreferrer">개인정보처리방침</a>{extensionVersion&&(sidePanelPage?<UpdateNotice version={extensionVersion} blocked={busy||Boolean(editingPreset||showRegister||showSettings||plan||showRecovery)}/>:<small aria-label={'설치 버전 '+extensionVersion}> · v{extensionVersion}</small>)}</span></footer>
 </aside>;
 return <EventNoticeContext.Provider value={{message:toast,onDismiss:()=>setToast(null)}}><div className={previewWorkspace?'preview-app':'extension-app'}>
  {previewWorkspace&&<><header className="preview-heading"><div><span className="eyebrow">NAVER BLOG EDITING COMPANION</span><h1>글쓰기에 필요한 작업을, 한곳에서.</h1><p>서식 · 인용구 · 내 글 · 사진 · 줄바꿈 · 예약 발행</p></div><span className="preview-pill">개발 미리보기</span></header><div className="workspace"><section className="editor-preview"><div className="browser-strip"><i/><i/><i/><span>네이버 블로그 · 예시 글쓰기 화면</span><span className="browser-url">blog.naver.com</span></div><div className="native-header"><b><span>NAVER</span> 블로그</b><span className="native-note">로컬 예시 문서</span></div><div className="native-tools"><Type size={17}/><span>본문</span><span>16</span><Bold size={16}/><AlignLeft size={17}/><Link2 size={17}/><Image size={17}/><Quote size={17}/><span className="tool-note">여러 줄 드래그로 서식을 적용해요. 인용구는 문단 클릭도 가능해요.</span></div><div className="document-scroll"><article className="document"><span className="document-category">일상 · 아이와 함께</span><h1>{snapshot?.title}</h1><div className="document-meta">2026.10.06 <span/>예시 문서</div>{snapshot?.blocks.map(b=>b.kind==='photo'?<figure className="demo-photo" key={b.id}><img src={b.photo!.src} alt={b.photo!.alt}/><figcaption>{b.photo!.caption}{b.photo!.groupSize>1&&<span> · {b.photo!.groupSize}장 묶음</span>}</figcaption></figure>:b.kind==='table'?<div className="demo-table" key={b.id}><b>준비물</b><span>물 · 간식 · 겉옷</span></div>:b.kind==='link-card'&&b.linkCard?<a key={b.id} className="demo-link-card" href={b.linkCard.url} target="_blank" rel="noopener noreferrer">{b.linkCard.image&&<img src={b.linkCard.image} alt=""/>}<div><strong>{b.linkCard.title}</strong><p>{b.linkCard.description}</p><small>{b.linkCard.domain}</small></div></a>:<div key={b.id} data-demo-block={b.id} onMouseUp={e=>demoSelection(e,b.id)} className={'demo-text '+b.kind+(selection?.blockId===b.id?' remembered':'')} style={{textAlign:b.align}}>{b.kind==='quote'?<QuotePreview quoteStyle={b.quoteStyle??'quotation_line'}><RichText runs={b.runs}/></QuotePreview>:<RichText runs={b.runs}/>}</div>)}</article></div></section>{panel}</div><div className="preview-steps"><span><i>1</i>본문에서 위치를 선택</span><span><i>2</i>서식이나 모양을 선택</span><span><i>3</i>적용 버튼을 클릭</span></div></>}
  {!previewWorkspace&&panel}
  <input type="file" accept=".json,application/json" hidden ref={fileInput} onChange={e=>{void importFile(e.target.files?.[0]);e.target.value='';}}/>
  {showRecovery&&<EditorRecoveryDialog snapshot={snapshot} onClose={()=>setShowRecovery(false)} onCheck={checkConnection} onReload={()=>{setShowRecovery(false);setSnapshot(null);setConnection('저장한 글쓰기를 다시 연결하고 있어요. 잠시 기다려 주세요.');notify('글쓰기를 새로고침했어요. 저장한 초안이 보이는지 확인해 주세요.');void refresh();}}/>}
  {editingPreset&&<PresetDialog preset={editingPreset} onClose={()=>setEditingPreset(null)} onSave={async p=>{const valid=validatePreset(p);await save(current=>({...current,presets:current.presets.some(old=>old.id===valid.id)?current.presets.map(old=>old.id===valid.id?valid:old):[...current.presets,valid]}));setPresetId(valid.id);setEditingPreset(null);notify('프리셋을 저장했어요.');}} onDelete={db.presets.length>1&&db.presets.some(p=>p.id===editingPreset.id)?async()=>{await save(current=>({...current,presets:current.presets.filter(p=>p.id!==editingPreset.id),settings:{...current.settings,shortcutPresets:Object.fromEntries(Object.entries(current.settings.shortcutPresets).filter(([,id])=>id!==editingPreset.id))}}));setEditingPreset(null);}:undefined}/>}
  {showRegister&&<RegisterDialog ownBlog={db.settings.blogUrl} onClose={()=>setShowRegister(false)} onRegister={async post=>{await save(current=>({...current,posts:upsertPosts(current.posts,[post]).posts}));setShowRegister(false);notify('내 글 자료를 저장했어요.');}} notify={notify} onSettings={()=>{setShowRegister(false);setShowSettings(true);}}/>}
  {showSettings&&<SettingsDialog initialPage={settingsPage} initialAiSection={settingsPage==='ai'?aiSettingsSection:undefined} onBlogChange={changeBlog} db={db} snapshot={snapshot} onClose={()=>{setShowSettings(false);setAiConnectionRefresh(previous=>previous+1);}} save={save} notify={notify} onImport={()=>fileInput.current?.click()} backup={pendingBackup} replaceSettings={replaceSettings} setReplaceSettings={setReplaceSettings} clearBackup={()=>setPendingBackup(null)}/>}
  {plan&&<Modal title="줄바꿈 미리보기" wide onClose={()=>setPlan(null)}><div className="preview-controls"><span>{plan.rules.scope==='body'?'일반 본문':'선택한 일반 본문'}만 변경해요.</span><span className="tiny-tag">{plan.changes.length}개 문단</span><div className="keyword-chips"><span>빈 줄 간격 {plan.rules.sentences}문장</span><span>{plan.rules.longMode==='length'?'길이 우선':'문장·구절 우선'} · 기준 {plan.rules.longLength}자</span><span>빈 줄 {plan.rules.blankLines}줄</span>{plan.rules.reflow&&<span>선택 범위 재정리</span>}</div></div><BreakPreview changes={plan.changes} selected={selectedChanges} onToggle={blockId=>setSelectedChanges(prev=>{const next=new Set(prev);if(next.has(blockId))next.delete(blockId);else next.add(blockId);return next;})}/><div className="preservation-row"><span><Check size={15}/>문구 유지</span><span><Link2 size={15}/>일반 링크 유지</span><span><Type size={15}/>서식 유지</span><small>보호된 요소 {plan.excluded}개 제외</small></div><Notice>↵ 표시는 실제 줄바꿈 위치예요. 모바일 참고 화면에서는 화면 폭에 따라 줄이 더 접힐 수 있어요.</Notice><footer className="modal-footer"><small>적용 전에는 본문이 바뀌지 않아요.</small>{snapshot?.issue&&<button className="secondary" onClick={()=>{setPlan(null);setShowRecovery(true);}}>복구 안내</button>}<button className="secondary" onClick={()=>setPlan(null)}>취소</button><button className="primary" disabled={busy||!selectedChanges.size||!canEdit} onClick={async()=>{const applied=await execute({type:'linebreak',plan:{...plan,changes:plan.changes.filter(c=>selectedChanges.has(c.blockId))}},'줄바꿈을 적용했어요.');if(applied)setPlan(null);}}>선택한 부분에 적용</button></footer></Modal>}
 </div></EventNoticeContext.Provider>;
}

function RegisterDialog({ownBlog,onClose,onRegister,notify,onSettings}:{ownBlog:string;onClose:()=>void;onRegister:(post:Post)=>Promise<void>;notify:(text:string,error?:boolean)=>void;onSettings:()=>void}){
 const [url,setUrl]=useState(''),[title,setTitle]=useState(''),[tags,setTags]=useState(''),[excerpt,setExcerpt]=useState(''),[date,setDate]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function read(){setBusy(true);setError('');try{const post=await fetchPost(url,ownBlog);setUrl(post.url);setTitle(post.title);setTags(post.tags.join(', '));setExcerpt(post.excerpt);setDate(post.publishedAt);notify('원문에서 제목·태그·발췌를 읽었어요.');}catch(e){setError(errorText(e));}finally{setBusy(false);}}
 return <Modal title="내 글 URL 등록" onClose={onClose}><div className="dialog-body">{!ownBlog?<Empty title="내 블로그 주소를 등록해 주세요" body="내 글만 검색할 수 있도록 블로그를 먼저 연결해요."><button className="primary" onClick={onSettings}>블로그 주소 설정</button></Empty>:<><label className="stacked-label">게시글 URL<div className="button-row"><input value={url} placeholder="https://blog.naver.com/아이디/글번호" onChange={e=>setUrl(e.target.value)}/><button className="secondary" disabled={busy||!url} onClick={()=>void read()}>{busy?'읽는 중':'원문 읽기'}</button></div></label><label className="stacked-label">제목<input value={title} maxLength={300} onChange={e=>setTitle(e.target.value)}/></label><div className="button-row"><label className="stacked-label">태그<input value={tags} placeholder="쉼표로 구분" onChange={e=>setTags(e.target.value)}/></label><label className="stacked-label">발행일<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label></div><label className="stacked-label">원문 일부 발췌<textarea rows={4} value={excerpt} maxLength={600} placeholder="원문에서 가져온 일부 문장을 입력해 주세요." onChange={e=>setExcerpt(e.target.value)}/></label><p className="helper">자동 읽기가 제한되면 원문을 직접 확인해 입력할 수 있어요.</p></>}{error&&<Notice tone="warning">{error}</Notice>}</div><footer className="modal-footer"><button className="secondary" onClick={onClose}>취소</button><button className="primary" disabled={busy||!ownBlog||!title.trim()||!url} onClick={async()=>{setBusy(true);try{const post=validatePost({...canonicalPost(url),title,tags:tags.split(',').map(s=>s.trim()).filter(Boolean),excerpt,publishedAt:date,collectedAt:new Date().toISOString()},ownBlog);await onRegister(post);}catch(e){setError(errorText(e));}finally{setBusy(false);}}}>내 글 등록</button></footer></Modal>;
}
function SettingsDialog({initialPage='blog',initialAiSection,onBlogChange,db,snapshot,onClose,save,notify,onImport,backup,replaceSettings,setReplaceSettings,clearBackup}:{initialPage?:'blog'|'ai';initialAiSection?:AiSettingsSection;onBlogChange:(mode:BlogChange,input:string)=>Promise<string>;db:Database;snapshot:Snapshot|null;onClose:()=>void;save:(update:(current:Database)=>Database)=>Promise<void>;notify:(s:string,error?:boolean)=>void;onImport:()=>void;backup:Backup|null;replaceSettings:boolean;setReplaceSettings:(b:boolean)=>void;clearBackup:()=>void}){
 const [page,setPage]=useState<'blog'|'shortcuts'|'rules'|'backup'|'ai'>(backup?'backup':initialPage),[include,setInclude]=useState({presets:true,rules:true,posts:true});
 useEffect(()=>{if(backup)setPage('backup');},[backup]);
 return <Modal title="설정" wide onClose={onClose}><div className="settings-layout"><nav className="settings-nav">{([{key:'blog',name:'내 블로그',icon:BookOpen},{key:'shortcuts',name:'단축키',icon:Keyboard},{key:'rules',name:'줄바꿈 규칙',icon:WrapText},{key:'backup',name:'백업',icon:FileJson},{key:'ai',name:'AI 글쓰기',icon:Sparkles}] as const).map(item=><button key={item.key} className={page===item.key?'active':''} onClick={()=>setPage(item.key)}><item.icon size={17}/>{item.name}</button>)}</nav><div className="settings-content">
 {page==='ai'&&<AiSettingsPanel db={db} save={save} notify={notify} initialSection={initialAiSection}/>}
 {page==='blog'&&<BlogSettings savedUrl={db.settings.blogUrl} blogUrls={registeredBlogs(db.settings)} onSelect={async url=>{await onBlogChange('select',url);}} onRemove={async url=>{await onBlogChange('remove',url);}} postCount={db.posts.filter(p=>!db.settings.blogUrl||p.blogId===db.settings.blogUrl.split('/').at(-1)).length} connected={!!snapshot?.editable} onSave={input=>onBlogChange('add',input)}/> }
 {page==='shortcuts'&&<><h3>단축키</h3><p>실행할 기능을 연결하고 등록된 키 조합을 확인하세요.</p><ShortcutPresets presets={db.presets} bindings={db.settings.shortcutPresets} onChange={(slot,presetId)=>void save(current=>({...current,settings:{...current.settings,shortcutPresets:{...current.settings.shortcutPresets,[slot]:presetId}}})).catch(()=>{})}/><button className="outline-green" onClick={()=>void openShortcuts().catch(e=>notify(errorText(e),true))}><Keyboard size={16}/>키 조합 설정<ExternalLink size={14}/></button><Notice>서식은 글자를 선택하고, 인용구는 문단을 클릭하거나 드래그해 사용하세요. 줄바꿈은 현재 적용 범위와 규칙을 사용해요.</Notice></>}
 {page==='rules'&&<><h3>기본 줄바꿈 규칙</h3><RulesEditor rules={db.settings.rules} canReflow={!isExtension()} onChange={patch=>save(current=>({...current,settings:{...current.settings,rules:{...current.settings.rules,...patch}}}))}/><Notice>소제목·인용구·사진·표 등은 정리에서 제외해요.</Notice></>}
 {page==='backup'&&<><h3>백업 내보내기</h3><p>설정과 내 글 자료를 JSON 파일로 저장해요.</p><div className="backup-checkboxes">{([{key:'presets',label:'서식 프리셋'},{key:'rules',label:'설정 · 줄바꿈 · 예약 시간'},{key:'posts',label:'내 글 자료'}] as const).map(item=><label key={item.key}><input type="checkbox" checked={include[item.key]} onChange={e=>setInclude({...include,[item.key]:e.target.checked})}/>{item.label}</label>)}</div><button className="primary" disabled={!Object.values(include).some(Boolean)} onClick={()=>download('geulbugi-backup-'+new Date().toISOString().slice(0,10)+'.json',exportBackup(db,include))}><Download size={16}/>백업 파일 내보내기</button><hr/><h3>백업 가져오기</h3><button className="file-picker" onClick={onImport}><FileJson size={25}/><b>백업 파일 선택</b><span>JSON · 최대 20MB</span></button>{backup&&<div className="import-preview"><div className="section-title"><h4>가져오기 미리보기</h4><button className="icon-btn" aria-label="백업 미리보기 취소" onClick={clearBackup}><X size={16}/></button></div><div className="import-counts"><span>프리셋<strong>{backup.presets?.length??0}개</strong></span><span>설정<strong>{backup.settings?1:0}세트</strong></span><span>게시글<strong>{backup.posts?.length??0}개</strong></span></div><label><input type="radio" checked={!replaceSettings} onChange={()=>setReplaceSettings(false)}/>기존 설정 유지 · 새 프리셋만 추가</label><label><input type="radio" checked={replaceSettings} onChange={()=>setReplaceSettings(true)}/>가져온 설정과 프리셋으로 바꾸기</label><p className="helper">같은 게시글은 마지막 수집 시각을 비교해 갱신해요.</p><button className="primary full" onClick={async()=>{try{await save(current=>importBackup(current,backup,replaceSettings));clearBackup();notify('선택한 백업 자료를 가져왔어요.');}catch(e){notify(errorText(e),true);}}}>선택한 자료 가져오기</button></div>}<p className="helper"><ShieldCheck size={14}/>비밀번호·쿠키·세션 정보는 백업에 포함하지 않아요.</p></>}
 </div></div><footer className="modal-footer"><small>설정은 이 PC에 자동 저장돼요. <a href={privacyUrl()} target="_blank" rel="noopener noreferrer">개인정보처리방침</a></small><button className="secondary" onClick={onClose}>닫기</button></footer></Modal>;
}
