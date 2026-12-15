// @vitest-environment jsdom
import {act,createElement} from 'react';
import {createRoot} from 'react-dom/client';
import {OwnPostsPanel} from '../src/ui/OwnPostsPanel';
import {loadRecentBlog} from '../src/platform/bridge';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {installNativeCategoryObserver} from '../src/platform/native-category-observer';
import {nativeCategoryRequest,nativeCategoryResponse,NATIVE_CATEGORY_META,NATIVE_CATEGORY_TEXT_LIMIT,readNativeCategoryMetadata} from '../src/core/native-category';
import {readEditorCategory} from '../src/editor/category';
import {EditorReader} from '../src/editor/reader';

vi.mock('../src/platform/bridge',()=>({loadRecentBlog:vi.fn(async(blogUrl:string)=>({blogUrl,posts:[]})),loadBlogCategories:vi.fn(async()=>[{id:'13',name:'건강심리',depth:0},{id:'9',name:'복원 분류',depth:0}]),searchOwnBlog:vi.fn(),openExtensionManager:vi.fn()}));
const blog='https://blog.naver.com/example_blog',url=blog+'/postwrite';
const manager='/PostWriteFormManagerOptions.naver?blogId=example_blog';
const temp=(id='123')=>'/RabbitTempPostRead.naver?blogId=example_blog&logNo='+id;
const initial=(id:unknown=13)=>({isSuccess:true,result:{blogId:'example_blog',formView:{postFormMeta:{categoryId:null},categoryListFormView:{defaultCategoryId:id,categoryFormViewList:[{categoryNo:13,categoryName:'건강심리'}]}}}});
const restored=(id:unknown=9,logNo:unknown=123)=>({isSuccess:true,result:{tempPostFormView:{postFormMeta:{categoryId:id,logNo,tags:['PRIVATE TAG']}},documentModel:'PRIVATE BODY',token:'PRIVATE TOKEN'}});
const selected=(id='13')=>`<div class="layer_content_set_publish__test"><button data-click-area="tpb*i.category"><span data-testid="categoryItemText_${id}">분류 ${id}</span></button></div>`;
let dispose:()=>void;
class FakeXHR extends EventTarget {
 method='';url='';status=0;responseURL='';responseType='';response:unknown;responseText='';fail?:Error;opened?:unknown[];sent?:unknown[];
 open(...args:unknown[]){this.opened=args;this.method=String(args[0]);this.url=String(args[1]);if(this.fail)throw this.fail;return 'open-result';}
 send(...args:unknown[]){this.sent=args;if(this.fail)throw this.fail;return 'send-result';}
 finish(value:unknown,options:{status?:number;responseURL?:string;json?:boolean}={}){
  this.status=options.status??200;this.responseURL=options.responseURL??new URL(this.url,url).href;
  if(options.json){this.responseType='json';this.response=value;}else this.responseText=typeof value==='string'?value:JSON.stringify(value);
  this.dispatchEvent(new Event('loadend'));
 }
}
const baselineOpen=FakeXHR.prototype.open,baselineSend=FakeXHR.prototype.send;
function install(){return installNativeCategoryObserver({document,location:{href:url},XMLHttpRequest:FakeXHR,Element,MutationObserver} as unknown as typeof window);}
function request(path=manager){const xhr=new FakeXHR();xhr.open('GET',path,true);xhr.send();return xhr;}
const state=()=>readNativeCategoryMetadata(document,url);
beforeEach(()=>{document.head.innerHTML='';document.body.innerHTML='<div class="se-canvas"><div class="se-components-wrap"><p class="se-text-paragraph">원고 보존</p></div></div>';dispose=install();});
afterEach(()=>{dispose();FakeXHR.prototype.open=baselineOpen;FakeXHR.prototype.send=baselineSend;vi.unstubAllGlobals();});

