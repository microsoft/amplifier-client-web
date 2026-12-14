// Compiled production client, real Chromium input, synthetic loopback-only host.
// Verifies Canvas file identity and duplicate-basename disambiguation across wide Tabs,
// narrow Tabs, Compact/Auto modes, pointer hover & keyboard focus tooltips, Open Documents
// path display/search, direct active-file visibility with Details collapsed, and pathless controls.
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
const out=process.env.AMPLIFIER_TEST_ARTIFACTS;
const expect=baseExpect.configure({timeout:5000});
assert.ok(out,'Set AMPLIFIER_TEST_ARTIFACTS to an owned results directory');
if(process.argv.includes('--build'))execFileSync('npm',['run','build'],{stdio:'inherit'});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const sha=async file=>hash(await readFile(join(root,file)));
const built=JSON.parse(await readFile(join(dist,'build.json')));
assert.deepEqual(built,buildIdentity(root));

const launchOptions={
 headless:true,
 ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),
 args:['--disable-dev-shm-usage','--disable-gpu',...(process.env.CHROMIUM_SINGLE_PROCESS==='1'?['--single-process','--no-zygote','--no-sandbox']:[])]
};

const wid='file-identity-work',sid='file-identity-chat';
const workspace={id:wid,name:'web-repo',path:'/synthetic/web-repo',available:true};
const renderer='builtin.canvas.markdown';

const artifacts=[
 {
  id:'drafts-summary',
  title:'Quarterly Platform Architecture Summary (Working Draft)',
  kind:'markdown',
  path:workspace.path+'/drafts/summary.md',
  content:'# Working Draft Summary\n\nDraft architecture notes.\n'
 },
 {
  id:'archive-summary',
  title:'Quarterly Platform Architecture Summary (Archived Copy)',
  kind:'markdown',
  path:workspace.path+'/archive/summary.md',
  content:'# Archived Summary\n\nArchived architecture notes.\n'
 },
 {
  id:'notes-review',
  title:'Comprehensive Security and Architecture Review Notes for Production Release',
  kind:'markdown',
  path:workspace.path+'/notes/review.md',
  content:'# Security Review Notes\n\nProduction release review.\n'
 },
 {
  id:'scratchpad',
  title:'Scratchpad Notes Without Backing File',
  kind:'markdown',
  content:'# Scratchpad Body\n\nPathless artifact content.\n'
 },
];
const byId=id=>artifacts.find(item=>item.id===id);
const makeRow=item=>({
 id:item.id,title:item.title,kind:item.kind,
 ...(item.path?{path:item.path}:{}),
 sessionId:sid,workspaceId:wid,revision:1,open:true,tabOpen:true
});
const makeView=item=>({
 viewId:'primary',resourceId:item.id,resourceRevision:hash(item.content),generation:1,
 renderer,choices:[{id:renderer,label:'Standard viewer'}],available:true,
 versions:[{version:1}],latestVersion:1,runningVersion:1,selectedVersion:null,view:{}
});

const report={
 built,
 source:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),
 launchOptions:{headless:launchOptions.headless,executablePath:launchOptions.executablePath||null,args:launchOptions.args},
 hashes:Object.fromEntries(await Promise.all([
  'dist/index.html','src/canvas-navigation.js','src/canvas-library.jsx','src/shell-panels.jsx','src/canvas-experience.css',
  'tests/canvas-file-identity-browser.mjs'
 ].map(async file=>[file,await sha(file)]))),
 cases:[],errors:[],unexpected:[],offOrigin:[],cleanup:{}
};

let state,shell,fixture,browser;
const json=(res,data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data))};
const update=patch=>{state={...state,...patch,revision:state.revision+1};return state.revision};
const quiet=new Set(['appearance.client.report','shell.report','theme.list','attention.read',
 'canvas.views.status','canvas.views.command','configuration.defaults','providers.list','externalAgents.list','computers.list']);

