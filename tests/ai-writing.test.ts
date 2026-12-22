import {describe,it,expect} from 'vitest';
import {DEFAULT_AI_SETTINGS,DEFAULT_WRITING_PROMPT,AI_SAFETY,validateAiSettings,validateAiDraft,validateAiInput,writingPrompt,currentPhotos,insertionTargets,receiptIntact,isPhotoUrl} from '../src/core/ai-writing';
import {defaultDatabase} from '../src/core/defaults';
import {hydrateDatabase,exportBackup,parseBackup,importBackup} from '../src/core/backup';
import {mergeDatabase} from '../src/core/merge-database';
import {DemoEditor} from '../src/platform/demo';
import type {EditorRequest,Snapshot} from '../src/core/types';
const input={topic:'아이와 산책',required:'주차 무료',experience:'평일 방문',length:'medium' as const};
const draft={title:'산책 기록',sections:[{afterPhoto:0,paragraphs:[{kind:'body' as const,text:'직접 경험한 이야기를 시작해요.'}]},{afterPhoto:1,paragraphs:[{kind:'heading' as const,text:'산책 준비'},{kind:'body' as const,text:'입력한 준비물을 챙겼어요.'}]}]};
const expected=(s:Snapshot)=>({sessionId:s.sessionId,documentKey:s.documentKey,revision:s.revision});
describe('AI settings and existing backup compatibility',()=>{
 it('keeps legacy databases and backups unchanged',()=>{const db=defaultDatabase();expect(hydrateDatabase(db)).toEqual(db);expect(parseBackup(JSON.stringify(exportBackup(db,{rules:true,posts:true,presets:true}))).settings?.ai).toBeUndefined();});
 it('round-trips interview, prompt and style without copying tokens or drafts',()=>{
  const ai={...DEFAULT_AI_SETTINGS(),promptMode:'custom' as const,customPrompt:'내 프롬프트',answers:['독자','','말투','','','',''],styles:{'https://blog.naver.com/mine':{enabled:true,rules:'짧은 문장',traits:{말투:'존댓말'},sources:['https://blog.naver.com/mine/123'],updatedAt:'2026-12-16'}}};
  const db={...defaultDatabase(),settings:{...defaultDatabase().settings,ai:{...ai,token:'secret',draft:'private'}}};const backup=exportBackup(db,{rules:true,posts:false,presets:false});
  expect(JSON.stringify(backup)).not.toMatch(/secret|private|token/);expect(importBackup(defaultDatabase(),parseBackup(JSON.stringify(backup)),true).settings.ai?.customPrompt).toBe('내 프롬프트');
 });
 it('rejects invalid prompt, answer lengths and foreign style sources',()=>{
  expect(()=>validateAiSettings({...DEFAULT_AI_SETTINGS(),promptMode:'custom'})).toThrow();
  expect(()=>validateAiSettings({...DEFAULT_AI_SETTINGS(),answers:[''] })).toThrow();
  expect(()=>validateAiSettings({...DEFAULT_AI_SETTINGS(),customPrompt:'a'.repeat(4001)})).toThrow();
  expect(()=>validateAiSettings({...DEFAULT_AI_SETTINGS(),styles:{'https://blog.naver.com/mine':{enabled:true,rules:'',traits:{},sources:['https://evil.test/mine/123'],updatedAt:''}}})).toThrow();
 });
 it('merges separate blog styles and keeps concurrent prompt changes',()=>{
  const base={...defaultDatabase(),settings:{...defaultDatabase().settings,ai:DEFAULT_AI_SETTINGS()}};const a=structuredClone(base),b=structuredClone(base);
  a.settings.ai!.customPrompt='수정';a.settings.ai!.promptMode='custom';
  b.settings.ai!.styles['https://blog.naver.com/mine']={enabled:true,rules:'규칙',traits:{},sources:[],updatedAt:''};
  const merged=mergeDatabase(a,base,b);expect(merged.settings.ai?.customPrompt).toBe('수정');expect(merged.settings.ai?.styles['https://blog.naver.com/mine']).toBeDefined();
 });
 it('always applies factual rules with either prompt',()=>{const settings=DEFAULT_AI_SETTINGS();expect(writingPrompt(settings,input,'',0)).toContain(DEFAULT_WRITING_PROMPT);expect(writingPrompt({...settings,promptMode:'custom',customPrompt:'내 지시'},input,'',0)).toContain(AI_SAFETY);expect(writingPrompt({...settings,promptMode:'custom',customPrompt:'내 지시'},input,'',0)).toContain('내 지시');});
 it('preserves the provider in backups and concurrent setting merges without breaking older settings',()=>{
  const base={...defaultDatabase(),settings:{...defaultDatabase().settings,ai:DEFAULT_AI_SETTINGS()}},chosen=structuredClone(base),edited=structuredClone(base);chosen.settings.ai!.provider='claude';edited.settings.ai!.customPrompt='동시 수정';
  const merged=mergeDatabase(chosen,base,edited);expect(merged.settings.ai).toMatchObject({provider:'claude',customPrompt:'동시 수정'});
  const backup=exportBackup(chosen,{rules:true,posts:false,presets:false});expect(importBackup(defaultDatabase(),parseBackup(JSON.stringify(backup)),true).settings.ai?.provider).toBe('claude');
  const old=DEFAULT_AI_SETTINGS();delete old.provider;expect(validateAiSettings(old).provider).toBeUndefined();expect(()=>validateAiSettings({...old,provider:'unknown'})).toThrow();
 });
});
describe('AI data boundaries',()=>{
 it('preserves legacy keywords in the editable reference without truncating a full input',()=>{
  const experience='가'.repeat(6000),keywords='나'.repeat(500);
  const migrated=validateAiInput({...input,experience,keywords});
  expect(migrated).toEqual({...input,experience:`${experience}\n\n참고 키워드: ${keywords}`});
  expect(validateAiInput(migrated)).toEqual(migrated);
 });
 it('validates lengths and structured plain paragraphs',()=>{expect(validateAiInput(input)).toEqual(input);expect(validateAiDraft(draft,3)).toEqual(draft);expect(()=>validateAiDraft({...draft,sections:[{afterPhoto:4,paragraphs:draft.sections[0].paragraphs}]},3)).toThrow();expect(()=>validateAiDraft({...draft,sections:[draft.sections[1],draft.sections[0]]},3)).toThrow();expect(()=>validateAiDraft({...draft,title:'a\nb'},3)).toThrow();expect(()=>validateAiDraft({...draft,sections:[{afterPhoto:0,paragraphs:[{kind:'body',text:'a\nb'}]}]},0)).toThrow();});
 it('limits photo origins without accepting credentials or lookalike domains',()=>{expect(isPhotoUrl('https://postfiles.pstatic.net/path/a.jpg')).toBe(true);for(const url of ['https://pstatic.net.evil.test/a','file:///tmp/a','https://name:secret@postfiles.pstatic.net/a','http://postfiles.pstatic.net/a'])expect(isPhotoUrl(url)).toBe(false);});
 it('flattens photos in original order and plans insertion around groups',()=>{const s=new DemoEditor().snapshot();expect(currentPhotos(s).map(p=>p.group)).toEqual([1,2,3,3]);const plan=insertionTargets(s,draft);expect(plan[0].targetId).toBe('intro');expect(plan[1].targetId).toBe('body-2');expect(s.blocks.find(b=>b.id===plan[1].targetId)?.text).toContain('벤치');});
});
describe('AI insert, replace, remove and user edits',()=>{
 it('preserves original text and photos and never overwrites a nonempty title',async()=>{
  const editor=new DemoEditor(),before=editor.snapshot(),r=await editor.handle({type:'ai-insert',requestId:'write-1',expected:expected(before),draft});expect(r.ok).toBe(true);const after=editor.snapshot();expect(after.title).toBe(before.title);expect(after.blocks.filter(b=>b.photo)).toEqual(before.blocks.filter(b=>b.photo));expect(after.blocks.filter(b=>before.blocks.some(old=>old.id===b.id))).toEqual(before.blocks);expect(after.aiInsertion?.paragraphs).toBe(3);
 });
 it('does not duplicate repeated request IDs and replaces intact generated text',async()=>{
  const editor=new DemoEditor();await editor.handle({type:'ai-insert',requestId:'write-1',expected:expected(editor.snapshot()),draft});const first=editor.snapshot();await editor.handle({type:'ai-insert',requestId:'write-1',expected:expected(first),draft});expect(editor.snapshot().blocks).toEqual(first.blocks);
  await editor.handle({type:'ai-insert',requestId:'write-2',expected:expected(editor.snapshot()),draft:{...draft,sections:[{afterPhoto:0,paragraphs:[{kind:'body',text:'새로 쓴 글이에요.'}]}]}});expect(editor.snapshot().blocks.some(b=>b.text==='새로 쓴 글이에요.')).toBe(true);expect(editor.snapshot().blocks.some(b=>b.text===draft.sections[0].paragraphs[0].text)).toBe(false);
 });
 it('protects modified generated blocks and appends the next draft',async()=>{
  const editor=new DemoEditor();await editor.handle({type:'ai-insert',requestId:'first',expected:expected(editor.snapshot()),draft});const block=editor.snapshot().blocks.find(b=>b.text===draft.sections[0].paragraphs[0].text)!;
  // A user formatting edit invalidates exact ownership; it must never be erased.
  editor.select(block.id,0,block.text.length);await editor.handle({type:'format',preset:{id:'p',name:'수정',description:'',format:{bold:true}}});expect(editor.snapshot().aiInsertion?.canRemove).toBe(false);
  expect((await editor.handle({type:'ai-remove',requestId:'first',expected:expected(editor.snapshot())})).ok).toBe(false);
  const last=editor.snapshot().blocks.at(-1)!.id;await editor.handle({type:'ai-insert',requestId:'second',expected:expected(editor.snapshot()),draft});const after=editor.snapshot();expect(after.blocks.some(b=>b.id===block.id&&b.runs[0].marks.bold)).toBe(true);expect(after.blocks.findIndex(b=>b.id===last)).toBeLessThan(after.blocks.findIndex(b=>b.text===draft.sections[0].paragraphs[0].text&&b.id!==block.id));
 });
 it('removes only generated blocks even after unrelated user formatting',async()=>{
  const editor=new DemoEditor(),before=editor.snapshot();await editor.handle({type:'ai-insert',requestId:'first',expected:expected(before),draft});editor.select('intro',0,before.blocks[0].text.length);await editor.handle({type:'format',preset:{id:'p',name:'굵게',description:'',format:{bold:true}}});const saved=editor.snapshot();expect(saved.aiInsertion?.canRemove).toBe(true);const r=await editor.handle({type:'ai-remove',requestId:'first',expected:expected(saved)});expect(r.ok).toBe(true);expect(editor.snapshot().blocks.find(b=>b.id==='intro')?.runs[0].marks.bold).toBe(true);expect(editor.snapshot().blocks.length).toBe(before.blocks.length);
 });
 it('refuses a stale session or body before editing',async()=>{const editor=new DemoEditor(),before=editor.snapshot();for(const e of [{...expected(before),sessionId:'other'},{...expected(before),revision:'stale'}])expect((await editor.handle({type:'ai-insert',requestId:'first',expected:e,draft})).ok).toBe(false);expect(editor.snapshot().blocks).toEqual(before.blocks);});
});
