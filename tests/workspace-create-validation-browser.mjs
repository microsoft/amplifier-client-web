// Canonical built client against a synthetic, loopback-only HTTP peer.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,expect as baseExpect} from '@playwright/test';
import {buildIdentity} from '../scripts/build-identity.mjs';
import {startClientArtifactFixture} from './client-artifact-fixture.mjs';
import {createShellHttpFixture} from './shell-http-fixture.mjs';

if(process.argv.includes('--build'))execFileSync('npm',['run','build'],{stdio:'inherit'});
const baseline=process.argv.includes('--baseline'),expect=baseExpect.configure({timeout:5000});
const out=process.env.AMPLIFIER_TEST_ARTIFACTS||'output/workspace-create-validation';
const root=fileURLToPath(new URL('../',import.meta.url)),dist=join(root,'dist');
const built=JSON.parse(await readFile(join(dist,'build.json')));
assert.deepEqual(built,buildIdentity(root));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const html=await readFile(join(dist,'index.html'),'utf8');
const assets=['index.html','build.json',...Array.from(html.matchAll(/(?:src|href)="\/(assets\/[^"]+)"/g),m=>m[1])];
const report={baseline,built,source:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),
 sources:Object.fromEntries(await Promise.all(['src/workspace-setup.jsx','src/work-shell.jsx','src/main.jsx',
  'tests/workspace-create-validation-browser.mjs','tests/shell-http-fixture.mjs','build-inputs.lock.json','package-lock.json'].map(async path=>[path,hash(await readFile(path))]))),
 assets:Object.fromEntries(await Promise.all(assets.map(async path=>[path,hash(await readFile(join(dist,path)))]))),
 cases:[],unexpected:[],offOrigin:[],serverErrors:[]};
await mkdir(out,{recursive:true});

const nameError='Enter a workspace name, without a folder path.';
const genericError='A symbolic link uses this workspace name. Use existing folder to choose its destination explicitly.';
const fixtureRoot='/workspace-create-fixture';
const places=['north','south'].map(id=>({id,path:`${fixtureRoot}/${id}`,name:`Fixture ${id}`,available:true}));
const created={id:'fixture-created',path:`${fixtureRoot}/fixture-blank`,name:'Fixture Blank',available:true};
const text='Unsent workspace fixture draft: retain  two spaces.';
const draft={draft:text,draftDocument:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text}]}]},
 newSessionDraft:{workspace:places[0].path,location:{kind:'workspace'}}};
const seed=()=>({revision:1,settings:{workspace:places[0].path,suggestedMessages:false},runtime:{available:true},
 view:{setupJourney:'done',workSurface:'chat',navPinned:true,...structuredClone(draft)},workspaces:structuredClone(places),
 sessions:[],selectedSessionId:null,selectedWorkspaceId:'north',attachmentDraftId:'fixture-attachment-draft',draftAttachments:[],
 registeredBundles:[{value:'fixture',label:'Fixture bundle'}],setup:{providers:[{id:'fixture',enabled:true,config:{}}],providersLoadedAt:1,providersWorkspace:places[0].path},
 workspaceDefaults:{root:fixtureRoot},canvas:{open:false}});
