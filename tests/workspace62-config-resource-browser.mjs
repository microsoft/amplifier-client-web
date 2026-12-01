// Production workspace consumers + literal HTTP/native-SSE peer. Not host acceptance.
// Caller MUST serialize Chromium with /tmp/entry65-v33-browser.lock in the owning DTU.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {connect} from 'node:net';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {build} from 'esbuild';
import {chromium,expect} from '@playwright/test';
import {verifyInputs} from '../scripts/prepare-inputs.mjs';
const readOnlyAudit=process.env.WORKSPACE62_DETAILS_READ==='1';
const output=process.env.AMPLIFIER_TEST_ARTIFACTS||(readOnlyAudit?'output/workspace-details-read':'/tmp/workspace62-config-results-b738');
const skip=new Set((process.env.WORKSPACE62_SKIP||'').split(','));
const only=process.env.WORKSPACE62_ONLY||'';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
function verifyDetailsSource(commit){
 const production='d09f84f18ea67771acc31fa883217b4f6b308034';
 const audit='7231bfa5384d72ac605522b3c0f9cca4965b3301';
 const fixtureFiles=['tests/workspace62-config-resource-browser.mjs','tests/workspace62-config-resource-fixture.jsx'];
 const changed=(from,to)=>git('diff','--name-only','--no-ext-diff',from,to).split('\n');
 const expected=process.env.WORKSPACE62_DETAILS_EXPECT_COMMIT;
 const testCommit=process.env.WORKSPACE62_DETAILS_TEST_COMMIT;
 if(expected===undefined&&testCommit===undefined){
  assert.equal(commit,production);
  assert.deepEqual(git('diff','--name-only','HEAD').split('\n'),fixtureFiles);
  return {phase:'original-audit',production};
 }
 // The repair lane requires exact, clean commits and verifies every edge.
 // The red checkpoint may only change this runner; green may only change the
 // two consumers. No general dirty-worktree or ancestor-only override.
 assert.match(expected??'',/^[0-9a-f]{40}$/);
 assert.match(testCommit??'',/^[0-9a-f]{40}$/);
 assert.equal(commit,expected);
 assert.equal(git('status','--porcelain=v1','--untracked-files=all'),'','Expected a clean committed fixture checkout');
 assert.equal(git('rev-list','--parents','-n','1',audit),`${audit} ${production}`);
 assert.deepEqual(changed(production,audit),fixtureFiles);
 assert.equal(git('rev-list','--parents','-n','1',testCommit),`${testCommit} ${audit}`);
 assert.deepEqual(changed(audit,testCommit),[fixtureFiles[0]]);
 if(commit===testCommit)return {phase:'red',production,audit,testCommit};
 assert.equal(git('rev-list','--parents','-n','1',commit),`${commit} ${testCommit}`);
 assert.deepEqual(changed(testCommit,commit),['src/workspace-managed-resources.jsx','src/workspace-resource-inventory.jsx']);
 return {phase:'green',production,audit,testCommit};
}
const detailsCommit=readOnlyAudit?git('rev-parse','HEAD'):null;
const lineage=readOnlyAudit?verifyDetailsSource(detailsCommit):null;
const provenance=readOnlyAudit?{
 commit:detailsCommit,tree:git('rev-parse','HEAD^{tree}'),lineage,
 lock:digest(await readFile('build-inputs.lock.json')),
 packageLock:digest(await readFile('package-lock.json')),
 canonical:verifyInputs(process.cwd(),'.build-inputs').source,
 node:process.version,
 playwright:JSON.parse(await readFile('node_modules/@playwright/test/package.json')).version,
 browserPin:JSON.parse(await readFile('node_modules/playwright-core/browsers.json')).browsers.find(row=>row.name==='chromium'),
 chromiumSHA256:digest(await readFile(chromium.executablePath())),
}:null;
await mkdir(output,{recursive:true});
const compiled=await build({entryPoints:['tests/workspace62-config-resource-fixture.jsx'],bundle:true,write:false,metafile:readOnlyAudit,outdir:'out',format:'iife',platform:'browser',resolveExtensions:['.js','.jsx','.json']});
const html='<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><style>html,body{margin:0;height:auto!important;overflow:auto!important}#amp-one{padding:8px}#fixture{min-width:0;max-width:960px;margin:auto}</style><main id="amp-one"><div id="fixture"></div></main><script src="/fixture.js"></script></html>';
const assets=Object.fromEntries(['js','css'].map(ext=>['/fixture.'+ext,compiled.outputFiles.find(file=>file.path.endsWith('.'+ext)).contents]));
assets['/']=html;
if(provenance){
 provenance.served=Object.fromEntries(Object.entries(assets).map(([path,bytes])=>[path,digest(bytes)]));
 provenance.bundledSource=Object.fromEntries(await Promise.all(Object.keys(compiled.metafile.inputs)
  .filter(name=>!name.startsWith('node_modules/')).map(async name=>[name,digest(await readFile(name))])));
 provenance.runnerSHA256=digest(await readFile('tests/workspace62-config-resource-browser.mjs'));
}
const target={kind:'workspace',workspaceId:'wa'},workspace={id:'wa',path:'/literal/workspace-a',name:'Literal workspace A',available:true};
const editor={id:'one',selectionKey:'one',module:'provider-fixture',source:'',config:'{}',model:'',scope:'local',credentialMode:'private',advanced:true,detailOpen:true,dirty:false};
const base=(page=null)=>({revision:1,client:{hostInstanceId:'workspace62-literal'},view:{workSurface:'workspace',workWorkspaceId:'wa',workWorkspaceTab:'details',workWorkspaceSettings:page,configurationDrafts:{'workspace:wa':{providerEditor:editor,aiConnectionEditor:{step:'list'}}}},workspaces:[workspace,{id:'wb',path:'/literal/workspace-b',name:'Literal workspace B',available:true}],selectedWorkspaceId:'wa',selectedSessionId:'chat-a',setup:{configurationTarget:target,providers:[{id:'one',module:'provider-fixture',config:{},scope:'global',credentialsConfigured:true}],providersLoadedAt:1,metadata:{'provider-fixture':{info:{config_fields:[]}}},operations:{},routing:{profiles:[],roles:[]}},registry:{configurationTarget:target,modules:[],sources:[],diagnostics:{scope:'local',items:[]}}});
const setup={id:'setup-a',revision:2,status:'partial',starter:{name:'Literal starter'},files:[{path:'AGENTS.md',status:'created'}],repositories:[{directory:'retained',status:'complete',sha:'abcdef0123456789'},{directory:'unfinished',status:'failed',error:'Literal clone refused; no execution'}]};
const resource={id:'record-a',revision:7,kind:'preview-note',resourceId:'literal-resource-a',owner:'Literal custodian',note:'Metadata only',status:'active'};
const peer=(id='peer-a')=>({sessionId:id,title:'Literal '+id,status:'working',kind:'root',executionDirectory:'/literal/peer',sameExecutionDirectory:false,declaredOverlap:true,intent:{status:'declared',pathCount:1,paths:[{path:'/literal/peer/file.txt',kind:'file'}],needsReview:true}});
const awareness=(peers=[peer()],nextOffset=1)=>({own:{sessionId:'chat-a',executionDirectory:'/literal/workspace-a',executionRevision:3,intent:{needsReview:false}},peers,nextOffset,truncated:nextOffset!==null,totalActivePeers:2});
const own={sessionId:'chat-a',revision:4,status:'declared',paths:[]};
const ok=result=>({accepted:true,result});
let state,calls=[],allCalls=[],sequence=0,caseId='',mode='',held=[],inventory=[],streams=new Set(),mount=0;
const report={tier:'WORKSPACE_MOUNTED_PRODUCTION_COMPONENT_HTTP_NATIVE_SSE_LITERAL_PRODUCER',sourceBase:'adb88f38975321c05fba4e5733c46e541d6a0f80',frozenSHA256:'cecc706b33b828fd16695f1aeb30c2646632506d483c45f74e5889548e955c65',cases:[],errors:[],network:[],closure:{},limits:['No actual server/provider/schema/catalog/model/credential calls','Resource status is metadata only, not teardown or absence','No clone/import/storage allocation/environment activation','No pixels, physical AT, conformance, whole-appearance, live adoption or I01 recovery proof']};
const dimensions=[[1440,900],[390,844]], surfaces=['workspace.configuration','workspace.resources','workspace.managed-resources'];
if(readOnlyAudit){
 delete report.frozenSHA256;
 Object.assign(report,{sourceBase:provenance.commit,provenance,cases:dimensions.flatMap(([width,height])=>surfaces.map(id=>({id,width,height,status:'UNRUN',checks:[],focus:[]}))),
  limits:['Test-only component mounts with literal HTTP/SSE, not installed host or full Details/Chat navigation','Configuration loading replies are inert; content is projected static state, not an actual provider, module or routing response','No saved settings, validation, resource edits submitted, preview opened, commands, live runtime or publishing','Resource notes and process/port/path rows are illustrative metadata, not real ownership or liveness','Default fixture styles and one compact setting; no full shell, physical assistive tech, touch/zoom or WCAG qualification']});
}
const json=(res,value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value))};
function publish(changes){
 const delta={baseRevision:state.revision,revision:state.revision+1,changes:[{path:['revision'],value:state.revision+1},...changes]};
 const replace=(obj,[key,...tail],value)=>key===undefined?value:{...obj,[key]:replace(obj?.[key],tail,value)};
 for(const change of delta.changes)state=replace(state,change.path,change.value);
 for(const stream of streams)stream.write('event: delta\ndata: '+JSON.stringify(delta)+'\n\n');
}
const managed=args=>({sessionId:args.sessionId,publishing:{items:[{id:'preview-'+args.sessionId,kind:'preview',status:'retained',port:12345,url:'http://127.0.0.1:12345/literal/',releaseId:'release-literal',releaseDirectory:'/literal/retained/files'}],nextCursor:args.publishingBefore?null:['preview','cursor-one']},operations:{items:[{id:'process-'+args.sessionId,kind:'process',state:'outcome_unknown',pid:4321}],nextCursor:args.operationsBefore?null:'operation-cursor'},storage:{items:[{id:'storage-'+args.sessionId,label:'Retained folder',path:'/literal/retained/storage',status:'active',kind:'scratch-directory',revision:1,access:{status:'unknown'}}],nextOffset:null}});
function detailsRead(res,action,args){
 if(action==='view.update'){
  // Workspace navigation and editor projection only. Reject other view keys and
  // any write to persistent settings, chats, operations or resources.
  const patch=args.patch,keys=['workSurface','workWorkspaceId','workWorkspaceTab','workWorkspaceSettings','panel','settingsCanvas','configurationDrafts'];
  assert.ok(Object.keys(patch).every(key=>keys.includes(key)));
  assert.ok(!patch.configurationDrafts||Object.keys(patch.configurationDrafts).every(key=>key==='workspace:wa'));
  assert.ok(!patch.workWorkspaceId||patch.workWorkspaceId==='wa');
  publish(Object.entries(patch).map(([key,value])=>({path:['view',key],value})));
  return json(res,{accepted:true,stateRevision:state.revision,hostInstanceId:state.client.hostInstanceId});
 }
 if(['providers.list','providers.decisionModels','routing.list','modules.list','modules.diagnostics'].includes(action)){
  assert.deepEqual(args.configurationTarget,target);assert.equal(args.scope,'local');return json(res,ok({}));
 }
 assert.equal(args.workspaceId,'wa');
 if(action==='workspace.resources.list'){
  const receipt=ok({resources:inventory});
  if(mode===action){mode='';held.push({res,receipt});return}
  return json(res,receipt);
 }
 assert.ok(['chat-a','chat-b'].includes(args.sessionId));
 if(action==='workspace.resources.managed'){
  const value=managed(args);
  if(args.sessionId==='chat-a')for(const group of Object.values(value).filter(item=>item?.items)){
   group.items=[];if('nextCursor' in group)group.nextCursor=null;
  }
  const receipt=ok(value);
  if(mode===action){mode='';held.push({res,receipt});return}
  return json(res,receipt);
 }
 if(action==='workspace.environments.read')return json(res,ok({items:[],checks:[],offset:0,nextOffset:null,capability:{status:'unavailable',reason:'Literal read-only route, no activation'}}));
 if(action==='workspace.resources.read')return json(res,ok({items:[],nextOffset:null}));
 throw Error('Read audit refused action: '+action);
}
const server=createServer(async(req,res)=>{try{
 const url=new URL(req.url,'http://literal'),path=url.pathname;
 if(path==='/events'){res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache'});res.write(': literal\n\n');streams.add(res);req.on('close',()=>streams.delete(res));return}
 if(Object.hasOwn(assets,path)){res.writeHead(200,{'Content-Type':path==='/'?'text/html':path.endsWith('.js')?'text/javascript':'text/css'});res.end(assets[path]);return}
 if(path==='/favicon.ico'){res.writeHead(204);res.end();return}
 if(path==='/api/sessions'){assert.equal(url.searchParams.get('workspace'),workspace.path);assert.equal(url.searchParams.get('kind'),'root');json(res,{items:[{id:'chat-a',title:'Literal chat A'},{id:'chat-b',title:'Literal chat B'}],nextOffset:null});return}
 if(path!=='/api/actions'){report.network.push(req.method+' '+path);json(res,{accepted:false,error:'Unadvertised literal route'},404);return}
 let text='';for await(const chunk of req)text+=chunk;
 const {action,args,meta}=JSON.parse(text),id='literal-'+(++sequence),call={action,args,meta,id};calls.push(call);allCalls.push({...call,caseId});
 if(readOnlyAudit)return detailsRead(res,action,args);
 if(action==='view.update'){
  publish(Object.entries(args.patch).map(([key,value])=>({path:['view',key],value})));
  if(mode==='hold-view'){held.push({res,call,receipt:{accepted:true,stateRevision:state.revision,hostInstanceId:state.client.hostInstanceId}});return}
  json(res,{accepted:true,stateRevision:state.revision,hostInstanceId:state.client.hostInstanceId});return;
 }
 if(['providers.list','providers.decisionModels','routing.list','modules.list','modules.diagnostics'].includes(action)){assert.equal(args.configurationTarget.kind,'workspace');assert.ok(['wa','wb'].includes(args.configurationTarget.workspaceId));assert.equal(args.scope,'local');json(res,ok({}));return}
 if(action==='providers.save'){assert.deepEqual(args.configurationTarget,target);json(res,{accepted:false,status:409,error:'Literal scoped save conflict'},409);return}
 if(action==='workspace.resources.list'){json(res,ok({resources:inventory}));return}
 if(action==='workspace.resources.add'){held.push({res,call});return}
 if(action==='workspace.resources.update'){held.push({res,call});return}
 if(action==='workspace.resources.managed'){
  if(mode==='hold-managed'){held.push({res,call});return}
  json(res,ok(managed(args)));return;
 }
 if(action==='workspace.environments.read'){json(res,ok({items:[],checks:[],offset:0,nextOffset:null,capability:{status:'unavailable',reason:'Literal read-only route, no activation'}}));return}
 if(action==='workspace.resources.read'){json(res,ok({items:[],nextOffset:null}));return}
 if(action==='workspace.setup.reconcile'||action==='workspace.setup.retry'){held.push({res,call});return}
 if(action==='coordination.awareness'){held.push({res,call});return}
 if(action==='coordination.intent.read'){
  assert.equal(args.sessionId,mode==='deny-read'?'peer-a':'peer-b');
  if(mode==='deny-read'){json(res,{accepted:false,error:'Literal scope denied'},403);return}
  json(res,ok({sessionId:'peer-b',paths:[{resolvedPath:'/literal/peer/full-file.txt',kind:'file'}]}));return;
 }
 // No catch-all acceptance: every unadvertised mutation/read is refused.
 report.network.push('UNADVERTISED ACTION '+action);json(res,{accepted:false,error:'Literal producer refuses '+action},403);
}catch(error){report.errors.push(error.message);json(res,{accepted:false,error:error.message},500)}});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const origin='http://127.0.0.1:'+server.address().port;
let browser,context,page;
const seen=action=>calls.filter(call=>call.action===action);
async function last(action,count=1){await expect.poll(()=>seen(action).length).toBe(count);return seen(action).at(-1)}
async function delta(changes){publish(changes);await page.waitForFunction(revision=>window.committed?.revision>=revision,state.revision)}
async function show(scene,next=base()){
 await page.evaluate(()=>window.quiesce());assert.equal(held.length,0,'all previous literal effects settled');
 state=structuredClone(next);state.client.hostInstanceId='workspace62-literal-'+(++mount);calls=[];mode='';inventory=[structuredClone(resource)];
 const generation=await page.evaluate(({state,scene})=>window.mountFixture(state,scene),{state,scene});
 await page.waitForFunction(generation=>window.committed?.generation===generation,generation);
}
async function release(value,status=200,index=0){const pending=held.splice(index,1)[0];assert.ok(pending,'held receipt exists');json(pending.res,value??pending.receipt,status);await page.evaluate(()=>window.quiesce())}
async function enter(locator){await locator.focus();await page.keyboard.press('Enter')}
async function record(surface,index,label,check){
 if(skip.has(surface+':'+(index+1))||only&&surface!==only)return;
 caseId=surface+':'+(index+1);const row={id:surface+'::DERIVED::current-visible-control::'+(index+1),pointer:'/surfaces/'+({'workspace.configuration':8,'workspace.resources':9,'workspace.managed-resources':10,'workspace.readiness':11,'workspace.awareness':12}[surface])+'/classes/'+index,label,status:'RUNNING'};report.cases.push(row);
 const from=allCalls.length;
 try{await check();await page.evaluate(()=>window.quiesce());row.status='PASS';row.calls=allCalls.slice(from);row.ax=await page.locator('#fixture').ariaSnapshot();console.log('PASS '+caseId)}
 catch(error){row.status='FAIL';row.error=error.stack;row.calls=allCalls.slice(from);row.ax=await page.locator('#fixture').ariaSnapshot();console.error('FAIL '+caseId+' '+error.message);throw error}
}
async function runDetailsRead(){
 const button=name=>page.getByRole('button',{name,exact:true});
 const details=page.locator('summary').filter({hasText:/^Managed resources$/});
 let row;
 const safe=()=>{if(report.network.length||report.errors.length)throw Error('Unexpected request or fixture error; stopped: '+[...report.network,...report.errors].join('; '))};
 const recordFocus=async(label,locator)=>{
  const style=await locator.evaluate(node=>{
   const s=getComputedStyle(node),r=node.getBoundingClientRect();
   return {focused:node===document.activeElement,focusVisible:node.matches(':focus-visible'),
    outline:[s.outlineStyle,s.outlineWidth,s.outlineColor],boxShadow:s.boxShadow,
    inViewport:r.left>=-1&&r.right<=innerWidth+1&&r.bottom>0&&r.top<innerHeight};
  });
  row.focus.push({label,...style});
  if(!style.focused||!style.focusVisible||!style.inViewport||
     (style.outline[0]==='none'||parseFloat(style.outline[1])===0)&&style.boxShadow==='none'){
   (row.findings??=[]).push(label+': focused control lacked an in-viewport outline or shadow');
  }
 };
 const tabTo=async(locator,label)=>{
  await expect(locator).toBeVisible();
  for(let i=0;i<85;i++){
   safe();
   if(await locator.evaluate(node=>node===document.activeElement)){await recordFocus(label,locator);return}
   await page.keyboard.press('Tab');
  }
  throw Error('Not reached by forward Tab: '+label);
 };
 const activate=async(locator,label,key='Enter')=>{
  await tabTo(locator,label);await page.keyboard.press(key);safe();
 };
 const verifyRefresh=async({refresh,action,count,key,newer,newerLabel,message,args,settled,preserved})=>{
  const original=await refresh.elementHandle();
  const stateOfButton=async label=>{
   const value=await refresh.evaluate((node,first)=>({
    same:node===first,nativeDisabled:node.disabled,
    ariaDisabled:node.getAttribute('aria-disabled'),ariaBusy:node.getAttribute('aria-busy'),
    active:document.activeElement?.tagName,
   }),original);
   row.checks.push({label,...value});
   return value;
  };
  const check=(ok,message)=>{if(!ok)(row.findings??=[]).push(message)};
  const readStatus=page.getByRole('status').filter({hasText:message});
  try{
   mode=action;
   await page.keyboard.press(key);
   assert.deepEqual((await last(action,count)).args,args);
   await expect(readStatus).toBeVisible();safe();
   const pending=await stateOfButton('Held keyboard read');
   check(pending.same&&!pending.nativeDisabled&&pending.ariaDisabled==='true'&&pending.ariaBusy==='true',
    'Pending read did not expose a busy, focusable refresh control');
   await recordFocus('During held keyboard read',refresh);
   await page.keyboard.press('Enter');await page.keyboard.press('Space');
   await release();
   await settled();
   await expect(readStatus).toHaveCount(0);await expect(refresh).toBeEnabled();
   const done=await stateOfButton('Settled keyboard read');
   check(done.same&&done.ariaBusy!=='true','Refresh control was replaced or still busy after settling');
   await recordFocus('After settling keyboard read',refresh);
   check(seen(action).length===count,'Repeat keyboard activation produced an extra pending read');
   await preserved();

   // Two activations in one JS turn, before React commits busy state, must
   // produce exactly one read. The producer holds only the first response.
   await tabTo(refresh,'Refresh again after settling');
   const before=seen(action).length;
   mode=action;
   await refresh.evaluate(node=>{
    const click=()=>node.dispatchEvent(new MouseEvent('click',{bubbles:true}));
    click();click();
   });
   await expect.poll(()=>held.length).toBe(1);
   await tabTo(newer,newerLabel);
   await release();
   await expect(refresh).toBeEnabled();
   check(seen(action).length===before+1,'Same-turn repeat activation produced an extra read');
   assert.deepEqual(seen(action).slice(before).map(call=>call.args),Array.from({length:seen(action).length-before},()=>args));
   await recordFocus('Newer keyboard focus after read settles',newer);
   await preserved();
  }finally{
   if(held.length)await release();
   mode='';
   await original.dispose();
  }
 };
 const screenshot=async(label)=>{
  const file=caseId.replaceAll('.','-').replace('@','-')+'.png';
  const bytes=await page.screenshot({path:output+'/'+file});
  row.screenshot={label,file,sha256:digest(bytes)};
 };
 const capture=async(label,selector)=>{
  const scope=page.locator(selector).first();
  const metrics=await scope.evaluate(node=>({width:innerWidth,documentWidth:document.documentElement.scrollWidth,
   panelWidth:node.clientWidth,panelScroll:node.scrollWidth}));
  row.checks.push({label,metrics});
  if(metrics.documentWidth>metrics.width+1||metrics.panelScroll>metrics.panelWidth+1)
   (row.findings??=[]).push(label+': horizontal overflow');
 };
 for(const [width,height] of dimensions){
  await page.setViewportSize({width,height});
  for(const id of surfaces){
   safe();
   row=report.cases.find(entry=>entry.id===id&&entry.width===width);
   caseId=id+'@'+width+'x'+height;
   const from=allCalls.length,next=base();
   next.fixtureCompact=width===390;
   try{
    if(id==='workspace.configuration'){
     await show('config',next);
     const region=page.getByRole('region',{name:'Workspace configuration'});
     await expect(region).toContainText('Overrides for Literal workspace A. Global defaults continue to apply where no override is saved. Existing chats keep their configuration.');
     await activate(button('Model rules'),'Model rules');
     await expect(button('Model rules')).toHaveAttribute('aria-pressed','true');await last('routing.list');
     await capture('Model rules reflow','[aria-label="Workspace configuration"]');
     await activate(button('Modules & sources'),'Modules & sources','Space');
     await expect(button('Modules & sources')).toHaveAttribute('aria-pressed','true');await last('modules.list');
     await capture('Modules & sources reflow','[aria-label="Workspace configuration"]');
     await activate(button('AI connections'),'AI connections');
     await expect(button('AI connections')).toHaveAttribute('aria-pressed','true');await last('providers.decisionModels');
     await expect(region).toContainText('one');
     await capture('AI connections reflow','[aria-label="Workspace configuration"]');
     await activate(button('Advanced connection settings'),'Advanced connection settings');
     const scope=page.getByLabel('Save in',{exact:true}),config=page.getByLabel('Provider configuration (JSON)',{exact:true});
     await expect(scope).toHaveValue('local');
     await expect(scope.locator('option')).toHaveText(['This workspace on this host','This project (shareable configuration)']);
     await tabTo(scope,'Save in');await capture('Advanced provider reflow','[aria-label="Workspace configuration"]');
     await screenshot('Keyboard focus on Save in');
     await tabTo(config,'Provider configuration (JSON)');
     await page.keyboard.press('End');await page.keyboard.insertText('x');
     await expect(config).toHaveValue(/\}x$/);
     const draft=await config.inputValue();
     await activate(button('Model rules'),'Model rules with unsaved draft');
     const dialog=page.getByRole('alertdialog',{name:'Unsaved settings changes'});
     await expect(dialog).toBeVisible();
     await activate(dialog.getByRole('button',{name:'Keep settings open'}),'Keep settings open');
     await expect(dialog).toHaveCount(0);await expect(config).toHaveValue(draft);
     await expect(button('Model rules')).toBeFocused();
     await recordFocus('Focus restored to Model rules',button('Model rules'));
     await expect.poll(()=>state.view.workWorkspaceSettings).toBe('providers');
     assert.equal(state.setup.providers[0].scope,'global');
     assert.equal(state.selectedSessionId,'chat-a');
     row.checks.push('Workspace target, inherited-default explanation, local/project labels and synthetic private draft retained on Keep settings open');
     row.checks.push({inheritedRowAnnouncesGlobal:/(inherit|global)/i.test(await region.locator('[data-part="provider-settings"]').innerText()),
      note:'Fixture row is global; this observation concerns per-row wording, not the section-level global defaults explanation'});
    }else if(id==='workspace.resources'){
     await show('resources',next);await last('workspace.resources.list');
     const region=page.getByRole('region',{name:'Workspace resources'});
     await expect(region).toHaveText(/External resources · Literal workspace A.*An inventory, not automatic cleanup/s);
     await expect(region).toContainText('Owner: Literal custodian · active · Metadata only');
     await capture('Populated external records reflow','[aria-label="Workspace resources"]');
     await activate(button('Record resource'),'Record resource (local draft only)');
     const note=page.getByLabel('Resource note',{exact:true});
     await tabTo(note,'Resource note');await page.keyboard.insertText('Unsaved synthetic note');
     inventory=[];
     const refresh=button('Refresh resource records');
     await tabTo(refresh,'Refresh resource records');await screenshot('Keyboard focus on Refresh resource records');
     await verifyRefresh({refresh,action:'workspace.resources.list',count:2,key:'Space',newer:note,
      newerLabel:'Tab to unsaved note during pending read',message:'Loading resource records…',args:{workspaceId:'wa'},
      settled:()=>expect(region).toContainText('No external resources recorded.'),
      preserved:async()=>{await expect(note).toHaveValue('Unsaved synthetic note');assert.equal(state.selectedSessionId,'chat-a')}});
     await capture('Empty external records and retained draft reflow','[aria-label="Workspace resources"]');
     row.checks.push('Workspace, custodian, observed status and inventory caveat explicit; unsaved note survived read refresh');
    }else{
     await show('managed',next);
     assert.equal(seen('workspace.resources.managed').length,0);
     await activate(details,'Managed resources','Space');
     const picker=page.getByLabel('Resources for chat',{exact:true});
     const publishing=page.getByRole('region',{name:'Local publishing'});
     const operations=page.getByRole('region',{name:'Recorded processes and kernels'});
     await expect(picker).toHaveValue('chat-a');
     await expect(publishing).toContainText('No local publishing listeners on this page.');
     await expect(operations).toContainText('No recorded operations on this page.');
     await capture('Empty managed resources reflow','.a-managed-resources');
     await tabTo(picker,'Resources for chat');await screenshot('Keyboard focus on Resources for chat');await page.keyboard.press('ArrowDown');
     await expect(picker).toHaveValue('chat-b');await last('workspace.resources.managed',2);
     await expect(publishing).toContainText('Owner: Literal chat B · Publishing');
     await expect(operations).toContainText('Owner: Literal chat B · Operations');
     await expect(operations).toContainText('not a new process health check');
     await expect(page.getByRole('region',{name:'Task storage'})).toContainText('Retained folder');
     await capture('Populated managed resources reflow','.a-managed-resources');
     await activate(details,'Close managed resources');
     await expect(picker).not.toBeVisible();
     // Role locators omit hidden content as soon as native details closes.
     // Wait for React's close effect to remove the section before reopening.
     await expect(page.locator('section[aria-label="Local publishing"]')).toHaveCount(0);
     await activate(details,'Reopen managed resources');
     await last('workspace.resources.managed',3);
     await expect(picker).toHaveValue('chat-b');await expect(publishing).toContainText('Owner: Literal chat B');
     const refresh=button('Refresh managed resources');
     await expect(refresh).toBeEnabled();
     await tabTo(refresh,'Refresh managed resources');
     await verifyRefresh({refresh,action:'workspace.resources.managed',count:4,key:'Enter',newer:picker,
      newerLabel:'Tab to inspected chat picker during pending read',message:'Reading resource owners…',
      args:{workspaceId:'wa',sessionId:'chat-b',limit:25},
      settled:()=>expect(publishing).toContainText('Owner: Literal chat B'),
      preserved:async()=>{await expect(picker).toHaveValue('chat-b');assert.equal(state.selectedSessionId,'chat-a')}});
     row.checks.push('Default chat A empty, chat B populated; disclosure close/reopen and explicit read refresh retained inspected chat B without selecting that chat');
    }
    await page.evaluate(()=>window.quiesce());safe();
    row.status=row.findings?.length?'FAIL':'PASS';
   }catch(error){row.status='FAIL';row.error=error.stack;safe()}
   finally{
    row.calls=allCalls.slice(from);row.ax=await page.locator('#fixture').ariaSnapshot();row.finalFocus=await page.evaluate(()=>document.activeElement?.outerHTML.slice(0,450));
    console.log(row.status+' '+caseId+(row.error?' '+row.error.split('\n')[0]:''));
   }
  }
 }
 if(report.cases.some(entry=>entry.status!=='PASS'))process.exitCode=1;
}
try{
 browser=await chromium.launch({headless:true,executablePath:readOnlyAudit?chromium.executablePath():'/usr/bin/chromium',args:['--disable-dev-shm-usage']});
 context=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:'block'});
 await context.route('**/*',route=>{const url=new URL(route.request().url());if(url.origin===origin)return route.continue();report.network.push(route.request().method()+' '+url.href);return route.abort()});
 await context.routeWebSocket('**/*',socket=>{report.network.push('WS '+socket.url());socket.close()});
 page=await context.newPage();page.setDefaultTimeout(7000);page.on('pageerror',error=>report.errors.push(error.message));
 if(readOnlyAudit){
  provenance.launchedVersion=browser.version();
  assert.equal(provenance.launchedVersion,provenance.browserPin.browserVersion);
  const received=Promise.all(Object.keys(assets).map(path=>page.waitForResponse(origin+path).then(async response=>[path,digest(await response.body())])));
  await page.goto(origin);await page.waitForFunction(()=>window.fixtureReady&&window.streamReady);
  provenance.received=Object.fromEntries(await received);
  assert.deepEqual(provenance.received,provenance.served);
  await runDetailsRead();
 }else{
 await page.goto(origin);await page.waitForFunction(()=>window.fixtureReady&&window.streamReady);
 await record('workspace.configuration',0,'AIconnections/Modelrules/Modulessources',async()=>{
  await show('config');const button=name=>page.getByRole('button',{name,exact:true});
  await enter(button('AI connections'));await expect(button('AI connections')).toHaveAttribute('aria-pressed','true');await last('providers.list');
  await enter(button('AI connections'));await expect(button('AI connections')).toHaveAttribute('aria-pressed','false');
  await enter(button('Model rules'));await last('routing.list',2);await expect(button('Model rules')).toHaveAttribute('aria-pressed','true');
  await enter(button('Modules & sources'));await last('modules.list');await expect(page.getByLabel('Module name',{exact:true})).toBeVisible();
  assert.ok(calls.filter(c=>c.action!=='view.update').every(c=>c.args.configurationTarget.workspaceId==='wa'));
 });
 await record('workspace.configuration',1,'Globalinherit/workspaceoverride',async()=>{
  await show('config',base('providers'));const scope=page.getByLabel('Save in',{exact:true});await expect(scope).toHaveValue('local');
  await scope.selectOption('project');await expect(scope).toHaveValue('project');
  const config=page.getByLabel('Provider configuration (JSON)',{exact:true});await config.fill('{"literal_override":true}');
  await enter(page.getByRole('button',{name:'Save provider',exact:true}));const call=await last('providers.save');
  assert.equal(call.args.scope,'project');assert.deepEqual(call.args.configurationTarget,target);assert.equal(call.args.config.literal_override,true);
  assert.equal(state.setup.providers[0].scope,'global','inherited row unchanged by refused local override');await expect(page.getByRole('alert').filter({hasText:'Literal scoped save conflict'})).toBeVisible();
 });
 await record('workspace.configuration',2,'ProviderAdvanced',async()=>{
  await show('config',base('ai-connections'));await enter(page.getByRole('button',{name:'Advanced connection settings',exact:true}));
  await expect(page.getByRole('button',{name:'Save provider',exact:true})).toBeVisible();assert.equal(state.view.workWorkspaceSettings,'providers');
  await expect(page.getByRole('region',{name:'Workspace configuration'})).toContainText('Literal workspace A');
 });
 await record('workspace.configuration',3,'Keep-Review-Discard dirtyguard',async()=>{
  await show('config',base('providers'));const field=page.getByLabel('Provider configuration (JSON)',{exact:true});await field.fill('{"private_literal":"draft"}');
  const navigate=()=>enter(page.getByRole('button',{name:'Model rules',exact:true}));
  await navigate();let dialog=page.getByRole('alertdialog',{name:'Unsaved settings changes'});await expect(dialog).toBeVisible();await enter(dialog.getByRole('button',{name:'Keep settings open'}));await expect(field).toHaveValue('{"private_literal":"draft"}');
  await navigate();await enter(dialog.getByRole('button',{name:'Review and save'}));await expect(field).toHaveValue('{"private_literal":"draft"}');await expect(page.getByRole('heading',{name:'Workspace settings',exact:true})).toBeFocused();
  await navigate();await enter(dialog.getByRole('button',{name:'Discard changes'}));await expect(page.getByRole('button',{name:'Model rules',exact:true})).toHaveAttribute('aria-pressed','true');assert.equal(seen('providers.save').length,0);
 });
 await record('workspace.configuration',4,'ScopeABA/sharedecho/conflict',async()=>{
  await show('config',base('providers'));const field=page.getByLabel('Provider configuration (JSON)',{exact:true});
  await page.evaluate(()=>window.quiesce());
  const targetB={kind:'workspace',workspaceId:'wb'},setupA=structuredClone(state.setup);
  await delta([{path:['view','workWorkspaceId'],value:'wb'},{path:['view','configurationDrafts','workspace:wb'],value:{providerEditor:{...editor,id:'two',selectionKey:'two'}}},{path:['setup'],value:{...setupA,configurationTarget:targetB,providers:[{...setupA.providers[0],id:'two'}]}}]);
  await expect(page.getByLabel('Provider instance name',{exact:true})).toHaveValue('two');await page.evaluate(()=>window.quiesce());
  await delta([{path:['view','workWorkspaceId'],value:'wa'},{path:['setup'],value:setupA}]);await expect(page.getByLabel('Provider instance name',{exact:true})).toHaveValue('one');await page.evaluate(()=>window.quiesce());
  mode='hold-view';await field.fill('{"literal":1}');await expect.poll(()=>held.length).toBe(1);
  const old=structuredClone(state.view.configurationDrafts['workspace:wa'].providerEditor);
  await field.fill('{"literal":2}');await expect.poll(()=>held.length).toBe(2);
  // Release the earlier ACK without awaiting the still-held successor.
  const echo=held.shift();json(echo.res,echo.receipt);await expect(field).toHaveValue('{"literal":2}');
  mode='';await release();await expect(field).toHaveValue('{"literal":2}');
  // A genuinely newer peer A/B/A write must not be mistaken for an old echo.
  for(const literal of [1,2,1])await delta([{path:['view','configurationDrafts','workspace:wa','providerEditor'],value:{...old,config:JSON.stringify({literal})}}]);
  await expect(field).toHaveValue('{"literal":1}');
  await field.fill('{"literal":3}');await enter(page.getByRole('button',{name:'Save provider',exact:true}));await last('providers.save');await expect(page.getByRole('alert').filter({hasText:'Literal scoped save conflict'})).toBeVisible();await expect(field).toHaveValue('{"literal":3}');
  await delta([{path:['view','workWorkspaceId'],value:'wb'}]);await expect(page.getByRole('alertdialog')).toBeVisible();await enter(page.getByRole('button',{name:'Keep settings open'}));await expect(field).toHaveValue('{"literal":3}');assert.equal(state.view.workWorkspaceId,'wa');
 });
 await record('workspace.resources',3,'Recordtype-identifier-owner-note Save',async()=>{
  await show('resources');await last('workspace.resources.list');await enter(page.getByRole('button',{name:'Record resource',exact:true}));
  for(const [label,value] of [['Resource type','literal-type'],['Resource identifier','literal-id'],['Resource owner','literal-owner'],['Resource note','literal-note']])await page.getByLabel(label,{exact:true}).fill(value);
  await enter(page.getByRole('button',{name:'Save resource record'}));const call=await last('workspace.resources.add');
  assert.deepEqual(call.args,{workspaceId:'wa',kind:'literal-type',resourceId:'literal-id',owner:'literal-owner',note:'literal-note'});await expect(page.getByRole('button',{name:'Save resource record'})).toBeDisabled();
  inventory.push({...resource,id:'record-b',...call.args});await release(ok(inventory.at(-1)));await expect(page.getByText('literal-type · literal-id',{exact:true})).toBeVisible();assert.equal(seen('workspace.resources.add').length,1);
 });
 await record('workspace.resources',4,'Observeactive-observed_absent-reaped',async()=>{
  await show('resources');await last('workspace.resources.list');
  for(const [index,status] of ['active','observed_absent','reaped'].entries()){
   await enter(page.getByRole('button',{name:'Record observation'}));await page.getByLabel('Observed resource status').selectOption(status);await page.getByLabel('Observation evidence').fill('Literal metadata '+status);await enter(page.getByRole('button',{name:'Save observation'}));
   const call=await last('workspace.resources.update',index+1);assert.deepEqual(call.args,{workspaceId:'wa',id:'record-a',expectedRevision:7+index,status,evidence:'Literal metadata '+status});
   inventory=[{...inventory[0],revision:8+index,status,evidence:call.args.evidence}];await release(ok(inventory[0]));await expect(page.getByText('Literal metadata '+status,{exact:true})).toBeVisible();
  }
 });
 await record('workspace.resources',5,'Evidence4000/stalerevision/Cancelobservation',async()=>{
  await show('resources');await last('workspace.resources.list');await enter(page.getByRole('button',{name:'Record observation'}));const evidence=page.getByLabel('Observation evidence');
  await evidence.fill('e'.repeat(4000));await expect(evidence).toHaveAttribute('maxlength','4000');await enter(page.getByRole('button',{name:'Save observation'}));const call=await last('workspace.resources.update');assert.equal(call.args.evidence.length,4000);assert.equal(call.args.expectedRevision,7);
  await release({accepted:false,error:'Literal stale revision'},409);await expect(page.getByRole('alert')).toHaveText('Literal stale revision');await expect(evidence).toHaveValue('e'.repeat(4000));await enter(page.getByRole('button',{name:'Cancel observation'}));await expect(evidence).toHaveCount(0);assert.equal(seen('workspace.resources.update').length,1);
 });
 await record('workspace.managed-resources',0,'Manageddisclosure/chatpicker',async()=>{
  await show('managed');assert.equal(seen('workspace.resources.managed').length,0);await enter(page.locator('summary').filter({hasText:'Managed resources'}));await last('workspace.resources.managed');await expect(page.getByLabel('Resources for chat')).toHaveValue('chat-a');
  await page.getByLabel('Resources for chat').selectOption('chat-b');const call=await last('workspace.resources.managed',2);assert.deepEqual(call.args,{workspaceId:'wa',sessionId:'chat-b',limit:25});await expect(page.getByRole('region',{name:'Local publishing'})).toContainText('Literal chat B');
 });
 await record('workspace.managed-resources',1,'Refresh/lateowner',async()=>{
  await show('managed');mode='hold-managed';await enter(page.locator('summary').filter({hasText:'Managed resources'}));await last('workspace.resources.managed');await expect(page.getByText('Reading resource owners…')).toBeVisible();
  mode='';await page.getByLabel('Resources for chat').selectOption('chat-b');await last('workspace.resources.managed',2);await expect(page.getByRole('region',{name:'Local publishing'})).toContainText('Literal chat B');
  const old=held.shift();json(old.res,ok(managed(old.call.args)));await page.evaluate(()=>window.quiesce());await expect(page.getByRole('region',{name:'Local publishing'})).not.toContainText('Literal chat A');
  await enter(page.getByRole('button',{name:'Refresh managed resources'}));const call=await last('workspace.resources.managed',3);assert.equal(call.args.sessionId,'chat-b');
 });
 await record('workspace.managed-resources',2,'Publishing and operation independentcursors',async()=>{
  await show('managed');await enter(page.locator('summary').filter({hasText:'Managed resources'}));await last('workspace.resources.managed');await enter(page.getByRole('button',{name:'More publishing resources'}));await last('workspace.resources.managed',2);await enter(page.getByRole('button',{name:'More recorded operations'}));const call=await last('workspace.resources.managed',3);
  assert.deepEqual(call.args,{workspaceId:'wa',sessionId:'chat-a',limit:25,publishingBefore:['preview','cursor-one'],operationsBefore:'operation-cursor'});await enter(page.getByRole('button',{name:'Refresh managed resources'}));assert.deepEqual((await last('workspace.resources.managed',4)).args,{workspaceId:'wa',sessionId:'chat-a',limit:25});
 });
 await record('workspace.managed-resources',3,'Previewhref/retainedPIDnothealth',async()=>{
  await show('managed');await enter(page.locator('summary').filter({hasText:'Managed resources'}));await last('workspace.resources.managed');await expect(page.getByRole('link',{name:'Open local preview'})).toHaveAttribute('href','http://127.0.0.1:12345/literal/');await expect(page.getByRole('region',{name:'Recorded processes and kernels'})).toContainText('PID 4321');await expect(page.getByText(/not a new process health check/)).toBeVisible();await expect(page.getByRole('button',{name:/stop|cancel/i})).toHaveCount(0);
 });
 await record('workspace.managed-resources',4,'Taskstorage/environmentchild',async()=>{
  await show('managed');await enter(page.locator('summary').filter({hasText:'Managed resources'}));await last('workspace.environments.read');await expect(page.getByRole('region',{name:'Task storage'})).toContainText('/literal/retained/storage');await expect(page.getByRole('button',{name:'Create task storage'})).toHaveCount(0);await enter(page.getByRole('button',{name:'Refresh task storage'}));assert.deepEqual((await last('workspace.resources.read')).args,{workspaceId:'wa',sessionId:'chat-a',offset:0,limit:25});assert.ok(calls.every(call=>['workspace.resources.managed','workspace.environments.read','workspace.resources.read'].includes(call.action)));
 });
 await record('workspace.readiness',0,'Partial-complete-unknownsetupreceipt',async()=>{
  const value=base();value.workspaces[0].setup=setup;await show('readiness',value);await expect(page.getByRole('region',{name:'Workspace readiness'})).toContainText('Successful work is retained');await expect(page.getByText('AGENTS.md: created')).toBeVisible();await expect(page.getByText(/abcdef01/)).toBeVisible();
  await delta([{path:['workspaces'],value:[{...workspace,setup:{...setup,status:'ready',revision:3}}]}]);await expect(page.getByText('Ready to work',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Retry unfinished setup'})).toHaveCount(0);
  await delta([{path:['workspaces'],value:[{...workspace,setup:{...setup,status:'outcome_unknown',revision:4}}]}]);await expect(page.getByRole('button',{name:'Retry unfinished setup'})).toHaveCount(0);assert.equal(calls.length,0);
 });
 await record('workspace.readiness',1,'Inspectretainedimports',async()=>{
  const value=base();value.workspaces[0].setup=setup;await show('readiness',value);await enter(page.getByRole('button',{name:'Inspect retained imports'}));assert.deepEqual((await last('workspace.setup.reconcile')).args,{workspaceId:'wa'});await expect(page.getByRole('button',{name:'Retry unfinished setup'})).toBeDisabled();await release(ok({...setup,revision:3,inspectionStatus:'complete'}));assert.equal(seen('workspace.setup.retry').length,0);
  await enter(page.getByRole('button',{name:'Retry unfinished setup'}));assert.deepEqual((await last('workspace.setup.retry')).args,{workspaceId:'wa',expectedRevision:3});await release({accepted:false,status:409,error:'Literal setup held'},409);await expect(page.getByRole('alert')).toHaveText('Literal setup held');
 });
 await record('workspace.readiness',2,'Retryunfinishedsetup pending/refused/unknown',async()=>{
  const value=base();value.workspaces[0].setup=setup;await show('readiness',value);const retry=page.getByRole('button',{name:'Retry unfinished setup'}),inspect=page.getByRole('button',{name:'Inspect retained imports'});
  await enter(retry);await last('workspace.setup.retry');await expect(retry).toBeDisabled();
  // The original literal HTTP request remains pending throughout both returns.
  for(const alternate of [
   {id:'wa',path:'/literal/workspace-a',name:'Literal workspace A',available:true},
   {...workspace,setup:{...setup,id:'setup-b'}},
  ]){
   await delta([{path:['workspaces'],value:[alternate]}]);
   if(alternate.setup)await expect(retry).toBeEnabled();else await expect(page.getByRole('region',{name:'Workspace readiness'})).toHaveCount(0);
   await delta([{path:['workspaces'],value:[{...workspace,setup}]}]);await expect(retry).toBeDisabled();await expect(inspect).toBeDisabled();
   await expect(page.getByRole('status').filter({hasText:'The original setup retry is awaiting a response'})).toBeVisible();
   await retry.evaluate(node=>node.click());assert.equal(seen('workspace.setup.retry').length,1);assert.equal(seen('workspace.setup.reconcile').length,0);
  }
  await release({accepted:false,error:'Literal retry outcome unconfirmed'},503);await expect(retry).toBeDisabled();await expect(inspect).toBeEnabled();
  await expect(page.getByRole('status').filter({hasText:'Inspect retained imports and confirm the original setup'})).toBeVisible();
  await delta([{path:['workspaces'],value:[{id:'wa',path:'/literal/workspace-a',name:'Literal workspace A',available:true}]}]);await expect(page.getByRole('region',{name:'Workspace readiness'})).toHaveCount(0);
  await delta([{path:['workspaces'],value:[{...workspace,setup}]}]);await expect(retry).toBeDisabled();
  await delta([{path:['workspaces'],value:[{...workspace,setup:{...setup,id:'setup-b'}}]}]);await expect(retry).toBeEnabled();
  await delta([{path:['workspaces'],value:[{...workspace,setup}]}]);await expect(retry).toBeDisabled();assert.equal(seen('workspace.setup.retry').length,1,'same-mounted projection changes do not repeat original retry');
  await enter(inspect);await last('workspace.setup.reconcile');await release(ok({...setup,revision:3,inspectionStatus:'pending'}));await expect(page.getByRole('alert')).toContainText('Inspection is not confirmed');await expect(retry).toBeDisabled();assert.equal(seen('workspace.setup.retry').length,1);
  await enter(inspect);await last('workspace.setup.reconcile',2);await release(ok({...setup,revision:4,inspectionStatus:'complete'}));await expect(retry).toBeEnabled();
 });
 await record('workspace.awareness',1,'Ownfolder/peeradvisory',async()=>{
  const value=base();value.fixtureContext={awareness:awareness(),writeIntent:own};await show('awareness',value);await enter(page.locator('summary').filter({hasText:'Your execution folder'}));await expect(page.getByText('/literal/workspace-a',{exact:true})).toBeVisible();await expect(page.getByText('Uses a different execution folder · Declared files overlap')).toBeVisible();await expect(page.getByText(/do not lock files or prevent overwrites/)).toBeVisible();await enter(page.locator('[data-active-peer] summary'));await expect(page.getByText('/literal/peer',{exact:true})).toBeVisible();assert.equal(calls.length,0);
 });
 await record('workspace.awareness',2,'Previous-More/full/Close',async()=>{
  const value=base();value.fixtureContext={awareness:awareness(),writeIntent:own};await show('awareness',value);await enter(page.getByRole('button',{name:'More active chats'}));assert.deepEqual((await last('coordination.awareness')).args,{sessionId:'chat-a',offset:1});await expect(page.getByRole('button',{name:'More active chats'})).toBeDisabled();await release(ok(awareness([peer('peer-b')],null)));
  await expect(page.locator('[data-active-peer="peer-b"]')).toBeVisible();await enter(page.getByRole('button',{name:'View full declaration'}));assert.deepEqual((await last('coordination.intent.read')).args,{sessionId:'peer-b'});await expect(page.getByRole('article',{name:'Shared file declaration'})).toContainText('/literal/peer/full-file.txt');await enter(page.getByRole('button',{name:'Close declaration'}));await expect(page.getByRole('article',{name:'Shared file declaration'})).toHaveCount(0);
  await enter(page.getByRole('button',{name:'Previous active chats'}));assert.deepEqual((await last('coordination.awareness',2)).args,{sessionId:'chat-a',offset:0});await release(ok(awareness()));await expect(page.locator('[data-active-peer="peer-a"]')).toBeVisible();
 });
 await record('workspace.awareness',3,'Missingscope-deniedread',async()=>{
  const value=base();value.fixtureContext={awareness:awareness(),writeIntent:null};await show('awareness',value);await expect(page.getByRole('button',{name:'View full declaration'})).toHaveCount(0);assert.equal(calls.length,0);
  await delta([{path:['fixtureContext','writeIntent'],value:own}]);mode='deny-read';await enter(page.getByRole('button',{name:'View full declaration'}));await last('coordination.intent.read');await expect(page.getByRole('alert')).toHaveText('Literal scope denied');await expect(page.getByRole('article',{name:'Shared file declaration'})).toHaveCount(0);assert.equal(calls.length,1);
 });
 // One bounded narrow geometry check per owned workspace consumer, no appearance matrix.
 for(const scene of ['config','resources','managed','readiness','awareness']){
  if(only&&only!=='workspace.'+scene)continue;
  const next=base(scene==='config'?'providers':null);next.workspaces[0].setup=setup;next.fixtureContext={awareness:awareness(),writeIntent:own};
  await show(scene,next);await page.setViewportSize({width:320,height:900});
  if(scene==='managed'){await enter(page.locator('summary').filter({hasText:'Managed resources'}));await last('workspace.resources.managed')}
  const geometry=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));report.cases.push({id:'geometry:'+scene,status:geometry.scroll<=geometry.width?'PASS':'FAIL',geometry});assert.ok(geometry.scroll<=geometry.width,'320px document overflow: '+scene);await page.setViewportSize({width:1280,height:900});
 }
 }
 assert.deepEqual(report.network,[]);assert.deepEqual(report.errors,[]);
}catch(error){report.failure=error.stack;process.exitCode=1}
finally{
 for(const pending of held.splice(0))json(pending.res,{accepted:false,error:'Literal fixture closure, no execution'},409);
 if(page&&!page.isClosed())try{report.closure.fixtureUnmounted=await page.evaluate(async()=>{await window.quiesce();window.closeFixture();return window.fixtureClosed&&document.getElementById('fixture').children.length===0})}catch(error){report.closure.unmountError=error.message}
 await context?.close();report.closure.contextClosed=true;await browser?.close();report.closure.browserClosed=true;
 for(const stream of streams)stream.end();await new Promise(done=>server.close(done));report.closure.listenerClosed=!server.listening;report.closure.streamsRemaining=streams.size;
 if(readOnlyAudit){
  const socketResult=await new Promise(done=>{
   const socket=connect(Number(new URL(origin).port),'127.0.0.1');
   socket.setTimeout(1500);
   socket.once('connect',()=>{socket.destroy();done('UNEXPECTED_CONNECTION')});
   socket.once('error',error=>done(error.code));
   socket.once('timeout',()=>{socket.destroy();done('TIMEOUT')});
  });
  report.closure.loopbackConnectAfterClose=socketResult;
  if(socketResult!=='ECONNREFUSED'||!report.closure.fixtureUnmounted||report.closure.streamsRemaining)process.exitCode=1;
 }
 report.sourceHashes={};for(const name of ['workspace-configuration.jsx','configuration-scope.jsx','workspace-resource-inventory.jsx','workspace-managed-resources.jsx','workspace-chat-choices.jsx','workspace-starters.jsx','workspace-awareness.jsx'])report.sourceHashes['src/'+name]=createHash('sha256').update(await readFile('src/'+name)).digest('hex');
 await writeFile(output+'/result.json',JSON.stringify(report,null,2));console.log(JSON.stringify({cases:report.cases.map(({id,status})=>({id,status})),failure:report.failure,closure:report.closure}));
}
