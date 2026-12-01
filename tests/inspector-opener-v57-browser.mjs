// INS.08 only: static full current App + loopback HTTP/native EventSource.
// Synthetic host receipts establish UI binding, not backend/domain execution.
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {chromium,expect} from '@playwright/test';
import {createShellHttpFixture} from './shell-http-fixture.mjs';
const out=process.env.INS08_OUT;if(!out)throw Error('INS08_OUT required');
await mkdir(out,{recursive:true});
const report={leaf:'INS.08',tier:'Complete statically built production App, real loopback HTTP/native EventSource, maintained synthetic host shell. No backend/domain effects or actual user data.',cases:[],pageErrors:[],unexpected:[],offOrigin:[],actions:[],closure:{},priorNetworkException:'RETAINED; never taskwide zero-network assertion'};
async function requireBrowserAdmission(){
 const phase='prebrowser-'+report.cases.length;
 let raw='',row,exit=0;
 try{
  const inherited=Number(process.env.INS08_ADMISSION_LOCK_FD);
  if(!Number.isSafeInteger(inherited)||inherited<3)throw Error('Missing existing lock descriptor');
  raw=execFileSync('/workspace/.venv/bin/python',['working-files/inspector-v34/ins08-v57-guard.py','--inspect',phase],{
   encoding:'utf8',maxBuffer:1024*1024,env:{...process.env,INS08_ADMISSION_LOCK_FD:'3'},
   stdio:['ignore','pipe','pipe',inherited],
  });
 }catch(error){
  raw=typeof error.stdout==='string'?error.stdout:error.stdout?.toString()||'';
  exit=Number.isInteger(error.status)?error.status:86;
 }
 try{row=JSON.parse(raw)}catch{
  row={epoch:'tools55-v69-cache-aware-1',admitted:false,fatal:true,reason:'Finite Python admission response unavailable/malformed'};
  exit=86;
  await writeFile(path.join(out,'admission-fatal.json'),JSON.stringify({phase,row},null,2)+'\n');
 }
 (report.admissions??=[]).push({phase,exit,row});
 // Consume the root predicate decision only. No local cgroup formula/counter
 // reset, heuristic override, polling or alternate launch path exists here.
 if(exit||row.epoch!=='tools55-v69-cache-aware-1'||row.fatal!==false||row.admitted!==true){
  const fatal=row.fatal!==false||exit===86||row.epoch!=='tools55-v69-cache-aware-1';
  if(fatal)await writeFile(path.join(out,'admission-fatal.json'),JSON.stringify({phase,row},null,2)+'\n');
  throw Object.assign(Error('Root v69 admission refused before browser: '+row.reason),{admissionStop:true,admissionExit:fatal?86:75});
 }
}
const host='fixture-shell-host',sid='ins08-literal-A',other='ins08-literal-B',privateArgs='LiteralPrivateArgsV57東京';
const catalog=[{name:'fixture.read',description:'Read a literal fixture only',inputSchema:{type:'object',properties:{literal:{type:'string'}}}},{name:'fixture.other',description:'Other literal fixture only',inputSchema:{type:'object'}}];
const provider={id:'inert-provider',info:{display_name:'Inert',defaults:{model:'no-inference'},config_fields:[]}},config={configurationRevision:0,nextMessageRevision:0,providers:[provider],effective:{instance:provider.id,model:'no-inference'}};
let state,shell,variant='green',level='standard',scope='literal-scope-A',sourceHost=host,streams=new Set(),wire=[],heldRun,heldClose,mode='normal',browser,context,page,server,origin,current='boot';
function reset(){wire=[];heldRun=null;heldClose=null;scope='literal-scope-A';mode='normal';const session=id=>({id,title:'Literal '+id,sessionKind:'root',workspace:'/synthetic',workspaceId:'w',location:{kind:'workspace',path:'/synthetic'},bundle:'work',status:'idle',historyManaged:true,historyLoaded:true,messages:[],workers:[],questions:[],approvals:[],execution:{nodes:[],turns:[]}});state={revision:1,settings:{workspace:'/synthetic'},runtime:{available:true},view:{mode:'chat',workSurface:'chat',setupJourney:'done',navPinned:false,panel:null,draft:'',agentAction:'fixture.read',agentArgs:'{}'},sessions:[session(sid),session(other)],workspaces:[{id:'w',name:'Synthetic workspace',path:'/synthetic',available:true}],selectedSessionId:sid,selectedWorkspaceId:'w',voice:{status:'disconnected'},setup:{providers:[provider],providersLoadedAt:1,providersWorkspace:'/synthetic'},registeredBundles:[{value:'work',label:'Work'}],runtimeControl:{[sid]:{'configuration.catalog':config},[other]:{'configuration.catalog':config}},canvas:{open:false},modelCapacity:{revision:0,maxWaitingCalls:256,waitTimeoutSeconds:0}};shell=createShellHttpFixture(()=>state)}
const appearance=()=>({namespace:'amplifier.appearance.v2:'+'0'.repeat(32),generation:'ins08-static-literal',availability:'disconnected',theme:{id:'reference',name:'Reference',css:''},renderedPreferences:{interfaceDetail:level}});
const snapshot=()=>{const s=shell.state();return {...s,appearance:appearance(),client:{...s.client,hostInstanceId:sourceHost,historyScope:scope}}};
function emit(){const value=snapshot();wire.push({event:'sse',revision:value.revision,panel:value.view.panel,sid:value.selectedSessionId,scope});for(const s of streams)s.write(`event: state\ndata: ${JSON.stringify(value)}\n\n`)}
function json(res,body,status=200){if(res.destroyed)return;res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(body))}
const allowed=new Set(['view.update','shell.report','attention.read','theme.list','appearance.client.report','configuration.defaults','providers.list','bundles.list','runtime.control','externalAgents.list','modelCapacity.read','settings.read','routing.list','modules.diagnostics','providers.decisionModels']);
async function handle(req,res){const url=new URL(req.url,'http://127.0.0.1');let body={};if(req.method==='POST'){let raw='';for await(const chunk of req)raw+=chunk;body=raw?JSON.parse(raw):{}}
 if(url.pathname.startsWith('/api/')){
  let adapted;try{adapted=shell.response({url:()=>url.href,postDataJSON:()=>body,method:()=>req.method})}catch(error){return json(res,{accepted:false,error:'Fixture scope changed before shell read'},409)}
  if(adapted!==undefined)return json(res,body.action==='appearance.preferences.read'?{accepted:true,result:appearance()}:adapted);
  if(url.pathname==='/api/events'){res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});res.write(': ins08 native stream\n\n');streams.add(res);req.on('close',()=>streams.delete(res));emit();return}
  if(url.pathname==='/api/state')return json(res,snapshot());
  if(url.pathname==='/api/view'){assert.ok(!JSON.stringify(body).includes(privateArgs),'Ordinary rendered report must redact literal args');wire.push({event:'ordinary-report',clientId:body.clientId});return json(res,{accepted:true})}
  if(url.pathname==='/api/outputs/media')return json(res,{items:[],overflow:false,mediaRevision:0});
  if(url.pathname==='/api/actions'&&req.method==='GET')return json(res,catalog);
  if(url.pathname!=='/api/actions'){report.unexpected.push({path:url.pathname});return json(res,{accepted:false,error:'Effect refused'},403)}
  const cmd=body.action==='shell.command'?body.args:body,action=cmd.action,args=cmd.args||{};const entry={case:current,action,args,id:body.id,clientId:req.headers['x-amplifier-client']};wire.push({event:'command',...entry});
  if(action.startsWith('fixture.')){assert.ok(['fixture.read','fixture.other'].includes(action));const finish=()=>{const response=mode==='refuse'?{accepted:false,error:'Literal fixture refusal',status:409}:{accepted:true,result:false};report.actions.push({...entry,response,domainEffects:0});json(res,response)};if(mode==='pending'){heldRun=()=>{mode='normal';finish()};return}finish();return}
  if(!allowed.has(action)){report.unexpected.push(entry);return json(res,{accepted:false,error:'Effect refused'},403)}
  if(action==='view.update'&&args.patch?.panel===null&&mode==='hold-close'){heldClose=()=>json(res,{accepted:true,operationId:body.id,result:{},hostInstanceId:host,stateRevision:state.revision});return}
  if(action==='view.update')state.view={...state.view,...args.patch};
  state={...state,revision:state.revision+1};emit();let result={};if(action==='runtime.control')result=config;if(action==='providers.list')result={providers:[provider]};if(action==='configuration.defaults')result={selection:config.effective,bundle:'work'};if(action==='bundles.list')result={items:[{value:'work',label:'Work'}]};if(action==='modelCapacity.read')result=state.modelCapacity;
  return json(res,{accepted:true,operationId:body.id,result,hostInstanceId:host,stateRevision:state.revision});
 }
 const staticRoot=variant==='panel-red'?(process.env.INS08_PANEL_RED_ROOT||process.env.INS08_STATIC_ROOT||out):(process.env.INS08_STATIC_ROOT||out);
 const file=path.join(staticRoot,'static-'+variant,url.pathname==='/'?'index.html':url.pathname.slice(1));if(!file.startsWith(path.join(staticRoot,'static-'+variant)+path.sep))return json(res,{},404);
 try{const bytes=await readFile(file);const ext=path.extname(file);res.writeHead(200,{'Content-Type':({'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json','.ico':'image/x-icon'})[ext]||'application/octet-stream','Cache-Control':'no-store'});res.end(bytes)}catch{res.writeHead(404);res.end('Fixture static asset unavailable')}
}
const dialog=()=>page.getByRole('dialog',{name:'What the agent sees',exact:true}),form=()=>page.getByRole('form',{name:'Run an app action',exact:true}),more=()=>page.getByRole('button',{name:'App options',exact:true}),run=()=>form().getByRole('button',{name:'Run action',exact:true});
const settle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
async function openAppPanel(label,name){
 if(!await more().isVisible()){await page.getByRole('button',{name:'Open navigation',exact:true}).focus();await page.keyboard.press('Enter')}
 await more().focus();const opener=await more().elementHandle();await page.keyboard.press('Enter');
 const choose=page.getByRole('button',{name:label,exact:true});await choose.focus();await page.keyboard.press('Space');
 await expect(page.getByRole('dialog',{name,exact:true})).toBeVisible();return opener;
}
async function open(){await openAppPanel('What agents see','What the agent sees');await expect(form()).toBeVisible()}
async function focusRecord(){return page.evaluate(()=>{const n=document.activeElement;return {tag:n?.tagName,label:n?.getAttribute('aria-label'),text:n?.textContent?.trim().slice(0,80),id:n?.id,connected:n?.isConnected,inert:!!n?.closest('[inert]')}})}
async function close(){await page.keyboard.press('Escape');await expect(dialog()).toHaveCount(0);await settle();return {openerFocused:await more().evaluate(n=>n===document.activeElement),actual:await focusRecord()}}
async function start(width,detail,version='green'){if(context){await context.close();report.closure.contexts=(report.closure.contexts||0)+1}await browser?.close();for(const s of streams)s.end();streams.clear();variant=version;level=detail;reset();const profile=path.join(out,'profile-'+report.cases.length);await mkdir(profile,{recursive:true});await requireBrowserAdmission();browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',env:{...process.env,HOME:profile,XDG_CONFIG_HOME:profile,XDG_CACHE_HOME:profile},args:['--single-process','--no-sandbox','--no-zygote','--disable-dev-shm-usage','--disable-gpu','--disable-background-networking','--disable-component-update','--disable-sync','--disable-crash-reporter','--proxy-server=http://127.0.0.1:9','--proxy-bypass-list=127.0.0.1;localhost','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost']});context=await browser.newContext({viewport:{width,height:1000},reducedMotion:'reduce'});page=await context.newPage();page.setDefaultTimeout(7000);page.on('pageerror',e=>report.pageErrors.push({case:current,message:e.message}));await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===origin||['data:','blob:','about:'].includes(u.protocol))return route.continue();report.offOrigin.push(u.origin+u.pathname);return route.abort()});await page.goto(origin,{waitUntil:'domcontentloaded',timeout:30000});await expect(page.getByRole('button',{name:'Open navigation',exact:true})).toBeVisible();await expect(page.locator('#amp-one')).toHaveAttribute('data-interface-detail',detail);assert.equal(await page.evaluate(()=>EventSource.toString().includes('[native code]')),true)}
async function check(id,fn){
 if(process.env.INS08_390_ADDENDUM==='1'){
  if(!['V74.red98a-backdrop-390','V74.green-backdrop-390','V74.unrelated-outside-pointer-390','V59.green-activity-feedback-390'].includes(id))return;
 }else if(process.env.INS08_BACKDROP_ONLY==='1'&&!id.startsWith('V74.')&&!['V57.green-320-standard','V59.late-close-preserves-new-invoker','V59.source-invalidation-historyScope','V59.source-invalidation-selectedSessionId','V59.source-invalidation-hostInstanceId'].includes(id))return;
 current=id;const begin=report.actions.length,row={id};try{row.observed=await fn();row.status='PASS'}catch(e){row.status=e.admissionStop?'ADMISSION_STOP_NOT_RUN':'FAIL';row.error=e.stack;row.active=await focusRecord().catch(()=>null);if(e.admissionStop){process.exitCode=e.admissionExit;report.admissionStopped=true;throw e}}finally{row.dispatches=report.actions.length-begin;row.wire=structuredClone(wire);report.cases.push(row);await writeFile(path.join(out,'native-result.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({id,status:row.status,error:row.error}))}}
async function sequence(width,detail,version){await start(width,detail,version);await open();const base=report.actions.length,select=form().getByRole('combobox',{name:'Run an app action'}),summary=form().locator('summary');await select.focus();await page.keyboard.press('ArrowDown');await expect(select).toHaveValue('fixture.other');await page.keyboard.press('Tab');await expect(form().getByRole('button',{name:'Refresh action catalog'})).toBeFocused();await page.keyboard.press('Tab');await expect(summary).toBeFocused();await page.keyboard.press('Space');await expect(summary.locator('..')).toHaveAttribute('open','');await page.keyboard.press('Enter');await expect(summary.locator('..')).not.toHaveAttribute('open','');await page.keyboard.press('Tab');const args=form().getByLabel('Arguments (JSON)',{exact:true});await expect(args).toBeFocused();const literal=JSON.stringify({literal:privateArgs+'-'+width+'-'+detail});await args.fill(literal);await expect.poll(()=>state.view.agentArgs).toBe(literal);
 mode='pending';await page.keyboard.press('Tab');await expect(run()).toBeFocused();await page.keyboard.press('Enter');await expect.poll(()=>!!heldRun).toBe(true);await expect(form().getByRole('status')).toContainText('Closing this panel does not cancel');const pendingAX=await form().ariaSnapshot(),focus=[];focus.push(await close());await open();await expect(args).toHaveValue(literal);await expect(form().getByRole('button',{name:'Waiting for app response…'})).toBeDisabled();const finish=heldRun;heldRun=null;finish();await expect(form().getByRole('region',{name:'App action result'}).locator('pre')).toHaveText('false');
 mode='refuse';await run().focus();await page.keyboard.press('Space');await expect(form().getByRole('alert')).toContainText('No automatic retry');await expect(args).toHaveValue(literal);const refusalActive=await focusRecord();focus.push(await close());await open();await expect(args).toHaveValue(literal);const refusalAX=await form().ariaSnapshot();focus.push(await close());assert.equal(report.actions.length,base+2);
 const observed={width,detail,version,focus,pendingAX,refusalAX,refusalActive,privateLiteralRetained:true,nativeKeys:['ArrowDown','Tab','Space','Enter','Escape'],exactDispatches:2,automaticRedispatches:0};(report.observations??=[]).push(observed);return observed;}
const feedbackItem={id:'feedback:literal-existing-v59',requestId:'literal-existing-v59',title:'Existing literal feedback request',label:'Literal feedback notice',detail:'Fixture-only existing item; opening never sends feedback.',fingerprint:'literal-fingerprint-v59',read:false,reviewable:false,section:'feedback'};
async function seedExistingFeedback(){
 state={...state,revision:state.revision+1,attention:{items:[structuredClone(feedbackItem)]},feedback:{requests:[]},view:{...state.view,agentArgs:JSON.stringify({literal:privateArgs})}};
 emit();await expect.poll(()=>page.evaluate(()=>window.amplifier.getState().revision)).toBeGreaterThanOrEqual(state.revision);
}
async function activityToFeedback(width,version='green'){
 sourceHost=host;await start(width,'standard',version);await seedExistingFeedback();
 const opener=await openAppPanel('Activity','Ready for you'),active=page.getByRole('dialog',{name:'Ready for you',exact:true});
 await expect(active.locator('.a-activity-inbox')).toBeVisible();
 const item=active.locator('.a-attention-open').filter({hasText:'Literal feedback notice'});await expect(item).toHaveCount(1);
 const mark=wire.length;await opener.evaluate(n=>{window.__ins08OpenerReturns=0;n.addEventListener('focus',()=>window.__ins08OpenerReturns++)});
 await item.focus();await page.keyboard.press('Enter');await expect(page.getByRole('dialog',{name:'Send feedback',exact:true})).toBeVisible();
 await expect.poll(()=>wire.filter(x=>x.event==='command'&&x.action==='attention.read'&&x.args.ids?.includes(feedbackItem.id)).length).toBe(1);
 const reads=wire.filter(x=>x.event==='command'&&x.action==='attention.read'&&x.args.ids?.includes(feedbackItem.id));
 assert.deepEqual(reads[0].args,{ids:[feedbackItem.id],fingerprints:{[feedbackItem.id]:feedbackItem.fingerprint}});
 assert.equal(await page.evaluate(()=>window.__ins08OpenerReturns),0,'Non-null Activity->Feedback transition must not restore opener early');
 assert.equal(state.view.panel,'feedback');assert.equal(state.view.agentArgs,JSON.stringify({literal:privateArgs}));
 const beforeClose=await focusRecord(),feedbackAX=await page.getByRole('dialog',{name:'Send feedback',exact:true}).ariaSnapshot();
 await page.keyboard.press('Escape');await expect(page.locator('.a-overlay [role=dialog]')).toHaveCount(0);await settle();
 const openerFocused=await opener.evaluate(n=>n.isConnected&&n===document.activeElement);
 const commands=wire.filter(x=>x.event==='command');assert.equal(commands.some(x=>x.action.startsWith('feedback.')),false,'No Send/report/followup action');
 assert.equal(commands.some(x=>x.action.startsWith('fixture.')),false,'No Run during panel-transition case');
 const observed={width,version,beforeClose,afterClose:await focusRecord(),exactOriginalDOMOpenerFocused:openerFocused,sameSource:true,orderedPanelCommands:commands.filter(x=>x.action==='view.update'&&Object.hasOwn(x.args.patch||{},'panel')).map(x=>x.args.patch.panel),attentionRead:reads[0],transitionWire:wire.slice(mark),feedbackAX,privateLiteralUnchanged:true,domainEffects:0};
 assert.deepEqual(observed.orderedPanelCommands,['activity','feedback',null]);(report.panelTransitions??=[]).push(observed);return observed;
}
async function backdropSequence(width,version){
 sourceHost=host;await start(width,'standard',version);const opener=await openAppPanel('What agents see','What the agent sees');
 const args=JSON.stringify({literal:privateArgs+'-backdrop-'+width});
 await form().getByLabel('Arguments (JSON)',{exact:true}).fill(args);await expect.poll(()=>state.view.agentArgs).toBe(args);
 const target=await dialog().evaluate(node=>{
  const overlay=node.parentElement,r=overlay.getBoundingClientRect();
  for(const y of [r.top+2,r.bottom-2,r.top+r.height/2])for(const x of [r.left+2,r.right-2,r.left+r.width/2]){
   if(x>=0&&y>=0&&x<innerWidth&&y<innerHeight&&document.elementFromPoint(x,y)===overlay){
    window.__ins08BackdropEvents=[];
    for(const type of ['pointerdown','click'])overlay.addEventListener(type,event=>window.__ins08BackdropEvents.push({type,exactOwnBackdrop:event.target===overlay}),{once:true});
    return {x,y,observedExactOwnBackdrop:true};
   }
  }
  return null;
 });
 assert.ok(target,'Native backdrop gesture needs a current observed point outside the dialog');
 const before=wire.filter(x=>x.action==='view.update'&&x.args.patch?.panel===null).length;
 await page.mouse.click(target.x,target.y);await expect(dialog()).toHaveCount(0);await settle();
 const events=await page.evaluate(()=>window.__ins08BackdropEvents);assert.deepEqual(events,[{type:'pointerdown',exactOwnBackdrop:true},{type:'click',exactOwnBackdrop:true}]);
 assert.equal(wire.filter(x=>x.action==='view.update'&&x.args.patch?.panel===null).length,before+1);
 assert.equal(state.view.agentArgs,args);assert.equal(report.actions.filter(x=>x.case===current).length,0);
 const observed={width,version,target,events,originalOpenerFocused:await opener.evaluate(n=>n===document.activeElement),after:await focusRecord(),privateArgsPreserved:true,oneCloseRequest:true,RunRequests:0,automaticRedispatches:0};
 (report.backdropObservations??=[]).push(observed);return observed;
}
try{
 reset();server=createServer((req,res)=>handle(req,res).catch(e=>{report.unexpected.push({case:current,error:e.stack});json(res,{accepted:false,error:e.message},500)}));await new Promise(done=>server.listen(0,'127.0.0.1',done));origin='http://127.0.0.1:'+server.address().port;report.origin=origin;
 if(process.env.INS08_BACKDROP_ONLY==='1'||process.env.INS08_390_ADDENDUM==='1'){
  report.selectedScope=process.env.INS08_390_ADDENDUM==='1'?'V78 four actual390groups only; prior19/11 not rerun':'V74 exact-backdrop regression + two outside controls + narrow pending/refusal + unchanged owner/source negatives; not full prior19 rerun';
  for(const width of (process.env.INS08_390_ADDENDUM==='1'?[390]:[320,1440])){
   await check(`V74.red98a-backdrop-${width}`,async()=>{const o=await backdropSequence(width,'backdrop-red');assert.equal(o.originalOpenerFocused,false,'98a backdrop regression must reproduce');return {...o,expectedDefectReproduced:true}});
   await check(`V74.green-backdrop-${width}`,async()=>{const o=await backdropSequence(width,'green');assert.equal(o.originalOpenerFocused,true,'Own backdrop close must return exact invoker');return o});
   await check(`V74.unrelated-outside-pointer-${width}`,async()=>{
    sourceHost=host;await start(width,'standard');await open();
    await page.evaluate(()=>{const b=document.createElement('button');b.id='literal-unrelated-pointer';b.textContent='Unrelated outside control';b.style.cssText='position:fixed;top:2px;left:2px;z-index:2147483647';document.body.append(b)});
    await page.locator('#literal-unrelated-pointer').click();await expect(dialog()).toBeVisible();await expect(page.locator('#literal-unrelated-pointer')).toBeFocused();
    await page.keyboard.press('Escape');await expect(dialog()).toHaveCount(0);await settle();await expect(page.locator('#literal-unrelated-pointer')).toBeFocused();
    return {width,unrelatedOutsidePointerNotBackdrop:true,outsideFocusPreserved:await focusRecord(),noRunOrSend:true,testSubstitution:'Single literal host test button, no source/control facade'};
   });
  }
 }
 if(!process.env.INS08_SKIP_RED)await check('V57.red-original-native',async()=>{const o=await sequence(320,'standard','red');assert.equal(o.focus[0].openerFocused,true);assert.equal(o.focus[1].openerFocused,false,'Original source must reproduce refusal-close focus defect');assert.equal(o.focus[2].openerFocused,true);return {...o,expectedOriginalDefectReproduced:true}});
 else report.redReusedFrom='/artifacts/ux-tools55-inspector-v34/v57/native-result.json#/cases/0 (same original main9fc598ff, actual stored native red; not a new pass)';
 for(const width of (process.env.INS08_390_ADDENDUM==='1'?[390]:[320,1440])){
  if(process.env.INS08_PANEL_RED)await check(`V59.red02973-activity-feedback-${width}`,async()=>{const o=await activityToFeedback(width,'panel-red');assert.equal(o.exactOriginalDOMOpenerFocused,false,'02973ab must reproduce loss of opener across non-null transition');return {...o,expectedReviewedDefectReproduced:true}});
  await check(`V59.green-activity-feedback-${width}`,async()=>{const o=await activityToFeedback(width);assert.equal(o.exactOriginalDOMOpenerFocused,true,'Close Feedback must return to exact App options invoker from Activity');return o});
 }
 for(const width of [320,390])for(const detail of ['minimal','standard','detailed'])await check(`V57.green-${width}-${detail}`,async()=>{const o=await sequence(width,detail,'green');assert.ok(o.focus.every(f=>f.openerFocused),JSON.stringify(o.focus));return o});
 await check('V57.desktop-control',async()=>{const o=await sequence(1440,'standard','green');assert.ok(o.focus.every(f=>f.openerFocused));return o});
 await check('V57.intentional-outside-and-stale-opener',async()=>{
  await start(1440,'standard');await open();await page.evaluate(()=>{const b=document.createElement('button');b.id='literal-outside';b.textContent='Literal outside host test focus control';document.body.append(b);b.focus()});await expect(page.locator('#literal-outside')).toBeFocused();await page.keyboard.press('Escape');await expect(dialog()).toHaveCount(0);await settle();await expect(page.locator('#literal-outside')).toBeFocused();const moved=await focusRecord();
  await open();await page.evaluate(()=>{const opener=[...document.querySelectorAll('button')].find(n=>n.getAttribute('aria-label')==='App options');opener.remove();document.getElementById('literal-outside').focus()});await page.keyboard.press('Escape');await expect(dialog()).toHaveCount(0);await settle();await expect(page.locator('#literal-outside')).toBeFocused();const detached=await focusRecord();
  return {intentionalOutsideFocusPreserved:moved,detachedOpenerNotReplaced:detached,fixtureActions:0,substitution:'One literal host test control appended outside production root; no source App/control facade.'};
 });
 await check('V57.scope-late-close',async()=>{
  await start(390,'standard');await open();mode='hold-close';await page.getByRole('button',{name:'Close panel',exact:true}).focus();await page.keyboard.press('Enter');await expect.poll(()=>!!heldClose).toBe(true);await expect(dialog()).toHaveCount(0);
  // Producer changes only synthetic source scope after the captured close request.
  scope='literal-scope-B';state={...state,revision:state.revision+1,selectedSessionId:other,view:{...state.view,panel:null}};emit();await expect.poll(()=>page.evaluate(()=>window.amplifier.getState().selectedSessionId)).toBe(other);
  await page.evaluate(()=>{const b=document.createElement('button');b.id='literal-new-scope';b.textContent='New scope intentional focus';document.body.append(b);b.focus()});const before=await focusRecord();const finish=heldClose;heldClose=null;finish();await settle();await expect(page.locator('#literal-new-scope')).toBeFocused();assert.equal(state.selectedSessionId,other);assert.equal(state.view.panel,null);
  return {before,after:await focusRecord(),capturedSource:sid,currentSource:other,noNewSelectionOrDraftAction:true,lateACKDidNotStealFocus:true,fixtureActions:0};
 });
 await check('V59.same-source-unknown-panel-replacement',async()=>{
  sourceHost=host;await start(320,'standard');await seedExistingFeedback();const opener=await openAppPanel('Activity','Ready for you');
  await opener.evaluate(n=>{window.__ins08ReplacementReturns=0;n.addEventListener('focus',()=>window.__ins08ReplacementReturns++)});
  state={...state,revision:state.revision+1,view:{...state.view,panel:'literal-unknown-panel-v59'}};emit();
  const replacement=page.getByRole('dialog',{name:'literal-unknown-panel-v59',exact:true});await expect(replacement).toBeVisible();await settle();
  assert.equal(await page.evaluate(()=>window.__ins08ReplacementReturns),0);
  await replacement.getByRole('button',{name:'Close panel',exact:true}).focus();await page.keyboard.press('Enter');
  await expect(replacement).toHaveCount(0);await settle();assert.equal(await opener.evaluate(n=>n===document.activeElement),true);
  return {unknownPanelIsLiteralProducerValue:true,noPrematureOpenerRestore:true,exactOriginalOpenerReturned:true,fixtureRunCount:0,privateLiteralUnchanged:state.view.agentArgs===JSON.stringify({literal:privateArgs})};
 });
 await check('V59.late-close-preserves-new-invoker',async()=>{
  sourceHost=host;await start(1440,'standard');await open();mode='hold-close';
  await page.getByRole('button',{name:'Close panel',exact:true}).focus();await page.keyboard.press('Enter');await expect.poll(()=>!!heldClose).toBe(true);await expect(dialog()).toHaveCount(0);
  // New real Settings shortcut captures this connected literal test invoker;
  // no private ref, application callback or source module is injected.
  await page.evaluate(()=>{const b=document.createElement('button');b.id='literal-replacement-invoker';b.textContent='Literal replacement invoker';document.body.append(b);b.focus()});
  await page.keyboard.press('Control+,');await expect(page.getByRole('dialog',{name:'Settings',exact:true})).toBeVisible();
  const finish=heldClose;heldClose=null;mode='normal';finish();await settle();
  await expect(page.getByRole('dialog',{name:'Settings',exact:true})).toBeVisible();
  await page.getByRole('dialog',{name:'Settings',exact:true}).getByRole('button',{name:'Close panel',exact:true}).focus();await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog',{name:'Settings',exact:true})).toHaveCount(0);await settle();
  await expect(page.locator('#literal-replacement-invoker')).toBeFocused();
  return {oldCloseACKReleasedOnlyOnce:true,newVisitSurvivedOldACK:true,newExactInvoker:await focusRecord(),testSubstitution:'One literal connected invoker for the production Ctrl+, shortcut; no Settings edits, Save or private ref access.'};
 });
 for(const dimension of ['historyScope','selectedSessionId','hostInstanceId'])await check(`V59.source-invalidation-${dimension}`,async()=>{
  sourceHost=host;await start(1440,'standard');await seedExistingFeedback();const opener=await openAppPanel('Activity','Ready for you');
  await opener.evaluate(n=>{window.__ins08StaleSourceReturns=0;n.addEventListener('focus',()=>window.__ins08StaleSourceReturns++)});
  if(dimension==='historyScope')scope='literal-scope-B';
  if(dimension==='hostInstanceId')sourceHost='fixture-changed-literal-host';
  state={...state,revision:state.revision+1,...(dimension==='selectedSessionId'?{selectedSessionId:other}:{}),view:{...state.view,panel:'feedback'}};emit();
  await expect(page.getByRole('dialog',{name:'Send feedback',exact:true})).toBeVisible();
  const expected=dimension==='historyScope'?scope:dimension==='hostInstanceId'?sourceHost:other;
  await expect.poll(()=>page.evaluate(d=>{const s=window.amplifier.getState();return d==='selectedSessionId'?s.selectedSessionId:s.client?.[d]},dimension)).toBe(expected);
  await settle();assert.equal(await page.evaluate(()=>window.__ins08StaleSourceReturns),0,'Source invalidation cannot restore old opener');
  await page.evaluate(()=>{const b=document.createElement('button');b.id='literal-source-outside';b.textContent='Intentional focus after source invalidation';document.body.append(b);b.focus()});
  await page.keyboard.press('Escape');await expect(page.locator('.a-overlay [role=dialog]')).toHaveCount(0);await settle();await expect(page.locator('#literal-source-outside')).toBeFocused();
  assert.equal(await page.evaluate(()=>window.__ins08StaleSourceReturns),0);
  return {dimension,changedOnlySyntheticIdentity:true,expectedSource:expected,oldOpenerNeverRestored:true,intentionalOutsideFocus:await focusRecord(),noRealHostAccountOrSessionAction:true};
 });
 await check('V59.activity-feedback-outside-focus',async()=>{
  sourceHost=host;await start(1440,'standard');await seedExistingFeedback();const opener=await openAppPanel('Activity','Ready for you');
  await page.locator('.a-attention-open').filter({hasText:'Literal feedback notice'}).focus();await page.keyboard.press('Enter');await expect(page.getByRole('dialog',{name:'Send feedback',exact:true})).toBeVisible();
  await page.evaluate(()=>{const b=document.createElement('button');b.id='literal-transition-outside';b.textContent='Intentional outside focus on successor panel';document.body.append(b);b.focus()});
  await page.keyboard.press('Escape');await expect(page.locator('.a-overlay [role=dialog]')).toHaveCount(0);await settle();await expect(page.locator('#literal-transition-outside')).toBeFocused();
  assert.equal(await opener.evaluate(n=>n===document.activeElement),false);
  return {sameSourceSuccessorPanel:true,intentionalOutsideFocusPreserved:await focusRecord(),noSendOrRuntimeEffect:true};
 });
 report.pass=report.cases.filter(c=>c.status==='PASS').length;report.fail=report.cases.length-report.pass;if(report.fail||report.pageErrors.length||report.unexpected.length||report.offOrigin.length)process.exitCode=1;
}catch(error){
 if(!error.admissionStop)throw error;
 report.admissionStop={exit:error.admissionExit,message:error.message};
 process.exitCode=error.admissionExit;
}finally{
 if(heldRun){const finish=heldRun;heldRun=null;finish()}if(heldClose){const finish=heldClose;heldClose=null;finish()}
 await context?.close();await browser?.close();for(const s of streams)s.end();await new Promise(done=>server?server.close(done):done());
 report.closure={...report.closure,finalContextClosed:true,browserClosed:true,serverClosed:true,remainingSSEStreams:streams.size,normal:true};report.sourceHashes=Object.fromEntries(await Promise.all(['src/main.jsx','src/agent-action-form.jsx','src/api.js','tests/inspector-opener-v57-browser.mjs'].map(async f=>[f,createHash('sha256').update(await readFile(f)).digest('hex')])));await writeFile(path.join(out,'native-result.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({pass:report.pass,fail:report.fail,closure:report.closure,pageErrors:report.pageErrors,unexpected:report.unexpected,offOrigin:report.offOrigin}));
}
