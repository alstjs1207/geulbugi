import type { Database } from '../core/types';
import { defaultDatabase } from '../core/defaults';
import { validateSettings,validatePreset,hydrateDatabase } from '../core/backup';
import { mergeDatabase } from '../core/merge-database';
import {migrateDefaultColors} from '../core/naver-format-options';
import { normalizeBlog } from '../core/security';
import {addBlog,selectBlog,removeBlog,registeredBlogs,normalizeBlogRegistration} from '../core/blog-profiles';
export const STORAGE_KEY='naver-blog-helper:v1';
export const LINEBREAK_DEFAULT_MIGRATION_KEY='geulbugi:linebreak-default-20:v1';
export const isExtension=()=>typeof chrome!=='undefined'&&!!chrome.runtime?.id;
export async function loadDatabase():Promise<Database>{
 const raw=isExtension()?(await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY]:JSON.parse(localStorage.getItem(STORAGE_KEY)??'null');
 return raw?hydrateDatabase(raw):defaultDatabase();
}
// A command needs current settings/presets, not validation of every saved post.
// Read storage on every invocation so edits in other panels take effect at once.
export async function loadShortcutConfiguration():Promise<Pick<Database,'settings'|'presets'>>{
 const raw=isExtension()?(await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY]:JSON.parse(localStorage.getItem(STORAGE_KEY)??'null');
 if(!raw)return defaultDatabase();
 if(raw.schemaVersion!==1)throw new Error('지원하지 않는 저장 자료 버전이에요. 백업을 확인해 주세요.');
 return {settings:validateSettings(raw.settings),presets:raw.presets.map(validatePreset).map(migrateDefaultColors)};
}
async function writeDatabase(db:Database,linebreakMigrationComplete=false):Promise<void>{
 const raw=JSON.stringify(db);
 if(new TextEncoder().encode(raw).length>8*1024*1024)throw new Error('저장 자료가 커졌어요. 백업 후 오래된 발췌를 정리해 주세요.');
 if(isExtension())await chrome.storage.local.set({[STORAGE_KEY]:db,...(linebreakMigrationComplete?{[LINEBREAK_DEFAULT_MIGRATION_KEY]:true}:{})});
 else{localStorage.setItem(STORAGE_KEY,raw);if(linebreakMigrationComplete)localStorage.setItem(LINEBREAK_DEFAULT_MIGRATION_KEY,'true');}
}
export async function saveDatabase(next:Database,base?:Database):Promise<void>{
 if(isExtension()&&base){
  const response=await chrome.runtime.sendMessage({type:'STORE_DATABASE_DIFF',base,next});
  if(!response?.ok)throw new Error(response?.error??'설정을 저장하지 못했어요.');
 }else await writeDatabase(next);
}
let writes:Promise<unknown>=Promise.resolve();
// Run once on extension install/update, in the same queue as panel writes.
// A later deliberate choice of 32 characters must remain possible.
export function migrateLinebreakDefault():Promise<void>{
 const task=writes.then(async()=>{
  const extension=isExtension();
  const stored=extension?await chrome.storage.local.get([STORAGE_KEY,LINEBREAK_DEFAULT_MIGRATION_KEY]):null;
  const done=extension?stored![LINEBREAK_DEFAULT_MIGRATION_KEY]===true:localStorage.getItem(LINEBREAK_DEFAULT_MIGRATION_KEY)==='true';
  if(done)return;
  const raw=extension?stored![STORAGE_KEY]:JSON.parse(localStorage.getItem(STORAGE_KEY)??'null');
  if(raw){
   const db=hydrateDatabase(raw);
   if(db.settings.rules.longLength===32){
    // Preserve all other saved fields, including data from earlier versions.
    await writeDatabase({...raw,settings:{...raw.settings,rules:{...raw.settings.rules,longLength:20}}},true);
    return;
   }
  }
  if(extension)await chrome.storage.local.set({[LINEBREAK_DEFAULT_MIGRATION_KEY]:true});
  else localStorage.setItem(LINEBREAK_DEFAULT_MIGRATION_KEY,'true');
 });
 writes=task.catch(()=>{});return task;
}
export function commitDatabaseDiff(base:Database,next:Database):Promise<Database>{
 const task=writes.then(async()=>{const current=await loadDatabase(),merged=mergeDatabase(current,hydrateDatabase(base),hydrateDatabase(next));await writeDatabase(merged);return merged;});
 writes=task.catch(()=>{});return task;
}

// Confirm the stored value before the settings dialog reports success.
export async function saveBlogAddress(input:string,persist:(update:(current:Database)=>Database)=>Promise<void>):Promise<string>{
 const normalized=normalizeBlogRegistration(input);
 await persist(current=>({...current,settings:addBlog(current.settings,normalized)}));
 const stored=await loadDatabase();
 if(stored.settings.blogUrl!==normalized)throw new Error('저장된 주소를 확인하지 못했어요. 설정을 다시 열고 확인해 주세요.');
 return stored.settings.blogUrl;
}

export async function selectBlogAddress(input:string,persist:(update:(current:Database)=>Database)=>Promise<void>):Promise<void>{
 const normalized=normalizeBlog(input);
 await persist(current=>({...current,settings:selectBlog(current.settings,normalized)}));
 if((await loadDatabase()).settings.blogUrl!==normalized)throw new Error('블로그 전환을 저장하지 못했어요. 다시 시도해 주세요.');
}

export async function removeBlogAddress(input:string,persist:(update:(current:Database)=>Database)=>Promise<void>):Promise<void>{
 const normalized=normalizeBlog(input);
 await persist(current=>({...current,settings:removeBlog(current.settings,normalized)}));
 if(registeredBlogs((await loadDatabase()).settings).includes(normalized))throw new Error('블로그 등록 삭제를 확인하지 못했어요. 다시 시도해 주세요.');
}
