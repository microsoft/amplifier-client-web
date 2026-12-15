// SH1-H-clients only: unchanged App -> real HTTP/useShell -> native EventSource.
// Run sequentially under the parent's UID-65534 runner and mandatory reaper.
// HOME105_OUTPUT is an absolute local JSON filename, not an upload destination.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {dirname,isAbsolute,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setImmediate as nextTurn} from 'node:timers/promises';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {createShellHttpFixture} from './shell-http-fixture.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const output=process.env.HOME105_OUTPUT;
assert.ok(output&&isAbsolute(output),'Set HOME105_OUTPUT to an absolute local JSON filename.');
assert.ok(!output.startsWith(root),'Keep runtime output outside the source checkout.');
await mkdir(dirname(output),{recursive:true});
const base='8ce77824f7c6e71ae73b49d97b275acb8efa18dd';
const kinds=['attention','unread','working','waiting','paused','idle'];
const alpha='home105-alpha',beta='home105-beta',selected='home105-current-idle';
const reviewId='completion:alpha-ready-1';
const firstFingerprint='home105-alpha-ready-occurrence-1';
const secondFingerprint='home105-alpha-ready-occurrence-2';
const drafts={A:'HOME105_PRIVATE_UNSENT_A_Ω',B:'HOME105_PRIVATE_UNSENT_B_Ω'};
const workspaces=[
 {id:alpha,name:'Alpha fixture workspace',path:'/literal-home105/alpha',available:true},
 {id:beta,name:'Beta fixture workspace',path:'/literal-home105/beta',available:true},
];
const literalRows=[
 ['alpha-ready-1','Alpha ready one',alpha,'unread'],
 ['alpha-ready-2','Alpha ready two',alpha,'unread'],
 ['alpha-ready-3','Alpha ready three',alpha,'unread'],
 ['alpha-attention','Alpha needs a decision',alpha,'attention'],
 ['alpha-working','Alpha running work',alpha,'working'],
 ['alpha-waiting','Alpha waiting work',alpha,'waiting'],
 ['alpha-paused','Alpha paused work',alpha,'paused'],
 ['alpha-idle','Alpha saved work',alpha,'idle'],
 ['beta-ready','Beta ready one',beta,'unread'],
 ['managed-ready','Managed ready one',null,'unread'],
 ['managed-idle','Managed saved one',null,'idle'],
 ['managed-idle-two','Managed saved two',null,'idle'],
].map(([id,title,workspaceId,kind])=>({id,title,workspaceId,kind,
 sessionKind:'root',workspace:workspaces.find(w=>w.id===workspaceId)?.path||null,
 workspaceName:workspaces.find(w=>w.id===workspaceId)?.name,
 location:{kind:workspaceId?'workspace':'managed'},status:kind==='working'?'working':kind==='paused'?'paused':'idle',
 recentActivityAt:1700000000,description:'Literal inert Home105 fixture row'}));
const activity=kind=>({kind,label:({attention:'Answer requested',unread:'New response',working:'Working',waiting:'Waiting for a result',paused:'Paused',idle:'Idle'})[kind]});
const report={kind:'HOME105_FULL_APP_HTTP_NATIVE_SSE_INERT',sourceBase:base,
 sourceBinding:'Authored against sourceBase; runtime file hashes are authoritative, not a claim that the runner HEAD equals sourceBase.',
 leaf:'SH1-H-clients',status:'running',cases:[],commands:[],attachments:[],requests:[],frames:[],
 nativeRequests:[],streamListeners:[],forbidden:[],pageErrors:[],cleanup:[],
 limits:[
  'Only SH1-H-clients and explicitly supplemental read-error characterization; not all 105 obligations.',
  'Synthetic literal loopback peer, not a Unified producer/provider/model/installed-artifact acceptance run.',
  'Reload creates a NEW writable clientId and uses persisted resumeClientId to copy its private view; it must not reuse a live writable identity.',
  'No Display preference mutation, actual host, credentials, private capture, screenshot, send/new-chat, microphone or OS action.',
  'The external mandatory runner/reaper is parent-owned; this file proves only the resource closure it observes.',
 ]};
