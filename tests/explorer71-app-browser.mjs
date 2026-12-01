// Exact public App, real loopback HTTP + native EventSource, synthetic inert producer.
import {startStaticPeer,resourceCheckpoint} from './explorer71-static-peer.mjs';
import {chromium,expect} from '@playwright/test';
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {createShellHttpFixture} from './shell-http-fixture.mjs';
import {chatPage} from '../src/chat-navigation.js';
import {listMatcher} from '../src/list-filter.js';
import {shellScope} from '../src/shell/resources.js';
import {runExplorerResourceRemainders} from './explorer71-resource-remainders.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),out=process.env.EXPLORER71_OUT||'output/explorer71-app';await mkdir(out,{recursive:true});
const selected=process.env.EXPLORER71_CASES?.split(',');
const provider={id:'inert',info:{display_name:'Literal',config_fields:[]},configSchema:{fields:[]}},catalog={configurationRevision:0,nextMessageRevision:0,providers:[provider],effective:{instance:'inert',model:'never-call'}};
const report={tier:'FULL_PRODUCTION_APP_REAL_HTTP_NATIVE_SSE_INERT_PRODUCER_NOT_LIVE_UNIFIED',cases:[],pageErrors:[],forbidden:[],offOrigin:[],events:[]};
const streams=new Set();let state,adapter,vite,browser,context,page,origin,current,mode='normal',heldResourceReads=[],staleSearchPage=null,heldArchive=null,heldArchiveProjection=null;
let fixtureIdentity,resourcePending={},resourceOmitted=new Set(),holdResourcePosts=false,resourceReads=[];
function bindFixtureIdentity(input){
 const value=structuredClone(input),id=fixtureIdentity;
 const envelope=entry=>{
  if(!entry)return;
  entry.hostInstanceId=id.host;entry.bootstrapKey=id.bootstrap;
  for(const instance of Object.values(entry.instances||{})){
   instance.generation=id.generation;
   const scope=instance.resources?.context?.value?.recentScope;if(scope)scope.generation=id.generation;
   const recent=instance.resources?.recentNavigation?.value?.recentNavigation?.scope;if(recent)recent.generation=id.generation;
   for(const [resource,pending]of Object.entries(resourcePending))if(instance.resources?.[resource])instance.pending[resource]=pending;
   for(const resource of resourceOmitted)delete instance.resources?.[resource];
  }
 };
 if(value.instances&&value.scope)envelope(value);
 if(value.shellResources)envelope(value.shellResources);
 if(value.instanceGenerations)value.instanceGenerations=Object.fromEntries(Object.keys(value.instanceGenerations).map(k=>[k,id.generation]));
 if(value.shellBootstrapKey)value.shellBootstrapKey=id.bootstrap;
 if(value.hostInstanceId)value.hostInstanceId=id.host;
 if(value.client?.hostInstanceId)value.client.hostInstanceId=id.host;
 return value;
}
function reset(surface='chats'){
 fixtureIdentity={host:'fixture-shell-host',bootstrap:'fixture-shell-bootstrap',generation:0};resourcePending={};resourceOmitted=new Set();holdResourcePosts=false;resourceReads=[];
 const w={id:'w',name:'Project',path:'/literal/project',available:true};
 state={revision:1,settings:{workspace:w.path},runtime:{available:true},view:{mode:'chat',workSurface:surface,setupJourney:'done',navPinned:false,navExpanded:false,navAge:'all',navRecentView:{navShowAgentCreated:true},draft:'Private synthetic retained draft'},selectedSessionId:'c0',selectedWorkspaceId:'w',workspaces:[w,{...w,id:'other',name:'Other',path:'/literal/other'}],sessions:Array.from({length:65},(_,i)=>({id:'c'+i,title:'Report '+String(i).padStart(3,'0'),description:'Quarter '+i,sessionKind:'root',workspace:w.path,workspaceId:'w',location:{kind:'workspace'},status:'idle',historyManaged:true,historyLoaded:true,messages:[{id:'message-'+i,role:'assistant',text:'Literal saved conversation'}],workers:[],recentActivityAt:1000-i})),setup:{providers:[provider],providersLoadedAt:1,providersWorkspace:w.path},registeredBundles:[{value:'work',label:'Work'}],runtimeControl:{c0:{'configuration.catalog':catalog}},canvas:{open:false},modelCapacity:{revision:0,maxWaitingCalls:256,waitTimeoutSeconds:0},attention:{sessions:{},items:[]},library:{bounded:true,workspaceCount:2},workspaceExplorer:{mode:'recent',archive:'active',filter:'',page:1,pages:1,start:0,end:2,totalRows:2,totalWorkspaces:2,breadcrumbs:[],parentPath:null,rows:[{workspaceId:'w',name:'Project',path:w.path,chatCount:65,available:true,canBrowse:true},{workspaceId:'other',name:'Project',path:'/literal/other',chatCount:0,available:true}]}};
 adapter=createShellHttpFixture(()=>state,{contextValue:(context,input)=>({...context,library:{bounded:true,workspaceCount:2},conversationOrganization:input.conversationOrganization||{archived:{},archivedCount:0}}),resourceValue:(name,value,input)=>{
  if(name==='sidebarSearch'){
   const view={...input.view,...input.view.navRecentView,navAge:input.view.navAge||'all',navChatScope:'all'};
   const projection=chatPage({...input,view,library:{},sidebarNavigation:undefined},w,{section:'search'});
   projection.items=projection.items.map(row=>({...row,archived:Object.hasOwn(input.conversationOrganization?.archived||{},row.id)}));
   return {sidebarNavigation:{search:projection,recentView:{}}};
  }
  if(name==='workspaceExplorer'||name==='workspaceShortcuts')return {...value,navigationAge:input.view.navAge||'all'};
  return value;
 }});
}
const frame=()=>{const s=bindFixtureIdentity(adapter.state());if(mode==='hold-search'&&s.shellResources){
 for(const entry of Object.values(s.shellResources.instances)){
  if(entry.resources.sidebarSearch&&staleSearchPage){entry.resources.sidebarSearch.value={sidebarNavigation:{search:structuredClone(staleSearchPage)}};entry.pending.sidebarSearch={status:'pending'};}
 }
 }return {...s,client:{...s.client,historyScope:'explorer71-scope'}}};
