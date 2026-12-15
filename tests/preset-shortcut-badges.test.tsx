// @vitest-environment jsdom
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {act} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {App} from '../src/ui/App';
import {defaultDatabase} from '../src/core/defaults';
import {LINEBREAK_SHORTCUT} from '../src/core/shortcuts';
import {DemoEditor} from '../src/platform/demo';
import {STORAGE_KEY} from '../src/platform/storage';
import type {Database} from '../src/core/types';

let db:Database,host:HTMLDivElement,root:Root,getAll:ReturnType<typeof vi.fn>,storedChanged:()=>void;
vi.mock('../src/platform/storage',async original=>({...await original<typeof import('../src/platform/storage')>(),isExtension:()=>true,loadDatabase:vi.fn(async()=>structuredClone(db))}));
vi.mock('../src/platform/bridge',async original=>({...await original<typeof import('../src/platform/bridge')>(),editorRequest:vi.fn(async()=>({ok:true,snapshot:new DemoEditor().snapshot()}))}));
beforeEach(()=>{
 vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);db=defaultDatabase();
 getAll=vi.fn(async()=>[{name:'apply-preset-1',shortcut:'⌘⇧1'},{name:'apply-preset-2',shortcut:''}]);
 vi.stubGlobal('chrome',{
  runtime:{id:'test',getURL:(path:string)=>path,getManifest:()=>({version:'1.2.5'}),onMessage:{addListener:vi.fn(),removeListener:vi.fn()}},
  commands:{getAll},tabs:{onActivated:{addListener:vi.fn(),removeListener:vi.fn()}},windows:{getCurrent:vi.fn(async()=>({id:77}))},
  storage:{onChanged:{addListener:(listener:(changes:Record<string,unknown>,area:string)=>void)=>{storedChanged=()=>listener({[STORAGE_KEY]:{}},'local');},removeListener:vi.fn()}}
 });
 host=document.createElement('div');document.body.append(host);root=createRoot(host);
});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.unstubAllGlobals();vi.restoreAllMocks();});
const card=(name:string)=>[...host.querySelectorAll<HTMLButtonElement>('.preset-card')].find(button=>button.querySelector('.preset-name')?.textContent?.trim()===name)!;
const keys=(name:string)=>[...card(name).querySelectorAll('kbd')].map(key=>key.textContent);
async function render(){await act(async()=>root.render(<App/>));}

it('shows every actual key mapped to the preset, including custom presets, without placeholders or linebreak keys',async()=>{
 db.presets.push({id:'custom',name:'제목강조',description:'직접 만든 서식',format:{bold:true}});
 Object.assign(db.settings.shortcutPresets,{'5':'body','6':LINEBREAK_SHORTCUT,'7':'custom'});
 getAll.mockResolvedValue([{name:'apply-preset-1',shortcut:'⌘⇧1'},{name:'apply-preset-2',shortcut:''},{name:'apply-preset-5',shortcut:'Alt+B'},{name:'apply-preset-6',shortcut:'Alt+L'},{name:'apply-preset-7',shortcut:'Alt+7'}]);
 await render();expect(keys('본문')).toEqual(['⌘⇧1','Alt+B']);expect(keys('소제목')).toEqual([]);expect(keys('제목강조')).toEqual(['Alt+7']);
 expect(host.querySelector('.preset-grid')?.textContent).not.toContain('미지정');expect(host.querySelector('.preset-grid')?.textContent).not.toContain('Alt+L');
 await act(async()=>card('본문').click());expect(card('본문').classList.contains('selected')).toBe(true);expect(keys('본문')).toEqual(['⌘⇧1','Alt+B']);
});

it('updates and removes card badges after Chrome settings change and focus returns',async()=>{
 await render();expect(keys('본문')).toEqual(['⌘⇧1']);
 getAll.mockResolvedValue([{name:'apply-preset-1',shortcut:'Alt+1'}]);await act(async()=>window.dispatchEvent(new Event('focus')));expect(keys('본문')).toEqual(['Alt+1']);
 getAll.mockResolvedValue([{name:'apply-preset-1',shortcut:''}]);await act(async()=>window.dispatchEvent(new Event('focus')));expect(keys('본문')).toEqual([]);
});

it('moves the key badge when a saved slot is reassigned to another preset',async()=>{
 await render();db.settings.shortcutPresets['1']='heading';await act(async()=>storedChanged());
 expect(keys('본문')).toEqual([]);expect(keys('소제목')).toEqual(['⌘⇧1']);
 db.settings.shortcutPresets['1']='';await act(async()=>storedChanged());expect(keys('소제목')).toEqual([]);
});

it('leaves cards usable and hides stale key badges when the query fails',async()=>{
 await render();getAll.mockRejectedValueOnce(new Error('query failed'));await act(async()=>window.dispatchEvent(new Event('focus')));
 expect(host.querySelector('.preset-grid kbd')).toBeNull();expect(host.querySelectorAll('.preset-card')).toHaveLength(4);
 await act(async()=>card('본문').click());expect(card('본문').classList.contains('selected')).toBe(true);
});
