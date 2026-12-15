// @vitest-environment jsdom
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {act} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {ShortcutPresets} from '../src/ui/ShortcutPresets';
import {defaultDatabase} from '../src/core/defaults';
import {readShortcutKeys} from '../src/platform/shortcuts';

let host:HTMLDivElement,root:Root|undefined,getAll:ReturnType<typeof vi.fn>,activated:()=>void,add:ReturnType<typeof vi.fn>,remove:ReturnType<typeof vi.fn>;
const assigned=()=>[{name:'apply-preset-1',shortcut:'Ctrl+Shift+1'},{name:'apply-preset-5',shortcut:'⌘⇧L'},{name:'apply-preset-6',shortcut:''},{name:'_execute_action',shortcut:'Alt+X'},{name:'apply-preset-9',shortcut:'Alt+9'}];
beforeEach(()=>{
 vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);getAll=vi.fn(async()=>assigned());
 add=vi.fn(fn=>{activated=fn;});remove=vi.fn();
 vi.stubGlobal('chrome',{runtime:{id:'test'},commands:{getAll},tabs:{onActivated:{addListener:add,removeListener:remove}}});
 host=document.createElement('div');document.body.append(host);root=createRoot(host);
});
afterEach(async()=>{await act(async()=>root?.unmount());host.remove();vi.restoreAllMocks();vi.unstubAllGlobals();});
async function render(){const db=defaultDatabase();await act(async()=>root!.render(<ShortcutPresets presets={db.presets} bindings={db.settings.shortcutPresets} onChange={()=>{}}/>));}
const key=(slot:number)=>host.querySelector('[aria-label="단축키 '+slot+' 등록된 키"]')!.textContent;
function deferred<T>(){let resolve!:(value:T)=>void;const promise=new Promise<T>(done=>{resolve=done;});return {promise,resolve};}

it('reads actual Chrome commands by slot and distinguishes registered and unassigned keys',async()=>{
 expect(await readShortcutKeys()).toEqual({'1':'Ctrl+Shift+1','5':'⌘⇧L','6':''});
 await render();expect(key(1)).toBe('Ctrl+Shift+1');expect(key(5)).toBe('⌘⇧L');expect(key(6)).toBe('미지정');expect(key(8)).toBe('미지정');
 expect(host.querySelectorAll('.shortcut-row.connected')).toHaveLength(4);expect(host.querySelectorAll('.shortcut-row.unassigned')).toHaveLength(4);
});

it('updates the displayed keys on focus return, tab activation and visibility return without remounting',async()=>{
 await render();getAll.mockResolvedValue([{name:'apply-preset-1',shortcut:'Alt+1'}]);
 await act(async()=>window.dispatchEvent(new Event('focus')));expect(key(1)).toBe('Alt+1');
 getAll.mockResolvedValue([{name:'apply-preset-1',shortcut:'Alt+2'}]);await act(async()=>activated());expect(key(1)).toBe('Alt+2');
 vi.spyOn(document,'visibilityState','get').mockReturnValue('visible');getAll.mockResolvedValue([{name:'apply-preset-1',shortcut:'Alt+3'}]);
 await act(async()=>document.dispatchEvent(new Event('visibilitychange')));expect(key(1)).toBe('Alt+3');
});

it('clears a removed Chrome key instead of retaining a stale badge',async()=>{
 await render();getAll.mockResolvedValue([{name:'apply-preset-1',shortcut:''}]);
 await act(async()=>activated());expect(key(1)).toBe('미지정');expect(host.querySelectorAll('kbd')).toHaveLength(0);
});

it('ignores an older query that finishes after a newer focus query',async()=>{
 const older=deferred<chrome.commands.Command[]>();getAll.mockReturnValueOnce(older.promise);
 await render();await act(async()=>window.dispatchEvent(new Event('focus')));expect(key(1)).toBe('Ctrl+Shift+1');
 await act(async()=>older.resolve([{name:'apply-preset-1',shortcut:'Old'}]));expect(key(1)).toBe('Ctrl+Shift+1');
});

it('shows query failure separately from unassigned and retries successfully',async()=>{
 getAll.mockRejectedValueOnce(new Error('extension reloaded'));await render();expect(key(1)).toBe('확인 불가');expect(host.querySelector('[role="status"]')?.textContent).toContain('불러오지 못했어요');
 await act(async()=>[...host.querySelectorAll('button')].find(button=>button.textContent==='다시 확인')!.click());
 expect(key(1)).toBe('Ctrl+Shift+1');expect(host.querySelector('[role="status"]')).toBeNull();
});

it('does not invent registered keys in a local preview',async()=>{
 vi.stubGlobal('chrome',undefined);await render();expect(key(1)).toBe('확장 설치 후 확인');expect(host.querySelector('kbd')).toBeNull();expect(getAll).not.toHaveBeenCalled();
});

it('unsubscribes on exit and ignores late query results',async()=>{
 const pending=deferred<chrome.commands.Command[]>();getAll.mockReturnValueOnce(pending.promise);await render();
 await act(async()=>root!.unmount());root=undefined;expect(remove).toHaveBeenCalledWith(add.mock.calls[0][0]);
 await act(async()=>{window.dispatchEvent(new Event('focus'));document.dispatchEvent(new Event('visibilitychange'));pending.resolve(assigned());});
 expect(getAll).toHaveBeenCalledOnce();expect(host.textContent).toBe('');
});