const seed=(initialId='notes-review',canvasWidth=1120)=>({
 revision:1,
 settings:{workspace:workspace.path,suggestedMessages:false},
 runtime:{available:true},
 selectedSessionId:sid,selectedWorkspaceId:wid,
 sessions:[{id:sid,title:'File identity chat',workspace:workspace.path,workspaceId:wid,sessionKind:'root',status:'idle',historyManaged:true,historyLoaded:true,messages:[]}],
 workspaces:[workspace],
 canvas:{...makeRow(byId(initialId)),content:byId(initialId).content,view:{}},
 canvasWorkspace:{views:[makeView(byId(initialId))]},
 canvasArtifacts:artifacts.map(makeRow),
 view:{setupJourney:'done',workSurface:'chat',navPinned:false,navExpanded:false,draft:'',canvasWidth,canvasDraft:{}}
});

async function handle(req,res){
 const url=new URL(req.url,'http://127.0.0.1'),pathname=url.pathname;
 if(!pathname.startsWith('/api/'))return false;
 let raw='';for await(const chunk of req)raw+=chunk;
 const body=raw?JSON.parse(raw):null;
 const adapted=shell.response({url:()=>url.href,postDataJSON:()=>body});
 if(adapted!==undefined){json(res,adapted);return true}
 if(pathname==='/api/conversation/navigation'&&req.method==='GET'&&body===null){
  json(res,{revision:hash(''),source:'saved',turns:[],totalMessages:0});return true;
 }
 if(pathname==='/api/state'&&req.method==='GET'){json(res,shell.state());return true}
 if(pathname==='/api/actions'&&req.method==='GET'){json(res,[]);return true}
 if(pathname==='/api/view'&&req.method==='POST'){json(res,{accepted:true});return true}
 if(pathname==='/api/actions'&&req.method==='POST'){
  const {action,args}=body;
  const reply=value=>json(res,{accepted:true,result:value,state:shell.state()});
  if(action==='view.update'){update({view:{...state.view,...args.patch}});reply();return true}
  if(action==='canvas.visibility'){update({canvas:{...state.canvas,open:args.open}});reply();return true}
  if(action==='canvas.select'){
   const item=byId(args.id);
   assert.ok(item,'Known artifact id '+args.id);
   update({
    canvas:{...makeRow(item),content:item.content,view:{}},
    canvasWorkspace:{views:[makeView(item)]},
    canvasArtifacts:state.canvasArtifacts.map(row=>row.id===item.id?{...row,tabOpen:true}:row),
    view:{...state.view,canvasDraft:{...state.view.canvasDraft,overview:false}}
   });
   reply({id:item.id});return true;
  }
  if(action==='canvas.tabClose'){
   const remaining=state.canvasArtifacts.map(row=>row.id===args.id?{...row,tabOpen:false}:row);
   const openRows=remaining.filter(row=>row.tabOpen);
   const next=openRows.at(-1)?byId(openRows.at(-1).id):null;
   update({
    canvas:next?{...makeRow(next),content:next.content,view:{}}:{placeholder:true,open:true,sessionId:sid,workspaceId:wid},
    canvasWorkspace:{views:next?[makeView(next)]:[]},
    canvasArtifacts:remaining
   });
   reply();return true;
  }
  if(quiet.has(action)){json(res,{accepted:true,result:action==='computers.list'?{sessionId:args?.sessionId||null,devices:[]}:{}});return true}
 }
 report.unexpected.push({path:pathname,method:req.method,action:body?.action});
 json(res,{accepted:false,error:'Outside synthetic fixture scope'},403);return true;
}