const clients=new Map(),streams=new Map();
let revision=1,world=new Map(literalRows.filter(row=>row.kind==='unread').map(row=>[
 'completion:'+row.id,{id:'completion:'+row.id,sessionId:row.id,
  fingerprint:row.id==='alpha-ready-1'?firstFingerprint:'home105-occurrence:'+row.id,
  title:row.title,read:false},
]));
let vite,browser,origin,pendingRead;
const contexts=[];
const copy=value=>structuredClone(value);
const privateLeak=value=>Object.values(drafts).some(text=>JSON.stringify(value).includes(text));
const choices=view=>Object.fromEntries(['workHomeView','workHomeScope','workHomeQuery','workHomeFilter','workHomePages'].map(key=>[key,copy(view[key])]));
function initialView(label){return {mode:'chat',workSurface:'home',setupJourney:'done',
 navPinned:false,navExpanded:false,navAge:'all',navChatScope:'all',panel:null,
 canvasFocused:false,canvasControlsExpanded:false,canvasDraft:{},
 workHomeView:'brief',workHomeScope:'all',workHomeQuery:'',workHomeFilter:'all',workHomePages:{},
 draft:drafts[label]};}
function effectiveKind(row,items=world){return row.kind==='unread'&&items.get('completion:'+row.id)?.read?'idle':row.kind;}
function homeProjection(record){
 const view=record.view,scope=view.workHomeScope,query=view.workHomeQuery;
 const inScope=literalRows.filter(row=>(scope==='all'||scope==='managed'&&!row.workspaceId||scope===row.workspaceId)
  &&row.title.toLowerCase().includes(query.toLowerCase()));
 const groups=Object.fromEntries(kinds.map(kind=>{
  const rows=inScope.filter(row=>effectiveKind(row)===kind).map(({kind:unused,...row})=>row);
  const pages=Math.max(1,Math.ceil(rows.length/2)),index=Math.min(view.workHomePages[kind]||0,pages-1),start=index*2;
  return [kind,{items:rows.slice(start,start+2),total:rows.length,pages,index,start,end:Math.min(start+2,rows.length),
   scope,query,age:view.navAge,pageEpoch:record.epoch}];
 }));
 const workspace=workspaces.find(row=>row.id===scope)||null;
 return {workHome:{scope,requestedScope:scope,query,age:view.navAge,requestedPages:copy(view.workHomePages),
   groups,unavailable:false,revision,pageEpoch:record.epoch},
  workHomeContext:{scope,requestedScope:scope,workspace,unavailable:false},workHomePinnedScope:null,
  navigationActivityById:Object.fromEntries(literalRows.map(row=>[row.id,activity(effectiveKind(row))]))};
}
function appInput(record){
 const items=[...world.values()].map(copy),unread=items.filter(row=>!row.read);
 return {revision,settings:{workspace:'/literal-home105/alpha',bundle:'literal-inert'},runtime:{available:true},
  view:copy(record.view),home105DeliveryToken:record.deliveryToken,
  sessions:[{id:selected,title:'Literal retained current chat',sessionKind:'root',workspace:workspaces[0].path,
   workspaceId:alpha,status:'idle',historyManaged:true,historyLoaded:true,
   messages:[{id:'home105-retained-answer',role:'assistant',text:'Literal retained answer, no execution.'}],workers:[]}],
  selectedSessionId:selected,selectedWorkspaceId:alpha,workspaces:copy(workspaces),
  setup:{providers:[{id:'literal-inert',module:'provider-literal-inert',config:{default_model:'literal-no-execution'}}],
   providersLoadedAt:1,providersWorkspace:'/literal-home105/alpha'},canvas:{open:false},
  attention:{items,unread:unread.length,badgeUnread:unread.length,sessions:Object.fromEntries(unread.map(row=>[row.sessionId,1]))}};
}
function makeClient(id,label,previous){
 const record={id,label,view:previous?copy(previous.view):initialView(label),epoch:previous?.epoch||1,
  deliveryToken:'home105-attached',readMode:'forbid'};
 // One helper instance/registration per writable identity. Never share its
 // single-client closure between contexts or resurrect its old registration.
 record.shell=createShellHttpFixture(()=>appInput(record));clients.set(id,record);return record;
}
function decorate(value,record){
 const result=copy(value),projection=homeProjection(record);
 const envelope=result.shellResources||(result.instances&&result.bootstrapKey?result:null);
 if(envelope)for(const entry of Object.values(envelope.instances)){
  const resources=entry.resources,context=resources.context;
  if(context)Object.assign(context.value,projection);
  if(resources.workspaceShortcuts)resources.workspaceShortcuts.value={navigationAge:record.view.navAge,
   workspaceShortcuts:workspaces.map(row=>({...row,workspaceId:row.id}))};
  if(resources.workHome)resources.workHome.value={workHome:projection.workHome};
 }
 return result;
}
const snapshot=record=>decorate(record.shell.state(),record);
function writeFrame(record,value,reason){
 for(const [res,listener] of streams)if(listener.clientId===record.id&&!res.destroyed){
  res.write('event: state\ndata: '+JSON.stringify(value)+'\n\n');listener.frames++;
  report.frames.push({clientId:record.id,listenerId:listener.id,reason,revision:value.revision,
   epoch:value.shellResources?.instances?.chats?.resources?.workHome?.value?.workHome?.pageEpoch??null,
   view:choices(value.view),fingerprint:value.attention.items.find(row=>row.id===reviewId)?.fingerprint,
   read:value.attention.items.find(row=>row.id===reviewId)?.read});
 }
}
function publish(reason){for(const record of clients.values())writeFrame(record,snapshot(record),reason);}
function updateView(record,patch){record.view={...record.view,...copy(patch)};record.epoch++;revision++;publish('view.update');}
const json=(res,value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
function validatePatch(patch){
 assert.ok(patch&&typeof patch==='object'&&!Array.isArray(patch));
 const allowed=['workHomeView','workHomeScope','workHomeQuery','workHomeFilter','workHomePages','notice'];
 assert.ok(Object.keys(patch).every(key=>allowed.includes(key)),'Unapproved view patch');
 if('workHomeView'in patch)assert.ok(['brief','focus','studio'].includes(patch.workHomeView));
 if('workHomeScope'in patch)assert.ok(['all','managed',alpha,beta].includes(patch.workHomeScope));
 if('workHomeQuery'in patch)assert.ok(['','Alpha','Alpha ready','Managed'].includes(patch.workHomeQuery));
 if('workHomeFilter'in patch)assert.ok(['all','unread','idle'].includes(patch.workHomeFilter));
 if('workHomePages'in patch){assert.ok(patch.workHomePages&&!Array.isArray(patch.workHomePages));for(const [key,value] of Object.entries(patch.workHomePages))assert.ok(kinds.includes(key)&&[0,1].includes(value));}
 if('notice'in patch)assert.equal(patch.notice,null);
}
async function middleware(req,res,next){
 const url=new URL(req.url,'http://literal-home105');if(!url.pathname.startsWith('/api/'))return next();
 try{
  let text='';for await(const chunk of req){text+=chunk;assert.ok(text.length<1000000,'Bounded literal request only');}
  const body=text?JSON.parse(text):{};
  assert.equal(privateLeak(body),false,'Private unsent draft leaked into outbound HTTP');
  const clientId=url.searchParams.get('clientId')||req.headers['x-amplifier-client'];
  report.requests.push({method:req.method,path:url.pathname,clientId,action:body.action||null});
  if(url.pathname==='/api/clients/attach'&&req.method==='POST'){
   assert.equal(body.kind,'web');assert.equal(body.protocolVersion,1);assert.equal(body.clientId,clientId);
   assert.match(clientId,/^[0-9a-f-]{36}$/);assert.equal(clients.has(clientId),false,'Writable identity reused');
   const previous=body.resumeClientId?clients.get(body.resumeClientId):null;
   if(body.resumeClientId)assert.ok(previous,'Unknown resume identity');
   const label=previous?.label||(clients.size===0?'A':'B');assert.ok(previous||clients.size<2,'Unexpected third initial client');
   const record=makeClient(clientId,label,previous);
   const reply=record.shell.response({url:()=>url.href,postDataJSON:()=>body});
   assert.equal(reply.clientId,clientId);assert.deepEqual(reply.transports,[]);
   report.attachments.push({clientId,resumeClientId:body.resumeClientId||null,label,epoch:record.epoch,view:choices(record.view)});
   return json(res,reply);
  }
  const record=clients.get(clientId);assert.ok(record,'Route requires an attached exact clientId');
  if(url.pathname==='/api/events'&&req.method==='GET'){
   assert.equal(url.searchParams.get('transport'),'delta-v1');assert.match(req.headers.accept||'',/text\/event-stream/);
   res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});res.flushHeaders();
   const listener={id:'home105-stream-'+(report.streamListeners.length+1),clientId,opened:true,closed:false,frames:0,transport:'native HTTP SSE'};
   streams.set(res,listener);report.streamListeners.push(listener);
   res.once('close',()=>{listener.closed=true;streams.delete(res);});writeFrame(record,snapshot(record),'stream-baseline');return;
  }
  if(url.pathname==='/api/state'&&req.method==='GET')return json(res,snapshot(record));
  if((url.pathname==='/api/shell'&&req.method==='GET')||(url.pathname==='/api/shell/resources'&&req.method==='POST')){
   const value=record.shell.response({url:()=>url.href,postDataJSON:()=>body});assert.ok(value);return json(res,decorate(value,record));
  }
  if(url.pathname==='/api/actions'&&req.method==='GET')return json(res,[]);
  if(url.pathname==='/api/view'&&req.method==='POST'){
   assert.equal(body.clientId,clientId);return json(res,{accepted:true}); // Inert, private-input-free visible-view report only.
  }
  if(url.pathname==='/api/actions'&&req.method==='POST'){
   const command={clientId,...copy(body),receivedRevision:revision,receivedEpoch:record.epoch};report.commands.push(command);
   if(body.action==='appearance.preferences.read')return json(res,record.shell.response({url:()=>url.href,postDataJSON:()=>body}));
   if(body.action==='theme.list')return json(res,{accepted:true,result:{items:[],errors:[]}});
   if(body.action==='shell.report'){assert.equal(body.args.clientId,clientId);return json(res,{accepted:true,result:{recorded:true}});}
   assert.ok(typeof body.id==='string'&&body.id.length>0,'Meaningful actions require their real request ID');
   if(body.action==='view.update'){
    assert.deepEqual(Object.keys(body.args),['patch']);validatePatch(body.args.patch);updateView(record,body.args.patch);
    return json(res,{accepted:true,state:snapshot(record)});
   }
   if(body.action==='attention.read'){
    const expected=record.readMode==='delay-first'?firstFingerprint:secondFingerprint;
    assert.deepEqual(body.args,{ids:[reviewId],fingerprints:{[reviewId]:expected}});
    assert.equal(world.get(reviewId).fingerprint,expected);assert.equal(world.get(reviewId).read,false);
    if(record.readMode==='delay-first'){
     assert.equal(pendingRead,undefined);world.set(reviewId,{...world.get(reviewId),read:true});revision++;
     for(const client of clients.values())client.epoch++;
     // The exact old occurrence was accepted, but BOTH its HTTP receipt and
     // historical state frame are withheld until newer Home choices arrive.
     pendingRead={record,res,id:body.id,args:copy(body.args),state:snapshot(record)};
     command.disposition='accepted-old-occurrence-response-delayed';return;
    }
    if(record.readMode==='refuse'){command.disposition='HTTP409-no-application';return json(res,{accepted:false,error:'HOME105 literal read refusal'},409);}
    if(record.readMode==='malformed'){command.disposition='malformed-HTTP200-unconfirmed-no-application';res.writeHead(200,{'Content-Type':'application/json'});res.end('{HOME105 unreadable acknowledgement');return;}
    if(record.readMode==='failure'){command.disposition='HTTP500-no-application';return json(res,{accepted:false,error:'HOME105 literal read failure'},500);}
   }
   report.forbidden.push({clientId,action:body.action});return json(res,{accepted:false,error:'HOME105 forbids this action'},403);
  }
  report.forbidden.push({method:req.method,path:url.pathname});return json(res,{accepted:false,error:'HOME105 route not allowed'},403);
 }catch(error){report.forbidden.push({path:url.pathname,error:error.message});if(!res.headersSent)json(res,{accepted:false,error:'HOME105 protocol assertion: '+error.message},500);else res.end();}
}
const home=page=>page.locator('.a-adaptive-home[data-landing="home"]');
async function inspect(page){return page.evaluate(({reviewId,drafts})=>{
 const state=window.amplifier.getState(),shell=window.amplifier.getShellState(),work=shell.snapshots?.chats?.workHome;
 const keys=['workHomeView','workHomeScope','workHomeQuery','workHomeFilter','workHomePages'];
 return {clientId:state.client.id,revision:state.revision,deliveryToken:state.home105DeliveryToken,
  view:Object.fromEntries(keys.map(key=>[key,state.view[key]])),selectedSessionId:state.selectedSessionId,
  draftA:state.view.draft===drafts.A,draftB:state.view.draft===drafts.B,
  occurrence:state.attention.items.find(row=>row.id===reviewId),
  resource:work?{scope:work.scope,requestedScope:work.requestedScope,query:work.query,age:work.age,
   requestedPages:work.requestedPages,pageEpoch:work.pageEpoch,unread:work.groups.unread.total}:null,
  nativeEventSource:/\[native code\]/.test(Function.prototype.toString.call(window.EventSource)),
  fixtureEventShim:typeof window.fixtureEventState!=='undefined'||typeof window.emitFixtureState!=='undefined'};
 },{reviewId,drafts});}
