import {DEFAULT_WRITING_PROMPT,type AiDraft,type AiInput,type AiSettings} from './ai-writing';

export type AiContract={min:number;max:number;headings:number|null;paragraphs:number|null;sentences:[number,number]|null;firstLine:string;lastSentence:string;banned:string[];noEmoji:boolean;noLists:boolean};
export type AiQuality={status:'ready'|'advisory';characters:number;target:[number,number];rewrites:number;issues:string[]};
export function writingContract(settings:AiSettings,input:AiInput):AiContract{
 const target=input.length==='short'?800:input.length==='long'?2500:1500;
 const c:AiContract={min:Math.ceil(target*.8),max:Math.floor(target*1.2),headings:null,paragraphs:null,sentences:null,firstLine:'',lastSentence:'',banned:[],noEmoji:false,noLists:false};
 // General guidance first; explicit personal and current-input requirements override it.
 const texts=[settings.promptMode==='custom'?settings.customPrompt:DEFAULT_WRITING_PROMPT,input.required,input.experience];
 for(const text of texts){
  const range=[...text.matchAll(/([\d,]+)\s*[~～–-]\s*([\d,]+)\s*자/g)].at(-1);
  if(range){const a=Number(range[1].replaceAll(',','')),b=Number(range[2].replaceAll(',',''));if(a>0&&a<=b&&b<=20000){c.min=a;c.max=b;}}
  else {const single=text.match(/(?:본문|분량|공백\s*포함)[^.\n\d]{0,20}([\d,]+)\s*자\s*(이내|이하|이상)?/);if(single){const n=Number(single[1].replaceAll(',',''));if(n>0&&n<=20000){c.min=single[2]==='이내'||single[2]==='이하'?1:single[2]==='이상'||/정확히/.test(single[0])?n:Math.ceil(n*.8);c.max=single[2]==='이상'?20000:single[2]||/정확히/.test(single[0])?n:Math.floor(n*1.2);}}}
  if(/소제목(?:을|은|이)?\s*(?:없이|없|쓰지|사용하지)/.test(text))c.headings=0;
  else {const n=text.match(/소제목(?:을|은)?\s*(?:정확히\s*)?(\d+)\s*개(?!\s*[~～–-])/);if(n&&Number(n[1])<=30)c.headings=Number(n[1]);}
  const paragraphs=text.match(/(?:정확히\s*)?(\d+)\s*문단(?:으로|만|[.。\s]|$)/);if(paragraphs&&Number(paragraphs[1])<=100)c.paragraphs=Number(paragraphs[1]);
  const sentences=text.match(/(?:한|각)\s*문단[^.\n]{0,25}?(\d+)\s*[~～–-]\s*(\d+)\s*문장/);if(sentences)c.sentences=[Number(sentences[1]),Number(sentences[2])];
  if(/첫\s*줄[^.\n]{0,15}(?:지정[^.\n]{0,5}없|자유)/.test(text))c.firstLine='';
  const first=text.match(/(?:본문\s*)?첫\s*줄[^.。\n'‘“]{0,25}['‘“]([^'’”\n]{1,300})['’”]/);if(first)c.firstLine=first[1];
  const last=text.match(/마지막\s*문장[^.。\n'‘“]{0,25}['‘“]([^'’”\n]{1,300})['’”]/);if(last)c.lastSentence=last[1];
  if(/이모지[^.\n]{0,15}(?:쓰지|사용하지|금지|없이|없)/.test(text))c.noEmoji=true;
  if(/목록[^.\n]{0,15}(?:쓰지|사용하지|금지|없이|없)/.test(text))c.noLists=true;
  for(const line of text.split('\n'))if(/(?:금지|쓰지|사용하지)/.test(line)){
   const clause=line.split(/(?<=[.!?])\s+/).filter(s=>/(?:금지|쓰지|사용하지)/.test(s)).join(' ');
   c.banned.push(...[...clause.matchAll(/['‘“]([^'’”\n]{1,100})['’”]/g)].map(m=>m[1]));
  }
 }
 c.banned=[...new Set(c.banned)].filter(word=>word!==c.firstLine&&word!==c.lastSentence);return c;
}
export function measureDraft(draft:AiDraft,c:AiContract){
 const paragraphs=draft.sections.flatMap(s=>s.paragraphs),text=paragraphs.map(p=>p.text).join('\n\n'),length=[...text].length;
 const body=paragraphs.filter(p=>p.kind==='body'),headings=paragraphs.filter(p=>p.kind==='heading').length;
 const counts=body.map(p=>p.text.split(/(?<=[.!?])(?:\s+|$)/u).filter(s=>s.trim()).length);
 const problems:string[]=[];
 if(length<c.min||length>c.max)problems.push(`본문 ${length}자: 목표 ${c.min}~${c.max}자 범위를 벗어났어요.`);
 if(c.headings!==null&&headings!==c.headings)problems.push(`소제목은 ${c.headings}개여야 해요(현재 ${headings}개).`);
 if(c.paragraphs!==null&&body.length!==c.paragraphs)problems.push(`본문은 ${c.paragraphs}문단이어야 해요(현재 ${body.length}문단).`);
 if(c.sentences&&counts.some(n=>n<c.sentences![0]||n>c.sentences![1]))problems.push(`각 본문 문단은 ${c.sentences[0]}~${c.sentences[1]}문장이어야 해요.`);
 if(c.firstLine&&paragraphs[0]?.text!==c.firstLine)problems.push('지정한 첫 줄과 일치하지 않아요.');
 if(c.lastSentence&&!text.endsWith(c.lastSentence))problems.push('지정한 마지막 문장과 일치하지 않아요.');
 for(const word of c.banned)if(text.includes(word))problems.push('금지 표현: '+word);
 if(c.noEmoji&&/\p{Extended_Pictographic}/u.test(text))problems.push('이모지를 사용할 수 없어요.');
 if(c.noLists&&paragraphs.some(p=>/^\s*(?:[-*+]\s|\d+[.)]\s)/.test(p.text)))problems.push('목록을 사용할 수 없어요.');
 const sentences=body.flatMap(p=>p.text.split(/(?<=[.!?])(?:\s+|$)/u).filter(s=>s.trim()));
 const duplicateSentences=[...new Set(sentences.filter((s,i)=>sentences.indexOf(s)!==i))];
 return {characters:length,target:[c.min,c.max] as [number,number],headings,paragraphs:body.length,sentencesPerParagraph:counts,formatPass:problems.length===0,problems,duplicateSentences};
}
export function draftQuality(draft:AiDraft,contract:AiContract):AiQuality{
 const measured=measureDraft(draft,contract),issues=[...measured.problems,...(measured.duplicateSentences.length?['같은 문장이 반복돼요. 본문을 확인해 주세요.']:[])];
 return {status:issues.length?'advisory':'ready',characters:measured.characters,target:measured.target,rewrites:0,issues:issues.slice(0,50)};
}
