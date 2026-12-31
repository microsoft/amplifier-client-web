// Built client, native keyboard, allowlisted synthetic loopback peer. No installed host.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,expect as baseExpect} from '@playwright/test';
import {startClientArtifactFixture} from './client-artifact-fixture.mjs';
import {createShellHttpFixture} from './shell-http-fixture.mjs';
import {buildIdentity} from '../scripts/build-identity.mjs';

const expect=baseExpect.configure({timeout:5000});
const dist=fileURLToPath(new URL('../dist',import.meta.url));
const out=process.env.AMPLIFIER_TEST_ARTIFACTS||'output/workspace-navigation-focus';
const baseline=process.argv.includes('--baseline');
const detailsBaseline=process.argv.includes('--details-baseline');
const testResourceRecovery=process.argv.includes('--resource-recovery');
assert.ok(!testResourceRecovery||!(baseline||detailsBaseline),'Resource recovery is a separate journey');
// Optional offline export of amplifier_web/appearances/ from canonical Unified
// b9e30ef8c77620eec26c0b546fbd041e71abf149. No export means the neutral
// regression only, not the named Default or Reference cells.
const lookDirectory=process.env.AMPLIFIER_TEST_BUNDLED_APPEARANCES;
const lookRevision='b9e30ef8c77620eec26c0b546fbd041e71abf149';
const lookHashes={
 default:'ca9f63e68e01a13dde8688a3dc39007bf6c171f7b7505e5af509325d2204addf',
 atelier:'61e5c55b22eae44a3aedd43bad6db1085f567b383fc450d1b2d8019574243f3e',
 aurora:'83cacb68da8f72b9292fdaa1da934e4437a0ccd0f3445fba2babe6392df2e28d',
 graphite:'493be28de9d08e1f97a15223e696918e727abbb5623dbaa4a129c8b353c43ec7',
 'digital-rain':'e6a3bc3211c6281d9c9cd5e8d099cef78db6808f9a92550c20145342790ffc1c',
 lightline:'cf468e28cbba686861ed4565de5caca32e2264be16fb74da3f0934606e2d63a4',
 ready:'e09e4a5c77d1264172319227472b5f3618a9964707a22dcd5339170f5ef24d74',
};
assert.ok(!lookDirectory||!(baseline||detailsBaseline),'Use the named matrix with the normal (non-reproduction) journey');
if(process.argv.includes('--build'))execFileSync('npm',['run','build'],{stdio:'inherit'});
const built=JSON.parse(await readFile(join(dist,'build.json')));
assert.deepEqual(built,buildIdentity(fileURLToPath(new URL('../',import.meta.url))));
const hash=value=>createHash('sha256').update(value).digest('hex');
const reference=await readFile('src/reference.css');
function backgrounds(css){
 const colors=css.match(/--a-bg:\s*light-dark\(#([\da-f]{6}),\s*#([\da-f]{6})\)/i);
 assert.ok(colors,'A named appearance must supply a light and a dark background sentinel');
 return Object.fromEntries(['light','dark'].map((scheme,index)=>[
  scheme,`rgb(${colors[index+1].match(/../g).map(hex=>parseInt(hex,16)).join(', ')})`,
 ]));
}
const viewports=[[1440,900],[390,844]];
const themes=new Map();
const appearances=['builtin:default','reference',...Object.keys(lookHashes).slice(1).map(name=>`builtin:${name}`)];
const inputs={unifiedRevision:lookRevision,reference:{file:'src/reference.css',sha256:hash(reference)},bundled:{}};
if(lookDirectory){
 themes.set('reference',{id:'reference',name:'Reference',css:'',backgrounds:backgrounds(reference.toString('utf8'))});
 for(const [name,sha256] of Object.entries(lookHashes)){
  const file=`${name}.amplifier.css`,id=`builtin:${name}`,input={file,sha256};
  inputs.bundled[id]=input;
  try{
   const bytes=await readFile(join(lookDirectory,file));
   input.observedSha256=hash(bytes);
   assert.equal(input.observedSha256,sha256,`Unverified appearance export: ${file}`);
   const css=bytes.toString('utf8');
   themes.set(id,{id,name,css,backgrounds:backgrounds(css)});
  }catch(error){input.error=error.message}
 }
}
const matrix=appearances.flatMap(appearance=>['light','dark'].flatMap(scheme=>viewports.map(([width,height])=>({
 appearance,scheme,width,height,status:'unrun',...(!lookDirectory?{reason:'No optional verified appearance export'}:
  !themes.has(appearance)?{reason:inputs.bundled[appearance].error}:{})
}))));
const html=await readFile(join(dist,'index.html'),'utf8');
const assets=['index.html','build.json','appearance-bootstrap.js',...Array.from(html.matchAll(/(?:src|href)="\/(assets\/[^"]+)"/g),m=>m[1])];
// The prepared runner copies source without .git; record its declared revision
// alongside the measured source and build hashes.
const declaredSource=process.env.AMPLIFIER_TEST_SOURCE;
const source=declaredSource??execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
assert.match(source,/^[a-f0-9]{40}$/);
const report={baseline,detailsBaseline,testResourceRecovery,built,source,sourceIdentity:declaredSource?'runner-declared':'git',
 scope:'Local compiled client with a synthetic loopback peer; no installed Unified host',
 appearanceInputs:inputs,appearanceMatrix:matrix,
 hashes:Object.fromEntries(await Promise.all(['src/main.jsx','src/work-shell.jsx','src/work-landing.jsx','src/workspace-explorer.jsx','src/adaptive-work.css','src/workspace-resource-inventory.jsx',
  'tests/workspace-navigation-focus-browser.mjs','tests/shell-http-fixture.mjs','tests/client-artifact-fixture.mjs','build-inputs.lock.json','package-lock.json'].map(async path=>[path,hash(await readFile(path))]))),
 assets:Object.fromEntries(await Promise.all(assets.map(async path=>[path,hash(await readFile(join(dist,path)))]))),
 cases:[],unexpected:[],offOrigin:[],serverErrors:[]};
await mkdir(out,{recursive:true});
const sandbox=await mkdtemp(join(tmpdir(),'workspace-focus-'));
const north=join(sandbox,'north','audit-project'),south=join(sandbox,'south','audit-project'),child=join(north,'child');
const workspaces=[{id:'north',name:'Audit Project',path:north,available:true,setup:{id:'synthetic-setup',revision:7,
 starter:{name:'Audit Starter'},status:'partial',error:'Synthetic retained setup warning.',
 files:Array.from({length:10},(_,index)=>({path:`fixture-${index}.txt`,status:'created'})),
 repositories:[{directory:'sample',status:'failed',error:'Synthetic retained import.'}]}},
 {id:'south',name:'Audit Project',path:south,available:true}];
const draft='Synthetic unsent workspace draft: retain  two spaces.';
const attachmentDraftId='synthetic-attachment-draft-token';
const draftView={draft,draftDocument:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:draft}]}]},
 newSessionDraft:{workspace:south,workspaceId:'south',location:{kind:'workspace'}}};
