// @vitest-environment jsdom
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {act} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {ShortcutPresets} from '../src/ui/ShortcutPresets';
import {defaultDatabase} from '../src/core/defaults';
import {LINEBREAK_SHORTCUT} from '../src/core/shortcuts';
import {exportBackup,parseBackup,importBackup} from '../src/core/backup';

let host:HTMLDivElement,root:Root;
beforeEach(()=>{vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);host=document.createElement('div');document.body.append(host);root=createRoot(host);});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.unstubAllGlobals();});
async function choose(slot:number,id:string){await act(async()=>{const select=host.querySelectorAll('select')[slot-1];Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value')!.set!.call(select,id);select.dispatchEvent(new Event('change',{bubbles:true}));});}

describe('shortcut choices with delayed persistence',()=>{
 it('offers linebreak in every existing slot and preserves the selected action through backup restore',async()=>{
  const db=defaultDatabase();
  await act(async()=>root.render(<ShortcutPresets presets={db.presets} bindings={db.settings.shortcutPresets} onChange={(slot,id)=>{db.settings.shortcutPresets[slot]=id;}}/>));
  expect([...host.querySelectorAll('select')].every(select=>[...select.options].some(option=>option.value===LINEBREAK_SHORTCUT&&option.text==='줄바꿈'))).toBe(true);
  await choose(5,LINEBREAK_SHORTCUT);
  const backup=parseBackup(JSON.stringify(exportBackup(db,{presets:true,rules:true,posts:true}))),restored=importBackup(defaultDatabase(),backup,true);
  await act(async()=>root.render(<ShortcutPresets presets={restored.presets} bindings={restored.settings.shortcutPresets} onChange={()=>{}}/>));
  expect(host.querySelectorAll('select')[4].value).toBe(LINEBREAK_SHORTCUT);
  expect(restored.settings.shortcutPresets).toMatchObject({'1':'body','4':'quote','5':LINEBREAK_SHORTCUT});
 });
 it('keeps the selected ID after React resets the controlled select while storage is pending',async()=>{
  const db=defaultDatabase(),pending:(()=>void)[]=[],stored={...db.settings.shortcutPresets};
  await act(async()=>root.render(<ShortcutPresets presets={db.presets} bindings={db.settings.shortcutPresets} onChange={(slot,id)=>pending.push(()=>{stored[slot]=id;})}/>));
  await choose(1,'emphasis');for(const save of pending)save();expect(stored['1']).toBe('emphasis');await act(async()=>root.render(<ShortcutPresets presets={db.presets} bindings={stored} onChange={()=>{}}/>));expect(host.querySelector('select')!.value).toBe('emphasis');
 });
 it('keeps rapid choices for different slots and supports disconnecting one slot',async()=>{
  const db=defaultDatabase(),pending:(()=>void)[]=[],stored={...db.settings.shortcutPresets};await act(async()=>root.render(<ShortcutPresets presets={db.presets} bindings={db.settings.shortcutPresets} onChange={(slot,id)=>pending.push(()=>{stored[slot]=id;})}/>));
  await choose(1,'emphasis');await choose(2,'body');await choose(4,'');for(const save of pending)save();expect(stored).toMatchObject({'1':'emphasis','2':'body','4':''});expect(host.querySelectorAll('select')).toHaveLength(8);
 });
});
