import {isExtension} from './storage';
import {validateAiInput,type AiInput} from '../core/ai-writing';
const KEY='geulbugi:ai-inputs:v1',WEEK=7*24*60*60*1000;
let queue:Promise<void>=Promise.resolve();
export type SavedAiInput={input:AiInput;updatedAt:number};
async function read():Promise<Record<string,SavedAiInput>>{try{const values=isExtension()?(await chrome.storage.local.get(KEY))[KEY]:JSON.parse(localStorage.getItem(KEY)??'{}');const result:Record<string,SavedAiInput>={};for(const [key,value] of Object.entries(values??{}) as [string,SavedAiInput][]){try{if(/^[a-f0-9]{1,20}$/.test(key)&&value.updatedAt>Date.now()-WEEK)result[key]={input:validateAiInput(value.input),updatedAt:value.updatedAt};}catch{}}return result;}catch{return {};}}
export async function loadAiInput(documentId:string):Promise<AiInput|undefined>{await queue.catch(()=>{});return (await read())[documentId]?.input;}
export function saveAiInput(documentId:string,input:AiInput):Promise<void>{const safe=validateAiInput(input);const task=queue.catch(()=>{}).then(async()=>{const values=await read();values[documentId]={input:safe,updatedAt:Date.now()};const limited=Object.fromEntries(Object.entries(values).sort((a,b)=>b[1].updatedAt-a[1].updatedAt).slice(0,10));if(isExtension())await chrome.storage.local.set({[KEY]:limited});else localStorage.setItem(KEY,JSON.stringify(limited));});queue=task;return task;}
export async function clearAiInputs():Promise<void>{await queue.catch(()=>{});if(isExtension())await chrome.storage.local.remove(KEY);else localStorage.removeItem(KEY);}
