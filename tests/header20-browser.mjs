// Twenty selected DERIVED-v14 header leaves, not a whole-header/AT campaign.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {chromium,expect} from '@playwright/test';
const output=resolve(process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/header20-evidence');await mkdir(output,{recursive:true});
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const files=['tests/header20-fixture.jsx','tests/header20-browser.mjs','src/work-shell.jsx','src/work-shell.css','src/use-chat-title.jsx','src/chat-title-preview.js','src/responsive-navigation.jsx','src/archive-action.js','src/archive-feedback.jsx','src/shell/runtime.jsx','src/chat-navigation.js','src/shell-panels.jsx','src/base.css','src/unified.css','src/reference.css','package-lock.json','build-inputs.lock.json'];
const hashes=Object.fromEntries(await Promise.all(files.map(async f=>[f,sha(await readFile(f))])));
const compiled=await build({entryPoints:['tests/header20-fixture.jsx'],bundle:true,write:false,format:'esm',platform:'browser',outfile:'header20.js',resolveExtensions:['.js','.jsx','.json'],loader:{'.css':'css'},plugins:[{name:'unexercised-worker-url-import',setup(bundler){bundler.onResolve({filter:/\?url$/},args=>({path:args.path,namespace:'worker-url'}));bundler.onLoad({filter:/.*/,namespace:'worker-url'},args=>({contents:'export default '+JSON.stringify('/inert-unrequested-worker/'+encodeURIComponent(args.path)),loader:'js'}))}}]});
const js=compiled.outputFiles.find(f=>f.path.endsWith('.js')).text;
const css=(compiled.outputFiles.find(f=>f.path.endsWith('.css'))?.text||'')+'\n'+(await Promise.all(['src/base.css','src/unified.css','src/reference.css','src/work-shell.css'].map(f=>readFile(f,'utf8')))).join('\n');
const report={kind:'HEADER20_REAL_COMPONENT_CONTROLLED_HTTP_DOM_AX',sourceBase:'95d4ee743076216250633646cc882fff75f0ee96',hashes,fixtureHash:sha(js),cssHash:sha(css),cases:[],requests:[],forbidden:[],pageErrors:[],consoleErrors:[],limits:['Twenty selected NOT_RUN leaves only; twelve fulfilled leaves reused separately. H33 physicalAT BLOCKED, H34 unmounted exports N/A.','Literal inert callbacks and controlled localhost HTTP metadata only, no real provider/model/naming/archive/delete/capture/grant.','Actual Chromium DOM/AX and controlled text2x, not physicalAT/speech/browser zoom/pixels/packaged appearance parity.']};
let titleMode={kind:'null'},held=new Map();
const server=createServer(async(req,res)=>{
 const url=new URL(req.url,'http://fixture');
 if(req.method==='GET'&&url.pathname==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Header finite inert cases</title><link rel="stylesheet" href="/header20.css"><div id="fixture"></div><script type="module" src="/header20.js"></script></html>');return}
 if(req.method==='GET'&&url.pathname==='/header20.js'){res.setHeader('Content-Type','text/javascript');res.end(js);return}
 if(req.method==='GET'&&url.pathname==='/header20.css'){res.setHeader('Content-Type','text/css');res.end(css);return}
 if(req.method==='GET'&&url.pathname==='/literal-header.mjs'){res.setHeader('Content-Type','text/javascript');res.end('export default ({React})=>function LiteralHeader(){return React.createElement("strong",{"aria-label":"Reviewed header replacement"},"Literal replacement Ω")}');return}
 if(req.method==='GET'&&url.pathname==='/literal-throw.mjs'){res.setHeader('Content-Type','text/javascript');res.end('export default ()=>function LiteralThrow(){throw Error("Literal reviewed render failure")}');return}
 if(req.method==='GET'&&(url.pathname.startsWith('/branding/')||url.pathname.startsWith('/instance-icon/'))){res.setHeader('Content-Type','image/svg+xml');res.end('<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22"></svg>');return}
 if(url.pathname==='/favicon.ico'){res.writeHead(204);res.end();return}
 if(req.method==='POST'&&url.pathname==='/api/actions'){
  let text='';for await(const chunk of req)text+=chunk;let body;try{body=JSON.parse(text)}catch{res.writeHead(400);res.end('{}');return}
  report.requests.push({method:req.method,path:url.pathname,body});
  if(body.action!=='session.titlePreview'){report.forbidden.push(body.action);res.writeHead(403);res.end(JSON.stringify({accepted:false,error:'Fixture forbids action'}));return}
  const finish=value=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value))};
  if(titleMode.kind==='hold'){held.set(body.args.sessionId,finish);return}
  if(titleMode.kind==='reject'){res.writeHead(403,{'Content-Type':'application/json'});res.end(JSON.stringify({accepted:false,error:'Literal metadata unavailable'}));return}
  finish({accepted:true,result:titleMode.kind==='title'?{title:'Metadata preview Ω',source:'metadata'}:null});return;
 }
 report.forbidden.push(req.method+' '+url.pathname);res.writeHead(403,{'Content-Type':'application/json'});res.end(JSON.stringify({accepted:false,error:'Fixture route refused'}));
});await new Promise(done=>server.listen(0,'127.0.0.1',done));const origin=`http://127.0.0.1:${server.address().port}`;
let browser,context,page,cdp;
const calls=()=>page.evaluate(()=>window.calls),project=()=>page.evaluate(()=>window.project());
const menu=()=>page.getByRole('group',{name:'Chat',exact:true}),chatButton=()=>page.getByRole('button',{name:'Chat',exact:true});
async function scene(options={}){const generation=await page.evaluate(o=>window.scene(o),options);await expect(page.locator('#amp-one')).toHaveAttribute('data-fixture-generation',String(generation));await expect(page.locator('#amp-one')).toBeVisible()}
async function fresh(width=1440,height=900){await page?.close();page=await context.newPage();await page.setViewportSize({width,height});page.setDefaultTimeout(5000);page.on('pageerror',e=>report.pageErrors.push(e.message));page.on('console',m=>{if(m.type()==='error')report.consoleErrors.push(m.text().slice(0,300))});cdp=await context.newCDPSession(page);await cdp.send('Accessibility.enable');await page.goto(origin);await page.waitForFunction(()=>window.fixtureReady)}
async function keysOpen(){await chatButton().focus();await page.keyboard.press('Enter');await expect(menu()).toBeVisible();await expect(menu().getByRole('button',{name:'Copy session ID',exact:true})).toBeFocused()}
async function activate(target){await target.focus();await expect(target).toBeFocused();await page.keyboard.press('Enter')}
async function ax(){const {nodes}=await cdp.send('Accessibility.getFullAXTree');return nodes.filter(n=>!n.ignored).map(n=>({role:n.role?.value,name:n.name?.value||'',...(n.value?{value:n.value.value}:{})}))}
async function check(leaf,variant,options,expected,run){if(process.env.HEADER20_LEAVES&&!process.env.HEADER20_LEAVES.split(',').includes(leaf))return;const row={leaf:'DERIVED-v14-'+leaf,id:`${leaf}.${variant}`,options,expected,status:'running',requestStart:report.requests.length};report.cases.push(row);try{row.observed=await run(row);row.status='passed'}catch(e){row.status='failed';row.error=e.message;row.failure={text:(await page.locator('body').innerText()).slice(0,7000),ax:(await ax()).slice(-60)};throw e}finally{row.producer=await project().catch(()=>({unavailable:true}));row.http=report.requests.slice(row.requestStart)}}
async function chooseMenu(label){await keysOpen();await activate(menu().getByRole('button',{name:label,exact:true}));await expect(menu()).toHaveCount(0)}
async function responseCheckpoint(sessionId,operation){
 const incoming=page.waitForResponse(response=>response.request().method()==='POST'&&new URL(response.url()).pathname==='/api/actions'&&response.request().postDataJSON()?.args?.sessionId===sessionId);
 await operation();const response=await incoming;await response.finished();
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 return {status:response.status(),body:response.request().postDataJSON(),bodyFinished:true,renderCheckpoint:'two native animation frames after consumed HTTP body'};
}
async function finiteMatrix(){
 for(const [surface,expected,current] of [['home',null,true],['workspaces','All workspaces',false],['chats','All chats',false],['workspace','Research Ω',false],['workspace-missing','Workspace',false],['chat','Header notes',false],['draft','New chat',false]])await check('H02',surface,{surface},'Positive route title/current-page and no stale remembered title',async()=>{
  await scene({view:{workSurface:surface==='workspace-missing'?'workspace':surface==='draft'?'chat':surface,workWorkspaceId:surface==='workspace-missing'?'missing':'workspace-one'},noSession:surface==='draft'});
  if(current)await expect(page.getByRole('button',{name:'Home',exact:true})).toHaveAttribute('aria-current','page');else await expect(page.getByRole('button',{name:'Home',exact:true})).not.toHaveAttribute('aria-current','page');
  const heading=page.locator('.a-work-heading strong');if(expected){await expect(heading).toHaveText(expected);await expect(heading).toHaveAttribute('aria-current','page')}else await expect(heading).toHaveCount(0);
  return {visibleTitle:expected,HomeCurrent:current,homeHasNoBreadcrumb:true};
 });
 for(const branded of [false,true])for(const expanded of [false,true])for(const target of ['brand','home'])await check('H03',`${branded}-${expanded}-${target}`,{branded,expanded,target},'Exactly one nav.home navExpandedfalse, stable accessible purpose',async()=>{
  await scene({state:branded?{instanceBranding:{name:'研究 Ω Amplifier',defaultName:'Amplifier',revision:'literal'}}:{},view:{navExpanded:expanded}});
  const button=page.getByRole('button',{name:target==='brand'?'Amplifier Home':'Home',exact:true});await expect(button).toHaveAccessibleName(target==='brand'?'Amplifier Home':'Home');await activate(button);assert.deepEqual(await calls(),[{name:'nav.home',args:{navExpanded:false},result:'recorded-inert'}]);return {count:1};
 });
 for(const width of [640,641]){await page.setViewportSize({width,height:900});for(let mask=0;mask<32;mask++){
  const [navExpanded,navPinned,panel,canvasFocused,toolbarMenuOpen]=[0,1,2,3,4].map(i=>!!(mask&(1<<i)));const narrow=width===640,open=(!narrow&&navPinned||navExpanded)&&(!narrow||!canvasFocused&&!panel&&!toolbarMenuOpen);
  await check('H05',`${width}-${mask}`,{width,navExpanded,navPinned,panel,canvasFocused,toolbarMenuOpen},'Truthful toggle name/expanded/controls; inert panel no activation; exact width-specific patch otherwise',async()=>{
   await scene({view:{navExpanded,navPinned,panel:panel?'literal-panel':null,canvasFocused,toolbarMenuOpen}});const toggle=page.locator('#navigation-toggle');await expect(toggle).toHaveAttribute('aria-label',open?'Close navigation':'Open navigation');await expect(toggle).toHaveAttribute('aria-expanded',String(open));await expect(toggle).toHaveAttribute('aria-controls','workspace-navigation');
   if(panel){assert.equal(await toggle.evaluate(n=>!!n.closest('[inert]')),true);assert.equal((await ax()).some(n=>n.name==='Open navigation'||n.name==='Close navigation'),false);assert.deepEqual(await calls(),[])}else{await activate(toggle);assert.deepEqual((await calls()).map(c=>[c.name,c.args]),[['view.update',{patch:{navExpanded:!open,...(!narrow?{navPinned:!open}:{}),toolbarMenuOpen:false}}]])}return {open,inert:panel};
  });
 }}await page.setViewportSize({width:1440,height:900});
 for(const managed of [false,true])for(const known of [false,true])for(const surface of ['chat','workspace'])await check('H06',`${managed}-${known}-${surface}`,{managed,known,surface},'Crumb iff chat+known+nonmanaged; exact workspace target',async()=>{
  await scene({noWorkspace:!known,session:{location:{kind:managed?'managed':'workspace'}},view:{workSurface:surface,workWorkspaceId:'workspace-one'}});const crumb=page.locator('.a-work-crumb');const exists=!managed&&known&&surface==='chat';await expect(crumb).toHaveCount(exists?1:0);if(exists){await activate(crumb);assert.deepEqual((await calls()).map(c=>[c.name,c.args]),[['nav.browse',{surface:'workspace',id:'workspace-one'}]])}return {crumb:exists};
 });
 for(const title of ['Saved ordinary','',('長い題名 Ω🙂 ').repeat(60)])await check('H07',title.length>100?'long':title?'saved':'empty',{title},'Correct h1/title/current ID and fallback',async()=>{
  await scene({session:{id:'title-current',title}});const heading=page.getByRole('heading',{level:1});await expect(heading).toHaveText(title||'New chat');await expect(heading).toHaveAttribute('title',title||'New chat');await expect(heading).toHaveAttribute('data-session-id','title-current');assert.ok((await ax()).some(n=>n.role==='heading'&&n.name.replace(/\s+/g,' ').trim()===(title||'New chat').replace(/\s+/g,' ').trim()));return {fullTitleLength:(title||'New chat').length};
 });
 for(const external of [false,true])for(const managed of [false,true])await check('H11',`${external}-${managed}`,{external,managed},'Exact external/native menu composition and Access route',async()=>{
  await scene({session:{externalAgent:external?'literal-agent':null,location:{kind:managed?'managed':'workspace'}}});await keysOpen();const names=await menu().getByRole('button').allTextContents();assert.equal(names.includes('Share or save'),!external);assert.equal(names.includes('Advanced'),!external);assert.equal(names.includes('Access & approvals'),external);assert.equal(await page.getByRole('button',{name:'Browser & computer',exact:true}).count(),0);
  for(const label of ['Rename','Pin','Chat info','Help & diagnostics','Archive'])assert.ok(names.includes(label));if(external){await activate(menu().getByRole('button',{name:'Access & approvals',exact:true}));await expect(menu()).toHaveCount(0);assert.deepEqual((await calls()).map(c=>[c.name,c.args]),[['open',{panel:'chat-write-files'}]])}return {names};
 });
 const kinds=[['root',{sessionKind:'root'},true],['root-parent',{sessionKind:'root',nativeParentId:'parent'},true],['worker',{sessionKind:'worker'},false],['internal',{sessionKind:'internal'},false],['legacy-parent',{sessionKind:undefined,nativeParentId:'parent'},false],['legacy-root',{sessionKind:undefined,nativeParentId:null},true],['fork',{sessionKind:undefined,nativeParentId:'parent',forkTranscript:[{}]},true],['edit-origin',{sessionKind:undefined,nativeParentId:'parent',editOrigin:{id:'prior'}},true],['worker-fork',{sessionKind:'worker',forkTranscript:[{}]},false],['internal-fork',{sessionKind:'internal',forkTranscript:[{}]},false]];
 for(const managed of [false,true])for(const [name,patch,top] of kinds)await check('H12',`${managed}-${name}`,{managed,kind:name},'Delete gated only managed+top-level; unrelated routes retained',async()=>{
  await scene({session:{...patch,location:{kind:managed?'managed':'workspace'}}});await keysOpen();await expect(menu().getByRole('button',{name:'Delete',exact:true})).toHaveCount(managed&&top?1:0);for(const label of ['Rename','Pin','Chat info','Help & diagnostics','Archive'])await expect(menu().getByRole('button',{name:label,exact:true})).toBeVisible();return {deleteVisible:managed&&top};
 });
}
async function routesAndKeyboard(){
 for(const [label,panel] of [['Rename','chat-rename'],['Share or save','chat-share'],['Chat info','session-details'],['Help & diagnostics','chat-help'],['Advanced','chat-advanced']])await check('H19',panel,{label,panel},'One exact review destination open, menu closed, no effect commit',async()=>{await scene();await chooseMenu(label);assert.deepEqual((await calls()).map(c=>[c.name,c.args]),[['open',{panel}]]);return {panel,count:1}});
 for(const pinned of [false,true])await check('H20',String(pinned),{pinned},'Inverse pin currentID only; refusal keeps selection/private draft',async()=>{const originalPins=pinned?['other','header-chat']:['other'];await scene({state:{pinnedSessionIds:originalPins}});await chooseMenu(pinned?'Unpin':'Pin');assert.deepEqual((await calls()).map(c=>[c.name,c.args]),[['session.pin',{id:'header-chat',pinned:!pinned}]]);await expect(page.getByRole('alert')).toContainText('refused pin');assert.equal((await project()).state.selectedSessionId,'header-chat');assert.deepEqual((await project()).state.pinnedSessionIds,originalPins);await expect(page.getByLabel('Literal private draft',{exact:true})).toHaveValue('Literal private draft Ω');await keysOpen();await expect(menu().getByRole('button',{name:pinned?'Unpin':'Pin',exact:true})).toBeVisible();return {refused:true,otherPinsRetained:true}});
 await check('H25','delete-review',{managedRoot:true},'Delete opens review ONLY once, zero delete command',async()=>{await scene({session:{location:{kind:'managed'}},openDialog:true});await chooseMenu('Delete');await expect(page.getByRole('dialog',{name:'Literal review'})).toBeVisible();assert.deepEqual((await calls()).map(c=>[c.name,c.args]),[['open',{panel:'delete-session'}]]);assert.equal((await calls()).some(c=>c.name==='session.delete'||c.name==='storage.delete'),false);await page.keyboard.press('Escape');return {deleteCommits:0}});
 for(const width of [1440,320])for(const mode of ['escape','outside-pointer','blur','choose-child','reopen'])await check('H14',`${width}-${mode}`,{width,mode},'Native close and meaningful trigger/outside focus retained; exact callback once',async()=>{
  await page.setViewportSize({width,height:900});await scene();await keysOpen();const outside=page.locator('#outside-action');
  if(mode==='escape'){await page.keyboard.press('Escape');await expect(chatButton()).toBeFocused()}
  if(mode==='outside-pointer'){await outside.click();await expect(outside).toBeFocused()}
  if(mode==='blur'){await outside.focus();await expect(outside).toBeFocused()}
  if(mode==='choose-child'){await activate(menu().getByRole('button',{name:'Rename',exact:true}));await expect(chatButton()).toBeFocused();assert.equal((await calls()).length,1)}
  if(mode==='reopen'){await page.keyboard.press('Escape');await keysOpen();await page.keyboard.press('Escape');await expect(chatButton()).toBeFocused()}
  await expect(menu()).toHaveCount(0);return {mode,focus:await page.evaluate(()=>document.activeElement.id||document.activeElement.getAttribute('aria-label'))};
 });
 for(const width of [1440,320])await check('H26',`modal-inert-${width}`,{width,panel:'literal-review'},'Header excluded from native Tab/AX while real modal owns input; Escape restores header reachability',async()=>{
  await page.setViewportSize({width,height:900});await scene({openDialog:true});await chooseMenu('Rename');const dialog=page.getByRole('dialog',{name:'Literal review'});await expect(dialog).toBeVisible();await expect(page.locator('[data-part="header"]')).toHaveAttribute('inert','');assert.equal((await ax()).some(n=>n.name==='Home'||n.name==='Chat'||n.name==='Amplifier Home'),false);
  const tab=[];for(let i=0;i<6;i++){await page.keyboard.press('Tab');const inside=await dialog.evaluate(n=>n.contains(document.activeElement));assert.equal(inside,true);tab.push(inside)}await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);await expect(page.locator('[data-part="header"]')).not.toHaveAttribute('inert','');await expect(chatButton()).toBeFocused();await page.keyboard.press('Tab');assert.ok(await page.evaluate(()=>!!document.activeElement.closest('[data-part="header"]')));return {tab,restored:true};
 });
 await page.setViewportSize({width:1440,height:900});
 for(const type of ['native','external','no-chat'])await check('H28-retired-shortcut',type,{type},'Retired header shortcut is absent; Computers lives beside the composer, tested separately',async()=>{await scene({noSession:type==='no-chat',session:{externalAgent:type==='external'?'literal-agent':null}});await expect(page.getByRole('button',{name:'Browser & computer',exact:true})).toHaveCount(0);assert.deepEqual(await calls(),[]);return {count:0,oldPositiveJourney:'retired'};});
 for(const canvasOpen of [false,true])await check('H30',`no-chat-header-${canvasOpen}`,{canvasOpen,mount:'WorkHeader'},'No selected chat means CanvasToggle is not mounted by header',async()=>{await scene({noSession:true,state:{canvas:{open:canvasOpen}}});await expect(page.locator('#canvas-toggle')).toHaveCount(0);assert.deepEqual(await calls(),[]);return {headerToggleMounted:false};});
 for(const canvasOpen of [false,true])for(const selected of [false,true])for(const layout of ['work','balanced'])await check('H30',`${canvasOpen}-${selected}-${layout}`,{canvasOpen,selected,layout,mount:selected?'WorkHeader':'realCanvasToggle-direct'},'Canvas state semantics/disabled explanation and exact open callback',async()=>{await scene({canvasOnly:!selected,noSession:!selected,layout,state:{selectedSessionId:selected?'header-chat':null,canvas:{open:canvasOpen}}});const button=page.locator('#canvas-toggle'),shown=selected&&canvasOpen;await expect(button).toHaveAccessibleName(shown?'Hide canvas':'Open canvas');await expect(button).toHaveAttribute('aria-expanded',String(shown));await expect(button).toHaveAttribute('aria-pressed',String(shown));await expect(button).toHaveAttribute('aria-controls','workspace-canvas');if(!selected){await expect(button).toBeDisabled();await expect(button).toHaveAttribute('title','Send a message to start a chat before opening Canvas');assert.deepEqual(await calls(),[])}else{await activate(button);assert.deepEqual((await calls()).map(c=>[c.name,c.args]),[['canvas.visibility',{open:!canvasOpen}]])}return {shown,disabled:!selected};});
}
async function titleCases(){
 for(const source of ['manual','generated'])for(const field of ['titleSource','nativeNameSource'])await check('H08',`${field}-${source}`,{field,source},'Manual/generated placeholders excluded from metadata preview',async()=>{const n=report.requests.length;await scene({session:{title:'Conversation ABCD1234',[field]:source}});await expect(page.getByRole('heading',{level:1})).toHaveText('Conversation ABCD1234');assert.equal(report.requests.length,n);return {metadataRequests:0};});
 let i=0;for(const kind of ['title','null','reject'])for(const createdAt of [1700000000,null])await check('H08',`${kind}-${createdAt?'date':'no-date'}`,{kind,createdAt},'Consumed exact metadata HTTP result plus render checkpoint; exact locale date fallback, no rename/model request',async()=>{
  titleMode={kind};const id='preview-'+(++i);
  const settled=await responseCheckpoint(id,()=>scene({session:{id,title:'Conversation ABCD1234',createdAt}}));
  assert.deepEqual(settled.body,{action:'session.titlePreview',args:{sessionId:id}});
  const fallback=await page.evaluate(at=>at?'Untitled chat · '+new Date(at*1000).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'Untitled chat',createdAt);
  const heading=page.getByRole('heading',{level:1});await expect(heading).toHaveText(kind==='title'?'Metadata preview Ω':fallback);
  assert.equal(report.requests.filter(r=>r.body.args.sessionId===id).length,1);return {display:await heading.innerText(),metadataRequests:1,settled,fallback};
 });
 for(const direction of ['old-A-while-B','old-B-after-A-return'])for(const outcome of ['success','error'])await check('H09',`${direction}-${outcome}`,{direction,outcome},'Old success/error wrong key cannot overwrite current; matching cached A result can finish current A',async()=>{
  titleMode={kind:'hold'};held=new Map();const suffix=direction+'-'+outcome,a='held-A-'+suffix,b='held-B-'+suffix;
  await scene({session:{id:a,title:'Conversation AAAAAAAA'}});await expect.poll(()=>held.has(a)).toBe(true);
  await page.evaluate(b=>window.patch({session:{id:b,title:'Conversation BBBBBBBB',workspace:'/inert/workspace'}}),b);await expect.poll(()=>held.has(b)).toBe(true);
  const rejected={accepted:false,error:'Literal stale metadata rejected'},success={accepted:true,result:{title:'Stale title must not overwrite'}};
  const settlements=[];
  if(direction==='old-A-while-B'){
   settlements.push(await responseCheckpoint(a,async()=>held.get(a)(outcome==='success'?success:rejected)));
   await expect(page.getByRole('heading',{level:1})).toHaveAttribute('data-session-id',b);await expect(page.getByRole('heading',{level:1})).toHaveText('Untitled chat');
   settlements.push(await responseCheckpoint(b,async()=>held.get(b)({accepted:true,result:{title:'Matching current B'}})));await expect(page.getByRole('heading',{level:1})).toHaveText('Matching current B');
  }else{
   await page.evaluate(a=>window.patch({session:{id:a,title:'Conversation AAAAAAAA',workspace:'/inert/workspace'}}),a);await expect(page.getByRole('heading',{level:1})).toHaveAttribute('data-session-id',a);
   settlements.push(await responseCheckpoint(b,async()=>held.get(b)(outcome==='success'?success:rejected)));
   await expect(page.getByRole('heading',{level:1})).toHaveText('Untitled chat');
   settlements.push(await responseCheckpoint(a,async()=>held.get(a)({accepted:true,result:{title:'Matching current A'}})));await expect(page.getByRole('heading',{level:1})).toHaveText('Matching current A');
  }
  for(const id of [a,b])assert.equal(report.requests.filter(r=>r.body.args.sessionId===id).length,1);
  return {title:await page.getByRole('heading',{level:1}).innerText(),Arequests:1,Brequests:1,settlements};
 });titleMode={kind:'null'};
}
async function archiveCases(){
 for(const other of [false,true])for(const outcome of ['refused','unknown'])await check('H24',`${other}-${outcome}`,{pendingTarget:other?'other':'same',outcome},'Real header archive uses existing controller, busy truth/focus and no duplicate/false success',async()=>{
  await scene();if(other)await page.evaluate(()=>{void window.beginOtherArchive()});else await chooseMenu('Archive');
  await keysOpen();const action=menu().locator('[data-action="session.archive"]');await expect(action).toHaveAttribute('aria-disabled','true');assert.equal(await action.evaluate(n=>n.disabled),false);await expect(action).toHaveText(other?'Archive':'Saving…');if(!other)await expect(action).toHaveAttribute('aria-busy','true');
  for(let i=0;i<12&&!await action.evaluate(n=>n===document.activeElement);i++)await page.keyboard.press('Tab');
  await expect(action).toBeFocused();await page.keyboard.press('Enter');await expect(menu()).toHaveCount(0);
  await keysOpen();await menu().locator('[data-action="session.archive"]').focus();await page.keyboard.press('Enter');assert.equal((await calls()).filter(c=>c.name==='session.archive').length,1);
  await page.evaluate(outcome=>window.finishArchive(outcome),outcome);const notice=page.locator('[data-archive-notice]');await expect(notice).toContainText(outcome==='refused'?'Fixture archive refused':'Could not confirm');await expect(notice).not.toContainText('Chat archived');await expect(chatButton()).toBeFocused();assert.equal((await calls()).some(c=>c.name==='fixture.archiveNavigate'),false);await keysOpen();await expect(menu().locator('[data-action="session.archive"]')).not.toHaveAttribute('aria-disabled','true');return {requests:1,phase:(await project()).archive.notice.phase,focus:'Chat'};
 });
}
async function slotCases(){for(const slot of ['default','empty','replacement','error','render-error'])await check('H31',slot,{slot},'Real conversation.header slot default/empty/literal module/unavailable/render-error respects composition, no duplicate fallback',async()=>{await scene({slot});const crumb=page.locator('.a-work-heading');if(slot==='default')await expect(crumb).toHaveCount(1);else await expect(crumb).toHaveCount(0);if(slot==='replacement')await expect(page.getByLabel('Reviewed header replacement')).toHaveText('Literal replacement Ω');if(slot==='error')await expect(page.getByRole('alert')).toContainText('Literal header component unavailable');if(slot==='render-error')await expect(page.getByRole('alert')).toContainText('This component could not render. Literal reviewed render failure');await expect(page.getByRole('button',{name:'Home',exact:true})).toBeVisible();await activate(page.locator('#navigation-toggle'));await activate(page.getByRole('button',{name:'Home',exact:true}));assert.equal((await calls()).filter(c=>c.name==='nav.home').length,1);assert.equal((await calls()).filter(c=>c.name==='view.update').length,1);return {fallbackCount:slot==='default'?1:0};});}
async function firstMenuText(){
 const options={productionRoot:true,session:{title:('長いタイトル Ω🙂 ').repeat(30),location:{kind:'managed'}}};
 await fresh(320,600);await scene(options);assert.equal(await menu().count(),0);
 const titleFont=await page.getByRole('heading',{level:1}).evaluate(n=>parseFloat(getComputedStyle(n).fontSize));
 await keysOpen();const baseline=await menu().getByRole('button').evaluateAll(nodes=>nodes.map(n=>({name:n.textContent.trim(),font:parseFloat(getComputedStyle(n).fontSize)})));await page.keyboard.press('Escape');
 await fresh(320,600);await scene(options);assert.equal(await menu().count(),0);
 // Resolved treatment targets future controls explicitly: not assumed inheritance.
 await page.addStyleTag({content:`#amp-one .a-work-menu-items>button{font-size:28px!important;line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}#amp-one .a-work-heading>strong{font-size:${titleFont*2}px!important;line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}`});
 await check('H32','first-menu-320-text2x',{width:320,height:600,baseline,firstMenuMountAfterTreatment:true},'New menu labels measured2x, full AX names, real vertical scroll/reachability and no horizontal navigation loss',async row=>{
  await keysOpen();const targets=menu().getByRole('button'),measured=await targets.evaluateAll(nodes=>nodes.map(n=>({name:n.textContent.trim(),font:parseFloat(getComputedStyle(n).fontSize)})));assert.deepEqual(measured.map(n=>n.name),baseline.map(n=>n.name));for(let i=0;i<measured.length;i++)assert.ok(measured[i].font>=baseline[i].font*1.99);
  const measuredTitle=await page.getByRole('heading',{level:1}).evaluate(n=>parseFloat(getComputedStyle(n).fontSize));assert.ok(measuredTitle>=titleFont*1.99);
  const walks=[];row.textMeasurements={baseline,measured,titleFont:{baseline:titleFont,treated:measuredTitle}};row.focusGeometry=walks;
  for(let i=0;i<await targets.count();i++){
   const target=targets.nth(i);await expect(target).toBeFocused();
   const info=await target.evaluate(n=>{const b=n.getBoundingClientRect();let p=n.parentElement,owner=null;while(p){if(p.scrollHeight>p.clientHeight+1&&/(auto|scroll)/.test(getComputedStyle(p).overflowY)){owner={className:p.className,scrollTop:p.scrollTop,height:p.clientHeight,total:p.scrollHeight};break}p=p.parentElement}const hit=document.elementFromPoint(Math.max(0,Math.min(innerWidth-1,b.x+b.width/2)),Math.max(0,Math.min(innerHeight-1,b.y+b.height/2))),home=document.querySelector('button[aria-label="Home"]').getBoundingClientRect();return {text:n.textContent.trim(),x:b.x,right:b.right,y:b.y,bottom:b.bottom,width:innerWidth,height:innerHeight,owner,hit:!!hit&&(hit===n||n.contains(hit)),documentScroll:document.scrollingElement.scrollTop,rootScroll:document.querySelector('#amp-one').scrollTop,homeY:home.y,homeBottom:home.bottom}});
   walks.push(info);assert.ok(info.x>=-1&&info.right<=info.width+1,'No horizontal target clipping');assert.ok(info.y>=-1&&info.bottom<=info.height+1,'Focused menu target must be reachable vertically');assert.ok(info.hit,'Focused menu target not clipped or covered by an ancestor');assert.ok(info.homeY>=-1&&info.homeBottom<=info.height+1,'Menu keyboard scroll must not move ordinary Home navigation out of view');if(i+1<await targets.count())await page.keyboard.press('Tab');
  }
  const tree=await ax();for(const entry of measured)assert.ok(tree.some(n=>n.role==='button'&&n.name===entry.name));assert.ok(walks.some(n=>n.owner?.className==='a-work-menu-items'&&n.owner.scrollTop>0),'Must observe real popup vertical scrolling, not document scroll');
  const overflow=await page.evaluate(()=>({document:document.documentElement.scrollWidth>innerWidth+1,root:document.querySelector('#amp-one').scrollWidth>innerWidth+1}));assert.deepEqual(overflow,{document:false,root:false});
  await page.keyboard.press('Escape');await expect(chatButton()).toBeFocused();return {measured,walks,overflow,titleFont:{baseline:titleFont,treated:measuredTitle},title:await page.getByRole('heading',{level:1}).getAttribute('title')};
 });
}
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,args:['--disable-dev-shm-usage']});context=await browser.newContext();await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():(report.forbidden.push('off-origin'),route.abort()));
 await fresh();const groups=new Set((process.env.HEADER20_GROUPS||'matrix,routes,title,archive,slot,text').split(','));
 for(const [id,run] of [['matrix',finiteMatrix],['routes',routesAndKeyboard],['title',titleCases],['archive',archiveCases],['slot',slotCases],['text',firstMenuText]])if(groups.has(id))await run();
 assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.forbidden,[]);report.status='passed';
}catch(error){report.status='failed';report.error=error.message;throw error}
finally{
 for(const finish of held.values())try{finish({accepted:false,error:'Fixture closing'})}catch{}
 report.cleanup=[];for(const [name,close,present] of [['context',()=>context.close(),!!context],['browser',()=>browser.close(),!!browser],['server',()=>new Promise((done,reject)=>server.close(e=>e?reject(e):done())),true]]){const item={name,attempted:present,closed:false};report.cleanup.push(item);if(present)try{await close();item.closed=true}catch(e){item.error=e.message}}
 if(report.cleanup.some(c=>c.attempted&&!c.closed))report.status='failed';await writeFile(resolve(output,'result.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({output,status:report.status,cases:report.cases.length,passed:report.cases.filter(c=>c.status==='passed').length,failed:report.cases.filter(c=>c.status==='failed').map(c=>c.id),cleanup:report.cleanup}));
 if(report.cleanup.some(c=>c.attempted&&!c.closed))throw Error('Fixture cleanup failed');
}