async function measureTabs(page){
 return page.evaluate(()=>{
  const head=document.querySelector('#workspace-canvas .a-canvas-head').getBoundingClientRect();
  const strip=document.querySelector('#workspace-canvas .a-canvas-document-tabs').getBoundingClientRect();
  const toolbar=document.querySelector('#workspace-canvas .a-canvas-artifact-toolbar').getBoundingClientRect();
  const activeFile=document.querySelector('#workspace-canvas [data-part="canvas-active-file"]');
  const detailsHidden=document.querySelector('#canvas-options')?.hidden??true;
  const tabs=[...document.querySelectorAll('#workspace-canvas .a-canvas-document-tab')].map(el=>{
   const rect=el.getBoundingClientRect();
   const titleEl=el.querySelector('.a-canvas-tab-title');
   const qualEl=el.querySelector('.a-canvas-tab-qualifier');
   const visibleInStrip=rect.width>0&&rect.right>strip.left+12&&rect.left<strip.right-12;
   return {
    id:el.dataset.artifactId,
    ariaLabel:el.getAttribute('aria-label'),
    tooltip:el.getAttribute('data-tooltip'),
    qualifier:qualEl?.textContent||'',
    width:Math.round(rect.width),
    height:Math.round(rect.height),
    titleWidth:titleEl?Math.round(titleEl.getBoundingClientRect().width):0,
    qualifierWidth:qualEl?Math.round(qualEl.getBoundingClientRect().width):0,
    visibleInStrip
   };
  });
  return {
   detailsHidden,
   headHeight:Math.round(head.height),
   stripWidth:Math.round(strip.width),
   toolbarHeight:Math.round(toolbar.height),
   activeFileText:activeFile?.textContent?.trim()||'',
   activeFileWidth:activeFile?Math.round(activeFile.getBoundingClientRect().width):0,
   visibleTabCount:tabs.filter(t=>t.visibleInStrip).length,
   tabs
  };
 });
}

