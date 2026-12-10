import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
import {navigationResources} from '../src/shell/navigation-demand.js';
import {shellScope} from '../src/shell/resources.js';
import {chatPage} from '../src/chat-navigation.js';

const vite=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {useShell}=await vite.ssrLoadModule('/src/shell/runtime.jsx');
const {WorkSurface}=await vite.ssrLoadModule('/src/work-shell.jsx');
const {WorkNavigationContext}=await vite.ssrLoadModule('/src/work-navigation.js');
const {ChatSearch}=await vite.ssrLoadModule('/src/shell/navigation-components.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>vite.close());
const instance={id:'chats',package:'builtin.chats',slot:'navigation'};
const state=(view={workSurface:'chat'},extra={})=>({revision:1,shellDataKey:'ignored',shellBootstrapKey:'bootstrap-1',selectedSessionId:'chat-a',selectedWorkspaceId:'workspace-a',sessions:[],view:{navPinned:true,...view},...extra});
const descriptors=(key='bootstrap-1')=>({clientId:'test-client',hostInstanceId:'host-1',shellBootstrapKey:key,revision:1,resolvedInstances:[instance],effectiveComposition:{instances:[instance]},instanceGenerations:{chats:1}});
function demandFor(call){
 if(call.options.method==='POST')return JSON.parse(call.options.body);
 const params=new URL(call.path,'http://fixture').searchParams;
 return {clientId:params.get('clientId'),demandId:Number(params.get('demandId')),scope:JSON.parse(params.get('scope')),resources:JSON.parse(params.get('navigationResources'))};
}
function envelope(demand,input,changes={}){
 const resources={context:{revision:1,value:{view:input.view,viewRevision:1,selectedSessionId:input.selectedSessionId,selectedWorkspaceId:input.selectedWorkspaceId,library:{bounded:true},sidebarNavigation:{recentView:{}}}}};
 for(const name of demand.resources){
  const page={items:[{id:'first',title:'First'}],scope:{workspaceId:input.selectedWorkspaceId},total:1};
  resources[name]={revision:1,value:name.startsWith('sidebar')?{sidebarNavigation:{[name.slice(7).toLowerCase()]:page}}:{[name]:page}};
 }
 return {hostInstanceId:'host-1',clientId:'test-client',bootstrapKey:input.shellBootstrapKey,demandId:demand.demandId,scope:demand.scope,instances:{chats:{generation:1,stateRevision:1,pending:{},resources}},...changes};
}
async function fixture(run,{dispatch=async()=>({accepted:true}),connection={},content=()=>null}={}){
 const prior={fetch:globalThis.fetch,document:globalThis.document,window:globalThis.window};
 const attributes={};globalThis.document=Object.assign(new EventTarget(),{hidden:false,documentElement:{setAttribute:(key,value)=>attributes[key]=value},
  // WorkSurface creates an empty resource-editor portal even on All chats.
  // This inert container is not a DOM/layout or native focus simulation.
  createElement:tag=>{assert.equal(tag,'div');return {nodeType:1,children:[]}},
  getElementById:()=>null});globalThis.window=new EventTarget();
 const calls=[];let root,current,input;
 globalThis.fetch=(path,options={})=>{
  if(path.startsWith('/api/actions'))return Promise.resolve(new Response('{}'));
  return new Promise((resolve,reject)=>{
   const call={path,options,resolve,reject};calls.push(call);
   options.signal?.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true});
  });
 };
 function Probe({input}){current=useShell(input,dispatch,'test-client',input,connection);return current.ready?content(current,input):null}
 const render=async next=>{input=next;await act(async()=>{if(root)root.update(React.createElement(Probe,{input}));else root=create(React.createElement(Probe,{input}))})};
 const reply=async(index,value,status=200)=>act(async()=>calls[index].resolve(new Response(JSON.stringify(value),{status})));
 const accept=async(index,next=input)=>{
  const call=calls[index],resources=envelope(demandFor(call),next);
  await reply(index,call.options.method==='POST'?resources:{...descriptors(next.shellBootstrapKey),shellResources:resources});
  return resources;
 };
 const unmount=async()=>{if(root){await act(async()=>root.unmount());root=null}};
 try{await run({calls,render,reply,accept,unmount,current:()=>current,input:()=>input,tree:()=>root.root,attributes})}
 finally{if(root)await act(async()=>root.unmount());Object.assign(globalThis,prior)}
}

test('root focus preference and revision update existing shell hosts without a new catalog request',()=>fixture(async f=>{
 let input=state({workSurface:'chat'},{settings:{focusOnMyChats:false,focusOnMyChatsRevision:0}});
 await f.render(input);const old=await f.accept(0),host=f.current().hostFor(instance);
 assert.ok(host.getSnapshot().recentNavigation);
 input={...input,settings:{focusOnMyChats:true,focusOnMyChatsRevision:1}};
 await f.render(input);
 assert.equal(host.getSnapshot().settings.focusOnMyChats,true);
 assert.equal(host.getSnapshot().recentNavigation,undefined);
 assert.equal(host.getSnapshot().navigationResourcePending.recentNavigation.status,'pending');
 assert.equal(f.calls.length,1,'Preference propagation does not add a fetch loop');
 const stale=structuredClone(old),entry=stale.instances.chats;
 entry.stateRevision=2;
 entry.resources.context={...entry.resources.context,revision:2,value:{...entry.resources.context.value,focusOnMyChats:true,settings:input.settings}};
 input={...input,shellResources:stale};await f.render(input);
 assert.equal(host.getSnapshot().recentNavigation,undefined,'New context with an old page is not coverage');
 const fresh=structuredClone(stale);fresh.instances.chats.stateRevision=3;
 for(const name of ['recentNavigation','pinnedNavigation']){
  const record=fresh.instances.chats.resources[name];record.revision++;
  record.value.focusOnMyChats=true;
  record.value[name].scope.focusOnMyChats=true;
 }
 input={...input,shellResources:fresh};await f.render(input);
 assert.equal(host.getSnapshot().recentNavigation.scope.focusOnMyChats,true);
 input={...input,settings:{focusOnMyChats:true,focusOnMyChatsRevision:3}};
 await f.render(input);
 assert.equal(host.getSnapshot().recentNavigation,undefined,'Same-value newer revision also retires existing reading membership');
 input={...input,settings:{focusOnMyChats:false,focusOnMyChatsRevision:4}};
 await f.render(input);
 assert.equal(host.getSnapshot().settings.focusOnMyChats,false);
 assert.equal(f.calls.length,1);
}));

