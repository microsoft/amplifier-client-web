// Frozen PUB.11/.12: literal complete publishing registry, no service effects.
import test from 'node:test';import assert from 'node:assert/strict';import React,{act} from 'react';import {create} from 'react-test-renderer';import {createServer} from 'vite';import {writeFile,mkdir,readFile} from 'node:fs/promises';import {createHash} from 'node:crypto';
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});const {PublishingSettings}=await vite.ssrLoadModule('/src/publishing.jsx');globalThis.IS_REACT_ACT_ENVIRONMENT=true;const cases=[];const text=node=>typeof node==='string'?node:(node?.children||[]).map(text).join('');const button=(root,label)=>root.root.findAllByType('button').find(n=>text(n)===label);const field=async(root,id,value)=>act(async()=>root.root.findByProps({id}).props.onChange({target:{value}}));const mount=async(session,fn)=>{let root;await act(async()=>{root=create(React.createElement(PublishingSettings,{session,act:fn}))});return root};const close=root=>act(async()=>root.unmount());
function peer({empty=false,refuse=false,link='https://example.invalid/synthetic'}={}){const calls=[],registry={targets:[],selectedTargetId:'loopback'},site={id:'local-site',revision:1,status:'running',releaseId:'release',previousReleaseId:'old',url:link,accessPolicy:'loopback-only'},release={id:'release',siteId:'local-site',createdAt:'synthetic-date',manifestDigest:'a'.repeat(64),files:[{path:'index.html',size:8,sha256:'b'.repeat(64)}],totalBytes:8,previewStatus:'running',previewUrl:link,review:{note:'Synthetic only'}};const data={sites:empty?[]:[site],releases:empty?[]:[release],receipts:[],target:{accessPolicy:'loopback-only'}};return {calls,registry,data,act:async(action,args)=>{calls.push({action,args});if(refuse)throw Error('Synthetic publishing read refused');if(action==='publishing.target.list')return {accepted:true,result:structuredClone(registry)};if(action==='publishing.list')return {accepted:true,result:structuredClone(data)};return {accepted:false,error:'Fixture refuses all lifecycle effects'}}};}

test('PUB.11 null conversation, empty registry/sites and initial read refusal are explicit no-effect states',async()=>{
 let p=peer({empty:true}),root=await mount(null,p.act);try{assert.match(text(root.root),/Choose a conversation/);assert.equal(p.calls.length,0)}finally{await close(root)}
 root=await mount({id:'empty'},p.act);try{assert.match(text(root.root),/No sites yet/);assert.equal(root.root.findAllByProps({'aria-label':'Site status'}).length,0);assert.deepEqual(p.calls.map(r=>r.action),['publishing.target.list','publishing.list']);assert.ok(root.root.findByProps({'aria-label':'Publishing targets'}))}finally{await close(root)}
 p=peer({refuse:true});root=await mount({id:'refuse'},p.act);try{assert.match(text(root.root.findByProps({role:'alert'})),/read refused/);assert.equal(p.calls.length,1);assert.equal(root.root.findAllByProps({'aria-label':'Site status'}).length,0)}finally{await close(root)}
 cases.push({id:'PUB.11-state',status:'PASS',options:['no-session-zero-reads','no-targets-sites','read-refused-distinct'],tier:'PRODUCTION_COMPONENT_CONTROLLED_COMPLETE_RECEIPTS'});
});

test('PUB.11 initial pending is coalesced, form draft survives refused explicit read',async()=>{
 let resolve;const held=new Promise(r=>resolve=r),p=peer();let first=true;const actPeer=async(action,args)=>{if(first){first=false;p.calls.push({action,args});return held}return p.act(action,args)};let root;try{
 root=await mount({id:'pending'},actPeer);assert.equal(button(root,'Inspect publishing').props.disabled,true);assert.doesNotMatch(text(root.root),/No sites yet/);assert.equal(root.root.findAllByProps({role:'alert'}).length,0);await act(async()=>button(root,'Inspect publishing').props.onClick());await act(async()=>button(root,'Inspect publishing').props.onClick());assert.equal(p.calls.length,1);
 await act(async()=>{resolve({accepted:true,result:{targets:[{id:'loopback',kind:'loopback',label:'Synthetic'}],selectedTargetId:'loopback'}});await Promise.resolve()});
  await field(root,'publishing-site','draft-site');await field(root,'publishing-source','unfinished-output');assert.equal(root.root.findByProps({id:'publishing-source'}).props.value,'unfinished-output');
  const before=p.calls.length;let refuse=true;
  await act(async()=>root.update(React.createElement(PublishingSettings,{session:{id:'pending'},act:async(action,args)=>{if(refuse){p.calls.push({action,args});throw Error('Synthetic subsequent read refused')}return p.act(action,args)}})));
  await act(async()=>button(root,'Inspect publishing').props.onClick());
  assert.match(text(root.root.findByProps({role:'alert'})),/subsequent read refused/);
  assert.equal(p.calls.length,before+1);
  assert.equal(root.root.findByProps({id:'publishing-site'}).props.value,'draft-site');
  assert.equal(root.root.findByProps({id:'publishing-source'}).props.value,'unfinished-output');
  assert.ok(p.calls.every(row=>['publishing.target.list','publishing.list'].includes(row.action)));
 }finally{resolve({accepted:true,result:{targets:[],selectedTargetId:'loopback'}});if(root)await close(root)}
 cases.push({id:'PUB.11-flight',status:'PASS',options:['held-read-disables','capturedduplicate-read-no-new-flight','draft-in-memory'],tier:'PRODUCTION_COMPONENT_DELAYED_VALID_RECEIPT'});
});

test('PUB.11 untrusted non-HTTP links never become open-preview/site hrefs',async()=>{
 for(const url of ['javascript:alert(1)','data:text/html,private','file:///synthetic','not a url']){
  const p=peer({link:url});p.registry.targets=[{id:'loopback',kind:'loopback',label:'Synthetic'}];const root=await mount({id:'links-'+url},p.act);
  try{await field(root,'publishing-site','local-site');await field(root,'publishing-release','release');assert.ok(!root.root.findAllByType('a').some(row=>row.props.href===url));assert.ok(!root.root.findAllByType('a').some(row=>text(row)==='Open deployed site'||text(row)==='Open exact release preview'))}finally{await close(root)}
 }
 cases.push({id:'PUB.11-links',status:'PASS',options:['javascript','data','file','malformed'],tier:'PRODUCTION_COMPONENT_LINK_FILTER'});
});

test.after(async()=>{await vite.close();const out=process.env.TOOLS55_OUTPUT;if(out){await mkdir(out,{recursive:true});const sha=value=>createHash('sha256').update(value).digest('hex');await writeFile(out+'/publishing-unit-result.json',JSON.stringify({cases,closed:true,source:'d3e77e51',sourceHashes:{'src/publishing.jsx':sha(await readFile('src/publishing.jsx'))},scope:'PUB.11 controlled component only, PUB.12 browser counterpart; no actual listener/deployment'},null,2))}});
