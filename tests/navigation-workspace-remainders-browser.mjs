// Actual production components, inert local producers only. Run in the owning DTU.
import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {createServer,transformWithEsbuild} from 'vite';
import {chromium,expect} from '@playwright/test';
const output=process.env.AMPLIFIER_TEST_ARTIFACTS||'output/navigation-workspace-remainders';
const only=process.env.AMPLIFIER_TEST_CASES||'';
const main=await readFile(new URL('../src/main.jsx',import.meta.url),'utf8');
// Exercise the existing inspector JSX without mounting App, full app state,
// authentication, subscriptions or a replacement authoritative host.
const inspectorStart=main.indexOf("{panel==='agent'&&");
const inspector=main.slice(inspectorStart,main.indexOf("{panel==='delete-session'",inspectorStart));
const fixture=`
import React,{useState,useRef} from 'react';import {createRoot} from 'react-dom/client';
import {Download} from 'lucide-react';
import {WorkspaceExplorer,WorkspaceRow} from '/src/workspace-explorer.jsx';
import {WorkspaceForm,WorkspacePicker} from '/src/workspace-setup.jsx';
import {WorkspaceFiles} from '/src/work-shell.jsx';
import {WorkspaceResources} from '/src/workspace-resource-inventory.jsx';
import {StarterSettings} from '/src/workspace-starters.jsx';
import {PathField} from '/src/settings-ui.jsx';
import {DestinationHistory} from '/src/destination-history.jsx';
import {ChatSearch} from '/src/shell/navigation-components.jsx';
import {chatPage} from '/src/chat-navigation.js';
import {ShellContext,ShellModules,ShellSlot} from '/src/shell/runtime.jsx';
import {SettingsExperience} from '/src/settings-experience.jsx';
import {visibleView} from '/src/api.js';
import {AgentActionForm} from '/src/agent-action-form.jsx';
import '/src/reference.css';import '/src/workspace-setup.css';import '/src/settings-everyday.css';import '/src/settings-mobile.css';
window.calls=[];window.reports=[];window.testErrors=[];window.pending={};
const workspace={id:'w',name:'Synthetic project',path:'/synthetic/project',available:true};
const starter={id:'blank',name:'Blank',revision:1,builtIn:true,description:'Synthetic only',repositories:[],instructions:'',bundle:'',scratch:false,trackResources:false,rootGit:false};
const catalog={items:[starter,{...starter,id:'custom',name:'Custom',builtIn:false}],bundles:[{value:'work',label:'Work'}]};
const scene=new URLSearchParams(location.search).get('scene')||'counts';
const entries=Array.from({length:300},(_,i)=>({name:'file-'+i,path:workspace.path+'/file-'+i,directory:false}));
function App(){
const [state,setState]=useState({view:{settingsSection:'advanced',settingsExpanded:['advanced'],workspaceStarterEditor:{id:'blank',detailOpen:true}},workspaces:[workspace],selectedWorkspaceId:'w',selectedSessionId:'one',sessions:[{id:'one',title:'Synthetic chat',workspace:workspace.path}],workspaceStarters:catalog,setup:{providers:[]},locationListing:{controlId:'workspace-files-w',path:workspace.path,entries,truncated:true}});
const [value,setValue]=useState(''),[notice,setNotice]=useState(''),[revision,setRevision]=useState(0),[removed,setRemoved]=useState(false),[failed,setFailed]=useState(true);
const report=React.useCallback((...args)=>window.reports.push(args),[]),host=React.useMemo(()=>({getSnapshot:()=>({generation:1}),subscribe:()=>()=>{},dispatch:async()=>({accepted:true}),setDirty:async()=>{}}),[]);
const act=async(action,args={})=>{window.calls.push({action,args});
 if(action==='view.update'){setState(current=>({...current,view:{...current.view,...args.patch}}));return {accepted:true}}
 if(action==='workspace.starters.list')return {accepted:true,result:catalog};
 if(action==='workspace.list')return {accepted:true,result:{items:Array.from({length:40},(_,i)=>({id:'w'+(args.offset+i),name:'Same name',path:'/synthetic/'+(args.offset+i)})),nextOffset:args.offset===0?40:null,total:80}};
 if(action==='locations.list'){if(args.controlId==='folder'){setState(current=>({...current,locationListing:{controlId:'folder',path:'/synthetic',parent:'/',entries:[{name:'child',path:'/synthetic/child',directory:true}],truncated:true},actionStatus:{'locations.list':{phase:'ready',target:{controlId:'folder'}}}}))}return {accepted:true}}
 if(action==='workspace.prepare')return {accepted:true,result:{disposition:value||'create',path:'/synthetic/new',planId:'inert-plan'}};
 if(action==='workspace.create'||action==='workspace.add'){if(failed)throw Object.assign(Error('Synthetic save refused; no files changed'),{accepted:false,status:403});return {accepted:true,result:{path:'/synthetic/new'}}}
 if(action==='workspace.resources.list'){if(failed)throw Error('Synthetic inventory unavailable');return {accepted:true,result:{resources:[]}}}
 if(action==='canvas.openFile')return new Promise(resolve=>window.pending.canvas=resolve);
 throw Error('Fixture refuses action effect: '+action);
};
window.allow=()=>setFailed(false);window.setDisposition=setValue;window.swapChat=()=>setState(current=>({...current,selectedSessionId:'two',sessions:[...current.sessions,{id:'two',title:'New chat',workspace:workspace.path}]}));
const instance={id:'extension',package:'synthetic.extension',slot:scene==='settings'?'settings.section':scene==='overflow'?'app.actions':'navigation'};
const url=revision===0?'/extension-a.js':revision===1?'/extension-b.js':'/extension-throw.js';
const shell={ready:true,composition:{instances:scene==='module'?[instance]:[],presentation:{}},data:{revision:1,resolvedInstances:removed?[]:[instance],slots:{},instanceGenerations:{extension:1},packages:{'synthetic.extension':{url,manifest:{label:'Synthetic extension settings'}}}},hostFor:()=>host,statusFor:()=>report,recover:async target=>{window.calls.push({action:'shell.recover',args:{target}});return new Promise((resolve,reject)=>window.pending.recovery={resolve,reject})}};
window.replaceModule=()=>setRevision(1);window.throwModule=()=>setRevision(2);window.removeExtension=()=>setRemoved(true);
let content;
if(scene==='module')content=<ShellModules shell={shell}/>;
else if(scene==='settings')content=<ShellContext.Provider value={shell}><SettingsExperience state={state} act={act} dispatch={act}/></ShellContext.Provider>;
else if(scene==='overflow')content=<><ShellContext.Provider value={shell}><ShellSlot name="app.actions"/></ShellContext.Provider><button id="outside">Outside target</button></>;
else if(scene==='counts')content=<>{[undefined,null,0,1,42].map((chatCount,i)=><section key={i} aria-label={'Workspace count '+i}><WorkspaceRow row={{workspaceId:'w'+i,name:'Project',path:'/synthetic/'+i,chatCount}} state={state} now={0} landing/></section>)}<WorkspaceRow row={{name:'Folder',path:'/synthetic'}} state={state} now={0} landing/></>;
else if(scene==='explorer')content=<WorkspaceExplorer state={{...state,view:{...state.view,navWorkspaceAncestorsOpen:true},workspaceExplorer:{mode:'folders',page:2,pages:3,totalWorkspaces:80,rows:Array.from({length:40},(_,i)=>({workspaceId:'w'+i,path:'/synthetic/'+i,name:'Same name',chatCount:i})),breadcrumbs:Array.from({length:7},(_,i)=>({name:'folder '+i,path:'/synthetic/'+i})),parentPath:'/synthetic'}}} act={act}/>;
else if(scene==='form')content=<WorkspaceForm state={state} act={act} onDone={()=>setNotice('Synthetic workspace accepted')} onCancel={()=>setNotice('Cancelled; private files unchanged')}/>;
else if(scene==='picker')content=<WorkspacePicker state={state} act={act} setup={{}} onChange={async value=>setNotice('Chosen '+value.workspace)}/>;
else if(scene==='files')content=<WorkspaceFiles workspace={workspace} state={state} act={act}/>;
else if(scene==='resources')content=<><button onClick={()=>{setFailed(false);setNotice('Read fixture recovered')}}>Recover inert producer</button><WorkspaceResources state={state} workspaceId="w" act={act}/></>;
else if(scene==='starters')content=<StarterSettings state={state} act={act}/>;
else if(scene==='folder')content=<PathField id="folder" directory value={value} onChange={setValue} state={state} act={act}/>;
else if(scene==='history'){const rows=Array.from({length:45},(_,i)=>({key:'visit-'+i,kind:'chat',id:'chat-'+i,label:'Synthetic place '+i}));const h={ready:true,pending:false,entries:rows,cursor:44,current:rows[44],recent:rows.slice().reverse(),backKey:rows[43].key,forwardKey:null};content=<DestinationHistory history={h} onVisit={key=>setNotice('Visit '+key)} onRecent={key=>setNotice('Recent '+key)}/>}
else if(scene==='search'){const view={...state.view,navChatScope:'all',navFilter:value};const chats=Array.from({length:130},(_,i)=>({id:'c'+i,title:'Synthetic report '+i,description:'Quarter '+i,workspaceId:'w',location:{kind:'workspace'},createdAt:i,recentActivityAt:i}));const data={...state,sessions:chats,view};content=<><label>Fixture search<input value={value} onChange={e=>setValue(e.target.value)}/></label><ChatSearch page={chatPage(data,workspace,{section:'search'})} model={{state:data,act,choose:()=>{},draft:{},setDraft:()=>{}}} view={view} viewAct={act} now={0}/></>}
else if(scene==='inspector')content=<Inspector/>;
else if(scene==='inspector-binding')content=<InspectorBinding/>;
return <><h1>Inert production-component fixture</h1><p role="status">{notice}</p>{content}</>;
}
function Inspector(){const agentOperation=useRef({});const panel='agent',session=null,state={view:{draft:'SYNTHETIC_PRIVATE_SENTINEL'}},view=state.view,root=useRef(null),clientId='synthetic',pretty=value=>JSON.stringify(value,null,2),[agentAction,setAgentAction]=useState('operations.inspect'),[agentArgs,setAgentArgs]=useState('{}');const catalog=[{name:'operations.inspect',inputSchema:{type:'object',properties:{id:{type:'string'}}}},{name:'computation.inspect'}];const reportError=error=>{window.testErrors.push(error.message);document.getElementById('inspector-error').textContent=error.message};const act=(action,args)=>{window.calls.push({action,args});return Promise.resolve({accepted:true,result:{synthetic:true}})},dispatch=act;return <section ref={root}><p role="alert" id="inspector-error"/>${inspector}</section>}
function InspectorBinding(){
 const operation=useRef({}),[open,setOpen]=useState(true),[args,setArgs]=useState('{"id":"PRIVATE_A"}'),[action,setAction]=useState('operations.inspect');
 const catalog=[{name:'operations.inspect'},{name:'computation.inspect'}];
 window.deferInspector=false;
 const dispatch=(action,args)=>{window.calls.push({action,args});return window.deferInspector?new Promise(resolve=>window.pending.inspector=resolve):Promise.resolve({accepted:true,result:{receipt:'RESULT_A'}})};
 return <><button type="button" onClick={()=>setOpen(value=>!value)}>{open?'Close fixture inspector':'Open fixture inspector'}</button>
  {open&&<AgentActionForm catalog={catalog} action={action} args={args} onAction={setAction} onArgs={setArgs} act={dispatch} operation={operation.current} scope="synthetic-host/account/chat"/>}</>;
}
createRoot(document.getElementById('fixture')).render(<App/>);
`;
const cases=[],errors=[],effects=[];let vite,browser,failure;
await mkdir(output,{recursive:true});
try{
 vite=await createServer({configFile:false,root:fileURLToPath(new URL('../',import.meta.url)),server:{host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{include:['react','react-dom/client','react/jsx-runtime']},plugins:[{name:'remainder-fixture',resolveId(id){if(id==='/remainder.jsx')return id},async load(id){if(id==='/remainder.jsx')return (await transformWithEsbuild(fixture,'remainder.jsx',{loader:'jsx',jsx:'automatic'})).code},configureServer(server){server.middlewares.use(async(req,res,next)=>{
 if(req.url?.startsWith('/extension-')){const path=new URL(req.url,'http://fixture').pathname;res.setHeader('Content-Type','text/javascript');if(path==='/extension-b.js')await new Promise(done=>setTimeout(done,800));res.end(path==='/extension-throw.js'?`export default ({React})=>()=>{throw Error('Synthetic render failure')}`:`export default ({React})=>()=>React.createElement('label',null,'${'Synthetic extension '+String.fromCharCode(65)}',React.createElement('input',{'aria-label':'Extension private draft',defaultValue:''}))` .replace('extension A',path==='/extension-b.js'?'extension B':'extension A'));return}
 if(!req.url?.startsWith('/remainder-fixture'))return next();res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;overflow:auto!important;height:auto!important}#amp-one{padding:12px;min-height:100vh}#fixture{max-width:1000px;margin:auto;min-width:0}#fixture section{min-width:0}</style><main id="amp-one"><div id="fixture"></div></main><script type="module" src="/remainder.jsx"></script>');
 })}}]});
 await vite.listen();const origin='http://127.0.0.1:'+vite.httpServer.address().port;
 browser=await chromium.launch({...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=1','--disable-gpu','--no-zygote']});
 const run=async(id,scene,width,check)=>{
  if(only&&!id.includes(only))return;
  const page=await browser.newPage({viewport:{width,height:900}}),localErrors=[];
  page.on('pageerror',error=>localErrors.push(error.message));
  await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin!==origin||u.pathname.startsWith('/api/')){effects.push({id,path:u.pathname});return route.abort()}return route.continue()});
  try{
   await page.goto(origin+'/remainder-fixture?scene='+scene);
   await expect(page.getByRole('heading',{name:'Inert production-component fixture'})).toBeVisible();
   await check(page);
   const overflow=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,width:innerWidth}));
   assert.ok(overflow.scroll<=overflow.width,'No measured horizontal document overflow');
   assert.deepEqual(localErrors,[]);
   const screenshot=id+'.png';await page.screenshot({path:output+'/'+screenshot,mask:[page.locator('input,textarea,[data-private=\"true\"]')]});
   const screenshotSHA256=createHash('sha256').update(await readFile(output+'/'+screenshot)).digest('hex');
   cases.push({id,scene,width,status:'PASS',pageErrors:localErrors,geometry:overflow,screenshot,screenshotSHA256,pixelsInspected:false});
  }catch(error){cases.push({id,scene,width,status:'FAIL',error:error.message,pageErrors:localErrors});throw error}
  finally{await page.close()}
 };
 for(const width of [1440,390,320]){
 await run('U01.counts.'+width,'counts',width,async page=>{await expect(page.getByRole('region',{name:'Workspace count 0'}).getByLabel('Chat count unavailable')).toBeVisible();await expect(page.getByText('Workspace count unavailable')).toBeVisible();await expect(page.getByRole('region',{name:'Workspace count 2'}).getByLabel('0 chats')).toBeVisible()});
 await run('U02.resources.recovery.'+width,'resources',width,async page=>{await expect(page.getByRole('alert')).toHaveText('Could not load external resource records. Select “Refresh resource records” to try again.');await page.getByRole('button',{name:'Recover inert producer'}).click();await page.getByRole('button',{name:'Refresh resource records'}).focus();await page.keyboard.press('Enter');await expect(page.getByText('No external resources recorded.')).toBeVisible();await expect(page.getByRole('alert')).toHaveCount(0);assert.deepEqual(await page.evaluate(()=>window.calls.map(row=>row.action)),['workspace.resources.list','workspace.resources.list'])});
 await run('U02.picker40.'+width,'picker',width,async page=>{await expect(page.getByRole('button',{name:'Same name · /synthetic/39',exact:true})).toBeVisible();await page.getByRole('button',{name:'Next',exact:true}).focus();await page.keyboard.press('Enter');await expect(page.getByRole('button',{name:'Same name · /synthetic/79',exact:true})).toBeVisible();await page.getByRole('button',{name:'Same name · /synthetic/79',exact:true}).click();await expect(page.getByRole('status').first()).toHaveText('Chosen /synthetic/79')});
 await run('U02.form.recovery.'+width,'form',width,async page=>{
  await page.getByLabel('Workspace name',{exact:true}).fill('Synthetic new project');
  await page.getByRole('button',{name:'Create workspace',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText('Synthetic save refused');
  await expect(page.getByRole('alert')).not.toContainText('not confirmed');
  await expect(page.getByLabel('Workspace name',{exact:true})).toHaveValue('Synthetic new project');
  await expect(page.getByRole('button',{name:'Create workspace',exact:true})).toBeEnabled();
  assert.equal(await page.evaluate(()=>window.calls.filter(row=>row.action==='workspace.create').length),1);
  await page.evaluate(()=>window.allow());
  await page.getByRole('button',{name:'Create workspace',exact:true}).focus();await page.keyboard.press('Enter');
  await expect(page.getByRole('status').first()).toHaveText('Synthetic workspace accepted');
  assert.deepEqual(await page.evaluate(()=>window.calls.filter(row=>row.action==='workspace.create').map(row=>row.args)),[{planId:'inert-plan',fromDraft:false},{planId:'inert-plan',fromDraft:false}]);
 });
 await run('U02.files300.stale.'+width,'files',width,async page=>{await expect(page.locator('[data-action="canvas.openFile"]')).toHaveCount(300);await page.locator('[data-action="canvas.openFile"]').first().click();await page.evaluate(()=>{window.swapChat();window.pending.canvas({accepted:false,error:'OLD REFUSAL'})});await expect(page.getByRole('alert')).toHaveCount(0);assert.equal((await page.evaluate(()=>window.calls.filter(row=>row.action==='canvas.openFile'))).length,1)});
 await run('U02.starters20.'+width,'starters',width,async page=>{await expect(page.getByLabel('Starter name',{exact:true})).toHaveValue('Blank');const disclosure=page.locator('details').filter({has:page.locator('summary').filter({hasText:'Repositories'})});await disclosure.locator('summary').click();for(let i=0;i<20;i++)await page.getByRole('button',{name:'Add repository',exact:true}).click();await expect(page.getByLabel('Git URL 20',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Add repository',exact:true})).toBeDisabled();await page.getByRole('button',{name:'Remove repository 20',exact:true}).click();await expect(page.getByRole('button',{name:'Add repository',exact:true})).toBeEnabled()});
 await run('U14.inspector.JSON-private.'+width,'inspector',width,async page=>{
  await expect(page.locator('[data-private=true]').first()).toContainText('SYNTHETIC_PRIVATE_SENTINEL');
  await page.getByLabel('Arguments (JSON)').fill('{bad');await page.getByRole('button',{name:'Run action',exact:true}).click();
  await expect(page.getByText(/Arguments were not sent/)).toBeVisible();assert.equal((await page.evaluate(()=>window.calls.filter(row=>row.action==='operations.inspect'))).length,0);
  await page.getByLabel('Arguments (JSON)').fill('{"id":"inert"}');await page.getByRole('button',{name:'Run action',exact:true}).click();
  assert.equal((await page.evaluate(()=>window.calls.filter(row=>row.action==='operations.inspect'))).length,1);
  await expect(page.getByRole('region',{name:'App action result'})).toContainText('synthetic');
  const observed=await page.evaluate(async()=>{const {visibleView}=await import('/src/api.js');return visibleView(document.getElementById('amp-one'),'inert')});
  assert.ok(!JSON.stringify(observed).includes('SYNTHETIC_PRIVATE_SENTINEL'));
 });
 }
 for(const width of [1440,390,320]){
  for(const edit of ['arguments','action','invalid'])await run('U14.inspector-binding.'+edit+'.'+width,'inspector-binding',width,async page=>{
   await page.getByRole('button',{name:'Run action',exact:true}).click();
   await expect(page.getByRole('region',{name:'App action result'})).toContainText('RESULT_A');
   if(edit==='action')await page.getByRole('combobox',{name:'Run an app action',exact:true}).selectOption('computation.inspect');
   else await page.getByLabel('Arguments (JSON)').fill(edit==='invalid'?'{invalid_PRIVATE_B':'{"id":"PRIVATE_B"}');
   if(edit==='invalid'){await page.getByRole('button',{name:'Run action',exact:true}).click();await expect(page.getByRole('alert')).toContainText('Arguments were not sent')}
   await page.getByRole('button',{name:'Close fixture inspector'}).click();
   await page.getByRole('button',{name:'Open fixture inspector'}).click();
   await expect(page.getByRole('region',{name:'App action result'})).toHaveCount(0);
   if(edit==='invalid')await expect(page.getByRole('alert')).toContainText('Arguments were not sent');
   assert.equal((await page.evaluate(()=>window.calls.length)),1);
   const observed=await page.evaluate(async()=>{const {visibleView}=await import('/src/api.js');return visibleView(document.getElementById('amp-one'),'synthetic')});
   assert.doesNotMatch(JSON.stringify(observed),/PRIVATE_A|PRIVATE_B|RESULT_A/);
  });
  await run('U14.inspector-binding.pending.'+width,'inspector-binding',width,async page=>{
   await page.evaluate(()=>{window.deferInspector=true});
   await page.getByRole('button',{name:'Run action',exact:true}).click();
   await expect(page.getByText(/Closing this panel does not cancel/)).toBeVisible();
   await page.getByRole('button',{name:'Close fixture inspector'}).click();
   await page.getByRole('button',{name:'Open fixture inspector'}).click();
   await expect(page.getByRole('button',{name:'Waiting for app response…',exact:true})).toBeDisabled();
   assert.equal((await page.evaluate(()=>window.calls.length)),1);
   await page.evaluate(()=>window.pending.inspector({accepted:true,result:{receipt:'MATCHING_PENDING_RECEIPT'}}));
   await expect(page.getByRole('region',{name:'App action result'})).toContainText('MATCHING_PENDING_RECEIPT');
   await page.getByRole('button',{name:'Close fixture inspector'}).click();await page.getByRole('button',{name:'Open fixture inspector'}).click();
   await expect(page.getByRole('region',{name:'App action result'})).toContainText('MATCHING_PENDING_RECEIPT');
  });
 }
 await run('U14.inspector.scalar','inspector',390,async page=>{await page.getByLabel('Arguments (JSON)').fill('[]');await page.getByRole('button',{name:'Run action',exact:true}).click();assert.equal((await page.evaluate(()=>window.calls.filter(row=>row.action==='operations.inspect'))).length,0);await expect(page.getByText(/Arguments were not sent/)).toBeVisible()});
 for(const width of [1440,390])await run('U14.settings.extension.'+width,'settings',width,async page=>{const link=page.getByRole('button',{name:'Synthetic extension settings',exact:true});await expect(link).toBeVisible();await link.focus();await page.keyboard.press('Enter');const input=page.getByLabel('Extension private draft');await expect(input).toBeVisible();await input.fill('Synthetic draft stays local');await page.getByRole('button',{name:'Back to Advanced',exact:true}).click();await page.getByRole('button',{name:'Synthetic extension settings',exact:true}).click();await expect(input).toHaveValue('Synthetic draft stays local')});
 await run('U01.history45.keyboard','history',390,async page=>{const back=page.getByRole('button',{name:'Back in navigation history',exact:true});await back.focus();await page.keyboard.press('ArrowDown');await expect(page.getByRole('menu',{name:'Back steps'})).toBeVisible();await page.keyboard.press('Escape');await expect(back).toBeFocused();await expect(page.getByRole('button',{name:'Forward in navigation history',exact:true})).toBeDisabled();await page.getByRole('button',{name:'Recent places',exact:true}).click();await expect(page.getByRole('menuitem')).toHaveCount(45)});
 await run('U01.explorer40.deep','explorer',390,async page=>{await expect(page.getByRole('button',{name:'Show ancestor folders'})).toHaveAttribute('aria-expanded','true');await page.getByRole('button',{name:'Browse /synthetic/0',exact:true}).click();assert.equal((await page.evaluate(()=>window.calls.at(-1))).args.patch.navWorkspacePath,'/synthetic/0');await expect(page.locator('[data-workspace-id]')).toHaveCount(40)});
 await run('U02.folderpicker.truncated','folder',390,async page=>{await page.getByRole('button',{name:'Browse',exact:true}).click();await expect(page.getByText(/first 300/)).toBeVisible();await page.getByRole('button',{name:'New folder',exact:true}).click();await expect(page.getByLabel('New folder name')).toBeVisible();await page.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal((await page.evaluate(()=>window.calls.filter(row=>row.action==='locations.create'))).length,0)});
 await run('U14.module.replace','module',390,async page=>{await expect(page.getByText('Synthetic extension A',{exact:true})).toBeVisible();await page.evaluate(()=>window.replaceModule());await expect(page.getByText('Synthetic extension A',{exact:true})).toHaveCount(0,{timeout:100});await expect(page.getByText('Loading component…',{exact:true})).toBeVisible();await expect(page.getByText('Synthetic extension B',{exact:true})).toBeVisible()});
 await run('U14.recovery.refusal','module',390,async page=>{await page.locator('summary').filter({hasText:'Shell controls'}).click();const restore=page.getByRole('button',{name:'Restore default shell',exact:true});await restore.dblclick();assert.equal((await page.evaluate(()=>window.calls.filter(row=>row.action==='shell.recover'))).length,1);await page.evaluate(()=>window.pending.recovery.reject(Error('Synthetic recovery refused')));await expect(page.getByRole('alert')).toContainText('Synthetic recovery refused');await expect(restore).toBeEnabled();await expect(page.getByRole('link',{name:'Open recovery mode'})).toHaveAttribute('href','?shell=recovery')});
 for(const width of [1440,761,760,320])await run('U14.overflow.'+width,'overflow',width,async page=>{const input=page.getByLabel('Extension private draft');if(width<=760)await page.getByRole('button',{name:'Additional controls'}).click();await input.fill('kept in same mounted editor');await page.setViewportSize({width:width<=760?1440:320,height:900});
  // The client opens the overflow by itself when the field still has the focus
  // as the page narrows, and the open overflow covers its button. Usually the
  // field loses the focus first and the overflow stays closed. Open it only then.
  if(width>760){const more=page.getByRole('button',{name:'Additional controls'});await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));if(await more.getAttribute('aria-expanded')!=='true')await more.click();await expect(more).toHaveAttribute('aria-expanded','true')}await expect(input).toHaveValue('kept in same mounted editor');if(width>760){await input.focus();await page.keyboard.press('Escape');await expect(page.getByRole('button',{name:'Additional controls'})).toBeFocused()}});
 assert.deepEqual(effects,[],'No external or backend effect requests');
}catch(error){failure=error;errors.push(error.message)}finally{await browser?.close();await vite?.close();await writeFile(output+'/report.json',JSON.stringify({kind:'SYNTHETIC_PRODUCTION_COMPONENT_BROWSER_NOT_ACTUAL_HOST',sourceInspectorSHA256:createHash('sha256').update(inspector).digest('hex'),cases,errors,effects,closed:true},null,2));}
if(failure)throw failure;
