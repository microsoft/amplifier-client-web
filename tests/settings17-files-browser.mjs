// Five frozen Settings17 files groups only. All host effects are synthetic.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import {chromium,expect} from '@playwright/test';
const output=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/settings17-files-results';
const only=process.env.SETTINGS17_FILES_CASE||'';
await mkdir(output,{recursive:true});
const hash=x=>createHash('sha256').update(x).digest('hex');
const sourcePaths=['src/settings-everyday.jsx','src/workspace-setup.jsx','src/workspace-starters.jsx','src/settings-ui.jsx','src/settings-personal.jsx','src/settings-experience.jsx','src/settings-layout.jsx','src/settings-drafts.jsx','src/settings-mobile.js','src/settings-navigation.js','src/api.js','src/state-stream.js','src/state-transport.js','package-lock.json','build-inputs.lock.json','tests/settings17-files-browser.mjs'];
const sourceHashes=Object.fromEntries(await Promise.all(sourcePaths.map(async path=>[path,hash(await readFile(path))])));
const compiled=await build({stdin:{resolveDir:process.cwd(),loader:'jsx',contents:`
import React from 'react';import {createRoot} from 'react-dom/client';
import {SettingsExperience} from './src/settings-experience.jsx';
import {PrivacySettings} from './src/settings-everyday.jsx';
import {PathField,BundlePicker} from './src/settings-ui.jsx';
import {request} from './src/api.js';import {createStateStream} from './src/state-stream.js';import {applyStateDelta} from './src/state-transport.js';
const params=new URLSearchParams(location.search),key=params.get('case'),scene=params.get('scene');
window.localCalls=[];window.streamFrames=[];window.failures=[];
function App(){
 const [state,setState]=React.useState(null),[chosen,setChosen]=React.useState(''),[bundle,setBundle]=React.useState('unavailable-bundle'),[visible,setVisible]=React.useState(true),[error,setError]=React.useState('');
 const navigation=React.useRef(null);
 React.useEffect(()=>{let current;const stream=createStateStream('/state?case='+key,[]);window.shutdown=()=>stream.close();
 stream.addEventListener('state',event=>{current=event.data;window.streamFrames.push({event:'state',revision:current.revision});setState(current)});
 stream.addEventListener('state-delta',event=>{try{current=applyStateDelta(current,event.data);window.streamFrames.push({event:'state-delta',...event.data});setState(current)}catch(error){window.failures.push(error.message)}});
 return()=>stream.close();},[]);
 const dispatch=async(action,args={},meta={})=>{window.localCalls.push({action,args,meta});return request('/api/actions?case='+key,{method:'POST',body:{action,args,id:meta.id||crypto.randomUUID()}})};
 // Same rejection-to-visible-error contract as App's act at main.jsx:638.
 // The test does not claim the complete App dispatch/feedback implementation.
 const act=(name,args={},meta={})=>dispatch(name,args,meta).catch(e=>{if(meta.propagateError)throw e;setError(e.message)});
 window.project=()=>({state,chosen,bundle,localCalls:window.localCalls,streamFrames:window.streamFrames,failures:window.failures});
 if(!state)return <p>Loading literal state</p>;
 let content;
 if(scene==='privacy-links')content=<><button id="start">Keyboard anchor</button><PrivacySettings state={state} navigate={page=>window.localCalls.push({destination:page})}/></>;
 else if(scene==='picker')content=<><section aria-label="First owner"><label htmlFor="first">First path</label><PathField id="first" value={chosen} onChange={setChosen} state={state} act={dispatch}/></section><section aria-label="Other owner"><label htmlFor="other">Other path</label><PathField id="other" directory value="" onChange={setChosen} state={state} act={dispatch}/></section><p id="chosen">{chosen}</p></>;
 else if(scene==='bundle')content=<><label htmlFor="bundle">Bundle</label><BundlePicker id="bundle" value={bundle} onChange={setBundle} state={state} act={dispatch}/><p id="chosen">{bundle}</p></>;
 else content=visible?<div className="a-overlay a-settings-overlay a-settings-redesign-overlay"><section className="a-dialog wide"><header className="a-dialog-head"><h2>Settings</h2><button aria-label="Close settings" onClick={()=>navigation.current.close()}>Close</button></header><SettingsExperience state={state} act={act} dispatch={dispatch} navigationRef={navigation} open close={()=>setVisible(false)}/></section></div>:<p>Settings closed</p>;
 return <div id="amp-one" data-theme-scheme="light" data-appearance-composition="reference" data-interface-detail="standard" data-execution-detail="standard" data-density="comfortable">{error&&<p role="alert">{error}</p>}{content}</div>;
}
createRoot(document.getElementById('fixture')).render(<App/>);
`},bundle:true,write:false,format:'iife',platform:'browser',outfile:'settings17-files.js',resolveExtensions:['.js','.jsx','.json'],loader:{'.css':'css'}});
const js=compiled.outputFiles.find(x=>x.path.endsWith('.js')).text;
const cssPaths=['src/base.css','src/unified.css','src/reference.css','src/settings-experience.css','src/settings-mobile.css'];
const css=(compiled.outputFiles.find(x=>x.path.endsWith('.css'))?.text||'')+'\n'+(await Promise.all(cssPaths.map(x=>readFile(x,'utf8')))).join('\n');
for(const p of cssPaths)sourceHashes[p]=hash(await readFile(p));
const starter={id:'saved',revision:7,builtIn:false,name:'Saved setup',description:'Original description',instructions:'Original instructions',bundle:'work',repositories:[{url:'https://example.invalid/original.git',directory:'original',ref:'main'}],scratch:false,rootGit:false,trackResources:false};
const catalog={items:[starter],bundles:[{value:'work',label:'Work'}]};
const pages={privacy:['privacy','privacy'],workspaces:['workspaces','workspaces'],starters:['workspaces','workspace-starters'],install:['advanced','install-app']};
const producers=new Map(),connections=new Set(),unexpected=[];
function producer(id,page='privacy'){
 const [section,expanded]=pages[page]||pages.privacy;
 const p={id,calls:[],frames:[],clients:new Set(),pending:[],held:false,holdPath:false,rootRefuse:true,showRefuse:true,starterMode:'unknown',bundleError:false,streamsOpened:0,streamsClosed:0,state:{revision:1,client:{hostInstanceId:'settings17-files-inert'},view:{settingsSection:section,settingsExpanded:[expanded],workspaceStarterEditor:{id:'saved',detailOpen:true}},setup:{providers:[]},settings:{workspaces:{defaultRoot:'/synthetic/base',showPaths:false}},workspaceDefaults:{root:'/synthetic/base',hostLabel:'Literal test host'},workspaceStarters:catalog,registeredBundles:[{value:'work',label:'Work'}],attention:{items:[],pages:{'access-approvals':1,storage:2,workspaces:0,permissions:3,desktop:0,history:1,diagnostics:4,repair:1}},workspaces:[],sessions:[],actionStatus:{}}};producers.set(id,p);return p;
}
function send(p,event,data){p.frames.push({event,data});for(const res of p.clients)res.write('event: '+event+'\ndata: '+JSON.stringify(data)+'\n\n')}
function patch(p,values){const baseRevision=p.state.revision;for(const [key,value] of Object.entries(values))p.state[key]=value;p.state.revision++;send(p,'state-delta',{baseRevision,revision:p.state.revision,changes:[...Object.entries(values).map(([key,value])=>({path:[key],value})),{path:['revision'],value:p.state.revision}]})}
const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value))};
function listing(args){const path=args.path||'/synthetic';return {controlId:args.controlId,path,parent:path==='/'?'/':path==='/synthetic'?'/':'/synthetic',entries:path==='/empty'?[]:path==='/synthetic/child'?[{name:'nested.yaml',path:path+'/nested.yaml',directory:false}]:[{name:'child',path:path+'/child',directory:true},...(!args.directoriesOnly?[{name:'bundle.yaml',path:path+'/bundle.yaml',directory:false}]:[])],truncated:path==='/truncated'}}
async function action(p,body,res){p.calls.push(body);const {action:name,args={}}=body;
 if(name==='view.update'){patch(p,{view:{...p.state.view,...args.patch}});return json(res,200,{accepted:true})}
 if(name==='workspace.starters.list')return json(res,200,{accepted:true,result:catalog});
 if(name==='permissions.get'&&args.scope==='global'){patch(p,{permissions:{scope:'global',allowed:[],denied:[]}});return json(res,200,{accepted:true,result:{scope:'global',allowed:[],denied:[]}})}
 if(name==='settings.update'){
  if(args.patch?.workspaces?.defaultRoot!==undefined)return json(res,403,{accepted:false,status:403,error:'Literal default folder save refused. Your path is kept.'});
  if(typeof args.patch?.workspaces?.showPaths==='boolean'){
   if(p.showRefuse)return json(res,403,{accepted:false,status:403,error:'Literal show-path publication refused.'});
   patch(p,{settings:{...p.state.settings,workspaces:{...p.state.settings.workspaces,showPaths:args.patch.workspaces.showPaths}}});return json(res,200,{accepted:true,result:{}});
  }
 }
 if(name==='workspace.starters.save'){
  if(p.starterMode==='stale')return json(res,409,{accepted:false,status:409,error:'Literal starter changed elsewhere.'});
  if(p.calls.filter(x=>x.action===name).length===1){res.writeHead(503,{'Content-Type':'text/plain'});return res.end('Unreadable fixture response: no mutation made')}
  return json(res,409,{accepted:false,status:409,error:'Literal original command fingerprint conflict. Outcome remains unconfirmed.'});
 }
 if(name==='locations.list'){
  if(p.holdPath&&args.controlId==='first'){await new Promise(done=>p.pending.push(done))}
  if(args.path==='/denied'){patch(p,{actionStatus:{'locations.list':{phase:'error',target:{controlId:args.controlId},commandId:body.id,error:'Literal denied location.'}},locationListing:null});return json(res,403,{accepted:false,status:403,error:'Literal denied location.'})}
  patch(p,{locationListing:listing(args),actionStatus:{'locations.list':{phase:'ready',target:{controlId:args.controlId},commandId:body.id}}});return json(res,200,{accepted:true,operationId:body.id});
 }
 if(name==='bundles.list'){
  if(p.bundleError){patch(p,{actionStatus:{...p.state.actionStatus,'bundles.list':{phase:'error',error:'Literal bundle catalog unavailable.'}}});return json(res,403,{accepted:false,status:403,error:'Literal catalog retry refused.'})}
  patch(p,{actionStatus:{...p.state.actionStatus,'bundles.list':{phase:'ready'}}});return json(res,200,{accepted:true,operationId:body.id});
 }
 unexpected.push({id:p.id,body});return json(res,403,{accepted:false,status:403,error:'Unplanned fixture action refused: '+name});
}
const server=createServer(async(req,res)=>{try{
 const u=new URL(req.url,'http://literal');
 if(u.pathname==='/settings17-files.js'){res.setHeader('Content-Type','text/javascript');return res.end(js)}
 if(u.pathname==='/settings17-files.css'){res.setHeader('Content-Type','text/css');return res.end(css)}
 if(u.pathname==='/'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Settings17 files inert fixture</title><link rel="stylesheet" href="/settings17-files.css"><div id="fixture"></div><script src="/settings17-files.js"></script></html>')}
 if(u.pathname==='/favicon.ico'){res.writeHead(204);return res.end()}
 const p=producers.get(u.searchParams.get('case'));if(!p)return json(res,404,{error:'Unknown fixture'});
 if(u.pathname==='/state'){
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});p.clients.add(res);connections.add(res);p.streamsOpened++;res.write('event: state\ndata: '+JSON.stringify(p.state)+'\n\n');
  res.on('close',()=>{p.clients.delete(res);connections.delete(res);p.streamsClosed++});return;
 }
 if(u.pathname==='/api/actions'&&req.method==='POST'){let text='';for await(const chunk of req)text+=chunk;return await action(p,JSON.parse(text),res)}
 unexpected.push({url:req.url,method:req.method});json(res,403,{accepted:false,error:'Unknown route'});
 }catch(error){unexpected.push({serverError:error.message});if(!res.headersSent)json(res,500,{error:error.message});else res.end()}});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const origin='http://127.0.0.1:'+server.address().port;