function emit(){const f=frame();for(const s of streams)s.write('event: state\ndata: '+JSON.stringify(f)+'\n\n');report.events.push({event:'state',revision:f.revision,route:f.view.workSurface,query:f.view.navRecentView?.navFilter,workspaceQuery:f.workspaceExplorer.filter});}
const json=(res,value,status=200)=>{if(res.destroyed)return;res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value))};
const allowed=new Set(['view.update','shell.view.update','session.select','session.draft','session.archive','session.restore','workspace.starters.list','shell.report','appearance.client.report','appearance.preferences.read','theme.list','configuration.defaults','providers.list','bundles.list','runtime.control','externalAgents.list','modelCapacity.read','settings.read','routing.list','modules.diagnostics','providers.decisionModels']);
async function api(req,res,next){
 const u=new URL(req.url,'http://fixture');if(!u.pathname.startsWith('/api/'))return next();let raw='';if(req.method==='POST')for await(const c of req)raw+=c;const body=raw?JSON.parse(raw):{};
 let adapted;try{adapted=adapter.response({url:()=>u.href,postDataJSON:()=>body})}catch(error){if(['/api/shell','/api/shell/resources'].includes(u.pathname)){report.events.push({event:'stale-demand-refused'});return json(res,{accepted:false,error:'Literal changed demand'},409)}throw error}
 if(adapted!==undefined){
  adapted=bindFixtureIdentity(adapted);
  if(['/api/shell','/api/shell/resources'].includes(u.pathname)){
   resourceReads.push({path:u.pathname,method:req.method,body:structuredClone(body),identity:{...fixtureIdentity},view:structuredClone(state.view),revision:state.revision});
   if(u.pathname==='/api/shell/resources'&&(mode==='hold-search'||holdResourcePosts)){heldResourceReads.push({res,body,adapted,identity:{...fixtureIdentity},revision:state.revision});return}
  }
  return json(res,adapted);
 }
 if(u.pathname==='/api/events'){res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});res.write(': explorer71 native stream\n\n');streams.add(res);req.on('close',()=>streams.delete(res));emit();return}
 if(u.pathname==='/api/state')return json(res,frame());if(u.pathname==='/api/view')return json(res,{accepted:true});if(u.pathname==='/api/outputs/media')return json(res,{items:[],overflow:false,mediaRevision:0});if(u.pathname==='/api/actions'&&req.method==='GET')return json(res,[]);
 if(u.pathname!=='/api/actions'){report.forbidden.push({path:u.pathname});return json(res,{accepted:false,error:'Forbidden'},403)}
 const cmd=body.action==='shell.command'?body.args:body,action=cmd.action,args=cmd.args||{};
 report.events.push({event:'action',case:current,action,args,id:body.id});
 if(!allowed.has(action)){report.forbidden.push({action});return json(res,{accepted:false,error:'Effect forbidden'},403)}
 if(action==='session.draft')return json(res,{accepted:false,error:'Literal draft creation refused before write'},409);
 if(action==='workspace.starters.list')return json(res,{accepted:true,result:{items:[{id:'blank',name:'Blank',repositories:[],rootGit:false}],bundles:[]}});
 if(action==='session.select'&&mode==='refuse-select')return json(res,{accepted:false,error:'Literal selected chat unavailable'},404);
 if(action==='session.archive'||action==='session.restore'){
  if(current?.startsWith('C53-focus-'))assert.deepEqual(args,{id:'c1'});
  if(mode==='archive-hold'){heldArchive=()=>json(res,{accepted:false,error:'Literal archive refused before write'},409);return}
  if(mode==='archive-unconfirmed')return json(res,{accepted:true,operationId:body.id,result:{id:'wrong-literal-target',archived:true},hostInstanceId:'fixture-shell-host',stateRevision:state.revision});
  const projectArchive=()=>{
   const archived={...(state.conversationOrganization?.archived||{})};if(action==='session.archive')archived[args.id]=1;else delete archived[args.id];
   state={...state,conversationOrganization:{archived,archivedCount:Object.keys(archived).length},revision:state.revision+1};emit();
  };
  const accept=()=>{
   if(mode==='archive-receipt-first')heldArchiveProjection=projectArchive;
   else projectArchive();
   return json(res,{accepted:true,operationId:body.id,result:{id:args.id,archived:action==='session.archive'},hostInstanceId:fixtureIdentity.host,stateRevision:state.revision});
  };
  if(mode==='archive-focus-delay'){heldArchive=accept;return}
  return accept();
 }
 if(action==='view.update'||action==='shell.view.update'){
  state.view={...state.view,...args.patch};const patch=args.patch||{},e={...state.workspaceExplorer};
  for(const [key,to] of Object.entries({navWorkspaceFilter:'filter',navWorkspaceMode:'mode',navWorkspaceArchive:'archive',navWorkspacePage:'page',navWorkspacePath:'path'}))if(key in patch)e[to]=patch[key];
  if(Object.hasOwn(patch,'navWorkspaceFilter')){
   const matches=listMatcher(e.filter||''),rows=[{workspaceId:'w',name:'Project',path:'/literal/project',chatCount:65,available:true,canBrowse:true},{workspaceId:'other',name:'Other',path:'/literal/other',chatCount:0,available:true}];
   e.rows=rows.filter(row=>[row.name,row.path].some(matches));e.totalRows=e.rows.length;e.start=0;e.end=e.rows.length;
  }
  state.workspaceExplorer=e;
 }
 if(action==='session.select'){state.selectedSessionId=args.id;state.view={...state.view,workSurface:'chat',panel:null};}
 state={...state,revision:state.revision+1};emit();let result={};
 if(action==='runtime.control')result=catalog;if(action==='providers.list')result={providers:[provider]};if(action==='configuration.defaults')result={selection:catalog.effective,bundle:'work'};if(action==='bundles.list')result={items:[{value:'work',label:'Work'}]};if(action==='modelCapacity.read')result=state.modelCapacity;
 if(action==='shell.view.update')result={shellView:{instanceId:args.instanceId,generation:args.generation,view:state.view,viewRevision:state.revision}};
 return json(res,{accepted:true,operationId:body.id,result,hostInstanceId:fixtureIdentity.host,stateRevision:state.revision});
}
async function start(surface='chats',{viewport={width:1440,height:1000},seed}={}){
 if(heldArchive){heldArchive();heldArchive=null}
 heldArchiveProjection=null;
 for(const h of heldResourceReads)json(h.res,{accepted:false,error:'Fixture read closed'},409);heldResourceReads=[];await context?.close();for(const s of streams)s.end();streams.clear();mode='normal';reset(surface);seed?.();context=await browser.newContext({viewport,serviceWorkers:'block'});page=await context.newPage();page.setDefaultTimeout(7000);
 page.on('pageerror',e=>report.pageErrors.push({case:current,message:e.message}));await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===origin||['data:','blob:'].includes(u.protocol))return route.continue();report.offOrigin.push(u.origin+u.pathname);return route.abort()});
 await page.goto(origin,{waitUntil:'domcontentloaded'});await expect(page.getByRole('heading',{name:surface==='chats'?'All chats':'All workspaces',exact:true})).toBeVisible();assert.equal(await page.evaluate(()=>EventSource.toString().includes('[native code]')),true);
}
async function check(id,classes,fn){if(selected&&!selected.includes(id))return;resourceCheckpoint('before-App-'+id);current=id;const c={id,classes,startEvent:report.events.length};try{c.observed=await fn();c.status='PASS'}catch(e){c.status='FAIL';c.error=e.message;c.alerts=await page?.getByRole('alert').allTextContents().catch(()=>[]);c.controls=await page?.locator('button,summary,input').evaluateAll(xs=>xs.filter(x=>x.getClientRects().length).map(x=>x.getAttribute('aria-label')||x.textContent?.trim().slice(0,80)).slice(0,70)).catch(()=>[])}report.cases.push(c);console.log(JSON.stringify({id,status:c.status,error:c.error}));await context?.close();context=null;for(const stream of streams)stream.end();streams.clear();resourceCheckpoint('after-App-'+id);}

