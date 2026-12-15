import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {defaultDatabase} from '../src/core/defaults';
import {demoPosts} from '../src/platform/demo';
import {commitDatabaseDiff,loadDatabase,migrateLinebreakDefault,STORAGE_KEY,LINEBREAK_DEFAULT_MIGRATION_KEY} from '../src/platform/storage';

let records:Record<string,unknown>,set:ReturnType<typeof vi.fn>;
beforeEach(()=>{
 records={};
 set=vi.fn(async(value:Record<string,unknown>)=>{Object.assign(records,structuredClone(value));});
 vi.stubGlobal('chrome',{runtime:{id:'test'},storage:{local:{get:vi.fn(async()=>structuredClone(records)),set}}});
});
afterEach(()=>vi.unstubAllGlobals());

it('persists an existing 32-character setting as 20 and preserves every other saved field',async()=>{
 const saved={...defaultDatabase(),legacyMetadata:{keep:true}};saved.settings.rules.longLength=32;saved.settings.rules.scope='body';saved.posts=demoPosts;
 records[STORAGE_KEY]=structuredClone(saved);
 await migrateLinebreakDefault();
 expect(records[STORAGE_KEY]).toEqual({...saved,settings:{...saved.settings,rules:{...saved.settings.rules,longLength:20}}});
 expect(set).toHaveBeenCalledExactlyOnceWith({[STORAGE_KEY]:records[STORAGE_KEY],[LINEBREAK_DEFAULT_MIGRATION_KEY]:true});
 expect((await loadDatabase()).settings.rules.longLength).toBe(20);
});

for(const length of [20,24,40])it(`preserves an existing custom length of ${length}`,async()=>{
 const saved=defaultDatabase();saved.settings.rules.longLength=length;records[STORAGE_KEY]=structuredClone(saved);
 await migrateLinebreakDefault();expect(records[STORAGE_KEY]).toEqual(saved);expect(records[LINEBREAK_DEFAULT_MIGRATION_KEY]).toBe(true);
});

it('runs once and preserves a later deliberate choice of 32 through a queued panel save',async()=>{
 const saved=defaultDatabase();saved.settings.rules.longLength=32;records[STORAGE_KEY]=saved;
 await migrateLinebreakDefault();
 const base=await loadDatabase(),next=structuredClone(base);next.settings.rules.longLength=32;
 await commitDatabaseDiff(base,next);const writes=set.mock.calls.length;
 await migrateLinebreakDefault();expect((await loadDatabase()).settings.rules.longLength).toBe(32);expect(set).toHaveBeenCalledTimes(writes);
});

it('does not mark a failed migration complete and permits retry without losing saved data',async()=>{
 const saved=defaultDatabase();saved.settings.rules.longLength=32;records[STORAGE_KEY]=structuredClone(saved);
 set.mockRejectedValueOnce(new Error('storage unavailable'));
 await expect(migrateLinebreakDefault()).rejects.toThrow('storage unavailable');
 expect(records[STORAGE_KEY]).toEqual(saved);expect(records[LINEBREAK_DEFAULT_MIGRATION_KEY]).toBeUndefined();
 await migrateLinebreakDefault();expect((await loadDatabase()).settings.rules.longLength).toBe(20);
});

it('starts a fresh installation at 20 without creating a replacement database',async()=>{
 await migrateLinebreakDefault();expect(records[STORAGE_KEY]).toBeUndefined();expect((await loadDatabase()).settings.rules.longLength).toBe(20);
});