async function ready(page){await expect(page.locator('#amp-one[data-app-connection="connected"]')).toBeVisible();await expect(home(page)).toBeVisible();await expect(home(page)).not.toContainText('Loading your work\u2026');}
async function chooseLayout(page,label){const mode=label==='Overview'?'brief':label==='One at a time'?'focus':label.toLowerCase();await home(page).getByRole('group',{name:'Work view',exact:true}).getByRole('button',{name:label,exact:true}).click();await expect(home(page)).toHaveAttribute('data-view',mode);await expect.poll(async()=>clients.get((await inspect(page)).clientId).view.workHomeView).toBe(mode);}
async function chooseScope(page,value){await home(page).getByRole('combobox',{name:'Work scope',exact:true}).selectOption(value);await expect(home(page).getByRole('searchbox',{name:'Search your work',exact:true})).toHaveValue('');await expect.poll(async()=>(await inspect(page)).resource?.scope).toBe(value);}
async function search(page,value){await home(page).getByRole('searchbox',{name:'Search your work',exact:true}).fill(value);await expect.poll(async()=>(await inspect(page)).resource?.query).toBe(value);}
async function filter(page,name,value){await home(page).getByRole('group',{name:'Filter work',exact:true}).getByRole('button',{name:new RegExp('^'+name)}).click();await expect.poll(async()=>clients.get((await inspect(page)).clientId).view.workHomeFilter).toBe(value);await expect.poll(async()=>(await inspect(page)).view.workHomeFilter).toBe(value);}
async function checkView(page,expected,label){
 await expect.poll(async()=>(await inspect(page)).view).toEqual(expected);
 await expect(home(page)).toHaveAttribute('data-view',expected.workHomeView);
 await expect(home(page).getByRole('searchbox',{name:'Search your work',exact:true})).toHaveValue(expected.workHomeQuery);
 await expect(home(page).getByRole('combobox',{name:'Work scope',exact:true})).toHaveValue(expected.workHomeScope);
 const saved=await inspect(page);assert.equal(saved['draft'+label],true);assert.equal(saved['draft'+(label==='A'?'B':'A')],false);
 assert.equal(saved.selectedSessionId,selected);assert.equal(saved.nativeEventSource,true);assert.equal(saved.fixtureEventShim,false);
 assert.equal(saved.resource.requestedScope,expected.workHomeScope);assert.equal(saved.resource.query,expected.workHomeQuery);
 assert.deepEqual(saved.resource.requestedPages,expected.workHomePages);
 assert.deepEqual(choices(clients.get(saved.clientId).view),expected,'Persisted server view, not only optimistic paint');
 return saved;
}
async function runCase(id,expected,fn,dependency){
 const row={leaf:id.startsWith('clients-')?'SH1-H-clients':null,id,expected,status:'running',commandStart:report.commands.length};report.cases.push(row);
 if(dependency&&report.cases.find(item=>item.id===dependency)?.status!=='passed'){row.status='blocked';row.reason='Dependent case did not pass: '+dependency;return;}
 try{row.observed=await fn();row.status='passed';}catch(error){
  row.status='failed';row.error=error.message;row.observedOnFailure={};
  for(const [label,page] of [['A',pageA],['B',pageB]])try{row.observedOnFailure[label]=await inspect(page);}catch(unavailable){row.observedOnFailure[label]={unavailable:unavailable.message};}
 }
 finally{row.commands=report.commands.slice(row.commandStart);}
}
let pageA,pageB;
const viewA={workHomeView:'brief',workHomeScope:alpha,workHomeQuery:'Alpha',workHomeFilter:'unread',workHomePages:{}};
const viewB={workHomeView:'focus',workHomeScope:'managed',workHomeQuery:'Managed',workHomeFilter:'idle',workHomePages:{}};
const laterA={workHomeView:'brief',workHomeScope:alpha,workHomeQuery:'Alpha ready',workHomeFilter:'unread',workHomePages:{unread:1}};
try{
 assert.equal(process.getuid?.(),65534,'Run only in the parent-owned UID-65534 isolated runner with mandatory reaper.');
 assert.ok(Number(process.versions.node.split('.')[0])>=22,'Use the maintained Node 22+ runtime.');
 report.runtime={node:process.version,uid:process.getuid()};
 const files=['src/main.jsx','src/api.js','src/state-stream.js','src/adaptive-work.jsx','src/adaptive-work.js','src/adaptive-work.css','src/work-shell.jsx','src/shell/runtime.jsx','src/shell/resources.js','tests/shell-http-fixture.mjs','tests/home105-consumer-browser.mjs','package-lock.json','build-inputs.lock.json'];
 report.hashes=Object.fromEntries(await Promise.all(files.map(async path=>[path,createHash('sha256').update(await readFile(join(root,path))).digest('hex')])));
 vite=await createServer({configFile:false,root,cacheDir:join(dirname(output),'home105-consumer-vite-cache'),
  server:{host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{entries:['index.html'],include:['react','react-dom/client','react/jsx-dev-runtime']},
  plugins:[{name:'home105-private-keyed-http-native-sse',configureServer(server){server.middlewares.use(middleware);}}]});
 await vite.listen();origin=vite.resolvedUrls.local[0];report.origin=origin;
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',
  args:['--renderer-process-limit=2','--no-zygote','--no-sandbox','--disable-dev-shm-usage']});
 for(const label of ['A','B']){
  const context=await browser.newContext({viewport:{width:1440,height:1000}});contexts.push({label,context,closed:false});
  context.on('close',()=>{contexts.find(row=>row.context===context).closed=true;});
  await context.route('**/*',route=>new URL(route.request().url()).origin===new URL(origin).origin?route.continue():(report.forbidden.push({label,offOrigin:true}),route.abort()));
  const page=await context.newPage();page.setDefaultTimeout(12000);
  page.on('pageerror',error=>report.pageErrors.push({label,message:error.message}));
  page.on('request',request=>{if(new URL(request.url()).pathname==='/api/events')report.nativeRequests.push({label,url:request.url(),resourceType:request.resourceType()});});
  if(label==='A')pageA=page;else pageB=page;
 }
 await runCase('clients-independent-home-choices','Two full App clients use independent per-client HTTP and native SSE resources; literal unsent drafts stay private.',async()=>{
  await pageA.goto(origin);await ready(pageA);await pageB.goto(origin);await ready(pageB);
  await chooseScope(pageA,alpha);await search(pageA,'Alpha');await filter(pageA,'Ready for you','unread');await chooseLayout(pageA,'Overview');
  await chooseScope(pageB,'managed');await search(pageB,'Managed');await filter(pageB,'Pick up again','idle');await chooseLayout(pageB,'One at a time');
  const a=await checkView(pageA,viewA,'A'),b=await checkView(pageB,viewB,'B');assert.notEqual(a.clientId,b.clientId);
  await expect(home(pageA).locator('[data-session-id="alpha-ready-1"]')).toBeVisible();
  await expect(home(pageB).locator('[data-session-id="managed-idle"]')).toBeVisible();
  for(const [label,value] of [['A',a],['B',b]]){
   assert.ok(report.nativeRequests.some(row=>row.label===label&&row.resourceType==='eventsource'&&new URL(row.url).searchParams.get('clientId')===value.clientId));
   assert.ok(report.streamListeners.some(row=>row.clientId===value.clientId&&row.frames>0));
  }
  return {a,b,perClientAdapters:clients.size,nativeEventSourceUnreplaced:true,offOriginRequests:0};
 });
 await runCase('clients-delayed-old-read','An accepted exact old occurrence and stale native SSE/HTTP snapshot cannot overwrite newer query/layout/page or a newer unread occurrence in either client.',async()=>{
  const beforeA=await inspect(pageA),beforeB=await inspect(pageB),record=clients.get(beforeA.clientId);record.readMode='delay-first';
  await home(pageA).getByRole('button',{name:'Mark response reviewed: Alpha ready one',exact:true}).click();
  await expect.poll(()=>!!pendingRead).toBe(true);assert.equal(pendingRead.record.id,beforeA.clientId);
  assert.deepEqual(pendingRead.args,{ids:[reviewId],fingerprints:{[reviewId]:firstFingerprint}});
  const oldRevision=pendingRead.state.revision,oldEpoch=pendingRead.state.shellResources.instances.chats.resources.workHome.value.workHome.pageEpoch;
  await chooseLayout(pageA,'One at a time');await chooseLayout(pageA,'Overview');
  world.set(reviewId,{...world.get(reviewId),fingerprint:secondFingerprint,read:false});revision++;
  for(const client of clients.values())client.epoch++;publish('new-occurrence-2');
  await search(pageA,'Alpha ready');await filter(pageA,'Ready for you','unread');
  await home(pageA).getByRole('region',{name:'Ready for you',exact:true}).getByRole('button',{name:'Next',exact:true}).click();
  const newerA=await checkView(pageA,laterA,'A');assert.ok(newerA.revision>oldRevision);assert.ok(newerA.resource.pageEpoch>oldEpoch);
  await expect(home(pageA).locator('[data-session-id="alpha-ready-3"]')).toBeVisible();
  const activeListeners=[...streams.values()].filter(listener=>listener.clientId===record.id);
  assert.equal(activeListeners.length,1,'The old frame and fence need one observed, live native stream');
  const listener=activeListeners[0];
  const response=pageA.waitForResponse(reply=>reply.url().endsWith('/api/actions')&&reply.request().postDataJSON()?.id===pendingRead.id);
  writeFrame(record,pendingRead.state,'delayed-old-read-sse');
  json(pendingRead.res,{accepted:true,state:pendingRead.state,result:{reviewed:[{id:reviewId,fingerprint:firstFingerprint}]}});
  await (await response).finished();await pageA.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  record.deliveryToken='home105-after-delayed-old-read-fence';writeFrame(record,snapshot(record),'post-stale-fence');
  await expect.poll(async()=>(await inspect(pageA)).deliveryToken).toBe('home105-after-delayed-old-read-fence');
  assert.equal(listener.closed,false,'A reconnect must not masquerade as consumption of the stale-frame sequence');
  assert.ok(report.frames.some(frame=>frame.listenerId===listener.id&&frame.reason==='delayed-old-read-sse'&&frame.revision===oldRevision));
  const a=await checkView(pageA,laterA,'A'),b=await checkView(pageB,viewB,'B');
  for(const value of [a,b]){assert.equal(value.occurrence.fingerprint,secondFingerprint);assert.equal(value.occurrence.read,false);}
  assert.equal(b.clientId,beforeB.clientId);assert.deepEqual(b.view,beforeB.view);
  assert.equal(report.commands.filter(row=>row.action==='attention.read').length,1,'No read replay');
  const command=report.commands.find(row=>row.action==='attention.read');record.readMode='forbid';
  return {exactRequestId:command.id,wireArgs:command.args,oldRevision,oldEpoch,nativeListenerId:listener.id,newerA,a,b,staleFrameFollowedByInOrderNativeFence:true};
 },'clients-independent-home-choices');
 await runCase('clients-reload-private-view','Actual reload persists previous identity as resumeClientId, creates fresh independent writable identities, and restores the appropriate server-owned private Home view and unsent draft.',async()=>{
  const beforeA=await inspect(pageA),beforeB=await inspect(pageB);
  await pageA.reload();await ready(pageA);const a=await checkView(pageA,laterA,'A');
  assert.notEqual(a.clientId,beforeA.clientId);assert.equal(report.attachments.find(row=>row.clientId===a.clientId).resumeClientId,beforeA.clientId);
  await checkView(pageB,viewB,'B');
  await pageB.reload();await ready(pageB);const b=await checkView(pageB,viewB,'B');
  assert.notEqual(b.clientId,beforeB.clientId);assert.equal(report.attachments.find(row=>row.clientId===b.clientId).resumeClientId,beforeB.clientId);
  assert.notEqual(a.clientId,b.clientId);assert.deepEqual(new Set([beforeA.clientId,beforeB.clientId,a.clientId,b.clientId]).size,4);
  for(const [page,value,label] of [[pageA,a,'A'],[pageB,b,'B']]){
   assert.equal(await page.evaluate(()=>sessionStorage.getItem('amplifier.clientId')),value.clientId);
   assert.ok(report.nativeRequests.some(row=>row.label===label&&row.resourceType==='eventsource'&&new URL(row.url).searchParams.get('clientId')===value.clientId));
   assert.ok(report.streamListeners.some(row=>row.clientId===value.clientId&&row.frames>0));
  }
  return {beforeA,beforeB,a,b,resumeCreatesCopiesNotSharedWritableIdentity:true,draftNeverPosted:true};
 },'clients-delayed-old-read');
 for(const [mode,message] of [['refuse','HOME105 literal read refusal'],['malformed','The server returned an unexpected response (200).'],['failure','HOME105 literal read failure']]){
  await runCase('supplemental-read-'+mode,'Actual App alert is visible; refused/invalid/failed exact read stays unread. No component-only card alert claim.',async()=>{
   await ready(pageA);await chooseScope(pageA,alpha);await search(pageA,'Alpha ready');await filter(pageA,'Ready for you','unread');await chooseLayout(pageA,'Overview');
   const before=await inspect(pageA),record=clients.get(before.clientId);record.readMode=mode;
   const count=report.commands.filter(row=>row.action==='attention.read').length;
   await home(pageA).getByRole('button',{name:'Mark response reviewed: Alpha ready one',exact:true}).click();
   const appAlert=pageA.locator('#amp-one > .a-alert[role="alert"]').filter({hasText:message});await expect(appAlert).toBeVisible();
   const review=home(pageA).getByRole('button',{name:'Mark response reviewed: Alpha ready one',exact:true});await expect(review).toBeEnabled();
   const after=await inspect(pageA);assert.equal(after.occurrence.fingerprint,secondFingerprint);assert.equal(after.occurrence.read,false);
   const calls=report.commands.filter(row=>row.action==='attention.read');assert.equal(calls.length,count+1);
   assert.deepEqual(calls.at(-1).args,{ids:[reviewId],fingerprints:{[reviewId]:secondFingerprint}});
   const cardAlertCount=await home(pageA).locator('[data-session-id="alpha-ready-1"] [role="alert"]').count();
   const observation={requestId:calls.at(-1).id,wireArgs:calls.at(-1).args,disposition:calls.at(-1).disposition,
    actualAppAlertVisible:true,cardAlertCount,before,after,unreadKept:true};
   // This real app control dismisses only the error; it never retries the read.
   await appAlert.getByRole('button',{name:'Dismiss error',exact:true}).click();await expect(appAlert).toHaveCount(0);record.readMode='forbid';return observation;
  },'clients-delayed-old-read');
 }
 assert.deepEqual(report.forbidden,[]);assert.deepEqual(report.pageErrors,[]);
 assert.equal(report.commands.some(row=>/^(conversation\.|session\.(create|draft)|provider|model|call\.|voice\.|computer\.)/.test(row.action)),false);
 assert.equal(privateLeak(report.commands),false);report.privateOutboundLeaks=0;
 assert.ok(report.cases.every(row=>row.status==='passed'),'One or more bounded cases failed or were blocked.');report.status='passed';
}catch(error){report.status='failed';report.error=error.message;}
finally{
 for(const item of contexts){const row={resource:'context-'+item.label,attempted:true,closed:false};report.cleanup.push(row);try{await item.context.close();row.closed=item.closed;}catch(error){row.error=error.message;}}
 const browserRow={resource:'browser',attempted:!!browser,closed:false};report.cleanup.push(browserRow);
 if(browser)try{await browser.close();browserRow.closed=!browser.isConnected();}catch(error){browserRow.error=error.message;}
 const streamRow={resource:'SSE streams and close listeners',attempted:true,closed:false};report.cleanup.push(streamRow);
 try{
  if(pendingRead&&!pendingRead.res.writableEnded)json(pendingRead.res,{accepted:false,error:'HOME105 parent test ending'},409);
  for(const res of streams.keys())res.end();
  for(let tries=0;tries<100&&streams.size;tries++)await nextTurn();
  streamRow.remaining=streams.size;streamRow.closed=streams.size===0&&report.streamListeners.every(row=>row.closed);
 }catch(error){streamRow.error=error.message;}
 const viteRow={resource:'Vite HTTP listener',attempted:!!vite,closed:false};report.cleanup.push(viteRow);
 if(vite)try{await vite.close();viteRow.closed=vite.httpServer?.listening===false;viteRow.listening=vite.httpServer?.listening??null;}catch(error){viteRow.error=error.message;}
 if(report.cleanup.some(row=>row.attempted&&!row.closed))report.status='failed';
 await writeFile(output,JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({output,status:report.status,cases:report.cases.map(row=>({id:row.id,status:row.status})),
  forbidden:report.forbidden.length,pageErrors:report.pageErrors.length,cleanup:report.cleanup}));
}
if(report.status!=='passed')process.exitCode=1;
