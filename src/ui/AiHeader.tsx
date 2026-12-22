import {useEffect, useState} from 'react';

const IDLE_DELAY = 30_000;
const INTRO = 'AI 글쓰기 도와드릴게요';
const STATUS_LABELS = {
 checking: 'AI 연결 확인 중',
 setup: 'AI 연결하면 도와드려요',
 writing: '쓰는 중',
 verifying: '본문 형식 확인 중',
 applying: '본문에 넣는 중',
 done: '다 썼어요 · 본문 확인',
 error: '멈췄어요 · 다시 할까요?',
 account: '연결을 확인해 주세요',
 photo: '확인할 게 있어요',
};

export type AiHeaderStatus = keyof typeof STATUS_LABELS | 'idle';

export function AiHeader({status, photos, hasDraft, onClick}: {
 status: AiHeaderStatus;
 photos: number;
 hasDraft: boolean;
 onClick: () => void;
}) {
 const [hint, setHint] = useState(INTRO);
 const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);

 useEffect(() => {
  const preference = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  if (!preference) return;
  const sync = () => setReducedMotion(preference.matches);
  preference.addEventListener('change', sync);
  return () => preference.removeEventListener('change', sync);
 }, []);

 useEffect(() => {
  setHint(INTRO);
  if (status !== 'idle' || reducedMotion) return;

  const hints = [INTRO];
  if (!hasDraft && !photos) hints.push('오늘은 뭘 써 볼까요?');
  if (photos) hints.push(`사진 ${photos}장 보고 써 드릴까요?`);
  if (hasDraft) hints.push('막히면 눌러 주세요');

  let index = 0;
  let timer: ReturnType<typeof setTimeout>;
  const reset = () => {
   clearTimeout(timer);
   timer = setTimeout(() => {
    index = (index + 1) % hints.length;
    setHint(hints[index]);
    reset();
   }, IDLE_DELAY);
  };
  const activity = ['click', 'keydown', 'input', 'scroll'] as const;
  for (const event of activity) window.addEventListener(event, reset, {capture: true, passive: true});
  reset();
  return () => {
   clearTimeout(timer);
   for (const event of activity) window.removeEventListener(event, reset, true);
  };
 }, [status, photos, hasDraft, reducedMotion]);

 const label = status === 'idle' ? reducedMotion ? INTRO : hint : STATUS_LABELS[status];
 return <button type="button" className="ai-header-button" data-status={status} onClick={onClick}
  aria-label={`AI 쓰기 열기 · ${label}`} title={label}>
  <img src="/icons/geulbugi-mascot.png" alt=""/>
  <span>{label}</span>
 </button>;
}