const report={baseline:'37c3f97f6f47b5014a5dd9e6b6029fd0fcb4fefe',sourceHashes,compiledSHA256:hash(js),cssSHA256:hash(css),tier:'STYLED_PRODUCTION_COMPONENT_SETTINGS_ROOT_API_REQUEST_ACTUAL_HTTP_NATIVE_SSE_DOM_AX_KEYBOARD',cases:[],unexpected,closure:{}};
let browser;
const active=page=>page.locator('.a-settings-page-content:not([hidden])');
async function tabs(page,anchor,target,max=60){await anchor.focus();const steps=[];for(let i=0;i<max;i++){await page.keyboard.press('Tab');steps.push(await page.evaluate(()=>({tag:document.activeElement.tagName,text:document.activeElement.innerText?.slice(0,80),label:document.activeElement.getAttribute('aria-label')})));if(await target.evaluate(el=>el===document.activeElement))return steps}throw Error('Tab did not reach target: '+JSON.stringify(steps))}
async function run(id,scene,kind,width,check,options={}){
 if(only&&!only.split('|').some(part=>id.includes(part)))return;
 const p=producer(id,kind);options.producer?.(p);
 const context=await browser.newContext({viewport:{width,height:720},...(options.mobile?{isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'}:{})});
 if(options.standalone)await context.addInitScript(()=>Object.defineProperty(navigator,'standalone',{value:true}));
 const page=await context.newPage(),pageErrors=[];page.setDefaultTimeout(10000);page.on('pageerror',error=>pageErrors.push(error.message));page.on('dialog',dialog=>dialog.dismiss());
 await context.route('**/*',route=>{const url=new URL(route.request().url());if(url.origin!==origin){unexpected.push({external:url.href});return route.abort()}return route.continue()});
 const row={id,status:'RUNNING',width};report.cases.push(row);
 try{
  await page.goto(origin+'/?case='+id+'&scene='+scene);await page.waitForFunction(()=>window.project?.().state);
  await check(page,p,row);
  assert.deepEqual(pageErrors,[],'No uncaught browser error');assert.deepEqual(await page.evaluate(()=>window.failures),[],'No delta consumer errors');
  const cdp=await context.newCDPSession(page);const tree=await cdp.send('Accessibility.getFullAXTree');row.ax=tree.nodes.filter(x=>!x.ignored&&['button','link','alert','status','checkbox','textbox'].includes(x.role?.value)).map(x=>({role:x.role.value,name:x.name?.value||'',...(x.value?{value:x.value.value}:{})}));await cdp.detach();
  row.status='PASS';row.projection=await page.evaluate(()=>window.project());
 }catch(error){row.status='FAIL';row.error=error.stack;console.error('FAIL '+id+' '+error.message)}
 finally{
  for(const release of p.pending.splice(0))release();await page.evaluate(()=>window.shutdown?.()).catch(()=>{});await context.close();
  await expect.poll(()=>p.clients.size).toBe(0);row.pageErrors=pageErrors;row.calls=p.calls;row.frames=p.frames;row.streams={opened:p.streamsOpened,closed:p.streamsClosed};console.log(row.status+' '+id);await writeFile(output+'/report.json',JSON.stringify(report,null,2));
 }
}
try{
 browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 await run('F-P01','privacy-links','privacy',390,async(page,p,row)=>{
  const destinations=['access-approvals','storage','workspaces','permissions','desktop','history','diagnostics','repair'];
  const rows=page.locator('[data-settings-destination]');await expect(rows).toHaveCount(8);row.tabSteps=[];
  await page.locator('#start').focus();
  for(let i=0;i<8;i++){const target=rows.nth(i);await page.keyboard.press('Tab');await expect(target).toBeFocused();assert.equal(await target.getAttribute('data-settings-destination'),destinations[i]);await page.keyboard.press(i%2?'Space':'Enter')}
  assert.deepEqual(await page.evaluate(()=>window.localCalls),destinations.map(destination=>({destination})));
  for(const destination of destinations){const count=p.state.attention.pages[destination];await expect(page.locator('[data-settings-destination="'+destination+'"] [role=status]')).toHaveCount(count?1:0);if(count)await expect(page.locator('[data-settings-destination="'+destination+'"] [role=status]')).toHaveAttribute('aria-label',count+' unread items')}
  assert.equal(p.calls.length,0);
 });
 await run('F-P02','root','privacy',390,async(page,p,row)=>{
  const content=page.getByRole('region',{name:'Settings content'});await expect(active(page).locator('[data-settings-destination="repair"]')).toBeVisible();
  const link=active(page).locator('[data-settings-destination="permissions"]');await link.scrollIntoViewIfNeeded();
  row.scrollBefore=await content.evaluate(el=>{el.scrollTop=Math.min(60,el.scrollHeight-el.clientHeight);el.dispatchEvent(new Event('scroll',{bubbles:true}));return el.scrollTop});assert.ok(row.scrollBefore>0,'Privacy has a real scroll offset');
  await link.focus();await page.keyboard.press('Enter');await expect(active(page).getByLabel('Allowed folders (one per line)')).toBeVisible();
  const back=page.getByRole('button',{name:'Back to Privacy & files',exact:true}).first();await back.focus();await page.keyboard.press('Enter');await expect(active(page).getByText('Your saved work, memory, and access choices.')).toBeVisible();
  await expect.poll(()=>content.evaluate(el=>el.scrollTop)).toBe(row.scrollBefore);row.scrollAfter=await content.evaluate(el=>el.scrollTop);
  assert.ok(p.calls.every(x=>['view.update','permissions.get'].includes(x.action)));
 });
 await run('F-W01','root','workspaces',1440,async(page,p,row)=>{
  const path=page.getByLabel('Default workspace folder on Literal test host');await path.fill(' /synthetic/private draft ');
  await active(page).getByRole('button',{name:'Save',exact:true}).click();await expect(active(page).getByRole('status')).toContainText('Literal default folder save refused');await expect(path).toHaveValue(' /synthetic/private draft ');
  const toggle=page.getByRole('checkbox',{name:'Show folder paths in the sidebar'});await toggle.click();await expect(toggle).not.toBeChecked();
  await expect(page.getByRole('alert')).toContainText('Literal show-path publication refused.');
  p.showRefuse=false;await toggle.click();await expect(toggle).toBeChecked();await toggle.click();await expect(toggle).not.toBeChecked();await expect(path).toHaveValue(' /synthetic/private draft ');
  assert.deepEqual(p.calls.filter(x=>x.action==='settings.update').map(x=>x.args),[{patch:{workspaces:{defaultRoot:'/synthetic/private draft'}}},{patch:{workspaces:{showPaths:true}}},{patch:{workspaces:{showPaths:true}}},{patch:{workspaces:{showPaths:false}}}]);
  await active(page).getByRole('button',{name:'Manage starters →'}).click();await expect(active(page).getByRole('region',{name:'Workspace starters'})).toBeVisible();assert.equal(p.calls.filter(x=>x.action==='view.update').at(-1).args.patch.settingsExpanded[0],'workspace-starters');
 });
 async function editStarter(page){
  await expect(page.getByLabel('Starter name',{exact:true})).toHaveValue('Saved setup');
  await page.getByLabel('Description',{exact:true}).fill('Private starter description');
  const repos=page.locator('summary').filter({hasText:'Repositories'});await repos.click();
  const add=page.getByRole('button',{name:'Add repository',exact:true});await tabs(page,page.getByLabel('Repository ref 1',{exact:true}),add);await page.keyboard.press('Enter');
  await expect(page.getByLabel('Git URL 2',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Save changes',exact:true}).click();assert.equal(await page.getByLabel('Git URL 2',{exact:true}).evaluate(el=>el.validity.valueMissing),true);
  await tabs(page,page.getByLabel('Repository ref 2',{exact:true}),page.getByRole('button',{name:'Remove repository 2',exact:true}));await page.keyboard.press('Enter');await expect(page.getByLabel('Git URL 2',{exact:true})).toHaveCount(0);
  await page.getByLabel('Git URL 1',{exact:true}).fill('https://example.invalid/private.git');await page.getByLabel('Repository folder 1',{exact:true}).fill('private child');await page.getByLabel('Repository ref 1',{exact:true}).fill('topic/retained');
  await page.locator('summary').filter({hasText:'Guidance & working memory'}).click();await page.getByLabel('Agent instructions',{exact:true}).fill('Synthetic private instructions\nKeep exact bytes.');await page.getByRole('checkbox',{name:'Create SCRATCH.md working memory'}).check();
  await page.locator('summary').filter({hasText:'Resource tracking'}).click();await page.getByRole('checkbox',{name:'Track external resources'}).check();await page.locator('summary').filter({hasText:'Local workspace Git'}).click();await page.getByRole('checkbox',{name:'Initialize local workspace Git'}).check();
 }
 const expectedStarter={...starter,description:'Private starter description',instructions:'Synthetic private instructions\nKeep exact bytes.',repositories:[{url:'https://example.invalid/private.git',directory:'private child',ref:'topic/retained'}],scratch:true,trackResources:true,rootGit:true};
 function expectedArgs(){const {id,revision,builtIn,...fields}=expectedStarter;return {starter:fields,id,expectedRevision:revision}}
 await run('F-S01','root','starters',1440,async(page,p,row)=>{
  await editStarter(page);assert.equal(p.calls.filter(x=>x.action==='workspace.starters.save').length,0,'Native blank row blocked dispatch');
  await page.getByRole('button',{name:'Save changes',exact:true}).click();await expect(page.getByRole('button',{name:'Check the same save',exact:true})).toBeVisible();
  const first=p.calls.find(x=>x.action==='workspace.starters.save');assert.deepEqual(first.args,expectedArgs());row.originalCommand=first;
  await expect(page.getByRole('button',{name:'Cancel edits',exact:true})).toBeDisabled();
  await page.getByRole('button',{name:'Close settings',exact:true}).first().click();await page.getByRole('button',{name:'Keep settings open'}).click();
  await page.locator('[data-settings-section="privacy"]').click();await expect(active(page).getByText('Your saved work, memory, and access choices.')).toBeVisible();
  await page.getByRole('button',{name:'Close settings',exact:true}).first().click();await page.getByRole('button',{name:'Review and save',exact:true}).click();await expect(page.getByRole('button',{name:'Check the same save',exact:true})).toBeVisible();
  const form=active(page).getByRole('form',{name:'Starter editor'});await expect(form.getByLabel('Git URL 1',{exact:true})).toHaveValue(expectedStarter.repositories[0].url);await expect(form.getByLabel('Repository folder 1',{exact:true})).toHaveValue('private child');await expect(form.getByLabel('Repository ref 1',{exact:true})).toHaveValue('topic/retained');await expect(form.getByLabel('Agent instructions',{exact:true})).toHaveValue(expectedStarter.instructions);
  for(const name of ['Create SCRATCH.md working memory','Track external resources','Initialize local workspace Git'])await expect(form.getByRole('checkbox',{name})).toBeChecked();
  await page.getByRole('button',{name:'Close settings',exact:true}).first().click();await page.keyboard.press('Escape');await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await page.getByRole('button',{name:'Check the same save',exact:true}).click();await expect(page.getByRole('alert')).toContainText('Literal original command fingerprint conflict');
  assert.deepEqual(p.calls.filter(x=>x.action==='workspace.starters.save'),[first,first]);await expect(page.getByRole('button',{name:'Check the same save',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Cancel edits',exact:true})).toBeDisabled();
  assert.ok(p.calls.every(x=>['view.update','workspace.starters.list','workspace.starters.save'].includes(x.action)));
 });
 await run('F-S02','root','starters',1440,async(page,p)=>{
  await editStarter(page);await page.getByRole('button',{name:'Save changes',exact:true}).click();await expect(page.getByRole('alert')).toContainText('Literal starter changed elsewhere.');await expect(page.getByLabel('Description',{exact:true})).toHaveValue(expectedStarter.description);assert.deepEqual(p.calls.find(x=>x.action==='workspace.starters.save').args,expectedArgs());
  await expect(page.getByLabel('Git URL 1',{exact:true})).toHaveValue(expectedStarter.repositories[0].url);await expect(page.getByLabel('Repository folder 1',{exact:true})).toHaveValue(expectedStarter.repositories[0].directory);await expect(page.getByLabel('Repository ref 1',{exact:true})).toHaveValue(expectedStarter.repositories[0].ref);await expect(page.getByLabel('Agent instructions',{exact:true})).toHaveValue(expectedStarter.instructions);for(const name of ['Create SCRATCH.md working memory','Track external resources','Initialize local workspace Git']){await expect(page.getByRole('checkbox',{name})).toBeChecked();await expect(page.getByRole('checkbox',{name})).toBeEnabled()}
  await page.getByRole('button',{name:'Cancel edits',exact:true}).click();await expect(page.getByLabel('Description',{exact:true})).toHaveValue(starter.description);await expect(page.getByLabel('Git URL 1',{exact:true})).toHaveValue(starter.repositories[0].url);await expect(page.getByLabel('Repository folder 1',{exact:true})).toHaveValue(starter.repositories[0].directory);await expect(page.getByLabel('Repository ref 1',{exact:true})).toHaveValue(starter.repositories[0].ref);await expect(page.getByLabel('Agent instructions',{exact:true})).toHaveValue(starter.instructions);for(const name of ['Create SCRATCH.md working memory','Track external resources','Initialize local workspace Git'])await expect(page.getByRole('checkbox',{name})).not.toBeChecked();assert.equal(p.calls.filter(x=>x.action==='workspace.starters.save').length,1);
 },{producer:p=>p.starterMode='stale'});
 await run('F-L01','picker','privacy',390,async(page,p)=>{
  const first=page.getByRole('region',{name:'First owner'});await first.getByRole('button',{name:'Browse',exact:true}).click();await first.getByRole('button',{name:'child',exact:true}).click();await expect(first.locator('.a-location-picker code')).toHaveText('/synthetic/child');await first.getByRole('button',{name:'Up',exact:true}).click();await expect(first.locator('.a-location-picker code')).toHaveText('/synthetic');
  await first.getByLabel('Folder path',{exact:true}).fill('');await first.getByRole('button',{name:'Go',exact:true}).click();await expect(first.locator('.a-location-picker code')).toHaveText('/synthetic');await first.getByRole('button',{name:'bundle.yaml',exact:true}).click();await expect(page.getByLabel('First path',{exact:true})).toHaveValue('/synthetic/bundle.yaml');
  await first.getByRole('button',{name:'Browse',exact:true}).click();await first.getByLabel('Folder path',{exact:true}).fill('/synthetic/child');await first.getByLabel('Folder path',{exact:true}).press('Enter');await expect(first.locator('.a-location-picker code')).toHaveText('/synthetic/child');await first.getByRole('button',{name:'Use this folder',exact:true}).click();await expect(page.getByLabel('First path',{exact:true})).toHaveValue('/synthetic/child');
  await first.getByRole('button',{name:'Browse',exact:true}).click();await first.getByRole('button',{name:'Close location picker'}).click();await expect(first.locator('.a-location-picker')).toHaveCount(0);await expect(page.getByLabel('First path',{exact:true})).toHaveValue('/synthetic/child');assert.equal(p.calls.filter(x=>x.action==='locations.create').length,0);
  assert.deepEqual(p.calls.filter(x=>x.action==='locations.list').map(x=>x.args),[{controlId:'first',directoriesOnly:false},{controlId:'first',path:'/synthetic/child',directoriesOnly:false},{controlId:'first',path:'/synthetic',directoriesOnly:false},{controlId:'first',directoriesOnly:false},{controlId:'first',path:'/synthetic/bundle.yaml',directoriesOnly:false},{controlId:'first',path:'/synthetic/child',directoriesOnly:false},{controlId:'first',path:'/synthetic/child',directoriesOnly:false}]);
 });
 await run('F-L02','picker','privacy',390,async(page,p)=>{
  const first=page.getByRole('region',{name:'First owner'}),other=page.getByRole('region',{name:'Other owner'});
  await first.getByRole('button',{name:'Browse',exact:true}).click();await expect.poll(()=>p.pending.length).toBe(1);await first.getByRole('button',{name:'Close location picker'}).click();await other.getByRole('button',{name:'Browse',exact:true}).click();await expect(other.locator('.a-location-picker code')).toHaveText('/synthetic');
  await other.getByLabel('Folder path',{exact:true}).fill('/other-owner-private');await expect.poll(()=>p.state.view.locationPicker.path).toBe('/other-owner-private');
  p.holdPath=false;p.pending.shift()();await page.waitForFunction(()=>window.project().state.locationListing?.controlId==='first');await expect(first.locator('.a-location-picker')).toHaveCount(0);await expect(other.getByLabel('Folder path',{exact:true})).toHaveValue('/other-owner-private');await expect(other.getByRole('button',{name:'bundle.yaml',exact:true})).toHaveCount(0);await expect(page.getByLabel('First path',{exact:true})).toHaveValue('');
  await other.getByLabel('Folder path',{exact:true}).fill('/denied');await other.getByLabel('Folder path',{exact:true}).press('Enter');await expect(other.getByRole('alert').filter({hasText:'Literal denied location.'})).toBeVisible();
  await other.getByLabel('Folder path',{exact:true}).fill('/empty');await other.getByLabel('Folder path',{exact:true}).press('Enter');await expect(other.getByText('No folders here.')).toBeVisible();
  await other.getByLabel('Folder path',{exact:true}).fill('/truncated');await other.getByLabel('Folder path',{exact:true}).press('Enter');await expect(other.getByText('Showing the first 300 items. Enter a more specific path above.')).toBeVisible();
  await other.getByLabel('Folder path',{exact:true}).fill('/');await other.getByLabel('Folder path',{exact:true}).press('Enter');await expect(other.getByRole('button',{name:'Up',exact:true})).toBeDisabled();assert.equal(p.calls.filter(x=>x.action==='locations.create').length,0);
 },{producer:p=>p.holdPath=true});
 await run('F-L03','bundle','privacy',390,async(page,p)=>{
  await expect(page.getByRole('status')).toContainText('not in the current catalog');await page.getByRole('button',{name:'Use a bundle source or file'}).click();const browse=page.getByRole('button',{name:'Browse',exact:true});await tabs(page,page.getByRole('button',{name:'Hide source',exact:true}),browse);await page.keyboard.press('Enter');const file=page.getByRole('button',{name:'bundle.yaml',exact:true});await tabs(page,page.getByLabel('Folder path',{exact:true}),file);await page.keyboard.press('Enter');await expect(page.locator('#chosen')).toHaveText('/synthetic/bundle.yaml');
  p.bundleError=true;patch(p,{actionStatus:{'bundles.list':{phase:'error',error:'Literal bundle catalog unavailable.'}}});await page.getByRole('button',{name:'Retry bundle catalog',exact:true}).focus();await page.keyboard.press('Enter');await expect(page.getByRole('alert')).toContainText('Literal catalog retry refused.');await expect(page.locator('#chosen')).toHaveText('/synthetic/bundle.yaml');assert.equal(p.calls.filter(x=>x.action==='locations.create').length,0);assert.deepEqual(p.calls.filter(x=>x.action==='bundles.list').map(x=>x.args),[{},{}]);assert.deepEqual(p.calls.filter(x=>x.action==='locations.list').map(x=>x.args),[{controlId:'bundle-source',directoriesOnly:false}]);
 });
 for(const platform of ['desktop','mobile','standalone'])await run('F-I01-'+platform,'root','install',platform==='mobile'?390:1440,async(page,p,row)=>{
  const content=active(page);await expect(content.getByRole('link')).toHaveCount(2);await expect(content.getByRole('link',{name:'Devices & apps',exact:true})).toHaveAttribute('href','/connect');const terminal=content.getByRole('link',{name:'Install the Terminal app on this computer',exact:true});await expect(terminal).toHaveAttribute('href','/setup/terminal');
  for(const link of await content.getByRole('link').all()){await expect(link).toHaveAttribute('target','_blank');await expect(link).toHaveAttribute('rel','noopener noreferrer')}
  for(const text of ['In Edge or Chrome','In Safari on Mac','On iPhone or iPad','Keep the Python service running','Your saved chats and canvas artifacts stay on the host.'])await expect(content).toContainText(text);
  await content.getByRole('link',{name:'Devices & apps',exact:true}).focus();await page.keyboard.press('Tab');await expect(terminal).toBeFocused();
  row.browserFacts=await page.evaluate(()=>({ua:navigator.userAgent,standalone:!!navigator.standalone,width:innerWidth}));
  const back=platform==='mobile'?page.getByRole('button',{name:'Back to Advanced',exact:true}).first():page.getByRole('button',{name:'Back to Advanced',exact:true});row.backTabSteps=await tabs(page,terminal,back);await page.keyboard.press('Enter');await expect(active(page).getByText('The full configuration, when you need it.')).toBeVisible();assert.ok(p.calls.every(x=>x.action==='view.update'));
 },{mobile:platform==='mobile',standalone:platform==='standalone'});
}finally{
 if(browser)await browser.close();report.closure.browserClosed=true;
 for(const p of producers.values())for(const release of p.pending.splice(0))release();for(const res of connections)res.end();
 await new Promise(done=>server.close(done));report.closure.serverClosed=true;report.closure.activeSSE=connections.size;report.closure.streams=[...producers.values()].map(p=>({id:p.id,opened:p.streamsOpened,closed:p.streamsClosed}));
 report.summary={passed:report.cases.filter(x=>x.status==='PASS').length,failed:report.cases.filter(x=>x.status==='FAIL').length};await writeFile(output+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify({summary:report.summary,closure:report.closure,unexpected}));
}
assert.ok(report.cases.length>0,'A filter must select at least one frozen case');
if(!only)assert.equal(report.cases.length,11,'All frozen cases are required');
if(report.summary.failed||unexpected.length)process.exitCode=1;