// Actual useShell hostFor dispatch adapter -> WorkSurface -> ChatSearch. Only
// bootstrap/resources and terminal command replies are synthetic; unlike
// shellFor, this cannot accidentally turn a local patch into a root update.
const searchChoices={navFilter:'Old report',navArchive:'active',navStatusFilter:'all',navLocationFilter:'all',navSort:'name',navGroup:'workspace',navShowAgentCreated:true};
const renderedText=node=>typeof node==='string'?node:(node?.children||[]).map(renderedText).join('');
async function searchRoutingFixture(run){
 const commands=[];let localView={navRecentView:{...searchChoices}},revision=1;
 await fixture(async f=>{
  let rootState=state({workSurface:'chats',navAge:'7d',navChatScope:'workspace'},{client:{id:'test-client',hostInstanceId:'host-1'},workspaces:[{id:'workspace-a',path:'/synthetic',available:true}],sessions:[]});
  await f.render(rootState);
  const demand=demandFor(f.calls[0]),resources=envelope(demand,rootState),entry=resources.instances.chats;
  entry.resources.context.value={...entry.resources.context.value,view:localView};
  entry.resources.sidebarSearch.value={sidebarNavigation:{search:{...chatPage({...rootState,view:{...localView,...searchChoices,navAge:'7d',navChatScope:'all'},library:{bounded:true}},null,{section:'search'}),pending:false}}};
  await f.reply(0,{...descriptors(),shellResources:resources});
  const finish=async(index,outcome='accepted')=>{
   const command=commands[index];assert.ok(command,`Missing command ${index}`);
   await act(async()=>{
    if(outcome==='throw'){command.reject(Error('Synthetic transport error'));return}
    if(outcome==='refused'){command.resolve({accepted:false,error:'Synthetic refusal'});return}
    if(command.action==='shell.view.update'){
     localView={...localView,...command.args.patch};
     command.resolve({accepted:true,result:{shellView:{instanceId:'chats',generation:1,viewRevision:++revision,view:localView}}});
    }else if(command.meta?.layoutIsCurrent&&!command.meta.layoutIsCurrent()){
     command.resolve({accepted:false,superseded:true});
    }else{
     rootState={...rootState,view:{...rootState.view,...command.args.patch}};command.resolve({accepted:true});
    }
   });
   if(command.action==='view.update'&&outcome==='accepted')await f.render(rootState);
  };
  const click=async label=>act(async()=>{const button=f.tree().findAllByType('button').find(node=>node.props['aria-label']===label||node.children.includes(label));assert.ok(button,`Missing ${label}`);button.props.onClick()});
  await run({...f,commands,finish,click,rootState:()=>rootState,
   changeRoot:async patch=>{rootState={...rootState,view:{...rootState.view,...patch}};await f.render(rootState)}});
 },{dispatch:(action,args)=>new Promise((resolve,reject)=>commands.push({action,args,resolve,reject})),
  content:(shell,input)=>React.createElement(WorkNavigationContext.Provider,{value:{}},React.createElement(WorkSurface,{shell,state:input,act:(...args)=>shellDispatch(...args),dispatch:(...args)=>shellDispatch(...args)}))});
 function shellDispatch(action,args,meta){return new Promise((resolve,reject)=>commands.push({action,args,meta,resolve,reject}))}
}
for(const label of ['Clear filters','Clear search and filters'])test(`search shell routing: ${label} sends local filters then root age only`,()=>searchRoutingFixture(async f=>{
 await f.click(label);
 assert.equal(f.commands.length,1);
 const local=f.commands[0];assert.equal(local.action,'shell.view.update');
 assert.deepEqual(local.args.patch,{navRecentView:{...searchChoices,...(label==='Clear search and filters'?{navFilter:''}:{})}});
 assert.equal(f.rootState().view.navAge,'7d');
 assert.match(f.tree().findAllByProps({role:'status'}).map(renderedText).join(' '),/Clearing search filters/);
 await f.finish(0);assert.equal(f.commands.length,2);
 assert.equal(f.commands[1].action,'view.update');assert.deepEqual(f.commands[1].args,{patch:{navAge:'all'}});
 assert.equal(f.commands[1].meta.pendingViewToken,false);assert.equal(f.commands[1].meta.layoutIsCurrent(),true);
 await f.finish(1);
 assert.equal(f.rootState().view.navAge,'all');assert.equal(f.rootState().view.navChatScope,'workspace');
 assert.equal(f.current().hostFor(instance).getSnapshot().view.navRecentView.navFilter,label==='Clear search and filters'?'':'Old report');
 assert.equal(f.tree().findAllByProps({role:'alert'}).length,0);
}));
for(const gesture of ['Clear search','typing'])test(`search shell routing: text-only ${gesture} stays one local patch`,()=>searchRoutingFixture(async f=>{
 if(gesture==='Clear search')await f.click(gesture);
 else await act(async()=>{f.tree().findByProps({'aria-label':'Search chats'}).props.onChange({target:{value:'Other'}})});
 assert.equal(f.commands.length,1);assert.equal(f.commands[0].action,'shell.view.update');
 assert.deepEqual(f.commands[0].args.patch,{navRecentView:{...searchChoices,navFilter:gesture==='Clear search'?'':'Other'}});
 await f.finish(0);assert.equal(f.commands.length,1);assert.equal(f.rootState().view.navAge,'7d');
}));
for(const stage of ['local','shared'])for(const outcome of ['refused','throw'])test(`search shell routing: ${stage} ${outcome} is honest and never unhandled`,()=>searchRoutingFixture(async f=>{
 await f.click('Clear search and filters');
 if(stage==='shared')await f.finish(0);
 await f.finish(stage==='local'?0:1,outcome);
 assert.equal(f.commands.length,stage==='local'?1:2);
 assert.equal(f.rootState().view.navAge,'7d');
 const alerts=f.tree().findAllByProps({role:'alert'});assert.equal(alerts.length,1);
 assert.match(renderedText(alerts[0]),stage==='local'?/Activity date was not changed/:/filters were cleared.*activity date could not be confirmed/);
}));
for(const change of ['age','surface'])test(`search shell routing: late local completion after ${change} change cannot send root age`,()=>searchRoutingFixture(async f=>{
 await f.click('Clear filters');
 await f.changeRoot(change==='age'?{navAge:'24h'}:{workSurface:'chat'});
 await f.finish(0);
 assert.equal(f.commands.length,1);
 assert.equal(f.rootState().view.navAge,change==='age'?'24h':'7d');
}));
test('search shell routing: duplicate clear while local pending sends no extra operation',()=>searchRoutingFixture(async f=>{
 await f.click('Clear filters');await f.click('Clear filters');assert.equal(f.commands.length,1);
 await f.finish(0);await f.finish(1);assert.equal(f.commands.length,2);
}));
test('search shell routing: typing during local clear is kept and prevents a late age reset',()=>searchRoutingFixture(async f=>{
 await f.click('Clear filters');
 await act(async()=>{f.tree().findByProps({'aria-label':'Search chats'}).props.onChange({target:{value:'New search'}})});
 assert.equal(f.commands.length,1,'the real shell queues the newer text behind the local clear');
 await f.finish(0);assert.equal(f.commands.length,2);
 assert.equal(f.commands[1].action,'shell.view.update');
 assert.deepEqual(f.commands[1].args.patch,{navRecentView:{...searchChoices,navFilter:'New search'}});
 await f.finish(1);assert.equal(f.commands.length,2);assert.equal(f.rootState().view.navAge,'7d');
 assert.equal(f.current().hostFor(instance).getSnapshot().view.navRecentView.navFilter,'New search');
}));
test('search shell routing: typing during root age save remains a local edit',()=>searchRoutingFixture(async f=>{
 await f.click('Clear filters');await f.finish(0);
 assert.equal(f.commands[1].action,'view.update');
 await act(async()=>{f.tree().findByProps({'aria-label':'Search chats'}).props.onChange({target:{value:'New search'}})});
 assert.equal(f.commands.length,3);
 assert.equal(f.commands[2].action,'shell.view.update');
 assert.deepEqual(f.commands[2].args.patch,{navRecentView:{...searchChoices,navFilter:'New search'}});
 await f.finish(2);await f.finish(1);
 assert.equal(f.commands.length,3);assert.equal(f.rootState().view.navAge,'7d','newer typing supersedes the queued shared clear');
 assert.equal(f.current().hostFor(instance).getSnapshot().view.navRecentView.navFilter,'New search');
}));
// Caller-contract test only: finish() models the documented root pre-POST
// predicate. Production main's actual commandQueue/HTTP boundary is qualified
// by the installed-App journey, not by this synthetic terminal reply.
for(const change of ['age','surface'])test(`search shell routing: queued root predicate rejects a later ${change} change`,()=>searchRoutingFixture(async f=>{
 await f.click('Clear filters');await f.finish(0);
 const queued=f.commands[1];assert.equal(queued.meta.layoutIsCurrent(),true);
 await f.changeRoot(change==='age'?{navAge:'24h'}:{workSurface:'chat'});
 assert.equal(queued.meta.layoutIsCurrent(),false);
 await f.finish(1);assert.equal(f.commands.length,2);
 assert.equal(f.rootState().view.navAge,change==='age'?'24h':'7d');
 assert.equal(f.tree().findAllByProps({role:'alert'}).length,0,'superseded work is quiet, not a false partial failure');
}));