const seed=(row,theme)=>({revision:1,settings:{workspace:south,suggestedMessages:false},runtime:{available:true},
 ...(theme?{appearance:{
  namespace:'amplifier.appearance.v2:'+'0'.repeat(32),generation:'fixture-workspace-focus',availability:'disconnected',
  theme:{id:theme.id,name:theme.name,css:theme.css},renderedPreferences:{appearanceId:theme.id,scheme:row.scheme},
 }}:{}),
 view:{setupJourney:'done',workSurface:'chat',navPinned:true,...structuredClone(draftView)},
 sessions:[],selectedSessionId:null,selectedWorkspaceId:'south',workspaces:structuredClone(workspaces),
 attachmentDraftId,draftAttachments:[],registeredBundles:[{value:'fixture',label:'Fixture bundle'}],setup:{providers:[{id:'fixture',enabled:true,config:{}}],providersLoadedAt:1,providersWorkspace:south},
 canvas:{open:false},workspaceExplorer:{mode:'recent',page:1,pages:1,totalRows:2,totalWorkspaces:2,
  rows:workspaces.map(w=>({...w,workspaceId:w.id,chatCount:0,pathLabel:w.path.split('/').slice(-2).join('/')}))}});
const preserved=s=>({view:Object.fromEntries(Object.keys(draftView).map(key=>[key,s.view[key]])),
 attachmentDraftId:s.attachmentDraftId,draftAttachments:s.draftAttachments,selectedSessionId:s.selectedSessionId,
 selectedWorkspaceId:s.selectedWorkspaceId,sessions:s.sessions,workspaces:s.workspaces});
const deep=join(child,'z-deep'),paths=[north,child,deep];
const files={ [join(north,'north-only.txt')]:'north only\n',[join(child,'inside.txt')]:'inside\n',[join(south,'south-only.txt')]:'south only\n' };
async function inventory(path){
 const entries=await readdir(path,{withFileTypes:true});
 return Object.fromEntries((await Promise.all(entries.map(async row=>{
  const file=join(path,row.name);return row.isDirectory()?[row.name,await inventory(file)]:[row.name,hash(await readFile(file))];
 }))).sort(([a],[b])=>a.localeCompare(b)));
}
let state,shell,fixture,browser,current,heldPath,heldReply,holdWorkspace;
let heldResourceReply,holdResourceRead;
const streams=new Set();
const resource={id:'synthetic-resource',kind:'fixture note',resourceId:'sample',owner:'Fixture owner',status:'active',note:'Previously loaded record'};
const internalReadError='Could not open /internal/synthetic-resource-records.json';
const workRecord={id:'work:synthetic-north',workspaceId:'north',title:'North recorded work',ownerSessionId:'synthetic-owner',
 revision:1,promiseRevision:1,commitment:'accepted',disposition:'open'};
