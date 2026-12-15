import { useRef, useState } from 'react';
import { BookOpen } from 'lucide-react';
import { Busy, Notice } from './components';
import {MAX_BLOGS} from '../core/blog-profiles';

type Props = {
 savedUrl: string;
 blogUrls?: string[];
 postCount: number;
 connected: boolean;
 onSave: (input: string) => Promise<string>;
 onSelect?: (url: string) => Promise<void>;
 onRemove?: (url: string) => Promise<void>;
};

export function BlogSettings({ savedUrl, blogUrls = savedUrl ? [savedUrl] : [], postCount, connected, onSave, onSelect, onRemove }: Props) {
 const [input, setInput] = useState('');
 const [saving, setSaving] = useState(false);
 const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);
 const pending = useRef(false);

 async function submit(event: React.FormEvent) {
  event.preventDefault();
  if (pending.current) return;
  pending.current = true;
  setSaving(true);
  setFeedback(null);
  try {
   await onSave(input);
   setInput('');
   setFeedback({ text: '블로그 주소를 저장했어요.', error: false });
  } catch (error) {
   setFeedback({ text: error instanceof Error ? error.message : '블로그 주소를 저장하지 못했어요.', error: true });
  } finally {
   pending.current = false;
   setSaving(false);
  }
 }

 async function manage(action: () => Promise<void>, text: string) {
  if (pending.current) return;
  pending.current = true; setSaving(true); setFeedback(null);
  try { await action(); setFeedback({text,error:false}); }
  catch (error) { setFeedback({text:error instanceof Error?error.message:'블로그 설정을 저장하지 못했어요.',error:true}); }
  finally { pending.current=false;setSaving(false); }
 }

 return <>
  <h3>내 블로그</h3>
  <p>블로그를 최대 {MAX_BLOGS}개 등록하고 선택해서 사용할 수 있어요. 내 글 탭에서도 바로 전환할 수 있어요.</p>
  <form onSubmit={event => void submit(event)} aria-busy={saving}>
   <label className="stacked-label" htmlFor="blog-address">블로그 아이디
    <span className="blog-address-input"><span aria-hidden="true">https://blog.naver.com/</span><input id="blog-address" value={input} disabled={saving||blogUrls.length>=MAX_BLOGS} placeholder="블로그 아이디" aria-describedby="blog-address-help" autoCapitalize="none" autoCorrect="off" spellCheck={false} onChange={event => { setInput(event.target.value); setFeedback(null); }}/></span>
   </label>
   <p id="blog-address-help" className="helper">주소 끝의 아이디만 입력해 주세요. 전체 블로그 주소를 붙여넣어도 돼요.</p>
   <button className="primary" type="submit" disabled={saving||blogUrls.length>=MAX_BLOGS}>{saving ? <Busy label="저장 중…"/> : '주소 저장'}</button>
   {feedback && <div role={feedback.error ? 'alert' : 'status'}><Notice tone={feedback.error ? 'warning' : 'success'}>{feedback.text}</Notice></div>}
  </form>
  <div className="section-title"><h4>등록한 블로그</h4><span className="count">{blogUrls.length}/{MAX_BLOGS}</span></div>
  {blogUrls.length>0&&<ul className="blog-profile-list" aria-label="등록한 블로그">{blogUrls.map(url=><li key={url} className={url===savedUrl?'selected':''}>
   <button type="button" className="blog-profile-select" aria-pressed={url===savedUrl} disabled={saving||!onSelect} onClick={()=>onSelect&&void manage(()=>onSelect(url),'블로그를 전환했어요.')}><strong>{url.split('/').at(-1)}</strong><span>{url===savedUrl?'선택 중':url}</span></button>
   {onRemove&&<button type="button" className="text-btn" aria-label={url.split('/').at(-1)+' 등록 삭제'} disabled={saving} onClick={()=>void manage(()=>onRemove(url),'블로그 등록을 삭제했어요. 저장한 글 자료는 유지돼요.')}>삭제</button>}
  </li>)}</ul>}
  {blogUrls.length>=MAX_BLOGS&&<p className="helper">블로그 {MAX_BLOGS}개가 등록되어 있어요. 다른 블로그를 추가하려면 기존 등록을 삭제해 주세요.</p>}
  {savedUrl && <p className="saved-blog-address">선택한 주소: <strong>{savedUrl}</strong></p>}
  <p className="helper">블로그 등록을 삭제해도 저장한 글 자료는 유지돼요. 같은 주소를 다시 등록하면 볼 수 있어요.</p>
  <Notice>{connected ? '현재 글쓰기 화면과 연결되어 있어요.' : '현재 글쓰기 화면과 연결되지 않았어요. 주소 저장과 별도로 편집기 연결 확인이 필요해요.'} 주소를 저장하면 내 글 탭에 진입할 때 최근 글을 불러와요. 게시글을 개별 등록할 필요는 없어요.</Notice>
  <div className="storage-summary"><BookOpen size={24}/><div><strong>{postCount}개 글</strong><span>이 PC에 저장된 내 글 자료</span></div></div>
  <Notice>‘블로그 검색’은 최근 공개 글과 최신순 검색 결과를 보여줘요. 새로고침을 누르면 최근 글을 다시 불러와요. ‘저장한 글’에서는 이 PC의 제목·태그·원문 발췌로 검색과 추천을 이용해요.</Notice>
 </>;
}