async function runCase(name,{width,height=900,canvasWidth=1120,navPref='auto',initialId='notes-review',screenshot}){
 state=seed(initialId,canvasWidth);shell=createShellHttpFixture(()=>state);
 const record={name,width,height,canvasWidth,navPref};report.cases.push(record);
 const context=await browser.newContext({viewport:{width,height},colorScheme:'light',serviceWorkers:'block'});
 try{
  await context.route('**/*',route=>{
   const u=new URL(route.request().url());
   if(u.origin===fixture.origin||['data:','blob:'].includes(u.protocol))return route.continue();
   report.offOrigin.push(u.origin);return route.abort();
  });
  await context.routeWebSocket('**/*',socket=>{report.unexpected.push({socket:new URL(socket.url()).pathname});socket.close()});
  const page=await context.newPage();
  page.setDefaultTimeout(5000);
  page.on('pageerror',error=>report.errors.push(error.message));
  await page.addInitScript(installFixtureEvents);
  if(navPref)await page.addInitScript(pref=>localStorage.setItem('amplifier.canvas-navigation.v1',pref),navPref);
  await page.goto(fixture.origin,{waitUntil:'domcontentloaded'});
  const canvas=page.locator('#workspace-canvas');
  await expect(canvas).toBeVisible();
  // Details drawer remains collapsed throughout.
  await expect(page.locator('#canvas-options')).toBeHidden();

  if(navPref==='tabs'){
   await expect(canvas).toHaveAttribute('data-navigation','tabs');
   const activeFile=canvas.locator('[data-part="canvas-active-file"]');
   await expect(activeFile).toBeVisible();
   await expect(activeFile).toHaveText('notes/review.md');
   await expect(activeFile).toHaveAttribute('data-tooltip',workspace.path+'/notes/review.md');

   const draftTab=canvas.getByRole('tab',{name:'Quarterly Platform Architecture Summary (Working Draft) (drafts)',exact:true});
   const archiveTab=canvas.getByRole('tab',{name:'Quarterly Platform Architecture Summary (Archived Copy) (archive)',exact:true});
   const reviewTab=canvas.getByRole('tab',{name:'Comprehensive Security and Architecture Review Notes for Production Release',exact:true});
   const scratchTab=canvas.getByRole('tab',{name:'Scratchpad Notes Without Backing File',exact:true});
   for(const tab of [draftTab,archiveTab,reviewTab,scratchTab])await expect(tab).toBeVisible();

   // Duplicate basenames with distinct long titles get visible distinguishing qualifiers; unique & pathless do not.
   await expect(draftTab.locator('.a-canvas-tab-qualifier')).toHaveText('drafts');
   await expect(archiveTab.locator('.a-canvas-tab-qualifier')).toHaveText('archive');
   await expect(reviewTab.locator('.a-canvas-tab-qualifier')).toHaveCount(0);
   await expect(scratchTab.locator('.a-canvas-tab-qualifier')).toHaveCount(0);

   const geometry=await measureTabs(page);
   assert.equal(geometry.detailsHidden,true);
   assert.ok(geometry.headHeight<=48,'Canvas head stays compact single row: '+geometry.headHeight);
   assert.ok(geometry.visibleTabCount>=2,'Multiple tabs remain visible at '+width+'px: '+JSON.stringify(geometry));
   assert.ok(geometry.activeFileWidth>=40,'Active file identity is visibly rendered: '+JSON.stringify(geometry));
   for(const t of geometry.tabs){
    assert.ok(t.height<=40,'Tab height single row: '+JSON.stringify(t));
    assert.ok(t.titleWidth>=20,'Tab title visible: '+JSON.stringify(t));
    if(t.qualifier)assert.ok(t.qualifierWidth>=20,'Tab qualifier visible: '+JSON.stringify(t));
   }
   record.tabsGeometry=geometry;

   // Pointer hover tooltip exposes full title and workspace-relative path for file-backed tab,
   // and clean title-only tooltip for pathless negative control.
   const tooltip=page.locator('.a-tooltip');
   await reviewTab.scrollIntoViewIfNeeded();
   await reviewTab.hover();
   await expect(tooltip).toBeVisible();
   await expect(tooltip).toHaveText('Comprehensive Security and Architecture Review Notes for Production Release — notes/review.md');

   await scratchTab.scrollIntoViewIfNeeded();
   await page.mouse.move(1,1);
   await scratchTab.hover();
   await expect(tooltip).toBeVisible();
   await expect(tooltip).toHaveText('Scratchpad Notes Without Backing File');
   record.hoverTooltipsVerified=true;

   // Keyboard focus tooltip exposes path for duplicate-basename tab and wires aria-describedby.
   await page.mouse.move(1,1);
   await draftTab.scrollIntoViewIfNeeded();
   await page.waitForTimeout(50);
   await draftTab.focus();
   await expect(tooltip).toBeVisible();
   await expect(tooltip).toHaveText('Quarterly Platform Architecture Summary (Working Draft) — drafts/summary.md');
   const tabTipId=await tooltip.getAttribute('id');
   assert.ok(tabTipId,'Tooltip exposes id for aria-describedby');
   await expect(draftTab).toHaveAttribute('aria-describedby',new RegExp(`(^|\\s)${tabTipId}(\\s|$)`));
   record.focusTooltipVerified=true;

   // Switch to drafts/summary.md: active file readout updates immediately with Details still collapsed.
   await draftTab.click();
   await expect(canvas.getByText('Working Draft Summary',{exact:true})).toBeVisible();
   await expect(activeFile).toBeVisible();
   await expect(activeFile).toHaveText('drafts/summary.md');
   await expect(activeFile.locator('.a-canvas-active-file-name')).toHaveText('summary.md');
   await expect(page.locator('#canvas-options')).toBeHidden();

   // Active-file control is a real button whose ButtonTooltips fire on both hover and keyboard focus with aria-describedby.
   await page.mouse.move(1,1);
   await activeFile.hover();
   await expect(tooltip).toBeVisible();
   await expect(tooltip).toHaveText(workspace.path+'/drafts/summary.md');
   await activeFile.focus();
   await expect(tooltip).toBeVisible();
   await expect(tooltip).toHaveText(workspace.path+'/drafts/summary.md');
   const fileTipId=await tooltip.getAttribute('id');
   assert.ok(fileTipId,'Active-file tooltip exposes id for aria-describedby');
   await expect(activeFile).toHaveAttribute('aria-describedby',new RegExp(`(^|\\s)${fileTipId}(\\s|$)`));
   record.activeFileTooltipVerified=true;

   if(screenshot){
    await page.mouse.move(1,1);
    await canvas.locator('.a-canvas-head').click({position:{x:4,y:4}}).catch(()=>{});
    await page.screenshot({path:join(out,screenshot)});
    record.screenshot=screenshot;
   }

   // Switch to pathless negative control: no fake file path readout appears.
   await scratchTab.click();
   await expect(canvas.getByText('Scratchpad Body',{exact:true})).toBeVisible();
   await expect(activeFile).toHaveCount(0);
   record.pathlessNegativeControlVerified=true;

   // Open Documents dialog displays paths for all 3 file-backed docs, omits path for pathless, and searches by path.
   if(name==='wide-tabs-disambiguation'){
    const picker=canvas.getByRole('button',{name:/^Open documents, 4 open/});
    await picker.click();
    const dialog=page.getByRole('dialog',{name:'Open documents'});
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText('drafts/summary.md',{exact:true})).toBeVisible();
    await expect(dialog.getByText('archive/summary.md',{exact:true})).toBeVisible();
    await expect(dialog.getByText('notes/review.md',{exact:true})).toBeVisible();
    const scratchItem=dialog.getByRole('listitem').filter({hasText:'Scratchpad Notes Without Backing File'});
    await expect(scratchItem.locator('.a-canvas-document-path')).toHaveCount(0);

    const search=dialog.getByRole('searchbox',{name:'Find an open document'});
    await search.fill('archive/summary.md');
    await expect(dialog.getByRole('listitem')).toHaveCount(1);
    await expect(dialog.getByRole('listitem').first()).toContainText('archive/summary.md');
    const dialogShot='tabs-disambiguation-dialog.png';
    await page.screenshot({path:join(out,dialogShot)});
    record.dialogScreenshot=dialogShot;

    await dialog.getByRole('listitem').first().getByRole('button').first().click();
    await expect(dialog).toBeHidden();
    await expect(canvas.getByText('Archived Summary',{exact:true})).toBeVisible();
    await expect(activeFile).toHaveText('archive/summary.md');

    // Overview -> Outputs shows workspace-relative paths on file-backed rows and none on pathless.
    await canvas.getByRole('tab',{name:'Chat overview',exact:true}).click();
    const outputs=canvas.locator('[data-overview-section="outputs"]');
    await expect(outputs).toBeVisible();
    await expect(outputs.getByText('drafts/summary.md',{exact:true})).toBeVisible();
    await expect(outputs.getByText('archive/summary.md',{exact:true})).toBeVisible();
    await expect(outputs.getByText('notes/review.md',{exact:true})).toBeVisible();
    const savedScratch=outputs.locator('.a-saved-artifact').filter({hasText:'Scratchpad Notes Without Backing File'});
    await expect(savedScratch.locator('.a-canvas-document-path')).toHaveCount(0);
    record.overviewPathsVerified=true;
   }
  }else{
   await expect(canvas).toHaveAttribute('data-navigation','compact');
   // Direct active file identity visible without opening collapsed Details drawer.
   const activeFile=canvas.locator('[data-part="canvas-active-file"]');
   await expect(activeFile).toBeVisible();
   await expect(activeFile).toHaveText('drafts/summary.md');
   await expect(page.locator('#canvas-options')).toBeHidden();

   // Compact picker shows distinguishing qualifier for duplicate basename with long title.
   const picker=canvas.getByRole('button',{name:'Open documents, 4 open, Quarterly Platform Architecture Summary (Working Draft) (drafts)',exact:true});
   await expect(picker).toBeVisible();
   await expect(picker).toHaveAttribute('data-tooltip','Quarterly Platform Architecture Summary (Working Draft) — drafts/summary.md');
   await expect(picker.locator('.a-canvas-tab-qualifier')).toHaveText('drafts');
   await expect(canvas.getByRole('button',{name:'Close tab Quarterly Platform Architecture Summary (Working Draft) (drafts)',exact:true})).toBeVisible();

   // Hover and focus tooltip on Compact picker.
   const tooltip=page.locator('.a-tooltip');
   await picker.hover();
   await expect(tooltip).toBeVisible();
   await expect(tooltip).toHaveText('Quarterly Platform Architecture Summary (Working Draft) — drafts/summary.md');

   await picker.focus();
   await expect(tooltip).toBeVisible();
   await expect(tooltip).toHaveText('Quarterly Platform Architecture Summary (Working Draft) — drafts/summary.md');

   // Hover and focus tooltip on active-file button in Compact mode.
   await page.mouse.move(1,1);
   await activeFile.hover();
   await expect(tooltip).toBeVisible();
   await expect(tooltip).toHaveText(workspace.path+'/drafts/summary.md');
   await activeFile.focus();
   await expect(tooltip).toBeVisible();
   await expect(tooltip).toHaveText(workspace.path+'/drafts/summary.md');

   // Measure Compact chrome geometry while active file is visible (before switching to pathless).
   const activeCompactGeometry=await page.evaluate(()=>{
    const chrome=document.querySelector('#workspace-canvas .a-canvas-chrome').getBoundingClientRect();
    const head=document.querySelector('#workspace-canvas .a-canvas-head').getBoundingClientRect();
    const toolbar=document.querySelector('#workspace-canvas .a-canvas-artifact-toolbar').getBoundingClientRect();
    const fileEl=document.querySelector('#workspace-canvas [data-part="canvas-active-file"]');
    const pathEl=fileEl?.querySelector('.a-canvas-active-file-path');
    const dirEl=fileEl?.querySelector('.a-canvas-active-file-dir');
    const nameEl=fileEl?.querySelector('.a-canvas-active-file-name');
    return {
     chromeHeight:Math.round(chrome.height),
     headHeight:Math.round(head.height),
     toolbarHeight:Math.round(toolbar.height),
     sameRow:Math.abs(head.top-toolbar.top)<4,
     fileWidth:fileEl?Math.round(fileEl.getBoundingClientRect().width):0,
     dirWidth:dirEl?Math.round(dirEl.getBoundingClientRect().width):0,
     nameWidth:nameEl?Math.round(nameEl.getBoundingClientRect().width):0,
     pathFullyVisible:pathEl?pathEl.scrollWidth<=pathEl.clientWidth+1:false,
     nameFullyVisible:nameEl?nameEl.scrollWidth<=nameEl.clientWidth+1:false
    };
   });
   record.activeCompactGeometry=activeCompactGeometry;
   assert.ok(activeCompactGeometry.headHeight<=48,'Compact head stays single row: '+JSON.stringify(activeCompactGeometry));
   assert.ok(activeCompactGeometry.toolbarHeight<=48,'Compact toolbar stays single row (no 3-row wrap): '+JSON.stringify(activeCompactGeometry));
   assert.ok(activeCompactGeometry.dirWidth>=20,'Active directory prefix stays visible: '+JSON.stringify(activeCompactGeometry));
   assert.ok(activeCompactGeometry.pathFullyVisible&&activeCompactGeometry.nameFullyVisible,'Active file path stays unclipped: '+JSON.stringify(activeCompactGeometry));
   if(canvasWidth>=900){
    assert.equal(activeCompactGeometry.sameRow,true,'Wide Compact keeps head and toolbar on one row: '+JSON.stringify(activeCompactGeometry));
    assert.ok(activeCompactGeometry.chromeHeight<=52,'Wide Compact chrome stays single row: '+JSON.stringify(activeCompactGeometry));
   }

   if(screenshot){
    await page.mouse.move(1,1);
    await page.evaluate(()=>document.activeElement?.blur?.());
    await page.screenshot({path:join(out,screenshot)});
    record.screenshot=screenshot;
   }

   // Open dialog in Compact mode, search by path 'archive/summary', switch and verify both picker qualifier and active file readout update.
   await picker.click();
   const dialog=page.getByRole('dialog',{name:'Open documents'});
   await expect(dialog).toBeVisible();
   await dialog.getByRole('searchbox',{name:'Find an open document'}).fill('archive/summary');
   await expect(dialog.getByRole('listitem')).toHaveCount(1);
   await dialog.getByRole('listitem').first().getByRole('button').first().click();
   await expect(dialog).toBeHidden();
   await expect(canvas.getByText('Archived Summary',{exact:true})).toBeVisible();
   await expect(activeFile).toHaveText('archive/summary.md');
   const updatedPicker=canvas.getByRole('button',{name:'Open documents, 4 open, Quarterly Platform Architecture Summary (Archived Copy) (archive)',exact:true});
   await expect(updatedPicker).toBeVisible();
   await expect(updatedPicker.locator('.a-canvas-tab-qualifier')).toHaveText('archive');

   // Switch to pathless artifact in Compact mode: qualifier and active-file readout stay absent.
   await updatedPicker.click();
   await expect(dialog).toBeVisible();
   await dialog.getByRole('searchbox',{name:'Find an open document'}).fill('Scratchpad');
   await expect(dialog.getByRole('listitem')).toHaveCount(1);
   await dialog.getByRole('listitem').first().getByRole('button').first().click();
   await expect(dialog).toBeHidden();
   await expect(canvas.getByText('Scratchpad Body',{exact:true})).toBeVisible();
   await expect(activeFile).toHaveCount(0);
   const scratchPicker=canvas.getByRole('button',{name:'Open documents, 4 open, Scratchpad Notes Without Backing File',exact:true});
   await expect(scratchPicker).toBeVisible();
   await expect(scratchPicker.locator('.a-canvas-tab-qualifier')).toHaveCount(0);

   const compactGeometry=await page.evaluate(()=>{
    const head=document.querySelector('#workspace-canvas .a-canvas-head').getBoundingClientRect();
    const toolbar=document.querySelector('#workspace-canvas .a-canvas-artifact-toolbar').getBoundingClientRect();
    const pickerEl=document.querySelector('#workspace-canvas .a-open-documents');
    return {
     headHeight:Math.round(head.height),
     toolbarHeight:Math.round(toolbar.height),
     pickerWidth:pickerEl?Math.round(pickerEl.getBoundingClientRect().width):0
    };
   });
   record.compactGeometry=compactGeometry;
   record.compactSwitchedAndPathlessVerified=true;
  }
 }finally{
  await context.close();
  await new Promise(resolve=>setTimeout(resolve,50));
 }
}

