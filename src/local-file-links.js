import React,{useRef,useState} from 'react';

// Common file extensions for bare filenames without a directory separator so
// dotted identifiers (`session.naming.backfill`, `obj.method`, `v1.2.3`) do not
// turn into broken Canvas file links while `run.py:42` and `README.md` still do.
const BARE_FILE_EXTENSIONS=new Set([
 'md','mdx','txt','rst','adoc','pdf','csv','tsv','svg','png','jpg','jpeg','gif','webp',
 'py','pyi','js','mjs','cjs','jsx','ts','tsx','json','jsonl','yaml','yml','toml','ini','cfg','conf','env','lock',
 'html','htm','css','scss','sass','less','xml','sql','graphql','gql','proto','dot','mmd',
 'sh','bash','zsh','fish','ps1','bat','cmd',
 'rs','go','java','kt','kts','swift','c','h','cc','cpp','cxx','hpp','cs','rb','php','lua','r','ex','exs','zig','tf','hcl',
 'dockerfile','makefile',
]);
const BARE_COMPOUND_RE=/\.(?:test|spec|d|config|module|min|stories|story|e2e|integration|unit|dev|prod|local|example|sample)\.[a-z][a-z\d]{0,10}$/i;

// Recognition is deliberately narrower than URL recognition. The server owns
// workspace, symlink, existence and preview-size checks on an explicit click.
export function localFilePath(value){
 if(typeof value!=='string'||!value||value.length>4000||/[\x00-\x1f\x7f]/.test(value)||value.startsWith('#')||value.startsWith('//'))return null;
 let path=value.replace(/:\d+(?::\d+)?$/,'');
 if(/^file:/i.test(path)){
  try{const url=new URL(path);if(url.hostname&&url.hostname!=='localhost'||url.username||url.password)return null;path=url.pathname}catch{return null}
 }else if(/^[a-z][a-z\d+.-]*:/i.test(path))return null;
 path=path.split(/[?#]/,1)[0];
 try{path=decodeURIComponent(path)}catch{return null}
 if(/[\x00-\x1f\x7f\\]/.test(path)||path.startsWith('//')||/^www\./i.test(path)||/^[a-z][a-z\d+.-]*:/i.test(path))return null;
 path=path.replace(/:\d+(?::\d+)?$/,'');
 const extMatch=/[^/]\.([a-z\d_-]{1,20})$/i.exec(path);
 if(!extMatch||!/[a-z]/i.test(extMatch[1]))return null;
 if(!path.includes('/')){
  const ext=extMatch[1].toLowerCase();
  if(!BARE_FILE_EXTENSIONS.has(ext))return null;
  const dotCount=(path.match(/\./g)||[]).length;
  if(dotCount>1&&!BARE_COMPOUND_RE.test(path))return null;
 }
 return path;
}

export function LocalFileLink({path,context,children}){
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),pending=useRef(false);
 async function open(){
  if(pending.current)return;pending.current=true;setBusy(true);setNotice('');
  try{
   const response=await context.act('canvas.openFile',{sessionId:context.sessionId,workspace:context.workspace,path});
   if(response?.result?.status!=='opened')setNotice(response?.result?.message||'This file could not be opened.');
  }catch{setNotice('This file could not be opened.')}
  finally{pending.current=false;setBusy(false)}
 }
 return React.createElement('span',{className:'a-file-reference'},
  React.createElement('button',{type:'button',className:'a-link',disabled:busy,'data-action':'canvas.openFile',title:'Open in Canvas: '+path,onClick:open},children),
  notice&&React.createElement('span',{role:'status',className:'a-caption'},' '+notice));
}

export function remarkLocalFiles(){
 return tree=>{
  let remaining=100;
  function visit(node){
   if(!node.children||['link','image','code','html'].includes(node.type))return;
   node.children=node.children.flatMap(child=>{
    if(!remaining)return [child];
    if(child.type==='inlineCode'){
     const path=localFilePath(child.value);
     if(path){remaining--;return [{type:'link',url:path,children:[child]}]}
    }
    if(child.type==='text'){
     const parts=[];let end=0;
     const pattern=/(?<![\w:/%@])(?:\.{1,2}\/|\/)?(?:[\p{L}\p{N}_.@+-]+\/)+[\p{L}\p{N}_.@+-]+(?::\d+(?::\d+)?)?/gu;
     for(const match of child.value.matchAll(pattern)){
      const raw=match[0].replace(/[.,;!]+$/,'');
      if(!remaining||!localFilePath(raw))continue;
      if(match.index>end)parts.push({type:'text',value:child.value.slice(end,match.index)});
      parts.push({type:'link',url:raw,children:[{type:'text',value:raw}]});
      end=match.index+raw.length;remaining--;
     }
     if(end){if(end<child.value.length)parts.push({type:'text',value:child.value.slice(end)});return parts}
    }
    visit(child);return [child];
   });
  }
  visit(tree);
 };
}
