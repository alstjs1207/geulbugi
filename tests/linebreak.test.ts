import { describe,it,expect } from 'vitest';
import { sentenceBoundaries,wrapRuns,buildBreakPlan } from '../src/core/linebreak';
import { defaultDatabase } from '../src/core/defaults';
import { DemoEditor } from '../src/platform/demo';
import type { Run } from '../src/core/types';
const rules={...defaultDatabase().settings.rules,longLength:120};
const text=(runs:Run[])=>runs.map(r=>r.text).join('');
const flatten=(runs:Run[])=>runs.flatMap(r=>Array.from(r.text).filter(c=>!/\s/u.test(c)).map(c=>({c,marks:r.marks})));
describe('rule based rich-text line breaks',()=>{
 it('starts each sentence on a new line and leaves a blank line after each configured group',()=>{
  const source=[{text:'첫 문장이에요. 다음 문장이에요. 마지막 문장이에요.',marks:{}}];
  expect(text(wrapRuns(source,rules).runs)).toBe('첫 문장이에요. \n\n다음 문장이에요. \n\n마지막 문장이에요.');
  expect(text(wrapRuns(source,{...rules,sentences:2}).runs)).toBe('첫 문장이에요. \n다음 문장이에요. \n\n마지막 문장이에요.');
 });
 it('starts the second sentence on a new line even after wrapping the first sentence',()=>{
  const source='그런데 건강을 생각해서 고른 음식 중에도 통풍이 있다면 먹는 양을 조절할 필요가 있는 것들이 있어요. 설탕을 넣지 않은 과일주스도 그중 하나인데요.';
  const result=wrapRuns([{text:source,marks:{}}],{...rules,sentences:2,longLength:20});
  expect(result.insertions).toEqual([
   {offset:source.indexOf('고른 음식'),count:1},
   {offset:source.indexOf('설탕을'),count:1},
  ]);
 });
 it('preserves decimal and date punctuation',()=>{const source='가격은 3.14원이고 2026.10.06에 방문했어요. 다음 내용이에요.';expect(sentenceBoundaries(source)).toEqual([source.indexOf('다음')]);});
 it('protects URLs including dots and query strings',()=>{const source='https://blog.naver.com/example_blog/10001?x=3.14 를 확인해요. 다음 내용이에요.';expect(sentenceBoundaries(source)).toEqual([source.indexOf('다음')]);});
 it('preserves abbreviations',()=>{const source='Dr. Kim을 만났어요. 다음 문장이에요.';expect(sentenceBoundaries(source)).toEqual([source.indexOf('다음')]);});
 it('does not split inside quoted sentences',()=>{const source='“정말 좋았어요. 다음에도 와요.”라고 말했어요. 함께 걸었어요.';expect(sentenceBoundaries(source)).toEqual([source.indexOf('함께')]);});
 it('keeps existing manual line breaks',()=>{const source='첫 줄이에요.\n두 번째 줄이에요.';expect(text(wrapRuns([{text:source,marks:{}}],rules).runs)).toBe(source);});
 it('counts across manual line breaks even with the old line-by-line setting',()=>{
  const source='첫 문장이에요.\n둘째 문장이에요. 셋째 문장이에요.\n넷째 문장이에요. 다섯째 문장이에요. 여섯째 문장이에요.';
  const expected='첫 문장이에요.\n둘째 문장이에요. \n\n셋째 문장이에요.\n넷째 문장이에요. \n\n다섯째 문장이에요. \n여섯째 문장이에요.';
  for(const preserveExisting of [true,false]){
   expect(text(wrapRuns([{text:source,marks:{}}],{...rules,sentences:2,preserveExisting}).runs)).toBe(expected);
  }
 });
 it('preserves bold, color and ordinary hyperlinks after splitting',()=>{const source:Run[]=[{text:'아이와 함께 ',marks:{bold:true,color:'#139B64'}},{text:'산책했어요. 다음 코스는 ',marks:{}},{text:'지난 산책 기록',marks:{href:'https://blog.naver.com/example_blog/10003'}},{text:'에 있어요. 다시 걸어요.',marks:{}}];const result=wrapRuns(source,{...rules,longLength:18}).runs;expect(flatten(result)).toEqual(flatten(source));});
 it('does not break an unbroken URL to meet a character count',()=>{const source='https://blog.naver.com/example_blog/10001';expect(text(wrapRuns([{text:source,marks:{}}],{...rules,longLength:10}).runs)).toBe(source);});
 it('counts emoji without splitting surrogate pairs',()=>{const source='아이와 🌳🌳🌳🌳🌳 숲길을 천천히 걸어요.';const result=text(wrapRuns([{text:source,marks:{}}],{...rules,longLength:10}).runs);expect(result.replace(/\n/g,'')).toBe(source);expect(result).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/u);});
 it('excludes headings, quotations, tables, captions and photos',()=>{const editor=new DemoEditor(),snap=editor.snapshot();const plan=buildBreakPlan(snap,{...rules,scope:'body'});expect(plan.changes.every(c=>snap.blocks.find(b=>b.id===c.blockId)?.kind==='paragraph')).toBe(true);expect(plan.excluded).toBeGreaterThanOrEqual(5);});
 it('tops up existing paragraph spacing without crossing protected blocks or adding a trailing gap',()=>{
  const paragraph=(id:string,value:string)=>({id,kind:'paragraph' as const,text:value,runs:[{text:value,marks:{}}]});
  const snapshot=new DemoEditor().snapshot();
  snapshot.blocks=[paragraph('first','첫 문단.'),paragraph('gap','\n'),paragraph('second','둘째 문단.'),
   {...paragraph('heading','소제목'),kind:'heading'},paragraph('third','셋째 문단.'),paragraph('fourth','넷째 문단.')];
  const body={...rules,scope:'body' as const};
  expect(buildBreakPlan(snapshot,{...body,blankLines:0}).changes).toEqual([]);
  expect(buildBreakPlan(snapshot,{...body,blankLines:1}).changes.map(c=>[c.blockId,text(c.after)])).toEqual([['fourth','\n넷째 문단.']]);
  expect(buildBreakPlan(snapshot,{...body,blankLines:2}).changes.map(c=>[c.blockId,text(c.after)])).toEqual([['second','\n둘째 문단.'],['fourth','\n\n넷째 문단.']]);
 });
 it('requires selected text on both sides of a paragraph gap',()=>{
  const snapshot=new DemoEditor().snapshot();
  snapshot.blocks=['첫 문단.', '둘째 문단.', '셋째 문단.'].map((value,index)=>({
   id:String(index),kind:'paragraph',text:value,runs:[{text:value,marks:{}}],
  }));
  snapshot.selection={blockId:'0',endBlockId:'2',start:snapshot.blocks[0].text.length,end:2,text:'둘째 문단.\n셋째',signature:'test',valid:true,collapsed:false};
  expect(buildBreakPlan(snapshot,rules).changes.map(change=>change.blockId)).toEqual(['2']);
  expect(buildBreakPlan({...snapshot,selection:{...snapshot.selection,end:0}},rules).changes).toEqual([]);
 });
 it.each(['body','selection'] as const)('groups complete sentences across existing paragraph breaks in %s',scope=>{
  const source=[
   '통풍 하면 치맥부터 떠오를 때 있잖아요.',
   '그래서 맥주만 피하면 된다고 생각하기도 하고요.',
   '그런데 의외의 음식이 요산을 높이기도 해요.',
   '통풍은 몸속에 요산이 많아져 생긴 결정이 관절에 쌓이면서 ',
   '염증과 통증을 일으키는 병이에요.',
   "요산은 '퓨린'이라는 성분이 분해될 때 나오는 찌꺼기고요.",
   '중요한 건 퓨린뿐 아니라 당분과 알코올도 함께 보는 거예요.',
  ];
  const snapshot=new DemoEditor().snapshot();
  snapshot.blocks=source.map((value,index)=>({id:String(index),kind:'paragraph',text:value,runs:[{text:value,marks:{}}]}));
  snapshot.selection={blockId:'0',endBlockId:'6',start:0,end:source[6].length,text:source.join('\n'),signature:'test',valid:true,collapsed:false};
  const plan=buildBreakPlan(snapshot,{...rules,scope,sentences:2,longLength:20});
  expect(plan.changes.filter(change=>change.insertions.some(point=>point.offset===0)).map(change=>change.blockId)).toEqual(['2','5']);
 });
 it('carries the sentence count into a longer paragraph and respects a pre-existing blank line',()=>{
  const snapshot=new DemoEditor().snapshot();
  const source=['첫 문장이에요.','두 번째 문장이에요. 세 번째 문장이에요.','\n','넷째 문장이에요.','다섯째 문장이에요.','여섯째 문장이에요.'];
  snapshot.blocks=source.map((value,index)=>({id:String(index),kind:'paragraph',text:value,runs:[{text:value,marks:{}}]}));
  const plan=buildBreakPlan(snapshot,{...rules,scope:'body',sentences:2});
  expect(plan.changes.map(change=>[change.blockId,text(change.after)])).toEqual([
   ['1','두 번째 문장이에요. \n\n세 번째 문장이에요.'],['5','\n여섯째 문장이에요.'],
  ]);
 });
 it('restricts reflow to a selected plain-text range',()=>expect(()=>buildBreakPlan(new DemoEditor().snapshot(),{...rules,scope:'body',reflow:true,preserveExisting:false})).toThrow());
 it('preview and cancel leave the document unchanged',()=>{const editor=new DemoEditor(),before=editor.snapshot();buildBreakPlan(before,rules);expect(editor.snapshot()).toEqual(before);});
 it('refuses an empty selection',()=>{const editor=new DemoEditor();editor.select('body-1',0,0);expect(()=>buildBreakPlan(editor.snapshot(),rules)).toThrow();});
});
describe('additional punctuation exceptions',()=>{
 it('preserves spaced Korean dates and thousand separators',()=>{
  const source='2026. 10. 07. 오전에 12,345원으로 샀어요. 다음 내용이에요.';
  expect(sentenceBoundaries(source)).toEqual([source.indexOf('다음')]);
 });
 it('protects single quoted sentences while allowing English contractions',()=>{
  const source="그는 '좋아요. 또 와요.'라고 말했어요. 다음 내용이에요.";
  expect(sentenceBoundaries(source)).toEqual([source.indexOf('다음')]);expect(sentenceBoundaries("Don't split this. Next sentence.")).toHaveLength(1);
 });
});
