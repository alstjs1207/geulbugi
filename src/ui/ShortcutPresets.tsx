import type {Preset} from '../core/types';
import {LINEBREAK_SHORTCUT} from '../core/shortcuts';
import {useShortcutKeys} from './useShortcutKeys';

export function ShortcutPresets({presets,bindings,onChange}:{presets:Preset[];bindings:Record<string,string>;onChange:(slot:string,presetId:string)=>void}){
 const {keys,status,retry}=useShortcutKeys();
 return <><div className="shortcut-list" aria-label="단축키 연결과 등록된 키" aria-busy={status==='loading'}>
  <div className="shortcut-columns" aria-hidden="true"><span>번호</span><span>실행 기능</span><span>등록된 키</span></div>
  {Array.from({length:8},(_,i)=>String(i+1)).map(slot=>{
   const connected=bindings[slot]===LINEBREAK_SHORTCUT||presets.some(preset=>preset.id===bindings[slot]);
   const shortcut=keys?.[slot];
   return <div key={slot} className={'shortcut-row'+(connected?' connected':' unassigned')} role="group" aria-label={'단축키 '+slot}>
    <span className="shortcut-number" aria-hidden="true">{slot}</span>
    <label className="shortcut-function"><span className="shortcut-sr-only">단축키 {slot} 실행 기능</span><select value={bindings[slot]??''} onChange={event=>onChange(slot,event.currentTarget.value)}><option value="">연결 안 함</option>{presets.map(preset=><option key={preset.id} value={preset.id}>{preset.name}</option>)}<option value={LINEBREAK_SHORTCUT}>줄바꿈</option></select></label>
    <span className="shortcut-key" aria-label={'단축키 '+slot+' 등록된 키'}>{status==='error'?<span className="shortcut-key-empty">확인 불가</span>:status==='unavailable'?<span className="shortcut-key-empty">확장 설치 후 확인</span>:shortcut?<kbd>{shortcut}</kbd>:<span className="shortcut-key-empty">{status==='loading'&&!keys?'확인 중…':'미지정'}</span>}</span>
   </div>;
  })}
 </div>{status==='error'&&<p className="shortcut-load-error" role="status">키 조합을 불러오지 못했어요. <button className="text-btn" onClick={retry}>다시 확인</button></p>}</>;
}