it('recognizes the initial category before any publish control exists and strips all other data',()=>{
 request().finish(initial());
 expect(document.querySelector('[data-click-area="tpb*i.category"]')).toBeNull();
 expect(readEditorCategory(document,url)).toEqual({blogUrl:blog,id:'13',name:'건강심리'});
 const xhr=request(temp());expect(state()).toMatchObject({phase:'loading',documentId:'temp:123'});xhr.finish(restored());
 expect(readEditorCategory(document,url)).toEqual({blogUrl:blog,id:'9'});
 const text=document.head.querySelector<HTMLMetaElement>('meta')!.content;
 expect(text).not.toMatch(/PRIVATE|documentModel|token|tags/);expect(JSON.parse(text)).toEqual({requestId:2,blogUrl:blog,documentId:'temp:123',phase:'ready',category:{blogUrl:blog,id:'9'}});
});
it('discards initial defaults and earlier drafts that finish after a later restoration',()=>{
 const first=request(),a=request(temp()),b=request(temp('124'));
 first.finish(initial());a.finish(restored());expect(state()).toMatchObject({phase:'loading',documentId:'temp:124'});
 b.finish(restored(8,124));expect(state()).toMatchObject({phase:'ready',category:{id:'8'},documentId:'temp:124'});
});
it('keeps restored metadata over an untouched old publish control, then follows a real category change',async()=>{
 document.body.insertAdjacentHTML('beforeend',selected());await Promise.resolve();
 request(temp()).finish(restored());expect(readEditorCategory(document,url)?.id).toBe('9');
 document.querySelector('span')!.setAttribute('data-testid','categoryItemText_7');await Promise.resolve();await Promise.resolve();
 expect(readEditorCategory(document,url)?.id).toBe('7');
 document.querySelector('[class*=layer_content_set_publish]')!.remove();await Promise.resolve();expect(readEditorCategory(document,url)?.id).toBe('7');
});
it('ignores unrelated traffic, foreign blogs, request bodies and non-writing frames',()=>{
 for(const path of ['/RabbitTempPostSave.naver?blogId=example_blog','/RabbitAutoSaveRead.naver?blogId=example_blog','/TempPostList.naver?blogId=example_blog','https://evil.test/RabbitTempPostRead.naver?blogId=example_blog&logNo=123',temp().replace('example_blog','other_blog')])request(path).finish(restored());
 const xhr=new FakeXHR();xhr.open('POST',temp(),true);xhr.send('PRIVATE POST BODY');xhr.finish(restored());
 expect(state()).toBeUndefined();expect(document.head.querySelector('meta')).toBeNull();
 expect(nativeCategoryRequest(temp(),blog+'/123','GET')).toBeUndefined();
});
it('preserves native arguments, return values and thrown exceptions without making requests',()=>{
 const fetch=vi.fn();vi.stubGlobal('fetch',fetch);
 const xhr=new FakeXHR();expect(xhr.open('GET',manager,true,'user','pass')).toBe('open-result');expect(xhr.opened).toEqual(['GET',manager,true,'user','pass']);
 expect(xhr.send()).toBe('send-result');expect(xhr.sent).toEqual([]);
 const error=new Error('native send failure');xhr.fail=error;expect(()=>xhr.send()).toThrow(error);expect(state()?.phase).toBe('unknown');expect(fetch).not.toHaveBeenCalled();
});
it.each([restored('bad'),restored(null),restored(9,999),{isSuccess:false,result:restored().result},'not JSON'])('clears old category for an invalid current restore: %#',value=>{
 request().finish(initial());request(temp()).finish(value);expect(state()?.phase).toBe('unknown');expect(readEditorCategory(document,url)).toBeUndefined();
});
it('handles HTTP failure, redirects, non-JSON types and excessive text without retaining the old category',()=>{
 request(temp()).finish(restored(),{status:500});expect(state()?.phase).toBe('unknown');
 request(temp()).finish(restored(),{responseURL:'https://evil.test/'});expect(state()?.phase).toBe('unknown');
 request(temp()).finish(' '.repeat(NATIVE_CATEGORY_TEXT_LIMIT+1));expect(state()?.phase).toBe('unknown');
 const binary=request(temp());binary.responseType='arraybuffer';binary.finish(restored());expect(state()?.phase).toBe('unknown');
 request(temp()).finish(restored(),{json:true});expect(state()?.category?.id).toBe('9');
});
it('does not replace the category on synchronous XHR or throw from a native load listener',()=>{
 const xhr=new FakeXHR();xhr.open('GET',manager,false);xhr.send();xhr.finish(initial());expect(state()).toBeUndefined();
 const broken=request();expect(()=>broken.finish('broken')).not.toThrow();expect(state()?.phase).toBe('unknown');
});
it('keeps restored categories through canvas replacement and changes document identity for another draft with the same title',()=>{
 vi.stubGlobal('location',{href:url,pathname:'/example_blog/postwrite'});
 const reader=new EditorReader();
 try{
  request(temp()).finish(restored());const before=reader.read();
  document.querySelector('.se-components-wrap')!.outerHTML='<div class="se-components-wrap"><p class="se-text-paragraph">원고 보존</p></div>';
  const replaced=reader.read();expect(replaced.category?.id).toBe('9');expect(replaced.revision).toBe(before.revision);expect(replaced.documentKey).toBe(before.documentKey);
  request(temp('124')).finish(restored(7,124));const after=reader.read();expect(after.category?.id).toBe('7');expect(after.documentKey).not.toBe(before.documentKey);expect(after.revision).toBe(before.revision);
 }finally{reader.dispose();}
});
it('makes metadata available to a reader attached after native initialization',()=>{
 request().finish(initial());vi.stubGlobal('location',{href:url,pathname:'/example_blog/postwrite'});
 const reader=new EditorReader();try{expect(reader.read().category?.id).toBe('13');}finally{reader.dispose();}
});
it('accepts only scoped, bounded metadata from head and ignores body imitations',()=>{
 dispose();document.body.insertAdjacentHTML('beforeend',`<meta name="${NATIVE_CATEGORY_META}" content='{"requestId":1,"phase":"ready","documentId":"new","blogUrl":"${blog}","category":{"blogUrl":"${blog}","id":"9"}}'>`);
 expect(state()).toBeUndefined();
 for(const changes of [{blogUrl:'https://blog.naver.com/foreign_blog'},{requestId:-1},{documentId:'<script>'},{token:'SECRET'},{category:{blogUrl:blog,id:'bad'}}]){
  const meta=document.createElement('meta');meta.name=NATIVE_CATEGORY_META;meta.content=JSON.stringify({requestId:1,phase:'ready',documentId:'new',blogUrl:blog,category:{blogUrl:blog,id:'9'},...changes});document.head.replaceChildren(meta);expect(state()).toBeUndefined();
 }
});
it('does not fall back to a new-post default for an existing post with a missing category',()=>{
 const scope=nativeCategoryRequest(manager+'&logNo=123',url,'GET')!;expect(nativeCategoryResponse(initial(),scope)).toBeUndefined();
 for(const path of [manager+'&blogId=example_blog',temp()+'&logNo=124',temp().replace('123','bad'),manager+'#fake'])expect(nativeCategoryRequest(path,url,'GET')).toBeUndefined();
});
it('restores only its own wrappers during disposal',()=>{
 const open=FakeXHR.prototype.open;const replacement=vi.fn() as unknown as typeof open;FakeXHR.prototype.open=replacement;dispose();expect(FakeXHR.prototype.open).toBe(replacement);FakeXHR.prototype.open=open;dispose=()=>{};
});

