// Compiled App + native Chromium input against a synthetic loopback-only peer.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,expect as baseExpect} from '@playwright/test';
import {startClientArtifactFixture} from './client-artifact-fixture.mjs';
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';
import {buildIdentity} from '../scripts/build-identity.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),dist=join(root,'dist');
const out=process.env.AMPLIFIER_TEST_ARTIFACTS||join(root,'output/new-draft-focus');
const baseline=process.argv.includes('--baseline'),expect=baseExpect.configure({timeout:5000});
if(process.argv.includes('--build'))execFileSync('npm',['run','build'],{stdio:'inherit'});
const built=JSON.parse(await readFile(join(dist,'build.json')));
assert.deepEqual(built,buildIdentity(root));
const sha=async path=>createHash('sha256').update(await readFile(join(root,path))).digest('hex');
const report={baseline,built,source:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),
 hashes:Object.fromEntries(await Promise.all(['src/main.jsx','src/adaptive-work.jsx','src/work-shell.jsx','src/conversation-navigation.js','tests/new-draft-focus-browser.mjs']
  .map(async path=>[path,await sha(path)]))),cases:[],errors:[],unexpected:[],offOrigin:[]};
const text='Unsent café — keep  these spaces.';
const bytes=Buffer.from('Only a synthetic attachment.\n');
const workspace={id:'work',name:'Fixture workspace',path:'/fixture-workspace',available:true};
const setup={title:'',workspace:'',location:{kind:'managed'},bundle:'',selection:{}};
const defaults={phase:'ready',bundle:'fixture-bundle',effective:{instance:'fixture',model:'fixture-model'},providers:[{id:'fixture',info:{display_name:'Fixture'}}]};
const saved={id:'saved',sessionKind:'root',title:'Saved fixture chat',workspace:workspace.path,workspaceId:workspace.id,status:'idle',
 historyManaged:true,historyLoaded:true,draft:'Separate saved draft',messages:[{id:'answer',role:'assistant',text:'Saved fixture transcript'}]};
const seed=()=>({revision:1,view:{setupJourney:'done',workSurface:'home',workHomeView:'overview',navPinned:false,navExpanded:false,draft:''},
 settings:{workspace:workspace.path,suggestedMessages:false},runtime:{available:true},selectedSessionId:null,selectedWorkspaceId:workspace.id,
 workspaces:[workspace],sessions:[saved],canvas:{open:false},attachmentDraftId:'owned-draft',draftAttachments:[],
 workHomeContext:{scope:'all',requestedScope:'all'},
 setup:{providers:[{id:'fixture',module:'provider-fixture',config:{model:'fixture-model'}}],providersLoadedAt:1,providersWorkspace:workspace.path},
 registeredBundles:[{value:'fixture-bundle',label:'Fixture bundle'}],draftDefaults:{'[\"\",\"\",\"managed\"]':defaults}});
const quiet=new Set(['appearance.client.report','shell.report','theme.list','attention.read','providers.suggestionModels','configuration.defaults',
 'providers.list','externalAgents.list','capacity.read','computers.list']);