// I02 regressions retain the original characterization evidence separately.
// A top-level budget error is distinct from ordinary pending/retry resources.
test('I02 valid manual refresh returns true and delivers requested resources',()=>fixture(async f=>{
 await f.render(state());await f.accept(0);let read;
 await act(async()=>{read=f.current().refresh('manual')});
 const demand=demandFor(f.calls[1]),next=envelope(demand,f.input()),name=demand.resources[0];
 next.instances.chats.stateRevision++;
 next.instances.chats.resources[name].revision++;
 const value=next.instances.chats.resources[name].value;
 const delivered=name.startsWith('sidebar')?value.sidebarNavigation[name.slice(7).toLowerCase()]:value[name];
 delivered.items=[{id:'refreshed-row',title:'New manual response marker'}];
 await f.reply(1,next);
 assert.equal(await read,true);assert.equal(f.current().error,'');
 assert.deepEqual(f.current().data.snapshots.chats.navigationResources,demandFor(f.calls[1]).resources);
 assert.equal(f.current().data.snapshots.chats.selectedSessionId,'chat-a');
 const snapshot=f.current().data.snapshots.chats,page=name.startsWith('sidebar')?snapshot.sidebarNavigation[name.slice(7).toLowerCase()]:snapshot[name];
 assert.equal(page.items[0].id,'refreshed-row');
}));
test('I02 budget envelope displays error, returns false and rejects the host refresh',()=>fixture(async f=>{
 await f.render(state());await f.accept(0);const host=f.current().hostFor(instance);let read,retry;
 await act(async()=>{read=f.current().refresh('manual');retry=host.refreshResources().then(()=>({unexpected:true}),error=>({error}))});
 assert.equal(f.calls.length,2);
 const error={code:'shell_resource_limit',message:'Requested navigation exceeds the resource budget. Narrow the requested pages or close unused clients.'};
 await f.reply(1,envelope(demandFor(f.calls[1]),f.input(),{instances:{},error}));
 assert.equal(await read,false);assert.match((await retry).error.message,/could not be refreshed/);
 assert.equal(f.current().error,error.message);assert.deepEqual(f.current().data.snapshots.chats.navigationResources,[]);
 assert.equal(f.calls.length,2,'an error does not sustain an identical read loop');
}));
test('I02 per-resource retry is an accepted partial baseline, not a budget or transport error',()=>fixture(async f=>{
 await f.render(state());await f.accept(0);let read;
 await act(async()=>{read=f.current().refresh('manual')});
 const demand=demandFor(f.calls[1]),name=demand.resources[0],next=envelope(demand,f.input());
 assert.ok(name,'one concrete requested resource');
 next.instances.chats.stateRevision++;
 next.instances.chats.pending[name]={status:'retry',retryAfterMs:5000};
 delete next.instances.chats.resources[name];
 await f.reply(1,next);assert.equal(await read,true);assert.equal(f.current().error,'');
 assert.equal(f.current().data.snapshots.chats.navigationResourcePending[name].status,'retry');
 assert.equal(f.calls.length,2);
}));
test('I02 composition requester waits for descriptors after an earlier resource flight',()=>fixture(async f=>{
 await f.render(state());await f.accept(0);let resources,composition,settled=false;
 await act(async()=>{resources=f.current().refresh('manual');composition=f.current().refresh('composition');composition.then(()=>{settled=true})});
 assert.notStrictEqual(composition,resources);assert.equal(f.calls.length,2);assert.equal(f.calls[1].path,'/api/shell/resources');
 await f.accept(1);assert.equal(await resources,true);assert.equal(settled,false);
 assert.equal(f.calls.length,3,'one explicit composition GET follows the completed resource POST');
 const next={...descriptors(),revision:2,instanceGenerations:{chats:2},shellResources:envelope(demandFor(f.calls[2]),f.input())};
 next.shellResources.instances.chats.generation=2;
 await f.reply(2,next);assert.equal(await composition,true);
 assert.equal(f.current().data.instanceGenerations.chats,2);assert.equal(f.current().data.snapshots.chats.generation,2);
 assert.equal(f.calls.length,3);
}));
test('I02 composition requester awaits the changed descriptor followup, not the old resource response',()=>fixture(async f=>{
 const original=state();await f.render(original);await f.accept(0);let resources,composition,settled=false;
 await act(async()=>{resources=f.current().refresh('manual');composition=f.current().refresh('composition');composition.then(()=>{settled=true})});
 await f.render(state(undefined,{shellBootstrapKey:'bootstrap-2'}));
 await f.accept(1,original);assert.equal(f.calls.length,3);assert.equal(f.calls[2].options.method,undefined);
 assert.equal(settled,false,'composition caller must still wait while descriptor GET is unresolved');
 assert.equal(f.current().data.shellBootstrapKey,'bootstrap-1');
 await f.accept(2);assert.equal(await composition,true);assert.equal(settled,true);
 assert.equal(f.current().data.shellBootstrapKey,'bootstrap-2');assert.equal(f.calls.length,3);
}));
test('I02 duplicate composition requesters coalesce one required descriptor read after a resource failure',()=>fixture(async f=>{
 await f.render(state());await f.accept(0);let read,one,two;
 await act(async()=>{read=f.current().refresh('manual');one=f.current().refresh('composition');two=f.current().refresh('composition')});
 assert.strictEqual(one,two);assert.notStrictEqual(one,read);
 await f.reply(1,{error:'Old resource failure'},503);assert.equal(f.calls.length,3);
 await f.accept(2);assert.equal(await one,true);assert.equal(await two,true);assert.equal(f.calls.length,3);
}));
test('I02 recovery sends its mutation once and rejects a failed required descriptor read',async()=>{
 const actions=[];
 await fixture(async f=>{
  await f.render(state());await f.accept(0);let read,recovery,settled=false;
  await act(async()=>{read=f.current().refresh('manual');recovery=f.current().recover('default').then(()=>({unexpected:true}),error=>({error}));recovery.then(()=>{settled=true})});
  assert.equal(actions.length,1);await f.accept(1);assert.equal(f.calls.length,3);assert.equal(settled,false);
  await f.reply(2,{error:'Descriptor read unavailable'},503);
  assert.match((await recovery).error.message,/could not be refreshed/);assert.equal(settled,true);
  assert.equal(f.current().error,'Descriptor read unavailable');assert.equal(actions.length,1);assert.equal(f.calls.length,3);
 },{dispatch:async(action,args)=>{actions.push({action,args});return {accepted:true,result:{status:'awaiting-browser',revision:2}}}});
 assert.deepEqual(actions,[{action:'shell.recover',args:{clientId:'test-client',target:'default',expectedRevision:1}}]);
});
test('I02 budget rejection does not announce connection recovery; a later valid read does',async()=>{
 let recovered=0;
 await fixture(async f=>{
  await f.render(state());await f.accept(0);assert.equal(recovered,1);let read;
  await act(async()=>{read=f.current().refresh('manual')});
  await f.reply(1,envelope(demandFor(f.calls[1]),f.input(),{instances:{},error:{code:'shell_resource_limit',message:'Budget refused'}}));
  assert.equal(await read,false);assert.equal(recovered,1);assert.equal(f.current().error,'Budget refused');
  await act(async()=>{read=f.current().refresh('manual')});await f.accept(2);
  assert.equal(await read,true);assert.equal(recovered,2);assert.equal(f.current().error,'');assert.equal(f.calls.length,3);
 },{connection:{onRecovered:()=>{recovered++}}});
});
test('I02 recovery cannot settle from a descriptor read started before its mutation completed',async()=>{
 const actions=[];
 await fixture(async f=>{
  await f.render(state());await f.accept(0);let oldRead,recovery,settled=false;
  await act(async()=>{oldRead=f.current().refresh('composition');recovery=f.current().recover('default');recovery.then(()=>{settled=true})});
  assert.equal(f.calls.length,2);assert.equal(actions.length,1);
  await f.accept(1);assert.equal(await oldRead,true);assert.equal(settled,false);
  assert.equal(f.calls.length,3,'a post-mutation descriptor read is required even before shared state publishes a new key');
  const next={...descriptors(),revision:2,instanceGenerations:{chats:2},shellResources:envelope(demandFor(f.calls[2]),f.input())};
  next.shellResources.instances.chats.generation=2;
  await f.reply(2,next);await recovery;assert.equal(settled,true);assert.equal(actions.length,1);
  assert.equal(f.current().data.revision,2);assert.equal(f.current().data.snapshots.chats.generation,2);
 },{dispatch:async(action,args)=>{actions.push({action,args});return {accepted:true,result:{status:'awaiting-browser',revision:2}}}});
});
test('I02 queued composition does not start another read after unmount aborts its predecessor',()=>fixture(async f=>{
 await f.render(state());await f.accept(0);let resource,composition;
 await act(async()=>{resource=f.current().refresh('manual');composition=f.current().refresh('composition')});
 assert.equal(f.calls.length,2);await f.unmount();
 assert.equal(f.calls[1].options.signal.aborted,true);
 assert.equal(await composition,false);await resource;assert.equal(f.calls.length,2);
}));

