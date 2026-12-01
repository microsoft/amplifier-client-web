// Finite authority/configuration forms. All actions resolve against inert
// in-memory projections; no filesystem/tool permission or app preference changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {AccessMode}=await vite.ssrLoadModule('/src/access-mode.jsx');
const {MaintenanceSettings}=await vite.ssrLoadModule('/src/maintenance.jsx');
const {SettingsPageContext}=await vite.ssrLoadModule('/src/settings-ui.jsx');
test.after(()=>vite.close());globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const text=node=>typeof node==='string'?node:(node.children||[]).map(text).join('');
const button=(root,label)=>root.root.findAllByType('button').find(node=>text(node)===label);
const report=(patch={})=>({revision:7,mode:'ask',source:'app',overrides:{app:{mode:'inherit'},workspace:{mode:'ask'},session:{mode:'full'}},...patch});
const session={id:'inert-chat',workspace:'/fixture/project'};
for(const globalOnly of [false,true])for(const scope of globalOnly?['app']:['session','workspace','app'])for(const mode of ['inherit','ask','full'])test(`U03.access.${globalOnly?'global':'context'}.${scope}.${mode}`,async()=>{
 let root;const calls=[];
 const send=async(name,args)=>{calls.push({name,args});assert.ok(['access.get','access.set'].includes(name));return {accepted:true,result:report()};};
 try{
  await act(async()=>root=create(React.createElement(AccessMode,{session,globalOnly,act:send})));
  if(!globalOnly)await act(async()=>root.root.findByProps({'aria-label':'Access scope'}).props.onChange({target:{value:scope}}));
  assert.deepEqual(root.root.findByProps({'aria-label':'Access mode'}).findAllByType('option').map(n=>n.props.value),['inherit','ask','full']);
  await act(async()=>root.root.findByProps({'aria-label':'Access mode'}).props.onChange({target:{value:mode}}));
  await act(async()=>button(root,'Save access preference').props.onClick());
  assert.deepEqual(calls.at(-1),{name:'access.set',args:{...(globalOnly?{}:{sessionId:session.id}),scope,mode,expectedRevision:7}});
  assert.match(text(root.toJSON()),/Operating system permissions, account sign-ins and task ownership still apply/);
  assert.match(text(root.toJSON()),/Ask when needed restores those restrictions/);
  if(globalOnly)assert.equal(root.root.findAllByProps({'aria-label':'Access scope'}).length,0);
 }finally{await act(async()=>root?.unmount())}
});
for(const failure of ['refused','unknown','timeout'])test(`U03.access.${failure}.reload-no-replay`,async t=>{
 let root,release;const calls=[];
 if(failure==='timeout'){
  const set=globalThis.setTimeout;
  t.mock.method(globalThis,'setTimeout',(fn,ms,...args)=>set(fn,ms===15000?0:ms,...args));
 }
 const send=async(name,args)=>{
  calls.push({name,args});
  if(name==='access.get')return {accepted:true,result:report()};
  if(failure==='timeout')return new Promise(resolve=>release=resolve);
  if(failure==='unknown')throw Object.assign(Error('Fixture unconfirmed'),{unconfirmed:true});
  return {accepted:false,error:'Fixture refusal'};
 };
 try{
  await act(async()=>root=create(React.createElement(AccessMode,{session,globalOnly:true,act:send})));
  await act(async()=>root.root.findByProps({'aria-label':'Access mode'}).props.onChange({target:{value:'full'}}));
  await act(async()=>button(root,'Save access preference').props.onClick());
  assert.ok(root.root.findAllByProps({role:'alert'}).length);
  await act(async()=>button(root,'Reload access settings').props.onClick());
  if(release)await act(async()=>release({accepted:true,result:report({mode:'full'})}));
  assert.equal(calls.filter(c=>c.name==='access.set').length,1,'reload must not repeat authority mutation');
  assert.equal(root.root.findByProps({'aria-label':'Access mode'}).props.value,'inherit');
 }finally{await act(async()=>root?.unmount())}
});
test('U03.access.pending.late-session-and-global-transition',async()=>{
 let root,release;const calls=[];let globalOnly=false;
 const send=async(name,args)=>{
  calls.push({name,args});
  if(args.sessionId==='old-chat')return new Promise(resolve=>release=resolve);
  return {accepted:true,result:report()};
 };
 const render=()=>React.createElement(AccessMode,{session:{id:'old-chat'},globalOnly,act:send});
 try{
  await act(async()=>root=create(render()));
  globalOnly=true;await act(async()=>root.update(render()));
  await act(async()=>release({accepted:true,result:report({mode:'full',source:'session'})}));
  assert.doesNotMatch(text(root.toJSON()),/Current mode: Full access/);
  assert.match(text(root.toJSON()),/App default/);
  assert.equal(root.root.findByProps({'aria-label':'Access mode'}).props.value,'inherit');
  await act(async()=>button(root,'Save access preference').props.onClick());
  assert.equal(calls.at(-1).args.scope,'app');
 }finally{await act(async()=>root?.unmount())}
});
test('U03.access.context-to-global-resets-scope-even-after-workspace-choice',async()=>{
 let root,globalOnly=false;const calls=[];
 const render=()=>React.createElement(AccessMode,{session,globalOnly,act:async(name,args)=>{calls.push({name,args});return {accepted:true,result:report()}}});
 try{
  await act(async()=>root=create(render()));
  await act(async()=>root.root.findByProps({'aria-label':'Access scope'}).props.onChange({target:{value:'workspace'}}));
  globalOnly=true;await act(async()=>root.update(render()));
  await act(async()=>button(root,'Save access preference').props.onClick());
  assert.equal(calls.at(-1).args.scope,'app','hidden prior scope must not become global save target');
 }finally{await act(async()=>root?.unmount())}
});
test('U03.access.departed-callback-and-ABA-ACK-cannot-borrow-new-app-editor',async()=>{
 let root,release,stateSession={id:'chat-A'},globalOnly=false;const calls=[];
 const render=()=>React.createElement(AccessMode,{session:stateSession,globalOnly,act:async(name,args)=>{
  calls.push({name,args});if(name==='access.set'&&args.sessionId)return new Promise(resolve=>release=resolve);return {accepted:true,result:report()};
 }});
 try{
  await act(async()=>root=create(render()));
  const stale=button(root,'Save access preference').props.onClick;
  let submitted;await act(async()=>{submitted=stale()});
  stateSession={id:'chat-B'};await act(async()=>root.update(render()));
  stateSession={id:'chat-A'};globalOnly=true;await act(async()=>root.update(render()));
  const before=calls.length;
  await act(async()=>stale());
  assert.equal(calls.length,before,'departed control cannot submit against an old chat');
  await act(async()=>{release({accepted:true,result:report({source:'session',mode:'full'})});await submitted});
  assert.doesNotMatch(text(root.toJSON()),/Current mode: Full access/);
  assert.equal(root.root.findByProps({'aria-label':'Access mode'}).props.value,'inherit');
 }finally{await act(async()=>root?.unmount())}
});
test('U03.access.external-agent-copy-and-pending-file-attention',async()=>{
 let root;
 try{
  await act(async()=>root=create(React.createElement(AccessMode,{session:{...session,externalAgent:'fixture',fileAccessPending:true},act:async()=>({accepted:true,result:report()})})));
  assert.match(text(root.toJSON()),/does not save Always choices/);
  assert.match(text(root.toJSON()),/File access changes apply after existing work and child workers finish/);
 }finally{await act(async()=>root?.unmount())}
});