let state,shell,fixture,browser,held,record,ordinary;
const json=(res,body,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body))};
const update=patch=>{state={...state,...patch,revision:state.revision+1};return state.revision};
const openDraft=()=>update({selectedSessionId:null,view:{...state.view,...ordinary,workSurface:'chat',panel:null,toolbarMenuOpen:false,newSessionDraft:setup}});
async function handle(req,res){
 const url=new URL(req.url,'http://127.0.0.1'),path=url.pathname;
 if(!path.startsWith('/api/'))return false;
 let raw='';for await(const chunk of req)raw+=chunk;
 const body=raw?JSON.parse(raw):null;
 const adapted=shell.response({url:()=>url.href,postDataJSON:()=>body});
 if(adapted!==undefined){json(res,adapted);return true}
 if(path==='/api/conversation/navigation'&&req.method==='GET'&&body===null&&url.searchParams.size===1&&url.searchParams.get('sessionId')===saved.id){
  // This saved chat has one assistant reply and no human message to index.
  json(res,{revision:createHash('sha256').update(saved.messages[0].id).digest('hex'),source:'saved',turns:[],totalMessages:1});return true;
 }
 if(path==='/api/state'&&req.method==='GET'){json(res,shell.state());return true}
 if(path==='/api/actions'&&req.method==='GET'){json(res,[]);return true}
 if(path==='/api/view'&&req.method==='POST'){json(res,{accepted:true});return true}
 if(path==='/api/actions'&&req.method==='POST'){
  const action=body.action==='shell.command'?body.args.action:body.action;
  const args=body.action==='shell.command'?body.args.args:body.args;
  if(quiet.has(action)){
   // The computer chooser reads its list for each chat: a host with no computer.
   json(res,{accepted:true,result:action==='configuration.defaults'?defaults:action==='externalAgents.list'?{agents:[]}:
    action==='computers.list'?{sessionId:args?.sessionId||null,devices:[]}:{}});
   return true;
  }
  record.actions.push(action);
  const reply=()=>json(res,{accepted:true,state:shell.state()});
  if(action==='session.draft'){
   assert.deepEqual(args.location,{kind:'managed'});
   assert.equal(held,null);
   held={reply,compact:revision=>json(res,{accepted:true,hostInstanceId:shell.state().client.hostInstanceId,stateRevision:revision}),
    reject:()=>json(res,{accepted:false,error:'Fixture refused New chat'},409)};
   return true;
  }
  if(action==='view.update'||action==='shell.view.update'){
   const patch=args.patch;
   if(Object.hasOwn(patch,'draft')&&!state.selectedSessionId)ordinary={draft:patch.draft,draftDocument:patch.draftDocument};
   update({view:{...state.view,...patch}});reply();return true;
  }
  if(action==='attachment.add'){
   assert.equal(args.sessionId,null);
   assert.equal(args.expectedDraftId,state.attachmentDraftId);
   assert.equal(args.base64,bytes.toString('base64'));
   update({draftAttachments:[...state.draftAttachments,{id:'file-'+state.draftAttachments.length,name:args.name,kind:'file',size:bytes.length}]});
   reply();return true;
  }
  if(action==='session.select'&&args.id===saved.id){
   update({selectedSessionId:saved.id,view:{...state.view,workSurface:'chat',draft:saved.draft,draftDocument:null}});reply();return true;
  }
 }
 report.unexpected.push({path,method:req.method,action:body?.action});
 json(res,{accepted:false,error:'Outside the synthetic fixture scope'},403);return true;
}
const active=page=>page.evaluate(()=>{
 const el=document.activeElement,rect=el.getBoundingClientRect();
 const hit=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);
 return {tag:el.tagName,label:el.getAttribute('aria-label'),part:el.dataset.part,editable:el.isContentEditable,focusVisible:el.matches(':focus-visible'),
  hit:!!hit&&el.contains(hit),inert:!!el.closest('[inert],[hidden]')};
});
const projection=page=>page.evaluate(()=>window.amplifier.getState());
async function reach(page,target){
 await expect(target).toBeVisible();
 for(let i=0;i<70;i++){
  if(await target.evaluate(node=>node===document.activeElement))return;
  await page.keyboard.press('Tab');
 }
 assert.fail('Not reachable with native Tab: '+target);
}
async function emit(page){
 await page.evaluate(snapshot=>window.emitState(snapshot),shell.state());
 await expect.poll(async()=>(await projection(page)).revision).toBe(state.revision);
}
const release=()=>{const pending=held;held=null;pending.reply()};

