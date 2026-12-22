import type {Snapshot,EditorRequest,EditorResponse,Block} from '../core/types';
import {blockSignature} from '../core/hash';
import {matchesExpected,validateAiDraft,receiptIntact,preservedContent,insertionTargets,type AiReceipt,type AiParagraph} from '../core/ai-writing';
import type {EditorReader} from './reader';
import {PendingNativeEditError} from './native-operation';

type AiRequest=Extract<EditorRequest,{type:'ai-insert'|'ai-remove'}>;
const escapeHtml=(value:string)=>value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export class NativeAiWriter{
 receipt:AiReceipt|undefined;
 private applied=new Set<string>();
 private inProgress=false;
 constructor(private reader:EditorReader){}
 status(snapshot:Snapshot):Snapshot['aiInsertion']{const r=this.receipt;return r?{requestId:r.requestId,paragraphs:r.paragraphs,titleInserted:r.title!==undefined,canRemove:!this.inProgress&&receiptIntact(snapshot,r)}:undefined;}
 async handle(request:AiRequest):Promise<EditorResponse>{
  let attempted=false,interrupted=false;const initial=this.reader.read(),root=this.reader.getRoot();
  const docs=[document,...[...document.querySelectorAll<HTMLIFrameElement>('iframe[id^="input_buffer"]')].flatMap(frame=>{try{return frame.contentDocument?[frame.contentDocument]:[];}catch{return [];}})];
  const listener=(event:Event)=>{if(event.isTrusted)interrupted=true;};
  const guard=()=>{if(interrupted||this.reader.getRoot()!==root||this.reader.read().sessionId!==initial.sessionId)throw new PendingNativeEditError('직접 입력이나 원고 전환을 감지해 AI 글 적용을 멈췄어요. 현재 본문을 확인해 주세요.');};
  const watch=['mousedown','keydown','compositionstart','paste','cut'];
  try{
   if(!/^[a-zA-Z0-9_-]{1,100}$/.test(request.requestId)||!initial.editable||!matchesExpected(initial,request.expected))throw new Error('본문이나 편집 탭이 바뀌었어요. 글 정보를 다시 확인해 주세요.');
   if(request.type==='ai-insert'&&this.applied.has(request.requestId))return {ok:true,snapshot:this.reader.read(),unchanged:true};
   this.inProgress=true;for(const doc of docs)for(const event of watch)doc.addEventListener(event,listener,true);
   const mutation=async(action:()=>Promise<void>)=>{guard();attempted=true;await action();guard();};
   const old=this.receipt,replace=!!old&&receiptIntact(initial,old);
   if(request.type==='ai-remove'){
    if(!old||old.requestId!==request.requestId||!replace)throw new Error('넣은 글을 직접 고친 내용이 있어 자동으로 빼지 않아요.');
    await this.remove(old,guard,mutation);this.receipt=undefined;
   }else{
    const draft=validateAiDraft(request.draft,initial.blocks.filter(b=>b.photo).length);
    // Validate all targets before removing an earlier generation.
    const baseline=this.reader.read(),targets=insertionTargets(baseline,draft,!!old&&!replace);
    if(targets.some(t=>!t.targetId&&!t.photoId))throw new Error('AI 문단을 넣을 본문 위치를 찾지 못했어요. 빈 본문 문단을 만든 뒤 다시 시도해 주세요.');
    if(replace)await this.remove(old!,guard,mutation);
    const before=this.reader.read(),receipt:AiReceipt={requestId:request.requestId,groups:[],paragraphs:0};
    this.receipt=undefined;
    for(const target of [...insertionTargets(before,draft,!!old&&!replace)].reverse()){
     guard();const current=this.reader.read();let id=target.targetId;
     if(!id&&target.photoId)id=await this.photoBoundary(target.photoId,!!target.beforePhoto,guard,mutation);
     const selected=this.reader.read().blocks.find(b=>b.id===id);if(!selected||selected.kind!=='paragraph')throw new Error('AI 문단을 넣을 위치를 확인하지 못했어요.');
     const contentBefore=preservedContent(this.reader.read().blocks);
     await this.reader.selectAt(id,selected.text.length,guard);
     const oldSnapshot=this.reader.read();
     const text=(selected.text?'\n':'')+target.paragraphs.map(p=>p.text).join('\n')+'\n';
     await mutation(()=>this.paste(text,target.paragraphs,guard));
     const after=this.reader.read(),oldIds=new Map(oldSnapshot.blocks.map(b=>[b.id,b]));
     const candidates=after.blocks.filter(b=>['paragraph','heading'].includes(b.kind)&&(!oldIds.has(b.id)||!oldIds.get(b.id)!.text.trim()));
     const created:Block[]=[];let offset=0;
     for(const paragraph of target.paragraphs){const match=candidates.findIndex((b,i)=>i>=offset&&b.text.replace(/\u00a0/gu,' ')===paragraph.text);if(match<0)throw new PendingNativeEditError('AI 문단의 실제 반영을 확인하지 못했어요. 현재 본문을 확인해 주세요.');created.push(candidates[match]);offset=match+1;}
     const ids=new Set(created.map(b=>b.id));
     if(contentBefore!==preservedContent(after.blocks.filter(b=>!ids.has(b.id))))throw new PendingNativeEditError('기존 글·서식·사진 보존을 확인하지 못했어요. 현재 원고를 확인해 주세요.');
     const group=created.map(b=>({id:b.id,signature:blockSignature(b)}));receipt.groups.unshift(group);receipt.paragraphs+=group.length;
    }
    if(!before.title.trim()){
     const body=preservedContent(this.reader.read().blocks);await mutation(()=>this.setTitle(draft.title,guard));
     if(this.reader.read().title!==draft.title||preservedContent(this.reader.read().blocks)!==body)throw new PendingNativeEditError('제목 반영을 확인하지 못했어요. 현재 제목과 본문을 확인해 주세요.');receipt.title=draft.title;
    }
    this.applied.add(request.requestId);if(this.applied.size>100)this.applied.delete(this.applied.values().next().value!);this.receipt=receipt;
   }
   this.inProgress=false;const snapshot=this.reader.read();snapshot.aiInsertion=this.status(snapshot);return {ok:true,snapshot};
  }catch(error){if(attempted)this.receipt=undefined;return {ok:false,error:(error instanceof Error?error.message:String(error))+(attempted?' 일부 반영되었을 수 있어요. 본문을 확인하고 네이버에 임시저장해 주세요.':''),...(attempted?{recoveryRequired:true}:{})};}
  finally{this.inProgress=false;for(const doc of docs)for(const event of watch)doc.removeEventListener(event,listener,true);}
 }
 private async settle(before:Snapshot,guard:()=>void,allowTitle=false){
  const deadline=Date.now()+6000;let revision=before.revision,at=Date.now();
  while(Date.now()<deadline){guard();const s=this.reader.read();if(!allowTitle&&s.title!==before.title)throw new PendingNativeEditError('AI 본문 적용 중 제목이 바뀌었어요.');if(s.revision!==revision){revision=s.revision;at=Date.now();}if(revision!==before.revision&&Date.now()-at>=120)return;await new Promise(r=>setTimeout(r,40));}
  throw new PendingNativeEditError('네이버의 AI 글 반영 응답을 확인하지 못했어요.');
 }
 private async paste(text:string,paragraphs:AiParagraph[],guard:()=>void){
  guard();const before=this.reader.read(),doc=this.reader.commandDocument(),view=doc.defaultView;
  if(!view||doc.body.getAttribute('contenteditable')!=='true')throw new Error('네이버 입력 영역에 연결되지 않았어요.');
  const selection=view.getSelection();if(!selection?.rangeCount||!selection.isCollapsed)throw new Error('본문 삽입 커서를 확인하지 못했어요.');
  const transfer=new DataTransfer();transfer.setData('text/plain',text);transfer.setData('text/html',(text.startsWith('\n')?'<p><br></p>':'')+paragraphs.map(p=>'<p>'+escapeHtml(p.text)+'</p>').join('')+'<p><br></p>');
  const caret=selection.getRangeAt(0).cloneRange();doc.body.focus();selection.removeAllRanges();selection.addRange(caret);const event=new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:transfer});
  const handled=!doc.body.dispatchEvent(event);
  if(!handled){if(this.reader.read().revision!==before.revision)throw new PendingNativeEditError('붙여넣기 결과를 확인하고 있어요.');if(!doc.execCommand?.('insertText',false,text))throw new Error('네이버가 본문 입력을 처리하지 않았어요.');}
  await this.settle(before,guard);
 }
 private async photoBoundary(id:string,beforePhoto:boolean,guard:()=>void,mutation:(a:()=>Promise<void>)=>Promise<void>):Promise<string>{
  const before=this.reader.read(),photo=this.reader.elements.get(id),image=photo?.querySelector('img');if(!photo||!image)throw new Error('사진 경계를 찾지 못했어요.');photo.scrollIntoView({block:'center'});
  const rect=image.getBoundingClientRect(),view=document.defaultView!;
  for(const type of ['mousedown','mouseup','click'])image.dispatchEvent(new view.MouseEvent(type,{bubbles:true,cancelable:true,view,button:0,buttons:type==='mousedown'?1:0,clientX:rect.left+rect.width/2,clientY:rect.top+rect.height/2}));
  await new Promise(r=>setTimeout(r,60));guard();
  if(!photo.querySelector('.se-section.se-is-selected')&&!photo.classList.contains('se-is-selected'))throw new Error('사진 전체 선택을 확인하지 못했어요. 본문에 빈 문단을 만든 뒤 다시 시도해 주세요.');
  await mutation(async()=>{
   const doc=this.reader.commandDocument(),v=doc.defaultView!;const key=beforePhoto?'ArrowUp':'ArrowDown',code=beforePhoto?38:40;
   doc.body.dispatchEvent(new v.KeyboardEvent('keydown',{key,code:key,keyCode:code,which:code,bubbles:true,cancelable:true}));
   await new Promise(r=>setTimeout(r,60));guard();
   if(this.reader.read().revision===before.revision)doc.body.dispatchEvent(new v.KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true,cancelable:true}));
   await this.settle(before,guard);
  });
  const after=this.reader.read(),index=after.blocks.findIndex(b=>b.id===id),candidate=after.blocks[index+(beforePhoto?-1:1)];
  if(!candidate||candidate.kind!=='paragraph'||candidate.text.trim()||preservedContent(before.blocks)!==preservedContent(after.blocks))throw new PendingNativeEditError('사진 사이의 빈 문단을 확인하지 못했어요.');return candidate.id;
 }
 private async remove(receipt:AiReceipt,guard:()=>void,mutation:(a:()=>Promise<void>)=>Promise<void>){
  const before=this.reader.read(),removed=new Set(receipt.groups.flatMap(g=>g.map(b=>b.id)));
  for(const group of [...receipt.groups].reverse()){
   guard();const current=this.reader.read();if(!group.every(item=>current.blocks.some(b=>b.id===item.id&&blockSignature(b)===item.signature)))throw new Error('넣은 글이 바뀌어 제거를 멈췄어요.');
   await this.reader.selectParagraphs(group[0].id,group.at(-1)!.id);
   await mutation(async()=>{const s=this.reader.read(),doc=this.reader.commandDocument(),view=doc.defaultView!;const handled=!doc.body.dispatchEvent(new view.KeyboardEvent('keydown',{key:'Backspace',code:'Backspace',keyCode:8,which:8,bubbles:true,cancelable:true}));if(!handled&&!doc.execCommand?.('delete'))throw new Error('넣은 글을 빼지 못했어요.');await this.settle(s,guard);});
  }
  if(preservedContent(before.blocks.filter(b=>!removed.has(b.id)))!==preservedContent(this.reader.read().blocks))throw new PendingNativeEditError('생성 영역 밖 원고 보존을 확인하지 못했어요.');
  if(receipt.title!==undefined&&this.reader.read().title===receipt.title)await mutation(()=>this.setTitle('',guard,true));
 }
 private async setTitle(value:string,guard:()=>void,remove=false){
  const before=this.reader.read(),title=document.querySelector<HTMLElement>('.se-title-text .se-text-paragraph,.se-documentTitle .se-text-paragraph');if(!title||!remove&&before.title.trim())throw new Error('비어 있는 네이버 제목을 확인하지 못했어요.');
  title.scrollIntoView({block:'center'});const rect=title.getBoundingClientRect(),view=document.defaultView!;for(const type of ['mousedown','mouseup','click'])title.dispatchEvent(new view.MouseEvent(type,{bubbles:true,cancelable:true,view,button:0,buttons:type==='mousedown'?1:0,clientX:rect.left+1,clientY:rect.top+rect.height/2}));await new Promise(r=>setTimeout(r,80));guard();
  const doc=this.reader.commandDocument(),selection=doc.defaultView?.getSelection();if(!selection?.rangeCount)throw new Error('제목 입력 커서를 확인하지 못했어요.');
  if(doc===document){if(!title.contains(selection.anchorNode))throw new Error('제목 안의 입력 커서를 확인하지 못했어요.');}
  else{
   const carets=[...document.querySelectorAll<HTMLElement>('.se-selection div.se-caret')],caret=carets.length===1?carets[0]:undefined,origin=caret?.parentElement?.getBoundingClientRect();
   const left=origin&&caret?origin.left+parseFloat(caret.style.left):NaN,top=origin&&caret?origin.top+parseFloat(caret.style.top):NaN,height=caret?parseFloat(caret.style.height):NaN;
   if(![left,top,height].every(Number.isFinite)||height<=0||left<rect.left-2||left>rect.right+2||top<rect.top-2||top+height>rect.bottom+2)throw new Error('네이버 제목 커서의 실제 위치를 확인하지 못했어요.');
  }

  if(remove){
   // Select exactly the inserted title, never the complete document.
   const range=selection.getRangeAt(0).cloneRange(),container=doc===document?title:doc.body.querySelector('[data-input-buffer]');if(!container)throw new Error('제목 선택 범위를 확인하지 못했어요.');range.selectNodeContents(container);if(range.toString().replace(/\uFEFF/g,'').trim()!==before.title)throw new Error('제목 선택 범위가 달라졌어요.');selection.removeAllRanges();selection.addRange(range);
  }else if(!selection.isCollapsed)throw new Error('제목에 선택한 글자가 있어 입력하지 않았어요.');
  if(!doc.execCommand?.(remove?'delete':'insertText',false,value))throw new Error('네이버가 제목 입력을 처리하지 않았어요.');await this.settle(before,guard,true);
 }
}
