// NEXT-01/NEXT-06 only. Real styled Settings shell + Chromium DOM/AX;
// literal in-memory refusal/metadata producer, never a live Amplifier host.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {chromium,expect} from '@playwright/test';
const output=resolve(process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/next0106-settings');
await mkdir(output,{recursive:true});
const sourceCommit='ae086b66557668f1516b6d97343d71e91b811c94';
const cssPaths=['src/base.css','src/unified.css','src/reference.css','src/settings-experience.css','src/settings-mobile.css'];
const sourcePaths=['src/appearance-settings.jsx','src/appearance-preferences.js','src/appearance-catalog.js','src/diagnostics.jsx','src/settings-experience.jsx','src/settings-layout.jsx','src/settings-ui.jsx','src/settings-navigation.js','src/settings-mobile.js',...cssPaths,'package-lock.json','build-inputs.lock.json','tests/next01-next06-settings-browser.mjs'];
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const sourceHashes=Object.fromEntries(await Promise.all([...new Set(sourcePaths)].map(async path=>[path,hash(await readFile(path))])));
const compiled=await build({stdin:{resolveDir:process.cwd(),loader:'jsx',contents:`
 import React from 'react';import {createRoot} from 'react-dom/client';
 import {SettingsExperience} from './src/settings-experience.jsx';
 import {AppearanceSettings} from './src/appearance-settings.jsx';
 import {DiagnosticsSettings} from './src/diagnostics.jsx';
 import {SettingsPageContext} from './src/settings-ui.jsx';
 import {settingsBaseNavigation} from './src/settings-mobile.js';
 const root=createRoot(document.getElementById('fixture'));
 const namespace='amplifier.appearance.v2:'+'d'.repeat(32);
 const theme={id:'reference',source:'builtin',name:'Reference',fingerprint:'e'.repeat(64),css:'',available:true};
 const defaults={appearanceId:'reference',scheme:'light',density:'comfortable',interfaceDetail:'standard',executionDetail:'standard',decorations:false,layout:'balanced'};
 let count=0;window.calls=[];window.forbidden=[];
 const record=(name,args,meta,disposition)=>{const row={name,args:structuredClone(args||{}),meta:structuredClone(meta||{}),disposition};window.calls.push(row);return row};
 function Scene({kind,options}){
  const [state,setState]=React.useState(()=>({client:{hostInstanceId:'next0106-'+count},setup:{providers:[]},settings:{},attention:{items:[]},sessions:[],workspaces:[],
   view:{...settingsBaseNavigation(kind==='appearance'?'appearance':'diagnostics'),settingsCanvas:false},
   diagnostics:{config:{enabled:false,providerRequests:false,streams:[],destinations:[],retentionDays:30,maxRecords:1000},streams:[],local:{records:1,storageError:false},destinations:[],results:{}},
   appearance:{namespace,generation:'next0106',activeScope:'client',writeScope:'client',theme,effective:{...defaults,...options.initial},local:{revision:1,storageVersion:1,values:{...defaults,...options.initial}},shared:{revision:1,values:defaults}}}));
  const [outside,setOutside]=React.useState('next01 outside draft');
  const [draft,setDraft]=React.useState({entry:null,name:'Reference',css:'',description:'',dirty:false});
  const dispatch=async(name,args={},meta={})=>{
   if(name==='view.update'){record(name,args,meta,'inert-view-only');setState(current=>({...current,view:{...current.view,...args.patch}}));return {accepted:true}}
   if(name==='theme.list'){record(name,args,meta,'literal-library-read');return {accepted:true,result:{items:[theme],errors:[],directory:'/inert/no-disk-access'}}}
   if(name==='theme.read'&&args.id==='reference'){record(name,args,meta,'literal-reference-read');return {accepted:true,result:theme}}
   record(name,args,meta,'refused-default');window.forbidden.push(name);return {accepted:false,error:'NEXT fixture refuses '+name};
  };
  const update=async(field,value,target)=>{
   if(field==='interfaceDetail'){
    const row=record('appearance.preferences.update',{field,value,target},{},'in-memory-interface-confirmation');
    const revision=state.appearance.local.revision+1;
    setState(current=>({...current,appearance:{...current.appearance,effective:{...current.appearance.effective,[field]:value},local:{...current.appearance.local,revision,values:{...current.appearance.local.values,[field]:value}}}}));
    return {accepted:true,result:{namespace,generation:'next0106',revision,storageVersion:1}};
   }
   if(field==='executionDetail'){
    record('appearance.preferences.update',{field,value,target},{},'deferred-work-refusal');
    return new Promise(done=>window.settleWork=()=>done({accepted:false,status:403,error:'NEXT-01 fixture refused Work detail. Review this row or use Retry.'}));
   }
   record('appearance.preferences.update',{field,value,target},{},'refused-unplanned');window.forbidden.push(field);return {accepted:false,error:'Unplanned fixture update'};
  };
  window.project=()=>({calls:window.calls,forbidden:window.forbidden,view:state.view,preferences:state.appearance.effective,local:state.appearance.local,outside,diagnosticsDraft:state.view.diagnosticsDraft||{},metadata:state.diagnostics.local});
  window.metadata=local=>setState(current=>({...current,diagnostics:{...current.diagnostics,local}}));
  const appearance=<><label htmlFor="next01-outside">Fixture outside draft</label><input id="next01-outside" value={outside} onChange={e=>setOutside(e.target.value)}/><AppearanceSettings state={state} act={dispatch} onPreferenceChange={update} onPreferenceSelect={async(...args)=>{record('appearance.preferences.select',args,{},'refused');window.forbidden.push('profile-select');return {accepted:false}}} editor={{draft,setDraft,compareAndSetDraft:()=>false}}/></>;
  return <div id="amp-one" data-theme-scheme="light" data-appearance-composition="reference" data-interface-detail={state.appearance.effective.interfaceDetail} data-execution-detail={state.appearance.effective.executionDetail} data-density="comfortable">
   {kind==='appearance'?<div className="a-overlay a-settings-overlay a-settings-redesign-overlay"><section className="a-dialog wide"><header className="a-dialog-head"><h2>Settings</h2></header><SettingsExperience state={state} act={dispatch} dispatch={dispatch} open appearance={appearance}/></section></div>:
    <SettingsPageContext.Provider value="diagnostics"><DiagnosticsSettings state={state} act={dispatch}/></SettingsPageContext.Provider>}
  </div>;
 }
 window.scene=(kind,options={})=>{window.calls=[];window.forbidden=[];window.settleWork=null;count++;root.render(<Scene key={count} kind={kind} options={options}/>)};
 window.fixtureReady=true;
 `},bundle:true,write:false,format:'iife',platform:'browser',outfile:'next0106.js',resolveExtensions:['.js','.jsx','.json'],loader:{'.css':'css'}});
const js=compiled.outputFiles.find(file=>file.path.endsWith('.js')).text;
const componentCss=compiled.outputFiles.find(file=>file.path.endsWith('.css'))?.text||'';
// The same source layers used for the Settings shell. No style edit or visual skin.
const css=componentCss+'\n'+(await Promise.all(cssPaths.map(path=>readFile(path,'utf8')))).join('\n');
const report={kind:'NEXT01_NEXT06_STYLED_DOM_AX_INERT_FIXTURE',oracleRevision:3,sourceCommit,sourceHashes,fixtureHash:hash(js),cssHash:hash(css),cases:[],pageErrors:[],networkRefusals:[],limits:[
 'Private loopback only; literal Reference/light profile. No actual8467/19443 request, host mutation, preference persistence, provider or paid effect.',
 'Chromium accessibility tree and DOM/keyboard observations, not native screen-reader speech, physical-device, pixel or complete Settings acceptance.',
 'NEXT06 reuses existing U04 source/storage-error behavior; adds only singular/unavailable/zero DOM+AX/focus transition, not capture/index/forwarding.',
 'Each of four independent Appearance scenes has one explicit work-detail refusal and one interface-detail fixture confirmation, zero automatic retry. No scope selection or Global preference write.'
]};
const server=createServer((req,res)=>{
 if(req.method==='GET'&&req.url==='/next0106.js'){res.setHeader('Content-Type','text/javascript');res.end(js)}
 else if(req.method==='GET'&&req.url==='/next0106.css'){res.setHeader('Content-Type','text/css');res.end(css)}
 else if(req.method==='GET'&&req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>NEXT01 NEXT06 inert fixture</title><link rel="stylesheet" href="/next0106.css"></head><body><div id="fixture"></div><script src="/next0106.js"></script></body></html>')}
 else if(req.url==='/favicon.ico'){res.writeHead(204);res.end()}
 else{report.networkRefusals.push({method:req.method,path:req.url});res.writeHead(403);res.end('Fixture refuses route')}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));const origin=`http://127.0.0.1:${server.address().port}`;
let browser,context,page,cdp;
async function ax(){
 const tree=await cdp.send('Accessibility.getFullAXTree'),map=new Map(tree.nodes.map(n=>[n.nodeId,n]));
 // React's adjacent strings can remain separate StaticText nodes. Reconstruct
 // paragraph text from its actual AX descendants, not an assumed merged name.
 const content=node=>!node?'':node.role?.value==='StaticText'||!node.childIds?.length?node.name?.value||'':node.childIds.map(id=>content(map.get(id))).join('');
 return tree.nodes.filter(n=>!n.ignored).map(n=>({role:n.role?.value,name:n.name?.value||'',...(n.value?{value:n.value.value}:{}),...(['paragraph','status','alert'].includes(n.role?.value)?{text:content(n)}:{}),...(n.properties?.some(p=>p.name==='live')?{live:n.properties.find(p=>p.name==='live').value.value}:{} )}));
}
async function snapshot(label){
 const tree=await ax();return {label,focus:await page.evaluate(()=>({tag:document.activeElement?.tagName,id:document.activeElement?.id||'',name:document.activeElement?.getAttribute('aria-label')||'',value:document.activeElement?.value||'',insideAdvanced:!!document.activeElement?.closest('.a-appearance-more')})),ax:tree.filter(n=>n.role==='status'||n.role==='alert'||n.role==='DisclosureTriangle'&&n.name.startsWith('Advanced')||n.name==='Work detail'||n.name==='Interface detail'||n.name==='Read records'||n.name==='Retry'||/Indexed:|fixture refused|Needs attention|storage needs attention/.test(n.text||n.name)),projection:await page.evaluate(()=>window.project())};
}
async function reachByTab(anchor,target){
 // Only the known starting anchor may be focused programmatically. In
 // particular, tabIndex=-1 on the target must not be masked by target.focus().
 await anchor.focus();await expect(anchor).toBeFocused();
 const steps=[];
 for(let i=0;i<70;i++){
  await page.keyboard.press('Tab');
  steps.push(await page.evaluate(()=>({tag:document.activeElement.tagName,id:document.activeElement.id,name:document.activeElement.getAttribute('aria-label')||''})));
  if(await target.evaluate(node=>node===document.activeElement)){await expect(target).toBeFocused();return steps}
  if(await anchor.evaluate(node=>node===document.activeElement))break;
 }
 throw Object.assign(Error('Native Tab did not arrive at the requested select'),{code:'NEXT01_TAB_UNREACHABLE',steps});
}
async function choose(anchor,locator,value){
 const steps=await reachByTab(anchor,locator);
 await expect(locator).toBeFocused();await page.keyboard.press(value==='minimal'?'Home':'End');await page.keyboard.press('Enter');await expect(locator).toHaveValue(value);
 return steps;
}
async function targetAX(locator){
 const handle=await locator.elementHandle();
 try{
  // ask the inspected DOM node's own browser accessibility identity, not a
  // filtered list that would quietly omit an incorrectly named control.
  const marker='next01-oracle-target';
  await handle.evaluate((node,marker)=>node.setAttribute('data-next01-oracle',marker),marker);
  const document=await cdp.send('DOM.getDocument',{depth:0});
  const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:document.root.nodeId,selector:`[data-next01-oracle="${marker}"]`});
  const {node}=await cdp.send('DOM.describeNode',{nodeId});
  const {nodes}=await cdp.send('Accessibility.getPartialAXTree',{backendNodeId:node.backendNodeId,fetchRelatives:false});
  return nodes.find(entry=>entry.backendDOMNodeId===node.backendNodeId);
 }finally{await handle?.evaluate(node=>node.removeAttribute('data-next01-oracle'));await handle?.dispose()}
}
async function named(locator,expected){
 const node=await targetAX(locator),name=node?.name?.value;
 if(node?.ignored||typeof name!=='string'||(typeof expected==='string'?name!==expected:!expected.test(name)))
  throw Object.assign(Error(`Unexpected accessible name: ${JSON.stringify(name)}`),{code:'NEXT01_ACCESSIBLE_NAME',actual:name});
 return {role:node.role?.value,name};
}
async function controlledNegative(locator,attribute,value,oracle,code){
 const before=await locator.getAttribute(attribute),calls=await page.evaluate(()=>structuredClone(window.calls));
 let rejected;
 try{
  await locator.evaluate((node,{attribute,value})=>node.setAttribute(attribute,value),{attribute,value});
  try{await oracle()}catch(error){if(error.code!==code)throw error;rejected={code:error.code,message:error.message,...(error.steps?{steps:error.steps}:{}),...(error.actual?{actual:error.actual}:{})}}
  assert.ok(rejected,'Controlled negative mutation must be rejected by the same oracle');
 }finally{
  await locator.evaluate((node,{attribute,before})=>before===null?node.removeAttribute(attribute):node.setAttribute(attribute,before),{attribute,before});
 }
 assert.deepEqual(await page.evaluate(()=>window.calls),calls,'Oracle controls may not dispatch preferences or other producer commands');
 return {kind:'CONTROLLED_FIXTURE_DOM_MUTATION_NOT_PRODUCT_DEFECT',attribute,value,rejected,restored:await locator.getAttribute(attribute)===before};
}
async function namedAdvanced(summary,status){
 // Recorded Chromium AX names are "Advanced" when idle and "Advanced "
 // with a live descendant. Status text is exposed separately, not appended
 // to the native disclosure name. Normalize whitespace, never allow suffixes.
 const expectedByStatus={'':'Advanced','Saving…':'Advanced','Needs attention':'Advanced'};
 assert.ok(Object.hasOwn(expectedByStatus,status),'An enumerated Advanced state is required');
 const node=await targetAX(summary),name=node?.name?.value;
 const normalizedName=typeof name==='string'?name.replace(/\s+/g,' ').trim():null,expectedName=expectedByStatus[status];
 if(node?.ignored||normalizedName!==expectedName)
  throw Object.assign(Error(`Unexpected accessible name: ${JSON.stringify(name)}`),{code:'NEXT01_ACCESSIBLE_NAME',actual:name});
 await expect(summary.locator('[role="status"]')).toHaveText(status);
 return {role:node.role?.value,name,normalizedName,expectedName,status:await summary.locator('[role="status"]').innerText()};
}
async function activate(locator){await locator.focus();await expect(locator).toBeFocused();await page.keyboard.press('Enter')}
async function navigate(section,width){
 if(width<960){await activate(page.getByRole('button',{name:'Back to Settings',exact:true}));await expect(page.locator('.a-settings-experience')).toHaveAttribute('data-settings-index','true')}
 await activate(page.locator(`[data-settings-section="${section}"]`));
 await expect(page.locator('.a-settings-experience')).toHaveAttribute('data-settings-page',section);
}
async function excludedAdvanced(summary){
 await expect(page.locator('.a-appearance-more')).not.toHaveAttribute('open','');
 await expect(page.getByRole('combobox',{name:'Work detail',exact:true})).toHaveCount(0);
 assert.equal((await ax()).some(n=>n.role==='combobox'&&n.name==='Work detail'),false);
 const document=await cdp.send('DOM.getDocument',{depth:0});
 const details=await cdp.send('DOM.querySelector',{nodeId:document.root.nodeId,selector:'.a-appearance-more'});
 const descendants=await cdp.send('DOM.querySelectorAll',{nodeId:details.nodeId,selector:'input,select,button,textarea,a[href],:scope details > summary'});
 const backendIds=new Set();
 for(const nodeId of descendants.nodeIds){const {node}=await cdp.send('DOM.describeNode',{nodeId});backendIds.add(node.backendNodeId)}
 const tree=await cdp.send('Accessibility.getFullAXTree');
 const exposed=tree.nodes.filter(n=>!n.ignored&&backendIds.has(n.backendDOMNodeId));
 assert.deepEqual(exposed.map(n=>({role:n.role?.value,name:n.name?.value})),[],'Every supplementary native control must leave AX when Advanced is closed');
 await summary.focus();
 await summary.evaluate(node=>window.next01ClosedSummary=node);
 const tabs=[];
 for(let i=0;i<70;i++){
  await page.keyboard.press('Tab');const at=await page.evaluate(()=>({tag:document.activeElement.tagName,id:document.activeElement.id,inside:!!document.activeElement.closest('.a-appearance-more'),summary:document.activeElement===window.next01ClosedSummary}));
  assert.ok(!at.inside||at.summary,'Collapsed Advanced content must not receive Tab');tabs.push(at);
  if(at.summary)return {tabs,completeFocusCycle:true,hiddenNativeControls:backendIds.size,exposedAXControls:0};
 }
 assert.fail('Native Tab did not complete a bounded focus cycle');
}
async function recoveryByTab(summary){
 await namedAdvanced(summary,'Needs attention');
 await activate(summary);await expect(page.locator('.a-appearance-more')).toHaveAttribute('open','');
 const retry=page.locator('[data-feedback-for="executionDetail"] button');await expect(retry).toBeVisible();await named(retry,'Retry');
 const walk=[];await summary.focus();
 for(let i=0;i<20;i++){await page.keyboard.press('Tab');walk.push(await page.evaluate(()=>({tag:document.activeElement.tagName,id:document.activeElement.id,name:document.activeElement.getAttribute('aria-label')||document.activeElement.textContent?.trim()||''})));if(await retry.evaluate(n=>n===document.activeElement))return walk}
 assert.fail('Supported Retry was not keyboard reachable after reopening');
}
async function check(id,options,run){const row={id,options,expected:options.expected,status:'running',snapshots:[]};report.cases.push(row);try{await run(row);row.status='passed'}catch(error){row.status='failed';row.error=error.message;try{row.failureSnapshot=await snapshot('failure')}catch{}throw error}finally{row.producer=await page.evaluate(()=>window.project?.()||{unavailable:true}).catch(()=>({unavailable:true}))}}
async function freshPage(width){
 await page?.close();
 page=await context.newPage();await page.setViewportSize({width,height:1000});page.setDefaultTimeout(8000);page.on('pageerror',error=>report.pageErrors.push(error.message));
 cdp=await context.newCDPSession(page);await cdp.send('Accessibility.enable');await page.goto(origin);await page.waitForFunction(()=>window.fixtureReady);
}
try{
 browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),args:['--disable-dev-shm-usage']});
 context=await browser.newContext({viewport:{width:1440,height:1000}});
 await context.route('**/*',async route=>{if(new URL(route.request().url()).origin===origin)return route.continue();report.networkRefusals.push({method:route.request().method(),path:'external-origin'});return route.abort()});
 for(const width of [1440,390]){
  for(const [interfaceDetail,executionDetail] of [['minimal','detailed'],['detailed','minimal']]){
   await freshPage(width);
   await check(`NEXT-01.${interfaceDetail}-${executionDetail}.${width}`,{width,interfaceDetail,executionDetail,scenarioIds:['settings.appearance::lod-density-layout','settings.appearance::keyboard-accessibility'],controlIds:['control.appearance-settings.3d051d48a918.1','control.appearance-settings.7229205005aa.1','control.appearance-settings.876ed5a39213.1'],expected:'One explicit delayed refusal; row+live summary discoverable, independent detail values, collapsed content excluded, outside focus stable, keyboard recovery and no implicit second save'},async row=>{
    // Start the inverse pair so keyboard selection must produce both chosen values.
    await page.evaluate(initial=>window.scene('appearance',{initial}),{interfaceDetail:executionDetail,executionDetail:interfaceDetail});
    const summary=page.locator('.a-appearance-more > summary'),advanced=page.locator('.a-appearance-more');
    await expect(page.getByRole('combobox',{name:'Interface detail',exact:true})).toBeVisible();await expect(page.getByRole('radio',{name:'Reference',exact:true})).toBeChecked();
    row.negativeControls=[];
    const outside=page.getByLabel('Fixture outside draft',{exact:true}),interfaceSelect=page.getByRole('combobox',{name:'Interface detail',exact:true});
    row.negativeControls.push({target:'Interface detail',...await controlledNegative(interfaceSelect,'tabindex','-1',()=>reachByTab(outside,interfaceSelect),'NEXT01_TAB_UNREACHABLE')});
    row.interfaceTabArrival=await choose(outside,interfaceSelect,interfaceDetail);
    row.summaryNames=[await namedAdvanced(summary,'')];
    row.negativeControls.push({target:'Advanced',...await controlledNegative(summary,'aria-label','Unnamed section',()=>namedAdvanced(summary,''),'NEXT01_ACCESSIBLE_NAME')});
    await expect(page.locator('#amp-one')).toHaveAttribute('data-interface-detail',interfaceDetail);
    row.initialTabs=await excludedAdvanced(summary);
    await activate(summary);await expect(advanced).toHaveAttribute('open','');
    await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>!!document.activeElement.closest('.a-appearance-more')),true,'Opened Advanced exposes a keyboard descendant');
    const workSelect=page.getByRole('combobox',{name:'Work detail',exact:true});
    row.negativeControls.push({target:'Work detail',...await controlledNegative(workSelect,'tabindex','-1',()=>reachByTab(summary,workSelect),'NEXT01_TAB_UNREACHABLE')});
    row.workTabArrival=await choose(summary,workSelect,executionDetail);
    await expect(summary).toContainText('Saving…');await expect(page.getByRole('combobox',{name:'Work detail',exact:true})).toBeDisabled();
    row.summaryNames.push(await namedAdvanced(summary,'Saving…'));
    const pendingSnapshot=await snapshot('pending');assert.ok(pendingSnapshot.ax.some(n=>n.role==='status'&&n.live==='polite'&&n.text.includes('Saving…')));row.snapshots.push(pendingSnapshot);
    // Explicit collapse while pending; settlement may reveal failure, never seize focus.
    await activate(summary);await expect(advanced).not.toHaveAttribute('open','');
    await outside.focus();await outside.fill('outside kept '+width+' '+interfaceDetail);await expect(outside).toBeFocused();
    await page.evaluate(()=>window.settleWork());
    const error=page.locator('[data-feedback-for="executionDetail"] [role="status"]');
    await expect(error).toBeVisible();await expect(error).toHaveText('NEXT-01 fixture refused Work detail. Review this row or use Retry.');
    await expect(summary.locator('[role="status"]')).toHaveText('Needs attention');
    row.summaryNames.push(await namedAdvanced(summary,'Needs attention'));
    row.negativeControls.push({target:'Advanced failure suffix',...await controlledNegative(summary,'aria-label','Advanced Saved',()=>namedAdvanced(summary,'Needs attention'),'NEXT01_ACCESSIBLE_NAME')});
    await namedAdvanced(summary,'Needs attention');
    const retry=page.locator('[data-feedback-for="executionDetail"] button');row.retryName=await named(retry,'Retry');
    row.negativeControls.push({target:'Retry',...await controlledNegative(retry,'aria-label','Save',()=>named(retry,'Retry'),'NEXT01_ACCESSIBLE_NAME')});
    await named(retry,'Retry');
    const liveTree=await ax();assert.ok(liveTree.some(n=>n.role==='status'&&n.live==='polite'&&n.text.includes('Needs attention')),'Summary implicit status role must be polite live in actual AX');
    await expect(outside).toBeFocused();await expect(outside).toHaveValue('outside kept '+width+' '+interfaceDetail);
    await expect(page.getByRole('combobox',{name:'Interface detail',exact:true})).toHaveValue(interfaceDetail);await expect(page.getByRole('combobox',{name:'Work detail',exact:true})).toHaveValue(executionDetail);
    const failed=await snapshot('refused-visible');assert.ok(failed.ax.some(n=>n.name.includes('fixture refused Work detail')));assert.ok(failed.ax.some(n=>n.role==='status'&&n.live==='polite'&&n.text.includes('Needs attention')));row.snapshots.push(failed);
    assert.doesNotMatch(await page.locator('.a-appearance-settings').innerText(),/Saved to|Library entry updated|preference.*saved/i);
    await activate(summary);row.failedCollapsedTabs=await excludedAdvanced(summary);await expect(summary).toContainText('Needs attention');row.snapshots.push(await snapshot('explicit-collapse'));
    await navigate('privacy',width);await expect(page.locator('.a-appearance-settings')).toBeHidden();
    await navigate('appearance',width);await expect(summary).toBeVisible();await expect(summary).toContainText('Needs attention');
    // Current shell's explicit new root visit collapses details. No forced-open oracle.
    row.returnOpen=await advanced.evaluate(n=>n.open);assert.equal(row.returnOpen,false);row.returnCollapsedTabs=await excludedAdvanced(summary);
    row.recoveryTabWalk=await recoveryByTab(summary);await expect(error).toBeVisible();row.snapshots.push(await snapshot('keyboard-recovery-after-return'));
    const projection=await page.evaluate(()=>window.project()),updates=projection.calls.filter(c=>c.name==='appearance.preferences.update');
    assert.deepEqual(updates.map(c=>[c.args.field,c.args.value,c.args.target.scope,c.disposition]),[['interfaceDetail',interfaceDetail,'client','in-memory-interface-confirmation'],['executionDetail',executionDetail,'client','deferred-work-refusal']]);
    assert.equal(updates[1].args.target.expectedRevision,2);assert.equal(projection.preferences.interfaceDetail,interfaceDetail);assert.equal(projection.preferences.executionDetail,interfaceDetail,'Refused work detail never becomes saved fixture preference');assert.deepEqual(projection.forbidden,[]);
   });
  }
  await freshPage(width);
  await check(`NEXT-06.singular-unavailable-zero.${width}`,{width,metadata:[{records:1,storageError:false},{records:null,storageError:true},{records:0,storageError:false}],scenarioIds:['settings.diagnostics::keyboard-accessibility','settings.diagnostics::empty-loading-negative'],controlIds:['control.diagnostics.0be1d53d3ba8.1'],expected:'Indexed1 record → unavailable+alert → known0; Read records focus/draft preserved and no diagnostic action'},async row=>{
   await page.evaluate(()=>window.scene('diagnostics'));
   const caption=page.locator('p.a-caption').filter({hasText:'Indexed:'}),read=page.getByRole('button',{name:'Read records',exact:true});
   await expect(caption).toContainText('Indexed: 1 record.');await expect(caption).not.toContainText('1 records');
   const initialDraft=(await page.evaluate(()=>window.project())).diagnosticsDraft;
   const stream=page.getByLabel('Stream filter',{exact:true}),session=page.getByLabel('Session ID (optional)',{exact:true});
   await stream.focus();await stream.fill('next06-inert-stream');await page.keyboard.press('Tab');await expect(session).toBeFocused();await session.fill('next06-inert-session');await page.keyboard.press('Tab');await expect(read).toBeFocused();
   await read.evaluate(n=>window.next06ReadNode=n);
   let tree=await ax();assert.ok(tree.some(n=>(n.text||n.name).includes('Indexed: 1 record.')));assert.equal(tree.some(n=>(n.text||n.name).includes('Indexed: 1 records')),false);row.snapshots.push(await snapshot('singular-one'));
   await page.evaluate(()=>window.metadata({records:null,storageError:true}));await expect(caption).toContainText('Indexed: unavailable.');await expect(caption).not.toContainText('Indexed: 0');await expect(page.getByRole('alert')).toHaveText('Local diagnostic storage needs attention. Conversations can continue.');await expect(read).toBeFocused();
   tree=await ax();assert.ok(tree.some(n=>(n.text||n.name).includes('Indexed: unavailable.')));assert.equal(tree.some(n=>(n.text||n.name).includes('Indexed: 0')),false);assert.ok(tree.some(n=>n.role==='alert'));assert.equal(await read.evaluate(n=>n===window.next06ReadNode),true);row.snapshots.push(await snapshot('unavailable-not-zero'));
   await page.evaluate(()=>window.metadata({records:0,storageError:false}));await expect(caption).toContainText('Indexed: 0 records.');await expect(page.getByRole('alert')).toHaveCount(0);await expect(read).toBeFocused();
   tree=await ax();assert.ok(tree.some(n=>(n.text||n.name).includes('Indexed: 0 records.')));assert.equal(tree.some(n=>(n.text||n.name).includes('Indexed: unavailable.')),false);assert.equal(await read.evaluate(n=>n===window.next06ReadNode),true);
   await expect(stream).toHaveValue('next06-inert-stream');await expect(session).toHaveValue('next06-inert-session');row.snapshots.push(await snapshot('known-zero'));
   const projection=await page.evaluate(()=>window.project());assert.deepEqual(projection.diagnosticsDraft,{...initialDraft,stream:'next06-inert-stream',sessionId:'next06-inert-session'});assert.ok(projection.calls.every(c=>c.name==='view.update'));assert.deepEqual(projection.forbidden,[]);
  });
 }
 assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.networkRefusals,[]);report.status='passed';
}catch(error){report.status='failed';report.error=error.message;throw error}
finally{
 // One cleanup failure must not skip independent browser/server release.
 report.cleanup=[];
 for(const [resource,close,present] of [['context',()=>context.close(),!!context],['browser',()=>browser.close(),!!browser],['server',()=>new Promise((done,reject)=>server.close(error=>error?reject(error):done())),true]]){
  const item={resource,attempted:present,closed:false};report.cleanup.push(item);
  if(present)try{await close();item.closed=true}catch(error){item.error=error.message}
  report[resource+'Closed']=item.closed;
 }
 const cleanupFailed=report.cleanup.some(item=>item.attempted&&!item.closed);
 if(cleanupFailed){report.status='failed';report.cleanupError='At least one independent cleanup failed';}
 await writeFile(resolve(output,'result.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({output,status:report.status,passed:report.cases.filter(c=>c.status==='passed').length,failed:report.cases.filter(c=>c.status==='failed').length,pageErrors:report.pageErrors,networkRefusals:report.networkRefusals,contextClosed:report.contextClosed,browserClosed:report.browserClosed,serverClosed:report.serverClosed}));
 if(cleanupFailed)throw Error(report.cleanupError);
}