const json=(res,value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value))};
function emit(){for(const res of streams)res.write(`event: state\ndata: ${JSON.stringify(shell.state())}\n\n`)}
function update(patch){state={...state,...patch,revision:state.revision+1};emit()}
const reads=new Set(['appearance.client.report','shell.report','attention.read','theme.list','configuration.defaults','providers.list','externalAgents.list','computers.list']);
const navigationKeys=new Set(['navExpanded','navPinned','toolbarMenuOpen','workSurface','workWorkspaceId','workWorkspaceTab','workWorkspaceChats','workHomeView','workHomeFilter']);
async function handle(req,res){
 const url=new URL(req.url,'http://127.0.0.1');
 if(!url.pathname.startsWith('/api/'))return false;
 let raw='';for await(const chunk of req)raw+=chunk;
 const body=raw?JSON.parse(raw):{};
 const adapted=shell.response({url:()=>url.href,postDataJSON:()=>body});
 if(adapted!==undefined){json(res,adapted);return true}
 if(url.pathname==='/api/events'&&req.method==='GET'){
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache'});streams.add(res);res.on('close',()=>streams.delete(res));emit();
 }else if(url.pathname==='/api/state'&&req.method==='GET')json(res,shell.state());
 else if(url.pathname==='/api/view'&&req.method==='POST')json(res,{accepted:true});
 else if(url.pathname==='/api/actions'&&req.method==='GET')json(res,[]);
 else if(url.pathname==='/api/actions'&&req.method==='POST'){
  const {action,args={}}=body;
  current.actions.push({action,args});
  // The computer chooser reads its list for each chat: a host with no computer.
  if(reads.has(action)){json(res,{accepted:true,result:action==='theme.list'?{items:[],errors:[]}:
   action==='computers.list'?{sessionId:args.sessionId||null,devices:[]}:{}});return true}
  if(action==='bundles.list'&&!Object.keys(args).length){
   json(res,{accepted:true,result:{items:state.registeredBundles}});return true;
  }
  if(action==='view.update'&&Object.keys(args.patch||{}).length&&Object.keys(args.patch).every(key=>navigationKeys.has(key))){
   update({view:{...state.view,...args.patch}});json(res,{accepted:true,state:shell.state()});return true;
  }
  if(['north','south'].includes(args.workspaceId)&&action==='workspace.bundleDefault.inspect'){
   json(res,{accepted:true,result:{effective:'fixture'}});return true;
  }
  if(['north','south'].includes(args.workspaceId)&&action==='workspace.resources.list'){
   if(testResourceRecovery){
    const first=current.actions.filter(call=>call.action===action&&call.args.workspaceId===args.workspaceId).length===1;
    if(args.workspaceId==='south'&&first){json(res,{accepted:false,error:'This workspace is no longer registered.'},409);return true}
    if(holdResourceRead){
     holdResourceRead=false;heldResourceReply=(resources)=>{
      if(resources)json(res,{accepted:true,result:{resources}});
      else json(res,{accepted:false,error:internalReadError},403);
     };
     return true;
    }
    if(args.workspaceId==='north'&&first){json(res,{accepted:true,result:{resources:[resource]}});return true}
   }
   json(res,{accepted:true,result:{resources:[]}});return true;
  }
  if(action==='coordination.list'&&args.workspace===south&&args.includeWorkers===false&&args.offset===0){
   json(res,{accepted:true,result:{items:[]}});return true;
  }
  if(['workspace.work.list','workspace.work.wait'].includes(action)&&['north','south'].includes(args.workspaceId)&&
    args.filter==='accepted'&&args.query===''&&args.limit===20){
   const items=args.workspaceId==='north'?[workRecord]:[];
   json(res,{accepted:true,changed:false,result:{workspaceId:args.workspaceId,items,total:items.length,version:1,
    observationVersion:'a'.repeat(64),observedAt:1,nextAfter:null}});return true;
  }
  if(action==='locations.list'&&args.controlId==='workspace-files-north'&&paths.includes(args.path)&&args.directoriesOnly===false){
   current.listings.push(args.path);
   const publish=async()=>{
    const entries=await readdir(args.path,{withFileTypes:true});
    update({locationListing:{controlId:args.controlId,path:args.path,parent:args.path===deep?child:args.path===child?north:null,
     entries:entries.sort((a,b)=>a.name.localeCompare(b.name)).map(row=>({name:row.name,path:join(args.path,row.name),directory:row.isDirectory()}))}});
   };
   if(heldPath===args.path){heldPath=null;heldReply=publish}else await publish();
   json(res,{accepted:true,state:shell.state()});return true;
  }
  report.unexpected.push({path:url.pathname,action,args});json(res,{accepted:false,error:'Out of synthetic scope'},403);
 }else{report.unexpected.push({path:url.pathname,method:req.method});json(res,{accepted:false},403)}
 return true;
}
const active=page=>page.evaluate(()=>{
 const el=document.activeElement,rect=el.getBoundingClientRect(),css=getComputedStyle(el);
 const hits=[.05,.5,.95].flatMap(x=>[.2,.5,.8].map(y=>document.elementFromPoint(rect.left+x*rect.width,rect.top+y*rect.height)))
  .filter(hit=>hit&&el.contains(hit)).length;
 return {tag:el.tagName,name:el===document.body?null:el.getAttribute('aria-label')||el.innerText?.trim().slice(0,140),hits,
  rect:[rect.x,rect.y,rect.width,rect.height].map(Math.round),
  focusVisible:el.matches(':focus-visible'),outline:css.outlineStyle,outlineWidth:css.outlineWidth,
  hidden:!!el.closest('[hidden],[inert]'),onPage:!!el.closest('.a-work-browser-host')};
});
const visibleFocus=sample=>sample.hits>0&&sample.focusVisible&&sample.outline!=='none'&&sample.outlineWidth!=='0px'&&!sample.hidden;
async function verifyAppearance(page,row,theme,stage){
 const app=page.locator('#amp-one');
 // The OS preference is intentionally the opposite of the explicit app setting.
 // Require the CSS to be rendered with the right scheme, not just a fixture ID.
 await expect(app).toHaveAttribute('data-theme-scheme',row.scheme);
 await expect(app).toHaveCSS('background-color',theme.backgrounds[row.scheme]);
 const proof=await app.evaluate(el=>{
  const {colorScheme,backgroundColor}=getComputedStyle(el);
  return {colorScheme,backgroundColor,osScheme:matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light',
   styles:[...el.querySelectorAll(':scope > style')].map(style=>style.textContent)};
 });
 const {styles,...computed}=proof;
 const styleHashes=styles.map(hash);
 const deltaSha256=theme.css?hash(theme.css):null;
 (row.appearanceProof??={})[stage]={...computed,deltaSha256,
  appliedDeltaSha256:styleHashes.find(digest=>Object.values(lookHashes).includes(digest))??null};
 assert.equal(computed.colorScheme,row.scheme);
 assert.equal(computed.osScheme,row.osScheme);
 assert.deepEqual(styleHashes.filter(digest=>Object.values(lookHashes).includes(digest)),deltaSha256?[deltaSha256]:[]);
}
async function journey(row,theme){
 const context=await browser.newContext({viewport:{width:row.width,height:row.height},hasTouch:row.width===390,colorScheme:row.osScheme,serviceWorkers:'block'});
 try{
  await context.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin===fixture.origin||['data:','blob:'].includes(url.protocol))return route.continue();
   report.offOrigin.push(url.origin);return route.abort();
  });
  await context.routeWebSocket('**/*',socket=>{report.unexpected.push({websocket:new URL(socket.url()).pathname});socket.close()});
  const page=await context.newPage();
  await page.addInitScript(()=>{
   const scrollIntoView=Element.prototype.scrollIntoView;
   window.testDetailsReveals=0;
   Element.prototype.scrollIntoView=function(...args){
    if(this.matches('.a-work-tabs button:last-child'))window.testDetailsReveals++;
    return scrollIntoView.apply(this,args);
   };
  });
  page.on('pageerror',e=>row.errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400)row.httpErrors.push({path:new URL(r.url()).pathname,status:r.status()})});
  await page.goto(fixture.origin);
  const get=name=>page.getByRole('button',{name,exact:true});
  const tab=name=>page.getByRole('tab',{name,exact:true});
  const heading=name=>page.getByRole('heading',{name,level:1,exact:true});
  const reach=async loc=>{
   await expect(loc).toBeVisible();
   for(let i=0;i<90;i++){
    if(await loc.evaluate(el=>el===document.activeElement))return;
    await page.keyboard.press('Tab');
   }
   assert.fail('Not reachable using native Tab: '+loc);
  };
  const activate=async (loc,key='Enter')=>{await reach(loc);assert.ok(visibleFocus(await active(page)),String(loc));await page.keyboard.press(key)};
  const selectTab=async name=>{
   const target=tab(name);
   await expect(target).toBeVisible();
   const activeTab=page.locator('[role="tablist"][aria-label="Workspace sections"] [role="tab"][tabindex="0"]');
   await reach(activeTab);
   assert.ok(visibleFocus(await active(page)),'Active workspace tab has visible focus');
   if(await target.evaluate(el=>el===document.activeElement))return;
   if(name==='Chats'){await page.keyboard.press('Home');await expect(target).toBeFocused();return}
   const names=await page.locator('[role="tablist"][aria-label="Workspace sections"] [role="tab"]').allInnerTexts();
   const from=names.indexOf(await activeTab.innerText()),to=names.indexOf(name);
   if(to===names.length-1){await page.keyboard.press('End');await expect(target).toBeFocused();return}
   const key=to>=0&&from>=0&&to<from?'ArrowLeft':'ArrowRight';
   for(let i=0;i<6;i++){
    if(await target.evaluate(el=>el===document.activeElement))return;
    await page.keyboard.press(key);
   }
   assert.fail(key+' did not reach workspace tab: '+name);
  };
  const record=async (id,target,next,settled=async()=>{})=>{
   const step={id,beforeTab:await active(page)};row.steps.push(step);
   if(baseline&&target===null)assert.equal(step.beforeTab.tag,'BODY',id);
   else assert.ok(step.beforeTab.name===target&&visibleFocus(step.beforeTab),JSON.stringify(step));
   await settled();
   step.settled=await active(page);
   assert.equal(step.settled.name,step.beforeTab.name,id+' late replacement');
   await page.keyboard.press('Tab');
   step.afterTab=await active(page);
   if(next!==null)assert.equal(step.afterTab.name,next,id+' next native Tab');
   assert.ok(visibleFocus(step.afterTab),JSON.stringify(step));
  };
  const projection=()=>page.evaluate(()=>window.amplifier.getState());
  // Read the fixture's revision at each poll: a request the page sends after
  // this call started (a folder listing after a tab change) advances it.
  const seen=async()=>{await expect.poll(async()=>(await projection())?.revision===state.revision,
   {message:'The page shows the fixture\'s current state revision'}).toBe(true)};
  const before=preserved(state),tree=await inventory(sandbox);
  if(testResourceRecovery){
   const resources=page.getByRole('region',{name:'Workspace resources'});
   const refresh=resources.getByRole('button',{name:'Refresh resource records',exact:true});
   const resourceAlert=resources.getByRole('alert');
   const empty=resources.getByText('No external resources recorded.',{exact:true});
   const loadError='Could not load external resource records. This workspace is no longer registered. Select “Refresh resource records” to try again.';
   const refreshError='Could not refresh external resource records. Access to these records was denied. Showing the last loaded records. Select “Refresh resource records” to try again.';
   const openDetails=async(workspaceId,path)=>{
    update({view:{...state.view,workSurface:'workspace',workWorkspaceId:workspaceId,workWorkspaceTab:'details'}});
    await seen();await expect(tab('Settings')).toHaveAttribute('aria-selected','true');
    await expect(page.locator('.a-work-details code')).toHaveText(path);
   };
   const releaseResource=async records=>{
    await expect.poll(()=>!!heldResourceReply).toBe(true);
    const reply=heldResourceReply;heldResourceReply=null;reply(records);
   };
   // Set the destination passively: this journey tests the resource controls,
   // not the navigation focus contract exercised by the default journey.
   await seen();await openDetails('south',south);
   await expect(resourceAlert).toHaveText(loadError);
   await expect(resourceAlert).toBeVisible();
   await expect(page.getByText('This workspace is no longer registered.',{exact:true})).toHaveCount(0);
   await expect(empty).toHaveCount(0);
   await expect(resources.getByRole('button',{name:'Record observation'})).toHaveCount(0);
   await expect(refresh).toHaveCount(1);await expect(refresh).toBeEnabled();
   await activate(refresh);
   await expect(empty).toBeVisible();await expect(resourceAlert).toHaveCount(0);
   await expect(refresh).toBeFocused();
   row.resourceInitialRead={copy:loadError,recoveredFocus:await active(page)};
   assert.ok(visibleFocus(row.resourceInitialRead.recoveredFocus));

   await openDetails('north',north);
   const prior=resources.getByText(/Previously loaded record/),updated=resources.getByText(/Newly loaded record/);
   const loading=resources.getByRole('status').filter({hasText:'Loading resource records'});
   await expect(prior).toBeVisible();
   await activate(resources.getByRole('button',{name:'Record resource',exact:true}));
   const note=resources.getByLabel('Resource note',{exact:true});
   await reach(note);await page.keyboard.insertText('Synthetic unsaved resource note');
   holdResourceRead=true;
   await activate(refresh,'Space');
   await expect(loading).toBeVisible();
   await expect(refresh).toHaveAttribute('aria-busy','true');await expect(refresh).toBeFocused();
   await page.keyboard.press('Enter');await page.keyboard.press('Space');
   await releaseResource();
   await expect(resourceAlert).toHaveText(refreshError);
   await expect(resourceAlert).toBeVisible();await expect(page.getByText(internalReadError)).toHaveCount(0);
   await expect(page.getByText(refreshError,{exact:true})).toHaveCount(1);
   await expect(refresh).toHaveCount(1);await expect(refresh).toBeEnabled();await expect(refresh).toBeFocused();
   const refusedFocus=await active(page);assert.ok(visibleFocus(refusedFocus));
   await expect(prior).toBeVisible();await expect(empty).toHaveCount(0);
   await expect(note).toHaveValue('Synthetic unsaved resource note');
   holdResourceRead=true;
   await page.keyboard.press('Enter');
   await expect(loading).toBeVisible();await expect(resourceAlert).toHaveCount(0);
   await page.keyboard.press('Enter');await expect(refresh).toBeFocused();
   const next=row.width===390?resources.getByRole('button',{name:'Cancel resource',exact:true}):refresh;
   if(row.width===390)await reach(next);
   await releaseResource([{...resource,note:'Newly loaded record'}]);
   await expect(updated).toBeVisible();await expect(prior).toHaveCount(0);
   await expect(resourceAlert).toHaveCount(0);await expect(next).toBeFocused();
   const recoveredFocus=await active(page);assert.ok(visibleFocus(recoveredFocus));
   await expect(note).toHaveValue('Synthetic unsaved resource note');
   update({view:{...state.view,workWorkspaceTab:'chats'}});
   await expect(tab('Chats')).toHaveAttribute('aria-selected','true');await seen();
   await expect(resources).toHaveCount(0);
   await openDetails('north',north);
   await expect(note).toHaveValue('Synthetic unsaved resource note');
   await expect(updated).toBeVisible();
   row.resourceRefresh={refusedFocus,recoveredFocus,copy:refreshError,draftRetained:true};
   assert.deepEqual(row.httpErrors,[{path:'/api/actions',status:409},{path:'/api/actions',status:403}]);
   // Details reads the bundle catalog and workspace default on entry. Visiting
   // Chats initializes its own view; it must not write the resource draft.
   assert.deepEqual(row.actions.filter(call=>!reads.has(call.action)&&!['bundles.list','workspace.bundleDefault.inspect'].includes(call.action)),
    [...['south','south','north','north','north'].map(workspaceId=>({action:'workspace.resources.list',args:{workspaceId}})),
     {action:'view.update',args:{patch:{workWorkspaceChats:{workspaceId:'north',query:'',pages:{}}}}}]);
   assert.deepEqual(preserved(state),before);assert.deepEqual(preserved(await projection()),before);
   assert.deepEqual(await inventory(sandbox),tree);assert.deepEqual(row.errors,[]);
   return;
  }
  const composer=page.locator('.ProseMirror');
  await expect(composer).toHaveText(draft);
  assert.equal(await composer.textContent(),draft);
  await seen();
  assert.deepEqual(preserved(await projection()),before);
  if(theme)await verifyAppearance(page,row,theme,'draft');
  const all=get('All workspaces');
  if(!await all.isVisible())await activate(get('Open navigation'));
  await activate(all);await expect(heading('All workspaces')).toBeVisible();
  const brief=get('Overview');
  if(await brief.isVisible()&&await brief.getAttribute('aria-pressed')!=='true')await activate(brief);
  const open=get('Open chats in '+north),other=get('Open chats in '+south);
  try{await expect(other).toBeVisible()}catch(error){row.pageText=await page.locator('.a-work-browser-host').ariaSnapshot();throw error}
  await activate(open);
  await expect(heading('Audit Project')).toBeVisible();await expect(tab('Chats')).toHaveAttribute('aria-selected','true');
  await seen();
  assert.equal((await projection()).view.workWorkspaceId,'north');
  await record('workspace-entry',baseline?null:'Audit Project','Chats');
  const filesRegion=page.getByRole('region',{name:'Workspace files',exact:true});
  const parent=get('Parent folder'),folder=get('child'),inside=get('Copy path for inside.txt'),rootFile=get('north-only.txt Read-only preview');
  const path=value=>filesRegion.locator('code').filter({hasText:value});
  await selectTab('Files');await expect(rootFile).toBeVisible();await expect(rootFile).toBeEnabled();
  await expect(parent).toBeDisabled();await expect(path(north)).toHaveText(north);await expect(get('south-only.txt Read-only preview')).toHaveCount(0);
  await record('files-tab','Files',null);
  heldPath=child;
  await activate(folder);
  await expect(path(child)).toHaveText(child);await expect.poll(()=>!!heldReply).toBe(true);
  await record('folder-open',baseline?null:child,'inside.txt\nRead-only preview',async()=>{
   const release=heldReply;heldReply=null;await release();await expect(inside).toBeVisible();await seen();
  });
  await expect(parent).toBeEnabled();
  await activate(get('z-deep'));await expect(path(deep)).toHaveText(deep);await seen();
  const parentElement=await parent.elementHandle();
  await activate(parent);await expect(path(child)).toHaveText(child);await expect(inside).toBeVisible();await seen();
  assert.ok(await parentElement.evaluate(el=>el===document.activeElement&&el.isConnected&&!el.disabled));
  row.nestedParent=await active(page);
  assert.ok(visibleFocus(row.nestedParent));
  heldPath=north;
  await activate(parent);
  await expect(path(north)).toHaveText(north);await expect(parent).toBeDisabled();await expect.poll(()=>!!heldReply).toBe(true);
  await record('parent-return',baseline?null:north,'child',async()=>{
   const release=heldReply;heldReply=null;await release();await expect(folder).toBeVisible();await seen();
  });
  assert.deepEqual(row.listings,[north,child,deep,child,north]);
  await page.keyboard.press('Shift+Tab');
  if(await page.evaluate(()=>document.activeElement?.getAttribute('role')==='tabpanel'))await page.keyboard.press('Shift+Tab');
  row.reverse=await active(page);
  assert.equal(row.reverse.name,'Files','Reverse Tab leaves file content without a trap');
  await selectTab('Chats');
  await expect(tab('Chats')).toHaveAttribute('aria-selected','true');
  await record('chats-tab','Chats',null);
  const afterChatsTab=await active(page);
  update({});await seen();assert.equal((await active(page)).name,afterChatsTab.name,'Passive refresh preserves focus');
  row.passiveRefresh=await active(page);
  if(!baseline){
   const details=tab('Settings'),chats=tab('Chats'),readiness=page.getByRole('region',{name:'Workspace readiness'});
   const tabs=page.getByRole('tablist',{name:'Workspace sections',exact:true});
   await expect(tabs.getByRole('tab')).toHaveCount(3);
   await expect(tabs.getByRole('tab',{name:'Work',exact:true})).toHaveCount(0);
   const detailsPanel=page.getByRole('tabpanel',{name:'Settings',exact:true});
   const tabsNode=await tabs.elementHandle();
   const tabsBefore=await tabs.boundingBox();
   async function assertStableTabs(){
    assert.ok(await tabsNode.evaluate(node=>node.isConnected),'The workspace tab strip was remounted');
    const after=await tabs.boundingBox();
    assert.ok(tabsBefore&&after&&['x','y','width','height'].every(key=>Math.abs(tabsBefore[key]-after[key])<1),
     JSON.stringify({before:tabsBefore,after}));
   }
   async function readDetails(path){
    await selectTab('Settings');await expect(details).toHaveAttribute('aria-selected','true');
    await expect(page.locator('.a-work-details code')).toHaveText(path);await seen();
    await expect(page.getByRole('region',{name:'Workspace resources'})).toContainText('No external resources recorded.');
    return active(page);
   }
   async function returnToChats(label){
    await selectTab('Chats');await expect(chats).toHaveAttribute('aria-selected','true');await seen();
    await expect(chats).toBeFocused();
    const focus=await active(page);
    assert.ok(visibleFocus(focus),JSON.stringify(focus));
    assert.deepEqual(preserved(state),before);
    assert.deepEqual(preserved(await projection()),before);
    (row.chatsReturns??={})[label]={focus,selectionAndDraftPreserved:true};
   }
   row.populatedDetails=await readDetails(north);
   assert.equal(row.populatedDetails.name,'Settings');
   assert.equal(row.populatedDetails.focusVisible,true);
   if(detailsBaseline){
    assert.equal(row.populatedDetails.hits,0,JSON.stringify(row.populatedDetails));
    assert.ok(row.populatedDetails.rect[1]>=row.height,JSON.stringify(row.populatedDetails));
   }else{
    assert.ok(visibleFocus(row.populatedDetails),JSON.stringify(row.populatedDetails));
    await expect(detailsPanel.getByRole('heading',{name:'External resources · Audit Project'})).toBeVisible();
    for(const label of ['Managed resources','Chat coordination review'])
     await expect(detailsPanel.locator('summary').filter({hasText:label})).toBeVisible();
    await expect(detailsPanel.getByRole('region',{name:'Workspace bundle default'})).toContainText('New chats use Fixture bundle.');
    await expect(detailsPanel.getByRole('region',{name:'Workspace readiness'})).toBeVisible();
    assert.ok(await detailsPanel.evaluate((panel,tabs)=>!!(tabs.compareDocumentPosition(panel)&Node.DOCUMENT_POSITION_FOLLOWING),tabsNode),
     'Workspace Details should follow the tab strip');
    await assertStableTabs();
    row.detailsPlacement={tabsBefore,tabsAfter:await tabs.boundingBox()};
   }
   if(theme)await verifyAppearance(page,row,theme,'populatedDetails');
   await expect(readiness).toContainText('Synthetic retained setup warning.');
   await expect(readiness).toContainText('Synthetic retained import.');
   await expect(readiness).toContainText('fixture-9.txt: created');
   await expect(get('Inspect retained imports')).toBeEnabled();
   await expect(get('Retry unfinished setup')).toBeEnabled();
   await page.keyboard.press('ArrowLeft');
   row.detailsReverse=await active(page);
   assert.equal(row.detailsReverse.name,'Files');assert.ok(visibleFocus(row.detailsReverse));
   await page.keyboard.press('ArrowRight');await expect(details).toBeFocused();
   // Focus moves before the panel is swapped; Tab only once Details is what follows the tabs.
   await expect(details).toHaveAttribute('aria-selected','true');await expect(page.locator('.a-work-details code')).toHaveText(north);await seen();
   await page.keyboard.press('Tab');
   if(await page.evaluate(()=>document.activeElement?.getAttribute('role')==='tabpanel'))await page.keyboard.press('Tab');
   row.detailsForward=await active(page);
   assert.equal(row.detailsForward.name,'Copy folder');assert.ok(visibleFocus(row.detailsForward));
   await returnToChats('populated');
   const work=page.getByRole('region',{name:'Shared work'});
   if(!detailsBaseline){await expect(detailsPanel).toHaveCount(0);await assertStableTabs()}
   update({view:{...state.view,workWorkspaceTab:'work'}});await seen();
   await selectTab('Work');await expect(work).toContainText(workRecord.title);await seen();
   if(!detailsBaseline){
    await expect(detailsPanel).toHaveCount(0);await assertStableTabs();
    await selectTab('Files');await expect(filesRegion).toContainText('north-only.txt');await seen();
    await expect(detailsPanel).toHaveCount(0);await assertStableTabs();
   }
   await selectTab('Chats');await expect(chats).toHaveAttribute('aria-selected','true');await seen();
   if(!await all.isVisible())await activate(get('Open navigation'));
   await activate(all);await expect(other).toBeVisible();await activate(other);
   await expect(chats).toHaveAttribute('aria-selected','true');await seen();
   assert.equal((await projection()).view.workWorkspaceId,'south');
   row.emptyDetails=await readDetails(south);
   assert.equal(row.emptyDetails.name,'Settings');
   if(!detailsBaseline)assert.ok(visibleFocus(row.emptyDetails),JSON.stringify(row.emptyDetails));
   if(theme)await verifyAppearance(page,row,theme,'emptyDetails');
   await expect(readiness).toHaveCount(0);
   await activate(page.locator('summary').filter({hasText:'Chat coordination review'}));
   await expect(page.getByText('No saved chats in this workspace yet.',{exact:true})).toBeVisible();
   await returnToChats('empty');
   update({view:{...state.view,workWorkspaceTab:'work'}});await seen();
   await selectTab('Work');await expect(work).toContainText('No matching recorded work.');
   await expect(work).not.toContainText(workRecord.title);await expect(get('Next work')).toBeDisabled();await seen();
   await selectTab('Chats');await expect(chats).toHaveAttribute('aria-selected','true');await seen();
   const scroller=page.locator('.a-work-browser');
   const readingTop=()=>scroller.evaluate(el=>el.scrollTop);
   const revealCount=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(window.testDetailsReveals)))));
   const detailState=async()=>{
    await expect(details).toHaveAttribute('aria-selected','true');
    await expect(page.locator('.a-work-details code')).toHaveText(south);
    await expect(page.getByRole('region',{name:'Workspace resources'})).toContainText('No external resources recorded.');
    await seen();
   };
   const returnPassively=async()=>{
    update({view:{...state.view,workWorkspaceTab:'chats'}});
    await expect(chats).toHaveAttribute('aria-selected','true');await seen();
   };
   const initialReveals=await revealCount();
   if(row.width===390)await details.tap();else await details.click();
   await detailState();
   row.pointerDetails={kind:row.width===390?'touch':'mouse',readingTop:await readingTop(),focus:await active(page),
    addedReveals:await revealCount()-initialReveals};
   assert.equal(row.pointerDetails.addedReveals,0);
   await returnPassively();
   // Keep keyboard focus on Chats while the projection opens Settings passively:
   // passive projection changes must not emit view.update or reveal scrolls.
   await reach(chats);
   assert.ok(visibleFocus(await active(page)));
   const writesBefore=row.actions.filter(a=>a.action==='view.update').length;
   update({view:{...state.view,workWorkspaceTab:'details'}});
   await detailState();
   row.passiveDetails={readingTop:await readingTop(),focus:await active(page),addedReveals:await revealCount()-initialReveals};
   assert.equal(row.passiveDetails.addedReveals,0);
   assert.equal(row.actions.filter(a=>a.action==='view.update').length,writesBefore);
   await returnPassively();
   // Shift focus before the app's post-layout frame, even though the Details
   // navigation itself still completes. A focus change back must also win.
   await details.evaluate(button=>button.addEventListener('click',()=>{
    requestAnimationFrame(()=>{
     button.previousElementSibling.focus({preventScroll:true});
     button.focus({preventScroll:true});
    });
   },{once:true,capture:true}));
   await selectTab('Settings');await detailState();
   row.supersededDetails={focus:await active(page),addedReveals:await revealCount()-initialReveals};
   assert.equal(row.supersededDetails.focus.name,'Settings');
   assert.equal(row.supersededDetails.addedReveals,0);
  }
  update({view:{...state.view,workSurface:'chat',workWorkspaceId:null}});
  await expect(composer).toHaveText(draft);await seen();
  // A passive workspace arrival has no focus intent; neither does a late
  // overview projection after the user has continued to another destination.
  if(!baseline){
   if(!await all.isVisible())await activate(get('Open navigation'));
   await activate(all);await expect(heading('All workspaces')).toBeVisible();
   holdWorkspace=true;
   await activate(open);
   await expect(heading('Loading workspace…')).toBeVisible();await seen();
   const home=get('Home');
   const toHome=await home.isVisible()?home:get('Amplifier Home');
   await activate(toHome);await expect(page.locator('#amp-one')).toHaveAttribute('data-work-surface','home');await seen();
   const hadFocus=await active(page);
   holdWorkspace=false;
   update({});await seen();
   assert.deepEqual(await active(page),hadFocus);
   update({view:{...state.view,workSurface:'workspace',workWorkspaceId:'north',workWorkspaceTab:'chats'}});
   await expect(heading('Audit Project')).toBeVisible();await seen();
   row.staleEntryAfterPassiveReturn=await active(page);
   await expect(heading('Audit Project')).not.toBeFocused();

   // A delayed listing is presentation data only, not a second focus event.
   await selectTab('Files');
   await expect(folder).toBeVisible();
   heldPath=child;await activate(folder);await expect.poll(()=>!!heldReply).toBe(true);
   await selectTab('Chats');await expect(tab('Chats')).toHaveAttribute('aria-selected','true');
   const release=heldReply;heldReply=null;await release();await seen();
   await expect(filesRegion).toHaveCount(0);await expect(tab('Chats')).toBeFocused();
   row.lateListingAfterChats=await active(page);
   update({view:{...state.view,workSurface:'chat',workWorkspaceId:null}});
   await expect(composer).toHaveText(draft);await seen();
  }
  assert.equal(await composer.textContent(),draft);
  assert.deepEqual(preserved(state),before);assert.deepEqual(preserved(await projection()),before);
  assert.deepEqual(await inventory(sandbox),tree);
  row.preservation={projection:true,files:true,draftWriteCount:0,selectedChats:0,
   draftSha256:hash(draft),draftDocumentSha256:hash(JSON.stringify(before.view.draftDocument)),
   selectedSessionId:before.selectedSessionId,selectedWorkspaceId:before.selectedWorkspaceId,
   draftWorkspaceId:before.view.newSessionDraft.workspaceId};
  assert.deepEqual(row.errors,[]);
  assert.deepEqual(row.httpErrors,[]);
 }finally{await context.close();row.contextClosed=context.pages().length===0}
}
async function closeFixture(row){
 if(!fixture)return;
 if(heldResourceReply){heldResourceReply([]);heldResourceReply=null}
 for(const stream of streams)stream.end();
 const {origin}=fixture;
 await fixture.close();fixture=null;
 row.streamsAfterClose=streams.size;
 row.origin=origin;
 row.listenerAfterClose=await fetch(origin,{signal:AbortSignal.timeout(1000)}).then(r=>r.status,e=>e.cause?.code);
 assert.equal(row.listenerAfterClose,'ECONNREFUSED');
 assert.equal(row.streamsAfterClose,0);
}
try{
 for(const dir of [deep,south])await mkdir(dir,{recursive:true});
 for(const [path,content] of Object.entries(files))await writeFile(path,content);
 const executablePath=chromium.executablePath();
 browser=await chromium.launch({executablePath,headless:true,args:['--disable-background-networking','--proxy-server=http://127.0.0.1:9','--proxy-bypass-list=127.0.0.1;localhost']});
 report.browser={version:browser.version(),executable:executablePath,playwright:JSON.parse(await readFile('node_modules/@playwright/test/package.json')).version,arch:process.arch};
 const cells=lookDirectory?matrix.filter(cell=>!cell.reason):
  viewports.map(([width,height])=>({width,height,scheme:'light',appearance:'neutral-fixture'}));
 if(lookDirectory&&cells.length!==matrix.length)process.exitCode=1;
 for(const cell of cells){
  const theme=themes.get(cell.appearance);
  const {width,height,appearance,scheme}=cell;
  current={width,height,appearance,scheme,osScheme:theme&&scheme==='light'?'dark':'light',
   steps:[],listings:[],actions:[],errors:[],httpErrors:[]};report.cases.push(current);
  state=seed(current,theme);holdWorkspace=false;shell=createShellHttpFixture(()=>state,{
   resourceValue:(name,value)=>['workspaceExplorer','workspaceShortcuts'].includes(name)?{...value,navigationAge:'all'}:value,
   contextValue:(value,input)=>({...value,resolvedWorkspaceId:input.view.workSurface==='workspace'&&!holdWorkspace?input.view.workWorkspaceId:input.selectedWorkspaceId}),
  });heldPath=null;heldReply=null;holdResourceRead=false;
  // A closed page's in-flight requests must never see another client's adapter.
  fixture=await startClientArtifactFixture({webDirectory:dist},{handleRequest:handle,errors:report.serverErrors});
  try{
   const lengths=[report.unexpected.length,report.offOrigin.length,report.serverErrors.length];
   await journey(current,theme);
   assert.deepEqual([report.unexpected.length,report.offOrigin.length,report.serverErrors.length],lengths,'Fixture allowlist and server errors');
   current.status=baseline||detailsBaseline?'reproduced':'pass';
  }
  catch(e){current.error=e.stack;current.status='fail';process.exitCode=1}
  finally{await closeFixture(current)}
  cell.status=current.status;
  console.log(JSON.stringify({appearance,scheme,width,height,status:current.status,error:current.error?.split('\n')[0]}));
 }
 assert.deepEqual(report.unexpected,[]);assert.deepEqual(report.offOrigin,[]);assert.deepEqual(report.serverErrors,[]);
}finally{
 if(browser){await browser.close();report.browserClosed=!browser.isConnected()}
 await closeFixture(current);
 await rm(sandbox,{recursive:true});
 report.sandboxRemoved=await readdir(sandbox).then(()=>false,e=>e.code==='ENOENT');
 await writeFile(join(out,'journey.json'),JSON.stringify(report,null,2)+'\n');
 assert.ok(report.browserClosed&&report.sandboxRemoved);
}