async function runExternalDeepCollisionCase(){
 const extArtifacts=[
  {id:'ext-a',title:'Quarterly Platform Summary',kind:'markdown',path:'/external/team-a/reports/current/summary.md',content:'# Team A Summary\n\nTeam A notes.\n'},
  {id:'ext-b',title:'Quarterly Platform Summary',kind:'markdown',path:'/external/team-b/reports/current/summary.md',content:'# Team B Summary\n\nTeam B notes.\n'},
 ];
 const prevById=artifacts.slice();
 artifacts.push(...extArtifacts);
 try{
  state={
   ...seed('ext-a',460),
   canvas:{...makeRow(extArtifacts[0]),content:extArtifacts[0].content,view:{}},
   canvasWorkspace:{views:[makeView(extArtifacts[0])]},
   canvasArtifacts:extArtifacts.map(makeRow)
  };
  shell=createShellHttpFixture(()=>state);
  const record={name:'narrow-external-deep-collision',width:820,height:860,canvasWidth:460,navPref:'auto'};
  report.cases.push(record);
  const context=await browser.newContext({viewport:{width:820,height:860},colorScheme:'light',serviceWorkers:'block'});
  try{
   await context.route('**/*',route=>{
    const u=new URL(route.request().url());
    if(u.origin===fixture.origin||['data:','blob:'].includes(u.protocol))return route.continue();
    report.offOrigin.push(u.origin);return route.abort();
   });
   await context.routeWebSocket('**/*',socket=>{report.unexpected.push({socket:new URL(socket.url()).pathname});socket.close()});
   const page=await context.newPage();
   page.setDefaultTimeout(5000);
   page.on('pageerror',error=>report.errors.push(error.message));
   await page.addInitScript(installFixtureEvents);
   await page.addInitScript(pref=>localStorage.setItem('amplifier.canvas-navigation.v1',pref),'auto');
   await page.goto(fixture.origin,{waitUntil:'domcontentloaded'});
   const canvas=page.locator('#workspace-canvas');
   await expect(canvas).toHaveAttribute('data-navigation','compact');
   const activeFile=canvas.locator('[data-part="canvas-active-file"]');
   await expect(activeFile).toBeVisible();
   await expect(activeFile).toHaveText('team-a/…/current/summary.md');
   await expect(activeFile.locator('.a-canvas-active-file-name')).toHaveText('summary.md');
   await expect(activeFile).toHaveAttribute('data-tooltip','/external/team-a/reports/current/summary.md');
   const geom=await page.evaluate(()=>{
    const head=document.querySelector('#workspace-canvas .a-canvas-head').getBoundingClientRect();
    const toolbar=document.querySelector('#workspace-canvas .a-canvas-artifact-toolbar').getBoundingClientRect();
    const dirEl=document.querySelector('#workspace-canvas .a-canvas-active-file-dir');
    const nameEl=document.querySelector('#workspace-canvas .a-canvas-active-file-name');
    return {
     headHeight:Math.round(head.height),
     toolbarHeight:Math.round(toolbar.height),
     dirWidth:dirEl?Math.round(dirEl.getBoundingClientRect().width):0,
     dirText:dirEl?.textContent||'',
     nameFullyVisible:nameEl?nameEl.scrollWidth<=nameEl.clientWidth+1:false
    };
   });
   record.externalCompactGeometry=geom;
   assert.ok(geom.headHeight<=48&&geom.toolbarHeight<=48,'External deep path stays 2-row compact: '+JSON.stringify(geom));
   assert.ok(geom.dirWidth>=30,'Distinguishing directory prefix remains visibly rendered: '+JSON.stringify(geom));
   assert.ok(geom.nameFullyVisible,'External deep path preserves unclipped filename: '+JSON.stringify(geom));
   await page.mouse.move(1,1);
   await page.evaluate(()=>document.activeElement?.blur?.());
   await page.screenshot({path:join(out,'external-deep-collision.png')});
   record.screenshot='external-deep-collision.png';

   const picker=canvas.getByRole('button',{name:'Open documents, 2 open, Quarterly Platform Summary (team-a/…/current)',exact:true});
   await expect(picker).toBeVisible();
   await picker.click();
   const dialog=page.getByRole('dialog',{name:'Open documents'});
   await expect(dialog).toBeVisible();
   // Open Documents dialog displays full unambiguous paths for both deep external files.
   await expect(dialog.getByText('/external/team-a/reports/current/summary.md',{exact:true})).toBeVisible();
   await expect(dialog.getByText('/external/team-b/reports/current/summary.md',{exact:true})).toBeVisible();
   await dialog.getByRole('button',{name:/team-b/}).first().click();
   await expect(dialog).toBeHidden();
   await expect(activeFile).toHaveText('team-b/…/current/summary.md');
   record.externalDialogDisambiguated=true;
  }finally{
   await context.close();
   await new Promise(resolve=>setTimeout(resolve,50));
  }
 }finally{
  artifacts.length=0;
  artifacts.push(...prevById);
 }
}