async function journey(name,width,hasTouch=false){
 state=seed();ordinary={draft:'',draftDocument:null};held=null;
 shell=createShellHttpFixture(()=>state,{contextValue:context=>({...context,workHomeContext:state.workHomeContext})});
 record={name,width,hasTouch,actions:[]};report.cases.push(record);
 const context=await browser.newContext({viewport:{width,height:900},hasTouch,serviceWorkers:'block'});
 try{
  await context.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin===fixture.origin||['data:','blob:'].includes(url.protocol))return route.continue();
   report.offOrigin.push(url.origin);return route.abort();
  });
  await context.routeWebSocket('**/*',socket=>{report.unexpected.push({socket:new URL(socket.url()).pathname});socket.close()});
  const page=await context.newPage();page.on('pageerror',error=>report.errors.push(error.message));
  await page.addInitScript(installFixtureEvents);
  await page.goto(fixture.origin);
  const newChat=page.locator('.a-home-create').filter({hasText:'New chat'});
  const editor=page.getByRole('textbox',{name:'Message Amplifier',exact:true});
  const heading=page.getByRole('heading',{name:'New chat',exact:true});
  const home=page.getByRole('button',{name:'Amplifier Home',exact:true});
  const target=hasTouch?heading:editor;
  const pending=async()=>{await expect.poll(()=>!!held).toBe(true)};
  const draftReady=async()=>{
   await expect(editor).toBeVisible();
   await expect(editor).toHaveAttribute('contenteditable','true');
   await expect.poll(async()=>(await projection(page)).draftNavigationPending??false).toBe(false);
  };
  const enter=async()=>{
   await expect(newChat).toBeEnabled();
   await reach(page,newChat);await page.keyboard.press('Enter');await pending();
  };
  const verifyFocus=async stage=>{
   await draftReady();
   if(!baseline){
    await expect(target).toBeFocused();
    await expect(target).toBeInViewport();
   }
   const sample=await active(page);
   record[stage]=sample;
   if(baseline)assert.equal(sample.tag,'BODY',stage+' should reproduce the parent regression');
   else assert.ok(sample.hit&&!sample.inert&&sample.focusVisible&&sample.editable!==hasTouch,JSON.stringify(sample));
  };
  await expect(newChat).toBeVisible();
  if(name==='keyboard'){
   await enter();
   assert.notEqual((await active(page)).label,'Message Amplifier','Not before navigation commits');
   openDraft();await emit(page);
   await expect(editor).toHaveAttribute('contenteditable','false');
   assert.notEqual((await active(page)).label,'Message Amplifier','State frame alone is not the action acknowledgement');
   release();await verifyFocus('entry');
   if(baseline||hasTouch)await reach(page,editor);
   await page.keyboard.insertText(text);
   await expect.poll(()=>ordinary.draft).toBe(text);
   const files=['one.txt','two.txt'];
   await page.locator('input[type=file]').first().setInputFiles(files.map(name=>({name,mimeType:'text/plain',buffer:bytes})));
   const snapshot=async()=>{
    const s=await projection(page);
    return {draft:s.view.draft,doc:s.view.draftDocument,attachments:s.draftAttachments,draftId:s.attachmentDraftId,setup:s.view.newSessionDraft,defaults:s.draftDefaults};
   };
   await expect.poll(async()=>(await snapshot()).attachments.length).toBe(2);
   for(const file of files)await expect(page.getByText(file,{exact:true})).toBeVisible();
   const before=await snapshot();
   assert.equal(before.draft,text);assert.deepEqual(before.setup,setup);
   await reach(page,home);await page.keyboard.press('Enter');
   await expect(newChat).toBeVisible();
   await enter();openDraft();release();await verifyFocus('return');
   assert.deepEqual(await snapshot(),before);
   assert.equal(await editor.innerText(),text);
   for(const file of files)await expect(page.getByText(file,{exact:true})).toBeVisible();
   record.preserved=before;
   const count=record.actions.length;
   await reach(page,home);await page.keyboard.press('Enter');
   await expect.poll(()=>state.view.workSurface).toBe('home');
   assert.deepEqual(record.actions.slice(count),['view.update'],'No navigation writes aside from the Home choice');
   openDraft();await emit(page);await draftReady();
   await expect(editor).not.toBeFocused();if(!baseline)await expect(heading).not.toBeFocused();
   assert.deepEqual(await snapshot(),before);
  }else if(name==='pointer'||name==='touch'){
   await newChat[name==='touch'?'tap':'click']();await pending();openDraft();release();await draftReady();
   if(name==='pointer'){await expect(editor).toBeFocused();await expect(heading).not.toBeFocused();}
   else{await expect(editor).not.toBeFocused();await expect(heading).not.toBeFocused();}
   record.after=await active(page);
  }else if(name==='saved-chat'){
  await reach(page,page.getByRole('button',{name:'Open navigation',exact:true}));await page.keyboard.press('Enter');
  const savedRow=page.getByRole('button',{name:saved.title,exact:true});
   await reach(page,savedRow);await page.keyboard.press('Enter');
   await expect(page.getByText('Saved fixture transcript',{exact:true})).toBeVisible();
   await expect(editor).toBeFocused();assert.equal(await editor.innerText(),saved.draft);
   record.after=await active(page);
  }else{
   await enter();
   if(name==='compact-ack'){
    const pending=held;held=null;
    const response=page.waitForResponse(response=>response.url().endsWith('/api/actions')&&response.request().postDataJSON()?.action==='session.draft');
    pending.compact(state.revision+1);await response;
    await expect(newChat).toBeFocused();await expect(editor).not.toBeVisible();
    openDraft();await emit(page);await verifyFocus('entry');
    return;
   }
   if(name==='rejected'){
    const rejected=held;held=null;rejected.reject();
    await expect(page.getByText('Fixture refused New chat',{exact:true})).toBeVisible();
    await expect(newChat).toBeFocused();
    return;
   }
   if(name==='newer-tab')await page.keyboard.press('Tab');
   if(name==='dialog'){
    await page.evaluate(()=>{
     const dialog=document.createElement('dialog'),button=document.createElement('button');
     button.textContent='Fixture dialog control';dialog.append(button);document.body.append(dialog);dialog.showModal();
    });
    await expect(page.getByRole('button',{name:'Fixture dialog control'})).toBeFocused();
   }
   if(name==='guarded-surface'){
    await page.evaluate(()=>{
     const dialog=document.createElement('div');dialog.setAttribute('role','dialog');
     dialog.textContent='Fixture pending dialog';document.body.append(dialog);
    });
    await expect(newChat).toBeFocused();
   }
   openDraft();release();await draftReady();
   await expect(editor).not.toBeFocused();await expect(heading).not.toBeFocused();
   if(name==='dialog')await expect(page.getByRole('button',{name:'Fixture dialog control'})).toBeFocused();
   record.after=await active(page);
  }
  assert.equal(record.actions.filter(action=>action==='session.draft').length,name==='keyboard'?2:name==='saved-chat'?0:1);
 }finally{await context.close()}
}
try{
 fixture=await startClientArtifactFixture({webDirectory:dist},{handleRequest:handle,errors:report.errors});
 browser=await chromium.launch({headless:true});report.chromium=browser.version();
 for(const [name,width,hasTouch] of (baseline?[['keyboard',1440],['keyboard',390]]:[
  ['keyboard',1440],['keyboard',390],['keyboard',390,true],['pointer',1440],['touch',390,true],
  ['compact-ack',1440],['newer-tab',1440],['dialog',390],['guarded-surface',1440],['rejected',1440],['saved-chat',1440]
 ]))await journey(name,width,hasTouch);
 assert.deepEqual(report.unexpected,[]);assert.deepEqual(report.errors,[]);assert.deepEqual(report.offOrigin,[]);
 report.passed=true;console.log(JSON.stringify(report));
}catch(error){report.failure=String(error);throw error}
finally{
 await browser?.close();await fixture?.close();
 await mkdir(out,{recursive:true});await writeFile(join(out,'result.json'),JSON.stringify(report,null,2)+'\n');
}