it('connects real metadata snapshots to the panel without opening publish settings',async()=>{
 vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);vi.stubGlobal('location',{href:url,pathname:'/example_blog/postwrite'});
 vi.mocked(loadRecentBlog).mockClear();
 const reader=new EditorReader(),host=document.createElement('div');document.body.append(host);const root=createRoot(host);
 const render=async()=>{const snapshot=reader.read();await act(async()=>root.render(createElement(OwnPostsPanel,{blogUrl:blog,posts:[],keywords:[],linkedUrls:[],busy:false,canInsert:false,demo:false,onInsert:()=>{},onSettings:()=>{},onRegister:()=>{},onOpened:()=>{},onImport:()=>{},onDemo:()=>{},editorCategory:snapshot.category,editorCategoryLoading:snapshot.categoryPendingBlogUrl===blog})));};
 try{
  request().finish(initial());await render();expect(loadRecentBlog).toHaveBeenLastCalledWith(blog,'13');
  const xhr=request(temp()),calls=vi.mocked(loadRecentBlog).mock.calls.length;await render();expect(loadRecentBlog).toHaveBeenCalledTimes(calls);
  xhr.finish(restored());await render();expect(loadRecentBlog).toHaveBeenLastCalledWith(blog,'9');
  expect(document.querySelector('[data-click-area="tpb*i.category"]')).toBeNull();expect(document.querySelector('.se-components-wrap')!.textContent).toBe('원고 보존');
 }finally{await act(async()=>root.unmount());reader.dispose();host.remove();}
});

it('does not apply refreshed new-post defaults to a restored or restoring draft',()=>{
 const draft=request(temp());request().finish(initial());expect(state()).toMatchObject({phase:'loading',documentId:'temp:123'});
 draft.finish(restored());request().finish(initial());expect(state()).toMatchObject({phase:'ready',documentId:'temp:123',category:{id:'9'}});
});
