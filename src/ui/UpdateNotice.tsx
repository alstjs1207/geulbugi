import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight } from 'lucide-react';
import notes from '../core/release-notes.json';
import { UPDATE_ACKNOWLEDGED_KEY, UPDATE_AVAILABLE_KEY } from '../platform/extension-update';
import { Modal } from './components';

type ReleaseNoteGroup = { title: string; items: { title: string; description: string }[] };
const notesByVersion: Record<string, ReleaseNoteGroup[]> = notes;
const updateKeys = [UPDATE_AVAILABLE_KEY, UPDATE_ACKNOWLEDGED_KEY];

export function UpdateNotice({ version, blocked }: { version: string; blocked: boolean }) {
 const [pending, setPending] = useState(false);
 const [dismissed, setDismissed] = useState(false);
 const [openedManually, setOpenedManually] = useState(false);
 const changes = notesByVersion[version];

 useEffect(() => {
  const local = chrome.storage?.local, events = chrome.storage?.onChanged;
  if (!local || !events) return;
  let active = true, generation = 0;
  const read = async () => {
   const request = ++generation;
   const stored = await local.get(updateKeys);
   if (active && request === generation) {
    setPending(stored[UPDATE_AVAILABLE_KEY] === version && stored[UPDATE_ACKNOWLEDGED_KEY] !== version);
   }
  };
  const changed = (data: Record<string, chrome.storage.StorageChange>, area: string) => {
   if (area === 'local' && updateKeys.some(key => key in data)) void read().catch(() => {});
  };
  events.addListener(changed);
  void read().catch(() => {});
  return () => { active = false; events.removeListener(changed); };
 }, [version]);

 function close() {
  setOpenedManually(false);
  if (pending && !dismissed) {
   setDismissed(true);
   void chrome.storage.local.set({ [UPDATE_ACKNOWLEDGED_KEY]: version }).catch(() => {});
  }
 }

 const show = !blocked && (openedManually || pending && !dismissed);
 return <>
  <button type="button" className="update-version-link" aria-label={'설치 버전 '+version+' 업데이트 내용'} disabled={blocked} onClick={() => setOpenedManually(true)}>v{version}<ArrowUpRight size={11} aria-hidden="true"/></button>
  {show && createPortal(<Modal title={openedManually ? '업데이트 내용' : '글부기가 업데이트됐어요'} onClose={close}>
   <div className="dialog-body update-notice-body">
    <span className="update-version-tag">v{version}</span>
    {changes?.length ? <div className="update-groups">{changes.map(group => <section className="update-group" key={group.title}>
     <h3>{group.title}</h3>
     <ul className="update-changes">{group.items.map(change => <li key={change.title}><h4>{change.title}</h4><p>{change.description}</p></li>)}</ul>
    </section>)}</div> : <p>이 버전의 상세 변경 내용은 준비 중이에요.</p>}
   </div>
   <footer className="modal-footer">
    <button type="button" className="primary" onClick={close}>확인</button>
   </footer>
  </Modal>, document.body)}
 </>;
}
