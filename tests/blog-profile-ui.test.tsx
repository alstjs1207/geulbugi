// @vitest-environment jsdom
import {afterEach,beforeEach,it,expect,vi} from 'vitest';
import {act} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {App} from '../src/ui/App';
import {BlogSwitcher} from '../src/ui/BlogSwitcher';
import {defaultDatabase} from '../src/core/defaults';
import {addBlog} from '../src/core/blog-profiles';
import {loadDatabase,saveDatabase} from '../src/platform/storage';
import * as storage from '../src/platform/storage';
import {loadRecentBlog} from '../src/platform/bridge';

vi.mock('../src/platform/bridge',async original=>({...await original<typeof import('../src/platform/bridge')>(),loadRecentBlog:vi.fn(async(blogUrl:string)=>({blogUrl,posts:[]}))}));
const a='https://blog.naver.com/blog_a',b='https://blog.naver.com/blog_b',c='https://blog.naver.com/blog_c';
let host:HTMLDivElement,root:Root;
const button=(text:string,parent:ParentNode=host)=>[...parent.querySelectorAll<HTMLButtonElement>('button')].find(node=>node.textContent===text)!;
async function click(text:string,parent:ParentNode=host){await act(async()=>button(text,parent).click());}
async function change(selector:string,value:string){await act(async()=>{const node=host.querySelector<HTMLInputElement|HTMLSelectElement>(selector)!;Object.getOwnPropertyDescriptor(node instanceof HTMLSelectElement?HTMLSelectElement.prototype:HTMLInputElement.prototype,'value')!.set!.call(node,value);node.dispatchEvent(new Event(node instanceof HTMLSelectElement?'change':'input',{bubbles:true}));});}
async function settings(){await act(async()=>host.querySelector<HTMLButtonElement>('[aria-label="설정"]')!.click());}
async function add(url:string){await change('#blog-address',url);await act(async()=>host.querySelector('form[aria-busy]')!.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));}
beforeEach(()=>{
 vi.mocked(loadRecentBlog).mockClear();
 vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);vi.stubGlobal('chrome',undefined);
 const records=new Map<string,string>();vi.stubGlobal('localStorage',{getItem:(key:string)=>records.get(key)??null,setItem:(key:string,value:string)=>records.set(key,value)});
 host=document.createElement('div');document.body.append(host);root=createRoot(host);
});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.restoreAllMocks();vi.unstubAllGlobals();});

it('adds three blogs from legacy settings, switches the saved-post library, and preserves posts on removal',async()=>{
 const db=defaultDatabase();db.settings.blogUrl=a;
 db.posts=[a,b].map((url,i)=>({blogId:url.split('/').at(-1)!,postId:'123',url:url+'/123',title:i?'두번째 블로그 글':'첫번째 블로그 글',tags:[],excerpt:'보존',publishedAt:'2026-11-14',collectedAt:'2026-11-14T00:00:00.000Z'}));
 await saveDatabase(db);await act(async()=>root.render(<App/>));await settings();
 expect(host.querySelectorAll('.blog-profile-list li')).toHaveLength(1);
 await add(b);await add(c);
 expect((await loadDatabase()).settings).toMatchObject({blogUrl:c,blogUrls:[a,b,c]});
 expect(host.querySelectorAll('.blog-profile-list li')).toHaveLength(3);expect(host.querySelector<HTMLInputElement>('#blog-address')!.disabled).toBe(true);
 await act(async()=>host.querySelectorAll<HTMLButtonElement>('.blog-profile-select')[0].click());
 expect((await loadDatabase()).settings.blogUrl).toBe(a);
 await click('닫기');await click('내 글',host.querySelector('[aria-label="편집 기능"]')!);await click('저장한 글');
 expect(host.querySelector('.panel-body')!.textContent).toContain('첫번째 블로그 글');expect(host.querySelector('.panel-body')!.textContent).not.toContain('두번째 블로그 글');
 await change('[aria-label="사용할 블로그"]',b);await click('저장한 글');
 expect((await loadDatabase()).settings.blogUrl).toBe(b);
 expect(host.querySelector('.panel-body')!.textContent).toContain('두번째 블로그 글');expect(host.querySelector('.panel-body')!.textContent).not.toContain('첫번째 블로그 글');
 await settings();await act(async()=>host.querySelector<HTMLButtonElement>('[aria-label="blog_b 등록 삭제"]')!.click());
 expect((await loadDatabase()).settings).toMatchObject({blogUrl:a,blogUrls:[a,c]});expect((await loadDatabase()).posts).toHaveLength(2);
 expect(host.querySelector<HTMLInputElement>('#blog-address')!.disabled).toBe(false);
 await add(b);expect((await loadDatabase()).posts).toHaveLength(2);
});

it('restores the selected blog and reports a failed switch without changing persisted settings',async()=>{
 const db=defaultDatabase();db.settings=addBlog(addBlog(db.settings,a),b);await saveDatabase(db);
 await act(async()=>root.render(<App/>));await settings();
 vi.spyOn(localStorage,'setItem').mockImplementation(()=>{throw new Error('전환 저장 실패');});
 await act(async()=>host.querySelectorAll<HTMLButtonElement>('.blog-profile-select')[0].click());
 expect((await loadDatabase()).settings.blogUrl).toBe(b);
 expect(host.querySelector('.blog-profile-select[aria-pressed="true"]')?.textContent).toContain('blog_b');
 expect(host.querySelector('[role="alert"]')?.textContent).toContain('전환 저장 실패');
});

it('waits for the new profile to persist before starting its public lookups',async()=>{
 const db=defaultDatabase();db.settings=addBlog(addBlog(db.settings,a),b);await saveDatabase(db);
 await act(async()=>root.render(<App/>));await click('내 글',host.querySelector('[aria-label="편집 기능"]')!);
 vi.mocked(loadRecentBlog).mockClear();
 let release!:()=>void;const original=storage.saveDatabase;
 vi.spyOn(storage,'saveDatabase').mockImplementation(async(next,base)=>{await new Promise<void>(resolve=>{release=resolve;});await original(next,base);});
 await change('[aria-label="사용할 블로그"]',a);
 expect((await loadDatabase()).settings.blogUrl).toBe(b);
 expect(loadRecentBlog).not.toHaveBeenCalled();
 await act(async()=>release());
 expect((await loadDatabase()).settings.blogUrl).toBe(a);expect(loadRecentBlog).toHaveBeenCalledExactlyOnceWith(a);
});

it('prevents duplicate switch requests while a write is pending and keeps the controlled selection on failure',async()=>{
 let reject!:(error:Error)=>void;const onSelect=vi.fn(()=>new Promise<void>((_,fail)=>{reject=fail;}));
 await act(async()=>root.render(<BlogSwitcher blogUrl={a} blogUrls={[a,b]} onSelect={onSelect}/>));
 await change('select',b);await change('select',b);
 expect(onSelect).toHaveBeenCalledTimes(1);expect(host.querySelector('select')!.disabled).toBe(true);
 await act(async()=>reject(new Error('전환 실패')));
 expect(host.querySelector('select')!.value).toBe(a);expect(host.querySelector('[role="alert"]')?.textContent).toContain('전환 실패');
});
