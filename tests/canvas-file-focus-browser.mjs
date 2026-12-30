// Compiled production client, real Chromium input, synthetic loopback-only host.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,expect as baseExpect} from '@playwright/test';
import {buildIdentity} from '../scripts/build-identity.mjs';
import {startClientArtifactFixture} from './client-artifact-fixture.mjs';
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),dist=join(root,'dist');
const out=process.env.AMPLIFIER_TEST_ARTIFACTS,baseline=process.argv.includes('--baseline');
const expect=baseExpect.configure({timeout:5000});
assert.ok(out,'Set AMPLIFIER_TEST_ARTIFACTS to an owned results directory');
if(process.argv.includes('--build'))execFileSync('npm',['run','build'],{stdio:'inherit'});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const sha=async file=>hash(await readFile(join(root,file)));
const built=JSON.parse(await readFile(join(dist,'build.json')));
assert.deepEqual(built,buildIdentity(root));
const report={baseline,built,source:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),
 hashes:Object.fromEntries(await Promise.all(['dist/index.html','build-inputs.lock.json','package-lock.json',
  'tests/canvas-file-focus-browser.mjs','src/main.jsx','src/shell-panels.jsx','src/canvas-library.jsx','src/canvas-navigation.jsx'].map(async file=>[file,await sha(file)]))),
 cases:[],errors:[],unexpected:[],offOrigin:[],cleanup:{}};
const wid='file-focus-work',sid='file-focus-chat',other='other-chat';
const workspace={id:wid,name:'Synthetic workspace',path:'/synthetic-workspace',available:true};
const draft='Unsent café — exact draft.',title='canvas-focus.md',file=workspace.path+'/'+title;
const content='# Saved file canary\n\nExact synthetic source.\n';
const id='saved-file',kind='markdown';
const resource={viewId:'primary',resourceId:id,resourceRevision:hash(content),generation:1};
const renderer='builtin.canvas.markdown';
const row={id,title,kind,path:file,sessionId:sid,workspaceId:wid,revision:1,open:true};
const result={id,revision:1,reference:`amplifier-canvas://artifact/${id}?session=${sid}&version=1`,presentation:'canvas'};
const view={...resource,renderer,choices:[{id:renderer,label:'Standard viewer'}],available:true,
 versions:[{version:1}],latestVersion:1,runningVersion:1,selectedVersion:null,view:{}};
const chat=(id,title)=>({id,title,workspace:workspace.path,workspaceId:wid,sessionKind:'root',status:'idle',historyManaged:true,historyLoaded:true,messages:[]});
const seed=()=>({revision:1,settings:{workspace:workspace.path,suggestedMessages:false},runtime:{available:true},
 selectedSessionId:sid,selectedWorkspaceId:wid,sessions:[chat(sid,'Fixture chat'),chat(other,'Other chat')],workspaces:[workspace],
 canvas:{placeholder:true,open:false,sessionId:sid,workspaceId:wid},canvasWorkspace:{views:[]},canvasArtifacts:[],
 view:{setupJourney:'done',workSurface:'chat',navPinned:false,navExpanded:false,draft,canvasWidth:1040,canvasDraft:{}}});
let state,shell,fixture,browser,held,record;
const json=(res,data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data))};
const update=patch=>{state={...state,...patch,revision:state.revision+1};return state.revision};
const open=(overrides={})=>update({canvas:{...row,content,view:{},...overrides},
 canvasWorkspace:{views:[{...view,resourceId:overrides.id??id}]},canvasArtifacts:[{...row,tabOpen:true,...overrides}],
 view:{...state.view,canvasDraft:{...state.view.canvasDraft,open:false,library:false,browser:false,overview:false}}});
const quiet=new Set(['appearance.client.report','shell.report','theme.list','attention.read',
 'canvas.views.status','canvas.views.command','configuration.defaults','providers.list','externalAgents.list','computers.list']);

