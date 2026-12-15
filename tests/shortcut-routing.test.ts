import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {defaultDatabase} from '../src/core/defaults';
import {DemoEditor} from '../src/platform/demo';
import {LINEBREAK_SHORTCUT} from '../src/core/shortcuts';
import type {EditorRequest, EditorResponse, Preset} from '../src/core/types';

const ready = {ok: true, snapshot: {editable: true}} as EditorResponse;
const applied = {ok: true, snapshot: {editable: true}, unchanged: false} as EditorResponse;

async function setup(frames = [{id: 1, editable: true}]) {
  const db = defaultDatabase();
  const onCommand = vi.fn();
  const notify = vi.fn(async () => undefined);
  const query = vi.fn(async () => [{id: 10, url: 'https://blog.naver.com/example?Redirect=Write&'}]);
  const send = vi.fn(async (_tab: number, message: {request: EditorRequest}, _options: {frameId: number}) =>
    message.request.type === 'snapshot' ? ready : applied);
  vi.stubGlobal('chrome', {
    runtime: {
      id: 'test-extension', sendMessage: notify,
      onInstalled: {addListener: vi.fn()}, onMessage: {addListener: vi.fn()},
    },
    tabs: {query, sendMessage: send, onRemoved: {addListener: vi.fn()}},
    storage: {
      local: {get: vi.fn(async (key: string) => ({[key]: structuredClone(db)}))},
      session: {
        get: vi.fn(async (key: string) => ({[key]: frames})),
        set: vi.fn(), remove: vi.fn(),
      },
    },
    sidePanel: {setPanelBehavior: vi.fn(async () => undefined)},
    commands: {onCommand: {addListener: onCommand}},
  });
  await import('../src/background');
  const command = onCommand.mock.calls[0][0] as (name: string, tab?: chrome.tabs.Tab) => Promise<void>;
  return {db, command, send, notify, query};
}

beforeEach(() => vi.resetModules());
afterEach(() => vi.unstubAllGlobals());