for(const projectOnly of [false,true])for(const scope of projectOnly?['project','local']:['global'])for(const outcome of ['ready','refused','unknown'])test(`U03.paths.${scope}.${outcome}.draft-and-overlap`,async()=>{
 let root,state={selectedSessionId:session.id,sessions:[session],view:projectOnly?{projectPermissionsDraft:{scope}}:{maintenanceDraft:{}},permissions:{scope,workspace:session.workspace,allowed:['/fixture/allowed'],denied:['/fixture/denied']}};const calls=[];
 const dispatch=async(name,args)=>{
  calls.push({name,args});
  if(name==='view.update')state={...state,view:{...state.view,...args.patch}};
  if(name==='permissions.save'){
   if(outcome==='unknown')throw Object.assign(Error('Unconfirmed'),{unconfirmed:true});
   return outcome==='ready'?{accepted:true}:{accepted:false,error:'Denied'};
  }
  assert.ok(['permissions.get','view.update'].includes(name));return {accepted:true};
 };
 const render=()=>React.createElement(SettingsPageContext.Provider,{value:'permissions'},React.createElement(MaintenanceSettings,{state,act:dispatch,projectOnly}));
 try{
  await act(async()=>root=create(render()));
  const field=id=>root.root.findAll(n=>n.type==='textarea'&&n.props.id===id)[0];
  for(const [id,value]of [['allowed-folders','/fixture/shared\n/fixture/overlap\n'],['denied-folders','/fixture/overlap\n']]){
   await act(async()=>field(id).props.onChange({target:{value}}));await act(async()=>root.update(render()));
  }
  assert.match(text(root.toJSON()),/Denied locations take precedence/);
  await act(async()=>root.root.findByProps({'data-action':'permissions.save'}).props.onClick());
  assert.deepEqual(calls.find(c=>c.name==='permissions.save').args,{sessionId:session.id,scope,allowed:['/fixture/shared','/fixture/overlap'],denied:['/fixture/overlap']});
  assert.equal(field('allowed-folders').props.value,'/fixture/shared\n/fixture/overlap\n');
  if(outcome!=='ready')assert.match(text(root.toJSON()),/Your entries are kept/);
  assert.equal(calls.filter(c=>c.name==='permissions.save').length,1);
 }finally{await act(async()=>root?.unmount())}
});
test('U03.paths.project-local-switch-empty-and-mismatched-projection',async()=>{
 let root,state={selectedSessionId:session.id,sessions:[session],view:{projectPermissionsDraft:{scope:'project'}},permissions:{scope:'project',workspace:session.workspace,allowed:['/saved/project'],denied:[]}};const calls=[];
 const dispatch=async(name,args)=>{calls.push({name,args});if(name==='view.update')state={...state,view:{...state.view,...args.patch}};return {accepted:true}};
 const render=()=>React.createElement(SettingsPageContext.Provider,{value:'permissions'},React.createElement(MaintenanceSettings,{state,act:dispatch,projectOnly:true}));
 try{
  await act(async()=>root=create(render()));
  const select=root.root.findAllByType('select').find(n=>n.props.value==='project');
  await act(async()=>select.props.onChange({target:{value:'local'}}));await act(async()=>root.update(render()));
  const allowed=root.root.findAll(n=>n.type==='textarea'&&n.props.id==='allowed-folders')[0];
  assert.equal(allowed.props.value,'','another scope projection cannot populate current override');
  assert.equal(root.root.findByProps({'data-action':'permissions.save'}).props.disabled,true,'mismatched empty projection is not a loaded override');
  state={...state,permissions:{scope:'local',workspace:session.workspace,allowed:[],denied:[]}};
  await act(async()=>root.update(render()));
  await act(async()=>root.root.findByProps({'data-action':'permissions.save'}).props.onClick());
  assert.deepEqual(calls.find(c=>c.name==='permissions.save').args,{sessionId:session.id,scope:'local',allowed:[],denied:[]});
 }finally{await act(async()=>root?.unmount())}
});
test('U03.paths.failed-initial-read-cannot-save-implicit-empty-overrides',async()=>{
 let root;const calls=[],state={view:{},actionStatus:{'permissions.get':{phase:'error',error:'Fixture permissions unavailable'}}};
 try{
  await act(async()=>root=create(React.createElement(SettingsPageContext.Provider,{value:'permissions'},React.createElement(MaintenanceSettings,{state,act:async(name,args)=>{calls.push({name,args});return {accepted:false,error:'Fixture read failed'}}}))));
  assert.equal(root.root.findByProps({'data-action':'permissions.save'}).props.disabled,true,'unloaded fields are not a reviewed empty override');
  await act(async()=>root.root.findByProps({'data-action':'permissions.save'}).props.onClick());
  assert.equal(calls.filter(c=>c.name==='permissions.save').length,0);
  assert.match(text(root.toJSON()),/Fixture permissions unavailable/);
  assert.ok(button(root,'Load permissions'),'ordinary read recovery remains available');
 }finally{await act(async()=>root?.unmount())}
});