const json=(res,data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data))};
const readActions=new Set(['appearance.client.report','shell.report','attention.read','theme.list','configuration.defaults','providers.list','externalAgents.list','bundles.list','computers.list']);
const sample=page=>page.evaluate(()=>{
 const el=document.activeElement,rect=el.getBoundingClientRect(),css=getComputedStyle(el);
 return {tag:el.tagName,id:el.id,withinForm:!!el.closest('.a-workspace-setup'),focusVisible:el.matches(':focus-visible'),
  outline:css.outlineStyle,hit:el.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2))};
});
const browser=await chromium.launch({headless:true,args:['--disable-background-networking','--proxy-server=http://127.0.0.1:9','--proxy-bypass-list=127.0.0.1;localhost']});
report.browser=browser.version();
try{
 for(const [width,height] of [[1440,900],[390,844]]){
  const row={width,height,actions:[],steps:{},pageErrors:[]};report.cases.push(row);
  let state=seed(),held,prepareCase='invalid';
  const prepared=new Set(),createdPlans=new Set();
  const shell=createShellHttpFixture(()=>state),streams=new Set();
  const emit=()=>{for(const res of streams)res.write(`event: state\ndata: ${JSON.stringify(shell.state())}\n\n`)};
  const update=patch=>{state={...state,...patch,revision:state.revision+1};emit()};
  const fixture=await startClientArtifactFixture({webDirectory:dist},{errors:report.serverErrors,async handleRequest(req,res){
   const url=new URL(req.url,'http://127.0.0.1');if(!url.pathname.startsWith('/api/'))return false;
   let raw='';for await(const chunk of req)raw+=chunk;const body=raw?JSON.parse(raw):{};
   const adapted=shell.response({url:()=>url.href,postDataJSON:()=>body});
   if(adapted!==undefined)json(res,adapted);
   else if(url.pathname==='/api/events'&&req.method==='GET'){
    res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache'});streams.add(res);res.on('close',()=>streams.delete(res));emit();
   }else if(url.pathname==='/api/state'&&req.method==='GET')json(res,shell.state());
   else if(url.pathname==='/api/view'&&req.method==='POST')json(res,{accepted:true});
   else if(url.pathname==='/api/actions'&&req.method==='GET')json(res,[]);
   else if(url.pathname==='/api/actions'&&req.method==='POST'){
    const {action,args={}}=body;row.actions.push({action,args});
    // The computer chooser reads its list for each chat: a host with no computer.
    if(readActions.has(action))json(res,{accepted:true,result:action==='theme.list'?{items:[],errors:[]}:action==='bundles.list'?{items:state.registeredBundles}:
     action==='computers.list'?{sessionId:args.sessionId||null,devices:[]}:{}});
    else if(action==='workspace.list'&&args.query===''&&args.offset===0&&args.limit===40)json(res,{accepted:true,result:{items:places,total:places.length,nextOffset:null}});
    else if(action==='workspace.starters.list'&&!Object.keys(args).length)json(res,{accepted:true,result:{items:[{id:'blank',name:'Blank',description:'An empty folder. Use your existing defaults.',repositories:[]}]}});
    else if(action==='workspace.prepare'&&args.starterId==='blank'&&Object.keys(args).length===2){
     if(args.name==='fixture/invalid'){
      const reply=()=>json(res,{accepted:false,error:nameError},409);
      if(prepareCase==='hold'){assert.equal(held,undefined);held=reply}else reply();
     }else if(!baseline&&args.name==='Fixture Conflict')json(res,{accepted:false,error:genericError},409);
     else if(!baseline&&[created.name,'Fixture Unknown'].includes(args.name)){
      const planId=args.name===created.name?'fixture-blank':'fixture-unknown';
      assert.ok(!prepared.has(planId));prepared.add(planId);
      json(res,{accepted:true,result:{planId,path:`${fixtureRoot}/${planId}`,disposition:'create'}});
     }else throw Error('Out-of-fixture preparation arguments');
    }else if(!baseline&&action==='workspace.create'&&args.fromDraft===true&&Object.keys(args).length===2&&prepared.has(args.planId)){
     assert.ok(!createdPlans.has(args.planId),'no repeat or retry');
     createdPlans.add(args.planId);
     // No path is accessed or created: only the allowlisted Blank mutates memory.
     if(args.planId==='fixture-blank'){
      update({workspaces:[...places,created]});
      json(res,{accepted:true,result:{workspaceId:created.id,path:created.path},state:shell.state()});
     }else json(res,{},502); // No readable action acknowledgment.
    }else if(!baseline&&action==='view.update'&&Object.keys(args.patch||{}).join()==='newSessionDraft'){
     const placement={...draft.newSessionDraft,title:'',workspace:created.path,bundle:'',selection:{}};
     assert.deepEqual(args.patch.newSessionDraft,placement);
     assert.ok(createdPlans.has('fixture-blank'));
     update({view:{...state.view,newSessionDraft:placement}});json(res,{accepted:true,state:shell.state()});
    }else{
     report.unexpected.push({path:url.pathname,action,args});json(res,{accepted:false,error:'Not an allowed synthetic action'},400);
    }
   }else{report.unexpected.push({path:url.pathname,method:req.method});json(res,{accepted:false},400)}
   return true;
  }});
  const context=await browser.newContext({viewport:{width,height},hasTouch:width===390,serviceWorkers:'block'});
  try{
   await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin===fixture.origin||['data:','blob:'].includes(url.protocol))return route.continue();
    report.offOrigin.push(url.origin);return route.abort();
   });
   await context.routeWebSocket('**/*',socket=>{report.unexpected.push({websocket:new URL(socket.url()).pathname});socket.close()});
   const page=await context.newPage();page.on('pageerror',e=>row.pageErrors.push(e.message));
   await page.goto(fixture.origin);
   const button=name=>page.getByRole('button',{name,exact:true});
   const reach=async loc=>{
    await expect(loc).toBeVisible();
    for(let i=0;i<65;i++){
     if(await loc.evaluate(el=>el===document.activeElement))return;
     await page.keyboard.press('Tab');
    }
    assert.fail('Not reachable by native Tab: '+loc);
   };
   const enter=async loc=>{await reach(loc);await page.keyboard.press('Enter')};
   const chooser=button('Choose workspace'),dialog=page.getByRole('dialog',{name:'Choose a workspace'});
   const form=dialog.getByRole('form',{name:'Create workspace'}),name=form.getByRole('textbox',{name:'Workspace name'});
   const create=form.getByRole('button',{name:'Create workspace'}),search=dialog.getByRole('searchbox',{name:'Find a workspace'});
   const openForm=async()=>{await enter(dialog.getByRole('button',{name:'New workspace',exact:true}));await expect(name).toBeFocused();await expect(create).toBeDisabled();await expect(form.getByRole('combobox')).toHaveValue('blank')};
   const typeName=async()=>{await expect(name).toBeFocused();await page.keyboard.type('fixture/invalid');await expect(name).toHaveValue('fixture/invalid')};
   await expect(page.locator('.ProseMirror')).toHaveText(text);
   await enter(chooser);await openForm();await typeName();
   const response=page.waitForResponse(r=>r.request().method()==='POST'&&r.request().postDataJSON()?.action==='workspace.prepare');
   await enter(create);
   const rejection=await response;
   assert.equal(rejection.status(),409);assert.equal((await rejection.json()).error,nameError);
   const alert=form.getByRole('alert').filter({hasText:/Could not save|without a folder path/});
   await expect(alert).toBeVisible();await expect(name).toHaveValue('fixture/invalid');
   const fieldId=await name.getAttribute('id'),step=row.steps.invalid={
    status:rejection.status(),formMessage:await alert.innerText(),alerts:await page.getByRole('alert').allTextContents(),
    description:await name.getAttribute('aria-describedby'),invalid:await name.getAttribute('aria-invalid'),focus:await sample(page)};
   if(baseline){
    assert.equal(step.formMessage,'Could not save. Your choices are kept.');
    assert.equal(step.alerts.filter(t=>t.includes(nameError)).length,1);
    assert.equal(step.description,null);assert.equal(step.invalid,null);assert.equal(step.focus.tag,'BODY');
   }else{
    await expect(name).toHaveAccessibleDescription(nameError);
    assert.equal(step.formMessage,nameError);assert.equal(step.alerts.filter(t=>t.includes(nameError)).length,1);
    assert.equal(step.invalid,'true');
    assert.deepEqual(step.focus,{tag:'INPUT',id:fieldId,withinForm:true,focusVisible:true,outline:'solid',hit:true});
    await page.keyboard.press('End');await page.keyboard.press('Backspace');
    await expect(name).not.toHaveAttribute('aria-invalid','true');
    await expect(form.getByText(nameError,{exact:true})).toHaveCount(0);
   }
   await enter(form.getByRole('button',{name:'Cancel',exact:true}));
   await expect(search).toBeFocused();await page.keyboard.press('Escape');await expect(chooser).toBeFocused();
   const placementActions=()=>row.actions.filter(a=>['workspace.prepare','workspace.create','workspace.add'].includes(a.action));
   assert.deepEqual(placementActions(),
    [{action:'workspace.prepare',args:{name:'fixture/invalid',starterId:'blank'}}]);
   const projection=()=>page.evaluate(()=>window.amplifier.getState());
   const observed=await projection();
   assert.deepEqual(Object.fromEntries(Object.keys(draft).map(k=>[k,observed.view[k]])),draft);
   assert.deepEqual(observed.workspaces,places);assert.deepEqual(observed.sessions,[]);
   assert.equal(observed.attachmentDraftId,state.attachmentDraftId);
   row.preservationBeforeCreate=true;
   if(!baseline){
    const start=async(value='fixture/invalid')=>{await enter(chooser);await openForm();await page.keyboard.type(value);await expect(name).toHaveValue(value)};
    const expectNameError=async()=>{await expect(name).toHaveAccessibleDescription(nameError);await expect(name).toHaveAttribute('aria-invalid','true')};
    const cancel=async()=>{await enter(form.getByRole('button',{name:'Cancel',exact:true}));await expect(search).toBeFocused();await page.keyboard.press('Escape');await expect(chooser).toBeFocused()};
    const close=dialog.getByRole('button',{name:'Close Choose a workspace'});
    const hold=async()=>{prepareCase='hold';await start();await reach(create);await page.keyboard.press('Space');await expect.poll(()=>!!held).toBe(true)};
    const release=()=>{const reply=held;held=undefined;prepareCase='invalid';reply()};

    await start();await page.keyboard.press('Enter');await expectNameError();await expect(name).toBeFocused();
    row.steps.implicitEnter=await sample(page);assert.ok(row.steps.implicitEnter.focusVisible&&row.steps.implicitEnter.hit);
    await cancel();

    await start();await create.click();await expectNameError();await expect(name).not.toBeFocused();
    row.steps.pointer=await sample(page);await cancel();

    await hold();
    await page.keyboard.press('Tab');await expect(close).toBeFocused();release();
    await expectNameError();await expect(close).toBeFocused();row.steps.newerTab=await sample(page);
    await cancel();

    await hold();await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);await expect(chooser).toBeFocused();
    await start('Newer text');const oldReply=page.waitForResponse(r=>r.request().method()==='POST'&&r.request().postDataJSON()?.args?.name==='fixture/invalid');
    release();await oldReply;
    // A following exact read through the action queue cannot overtake prepare.
    await page.evaluate(()=>window.amplifier.dispatch('bundles.list',{}));
    await expect(name).toHaveValue('Newer text');await expect(name).toBeFocused();await expect(form.getByRole('alert')).toHaveCount(0);
    row.steps.reopened=await sample(page);await cancel();

    await hold();update({selectedWorkspaceId:'south'});
    await expect.poll(async()=>(await projection()).selectedWorkspaceId).toBe('south');
    release();await expect(create).toBeEnabled();
    await expect(name).not.toBeFocused();await expect(name).not.toHaveAttribute('aria-invalid','true');
    await expect(form.getByRole('alert')).toHaveCount(0);await expect(name).toHaveValue('fixture/invalid');
    row.steps.changedWorkspace=await sample(page);await cancel();
    update({selectedWorkspaceId:'north'});await expect.poll(async()=>(await projection()).selectedWorkspaceId).toBe('north');

    await start('Fixture Conflict');await enter(create);
    await expect(form.getByRole('alert')).toHaveText(genericError);
    await expect(name).not.toHaveAttribute('aria-invalid','true');
    await expect(name).not.toHaveAttribute('aria-describedby',/.+/);
    await expect(page.getByRole('alert').filter({hasText:genericError})).toHaveCount(1);
    row.steps.generic=await form.getByRole('alert').innerText();await cancel();
    assert.equal(placementActions().filter(a=>a.action!=='workspace.prepare').length,0);

    await start(created.name);await enter(create);
    await expect(dialog).toHaveCount(0);await expect(chooser).toBeFocused();await expect(chooser).toHaveText(created.name);
    row.steps.validBlank=await sample(page);
    const success=await projection(),{newSessionDraft,...draftContent}=draft;
    assert.deepEqual(Object.fromEntries(Object.keys(draftContent).map(k=>[k,success.view[k]])),draftContent);
    assert.deepEqual(success.workspaces,[...places,created]);assert.deepEqual(success.sessions,[]);
    assert.equal(success.view.newSessionDraft.workspace,created.path);assert.equal(success.attachmentDraftId,state.attachmentDraftId);

    await start('Fixture Unknown');await enter(create);
    const unknown=form.getByRole('alert');
    await expect(unknown).toContainText('The workspace change was not confirmed. Do not submit it again.');
    await expect(create).toBeDisabled();await expect(name).toBeDisabled();await expect(name).not.toHaveAttribute('aria-invalid','true');
    await expect(page.getByRole('alert').filter({hasText:/unexpected response/i})).toHaveCount(1);
    row.steps.unconfirmed=await unknown.innerText();
    await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);await expect(chooser).toBeFocused();
    assert.deepEqual(placementActions(),[
     ...Array.from({length:6},()=>({action:'workspace.prepare',args:{name:'fixture/invalid',starterId:'blank'}})),
     {action:'workspace.prepare',args:{name:'Fixture Conflict',starterId:'blank'}},
     {action:'workspace.prepare',args:{name:created.name,starterId:'blank'}},
     {action:'workspace.create',args:{planId:'fixture-blank',fromDraft:true}},
     {action:'workspace.prepare',args:{name:'Fixture Unknown',starterId:'blank'}},
     {action:'workspace.create',args:{planId:'fixture-unknown',fromDraft:true}},
    ]);
    assert.deepEqual(await projection(),success);row.preservationAfterCreate=true;
   }
   assert.deepEqual(row.pageErrors,[]);row.status=baseline?'reproduced':'pass';
  }catch(e){row.status='fail';row.error=e.stack;process.exitCode=1}
  finally{
   await context.close();row.contextClosed=context.pages().length===0;
   for(const res of streams)res.end();
   await fixture.close();
   row.listenerAfterClose=await fetch(fixture.origin,{signal:AbortSignal.timeout(1000)}).then(r=>r.status,e=>e.cause?.code);
   assert.equal(row.listenerAfterClose,'ECONNREFUSED');
  }
  console.log(JSON.stringify({width,status:row.status,error:row.error?.split('\n')[0]}));
 }
 assert.deepEqual(report.unexpected,[]);assert.deepEqual(report.serverErrors,[]);assert.deepEqual(report.offOrigin,[]);
}finally{
 await browser.close();report.browserClosed=!browser.isConnected();
 await writeFile(join(out,'journey.json'),JSON.stringify(report,null,2)+'\n');
 assert.ok(report.browserClosed&&report.cases.every(row=>row.contextClosed));
}