async function handle(req,res){
 const url=new URL(req.url,'http://127.0.0.1'),path=url.pathname;
 if(!path.startsWith('/api/'))return false;
 let raw='';for await(const chunk of req)raw+=chunk;
 const body=raw?JSON.parse(raw):null;
 const adapted=shell.response({url:()=>url.href,postDataJSON:()=>body});
 if(adapted!==undefined){json(res,adapted);return true}
 // The wide chat rail reads an index even when these fixture chats are empty.
 if(path==='/api/conversation/navigation'&&req.method==='GET'&&body===null&&url.searchParams.size===1&&url.searchParams.has('sessionId')){
  const session=state.sessions.find(row=>row.id===url.searchParams.get('sessionId'));
  if(Array.isArray(session?.messages)&&session.messages.length===0){
   json(res,{revision:hash(''),source:'saved',turns:[],totalMessages:0});return true;
  }
 }
 if(path==='/api/state'&&req.method==='GET'){json(res,shell.state());return true}
 if(path==='/api/actions'&&req.method==='GET'){json(res,[]);return true}
 if(path==='/api/view'&&req.method==='POST'){json(res,{accepted:true});return true}
 if(path==='/api/actions'&&req.method==='POST'){
  const {action,args}=body;
  const reply=value=>json(res,{accepted:true,result:value,state:shell.state()});
  if(action==='canvas.visibility'){
   update({canvas:{...state.canvas,open:args.open}});reply();return true;
  }
  if(action==='view.update'){update({view:{...state.view,...args.patch}});reply();return true}
  if(action==='canvas.show'){
   assert.equal(held,null);assert.equal(args.path,title);assert.equal(args.kind,'auto');
   record.opens.push(args);
   held={reply:()=>reply(result),compact:revision=>json(res,{accepted:true,result,hostInstanceId:shell.state().client.hostInstanceId,stateRevision:revision}),
    reject:()=>json(res,{accepted:false,error:'Synthetic file refusal'},409)};
   return true;
  }
  if(action==='canvas.views.command'&&args.action==='canvas.view'){
   for(const [key,value] of Object.entries(resource))assert.equal(args[key],value,key);
   const next={...state.canvas.view,...args.args.patch};
   update({canvas:{...state.canvas,view:next},canvasWorkspace:{views:[{...view,view:next}]}});
   reply();return true;
  }
  // The computer chooser reads its list for each chat: a host with no computer.
  if(quiet.has(action)){json(res,{accepted:true,result:action==='computers.list'?{sessionId:args?.sessionId||null,devices:[]}:{}});return true}
 }
 report.unexpected.push({path,method:req.method,action:body?.action});
 json(res,{accepted:false,error:'Outside the synthetic fixture scope'},403);return true;
}

const active=page=>page.evaluate(()=>{
 const n=document.activeElement,r=n.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
 return {tag:n.tagName,label:n.getAttribute('aria-label'),text:n===document.body?'':n.textContent.trim().slice(0,100),
  inert:!!n.closest('[inert],[hidden]'),hit:!!hit&&n.contains(hit),focusVisible:n.matches(':focus-visible'),editable:n.isContentEditable||n.matches('input,textarea')};
});
const projection=page=>page.evaluate(()=>window.amplifier.getState());
async function tabTo(page,target){
 await expect(target).toBeVisible();
 for(let i=0;i<80;i++){
  if(await target.evaluate(node=>node===document.activeElement))return;
  await page.keyboard.press('Tab');
 }
 assert.fail('Not reachable with native Tab: '+target);
}
async function emit(page){
 const revision=state.revision;
 await page.evaluate(snapshot=>window.emitState(snapshot),shell.state());
 await expect.poll(async()=>(await projection(page)).revision).toBeGreaterThanOrEqual(revision);
}
const settle=async (action,...args)=>{const response=held;held=null;response[action](...args)};
const tick=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));