for(const outcome of ['success','error'])test(`late bootstrap ${outcome} cannot settle a replaced navigation demand`,()=>fixture(async f=>{
 const chat=state(),search=state({workSurface:'chats'});
 await f.render(chat);assert.equal(f.calls.length,1);
 assert.deepEqual(demandFor(f.calls[0]).resources,navigationResources(chat));
 await f.render(search);
 await act(async()=>{void f.current().refresh();void f.current().refresh()});
 assert.equal(f.calls.length,1,'one held read and one coalesced replacement');
 if(outcome==='success')await f.accept(0,chat);else await f.reply(0,{error:'Old surface failed'},500);
 assert.equal(f.calls.length,2);assert.equal(f.current().data,null);assert.equal(f.current().error,'');
 assert.deepEqual(demandFor(f.calls[1]).resources,navigationResources(search));
 assert.deepEqual(demandFor(f.calls[1]).scope,shellScope(search));
 await f.accept(1,search);
 assert.equal(f.current().ready,true);assert.equal(f.current().data.snapshots.chats.view.workSurface,'chats');
}));

test('unchanged scope ignores app/catalog/Canvas/runtime churn and shell notifications',()=>fixture(async f=>{
 await f.render(state());const resources=await f.accept(0);
 for(let revision=2;revision<12;revision++)await f.render(state(undefined,{revision,shellDataKey:'new-'+revision,shellChangeToken:'token-'+revision,canvas:{id:'different',open:true},runtime:{available:false},sessions:[{id:'chat-a',streaming:'progress'}],shellResources:resources}));
 await act(async()=>{const event=new Event('amplifier-shell');event.detail={shellClientId:'test-client'};window.dispatchEvent(event)});
 assert.equal(f.calls.length,1,'no whole-shell invalidation from unrelated publication');
 const next=structuredClone(resources);next.instances.chats.stateRevision++;next.instances.chats.resources.recentNavigation={revision:2,value:{recentNavigation:{items:[{id:'changed'}],total:1}}};
 await f.render({...f.input(),shellResources:next});
 assert.equal(f.calls.length,1);assert.equal(f.current().data.snapshots.chats.recentNavigation.items[0].id,'changed');
}));

