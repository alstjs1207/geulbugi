import {execFileSync} from 'node:child_process';
import {readFile,readdir} from 'node:fs/promises';
import {resolve,relative} from 'node:path';
import {pathToFileURL} from 'node:url';

export async function verifyArchive(archive,directory='dist'){
 const root=resolve(directory);
 async function walk(path){
  const entries=await readdir(path,{withFileTypes:true});
  return (await Promise.all(entries.map(entry=>entry.isDirectory()?walk(resolve(path,entry.name)):entry.isFile()&&entry.name!=='.DS_Store'?[resolve(path,entry.name)]:[]))).flat();
 }
 const files=(await walk(root)).map(file=>relative(root,file).replaceAll('\\','/')).sort();
 const entries=execFileSync('unzip',['-Z1',resolve(archive)],{encoding:'utf8',maxBuffer:1024*1024}).trim().split('\n').filter(name=>name&&!name.endsWith('/')).sort();
 if(JSON.stringify(entries)!==JSON.stringify(files))throw new Error('Install ZIP file list differs from dist. Rebuild and package again.');
 for(const file of files){
  const packed=execFileSync('unzip',['-p',resolve(archive),file],{maxBuffer:32*1024*1024});
  if(!packed.equals(await readFile(resolve(root,file))))throw new Error('Install ZIP content differs from dist: '+file);
 }
 const manifest=JSON.parse(await readFile(resolve(root,'manifest.json'),'utf8'));
 return {version:manifest.version,identicalFiles:files.length};
}

if(import.meta.url===pathToFileURL(resolve(process.argv[1]??'')).href){
 const manifest=JSON.parse(await readFile('dist/manifest.json','utf8'));
 console.log(JSON.stringify(await verifyArchive(process.argv[2]??`artifacts/geulbugi-${manifest.version}.zip`),null,2));
}
