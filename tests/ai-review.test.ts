import {expect,it} from 'vitest';
import {DEFAULT_AI_SETTINGS,type AiDraft,type AiSettings} from '../src/core/ai-writing';
import {draftQuality,measureDraft,writingContract} from '../src/core/ai-review';
const input={topic:'저녁 일기',keywords:'',required:'',experience:'수건을 갰다.',length:'medium' as const};
const settings=(prompt:string):AiSettings=>({...DEFAULT_AI_SETTINGS(),promptMode:'custom',customPrompt:prompt});
const draft:AiDraft={title:'저녁 일기',sections:[{afterPhoto:0,paragraphs:[{kind:'body',text:'수건을 갰다.'}]}]};
it('prioritizes personal and current ranges without imposing default headings on a diary',()=>{
 const s=settings("본문 공백 포함 350~500자, 소제목 없이 정확히 5문단. 목록도 쓰지 마세요. 이모지는 쓰지 말고 마지막 문장은 정확히 '오늘은 이 정도면 됐다.'로 끝내요.");
 expect(writingContract(s,input)).toMatchObject({min:350,max:500,headings:0,paragraphs:5,noLists:true,noEmoji:true,lastSentence:'오늘은 이 정도면 됐다.'});
 expect(writingContract(s,input).banned).not.toContain('오늘은 이 정도면 됐다.');
 expect(writingContract(s,{...input,required:'이번에는 본문 600~800자'})).toMatchObject({min:600,max:800});
 expect(writingContract(DEFAULT_AI_SETTINGS(),input)).toMatchObject({min:1200,max:1800,headings:null});
 expect(writingContract(settings('본문 약 800자'),input)).toMatchObject({min:640,max:960});
 expect(writingContract(settings('본문 정확히 800자'),input)).toMatchObject({min:800,max:800});
 expect(writingContract(settings('본문 800자 이내'),input)).toMatchObject({min:1,max:800});
 expect(writingContract(settings("첫 줄은 별도 지정이 없다. 마지막 문장은 정확히 '오늘은 이 정도면 됐다.'로 끝내라."),input)).toMatchObject({firstLine:'',lastSentence:'오늘은 이 정도면 됐다.'});
});
it('measures actual paragraphs, exact disclosure, sentence counts and banned words',()=>{
 const c=writingContract(settings("본문 10~100자. 소제목은 정확히 1개. 한 문단은 2~3문장. 본문 첫 줄은 정확히 '협찬입니다.'여야 해요. '힐링'을 쓰지 마세요."),input);
 const bad={title:'제목',sections:[{afterPhoto:0,paragraphs:[{kind:'heading' as const,text:'힐링'},{kind:'body' as const,text:'수건을 갰다.'}]}]};
 const m=measureDraft(bad,c);expect(m.problems.join(' ')).toContain('첫 줄');expect(m.problems.join(' ')).toContain('금지 표현');expect(m.problems.join(' ')).toContain('2~3문장');expect(m.headings).toBe(1);expect(m.paragraphs).toBe(1);
});
it('returns length and repetition differences as nonblocking advisories',()=>{
 const repeated={...draft,sections:[{afterPhoto:0,paragraphs:[{kind:'body' as const,text:'수건을 갰다. 수건을 갰다.'}]}]};
 const quality=draftQuality(repeated,writingContract(DEFAULT_AI_SETTINGS(),input));
 expect(quality.status).toBe('advisory');expect(quality.issues.join(' ')).toContain('목표');expect(quality.issues.join(' ')).toContain('반복');expect(quality.rewrites).toBe(0);
 expect(draftQuality(draft,{...writingContract(DEFAULT_AI_SETTINGS(),input),min:1,max:100})).toMatchObject({status:'ready',issues:[]});
});
it('keeps explicit formatting as advice without requiring a model audit',()=>{
 const quality=draftQuality(draft,writingContract(settings("본문 1~100자. 소제목 2개. '수건'을 쓰지 마세요."),input));
 expect(quality.status).toBe('advisory');expect(quality.issues.join(' ')).toContain('소제목');expect(quality.issues.join(' ')).toContain('금지 표현');
});

it('keeps many requested wording differences within the advisory transport limit',()=>{
 const words=Array.from({length:70},(_,i)=>'표현'+i),text=words.join(' '),many={...draft,sections:[{afterPhoto:0,paragraphs:[{kind:'body' as const,text}]}]};
 const quality=draftQuality(many,{...writingContract(DEFAULT_AI_SETTINGS(),input),min:1,max:1000,banned:words});expect(quality.status).toBe('advisory');expect(quality.issues).toHaveLength(50);
});