async function journey(name,width,scheme='light',hasTouch=false){
 state=seed();state.view.scheme=scheme;held=null;shell=createShellHttpFixture(()=>state);
 record={name,width,scheme,hasTouch,opens:[]};report.cases.push(record);
 const context=await browser.newContext({viewport:{width,height:width<500?844:900},colorScheme:scheme,hasTouch,serviceWorkers:'block'});
 try{
  await context.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin===fixture.origin||['data:','blob:'].includes(url.protocol))return route.continue();
   report.offOrigin.push(url.origin);return route.abort();
  });
  await context.routeWebSocket('**/*',socket=>{report.unexpected.push({socket:new URL(socket.url()).pathname});socket.close()});
  const page=await context.newPage();page.on('pageerror',error=>report.errors.push(error.message));
  await page.addInitScript(installFixtureEvents);
  if(width>=1000&&name!=='keyboard-auto')await page.addInitScript(()=>localStorage.setItem('amplifier.canvas-navigation.v1','tabs'));
  await page.goto(fixture.origin);
  const editor=page.getByRole('textbox',{name:'Message Amplifier',exact:true,includeHidden:true});
  await expect(editor).toHaveText(draft);
  const canvas=page.locator('#workspace-canvas'),toggle=page.getByRole('button',{name:'Open canvas',exact:true});
  await tabTo(page,toggle);await page.keyboard.press('Enter');
  // Open a workspace file via the unified Canvas header + menu.
  const opener=canvas.getByRole('button',{name:'Open file or website in Canvas',exact:true});
  await tabTo(page,opener);await page.keyboard.press('Enter');
  const openWorkspaceFileItem=page.getByRole('menuitem',{name:/Open workspace file/});
  await expect(openWorkspaceFileItem).toBeFocused();
  await page.keyboard.press('Enter');
  const input=canvas.getByRole('textbox',{name:'File in this workspace'});
  await expect(input).toBeFocused();
  if(name!=='passive'){
   await page.keyboard.type(title);await expect(input).toHaveValue(title);
   await expect.poll(()=>state.view.canvasDraft.path).toBe(title);
  }else await expect.poll(()=>state.view.canvasDraft.open).toBe(true);
  const form=canvas.locator('.a-canvas-file-form'),submit=form.getByRole('button',{name:'Open file',exact:true});
  const target=width>=1000?canvas.getByRole('tab',{name:title,exact:true}):
   canvas.getByRole('button',{name:`Open documents, 1 open, ${title}`,exact:true});
  if(name==='passive'){
   open();await emit(page);
  }else{
   if(name==='programmatic')await form.evaluate(node=>node.requestSubmit(node.querySelector('button[type=submit]')));
   else if(name==='pointer')await submit.click();
   else if(name==='touch')await submit.tap();
   else if(name==='button') {await tabTo(page,submit);await page.keyboard.press('Space')}
   else await page.keyboard.press('Enter');
   await expect.poll(()=>!!held).toBe(true);
   await expect(form).toBeVisible();
   if(!['pointer','touch','button'].includes(name))await expect(input).toBeFocused();
   if(name==='rejected'){
    await settle('reject');await expect(page.getByText('Synthetic file refusal',{exact:true}).first()).toBeVisible();
    await expect(input).toBeFocused();await expect(form).toBeVisible();await expect(editor).toHaveText(draft);
   assert.deepEqual(record.opens,[{kind:'auto',path:title,sessionId:sid}]);record.after=await active(page);return;
   }
   if(name==='newer-tab'){await page.keyboard.press('Tab');await expect(form.getByRole('button',{name:'Browse'})).toBeFocused()}
   if(name==='newer-focus')await page.getByRole('button',{name:'Hide canvas',exact:true}).focus();
   if(name==='cross-chat'){
    update({selectedSessionId:other,canvas:{open:false,placeholder:true,sessionId:other,workspaceId:wid},view:{...state.view,draft:'Other chat draft',canvasDraft:{}}});
    await emit(page);await settle('reply');await expect(editor).toHaveText('Other chat draft');
    assert.deepEqual(record.opens,[{kind:'auto',path:title,sessionId:sid}]);
    record.after=await active(page);assert.ok(!record.after.label?.includes(title));return;
   }
   const revision=open(name==='wrong-resource'?{id:'different-file'}:{});
   if(name==='compact-ack'){
    await settle('compact',revision);await expect(form).toBeVisible();
    await emit(page);
   }else if(name==='stream-first'){
    await emit(page);await expect(form).toHaveCount(0);await expect(target).not.toBeFocused();
    await settle('reply');
   }else await settle('reply');
  }
  await expect(form).toHaveCount(0);
  await expect(canvas.getByText('Saved file canary',{exact:true})).toBeVisible();
  await expect(editor).toHaveText(draft);
  const projected=await projection(page);
  const {canvas:current,selectedSessionId,selectedWorkspaceId}=projected;
  if(!baseline&&name!=='passive')assert.deepEqual(record.opens,[{kind:'auto',path:title,sessionId:sid}]);
  assert.equal(selectedSessionId,sid);assert.equal(selectedWorkspaceId,wid);
  assert.deepEqual(current,{...row,...(name==='wrong-resource'?{id:'different-file'}:{}),content,view:{}});
  record.binding={id:current.id,path:current.path,sessionId:selectedSessionId,workspaceId:selectedWorkspaceId,sourceSha256:hash(current.content),draft:await editor.textContent()};
  if(['keyboard','keyboard-auto','button','compact-ack','stream-first'].includes(name)){
   if(!baseline){await expect(target).toBeFocused();await expect(target).toBeInViewport()}
   record.after=await active(page);
   if(baseline)assert.equal(record.after.tag,'BODY','Exact parent must reproduce focus loss');
   else{
    assert.ok(record.after.hit&&!record.after.inert&&record.after.focusVisible&&!record.after.editable,JSON.stringify(record.after));
    await page.keyboard.press('Tab');
    const next=await active(page);assert.ok(next.hit&&!next.inert&&next.tag!=='BODY');
    await page.keyboard.press('Shift+Tab');await expect(target).toBeFocused();
    record.nextTab=next;
    const compactHeader=await canvas.getAttribute('data-compact-actions')==='true';
    if(compactHeader){
     const moreBtn=canvas.getByRole('button',{name:'More canvas options',exact:true});
     await tabTo(page,moreBtn);await page.keyboard.press('Enter');
     const sourceItem=page.getByRole('menuitem',{name:'View source',exact:true});
     await expect(sourceItem).toBeVisible();await sourceItem.focus();await page.keyboard.press('Enter');
     await expect.poll(async()=>(await projection(page)).canvas.view.source).toBe(true);
     await expect(moreBtn).toBeFocused();
     await page.keyboard.press('Enter');
     const previewItem=page.getByRole('menuitem',{name:'Show preview',exact:true});
     await expect(previewItem).toBeVisible();await previewItem.focus();await page.keyboard.press('Enter');
     await expect(canvas.getByText('Saved file canary',{exact:true})).toBeVisible();
     await expect(moreBtn).toBeFocused();
    }else{
     const source=canvas.getByRole('button',{name:'View source',exact:true});
     await tabTo(page,source);await page.keyboard.press('Enter');
     await expect.poll(async()=>(await projection(page)).canvas.view.source).toBe(true);
     const preview=canvas.getByRole('button',{name:'Show preview',exact:true});
     await expect(preview).toBeFocused();
     await page.keyboard.press('Enter');await expect(canvas.getByText('Saved file canary',{exact:true})).toBeVisible();
    }
    assert.equal((await projection(page)).canvas.content,content);await expect(editor).toHaveText(draft);
   }
  }else{
   await tick(page);record.after=await active(page);
   if(name==='newer-focus')await expect(page.getByRole('button',{name:'Hide canvas',exact:true})).toBeFocused();
   else assert.ok(!record.after.label?.includes(title),JSON.stringify(record.after));
  }
 }catch(error){record.failure=String(error);record.activeAtFailure=await active(context.pages()[0]).catch(()=>null);throw error}
 finally{await context.close()}
}

