import {DEFAULT_AI_SETTINGS} from './ai-writing';
import type { Database } from './types';
import { hydrateDatabase } from './backup';
import { upsertPosts } from './security';
import {DEFAULT_SCHEDULE} from './schedule';
import {registeredBlogs} from './blog-profiles';
const equal=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
function mergeItems<T>(current:T[],base:T[],next:T[],key:(item:T)=>string):T[]{
 const before=new Map(base.map(item=>[key(item),item])),after=new Map(next.map(item=>[key(item),item]));
 const removed=new Set([...before.keys()].filter(id=>!after.has(id)));
 const changed=new Map([...after].filter(([id,item])=>!equal(item,before.get(id))));
 return [...current.filter(item=>!removed.has(key(item))).map(item=>{const id=key(item),replacement=changed.get(id);changed.delete(id);return replacement??item;}),...changed.values()];
}
// Merge only the fields changed by a writer. Background serializes extension writes.
export function mergeDatabase(current:Database,base:Database,next:Database):Database{
 const settings=structuredClone(current.settings);
 if(!equal(registeredBlogs(base.settings),registeredBlogs(next.settings))||base.settings.blogUrl!==next.settings.blogUrl){
  settings.blogUrls=mergeItems(registeredBlogs(current.settings),registeredBlogs(base.settings),registeredBlogs(next.settings),url=>url);
  if(base.settings.blogUrl!==next.settings.blogUrl){
   if(next.settings.blogUrl&&!settings.blogUrls.includes(next.settings.blogUrl))throw new Error('선택한 블로그가 삭제되었어요. 등록 목록을 다시 확인해 주세요.');
   settings.blogUrl=next.settings.blogUrl;
  }
  if(!settings.blogUrls.includes(settings.blogUrl))settings.blogUrl=settings.blogUrls[0]??'';
 }
 for(const key of Object.keys(next.settings.rules) as (keyof Database['settings']['rules'])[])
  if(!equal(base.settings.rules[key],next.settings.rules[key]))Object.assign(settings.rules,{[key]:next.settings.rules[key]});
 const shortcutKeys=new Set([...Object.keys(base.settings.shortcutPresets),...Object.keys(next.settings.shortcutPresets)]);
 for(const key of shortcutKeys)if(base.settings.shortcutPresets[key]!==next.settings.shortcutPresets[key]){
  if(next.settings.shortcutPresets[key]===undefined)delete settings.shortcutPresets[key];else settings.shortcutPresets[key]=next.settings.shortcutPresets[key];
 }
 if(!equal(base.settings.schedule,next.settings.schedule)){
  if(!next.settings.schedule)delete settings.schedule;
  else{
   const currentSchedule=settings.schedule??DEFAULT_SCHEDULE,baseSchedule=base.settings.schedule??DEFAULT_SCHEDULE;
   settings.schedule={...currentSchedule,
    ...(!equal(baseSchedule.defaultTime,next.settings.schedule.defaultTime)?{defaultTime:next.settings.schedule.defaultTime}:{}),
    ...(!equal(baseSchedule.times,next.settings.schedule.times)?{times:next.settings.schedule.times}:{})};
  }
 }
 if(!equal(base.settings.ai,next.settings.ai)){
  if(!next.settings.ai)delete settings.ai;
  else{
   const currentAi=settings.ai??DEFAULT_AI_SETTINGS(),baseAi=base.settings.ai??DEFAULT_AI_SETTINGS();
   settings.ai={...currentAi,styles:{...currentAi.styles}};
   for(const key of ['provider','promptMode','customPrompt','answers'] as const)if(!equal(baseAi[key],next.settings.ai[key]))Object.assign(settings.ai,{[key]:next.settings.ai[key]});
   for(const key of new Set([...Object.keys(baseAi.styles),...Object.keys(next.settings.ai.styles)]))if(!equal(baseAi.styles[key],next.settings.ai.styles[key])){
    if(next.settings.ai.styles[key])settings.ai.styles[key]=next.settings.ai.styles[key];else delete settings.ai.styles[key];
   }
  }
 }
 const posts=mergeItems(current.posts,base.posts,next.posts,p=>p.url);
 const result:Database={schemaVersion:1,settings,presets:mergeItems(current.presets,base.presets,next.presets,p=>p.id),posts:upsertPosts([],posts).posts};
 return hydrateDatabase(result);
}