try{
 await mkdir(out,{recursive:true});
 fixture=await startClientArtifactFixture({webDirectory:dist},{handleRequest:handle,errors:report.errors});
 browser=await chromium.launch(launchOptions);
 report.chromium=browser.version();
 report.executable=launchOptions.executablePath||chromium.executablePath();
 await runCase('wide-tabs-disambiguation',{width:1600,height:960,canvasWidth:1120,navPref:'tabs',initialId:'notes-review',screenshot:'tabs-disambiguation.png'});
 await runCase('narrow-tabs-disambiguation',{width:920,height:860,canvasWidth:560,navPref:'tabs',initialId:'notes-review',screenshot:'narrow-tabs-disambiguation.png'});
 await runCase('wide-compact-disambiguation',{width:1600,height:960,canvasWidth:1120,navPref:'compact',initialId:'drafts-summary',screenshot:'wide-compact-disambiguation.png'});
 await runCase('narrow-auto-compact-disambiguation',{width:820,height:860,canvasWidth:460,navPref:'auto',initialId:'drafts-summary',screenshot:'compact-disambiguation.png'});
 await runExternalDeepCollisionCase();
 assert.deepEqual(report.unexpected,[]);
 assert.deepEqual(report.errors,[]);
 assert.deepEqual(report.offOrigin,[]);
 report.passed=true;
}catch(error){
 report.failure=String(error);
 throw error;
}finally{
 if(browser){await browser.close();report.cleanup.browserClosed=!browser.isConnected()}
 if(fixture){
  await fixture.close();
  await assert.rejects(fetch(fixture.origin),error=>error.cause?.code==='ECONNREFUSED');
  report.cleanup.listenerAfter='ECONNREFUSED';
 }
 await mkdir(out,{recursive:true});
 await writeFile(join(out,'result.json'),JSON.stringify(report,null,2)+'\n');
}
