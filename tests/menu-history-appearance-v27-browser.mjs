// Two changed menu boundaries only. Uses the maintained production fixtures,
// exact catalog delta inputs and the same runtime CSS ordering as main.jsx.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {resolve,dirname} from 'node:path';
import {build} from 'esbuild';
import {chromium,expect as baseExpect} from '@playwright/test';
import {CLIENT,HEADER_NAMES,RUNTIME_STYLES,plannedCells,headerRepairCells} from './menu-history-appearance-v27-plan.mjs';
const expect=baseExpect.configure({timeout:3500});
const inputPath=resolve(process.argv[2]),plan=JSON.parse(await readFile(inputPath,'utf8'));
const output=resolve(process.env.MENU_HISTORY_OUTPUT||'/tmp/menu-history-v27');
const compositionOnly=process.env.MENU_HISTORY_COMPOSITION_ONLY==='1';
const headerRepair=process.env.MENU_HISTORY_HEADER_REPAIR==='1';
assert.ok(!headerRepair||!compositionOnly,'Repair requires full functional oracles, never activation-only');
const expectedCellCount=headerRepair?24:64;
await mkdir(output,{recursive:false});
const sha=value=>createHash('sha256').update(value).digest('hex');
const input=async path=>readFile(resolve(dirname(inputPath),path));
assert.equal(plan.client,CLIENT);assert.equal(plan.appearances.length,8);
const foundation=await input(plan.foundation.path);assert.equal(sha(foundation),plan.foundation.sha256);
const appearances=new Map();
for(const a of plan.appearances){const bytes=a.path?await input(a.path):Buffer.from('');assert.equal(sha(bytes),a.sha256);appearances.set(a.id,bytes.toString())}
const runtime=await Promise.all(RUNTIME_STYLES.map(async name=>({name,css:await readFile('src/'+name,'utf8')})));
const files=['src/main.jsx','src/work-shell.jsx','src/work-shell.css','src/reference.css','src/destination-history.jsx','src/destination-history.js','tests/header20-fixture.jsx','tests/history-v14-ui-fixture.jsx','tests/menu-history-appearance-v27-plan.mjs','tests/menu-history-appearance-v27-browser.mjs','package-lock.json','build-inputs.lock.json',...RUNTIME_STYLES.map(n=>'src/'+n)];
const sourceHashes=Object.fromEntries(await Promise.all([...new Set(files)].map(async path=>[path,sha(await readFile(path))])));
for(const [name,hash]of Object.entries(plan.sourceHashes||{}))assert.equal(sourceHashes[name],hash,'Pinned source differs: '+name);
const productionMain=await readFile('src/main.jsx','utf8');
assert.ok(productionMain.includes('<style>{responsiveNavigation}</style><style>{workShellCss}</style><style>{windowControlsOverlayCss}</style><style>{chatPresentationCss}</style><style>{mainRefreshCss}</style><style>{canvasExperienceCss}</style><style>{compactComposerCss}</style>'));
const bundles={};
for(const [surface,path]of [['HeaderChat','tests/header20-fixture.jsx'],['DestinationHistory','tests/history-v14-ui-fixture.jsx']]){
 const result=await build({entryPoints:[path],bundle:true,write:false,format:'esm',platform:'browser',resolveExtensions:['.mjs','.js','.jsx','.json'],loader:{'.css':'empty'},plugins:[{name:'inert-unused-worker-url',setup(b){b.onResolve({filter:/\?url$/},a=>({path:a.path,namespace:'unused-url'}));b.onLoad({filter:/.*/,namespace:'unused-url'},a=>({contents:'export default '+JSON.stringify('/inert-never-requested/'+encodeURIComponent(a.path)),loader:'js'}))}}]});
 bundles[surface]=result.outputFiles[0].text;
}
const report={kind:'SOURCE_PRODUCTION_COMPONENT_CSS_CATALOG_DELTA_NOT_PACKAGED_PARITY',mode:headerRepair?'HEADER_REPAIR_AFFECTED_24_CELLS':compositionOnly?'ACTIVATION_SUPPLEMENT_ONLY_NOT_FUNCTIONAL_RERUN':'FULL_FINITE_BOUNDARY',client:CLIENT,testCommit:process.env.MENU_HISTORY_TEST_COMMIT||'unprovided',inputSha256:sha(await readFile(inputPath)),sourceHashes,foundation:plan.foundation,catalog:plan.catalog,appearances:plan.appearances,runtimeOrder:runtime.map(r=>({name:r.name,sha256:sha(r.css)})),cells:headerRepair?headerRepairCells(plan.appearances):plannedCells(plan.appearances),requests:[],forbidden:[],pageErrors:[],contexts:[],cleanup:[],limits:['Original64affected boundary cells or explicit24Headerrepair cells only; not added to old96/160 or whole-app feature count.','Normal and controlled newly-mounted2x/fontspacing are subchecks, not physical browser zoom/AT/human/pixel acceptance.','No contrast claim: alpha, gradients, opacity, masks and artwork UNKNOWN.','Real fixtures with inert literal callbacks; no actual host/prefs/provider/nativeOS clipboard/archive/delete/model effects.','Foundation from prior95d build plus pinned production components/runtime source overlays and f5c catalog deltas. NOT a new packaged build or deployed actual pair.']};
assert.equal(report.cells.length,expectedCellCount);assert.equal(new Set(report.cells.map(c=>c.id)).size,expectedCellCount);
const save=()=>writeFile(output+'/report.json',JSON.stringify(report,null,2)+'\n');
await writeFile(output+'/planned-cells.json',JSON.stringify({plannedBeforeExecution:true,cells:report.cells},null,2)+'\n');await save();
let browser,server;
const html=surface=>'<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Finite inert menu appearance check</title><link rel="stylesheet" href="/foundation.css"><body style="margin:0">'+(surface==='HeaderChat'?'<div id="fixture"></div>':'<main id="amp-one" class="a-approachable-shell"><div id="fixture"></div></main>')+'<script type="module" src="/'+surface+'.js"></script></body></html>';
server=createServer((req,res)=>{
 const u=new URL(req.url,'http://literal.invalid');report.requests.push({method:req.method,path:u.pathname});
 if(req.method==='GET'&&['/HeaderChat','/DestinationHistory'].includes(u.pathname)){res.setHeader('content-type','text/html');res.end(html(u.pathname.slice(1)));return}
 if(req.method==='GET'&&u.pathname==='/foundation.css'){res.setHeader('content-type','text/css');res.end(foundation);return}
 if(req.method==='GET'&&bundles[u.pathname.slice(1,-3)]&&u.pathname.endsWith('.js')){res.setHeader('content-type','text/javascript');res.end(bundles[u.pathname.slice(1,-3)]);return}
 if(req.method==='GET'&&u.pathname==='/branding/icons/amplifier-icon-128.png'){res.setHeader('content-type','image/svg+xml');res.end('<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22"></svg>');return}
 if(req.method==='GET'&&u.pathname==='/favicon.ico'){res.writeHead(204);res.end();return}
 report.forbidden.push({method:req.method,path:u.pathname});res.writeHead(403);res.end('No fixture route/effect is authorized');
});await new Promise(done=>server.listen(0,'127.0.0.1',done));
const origin=`http://127.0.0.1:${server.address().port}`;
const literalLabel='界éΩ'.repeat(53)+'界';assert.equal(literalLabel.length,160);
const normalise=s=>s.replace(/\s+/g,' ').trim();
const historyExpected=Array.from({length:30},(_,index)=>{
 const i=29-index,workspace=i===2||i===3,id=(workspace?'literal-workspace-':'literal-chat-')+i;
 const label=i<4?literalLabel:'Literal chat '+i;
 const context=workspace?(i===2?'files':'work'):'Literal project '+i%2;
 return {id,kind:workspace?'workspace':'chat',label,detail:context+(i<4?' · '+id:''),key:JSON.stringify([workspace?'workspace':'chat',id])};
});
const headerOptions={productionRoot:true,session:{title:('長いタイトル Ω🙂 ').repeat(30),location:{kind:'managed'},sessionKind:'root'}};
const menuFor=(p,s)=>s==='HeaderChat'?p.getByRole('group',{name:'Chat',exact:true}):p.getByRole('menu',{name:'Recent places',exact:true});
const controlsFor=(p,s)=>s==='HeaderChat'?menuFor(p,s).getByRole('button'):menuFor(p,s).getByRole('menuitem');
const popupFor=(p,s)=>p.locator(s==='HeaderChat'?'.a-work-menu-items':'.a-destination-menu');
const triggerFor=(p,s)=>p.getByRole('button',{name:s==='HeaderChat'?'Chat':'Recent places',exact:true});
const activeKey=p=>p.evaluate(()=>document.activeElement.dataset.placeKey||document.activeElement.textContent.trim());
async function openMenu(page,surface){await triggerFor(page,surface).focus();await page.keyboard.press(surface==='HeaderChat'?'Enter':'ArrowDown');await expect(menuFor(page,surface)).toBeVisible()}
async function closeMenu(page,surface){await page.keyboard.press('Escape');await expect(menuFor(page,surface)).toHaveCount(0);await expect(triggerFor(page,surface)).toBeFocused()}
async function axNames(page,role){const cdp=await page.context().newCDPSession(page);try{const {nodes}=await cdp.send('Accessibility.getFullAXTree');return nodes.filter(n=>!n.ignored&&n.role?.value===role).map(n=>n.name?.value||'')}finally{await cdp.detach()}}
async function metrics(page,surface){return page.evaluate(surface=>{
 const menu=document.querySelector(surface==='HeaderChat'?'.a-work-menu-items':'.a-destination-menu');
 const root=document.getElementById('amp-one');
 const nodes=surface==='HeaderChat'?[...menu.querySelectorAll(':scope>button')]:[...menu.querySelectorAll('strong,small,p')];
 if(surface==='HeaderChat')nodes.push(root.querySelector('.a-work-heading>strong'));
 return nodes.map((n,i)=>{const c=getComputedStyle(n);return {index:i,tag:n.tagName,text:n.textContent.trim(),font:parseFloat(c.fontSize),line:parseFloat(c.lineHeight),letter:parseFloat(c.letterSpacing)||0,word:parseFloat(c.wordSpacing)||0,margin:parseFloat(c.marginBottom)||0}});
},surface)}
function treatmentCSS(surface,baseline){
 const rules=[];
 if(surface==='HeaderChat'){
  baseline.slice(0,-1).forEach((n,i)=>rules.push(`#amp-one .a-work-menu-items>button:nth-of-type(${i+1}){font-size:${n.font*2}px!important;line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}`));
  rules.push(`#amp-one .a-work-heading>strong{font-size:${baseline.at(-1).font*2}px!important;line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}`);
 }else{
  // Exact per-row targets from a separate normal mount, not root inheritance.
  let row=0;for(const n of baseline){
   if(n.tag==='P'){rules.push(`#amp-one .a-destination-menu>p{font-size:${n.font*2}px!important;line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important;margin-bottom:2em!important}`);continue}
   if(n.tag==='STRONG')row++;
   rules.push(`#amp-one .a-destination-menu [role=menuitem]:nth-child(${row}) ${n.tag.toLowerCase()}{font-size:${n.font*2}px!important;line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}`);
  }
 }
 return rules.join('\n');
}
function verifyTreatment(base,after){assert.equal(after.length,base.length);for(let i=0;i<base.length;i++){
 const b=base[i],a=after[i];assert.equal(a.text,b.text);assert.ok(Math.abs(a.font-b.font*2)<.15,'Every target must actually double');
 for(const [key,value]of [['line',a.font*1.5],['letter',a.font*.12],['word',a.font*.16]])assert.ok(Math.abs(a[key]-value)<.2,key+' measured mismatch');
 if(a.tag==='P')assert.ok(Math.abs(a.margin-a.font*2)<.2,'Paragraph2em spacing');
}}
async function hit(locator){const value=await locator.evaluate(n=>{
 let r=n.getBoundingClientRect(),left=Math.max(0,r.left),right=Math.min(innerWidth,r.right),top=Math.max(0,r.top),bottom=Math.min(innerHeight,r.bottom);
 for(let a=n.parentElement;a;a=a.parentElement){const c=getComputedStyle(a),b=a.getBoundingClientRect();if(/hidden|clip|auto|scroll/.test(c.overflowX)){left=Math.max(left,b.left+a.clientLeft);right=Math.min(right,b.left+a.clientLeft+a.clientWidth)}if(/hidden|clip|auto|scroll/.test(c.overflowY)){top=Math.max(top,b.top+a.clientTop);bottom=Math.min(bottom,b.top+a.clientTop+a.clientHeight)}}
 const x=(left+right)/2,y=(top+bottom)/2,h=right>left&&bottom>top?document.elementFromPoint(x,y):null;
 return {visiblePart:right>left&&bottom>top,hit:!!h&&(n===h||n.contains(h)),inert:!!n.closest('[inert],[hidden]'),focused:n===document.activeElement,box:{left:r.left,right:r.right,top:r.top,bottom:r.bottom},intersection:{left,right,top,bottom}};
});assert.ok(value.visiblePart&&value.hit&&!value.inert,'Target lacks visible unobscured hitpoint: '+JSON.stringify(value));return value}
async function geometry(page,surface){const value=await popupFor(page,surface).evaluate(n=>{const b=n.getBoundingClientRect(),r=document.getElementById('amp-one'),s=getComputedStyle(n),anchor=n.parentElement.getBoundingClientRect(),header=document.querySelector('.a-work-header').getBoundingClientRect();return {left:b.left,right:b.right,top:b.top,bottom:b.bottom,width:innerWidth,height:innerHeight,position:s.position,anchorRight:anchor.right,headerBottom:header.bottom,scrollTop:n.scrollTop,scrollLeft:n.scrollLeft,scrollHeight:n.scrollHeight,clientHeight:n.clientHeight,scrollWidth:n.scrollWidth,clientWidth:n.clientWidth,documentWidth:document.documentElement.scrollWidth,rootWidth:r.scrollWidth,rootClient:r.clientWidth,documentTop:document.scrollingElement.scrollTop,rootTop:r.scrollTop,overflowY:s.overflowY}});
 assert.ok(value.left>=-1&&value.right<=value.width+1&&value.top>=-1&&value.bottom<=value.height+1,'Popup outside viewport: '+JSON.stringify(value));
 if(headerRepair&&surface==='HeaderChat'){
  if(value.width<=760){
   assert.equal(value.position,'fixed');assert.ok(Math.abs(value.left-8)<1&&Math.abs(value.right-(value.width-8))<1,'Narrow menu owns viewport insets');
   assert.ok(Math.abs(value.top-value.headerBottom-8)<1.5,'Narrow menu follows measured header bottom');
  }else{assert.equal(value.position,'absolute');assert.ok(Math.abs(value.right-value.anchorRight)<1,'Desktop retains current Chat anchor')}
 }
 assert.ok(value.documentWidth<=value.width+1&&value.rootWidth<=value.rootClient+1,'Document/root horizontal escape');assert.ok(value.scrollWidth<=value.clientWidth+1,'Popup horizontal text loss');return value;
}
async function allTextRetrievable(page,surface){
 // Scroll only the actual menu owner. Check every Range fragment, including text
 // of the disabled current row and portions of legitimately viewport-tall rows.
 const value=await popupFor(page,surface).evaluate(owner=>{
  const original=owner.scrollTop,walker=document.createTreeWalker(owner,NodeFilter.SHOW_TEXT);let count=0,textNodes=0,moved=false;const failures=[];
  const beforeDoc=document.scrollingElement.scrollTop,beforeRoot=document.getElementById('amp-one').scrollTop;
  for(let text=walker.nextNode();text;text=walker.nextNode()){
   if(!text.textContent.trim()||text.parentElement.closest('svg,style,[hidden]'))continue;textNodes++;
   const range=document.createRange();range.selectNodeContents(text);const number=range.getClientRects().length;
   if(!number)failures.push({text:text.textContent.slice(-50),reason:'nonempty-text-with-no-measurable-fragments'});
   for(let i=0;i<number;i++){
    let f=range.getClientRects()[i];if(!f||!f.width||!f.height)continue;
    const initial=owner.getBoundingClientRect(),wanted=owner.scrollTop+f.top-initial.top-owner.clientTop-owner.clientHeight/2+f.height/2;
    owner.scrollTop=Math.max(0,Math.min(owner.scrollHeight-owner.clientHeight,wanted));if(owner.scrollTop>0)moved=true;
    f=range.getClientRects()[i];const port=owner.getBoundingClientRect();let left=Math.max(0,port.left+owner.clientLeft),right=Math.min(innerWidth,port.left+owner.clientLeft+owner.clientWidth),top=Math.max(0,port.top+owner.clientTop),bottom=Math.min(innerHeight,port.top+owner.clientTop+owner.clientHeight);
    for(let a=text.parentElement;a&&a!==owner;a=a.parentElement){const s=getComputedStyle(a),b=a.getBoundingClientRect();if(/hidden|clip|auto|scroll/.test(s.overflowX)){left=Math.max(left,b.left+a.clientLeft);right=Math.min(right,b.left+a.clientLeft+a.clientWidth)}if(/hidden|clip|auto|scroll/.test(s.overflowY)){top=Math.max(top,b.top+a.clientTop);bottom=Math.min(bottom,b.top+a.clientTop+a.clientHeight)}}
    const x=Math.max(left,Math.min(right,(f.left+f.right)/2)),y=(f.top+f.bottom)/2,h=document.elementFromPoint(x,y),target=text.parentElement.closest('button')||text.parentElement;
    if(f.left<left-1.5||f.right>right+1.5||f.top<top-1.5||f.bottom>bottom+1.5||!h||!(target===h||target.contains(h)))failures.push({text:text.textContent.slice(-50),fragment:i,rect:{left:f.left,right:f.right,top:f.top,bottom:f.bottom},clip:{left,right,top,bottom},hit:!!h&&(target===h||target.contains(h))});count++;
   }
  }
  owner.scrollTop=original;
  return {textNodes,fragments:count,scrollMoved:moved,failures:failures.slice(0,6),documentUnmoved:beforeDoc===document.scrollingElement.scrollTop,rootUnmoved:beforeRoot===document.getElementById('amp-one').scrollTop};
 });assert.ok(value.fragments>0&&value.failures.length===0,'Text fragments not retrievable: '+JSON.stringify(value));assert.ok(value.documentUnmoved&&value.rootUnmoved,'Text retrieval must scroll menu not page');return value;
}
async function wheelProbe(page,surface){
 const owner=popupFor(page,surface),before=await geometry(page,surface);
 if(before.scrollHeight<=before.clientHeight+1)return {needed:false,reason:'Content fits; no forced overflow requirement'};
 assert.match(before.overflowY,/^(auto|scroll)$/,'Overflowing menu must be user scrollable');
 await owner.evaluate(n=>n.scrollTop=0);
 const box=await owner.boundingBox();await page.mouse.move(box.x+box.width/2,box.y+Math.min(box.height-8,box.height/2));
 await page.mouse.wheel(0,Math.min(220,before.clientHeight/2));await expect.poll(()=>owner.evaluate(n=>n.scrollTop)).toBeGreaterThan(0);
 const after=await geometry(page,surface);assert.equal(after.documentTop,before.documentTop);assert.equal(after.rootTop,before.rootTop);
 await owner.evaluate((n,top)=>n.scrollTop=top,before.scrollTop);
 return {needed:true,nativeWheelMoved:after.scrollTop,owner:surface==='HeaderChat'?'a-work-menu-items':'a-destination-menu',documentUnmoved:true,rootUnmoved:true};
}
async function homeAvailable(page){const h=page.getByRole('button',{name:'Home',exact:true});const m=await hit(h);assert.ok(m.box.top>=-1&&m.box.bottom<=page.viewportSize().height+1,'Home moved out of view');return {top:m.box.top,bottom:m.box.bottom,hit:m.hit}}
async function boundaryResize(page){
 const facts=[];
 for(const width of [761,760]){
  const before=await page.evaluate(()=>document.activeElement.textContent.trim());await page.setViewportSize({width,height:900});
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done)))));
  await expect(menuFor(page,'HeaderChat')).toBeVisible();assert.equal(await page.evaluate(()=>document.activeElement.textContent.trim()),before,'Responsive transition retains focused menu item');
  facts.push({width,...await geometry(page,'HeaderChat'),home:await homeAvailable(page)});await hit(controlsFor(page,'HeaderChat').first());
 }
 return facts;
}
async function headerCheck(page){
 const controls=controlsFor(page,'HeaderChat');assert.deepEqual((await controls.allTextContents()).map(normalise),HEADER_NAMES);await expect(controls.first()).toBeFocused();
 const names=await axNames(page,'button');for(const n of HEADER_NAMES)assert.ok(names.includes(n),'Native AX missing '+n);
 const walk=[];for(let i=0;i<9;i++){await expect(controls.nth(i)).toBeFocused();const target=await hit(controls.nth(i));walk.push({name:HEADER_NAMES[i],visible:target.visiblePart,hit:target.hit,home:await homeAvailable(page)});if(i<8)await page.keyboard.press('Tab')}
 await page.keyboard.press('Shift+Tab');await expect(controls.nth(7)).toBeFocused();await page.keyboard.press('Tab');await expect(controls.nth(8)).toBeFocused();
 const scroll=await geometry(page,'HeaderChat');if(scroll.scrollHeight>scroll.clientHeight+1)assert.ok(scroll.scrollTop>0,'Keyboard must scroll real popup when tall');
 assert.deepEqual(await page.evaluate(()=>window.calls),[]);await closeMenu(page,'HeaderChat');
 await openMenu(page,'HeaderChat');await page.keyboard.press('Tab');await expect(controls.nth(1)).toBeFocused();await page.keyboard.press('Enter');await expect(menuFor(page,'HeaderChat')).toHaveCount(0);
 assert.deepEqual(await page.evaluate(()=>window.calls),[{name:'open',args:{panel:'chat-rename'},result:'review-only'}]);await expect(triggerFor(page,'HeaderChat')).toBeFocused();
 await openMenu(page,'HeaderChat');await page.keyboard.press('Enter');await expect(page.getByRole('status')).toHaveText('Session ID copied.');assert.deepEqual(await page.evaluate(()=>window.literalClipboard),['header-chat']);
 // Native Tab from the first header brand reaches nav toggle then ordinary Home.
 await page.getByRole('button',{name:'Amplifier Home',exact:true}).focus();await page.keyboard.press('Tab');await page.keyboard.press('Tab');await expect(page.getByRole('button',{name:'Home',exact:true})).toBeFocused();await page.keyboard.press('Space');
 assert.deepEqual(await page.evaluate(()=>window.calls),[{name:'open',args:{panel:'chat-rename'},result:'review-only'},{name:'nav.home',args:{navExpanded:false},result:'recorded-inert'}]);
 return {optionNames:HEADER_NAMES,walk,scroll,clipboard:'literal recorder header-chat once',callbacks:'one Rename review; one Home; no archive/delete/pin',homeHeaderAvailable:true};
}
async function historyCheck(page){
 const snapshot=await page.evaluate(()=>window.fixture.snapshot());assert.equal(snapshot.entries.length,30);assert.equal(snapshot.recent.length,30);
 const rows=controlsFor(page,'DestinationHistory');await expect(rows).toHaveCount(30);
 const names=await axNames(page,'menuitem');assert.equal(names.length,30);
 for(let i=0;i<30;i++){
  const expected=historyExpected[i],row=rows.nth(i);await expect(row).toHaveAttribute('data-place-key',expected.key);await expect(row.locator('strong')).toHaveText(expected.label);await expect(row.locator('small')).toHaveText(expected.detail);
  await expect(row).toHaveAccessibleName(normalise(expected.label+' '+expected.detail));assert.ok(names.includes(normalise(expected.label+' '+expected.detail)));
 }
 await expect(rows.first()).toBeDisabled();await expect(rows.first()).toHaveAttribute('aria-current','page');await rows.first().evaluate(n=>n.click());assert.deepEqual(await page.evaluate(()=>window.calls),[]);
 const eligible=menuFor(page,'DestinationHistory').locator('[role=menuitem]:not(:disabled)');await expect(eligible).toHaveCount(29);await expect(rows.nth(1)).toBeFocused();
 const reached=[];for(let i=1;i<30;i++){assert.equal(await activeKey(page),historyExpected[i].key);await hit(rows.nth(i));reached.push(historyExpected[i].key);await page.keyboard.press('ArrowDown')}
 await expect(rows.nth(1)).toBeFocused();await page.keyboard.press('ArrowUp');await expect(rows.last()).toBeFocused();await page.keyboard.press('Home');await expect(rows.nth(1)).toBeFocused();await page.keyboard.press('End');await expect(rows.last()).toBeFocused();
 const scroll=await geometry(page,'DestinationHistory');if(scroll.scrollHeight>scroll.clientHeight+1)assert.ok(scroll.scrollTop>0,'History keyboard must scroll actual popup');
 await page.keyboard.press('Home');await expect(rows.nth(1)).toBeFocused();await page.keyboard.press('Tab');await expect(rows.nth(2)).toBeFocused();assert.deepEqual(await page.evaluate(()=>window.calls),[]);
 await closeMenu(page,'DestinationHistory');await openMenu(page,'DestinationHistory');await page.keyboard.press('End');await page.keyboard.press('Enter');await expect(menuFor(page,'DestinationHistory')).toHaveCount(0);await expect(triggerFor(page,'DestinationHistory')).toBeFocused();
 assert.deepEqual(await page.evaluate(()=>window.calls),[{kind:'recent',key:historyExpected.at(-1).key}]);
 return {producerEntries:30,currentDisabled:1,eligible:29,duplicateUnicodeLength:160,all29Reached:reached.length,keyboardWrapHomeEndTabEscape:true,scroll,callback:{kind:'recent',key:historyExpected.at(-1).key},homeBoundary:'Standalone History fixture mounts noHome; preserved HeaderHome covered in paired Header cell, not combined-app claim'};
}
try{
 browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--disable-dev-shm-usage','--disable-background-networking']});
 const only=process.env.MENU_HISTORY_CELLS?new Set(process.env.MENU_HISTORY_CELLS.split(',')):null;
 for(const cell of report.cells){
  if(only&&!only.has(cell.id))continue;
  const context=await browser.newContext({viewport:{width:cell.width,height:cell.height},colorScheme:cell.scheme});const life={id:cell.id,closed:false};report.contexts.push(life);cell.status='RUNNING';cell.subresults=[];await save();
  await context.addInitScript(()=>{window.literalClipboard=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>window.literalClipboard.push(value)}})});
  await context.route('**/*',async route=>{const u=new URL(route.request().url());if(u.origin!==origin){report.forbidden.push({cell:cell.id,method:route.request().method(),path:u.pathname,reason:'offorigin'});await route.abort()}else await route.continue()});
  let baseline;
  try{
   for(const treated of [false,true]){
    const sub={mode:treated?'newly-mounted-font2x-and-spacing':'normal-first-mount',status:'RUNNING'},page=await context.newPage();cell.subresults.push(sub);page.setDefaultTimeout(3500);const pageErrors=[];page.on('pageerror',e=>{pageErrors.push(e.message);report.pageErrors.push({cell:cell.id,mode:sub.mode,error:e.message})});
    try{
     await page.goto(origin+'/'+cell.surface);
     if(cell.surface==='HeaderChat'){await page.waitForFunction(()=>window.fixtureReady);const gen=await page.evaluate(o=>window.scene(o),headerOptions);await expect(page.locator('#amp-one')).toHaveAttribute('data-fixture-generation',String(gen))}
     else{await page.waitForFunction(()=>!!window.fixture);await page.evaluate(()=>window.fixture.configure('large'));await expect(page.locator('[data-history-fixture-version]')).toHaveAttribute('data-history-fixture-version','1')}
     await expect(menuFor(page,cell.surface)).toHaveCount(0);
     // Installed styles mirror main: built foundation, active delta, runtime7.
     const delta=appearances.get(cell.appearanceId);if(delta)await page.addStyleTag({content:delta});
     for(const r of runtime)await page.addStyleTag({content:r.css});
     await page.locator('#amp-one').evaluate((n,scheme)=>{n.dataset.themeScheme=scheme;n.style.colorScheme=scheme},cell.scheme);await page.evaluate(s=>document.documentElement.style.colorScheme=s,cell.scheme);
     if(treated){assert.ok(baseline);await page.addStyleTag({content:treatmentCSS(cell.surface,baseline)})}
     await page.evaluate(()=>document.fonts.ready);
     const composition=await page.locator('#amp-one').evaluate(n=>({scheme:getComputedStyle(n).colorScheme,font:getComputedStyle(n).fontFamily,appearanceTokens:Object.fromEntries(['--a-bg','--a-control-radius'].map(k=>[k,getComputedStyle(n).getPropertyValue(k).trim()])),styles:[...document.querySelectorAll('style')].map(n=>n.textContent),foundation:document.querySelector('link[rel=stylesheet]').getAttribute('href')}));
     assert.equal(composition.scheme,cell.scheme);const expectedStyles=[...(delta?[delta]:[]),...runtime.map(r=>r.css),...(treated?[treatmentCSS(cell.surface,baseline)]:[])];assert.deepEqual(composition.styles,expectedStyles,'Runtime CSS order or bytes differs');
     const activation={};
     if(delta)for(const key of ['--a-bg','--a-control-radius']){
      const expected=delta.match(new RegExp(key+':\\s*([^;]+);'))?.[1]?.trim();assert.ok(expected,'Verified delta lacks activation declaration '+key);
      assert.equal(normalise(composition.appearanceTokens[key]),normalise(expected),'Appearance root declaration did not activate: '+key);
      activation[key]={expected,computed:composition.appearanceTokens[key]};
     }
     sub.composition={scheme:composition.scheme,font:composition.font,foundation:plan.foundation.sha256,deltaSha256:sha(delta),runtimeStyleHashes:runtime.map(r=>sha(r.css)),activation:delta?activation:{reference:'Valid empty delta; shared foundation only'},treatmentBeforeMenuMount:treated};
     await openMenu(page,cell.surface);sub.metrics=await metrics(page,cell.surface);if(treated)verifyTreatment(baseline,sub.metrics);else baseline=sub.metrics;
     if(compositionOnly){sub.scope='Activation and measured treatment only; functional proof reused at identical production/fixture/style bytes';await closeMenu(page,cell.surface);}
     else{
     sub.geometry=await geometry(page,cell.surface);sub.wheel=await wheelProbe(page,cell.surface);sub.text=await allTextRetrievable(page,cell.surface);
     if(headerRepair&&cell.width===760)sub.openResize760to761to760=await boundaryResize(page);
     // Text-scrolling inspection restores the original scroll; refocus first via
     // native Home where supported, or close/reopen actual header group.
     if(cell.surface==='HeaderChat'){await closeMenu(page,cell.surface);await openMenu(page,cell.surface);sub.behavior=await headerCheck(page)}else{await page.keyboard.press('Home');sub.behavior=await historyCheck(page)}
     }
     assert.deepEqual(pageErrors,[]);if(cell.surface==='HeaderChat')assert.deepEqual(await page.evaluate(()=>window.forbidden),[]);sub.status='PASS';
    }catch(error){
     sub.status='FAIL';sub.error={name:error.name,message:error.message.slice(0,2500)};cell.error=sub.error;
     sub.failureGeometry=await popupFor(page,cell.surface).evaluate(n=>{
      const box=el=>{const b=el.getBoundingClientRect(),s=getComputedStyle(el);return {className:el.className,left:b.left,right:b.right,top:b.top,bottom:b.bottom,width:b.width,maxWidth:s.maxWidth,minWidth:s.minWidth,position:s.position,overflowX:s.overflowX,overflowY:s.overflowY,font:s.fontFamily}};
      const labels=[...n.querySelectorAll('button')].map(el=>{const text=[...el.childNodes].filter(t=>t.nodeType===Node.TEXT_NODE).map(t=>{const r=document.createRange();r.selectNodeContents(t);return [...r.getClientRects()].map(b=>({left:b.left,right:b.right,top:b.top,bottom:b.bottom}))}).flat();return {name:el.textContent.trim(),box:box(el),textFragments:text}});
      return {popup:box(n),parent:box(n.parentElement),header:box(document.querySelector('.a-work-header')),labels,documentWidth:document.documentElement.scrollWidth,viewport:innerWidth};
     }).catch(()=>({unavailable:true}));
    }
    finally{try{await page.close();sub.pageClosed=true}catch(error){sub.pageClosed=false;sub.closeError=error.message}}
   }
   cell.status=cell.subresults.length===2&&cell.subresults.every(s=>s.status==='PASS'&&s.pageClosed)?'PASS':'FAIL';
  }catch(error){cell.status='FAIL';cell.error={message:error.message.slice(0,2000)}}
  finally{try{await context.close();life.closed=true}catch(error){life.error=error.message;cell.status='FAIL'}await save()}
  console.log(JSON.stringify({id:cell.id,status:cell.status,subchecks:cell.subresults.map(s=>({mode:s.mode,status:s.status,error:s.error?.message}))}));
 }
}finally{
 for(const [name,present,close]of [['browser',!!browser,()=>browser.close()],['server',!!server,()=>new Promise((done,reject)=>server.close(e=>e?reject(e):done()))]]){const row={name,attempted:present,closed:false};report.cleanup.push(row);if(present)try{await close();row.closed=true}catch(error){row.error=error.message}}
 report.finishedAt=new Date().toISOString();report.counts={planned:expectedCellCount,pass:report.cells.filter(c=>c.status==='PASS').length,fail:report.cells.filter(c=>c.status==='FAIL').length,notRun:report.cells.filter(c=>c.status==='NOT_RUN').length};
 report.status=report.counts.pass===expectedCellCount&&report.forbidden.length===0&&report.pageErrors.length===0&&report.contexts.every(c=>c.closed)&&report.cleanup.every(c=>!c.attempted||c.closed)?headerRepair?'PASS_24_HEADER_REPAIR_CELLS':compositionOnly?'PASS_64_ACTIVATION_SUPPLEMENT_ONLY':'PASS_64_FINITE_CELLS':'INCOMPLETE_OR_FAILED_NOT_ACCEPTANCE';await save();console.log(JSON.stringify({output,status:report.status,counts:report.counts,cleanup:report.cleanup}));
}
if(!['PASS_64_FINITE_CELLS','PASS_64_ACTIVATION_SUPPLEMENT_ONLY','PASS_24_HEADER_REPAIR_CELLS'].includes(report.status))process.exitCode=1;