test('same resource names in different workspaces are fenced by scope and demand identity',()=>fixture(async f=>{
 const first=state({workSurface:'workspace',workWorkspaceId:'one',workWorkspaceTab:'chats'});
 await f.render(first);await f.accept(0);
 const second=state({...first.view,workWorkspaceId:'two'}),third=state({...first.view,workWorkspaceId:'three'});
 await f.render(second);assert.equal(f.calls.length,2);
 assert.deepEqual(f.current().data.snapshots.chats.navigationResources,[],'previous-scope pages are pending immediately');
 assert.equal(f.current().data.snapshots.chats.workHome,undefined);
 await f.render(third);await f.accept(1,second);
 assert.equal(f.calls.length,3);assert.notEqual(demandFor(f.calls[1]).demandId,demandFor(f.calls[2]).demandId);
 assert.notEqual(f.current().data.snapshots.chats.view.workWorkspaceId,'two');
 await f.accept(2,third);assert.equal(f.current().data.snapshots.chats.view.workWorkspaceId,'three');
}));

test('older HTTP baseline cannot overwrite a newer same-demand stream resource',()=>fixture(async f=>{
 await f.render(state());await f.accept(0);
 await act(async()=>{void f.current().refresh()});
 const newer=envelope(demandFor(f.calls[1]),f.input());
 newer.instances.chats.stateRevision++;newer.instances.chats.resources.recentNavigation={revision:5,value:{recentNavigation:{items:[{id:'new'}]}}};
 await f.render({...f.input(),shellResources:newer});await f.accept(1);
 assert.equal(f.current().data.snapshots.chats.recentNavigation.items[0].id,'new');assert.equal(f.calls.length,2);
 const diagnostics=JSON.parse(f.attributes['data-amplifier-shell-diagnostics']);
 const resourceEvent=diagnostics.events.filter(event=>event.reason==='resources').at(-1);
 assert.equal(resourceEvent.changedRecords,0,'older HTTP record retained by the receiver is not a new revision');
 assert.equal(diagnostics.resourceRevisions.changedByName.recentNavigation,2,'bootstrap plus the newer streamed page');
}));

test('a stream resource for a new descriptor that precedes its HTTP baseline is not lost',()=>fixture(async f=>{
 await f.render(state());await f.accept(0);
 const changed=state(undefined,{shellBootstrapKey:'bootstrap-2'});
 await f.render(changed);assert.equal(f.calls.length,2);
 // The host answered the descriptor read while the page was still pending,
 // then finished the page and streamed it. The stream frame arrives first.
 const ready=envelope(demandFor(f.calls[1]),changed);
 ready.instances.chats.stateRevision=3;ready.instances.chats.resources.recentNavigation={revision:5,value:{recentNavigation:{items:[{id:'streamed'}]}}};
 await f.render({...changed,shellResources:ready});
 const pending=envelope(demandFor(f.calls[1]),changed);
 pending.instances.chats.stateRevision=2;delete pending.instances.chats.resources.recentNavigation;
 pending.instances.chats.pending={recentNavigation:{status:'pending'}};
 await f.reply(1,{...descriptors('bootstrap-2'),shellResources:pending});
 assert.deepEqual(f.current().data.snapshots.chats.navigationResourcePending,{},'the older baseline cannot leave the page pending');
 assert.equal(f.current().data.snapshots.chats.recentNavigation.items[0].id,'streamed');
 assert.equal(f.current().data.shellBootstrapKey,'bootstrap-2');
 assert.equal(f.calls.length,2,'the stream frame is used without another read');
}));

test('runtime diagnostics distinguish repeated baselines and context-only updates without new reads',()=>fixture(async f=>{
 await f.render(state());const baseline=await f.accept(0);
 const read=()=>JSON.parse(f.attributes['data-amplifier-shell-diagnostics']);
 const initial=read().resourceRevisions.changedRecords;
 for(let index=0;index<3;index++)await f.render({...f.input(),revision:index+2,shellResources:structuredClone(baseline)});
 assert.equal(read().resourceRevisions.acceptedEnvelopes,4);assert.equal(read().resourceRevisions.unchangedEnvelopes,3);
 assert.equal(read().resourceRevisions.changedRecords,initial);
 const context=structuredClone(baseline);context.instances.chats.stateRevision++;context.instances.chats.resources.context.revision++;
 await f.render({...f.input(),shellResources:context});
 assert.equal(read().events.at(-1).contextRecords,1);assert.equal(read().events.at(-1).pageRecords,0);
 const stale={...context,demandId:999};await f.render({...f.input(),shellResources:stale});
 assert.equal(read().resourceRevisions.acceptedEnvelopes,5,'rejected envelopes are not accepted revision tuples');
 assert.equal(read().counts.stale,1);assert.equal(f.calls.length,1,'diagnostics add no reads');
}));

test('reconnect consumes its state baseline; a retired registration uses one idempotent POST',()=>fixture(async f=>{
 await f.render(state());const baseline=await f.accept(0);
 await act(async()=>window.dispatchEvent(new Event('amplifier-reconnected')));assert.equal(f.calls.length,1);
 await f.render({...f.input(),revision:2,shellResources:baseline});assert.equal(f.calls.length,1);
 await act(async()=>window.dispatchEvent(new Event('amplifier-reconnected')));assert.equal(f.calls.length,1);
 await f.render({...f.input(),revision:3,shellResources:undefined});assert.equal(f.calls.length,2);
 assert.equal(f.calls[1].options.method,'POST');assert.equal(demandFor(f.calls[1]).demandId,demandFor(f.calls[0]).demandId);
 await f.accept(1);await f.render({...f.input(),revision:4});assert.equal(f.calls.length,2);
}));

test('hidden page releases resource interest then restores it without another bootstrap',()=>fixture(async f=>{
 await f.render(state());await f.accept(0);
 await act(async()=>{document.hidden=true;document.dispatchEvent(new Event('visibilitychange'))});
 assert.deepEqual(demandFor(f.calls[1]).resources,[]);await f.accept(1);
 assert.deepEqual(f.current().data.snapshots.chats.navigationResources,[]);
 assert.equal(f.current().data.snapshots.chats.recentNavigation,undefined);
 await act(async()=>{document.hidden=false;document.dispatchEvent(new Event('visibilitychange'))});
 assert.deepEqual(demandFor(f.calls[2]).resources,navigationResources(f.input()));await f.accept(2);
 assert.equal(f.calls.filter(call=>call.options.method!=='POST').length,1);
}));