const archiveFocusSample=page=>page.evaluate(()=>{
 const el=document.activeElement,r=el.getBoundingClientRect();
 // Search inputs use their containing field's :focus-within outline.
 const ring=el.closest('.a-nav-search')||el,style=getComputedStyle(ring);
 const visible=[.2,.5,.8].some(x=>el.contains(document.elementFromPoint(r.x+r.width*x,r.y+r.height*.5)));
 return {tag:el.tagName,name:el.getAttribute('aria-label'),row:el.closest('[data-session-id]')?.dataset.sessionId??null,
  visible,focusVisible:el.matches(':focus-visible'),outline:style.outlineStyle,outlineWidth:style.outlineWidth,
  rect:[r.x,r.y,r.width,r.height].map(Math.round)};
});
async function tabTo(target){
 for(let i=0;i<50;i++){
  if(await target.evaluate(el=>el===document.activeElement))return;
  await page.keyboard.press('Tab');
 }
 throw Error('Native Tab did not reach '+await target.getAttribute('aria-label'));
}
async function archiveFocusJourney(viewport,scenario){
 const restore=scenario==='restore'||scenario==='empty',archive=!restore,action=archive?'session.archive':'session.restore';
 await start('chats',{viewport,seed(){
  state.sessions=state.sessions.slice(0,3).map((row,i)=>i===0?row:{...row,title:'Synthetic duplicate',
   workspaceId:i===1?'target':'other',workspace:i===1?'/literal/target':'/literal/other'});
  state.workspaces=[...state.workspaces,{id:'target',name:'Target',path:'/literal/target',available:true}];
  state.view={...state.view,navRecentView:{navShowAgentCreated:true,navFilter:'Synthetic duplicate',navArchive:restore?'archived':'active'}};
  state.conversationOrganization={archived:restore?{c1:1,...(scenario==='empty'?{}:{c2:1})}:{}};
 }});
 const q=page.getByRole('searchbox',{name:'Search chats',exact:true});
 const row=id=>page.locator(`.a-landing-chat-item [data-session-id="${id}"]`);
 const details=row('c1').getByRole('button',{name:'Details and actions for Synthetic duplicate',exact:true});
 const actionButton=page.getByRole('button',{name:`${archive?'Archive':'Restore'} Synthetic duplicate`,exact:true});
 const notice=page.locator('[data-archive-notice]');
 const snapshot=()=>structuredClone({view:state.view,selectedSessionId:state.selectedSessionId,selectedWorkspaceId:state.selectedWorkspaceId,sessions:state.sessions});
 const before=snapshot(),beforeArchived=structuredClone(state.conversationOrganization.archived);
 await expect(q).toHaveValue('Synthetic duplicate');
 await expect(row('c2')).toHaveCount(scenario==='empty'?0:1);
 await expect(details).toBeVisible();await tabTo(details);await page.keyboard.press('Enter');
 const dialog=page.getByRole('dialog',{name:'Details for Synthetic duplicate',exact:true});
 await expect(dialog).toBeVisible();
 await expect(dialog.getByText('c1',{exact:true})).toBeVisible();
 await expect(dialog.getByText('/literal/target',{exact:true})).toBeVisible();
 await expect(dialog.getByText('/literal/other',{exact:true})).toHaveCount(0);
 await page.keyboard.press('Escape');await expect(details).toBeFocused();await expect(dialog).toHaveCount(0);
 if(scenario==='refused')mode='archive-hold';
 if(scenario==='unknown')mode='archive-unconfirmed';
 if(scenario==='newer-focus')mode='archive-focus-delay';
 if(scenario==='receipt-first')mode='archive-receipt-first';
 if(scenario==='pointer'){
  await details.click();await actionButton.click();
 }else{
  await page.keyboard.press('Enter');await expect(actionButton).toBeVisible();await tabTo(actionButton);
  await expect(actionButton).toBeFocused();await page.keyboard.press('Enter');
 }
 if(scenario==='refused'||scenario==='newer-focus'){
  await expect.poll(()=>!!heldArchive).toBe(true);
  await expect(notice).toContainText('Archiving');
  await expect(actionButton).toBeFocused();
  if(scenario==='newer-focus'){
   await page.keyboard.press('Escape');await expect(details).toBeFocused();
   for(let i=0;i<25&&!(await q.evaluate(el=>el===document.activeElement));i++)await page.keyboard.press('Shift+Tab');
   await expect(q).toBeFocused();
  }
  heldArchive();heldArchive=null;
 }
 const success=!['refused','unknown'].includes(scenario);
 await expect(notice).toContainText(scenario==='refused'?'Literal archive refused before write':scenario==='unknown'?'Could not confirm the change':archive?'Chat archived':'Chat restored');
 if(scenario==='receipt-first'){
  await expect(row('c1')).toBeVisible();await expect(actionButton).toBeFocused();
  assert.equal(typeof heldArchiveProjection,'function');
  heldArchiveProjection();heldArchiveProjection=null;
 }
 await expect(row('c1')).toHaveCount(success?0:1);
 await expect(row('c2')).toHaveCount(scenario==='empty'?0:1);
 const client=await page.evaluate(()=>{const s=window.amplifier.getState();return {view:s.view.navRecentView,selectedSessionId:s.selectedSessionId,
  selectedWorkspaceId:s.selectedWorkspaceId,draft:s.view.draft}});
 assert.deepEqual(client,{view:before.view.navRecentView,selectedSessionId:'c0',selectedWorkspaceId:'w',draft:before.view.draft});
 assert.deepEqual(snapshot(),before);
 assert.deepEqual(state.conversationOrganization.archived,success?(archive?{...beforeArchived,c1:1}:Object.fromEntries(Object.entries(beforeArchived).filter(([id])=>id!=='c1'))):beforeArchived);
 const effects=report.events.filter(e=>e.case===current&&e.event==='action'&&/^(session|conversation)\./.test(e.action));
 assert.deepEqual(effects.map(({action,args})=>({action,args})),[{action,args:{id:'c1'}}]);
 assert.ok(effects[0].id,'exact inert operation ID');
 await expect(notice.getByRole('button',{name:'Undo',exact:true})).toHaveCount(success&&archive?1:0);
 const focus=await archiveFocusSample(page);
 const evidence={scenario,viewport,focus,client,effects,archived:state.conversationOrganization.archived};
 // Save red observations too, before the user-visible focus assertion.
 report.archiveFocus??=[];report.archiveFocus.push(evidence);
 if(scenario==='newer-focus')await expect(q).toBeFocused();
 else if(scenario==='pointer')assert.equal(focus.tag,'BODY','Pointer use does not request keyboard focus transfer');
 else if(!success)await expect(actionButton).toBeFocused();
 else{
  await expect(scenario==='empty'?q:row('c2').getByRole('button',{name:'Synthetic duplicate',exact:true})).toBeFocused();
  const landed=await archiveFocusSample(page);evidence.landed=landed;
  assert.ok(landed.visible&&landed.focusVisible&&landed.outline!=='none'&&landed.outlineWidth!=='0px',JSON.stringify(landed));
 }
 return evidence;
}
try{
 reset();vite=await startStaticPeer({root,out,kind:'app',api:(req,res,next)=>api(req,res,next).catch(e=>{report.forbidden.push({serverError:e.message});json(res,{accepted:false,error:e.message},500)})});origin=vite.origin;report.origin=origin;report.compilerChildExitedBeforeBrowser=vite.compilerChildExited;
 browser=await chromium.launch({executablePath:process.env.EXPLORER71_CHROMIUM||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=2']});
 await check('C30',['nativeEventSource','currentExactQuery','realResourceProjection','privateDraft'],async()=>{await start();const q=page.getByRole('searchbox',{name:'Search chats',exact:true});await expect(page.locator('.a-landing-chat-item')).toHaveCount(40);await q.fill('Report 064');await expect(page.locator('.a-landing-chat-item')).toHaveCount(1);await expect(page.locator('.a-landing-chat-item')).toContainText('Report 064');await expect.poll(()=>state.view.navRecentView?.navFilter).toBe('Report 064');assert.equal(state.view.draft,'Private synthetic retained draft');return{nativeEventSource:true,projectionScopedToQuery:true,privateSyntheticDraftPreserved:true};});
 await check('C39',['nativeSelectExactID','refusalVisible','draftPreserved'],async()=>{await start();mode='refuse-select';const row=page.getByRole('button',{name:'Report 001',exact:true});await row.focus();await page.keyboard.press('Enter');await expect(page.getByRole('alert').filter({hasText:'Literal selected chat unavailable'})).toBeVisible();assert.equal(state.selectedSessionId,'c0');assert.equal(state.view.draft,'Private synthetic retained draft');mode='normal';await row.focus();await page.keyboard.press('Enter');await expect.poll(()=>state.selectedSessionId).toBe('c1');return{refusalBeforeWrite:true,nativeCurrentSelect:true};});
 await check('W11',['browseNotExecutionSelect','exactWorkspaceID'],async()=>{await start('workspaces');const b=page.getByRole('button',{name:'Open chats in /literal/other',exact:true});await b.focus();await page.keyboard.press('Enter');await expect.poll(()=>state.view.workWorkspaceId).toBe('other');assert.equal(state.selectedWorkspaceId,'w');assert.equal(state.selectedSessionId,'c0');assert.equal(report.events.filter(e=>e.case===current&&e.action==='workspace.select').length,0);return{exactWorkspaceBrowse:true,executionWorkspaceUnchanged:true};});
 await check('W50',['nativeSSEExplorerQuery','currentProducerFilter','privateDraft'],async()=>{await start('workspaces');const q=page.getByRole('searchbox',{name:'Filter workspaces',exact:true});await q.fill('other');await expect.poll(()=>state.workspaceExplorer.filter).toBe('other');await expect(q).toHaveValue('other');await expect(page.locator('.a-landing-workspace')).toHaveCount(1);await expect(page.getByRole('button',{name:'Open chats in /literal/other',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Open chats in /literal/project',exact:true})).toHaveCount(0);assert.equal(state.view.draft,'Private synthetic retained draft');return{nativeEventSource:true,currentProducerQuery:'other',distinctRowSentinels:true};});
 await check('C30-held',['heldAthenB','obsoleteRowsHidden','realHTTPReadPending','nativeSSECurrent'],async()=>{
  await start();const q=page.getByRole('searchbox',{name:'Search chats',exact:true}),initial=frame();
  staleSearchPage=Object.values(initial.shellResources.instances).map(x=>x.resources.sidebarSearch?.value.sidebarNavigation.search).find(Boolean);assert.ok(staleSearchPage);
  mode='hold-search';await q.fill('Report 001');await expect.poll(()=>state.view.navRecentView?.navFilter).toBe('Report 001');
  await expect(page.locator('.a-landing-chat-item')).toHaveCount(0);await q.fill('Report 064');await expect.poll(()=>state.view.navRecentView?.navFilter).toBe('Report 064');await expect(page.locator('.a-landing-chat-item')).toHaveCount(0);
  mode='normal';state={...state,revision:state.revision+1};emit();for(const h of heldResourceReads.splice(0))json(h.res,h.adapted);await expect(page.locator('.a-landing-chat-item')).toHaveCount(1);await expect(page.locator('.a-landing-chat-item')).toContainText('Report 064');assert.equal(state.view.draft,'Private synthetic retained draft');
  return{staleOldPageHidden:true,currentMatchingBShown:true,nativeEventSource:true};
 });
 await check('C30-wrong-host',['nativeStreamForeignHostIgnored','exactCurrentRowsRemain'],async()=>{
  await start();const before=await page.evaluate(()=>({host:window.amplifier.getState().client.hostInstanceId}));
  const foreign=structuredClone(frame());foreign.revision+=1;foreign.sessions=[...foreign.sessions];
  const foreignRows=[{...foreign.sessions[0],id:'foreign-row',title:'FOREIGN ROW MUST NEVER SHOW'}];
  if(foreign.shellResources){foreign.shellResources.hostInstanceId='foreign-unaccepted-host';for(const e of Object.values(foreign.shellResources.instances))if(e.resources.sidebarSearch)e.resources.sidebarSearch.value.sidebarNavigation.search.items=foreignRows;}
  for(const s of streams)s.write('event: state\ndata: '+JSON.stringify(foreign)+'\n\n');
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await page.evaluate(()=>window.amplifier.getState().client.hostInstanceId),before.host);await expect(page.getByText('FOREIGN ROW MUST NEVER SHOW',{exact:true})).toHaveCount(0);return{foreignSSEDoesNotRelabelAcceptedClient:true};
 });
 await check('C07-ABA',['native500','UnicodeQuery','heldA-B-A','currentQueryLiteral'],async()=>{
  await start();const q=page.getByRole('searchbox',{name:'Search chats',exact:true});
  await q.fill('café 東京🙂');await expect.poll(()=>state.view.navRecentView?.navFilter).toBe('café 東京🙂');await expect(q).toHaveValue('café 東京🙂');
  await q.fill('x'.repeat(501));await expect.poll(()=>state.view.navRecentView?.navFilter?.length).toBe(500);
  const f=frame();staleSearchPage=Object.values(f.shellResources.instances).map(x=>x.resources.sidebarSearch?.value.sidebarNavigation.search).find(Boolean);
  mode='hold-search';for(const text of ['Report 001','Report 064','Report 001']){await q.fill(text);await expect.poll(()=>state.view.navRecentView?.navFilter).toBe(text);await expect(q).toHaveValue(text)}
  mode='normal';state={...state,revision:state.revision+1};emit();for(const h of heldResourceReads.splice(0))json(h.res,h.adapted);
  await expect(page.locator('.a-landing-chat-item')).toHaveCount(1);await expect(page.getByRole('button',{name:'Report 001',exact:true})).toBeVisible();return{nativeInputMax500:true,UnicodePreserved:true,AtoBtoAExplicitScope:true,noOldResponseErasesCurrentQuery:true};
 });
 await check('C37',['newChatToolbar','oneDraftIntent','noSendOrCreate'],async()=>{
  await start();const b=page.getByRole('button',{name:'New chat',exact:true});await b.focus();await page.keyboard.press('Enter');
  await expect.poll(()=>report.events.filter(e=>e.case===current&&e.action==='session.draft').length).toBe(1);
  assert.equal(report.events.filter(e=>e.case===current&&['session.create','conversation.send'].includes(e.action)).length,0);
  return{oneInertDraftRequest:true,noSendOrSessionCreate:true};
 });
 await check('W36',['nativeToolbarCreateEntry','Cancel','zeroCreateAttach'],async()=>{
  await start('workspaces');const b=page.getByRole('button',{name:'New workspace',exact:true});await b.focus();await page.keyboard.press('Enter');
  const cancel=page.getByRole('dialog',{name:'Workspace',exact:true}).getByRole('button',{name:'Cancel',exact:true});await expect(cancel).toBeVisible();await cancel.focus();await page.keyboard.press('Enter');await expect(cancel).toHaveCount(0);
  assert.equal(report.events.filter(e=>e.case===current&&['workspace.create','workspace.add','workspace.prepare'].includes(e.action)).length,0);
  return{ordinaryEntryAndCancel:true,noWorkspaceMutation:true};
 });
 await check('C53',['nativeRowArchive','matchingCatalogRefresh','UndoExactID','noSelectionOrReplay'],async()=>{
  await start();const details=page.getByRole('button',{name:'Details and actions for Report 001',exact:true});await details.click();
  await page.getByRole('button',{name:'Archive Report 001',exact:true}).click();await expect(page.locator('[data-archive-notice]')).toContainText('Chat archived');
  await expect(page.locator('.a-landing-chat-item').filter({has:page.getByRole('button',{name:'Report 001',exact:true})})).toHaveCount(0);
  const undo=page.getByRole('button',{name:'Undo',exact:true});await undo.focus();await page.keyboard.press('Enter');
  await expect(page.locator('[data-archive-notice]')).toContainText('Chat restored');await expect(page.getByRole('button',{name:'Report 001',exact:true})).toBeVisible();
  const effects=report.events.filter(e=>e.case===current&&['session.archive','session.restore'].includes(e.action));assert.deepEqual(effects.map(e=>[e.action,e.args.id]),[['session.archive','c1'],['session.restore','c1']]);
  assert.equal(state.selectedSessionId,'c0');return{onlyInMemoryLiteralCatalogMutated:true,realArchiveContextAndNotice:true,noUserMutationOrModel:true};
 });
 await check('C53-refused',['pendingBusyNotice','doubleGestureGuard','beforeWriteRefusal','currentRowsRetained'],async()=>{
  await start();mode='archive-hold';await page.getByRole('button',{name:'Details and actions for Report 001',exact:true}).click();await page.getByRole('button',{name:'Archive Report 001',exact:true}).click();
  await expect.poll(()=>!!heldArchive).toBe(true);await expect(page.locator('[data-archive-notice]')).toContainText(/Archiving/);
  assert.equal(report.events.filter(e=>e.case===current&&e.action==='session.archive').length,1);heldArchive();heldArchive=null;
  await expect(page.locator('[data-archive-notice]')).toContainText('Literal archive refused before write');await expect(page.getByRole('button',{name:'Report 001',exact:true})).toBeVisible();
  assert.equal(state.conversationOrganization?.archived?.c1,undefined);assert.equal(state.selectedSessionId,'c0');return{onePOST:true,refusedBeforeWrite:true,catalogAndSelectionPreserved:true};
 });
 await check('C53-unconfirmed',['wrongReceiptIdentity','notSuccessFromMenuClose','noReplay'],async()=>{
  await start();mode='archive-unconfirmed';await page.getByRole('button',{name:'Details and actions for Report 001',exact:true}).click();await page.getByRole('button',{name:'Archive Report 001',exact:true}).click();
  await expect(page.locator('[data-archive-notice]')).toContainText(/not confirmed|unconfirmed|Check/i);await expect(page.getByRole('button',{name:'Report 001',exact:true})).toBeVisible();
  assert.equal(report.events.filter(e=>e.case===current&&e.action==='session.archive').length,1);assert.equal(state.conversationOrganization?.archived?.c1,undefined);return{receiptMismatchNotSuccess:true,oneInertPOSTNoReplay:true};
 });
 for(const [width,height] of [[1440,900],[390,844]])for(const scenario of ['archive','restore','empty','refused','unknown','newer-focus','pointer','receipt-first'])
  await check(`C53-focus-${scenario}-${width}`,['nativeInput','exactInactiveChat','sameSearchScope','independentDraft'],()=>archiveFocusJourney({width,height},scenario));
 await check('C39-details',['nativeOpenChatFromFlyout','beforeWrite404','onePOST','globalError'],async()=>{
  await start();mode='refuse-select';await page.getByRole('button',{name:'Details and actions for Report 001',exact:true}).click();await page.getByRole('button',{name:'Open chat',exact:true}).click();
  await expect(page.getByRole('alert').filter({hasText:'Literal selected chat unavailable'})).toHaveCount(1);assert.equal(state.selectedSessionId,'c0');assert.equal(state.view.draft,'Private synthetic retained draft');
  assert.equal(report.events.filter(e=>e.case===current&&e.action==='session.select').length,1);return{singleVisibleError:true,oneFailedSelectionPOST:true,sourceAndDraftPreserved:true};
 });
 await check('C37-guard',['realSettingsDraftGuard','beforeWriteKeep','privateInputFocus'],async()=>{
  await start();state={...state,revision:state.revision+1,view:{...state.view,panel:'settings',settingsExpanded:['model-capacity']}};emit();
  const input=page.getByLabel('Maximum waiting model calls (0 means no count limit)',{exact:true});await expect(input).toBeEnabled();await input.fill('317');await input.focus();
  const before=report.events.filter(e=>e.event==='action'&&e.action==='session.draft').length;
  // Background toolbar is intentionally inert under the modal. Use the same public command, not a hidden click/private guard injection.
  await page.evaluate(()=>{window.guardDecision=null;window.amplifier.dispatch('session.draft',{}).then(x=>window.guardDecision=x)});
  const prompt=page.getByRole('alertdialog',{name:'Unsaved settings changes',exact:true});await expect(prompt).toBeVisible();
  await prompt.getByRole('button',{name:'Keep settings open',exact:true}).click();await expect(input).toHaveValue('317');await expect(input).toBeFocused();
  assert.equal(report.events.filter(e=>e.event==='action'&&e.action==='session.draft').length,before);return{publicGuard:true,noBeforeWritePOST:true,privateInputRetained:true};
 });
 for(const [id,surface]of[['C57-natural','chats'],['W45-natural','workspaces']])await check(id,['untouchedProductionScroller','naturalOverflow','reloadReadyRestore'],async()=>{
  await start(surface);
  if(surface==='workspaces'){
   const template=state.workspaceExplorer.rows[0];state={...state,revision:state.revision+1,workspaceExplorer:{...state.workspaceExplorer,rows:Array.from({length:40},(_,i)=>({...template,workspaceId:'w'+i,name:'Literal workspace '+i,path:'/literal/workspace/'+i})),totalRows:40,totalWorkspaces:40,start:0,end:40,pages:1}};emit();await expect(page.locator('.a-landing-workspace')).toHaveCount(40);
  }
  const pane=page.locator('[data-part=work-browser]');await expect.poll(()=>pane.evaluate(el=>el.scrollHeight>el.clientHeight)).toBe(true);
  const geometry=await pane.evaluate(el=>({height:el.clientHeight,scrollHeight:el.scrollHeight,overflow:getComputedStyle(el).overflowY}));assert.ok(['auto','scroll'].includes(geometry.overflow));
  await pane.hover();await page.mouse.wheel(0,400);await expect.poll(()=>pane.evaluate(el=>el.scrollTop)).toBeGreaterThan(100);
  const top=await pane.evaluate(el=>el.scrollTop);await page.waitForTimeout(240);const key='amplifier.work-reading.v1:'+surface,before=await page.evaluate(k=>sessionStorage.getItem(k),key);await page.reload();await expect(page.getByRole('heading',{name:surface==='chats'?'All chats':'All workspaces',exact:true})).toBeVisible();
  try{await expect.poll(()=>pane.evaluate(el=>Math.round(el.scrollTop))).toBe(Math.round(top))}
  catch(error){report.events.push({event:'synthetic-reading-diagnostic',surface,before,after:await page.evaluate(k=>sessionStorage.getItem(k),key),geometry:await pane.evaluate(el=>({top:el.scrollTop,height:el.clientHeight,scrollHeight:el.scrollHeight}))});throw error}
  if(surface==='chats')await expect(page.getByRole('searchbox',{name:'Search chats',exact:true})).toBeFocused();
  return{geometry,restoredTop:top,noInlineScrollOwnerOrSpacer:true};
 });
 await check('C57-held-ready',['nondefaultQueryAwayBack','nonmatchingProjectionHeld','restoreOnlyAfterMatchingReady','privateDraftRetained'],async()=>{
  await start();const q=page.getByRole('searchbox',{name:'Search chats',exact:true});await q.fill('Report 001');await expect(page.locator('.a-landing-chat-item')).toHaveCount(1);
  const old=frame();staleSearchPage=Object.values(old.shellResources.instances).map(x=>x.resources.sidebarSearch?.value.sidebarNavigation.search).find(Boolean);
  await q.fill('Report');await expect(page.locator('.a-landing-chat-item')).toHaveCount(40);
  const pane=page.locator('[data-part=work-browser]');await pane.hover();await page.mouse.wheel(0,400);await expect.poll(()=>pane.evaluate(el=>el.scrollTop)).toBeGreaterThan(100);
  const top=await pane.evaluate(el=>el.scrollTop);await page.waitForTimeout(240);
  await page.evaluate(()=>window.amplifier.dispatch('view.update',{patch:{workSurface:'workspaces'}}));await expect(page.getByRole('heading',{name:'All workspaces',exact:true})).toBeVisible();
  mode='hold-search';await page.evaluate(()=>window.amplifier.dispatch('view.update',{patch:{workSurface:'chats'}}));await expect(page.getByRole('heading',{name:'All chats',exact:true})).toBeVisible();
  await expect(page.locator('.a-landing-chat-item')).toHaveCount(0);assert.equal(state.view.navRecentView.navFilter,'Report');
  assert.ok((await pane.evaluate(el=>el.scrollTop))<=1,'A nonmatching pending projection must not restore the saved reading offset prematurely');
  mode='normal';state={...state,revision:state.revision+1};emit();for(const h of heldResourceReads.splice(0))json(h.res,h.adapted);
  await expect(page.locator('.a-landing-chat-item')).toHaveCount(40);await expect.poll(()=>pane.evaluate(el=>Math.round(el.scrollTop))).toBe(Math.round(top));
  assert.equal(state.view.draft,'Private synthetic retained draft');return{oldDifferentQueryRowsHidden:true,matchingReadyRestoredTop:top,publicAppNativeSSE:true};
 });
 await runExplorerResourceRemainders({
  check,start,get page(){return page},get state(){return state},get identity(){return {...fixtureIdentity}},
  get resourceReads(){return resourceReads},get heldReads(){return heldResourceReads},
  snapshot:()=>structuredClone(frame()),scope:()=>shellScope(state),events:()=>report.events.filter(event=>event.case===current),
  change(patch){state={...state,...patch,view:{...state.view,...patch.view},revision:state.revision+1};emit()},
  pending(resource,status){if(status===null)delete resourcePending[resource];else resourcePending[resource]={status};state={...state,revision:state.revision+1};emit()},
  holdReads(value){holdResourcePosts=value},
  settleHeld(index,{error,status=409,current=false}={}){
   const held=heldResourceReads.splice(index,1)[0];assert.ok(held,'one exact held public read');
   if(error)json(held.res,{accepted:false,error},status);
   else json(held.res,current?bindFixtureIdentity(adapter.response({url:()=>origin+'/api/shell/resources',postDataJSON:()=>held.body})):held.adapted);
  },
  inject(envelope){const next=structuredClone(frame());next.revision=++state.revision;next.shellResources=structuredClone(envelope);for(const stream of streams)stream.write('event: state\ndata: '+JSON.stringify(next)+'\n\n')},
  replaceIdentity(patch,producerPatch={}){fixtureIdentity={...fixtureIdentity,...patch};state={...state,...producerPatch,revision:state.revision+1};emit()},
  omitUntilReady(resource,omit){if(omit){resourceOmitted.add(resource);resourcePending[resource]={status:'pending'}}else{resourceOmitted.delete(resource);delete resourcePending[resource]}state={...state,revision:state.revision+1};emit()},
 });
}finally{
 await context?.close();await browser?.close();for(const s of streams)s.end();await vite?.close();
 report.closedNormally=true;report.teardown={browserConnected:browser?.isConnected()??false,openContexts:browser?.contexts().length??0,
  remainingStreams:streams.size,loopbackCloseCompleted:!!vite};
 report.summary={pass:report.cases.filter(x=>x.status==='PASS').length,fail:report.cases.filter(x=>x.status==='FAIL').length};report.sourceSha256=Object.fromEntries(await Promise.all(['src/main.jsx','src/archive-feedback.jsx','src/shell/navigation-components.jsx','tests/shell-http-fixture.mjs','tests/explorer71-app-browser.mjs','tests/explorer71-resource-remainders.mjs'].map(async f=>[f,createHash('sha256').update(await readFile(root+f)).digest('hex')])));await writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report.summary));
}
if(report.cases.some(c=>c.status==='FAIL')||report.pageErrors.length||report.forbidden.length||report.offOrigin.length)process.exitCode=1;