describe('registered extension shortcut commands', () => {
  it.each([
    ['1', 'body'], ['2', 'heading'], ['3', 'emphasis'], ['4', 'quote'],
  ])('dispatches slot %s with its saved %s preset', async (slot, id) => {
    const api = await setup();
    const saved = api.db.presets.find(p => p.id === id)!;
    // Saved values can differ from defaults and from the card open in the panel.
    saved.format.color = '#0078cb';
    if (id === 'quote') saved.format.quoteStyle = 'quotation_bubble';
    await api.command('apply-preset-' + slot);
    expect(api.query).toHaveBeenCalledWith({active: true, currentWindow: true});
    expect(api.send.mock.calls.map(([, message]) => message.request.type)).toEqual(['snapshot', 'format']);
    expect(api.send).toHaveBeenLastCalledWith(10, {type: 'EDITOR', request: {type: 'format', preset: saved}}, {frameId: 1});
    expect(api.notify).toHaveBeenCalledWith({type: 'SHORTCUT_RESULT', response: applied});
  });

  it.each(['5', '6', '7', '8'])('supports a custom saved preset in slot %s', async slot => {
    const api = await setup();
    const custom: Preset = {id: 'custom-format', name: '내 서식', description: '', format: {bold: true, color: '#123456', align: 'right'}};
    api.db.presets.push(custom);
    api.db.settings.shortcutPresets[slot] = custom.id;
    await api.command('apply-preset-' + slot);
    expect(api.send).toHaveBeenLastCalledWith(10, {type: 'EDITOR', request: {type: 'format', preset: custom}}, {frameId: 1});
  });

  it('loads the latest saved mapping again on the next key press', async () => {
    const api = await setup();
    await api.command('apply-preset-1');
    api.db.settings.shortcutPresets['1'] = 'emphasis';
    api.db.presets.find(p => p.id === 'emphasis')!.format.color = '#456789';
    await api.command('apply-preset-1');
    const requests = api.send.mock.calls.filter(([, message]) => message.request.type === 'format');
    expect(requests.map(([, message]) => message.request.type === 'format' && message.request.preset.id)).toEqual(['body', 'emphasis']);
    expect(requests[1][1].request).toMatchObject({preset: {format: {color: '#456789'}}});
  });

  it('keeps the shortcut on its originating tab when another window becomes current', async () => {
    const api = await setup();
    api.query.mockResolvedValue([{id: 20, url: 'https://example.com/'}]);
    await api.command('apply-preset-3', {id: 10, windowId: 77, url: 'https://blog.naver.com/PostWriteForm.naver'} as chrome.tabs.Tab);
    expect(api.query).not.toHaveBeenCalled();
    expect(api.send).toHaveBeenLastCalledWith(10, {type: 'EDITOR', request: {type: 'format', preset: api.db.presets.find(p => p.id === 'emphasis')}}, {frameId: 1});
    expect(api.notify).toHaveBeenCalledWith({type: 'SHORTCUT_RESULT', response: applied, windowId: 77});
  });

  it('never redirects a shortcut from an unrelated originating tab into an editor', async () => {
    const api = await setup();
    await api.command('apply-preset-3', {id: 20, windowId: 77, url: 'https://example.com/'} as chrome.tabs.Tab);
    expect(api.query).not.toHaveBeenCalled();
    expect(api.send).not.toHaveBeenCalled();
  });

  it('does not edit for unassigned, deleted, or unrelated commands', async () => {
    const api = await setup();
    api.db.settings.shortcutPresets['6'] = 'deleted-preset';
    for (const command of ['apply-preset-5', 'apply-preset-6', 'apply-preset-0', 'apply-preset-9', 'apply-linebreak', '_execute_action']) {
      await api.command(command);
    }
    expect(api.query).not.toHaveBeenCalled();
    expect(api.send).not.toHaveBeenCalled();
  });

  it('reports a selection rejection without retrying the edit', async () => {
    const api = await setup([{id: 1, editable: true}, {id: 2, editable: true}]);
    const rejected: EditorResponse = {ok: false, error: '본문에서 적용할 글자를 드래그해 주세요.'};
    api.send.mockImplementation(async (_tab, message) => message.request.type === 'snapshot' ? ready : rejected);
    await api.command('apply-preset-3');
    expect(api.send.mock.calls.filter(([, message]) => message.request.type === 'format')).toHaveLength(1);
    expect(api.notify).toHaveBeenCalledWith({type: 'SHORTCUT_RESULT', response: rejected});
  });

  it('skips a disconnected draft frame before dispatching one edit', async () => {
    const api = await setup([{id: 1, editable: true}, {id: 2, editable: true}]);
    api.send.mockImplementation(async (_tab, message, options) => {
      if (options.frameId === 2) throw new Error('Receiving end does not exist.');
      return message.request.type === 'snapshot' ? ready : applied;
    });
    await api.command('apply-preset-4');
    expect(api.send.mock.calls.map(([, message, options]) => [message.request.type, options.frameId])).toEqual([
      ['snapshot', 2], ['snapshot', 1], ['format', 1],
    ]);
    expect(api.notify).toHaveBeenCalledWith({type: 'SHORTCUT_RESULT', response: applied});
  });

  it('does not dispatch another edit after losing its response', async () => {
    const api = await setup([{id: 1, editable: true}, {id: 2, editable: true}]);
    api.send.mockImplementation(async (_tab, message) => {
      if (message.request.type === 'format') throw new Error('Frame closed after dispatch.');
      return ready;
    });
    await api.command('apply-preset-4');
    expect(api.send.mock.calls.filter(([, message]) => message.request.type === 'format')).toHaveLength(1);
    expect(api.notify).toHaveBeenCalledWith({type: 'SHORTCUT_RESULT', response: {ok: false, error: expect.stringContaining('연결이 끊겼어요'), recoveryRequired:true}});
  });

  it('does not broadcast a mutation when no editor frame is connected', async () => {
    const api = await setup([]);
    await api.command('apply-preset-1');
    expect(api.send).not.toHaveBeenCalled();
    expect(api.notify).toHaveBeenCalledWith({type: 'SHORTCUT_RESULT', response: {ok: false, error: expect.stringContaining('편집기와 연결되지 않았어요')}});
  });

  it('does not edit a read-only page or another website', async () => {
    const api = await setup();
    api.send.mockResolvedValue({ok: true, snapshot: {editable: false}} as EditorResponse);
    await api.command('apply-preset-2');
    expect(api.send.mock.calls.map(([, message]) => message.request.type)).toEqual(['snapshot']);
    api.send.mockClear();
    api.query.mockResolvedValue([{id: 20, url: 'https://example.com/'}]);
    await api.command('apply-preset-2');
    expect(api.send).not.toHaveBeenCalled();
  });
});

