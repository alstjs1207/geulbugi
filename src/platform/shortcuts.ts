import {isExtension} from './storage';

export async function readShortcutKeys():Promise<Record<string,string>|null>{
 if(!isExtension())return null;
 const commands=await chrome.commands.getAll(),keys:Record<string,string>={};
 for(const command of commands){
  const slot=command.name?.match(/^apply-preset-([1-8])$/)?.[1];
  if(slot)keys[slot]=command.shortcut??'';
 }
 return keys;
}
