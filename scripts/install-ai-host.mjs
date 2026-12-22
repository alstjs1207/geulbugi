import {mkdir,writeFile,copyFile,chmod,readFile} from 'node:fs/promises';
import {homedir,platform} from 'node:os';
import {join,dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {HOST_NAME} from '../native/protocol.mjs';
const args=process.argv.slice(2),argument=name=>{const at=args.indexOf(name);return at<0?undefined:args[at+1];};
const extensionId=argument('--extension-id');
if(!extensionId||!/^[a-p]{32}$/.test(extensionId))throw new Error('chrome://extensions에서 확인한 확장 ID로 실행하세요: npm run ai:install -- --extension-id <32자리 ID>');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),directory=join(homedir(),'.geulbugi','host');
const os=platform();
const lookup=name=>spawnSync(os==='win32'?'where.exe':'which',[name],{encoding:'utf8'}).stdout?.trim().split(/\r?\n/)[0];
const codex=argument('--codex')??lookup('codex'),claude=argument('--claude')??lookup('claude');
if(!codex&&!claude)throw new Error('사용할 공식 Codex CLI 또는 Claude Code를 설치한 뒤 다시 실행하세요.');
for(const binary of [codex,claude].filter(Boolean))if(/[\r\n\0]/.test(binary))throw new Error('프로그램 경로를 확인해 주세요.');
const launcher=join(directory,os==='win32'?'geulbugi.cmd':'geulbugi');
const registration=os==='darwin'?join(homedir(),'Library','Application Support','Google','Chrome','NativeMessagingHosts',HOST_NAME+'.json'):os==='win32'?join(directory,HOST_NAME+'.json'):join(homedir(),'.config','google-chrome','NativeMessagingHosts',HOST_NAME+'.json');
const manifest={name:HOST_NAME,description:'Geulbugi official AI CLI connection',path:launcher,type:'stdio',allowed_origins:[`chrome-extension://${extensionId}/`]};
if(args.includes('--dry-run')){console.log(JSON.stringify({directory,registration,manifest,codex,claude,isolatedCodexHome:join(homedir(),'.geulbugi','codex'),isolatedClaudeHome:join(homedir(),'.geulbugi','claude')},null,2));process.exit();}
await mkdir(directory,{recursive:true,mode:0o700});await mkdir(dirname(registration),{recursive:true});
// Refuse to overwrite another application's registration.
try{const current=JSON.parse(await readFile(registration,'utf8'));if(current.name!==HOST_NAME||current.path!==launcher)throw new Error('기존 네이티브 연결 등록을 확인해 주세요.');}catch(e){if(e.code!=='ENOENT')throw e;}
for(const name of ['host.mjs','protocol.mjs','claude.mjs'])await copyFile(join(root,'native',name),join(directory,name));
const quote=s=>"'"+s.replace(/'/g,"'\\''")+"'";
const script=os==='win32'?`@echo off\r\nset "GEULBUGI_EXTENSION_ID=${extensionId}"\r\nset "GEULBUGI_CODEX_BIN=${codex??'codex'}"\r\nset "GEULBUGI_CLAUDE_BIN=${claude??'claude'}"\r\n"${process.execPath}" "${join(directory,'host.mjs')}" %*\r\n`:`#!/bin/sh\nexport GEULBUGI_EXTENSION_ID=${quote(extensionId)}\nexport GEULBUGI_CODEX_BIN=${quote(codex??'codex')}\nexport GEULBUGI_CLAUDE_BIN=${quote(claude??'claude')}\nexec ${quote(process.execPath)} ${quote(join(directory,'host.mjs'))} "$@"\n`;
await writeFile(launcher,script,{mode:0o700});if(os!=='win32')await chmod(launcher,0o700);
await writeFile(registration,JSON.stringify(manifest,null,2),{mode:0o600});
if(os==='win32'){const r=spawnSync('reg.exe',['add',`HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\${HOST_NAME}`,'/ve','/t','REG_SZ','/d',registration,'/f'],{encoding:'utf8'});if(r.status!==0)throw new Error('Chrome 네이티브 연결 레지스트리 등록에 실패했어요.');}
console.log('글부기 AI 연결 프로그램을 등록했어요. 확장 프로그램을 새로고침한 뒤 설정 → AI 글쓰기에서 사용할 AI를 연결하세요.');
console.log(registration);