test('a bootstrap key change fetches descriptors once even if its preceding state is still visible',()=>fixture(async f=>{
 await f.render(state());await f.accept(0);
 await f.render(state(undefined,{shellBootstrapKey:'bootstrap-2'}));assert.equal(f.calls.length,2);
 await f.accept(1);await f.render({...f.input(),revision:2});assert.equal(f.calls.length,2);
 // An explicit composition command may receive its newer descriptors before state.
 await act(async()=>{void f.current().refresh('composition')});
 const future=state(undefined,{shellBootstrapKey:'bootstrap-3'});await f.accept(2,future);
 await f.render({...f.input(),revision:3});assert.equal(f.calls.length,3);
 await f.render(future);assert.equal(f.calls.length,3);
}));

test('scope rejection is observable and does not retry until the authoritative scope changes',()=>fixture(async f=>{
 await f.render(state());await f.reply(0,{error:'Scope changed'},409);
 assert.match(f.current().error,/Scope changed/);
 for(let revision=2;revision<6;revision++)await f.render(state(undefined,{revision}));
 assert.equal(f.calls.length,1);
 await f.render(state({workSurface:'chats'}));assert.equal(f.calls.length,2);await f.accept(1);
}));

test('resource budget rejection is explicit rather than a permanent loading placeholder',()=>fixture(async f=>{
 await f.render(state());const demand=demandFor(f.calls[0]);
 await f.reply(0,{...descriptors(),shellResources:envelope(demand,f.input(),{instances:{},error:{code:'shell_resource_limit',message:'Narrow the requested pages.'}})});
 assert.equal(f.current().ready,true);assert.match(f.current().error,/Narrow/);
 assert.deepEqual(f.current().data.snapshots.chats.navigationResources,[]);assert.equal(f.calls.length,1);
}));

test('view receipts preserve committed edits until the resource stream catches up, without GETs',async()=>{
 let resolve;
 await fixture(async f=>{
  await f.render(state());const baseline=await f.accept(0),host=f.current().hostFor(instance);
  let operation;await act(async()=>{operation=host.dispatch('view.update',{patch:{navFilter:'new'}})});
  assert.equal(host.getSnapshot().view.navFilter,'new');
  await act(async()=>{resolve({accepted:true,result:{shellView:{instanceId:'chats',generation:1,viewRevision:2,view:{workSurface:'chat',navFilter:'new'}}}});await operation});
  await f.render({...f.input(),shellResources:baseline});assert.equal(host.getSnapshot().view.navFilter,'new');
  const caught=structuredClone(baseline);caught.instances.chats.stateRevision++;caught.instances.chats.resources.context={revision:3,value:{...baseline.instances.chats.resources.context.value,viewRevision:2,view:{workSurface:'chat',navFilter:'new'}}};
  await f.render({...f.input(),shellResources:caught});
  const changed=structuredClone(caught);changed.instances.chats.stateRevision++;changed.instances.chats.resources.context={revision:4,value:{...caught.instances.chats.resources.context.value,viewRevision:3,view:{workSurface:'chat',navFilter:'later'}}};
  await f.render({...f.input(),shellResources:changed});assert.equal(host.getSnapshot().view.navFilter,'later');assert.equal(f.calls.length,1);
 },{dispatch:()=>new Promise(done=>resolve=done)});
});


test('a descriptor change during a resource request cannot be lost behind its accepted demand',()=>fixture(async f=>{
 await f.render(state());await f.accept(0);
 await act(async()=>{void f.current().refresh()});
 await f.render(state(undefined,{shellBootstrapKey:'bootstrap-2'}));
 await f.accept(1,state());assert.equal(f.calls.length,3);
 assert.equal(f.calls[2].options.method,undefined);await f.accept(2);
 assert.equal(f.current().data.shellBootstrapKey,'bootstrap-2');
}));

test('failed view command rolls back only its private pending patch without a refresh',async()=>{
 let reject;
 await fixture(async f=>{
  await f.render(state());await f.accept(0);const host=f.current().hostFor(instance);
  let operation;await act(async()=>{operation=host.dispatch('view.update',{patch:{navFilter:'unsaved'}});operation.catch(()=>{})});
  assert.equal(host.getSnapshot().view.navFilter,'unsaved');
  await act(async()=>{reject(Error('Rejected'));await assert.rejects(operation,/Rejected/)});
  assert.equal(host.getSnapshot().view.navFilter,undefined);assert.equal(f.calls.length,1);
 },{dispatch:()=>new Promise((_,fail)=>reject=fail)});
});


test('bootstrap completion cannot install a generation already superseded by authoritative state',()=>fixture(async f=>{
 const older=state();await f.render(older);
 const newer=state(undefined,{shellBootstrapKey:'bootstrap-2'});await f.render(newer);
 await f.accept(0,older);
 assert.equal(f.current().data,null,'obsolete descriptors never mount');assert.equal(f.calls.length,2);
 await f.accept(1,newer);assert.equal(f.current().data.shellBootstrapKey,'bootstrap-2');
}));


test('a replaced component cannot apply its delayed view receipt to the new generation',async()=>{
 let resolve;
 await fixture(async f=>{
  await f.render(state());await f.accept(0);const old=f.current().hostFor(instance);
  let operation;await act(async()=>{operation=old.dispatch('view.update',{patch:{navFilter:'old'}})});
  const newer=state(undefined,{shellBootstrapKey:'bootstrap-2'});await f.render(newer);
  const resources=envelope(demandFor(f.calls[1]),newer);resources.instances.chats.generation=2;
  await f.reply(1,{...descriptors('bootstrap-2'),instanceGenerations:{chats:2},shellResources:resources});
  await act(async()=>{resolve({accepted:true,result:{shellView:{instanceId:'chats',generation:1,viewRevision:99,view:{navFilter:'obsolete'}}}});await operation});
  assert.equal(f.current().data.snapshots.chats.generation,2);assert.equal(f.current().hostFor(instance).getSnapshot().view.navFilter,undefined);
 },{dispatch:()=>new Promise(done=>resolve=done)});
});