describe('direct linebreak shortcut',()=>{
 async function linebreakSetup(frames=[{id:1,editable:true}]){
  const api=await setup(frames),editor=new DemoEditor();
  api.db.settings.shortcutPresets['5']=LINEBREAK_SHORTCUT;
  api.send.mockImplementation(async(_tab,message)=>message.request.type==='snapshot'?{ok:true,snapshot:editor.snapshot()}:editor.handle(message.request));
  return {...api,editor};
 }
 const origin={id:10,windowId:77,url:'https://blog.naver.com/msyu1207/postwrite'} as chrome.tabs.Tab;
 it('uses any selected slot and respects reassignment back to a format or disconnection',async()=>{
  const api=await linebreakSetup();
  api.db.settings.shortcutPresets['8']=LINEBREAK_SHORTCUT;
  await api.command('apply-preset-8',origin);
  expect(api.send.mock.calls.at(-1)![1].request.type).toBe('linebreak');
  await api.editor.handle({type:'undo'});api.send.mockClear();
  api.db.settings.shortcutPresets['8']='body';await api.command('apply-preset-8',origin);
  expect(api.send.mock.calls.at(-1)![1].request).toMatchObject({type:'format',preset:{id:'body'}});
  api.send.mockClear();api.db.settings.shortcutPresets['8']='';await api.command('apply-preset-8',origin);expect(api.send).not.toHaveBeenCalled();
 });
 it('applies saved rules immediately in the originating frame and supports exact undo',async()=>{
  const api=await linebreakSetup(),before=api.editor.snapshot();
  api.db.settings.rules.longLength=24;api.db.settings.rules.blankLines=2;
  await api.command('apply-preset-5',origin);
  expect(api.query).not.toHaveBeenCalled();
  expect(api.send.mock.calls.map(([,m])=>m.request.type)).toEqual(['snapshot','linebreak']);
  expect(api.send).toHaveBeenLastCalledWith(10,{type:'EDITOR',request:{type:'linebreak',plan:expect.objectContaining({revision:before.revision,documentKey:before.documentKey,rules:api.db.settings.rules})}},{frameId:1});
  expect(api.editor.snapshot().revision).not.toBe(before.revision);
  expect(api.notify).toHaveBeenCalledWith({type:'SHORTCUT_RESULT',feature:'linebreak',windowId:77,response:expect.objectContaining({ok:true,snapshot:expect.objectContaining({canUndo:true})})});
  await api.editor.handle({type:'undo'});expect(api.editor.snapshot().blocks).toEqual(before.blocks);
 });
 it('uses whole-body scope without requiring selected text and reads new rules on every press',async()=>{
  const api=await linebreakSetup();api.editor.select('body-1',0,0);api.db.settings.rules.scope='body';
  await api.command('apply-preset-5',origin);
  let requests=api.send.mock.calls.filter(([,m])=>m.request.type==='linebreak');expect(requests).toHaveLength(1);
  expect(requests[0][1].request).toMatchObject({plan:{rules:{scope:'body',longLength:20}}});
  await api.editor.handle({type:'undo'});api.db.settings.rules.longMode='length';api.db.settings.rules.longLength=40;
  await api.command('apply-preset-5',origin);
  requests=api.send.mock.calls.filter(([,m])=>m.request.type==='linebreak');expect(requests.at(-1)![1].request).toMatchObject({plan:{rules:{longMode:'length',longLength:40}}});
 });
 it('reports missing selection without dispatching a mutation or guessing another frame',async()=>{
  const api=await linebreakSetup([{id:1,editable:true},{id:2,editable:true}]);api.editor.select('body-1',0,0);
  await api.command('apply-preset-5',origin);
  expect(api.send).toHaveBeenCalledOnce();expect(api.send.mock.calls[0][2]).toEqual({frameId:2});
  expect(api.notify).toHaveBeenCalledWith({type:'SHORTCUT_RESULT',feature:'linebreak',windowId:77,response:{ok:false,error:expect.stringContaining('먼저 선택')}});
 });
 it('reports no changes as a successful no-op without making an undo entry',async()=>{
  const api=await linebreakSetup();api.editor.select('body-1',0,2);
  await api.command('apply-preset-5',origin);
  expect(api.send.mock.calls.map(([,m])=>m.request.type)).toEqual(['snapshot']);
  expect(api.notify).toHaveBeenCalledWith({type:'SHORTCUT_RESULT',feature:'linebreak',windowId:77,response:expect.objectContaining({ok:true,unchanged:true})});
  expect(api.editor.snapshot().canUndo).toBe(false);
 });
 it('rejects native unsupported reflow before mutation',async()=>{
  const api=await linebreakSetup();api.db.settings.rules.reflow=true;api.db.settings.rules.preserveExisting=false;
  await api.command('apply-preset-5',origin);
  expect(api.send).toHaveBeenCalledOnce();expect(api.notify).toHaveBeenCalledWith(expect.objectContaining({response:{ok:false,error:expect.stringContaining('다시 정리를 해제')}}));
 });
 it('skips a stale frame and builds the plan from the connected frame',async()=>{
  const api=await linebreakSetup([{id:1,editable:true},{id:2,editable:true}]);
  api.send.mockImplementation(async(_tab,m,options)=>{if(options.frameId===2)throw new Error('disconnected');return m.request.type==='snapshot'?{ok:true,snapshot:api.editor.snapshot()}:api.editor.handle(m.request);});
  await api.command('apply-preset-5',origin);
  expect(api.send.mock.calls.map(([,m,o])=>[m.request.type,o.frameId])).toEqual([['snapshot',2],['snapshot',1],['linebreak',1]]);
 });
 it('never retries an uncertain linebreak mutation in another frame',async()=>{
  const api=await linebreakSetup([{id:1,editable:true},{id:2,editable:true}]);
  api.send.mockImplementation(async(_tab,m)=>{if(m.request.type==='linebreak')throw new Error('response lost');return {ok:true,snapshot:api.editor.snapshot()};});
  await api.command('apply-preset-5',origin);
  expect(api.send.mock.calls.map(([,m])=>m.request.type)).toEqual(['snapshot','linebreak']);
  expect(api.notify).toHaveBeenCalledWith(expect.objectContaining({feature:'linebreak',response:expect.objectContaining({ok:false,recoveryRequired:true})}));
 });
 it('never redirects an unrelated originating tab into an open editor',async()=>{
  const api=await linebreakSetup();await api.command('apply-preset-5',{...origin,url:'https://example.com/'});
  expect(api.query).not.toHaveBeenCalled();expect(api.send).not.toHaveBeenCalled();
 });
});