try{
 fixture=await startClientArtifactFixture({webDirectory:dist},{handleRequest:handle,errors:report.errors});
 browser=await chromium.launch({headless:true});report.chromium=browser.version();report.executable=chromium.executablePath();
 const keyboard=[['keyboard',1440],['keyboard',390],['keyboard',390,'dark']];
 for(const args of (baseline?keyboard:[...keyboard,['keyboard',390,'light',true],['keyboard-auto',1440],['button',1440],
  ['compact-ack',390],['stream-first',1440],['rejected',1440],['newer-tab',1440],['newer-focus',1440],
  ['cross-chat',1440],['wrong-resource',1440],['passive',1440],['programmatic',1440],['pointer',1440],['touch',390,'light',true]]))await journey(...args);
 assert.deepEqual(report.unexpected,[]);assert.deepEqual(report.errors,[]);assert.deepEqual(report.offOrigin,[]);
 report.passed=true;
}catch(error){report.failure=String(error);throw error}
finally{
 if(browser){await browser.close();report.cleanup.browserClosed=!browser.isConnected()}
 if(fixture){
  await fixture.close();
  await assert.rejects(fetch(fixture.origin),error=>error.cause?.code==='ECONNREFUSED');
  report.cleanup.listenerAfter='ECONNREFUSED';
 }
 await mkdir(out,{recursive:true});await writeFile(join(out,'result.json'),JSON.stringify(report,null,2)+'\n');
}