test('a newer streamed view cannot be rewound by an older command receipt',async()=>{
 let resolve;
 await fixture(async f=>{
  await f.render(state());const baseline=await f.accept(0),host=f.current().hostFor(instance);
  let operation;await act(async()=>{operation=host.dispatch('view.update',{patch:{navFilter:'requested'}})});
  const newer=structuredClone(baseline);newer.instances.chats.stateRevision++;newer.instances.chats.resources.context={revision:3,value:{...baseline.instances.chats.resources.context.value,viewRevision:3,view:{workSurface:'chat',navFilter:'newer'}}};
  await f.render({...f.input(),shellResources:newer});
  await act(async()=>{resolve({accepted:true,result:{shellView:{instanceId:'chats',generation:1,viewRevision:2,view:{navFilter:'requested'}}}});await operation});
  assert.equal(host.getSnapshot().view.navFilter,'newer');assert.equal(f.current().data.snapshots.chats.viewRevision,3);assert.equal(f.calls.length,1);
 },{dispatch:()=>new Promise(done=>resolve=done)});
});


test('explicit builtin resource retry uses one POST and cannot turn a failed read into stale success',()=>fixture(async f=>{
 await f.render(state());await f.accept(0);const host=f.current().hostFor(instance);
 let retry;await act(async()=>{retry=host.refreshResources();retry.catch(()=>{})});
 assert.equal(f.calls[1].path,'/api/shell/resources');assert.equal(demandFor(f.calls[1]).reason,'manual');
 await f.reply(1,{error:'Temporarily unavailable'},503);await assert.rejects(retry,/could not be refreshed/);
 assert.equal(f.calls.length,2);
}));

for(const held of [false,true])test(`host restart replaces descriptors and rejects old-host resources${held?' while a read is pending':''}`,()=>fixture(async f=>{
 const original=state(undefined,{client:{hostInstanceId:'host-1'},shellBootstrapKey:undefined});
 await f.render(original);
 const initial=envelope(demandFor(f.calls[0]),state());
 await f.reply(0,{...descriptors(),shellResources:initial});
 if(held)await act(async()=>{void f.current().refresh()});
 const restarted=state(undefined,{client:{hostInstanceId:'host-2'},shellBootstrapKey:undefined});
 await act(async()=>window.dispatchEvent(new Event('amplifier-reconnected')));
 await f.render(restarted);
 assert.deepEqual(f.current().data.snapshots.chats.navigationResources,[],'old host pages immediately become pending');
 if(held)await f.reply(1,initial);
 const last=f.calls.length-1;
 assert.equal(f.calls[last].options.method,undefined,'new host requires descriptors, not a resource-only POST');
 const resources=envelope(demandFor(f.calls[last]),state(undefined,{shellBootstrapKey:'bootstrap-2'}),{hostInstanceId:'host-2'});
 await f.reply(last,{...descriptors('bootstrap-2'),hostInstanceId:'host-2',shellResources:resources});
 assert.equal(f.current().data.hostInstanceId,'host-2');assert.ok(f.current().data.snapshots.chats.navigationResources.length);
 const count=f.calls.length;
 await f.render({...restarted,revision:2,shellBootstrapKey:'bootstrap-2',shellResources:resources});
 assert.equal(f.calls.length,count,'the following authoritative baseline does not request descriptors again');
}));

test('a previous host cannot restore its acknowledged view after restart',async()=>{
 let resolve;
 await fixture(async f=>{
  await f.render(state(undefined,{client:{hostInstanceId:'host-1'}}));await f.accept(0);
  const host=f.current().hostFor(instance);let operation;
  await act(async()=>{operation=host.dispatch('view.update',{patch:{navFilter:'old intent'}})});
  const restarted=state(undefined,{client:{hostInstanceId:'host-2'},shellBootstrapKey:'bootstrap-2'});await f.render(restarted);
  const resources=envelope(demandFor(f.calls[1]),restarted,{hostInstanceId:'host-2'});
  await f.reply(1,{...descriptors('bootstrap-2'),hostInstanceId:'host-2',shellResources:resources});
  await act(async()=>{resolve({accepted:true,result:{shellView:{instanceId:'chats',generation:1,viewRevision:99,view:{navFilter:'obsolete'}}}});await operation});
  assert.equal(host.getSnapshot().view.navFilter,undefined);
  assert.equal(f.current().data.snapshots.chats.viewRevision,1);
  assert.equal(f.calls.length,2,'restart does not replay the old command');
 },{dispatch:()=>new Promise(done=>resolve=done)});
});

test('late pending HTTP cannot resurrect retry after an equal-value ready stream entry',()=>fixture(async f=>{
 await f.render(state());const baseline=await f.accept(0);
 await act(async()=>{void f.current().refresh()});
 const pending=structuredClone(baseline);pending.instances.chats.stateRevision=2;
 pending.instances.chats.pending={recentNavigation:{status:'retry',retryAfterMs:1000}};
 const ready=structuredClone(baseline);ready.instances.chats.stateRevision=3;
 await f.render({...f.input(),shellResources:ready});
 await f.reply(1,pending);
 assert.deepEqual(f.current().data.snapshots.chats.navigationResourcePending,{});
 assert.equal(f.current().data.snapshots.chats.recentNavigation.items[0].id,'first');
 assert.equal(f.calls.length,2,'pending state adds no polling or replay');
}));

