// U08 finite component checks. Every peer is inert; no executable is launched.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act as renderAct} from 'react';
import {create} from 'react-test-renderer';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:{port:0},watch:null},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ExternalAgentSettings}=await vite.ssrLoadModule('/src/external-agent-settings.jsx');
const {InstanceBrandingSettings}=await vite.ssrLoadModule('/src/instance-branding.jsx');
const {ReleaseHistory,ReleaseNotices}=await vite.ssrLoadModule('/src/release-notes.jsx');
const {NotificationSettings}=await vite.ssrLoadModule('/src/notification-settings.jsx');
const {SettingsDraftProvider}=await vite.ssrLoadModule('/src/settings-drafts.jsx');
test.after(()=>vite.close());
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const ok=result=>({accepted:true,result});
const text=root=>JSON.stringify(root.toJSON());
const button=(root,label)=>root.root.findAllByType('button').find(n=>n.children.includes(label)||n.props['aria-label']===label);
const click=(root,label)=>renderAct(async()=>button(root,label).props.onClick());
const edit=(root,id,value)=>renderAct(async()=>root.root.findByProps({id}).props.onChange({target:{value}}));
async function external(send){let root;await renderAct(async()=>{root=create(React.createElement(ExternalAgentSettings,{act:send}))});await click(root,'Add external agent');await edit(root,'external-agent-name','Fixture');await edit(root,'external-agent-command','/nonexistent/inert-agent');return root}
for(const [id,status,error] of [['duplicate',409,'Duplicate name'],['binary',422,'Executable unavailable']])test(`U08-E-${id}: definitive refusal preserves fields and permits correction`,async()=>{
 const calls=[];const root=await external(async(name,args,meta)=>{calls.push({name,args,meta});return name.endsWith('list')?ok({agents:[]}):{accepted:false,status,error}});
 try{await click(root,'Save connection');assert.match(text(root),new RegExp(error));assert.equal(button(root,'Check the same change'),undefined);assert.equal(root.root.findByProps({id:'external-agent-command'}).props.value,'/nonexistent/inert-agent');assert.equal(calls.filter(c=>c.name==='externalAgents.save').length,1)}finally{await renderAct(async()=>root.unmount())}
});
test('U08-E-unknown-receipt: unconfirmed 403 keeps the exact command fenced',async()=>{
 const calls=[];const root=await external(async(name,args,meta)=>{calls.push({name,args,meta});return name.endsWith('list')?ok({agents:[]}):{accepted:false,status:403,unconfirmed:true,error:'Proxy response unreadable'}});
 try{
  await click(root,'Save connection');assert.equal(root.root.findByType('fieldset').props.disabled,true,'Unconfirmed structured receipt must retain pending command');
  assert.ok(button(root,'Check the same change'));await click(root,'Check the same change');
  const saves=calls.filter(c=>c.name==='externalAgents.save');assert.deepEqual(saves[0],saves[1]);assert.equal(saves[0].args.agent.command,'/nonexistent/inert-agent');
 }finally{await renderAct(async()=>root.unmount())}
});
test('U08-E-source: private exact arguments and working directories are not shell-normalized',async()=>{
 const agent={id:'fixture',label:'Original',command:'/bin/agent ',args:['','two\nlines','--token-file','/inert token'],cwd:'/inert launch ',sessionCwd:'/remote inert '};const calls=[];
 let root;await renderAct(async()=>{root=create(React.createElement(ExternalAgentSettings,{act:async(name,args,meta)=>{calls.push({name,args,meta});return ok(name.endsWith('list')?{agents:[{id:agent.id,label:agent.label}]}:name.endsWith('get')?{agent,revision:'source-r1'}:{agents:[]})}}))});
 try{await click(root,'Edit');await edit(root,'external-agent-name','Renamed');await click(root,'Save connection');assert.deepEqual(calls.at(-1).args,{agent:{...agent,label:'Renamed'},expectedRevision:'source-r1'});assert.deepEqual(calls.map(c=>c.name),['externalAgents.list','externalAgents.get','externalAgents.save'])}finally{await renderAct(async()=>root.unmount())}
});
test('U08-E-double-submit: same-tick save gestures share one command and readback',async()=>{
 const calls=[];let finish;const root=await external(async(name,args,meta)=>{calls.push({name,args,meta});return name.endsWith('list')?ok({agents:[]}):new Promise(done=>finish=done)});
 try{
  const save=button(root,'Save connection').props.onClick;let first,second;await renderAct(async()=>{first=save();second=save()});
  assert.equal(calls.filter(c=>c.name==='externalAgents.save').length,1);
  await renderAct(async()=>{finish(ok({agents:[]}));await Promise.all([first,second])});assert.match(text(root),/Connection saved/);
 }finally{await renderAct(async()=>root.unmount())}
});
test('U08-E-remove-refused: failed removal retains loaded source and revision',async()=>{
 const agent={id:'fixture',label:'Keep',command:'/inert',args:[]},calls=[];let root;
 await renderAct(async()=>{root=create(React.createElement(ExternalAgentSettings,{act:async(name,args)=>{calls.push({name,args});return name.endsWith('list')?ok({agents:[agent]}):name.endsWith('get')?ok({agent,revision:'kept-r1'}):{accepted:false,status:409,error:'Source changed'}}}))});
 try{await click(root,'Edit');await click(root,'Remove connection');assert.deepEqual(calls.at(-1),{name:'externalAgents.remove',args:{id:'fixture',expectedRevision:'kept-r1'}});assert.match(text(root),/Source changed/);assert.equal(root.root.findByProps({id:'external-agent-name'}).props.value,'Keep')}finally{await renderAct(async()=>root.unmount())}
});
const initial={name:'Fixture',defaultName:'Fixture',color:'#4f46e5',colorMode:'custom',revision:'r1'};
async function branding(send){let root;await renderAct(async()=>{root=create(React.createElement(InstanceBrandingSettings,{state:{instanceBranding:initial},act:send,navigate:()=>{}}))});return root}
for(const [id,file,message] of [['invalid',{size:12,type:'image/svg+xml'},'PNG, JPEG, or WebP'],['large',{size:2*1024*1024+1,type:'image/png'},'smaller than 2 MB']])test(`U08-B-${id}: image rejected locally without a write`,async()=>{
 const calls=[];const root=await branding(async(...args)=>calls.push(args));
 try{await renderAct(async()=>root.root.findByProps({id:'instance-image'}).props.onChange({target:{files:[file],value:'file'}}));assert.match(text(root),new RegExp(message));assert.deepEqual(calls,[])}finally{await renderAct(async()=>root.unmount())}
});
test('U08-B-late: newer selection wins over an older FileReader completion',async()=>{
 const prior=globalThis.FileReader,readers=[],calls=[];globalThis.FileReader=class{constructor(){readers.push(this)}readAsDataURL(){}};
 const root=await branding(async(...args)=>calls.push(args));let first,second;
 try{
  const choose=()=>root.root.findByProps({id:'instance-image'}).props.onChange({target:{files:[{size:10,type:'image/png'}],value:'file'}});
  await renderAct(async()=>{first=choose();second=choose()});
  await renderAct(async()=>{readers[1].result='data:image/png;base64,NEW';readers[1].onload();await second});
  await renderAct(async()=>{readers[0].result='data:image/png;base64,OLD';readers[0].onload();await first});
  assert.equal(root.root.findByType('img').props.src,'data:image/png;base64,NEW');assert.deepEqual(calls,[]);
  await click(root,'Cancel image');assert.equal(button(root,'Use this image'),undefined);
 }finally{await renderAct(async()=>root.unmount());globalThis.FileReader=prior}
});
for(const [current,noteVersion] of [['1.0.0','v1.0.0'],['v1.0.0','1.0.0']])test(`U08-U-installed-alias-${current}: optional v prefix does not make installed notes historical`,()=>{
 const release={version:noteVersion,title:'Fixture',changes:['Inert change'],notices:[{id:'one',title:'Notice',detail:'Fixture detail',action:'Inspect fixture'}]};
 const application={current,releaseNotes:[release]},state={attention:{items:[{id:`release-notice:${noteVersion}:one`,read:false,fingerprint:'one'}]}};
 const html=renderToStaticMarkup(React.createElement(React.Fragment,null,React.createElement(ReleaseHistory,{application,state,act:()=>{}}),React.createElement(ReleaseNotices,{application,state,act:()=>{}})));
 assert.match(html,/Installed/);assert.doesNotMatch(html,/Earlier release/);assert.match(html,/class="a-release-entry" open=""/);
});
test('U08-U-notice-missing: a retained notice with missing details has an explanation, not an empty pane',()=>{
 const application={current:'1.0.0'},state={attention:{items:[{id:'release-notice:1.0.0:one',page:'updates',read:false,fingerprint:'one'}]}},calls=[];
 const html=renderToStaticMarkup(React.createElement(ReleaseNotices,{application,state,act:(...args)=>calls.push(args)}));
 assert.match(html,/Loading release notes/);assert.deepEqual(calls,[]);
});
test('U08-U-notice-timeout: missing, malformed and unmatched details never mark unseen notices read',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});let root;
 const calls=[],state={attention:{items:[{id:'release-notice:1.0.0:missing',page:'updates',read:false,fingerprint:'one'}]}};
 const render=application=>React.createElement(ReleaseNotices,{application,state,act:(...args)=>calls.push(args)});
 try{
  await renderAct(async()=>root=create(render({current:'1.0.0'})));assert.match(text(root),/Loading release notes/);
  await renderAct(async()=>t.mock.timers.tick(5000));assert.match(text(root),/have not arrived/);assert.doesNotMatch(text(root),/Loading release notes/);
  await renderAct(async()=>root.update(render({current:'1.0.0',releaseNotes:{}})));assert.match(text(root),/could not be read/);
  await renderAct(async()=>root.update(render({current:'1.0.0',releaseNotes:[{version:'1.0.0',title:'Partial',changes:[],notices:[]}]})));assert.match(text(root),/Some release notice details are unavailable/);
  assert.deepEqual(calls,[]);
 }finally{await renderAct(async()=>root?.unmount())}
});
test('U08-N-draft: dirty/review/discard guard keeps secrets local and refuses discard of pending identity',async()=>{
 const prior={window:globalThis.window,document:globalThis.document};globalThis.window=new EventTarget();globalThis.document=new EventTarget();
 const entries=new Map(),calls=[],credCalls=[],registry={register:(id,entry)=>entries.set(id,entry),remove:id=>entries.delete(id)};
 let root,state={view:{maintenanceDraft:{other:'kept'}},notificationSettings:{server:'https://ntfy.sh',enabled:false}},resolve,resolveCred;
 const send=async(name,args)=>{calls.push({name,args});if(name==='notifications.save')return new Promise(done=>resolve=done);if(name==='view.update'){state={...state,view:{...state.view,...args.patch}};root.update(render());return {accepted:true}}};
 const sendRequest=async(path,options)=>{credCalls.push({path,options});return new Promise(done=>resolveCred=done)};
 const render=()=>React.createElement(SettingsDraftProvider,{value:registry},React.createElement(NotificationSettings,{state,act:send,sendRequest}));
 try{
  await renderAct(async()=>root=create(render()));const entry=()=>entries.get('notifications');
  assert.equal(entry()?.dirty,false,'Clean notification editor must register its draft guard');
  await edit(root,'notify-topic','PRIVATE-TOPIC');await edit(root,'notify-token','PRIVATE-TOKEN');assert.equal(entry().dirty,true);assert.deepEqual(calls,[]);
  await renderAct(async()=>entry().review());assert.equal(calls.at(-1).name,'view.update');assert.deepEqual(calls.at(-1).args.patch.settingsExpanded,['notifications']);assert.doesNotMatch(JSON.stringify(calls),/PRIVATE/);
  await renderAct(async()=>entry().discard());assert.equal(entry().dirty,false);assert.equal(root.root.findByProps({id:'notify-topic'}).props.value,'');
  await edit(root,'notify-topic','PENDING-TOPIC');await edit(root,'notify-token','PENDING-TOKEN');
  let save;await renderAct(async()=>{save=button(root,'Save phone connection').props.onClick()});
  assert.equal(entry().discard(),false,'In-flight credential receipt must not be abandoned');assert.equal(root.root.findByProps({id:'notify-token'}).props.value,'PENDING-TOKEN');
  assert.equal(credCalls.length,1);assert.equal(credCalls[0].path,'/api/notifications/credentials');assert.doesNotMatch(JSON.stringify(calls),/PENDING-/);
  await renderAct(async()=>{resolveCred({accepted:false,error:'Refused'});await save});
  await renderAct(async()=>entry().discard());assert.equal(root.root.findByProps({id:'notify-token'}).props.value,'');assert.equal(entry().dirty,false);
  state={...state,view:{maintenanceDraft:{other:'kept',notifyServer:'https://draft.invalid',notifyEnabled:true}}};await renderAct(async()=>root.update(render()));assert.equal(entry().dirty,true);
  await edit(root,'notify-topic','SERVER-TOPIC');
  await renderAct(async()=>{save=button(root,'Save phone connection').props.onClick()});
  await renderAct(async()=>{resolveCred({accepted:true})});
  await renderAct(async()=>{resolve({accepted:true,operationId:'exact-notification-id'});await save});
  assert.equal(entry().discard(),false,'Accepted pending command must remain protected');
  state={...state,actionStatus:{'notifications.save':{commandId:'other-id',phase:'ready'}}};await renderAct(async()=>root.update(render()));assert.equal(entry().discard(),false);
  state={...state,actionStatus:{'notifications.save':{commandId:'exact-notification-id',phase:'error'}}};await renderAct(async()=>root.update(render()));
  await renderAct(async()=>entry().discard());assert.equal(entry().dirty,false);assert.equal(state.view.maintenanceDraft.other,'kept');assert.equal(root.root.findByProps({id:'notify-server'}).props.value,'https://ntfy.sh');
 }finally{await renderAct(async()=>root?.unmount());globalThis.window=prior.window;globalThis.document=prior.document}
});
