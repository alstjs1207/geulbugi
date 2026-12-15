import {describe,it,expect} from 'vitest';
import {defaultDatabase} from '../src/core/defaults';
import {addBlog,removeBlog,selectBlog,registeredBlogs} from '../src/core/blog-profiles';
import {exportBackup,parseBackup,importBackup,hydrateDatabase,validateSettings} from '../src/core/backup';
import {mergeDatabase} from '../src/core/merge-database';

const a='https://blog.naver.com/blog_a',b='https://blog.naver.com/blog_b',c='https://blog.naver.com/blog_c',d='https://blog.naver.com/blog_d',e='https://blog.naver.com/blog_e',f='https://blog.naver.com/blog_f';
const profile=(...urls:string[])=>urls.reduce((settings,url)=>addBlog(settings,url),defaultDatabase().settings);
const post=(url:string)=>({blogId:url.split('/').at(-1)!,postId:'123',url:url+'/123',title:'보존할 글',tags:[],excerpt:'발췌',publishedAt:'2026-11-14',collectedAt:'2026-11-14T00:00:00.000Z'});

describe('up to five blog profiles',()=>{
 it('keeps legacy single-blog settings and posts accessible without a destructive migration',()=>{
  const db=defaultDatabase();db.settings.blogUrl=a;db.posts=[post(a)];
  const loaded=hydrateDatabase(JSON.parse(JSON.stringify(db)));
  expect(registeredBlogs(loaded.settings)).toEqual([a]);expect(loaded.posts).toEqual(db.posts);
  expect(addBlog(loaded.settings,b)).toMatchObject({blogUrl:b,blogUrls:[a,b]});
 });
 it('adds five normalized addresses, selects an existing one without duplication, and rejects a sixth',()=>{
  const settings=profile(a,b,c,d,e),before=structuredClone(settings);
  expect(settings).toMatchObject({blogUrl:e,blogUrls:[a,b,c,d,e]});
  expect(addBlog(settings,'https://m.blog.naver.com/BLOG_A?tracking=test')).toMatchObject({blogUrl:a,blogUrls:[a,b,c,d,e]});
  expect(()=>addBlog(settings,f)).toThrow('최대 5개');expect(settings).toEqual(before);
  expect(()=>selectBlog(settings,f)).toThrow('등록한 블로그');
 });
 it('normalizes short IDs and full URLs to the same profile without duplicates',()=>{
  const settings=profile('  BLOG_A  ',b,'blog_c');
  expect(settings).toMatchObject({blogUrl:c,blogUrls:[a,b,c]});
  expect(addBlog(settings,'blog_a')).toMatchObject({blogUrl:a,blogUrls:[a,b,c]});
  expect(addBlog(profile(a,b,c,d,e),'BLOG_E').blogUrls).toEqual([a,b,c,d,e]);
 });
 it.each(['',' ', 'a', 'a'.repeat(61), '블로그 이름', 'blog a', 'evil.test/blog_a', 'http://blog.naver.com/blog_a', 'https://blog.naver.com.evil.test/blog_a', 'https://user@blog.naver.com/blog_a', 'https://blog.naver.com:8443/blog_a'])('rejects invalid registration input: %j',input=>{
  expect(()=>addBlog(defaultDatabase().settings,input)).toThrow();
 });
 it('keeps shared rules and shortcuts when selecting and removing profiles, including the last one',()=>{
  const settings=selectBlog(profile(a,b,c),b);
  const removed=removeBlog(settings,b);expect(removed).toMatchObject({blogUrl:a,blogUrls:[a,c],rules:settings.rules,shortcutPresets:settings.shortcutPresets});
  expect(removeBlog(removed,c).blogUrl).toBe(a);
  expect(removeBlog(removeBlog(removed,c),a)).toMatchObject({blogUrl:'',blogUrls:[]});
 });
 it.each([[a,b,c,d,e,f],[a,'https://m.blog.naver.com/blog_a'],[''],['https://evil.test/blog_a'],'not-an-array'])('rejects invalid persisted profile lists: %j',blogUrls=>{
  expect(()=>validateSettings({...defaultDatabase().settings,blogUrl:a,blogUrls})).toThrow();
 });
 it('rejects an unregistered active address and selects the first address if no active one was saved',()=>{
  expect(()=>validateSettings({...profile(a,b),blogUrl:d})).toThrow('등록 목록');
  expect(validateSettings({...profile(a,b),blogUrl:''}).blogUrl).toBe(a);
 });
});

describe('profile backup and concurrent writes',()=>{
 it('round-trips all five blogs and their selected address, presets and posts',()=>{
  const db=defaultDatabase();db.settings=selectBlog(profile(a,b,c,d,e),b);db.posts=[a,b,c,d,e].map(post);
  const backup=parseBackup(JSON.stringify(exportBackup(db,{presets:true,rules:true,posts:true})));
  const restored=importBackup(defaultDatabase(),backup,true);
  expect(restored.settings).toEqual(db.settings);expect(restored.presets).toEqual(db.presets);expect(new Set(restored.posts.map(p=>p.url))).toEqual(new Set(db.posts.map(p=>p.url)));
 });
 it('keeps archived posts when a removed profile is exported and fully restored',()=>{
  const db=defaultDatabase();db.settings=removeBlog(profile(a,b),b);db.posts=[post(a),post(b)];
  const restored=importBackup(defaultDatabase(),parseBackup(JSON.stringify(exportBackup(db,{presets:true,rules:true,posts:true}))),true);
  expect(restored.settings).toEqual(db.settings);expect(restored.posts).toHaveLength(2);
  expect(registeredBlogs(addBlog(restored.settings,b))).toEqual([a,b]);
 });
 it('scopes posts-only imports to all registered blogs while rejecting a foreign blog',()=>{
  const db=defaultDatabase();db.settings=profile(a,b);
  const backup={format:'naver-blog-helper' as const,version:1 as const,exportedAt:'',posts:[post(a),post(b)]};
  expect(importBackup(db,backup,false).posts).toHaveLength(2);
  expect(()=>importBackup(db,{...backup,posts:[post(c)]},false)).toThrow('등록한 내 블로그');
 });
 it('merges independent registrations and preserves another settings field',()=>{
  const base=defaultDatabase();base.settings=profile(a);
  const first=structuredClone(base),second=structuredClone(base),rules=structuredClone(base);
  first.settings=addBlog(first.settings,b);second.settings=addBlog(second.settings,c);rules.settings.rules.longLength=45;
  const merged=mergeDatabase(mergeDatabase(mergeDatabase(base,base,first),base,second),base,rules);
  expect(merged.settings).toMatchObject({blogUrl:c,blogUrls:[a,b,c],rules:{longLength:45}});
 });
 it('rejects an overflowing concurrent registration without discarding an existing address',()=>{
  const base=defaultDatabase();base.settings=profile(a,b,c,d);
  const first=structuredClone(base),second=structuredClone(base);first.settings=addBlog(first.settings,e);second.settings=addBlog(second.settings,f);
  const current=mergeDatabase(base,base,first);
  expect(()=>mergeDatabase(current,base,second)).toThrow('최대 5개');expect(current.settings.blogUrls).toEqual([a,b,c,d,e]);
 });
 it('does not resurrect a removed address when a stale panel selects it',()=>{
  const base=defaultDatabase();base.settings=selectBlog(profile(a,b),a);
  const removed=structuredClone(base),selected=structuredClone(base);removed.settings=removeBlog(removed.settings,b);selected.settings=selectBlog(selected.settings,b);
  expect(()=>mergeDatabase(mergeDatabase(base,base,removed),base,selected)).toThrow('삭제되었어요');
 });
});