for(const principal of ['principal-b',undefined])test(`principal ${principal?'replacement':'loss'} clears reading owners and rejects held old responses`,()=>fixture(async f=>{
 const original=state(undefined,{client:{hostInstanceId:'host-1',historyScope:'principal-a'}});
 await f.render(original);await f.accept(0,original);const oldHost=f.current().hostFor(instance);
 await act(async()=>{void f.current().refresh()});
 const changed=state(undefined,{client:{hostInstanceId:'host-1',historyScope:principal}});
 await f.render(changed);assert.equal(f.current().ready,false);assert.equal(oldHost.getSnapshot().recentNavigation,undefined);
 await f.accept(1,original);assert.equal(f.current().ready,false,'late old-owner read cannot restore rows');
 assert.equal(f.calls.length,3);assert.equal(f.calls[2].options.method,undefined,'identity change establishes a new baseline');
 await f.accept(2,changed);assert.equal(f.current().ready,true);
 assert.notEqual(f.current().hostFor(instance),oldHost,'secondary Recent cache gets a new owner');
}));
test('old-owner shell view receipt cannot publish private filters into the next principal',async()=>{
 let resolve;
 await fixture(async f=>{
  const original=state(undefined,{client:{hostInstanceId:'host-1',historyScope:'principal-a'}});
  await f.render(original);await f.accept(0,original);const old=f.current().hostFor(instance);let operation;
  await act(async()=>{operation=old.dispatch('view.update',{patch:{navFilter:'private prior filter'}})});
  const changed=state(undefined,{client:{hostInstanceId:'host-1',historyScope:'principal-b'}});
  await f.render(changed);await f.accept(1,changed);
  await act(async()=>{resolve({accepted:true,result:{shellView:{instanceId:'chats',generation:1,viewRevision:99,view:{navFilter:'private prior filter'}}}});await operation});
  assert.equal(f.current().data.snapshots.chats.view.navFilter,undefined);
  assert.equal(f.current().hostFor(instance).getSnapshot().view.navFilter,undefined);
 },{dispatch:()=>new Promise(done=>{resolve=done})});
});
test('old-owner queued commands fail before dispatch after the principal changes',async()=>{
 let resolve;const calls=[];
 await fixture(async f=>{
  const original=state(undefined,{client:{hostInstanceId:'host-1',historyScope:'principal-a'}});
  await f.render(original);await f.accept(0,original);const old=f.current().hostFor(instance);let first,queued;
  await act(async()=>{first=old.dispatch('view.update',{patch:{navFilter:'prior'}});queued=old.dispatch('workspace.rename',{id:'space',name:'do not send'});queued.catch(()=>{})});
  const changed=state(undefined,{client:{hostInstanceId:'host-1',historyScope:'principal-b'}});
  await f.render(changed);await f.accept(1,changed);
  await act(async()=>{resolve({accepted:true});await first;await assert.rejects(queued,/account changed/)});
  assert.equal(calls.length,1);assert.equal(calls[0].action,'shell.view.update');
  await assert.rejects(old.dispatch('workspace.rename',{id:'space',name:'still do not send'}),/account changed/);
  assert.equal(calls.length,1);
 },{dispatch:(action,args)=>{calls.push({action,args});return new Promise(done=>{resolve=done})}});
});
test('authentication expiry clears reading immediately and cannot reuse the old shell host',()=>fixture(async f=>{
 const original=state(undefined,{client:{hostInstanceId:'host-1',historyScope:'principal-a'}});
 await f.render(original);await f.accept(0,original);const old=f.current().hostFor(instance);
 await act(async()=>{void f.current().refresh()});await f.reply(1,{error:'Sign in required'},401);
 assert.equal(f.current().ready,false);assert.equal(old.getSnapshot().recentNavigation,undefined);
 await assert.rejects(old.dispatch('workspace.rename',{id:'space',name:'no'}),/account changed/);
 assert.equal(f.calls.length,3);
}));
test('old selection receipt cannot publish after its drawer-close continuation crosses accounts',async()=>{
 let closeDrawer;const calls=[];
 await fixture(async f=>{
  const original=state({workSurface:'chat',navPinned:false,navExpanded:true},{client:{hostInstanceId:'host-1',historyScope:'principal-a'}});
  await f.render(original);await f.accept(0,original);const old=f.current().hostFor(instance);let operation;
  await act(async()=>{operation=old.dispatch('session.select',{id:'chat-b'})});
  assert.equal(calls.length,2);assert.equal(typeof calls[1].meta.suggestionIsCurrent,'function');
  const changed=state(undefined,{client:{hostInstanceId:'host-1',historyScope:'principal-b'}});
  await f.render(changed);await f.accept(1,changed);
  assert.equal(calls[1].meta.suggestionIsCurrent(),false);
  await act(async()=>{closeDrawer({accepted:false});await operation});
  assert.equal(f.current().data.snapshots.chats.view.navFilter,undefined);
 },{dispatch:(action,args,meta)=>{
  calls.push({action,args,meta});
  return action==='view.update'?new Promise(resolve=>{closeDrawer=resolve}):Promise.resolve({accepted:true,result:{shellView:{instanceId:'chats',generation:1,viewRevision:99,view:{navFilter:'private prior drawer'}}}});
 }});
});

for(const replacement of ['none','host','pending-host','generation','context','browse','unmount'])test(`C39 failed row selection reports once only to current ${replacement} owner`,async()=>{
 let fail;const reported=[],commands=[];
 await fixture(async f=>{
  await f.render(state(undefined,{client:{hostInstanceId:'host-1'}}));await f.accept(0);
  const host=f.current().hostFor(instance);let result;
  await act(async()=>{result=host.dispatch('session.select',{id:'literal-target'}).catch(error=>({error}))});
  if(replacement==='host'||replacement==='pending-host'){
   const next=state(undefined,{client:{hostInstanceId:'host-2'},shellBootstrapKey:'bootstrap-2'});
   await f.render(next);const resources=envelope(demandFor(f.calls[1]),next,{hostInstanceId:'host-2'});
   if(replacement==='host')await f.reply(1,{...descriptors('bootstrap-2'),hostInstanceId:'host-2',shellResources:resources});
  }else if(replacement==='generation'){
   await act(async()=>{void f.current().refresh('composition')});
   const resources=envelope(demandFor(f.calls[1]),f.input());resources.instances.chats.generation=2;
   await f.reply(1,{...descriptors(),revision:2,instanceGenerations:{chats:2},shellResources:resources});
  }else if(replacement==='context'){
   const next=state(undefined,{client:{hostInstanceId:'host-1'},selectedSessionId:'another-context'});
   await f.render(next);if(f.calls.length>1)await f.accept(1,next);
  }else if(replacement==='browse'){
   const next=state({workSurface:'workspaces'},{client:{hostInstanceId:'host-1'}});
   await f.render(next);if(f.calls.length>1)await f.accept(1,next);
  }else if(replacement==='unmount'){
   await f.unmount();
  }
  await act(async()=>{fail(Error('Literal selection refused'));assert.equal((await result).error.message,'Literal selection refused')});
  assert.equal(reported.length,replacement==='none'?1:0);
  assert.equal(commands.length,1,'rejection is not retried or followed by close-navigation write');
 },{dispatch:(action,args)=>{commands.push([action,args]);return new Promise((resolve,reject)=>fail=reject)},connection:{onError:error=>reported.push(error.message)}});
});

test('C39 a newer same-host selection owns error reporting while both rejected caller promises remain rejected',async()=>{
 const failures=[],reports=[];
 await fixture(async f=>{
  await f.render(state());await f.accept(0);const host=f.current().hostFor(instance);let first,second;
  await act(async()=>{first=host.dispatch('session.select',{id:'first-target'}).catch(e=>e);second=host.dispatch('session.select',{id:'second-target'}).catch(e=>e)});
  await act(async()=>{failures[0](Error('Old selection'));assert.equal((await first).message,'Old selection')});assert.deepEqual(reports,[]);
  await act(async()=>{failures[1](Error('Current selection'));assert.equal((await second).message,'Current selection')});assert.deepEqual(reports,['Current selection']);
 },{dispatch:()=>new Promise((resolve,reject)=>failures.push(reject)),connection:{onError:e=>reports.push(e.message)}});
});
