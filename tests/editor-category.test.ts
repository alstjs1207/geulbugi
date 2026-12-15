// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {readEditorCategory} from '../src/editor/category';
import {EditorReader} from '../src/editor/reader';
const url='https://blog.naver.com/PostWriteForm.naver?blogId=example_blog&categoryNo=9';
const category=(id='13',name='건강심리')=>`<div class="layer_content_set_publish__test"><button data-click-area="tpb*i.category"><span data-testid="categoryItemText_${id}">${name}</span></button></div>`;
const parse=(html:string)=>new DOMParser().parseFromString(html,'text/html');
afterEach(()=>vi.unstubAllGlobals());
it('reads the selected native category even after publish settings are folded',()=>{
 const doc=parse(category().replace('<div','<div hidden'));
 expect(readEditorCategory(doc,url)).toEqual({blogUrl:'https://blog.naver.com/example_blog',id:'13',name:'건강심리'});
 doc.querySelector('span')!.setAttribute('data-testid','categoryItemText_9');
 expect(readEditorCategory(doc,url)?.id).toBe('9');
});
it('uses a writing URL only before the native category is available',()=>{
 expect(readEditorCategory(parse(''),url)?.id).toBe('9');
 expect(readEditorCategory(parse(''),'https://blog.naver.com/example_blog/postwrite?categoryNo=13')?.id).toBe('13');
 expect(readEditorCategory(parse(''),url.replace('&categoryNo=9',''))).toBeUndefined();
 expect(readEditorCategory(parse(category('wrong')),url)).toBeUndefined();
});
it('ignores viewer routes, foreign hosts, body embeds and material categories',()=>{
 for(const route of ['https://evil.test/PostWriteForm.naver?blogId=example_blog','https://blog.naver.com/example_blog/123','https://blog.naver.com/example_blog/postwrite-other'])expect(readEditorCategory(parse(category()),route)).toBeUndefined();
 const doc=parse(`<div class="se-component">${category('99')}</div><button aria-label="카테고리 열기"><span data-testid="categoryItemText_88">전체 글감</span></button>`);
 expect(readEditorCategory(doc,url)?.id).toBe('9');
 expect(readEditorCategory(parse(category()+category('9')),url)).toBeUndefined();
});
it('adds metadata without changing the document revision or selection identity',()=>{
 vi.stubGlobal('location',{href:url,pathname:'/PostWriteForm.naver'});
 document.body.innerHTML='<div class="se-canvas"><div class="se-components-wrap"><p class="se-text-paragraph">원문</p></div></div>';
 const reader=new EditorReader();
 try{
  const before=reader.read();document.body.insertAdjacentHTML('beforeend',category());const after=reader.read();
  expect(after.category?.id).toBe('13');document.querySelector('[class*=layer_content_set_publish]')!.remove();expect(reader.read().category?.id).toBe('13');expect(after.revision).toBe(before.revision);expect(after.documentKey).toBe(before.documentKey);
 }finally{reader.dispose();}
});

it('drops remembered categories for another canvas or writing URL',()=>{
 vi.stubGlobal('location',{href:url,pathname:'/PostWriteForm.naver'});
 document.body.innerHTML='<div class="se-canvas"><div class="se-components-wrap"><p class="se-text-paragraph">첫 원고</p></div></div>'+category();
 const reader=new EditorReader();
 try{
  expect(reader.read().category?.id).toBe('13');
  document.body.innerHTML='<div class="se-canvas"><div class="se-components-wrap"><p class="se-text-paragraph">다른 원고</p></div></div>';
  expect(reader.read().category?.id).toBe('9');
  document.body.insertAdjacentHTML('beforeend',category());expect(reader.read().category?.id).toBe('13');
  document.querySelector('[class*=layer_content_set_publish]')!.remove();
  vi.stubGlobal('location',{href:url+'&logNo=123',pathname:'/PostWriteForm.naver'});expect(reader.read().category?.id).toBe('9');
 }finally{reader.dispose();}
});

it('captures a category selected and closed before the next debounced panel snapshot',async()=>{
 vi.stubGlobal('location',{href:url,pathname:'/PostWriteForm.naver'});
 document.body.innerHTML='<div class="se-canvas"><div class="se-components-wrap"><p class="se-text-paragraph">검수</p></div></div>';
 const reader=new EditorReader();
 try{
  expect(reader.read().category?.id).toBe('9');
  document.body.insertAdjacentHTML('beforeend',category());await Promise.resolve();
  document.querySelector('[class*=layer_content_set_publish]')!.remove();await Promise.resolve();
  expect(reader.read().category?.id).toBe('13');
  document.body.insertAdjacentHTML('beforeend',category('9'));await Promise.resolve();
  document.querySelector('[class*=layer_content_set_publish]')!.remove();await Promise.resolve();
  expect(reader.read().category?.id).toBe('9');
 }finally{reader.dispose();}
});
