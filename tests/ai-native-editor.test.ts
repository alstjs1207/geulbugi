// @vitest-environment jsdom
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {NativeAiWriter} from '../src/editor/ai-writing';
import {EditorReader} from '../src/editor/reader';
import {preservedContent} from '../src/core/ai-writing';
import type {Snapshot} from '../src/core/types';
let reader:EditorReader;
class Transfer{values=new Map<string,string>();setData(k:string,v:string){this.values.set(k,v);}getData(k:string){return this.values.get(k)??'';}}
class Paste extends Event{clipboardData:Transfer;constructor(type:string,options:{clipboardData:Transfer;bubbles:boolean;cancelable:boolean}){super(type,options);this.clipboardData=options.clipboardData;}}
const identity=(s:Snapshot)=>({sessionId:s.sessionId,documentKey:s.documentKey,revision:s.revision});
beforeEach(()=>{
 vi.stubGlobal('DataTransfer',Transfer);vi.stubGlobal('ClipboardEvent',Paste);vi.stubGlobal('location',{href:'https://blog.naver.com/mine/postwrite',pathname:'/mine/postwrite'});
 document.body.replaceWith(document.createElement('body'));document.body.setAttribute('contenteditable','true');document.body.innerHTML='<div class="se-documentTitle"><p class="se-text-paragraph">기존 제목</p></div><div class="se-main-container"><div class="se-component" contenteditable="true"><p class="se-text-paragraph">직접 쓴 <b>원고</b></p></div><div class="se-component se-image"><img src="https://postfiles.pstatic.net/a.jpg"><div class="se-caption">기존 캡션</div></div><div class="se-component" contenteditable="true"><p class="se-text-paragraph">직접 쓴 마무리</p></div></div>';
 document.body.addEventListener('paste',(event:Event)=>{const e=event as Paste;e.preventDefault();const selection=window.getSelection()!,range=selection.getRangeAt(0),node=range.startContainer.nodeType===Node.TEXT_NODE?range.startContainer.parentElement:range.startContainer as HTMLElement,paragraph=node?.closest('p')!;const template=document.createElement('template');template.innerHTML=e.clipboardData.getData('text/html');for(const p of template.content.querySelectorAll('p'))p.className='se-text-paragraph';paragraph.after(template.content);});
 document.body.addEventListener('keydown',event=>{if(event.key==='Backspace'){event.preventDefault();window.getSelection()!.getRangeAt(0).deleteContents();}});
 reader=new EditorReader();
});
afterEach(()=>{reader.dispose();document.body.innerHTML='';document.body.removeAttribute('contenteditable');vi.unstubAllGlobals();});
it('uses native paste, verifies existing rich text and photos, and removes only generated paragraphs',async()=>{
 const before=reader.read(),writer=new NativeAiWriter(reader),draft={title:'새 제목',sections:[{afterPhoto:0,paragraphs:[{kind:'body' as const,text:'사진 앞의 새 글'}]},{afterPhoto:1,paragraphs:[{kind:'body' as const,text:'사진 뒤의 새 글'}]}]};
 const result=await writer.handle({type:'ai-insert',requestId:'write-1',draft,expected:identity(before)});expect(result).toMatchObject({ok:true});
 const after=reader.read();expect(after.title).toBe('기존 제목');expect(writer.status(after)?.canRemove).toBe(true);expect(after.blocks.filter(b=>b.photo)).toEqual(before.blocks.filter(b=>b.photo));expect(after.blocks.find(b=>b.text==='직접 쓴 원고')?.runs.some(r=>r.marks.bold)).toBe(true);
 const removed=await writer.handle({type:'ai-remove',requestId:'write-1',expected:identity(after)});expect(removed).toMatchObject({ok:true});expect(preservedContent(reader.read().blocks)).toBe(preservedContent(before.blocks));
});
it('replaces intact imports and appends a rewrite when the author has edited the previous draft',async()=>{
 const writer=new NativeAiWriter(reader),before=reader.read();
 const insert=(id:string,front:string,back:string)=>writer.handle({type:'ai-insert',requestId:id,expected:identity(reader.read()),draft:{title:'새 제목',sections:[{afterPhoto:0,paragraphs:[{kind:'body',text:front}]},{afterPhoto:1,paragraphs:[{kind:'body',text:back}]}]}});
 const texts=()=>reader.read().blocks.filter(b=>b.text.trim()).map(b=>b.text);
 expect(await insert('first','첫 번째 초안 앞','첫 번째 초안 뒤')).toMatchObject({ok:true});
 expect(await insert('replace','교체 초안 앞','교체 초안 뒤')).toMatchObject({ok:true});
 expect(texts()).not.toContain('첫 번째 초안 앞');expect(texts()).not.toContain('첫 번째 초안 뒤');
 const edited=[...document.querySelectorAll('.se-text-paragraph')].find(p=>p.textContent==='교체 초안 앞')!;edited.textContent='작성자가 고친 문장';
 const afterEdit=reader.read();expect(writer.status(afterEdit)?.canRemove).toBe(false);
 expect(await writer.handle({type:'ai-remove',requestId:'replace',expected:identity(afterEdit)})).toMatchObject({ok:false});
 expect(await insert('append','추가 초안 앞','추가 초안 뒤')).toMatchObject({ok:true});
 expect(texts().slice(-2)).toEqual(['추가 초안 앞','추가 초안 뒤']);expect(texts()).toContain('작성자가 고친 문장');
 expect(reader.read().blocks.filter(b=>b.photo)).toEqual(before.blocks.filter(b=>b.photo));
});
it('refuses stale state without touching the document or losing a previous receipt',async()=>{
 const before=reader.read(),writer=new NativeAiWriter(reader),draft={title:'제목',sections:[{afterPhoto:0,paragraphs:[{kind:'body' as const,text:'첫 생성'}]}]};
 expect((await writer.handle({type:'ai-insert',requestId:'write-1',draft,expected:identity(before)})).ok).toBe(true);
 const current=reader.read(),receipt=writer.receipt;
 expect((await writer.handle({type:'ai-insert',requestId:'write-2',draft,expected:identity(before)})).ok).toBe(false);expect(writer.receipt).toEqual(receipt);expect(reader.read().revision).toBe(current.revision);
});
it('detects partial imports that change original text and never issues an automatic undo',async()=>{
 const before=reader.read(),writer=new NativeAiWriter(reader),undo=vi.fn();document.execCommand=undo;
 const p=document.querySelector('.se-main-container p')!;document.body.addEventListener('paste',()=>{p.textContent='원고 훼손';},{once:true});
 const result=await writer.handle({type:'ai-insert',requestId:'write-1',draft:{title:'제목',sections:[{afterPhoto:0,paragraphs:[{kind:'body',text:'생성'}]}]},expected:identity(before)});
 expect(result).toMatchObject({ok:false,recoveryRequired:true});expect(undo).not.toHaveBeenCalled();
});
