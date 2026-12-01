// Missing v14 History DOM/native-key leaves only. Run inside the existing owned DTU.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {createServer} from 'vite';
import {chromium,expect as baseExpect} from '@playwright/test';
const expect=baseExpect.configure({timeout:2000});
const output=process.env.HISTORY_UI_OUTPUT;
assert.ok(output?.startsWith('/tmp/ux-chat-e01/results/history-v15-ui/'));
const wanted=process.env.HISTORY_UI_CASES||'';
const cases=[],effects=[],sourceHashes={};
for(const name of ['src/destination-history.jsx','src/destination-history.js','src/work-shell.css','src/reference.css','src/api.js','tests/history-v14-ui-fixture.jsx','tests/history-v14-ui-browser.mjs','tests/history-v14-pointer-leaves.test.mjs']){
 sourceHashes[name]=createHash('sha256').update(await readFile(new URL('../'+name,import.meta.url))).digest('hex');
}
let vite,browser,port,closed=false;
const back=p=>p.getByRole('button',{name:'Back in navigation history',exact:true});
const forward=p=>p.getByRole('button',{name:'Forward in navigation history',exact:true});
const recent=p=>p.getByRole('button',{name:'Recent places',exact:true});
const menu=p=>p.getByRole('menu');
const rows=p=>p.getByRole('menuitem');
const calls=p=>p.evaluate(()=>window.calls);
const noCalls=async p=>assert.deepEqual(await calls(p),[]);
const set=async(p,kind='base',patch={})=>{
 const previous=await p.locator('[data-history-fixture-version]').getAttribute('data-history-fixture-version');
 await p.evaluate(({kind,patch})=>window.fixture.configure(kind,patch),{kind,patch});
 await expect(p.locator('[data-history-fixture-version]')).not.toHaveAttribute('data-history-fixture-version',previous);
 await expect(menu(p)).toHaveCount(0);
};
const patch=async(p,value)=>{await p.evaluate(value=>window.fixture.patch(value),value);await p.waitForFunction(value=>Object.entries(value).every(([key,expected])=>JSON.stringify(window.fixture.snapshot()?.[key])===JSON.stringify(expected)),value);};
const hit=async locator=>{
 const result=await locator.evaluate(el=>{const b=el.getBoundingClientRect(),x=b.left+b.width/2,y=b.top+b.height/2;return {width:b.width,height:b.height,hit:el.contains(document.elementFromPoint(x,y)),disabled:el.disabled,visibility:getComputedStyle(el).visibility}});
 assert.ok(result.hit&&result.width>0&&result.height>0&&result.visibility==='visible',JSON.stringify(result));return result;
};
const focused=async p=>p.evaluate(()=>({tag:document.activeElement.tagName,label:document.activeElement.getAttribute('aria-label'),place:document.activeElement.dataset.placeKey,visit:document.activeElement.dataset.visitKey}));
const open=async(p,which=recent)=>{await which(p).focus();await p.keyboard.press('ArrowDown');await expect(menu(p)).toBeVisible()};
const absent=async p=>{await expect(menu(p)).toHaveCount(0);await expect(p.locator('[aria-expanded="true"]')).toHaveCount(0)};
async function run(leaf,id,check,{width=900,height=800,treatment=false}={}){
 if(wanted&&!id.includes(wanted)&&!leaf.includes(wanted))return;
 const page=await browser.newPage({viewport:{width,height}}),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==`http://127.0.0.1:${port}`||url.pathname.startsWith('/api/')){effects.push({leaf,id,path:url.pathname});return route.abort()}
  return route.continue();
 });
 try{
  await page.goto(`http://127.0.0.1:${port}/history-fixture${treatment?'?treatment=1':''}`);
  await expect(recent(page)).toBeVisible();
  const details=await check(page);
  assert.deepEqual(errors,[]);
  cases.push({leaf,id,status:'PASS',details:details||{},pageErrors:errors});
 }catch(error){cases.push({leaf,id,status:'FAIL',error:error.message,pageErrors:errors})}
 finally{await page.close()}
}
try{
 await mkdir(output,{recursive:true});
 vite=await createServer({configFile:false,root:fileURLToPath(new URL('../',import.meta.url)),cacheDir:output+'/vite-cache',server:{host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{include:['react','react-dom/client','react/jsx-runtime','lucide-react']},plugins:[{
  name:'history-only-fixture',
  configureServer(server){server.middlewares.use((req,res,next)=>{
   if(!req.url?.startsWith('/history-fixture'))return next();
   const treatment=req.url.includes('treatment=1');
   res.setHeader('content-type','text/html');
   // Treatment is scoped to future controls BEFORE initial React/menu mount;
   // explicit px values defeat the production per-control px declarations.
   res.end(`<!doctype html><html><meta name="viewport" content="width=device-width,initial-scale=1"><style>
    html,body{margin:0}#amp-one{min-height:100vh}#fixture{padding:8px}#outside{display:block;margin-top:560px}
    ${treatment?'#amp-one.a-approachable-shell .a-destination-menu strong{font-size:26px!important;line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}#amp-one.a-approachable-shell .a-destination-menu :is(small,p){font-size:22px!important;line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important;margin-bottom:2em!important}':''}
    </style><main id="amp-one" class="a-approachable-shell" data-theme-scheme="light"><div id="fixture"></div></main><script type="module" src="/tests/history-v14-ui-fixture.jsx"></script></html>`);
  })}
 }]});
 await vite.listen();port=vite.httpServer.address().port;
 browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=1','--disable-gpu','--disable-background-networking','--no-zygote']});
 // T03: independent busy causes with rows retained, native blocked guards and re-enable.
 for(const state of ['disabled','not-ready','null','pending']){
  await run('T03','busy-'+state,async p=>{
   if(state==='null')await set(p,'null');
   else if(state==='disabled')await p.evaluate(()=>window.fixture.disabled(true));
   else await patch(p,state==='not-ready'?{ready:false}:{pending:true});
   for(const control of [back(p),forward(p),recent(p)]){
    await expect(control).toBeDisabled();await hit(control);
    // DOM-native HTMLElement.click obeys disabled; pointer input cannot be
    // Playwright locator.click (which correctly waits for enablement).
    await control.evaluate(el=>el.click());
    const b=await control.boundingBox();await p.mouse.move(b.x+b.width/2,b.y+b.height/2);await p.mouse.down();await p.waitForTimeout(470);await p.mouse.up();
    await control.evaluate(el=>el.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true})));
   }
   await absent(p);await noCalls(p);await set(p);
   for(const control of [back(p),forward(p),recent(p)])await expect(control).toBeEnabled();
   await open(p,back);await p.keyboard.press('Escape');await expect(back(p)).toBeFocused();
   return {blockedState:state,allThreeDisabled:true,reenabled:true};
  });
 }
 await run('T04','attached-first-back',async p=>{
  await set(p,'first');await expect(back(p)).toBeDisabled();await expect(forward(p)).toBeEnabled();
  await back(p).evaluate(el=>el.click());await noCalls(p);
  await forward(p).focus();await p.keyboard.press('Enter');
  assert.deepEqual(await calls(p),[{kind:'visit',key:'chronological-b1'}]);await absent(p);
  assert.equal((await p.evaluate(()=>window.fixture.snapshot())).entries.length,4);
 });
 // T07: both arrows/all three real browser activations, plus detached bounds.
 for(const kind of ['base','detached'])for(const direction of ['back','forward'])for(const activation of ['click','Enter','Space']){
  await run('T07',`${kind}-${direction}-${activation}`,async p=>{
   await set(p,kind);const control=direction==='back'?back(p):forward(p);await hit(control);
   if(activation==='click')await control.click();else{await control.focus();await p.keyboard.press(activation)}
   assert.deepEqual(await calls(p),[{kind:'visit',key:direction==='forward'?'chronological-c1':kind==='detached'?'chronological-a2':'chronological-b1'}]);
   await expect(control).toBeFocused();await absent(p);
  });
 }
 await run('T07','detached-first-back-and-last-forward',async p=>{
  await set(p,'detached',{cursor:0,backKey:'chronological-a1',forwardKey:'chronological-b1'});await expect(back(p)).toBeEnabled();await back(p).focus();await p.keyboard.press('Space');
  assert.deepEqual(await calls(p),[{kind:'visit',key:'chronological-a1'}]);
  await set(p,'base',{cursor:3,backKey:'chronological-a2',forwardKey:null});await expect(forward(p)).toBeDisabled();await forward(p).evaluate(el=>el.click());await noCalls(p);
 });
 // T09 supplement exact component clock with browser pointer delivery/hit targets.
 for(const type of ['mouse','pen'])await run('T09','browser-'+type+'-hold',async p=>{
  await back(p).dispatchEvent('pointerdown',{pointerType:type,button:0,clientX:10,clientY:10});
  await expect(p.getByRole('menu',{name:'Back steps'})).toBeVisible();
  await back(p).dispatchEvent('pointerup',{pointerType:type,button:0});
  await back(p).evaluate(el=>el.click());await noCalls(p);
  await p.keyboard.press('Escape');await expect(back(p)).toBeFocused();
  return {pointerDelivery:'synthetic PointerEvent in actual DOM; exact450ms boundary owned by component test'};
 });
 await run('T09','native-right-nonprimary-release',async p=>{
  await hit(back(p));const b=await back(p).boundingBox();await p.mouse.move(b.x+b.width/2,b.y+b.height/2);
  await p.mouse.down({button:'middle'});await p.waitForTimeout(470);await p.mouse.up({button:'middle'});await absent(p);await noCalls(p);
  // Right click opens the supported context menu immediately; NOT a hold or visit.
  await back(p).click({button:'right'});await expect(p.getByRole('menu',{name:'Back steps'})).toBeVisible();await noCalls(p);
 });
 // T14: real browser key events and browser-generated contextmenu, never handler calls.
 for(const key of ['Shift+F10','ContextMenu'])for(const direction of ['back','forward']){
  await run('T14',`native-${direction}-${key}`,async p=>{
   const control=direction==='back'?back(p):forward(p);
   await control.dispatchEvent('pointerdown',{pointerType:'touch',button:0});await control.dispatchEvent('pointerup',{pointerType:'touch',button:0});
   await control.focus();await p.keyboard.press(key);
   await expect(p.getByRole('menu',{name:direction==='back'?'Back steps':'Forward steps'})).toBeVisible();
   const actual=await rows(p).evaluateAll(els=>els.map(el=>el.dataset.visitKey));
   assert.deepEqual(actual,direction==='back'?['chronological-b1','chronological-a1']:['chronological-c1']);
   const events=await p.evaluate(()=>({keys:window.keyEvents,contexts:window.holds}));
   assert.ok(events.keys.some(e=>e.trusted&&(e.key==='ContextMenu'||e.key==='F10'&&e.shift)));
   assert.ok(events.contexts.some(e=>e.trusted));await noCalls(p);
   await p.keyboard.press('Escape');await expect(control).toBeFocused();await absent(p);return events;
  });
 }
 await run('T16','recent-direction-wrap-skip-Home-End-native-selection',async p=>{
  // Current disabled + three eligible (4 total), using distinct producer-shaped places.
  const h=await p.evaluate(()=>window.fixture.snapshot());
  await patch(p,{recent:[h.current,h.entries[1],h.entries[3],{key:'chronological-d1',kind:'chat',id:'literal-delta',label:'Literal Delta'}]});
  await open(p);
  const keys=await rows(p).evaluateAll(els=>els.filter(el=>!el.disabled).map(el=>el.dataset.placeKey));
  assert.equal(keys.length,3);await expect(rows(p).nth(0)).toBeDisabled();
  const active=async()=> (await focused(p)).place;
  assert.equal(await active(),keys[0]);await p.keyboard.press('ArrowUp');assert.equal(await active(),keys[2]);
  await p.keyboard.press('ArrowDown');assert.equal(await active(),keys[0]);
  await p.keyboard.press('End');assert.equal(await active(),keys[2]);await p.keyboard.press('Home');assert.equal(await active(),keys[0]);
  await p.keyboard.press('ArrowDown');assert.equal(await active(),keys[1]);await p.keyboard.press('Enter');
  assert.deepEqual(await calls(p),[{kind:'recent',key:keys[1]}]);await expect(recent(p)).toBeFocused();await absent(p);
  return {eligiblePlaceKeys:keys};
 });
 await run('T16','chronological-direction-wrap-Home-End-native-selection',async p=>{
  await set(p,'base',{cursor:3,current:null,backKey:'chronological-a2',forwardKey:null});
  await open(p,back);const keys=await rows(p).evaluateAll(els=>els.map(el=>el.dataset.visitKey));
  assert.deepEqual(keys,['chronological-a2','chronological-b1','chronological-a1']);
  await p.keyboard.press('ArrowUp');assert.equal((await focused(p)).visit,keys[2]);
  await p.keyboard.press('ArrowDown');assert.equal((await focused(p)).visit,keys[0]);
  await p.keyboard.press('End');assert.equal((await focused(p)).visit,keys[2]);await p.keyboard.press('Home');assert.equal((await focused(p)).visit,keys[0]);
  await p.keyboard.press('Space');assert.deepEqual(await calls(p),[{kind:'visit',key:keys[0]}]);await expect(back(p)).toBeFocused();
 });
 await run('T19','recent-empty-toggle-arrowdown-all-disabled',async p=>{
  await set(p,'empty');await expect(recent(p)).toBeDisabled();await recent(p).evaluate(el=>el.click());await absent(p);await noCalls(p);
  await set(p);await recent(p).click();await expect(menu(p)).toBeVisible();await recent(p).click();await absent(p);await expect(recent(p)).toBeFocused();
  await open(p);await expect(menu(p)).toHaveAccessibleName('Recent places');await p.keyboard.press('Escape');
  await set(p,'all-current');await open(p);await expect(menu(p)).toBeFocused();await expect(rows(p)).toBeDisabled();
  for(const key of ['ArrowDown','ArrowUp','Home','End']){await p.keyboard.press(key);await expect(menu(p)).toBeFocused()}
  await p.keyboard.press('Escape');await expect(recent(p)).toBeFocused();await noCalls(p);await absent(p);
 });
 await run('T21','producer30-duplicateUnicode-workspace-details-AX',async p=>{
  await set(p,'large');const h=await p.evaluate(()=>window.fixture.snapshot());assert.equal(h.entries.length,30);assert.equal(h.recent.length,30);
  await open(p);await expect(rows(p)).toHaveCount(30);
  const cdp=await p.context().newCDPSession(p);const ax=await cdp.send('Accessibility.getFullAXTree');
  const names=ax.nodes.filter(n=>n.role?.value==='menuitem'&&!n.ignored).map(n=>n.name?.value);
  assert.equal(names.length,30);
  for(const row of h.recent){
   const identity=JSON.stringify([row.kind,row.id||null]);
   const exact=p.locator('[data-place-key]').nth(h.recent.indexOf(row));await expect(exact).toHaveAttribute('data-place-key',identity);
   const detail=[row.kind==='chat'?row.workspaceLabel:row.kind==='workspace'?row.tab:'',h.recent.filter(r=>r.label===row.label).length>1?row.id:''].filter(Boolean);
   const name=[row.label,detail.join(' · ')].filter(Boolean).join(' ');
   await expect(exact).toHaveAccessibleName(name);
   assert.ok(names.includes(name));
  }
  for(const row of h.recent.filter(r=>r.label.length===160)){assert.ok(names.some(name=>name.includes(row.label)&&name.includes(row.id)))}
  await p.keyboard.press('End');const last=rows(p).last();await expect(last).toBeFocused();await hit(last);
  const owner=await last.evaluate(el=>{let a=el.parentElement;while(a&&a.scrollHeight<=a.clientHeight)a=a.parentElement;return {className:a?.className,scrollTop:a?.scrollTop,scrollHeight:a?.scrollHeight,clientHeight:a?.clientHeight}});
  assert.equal(owner.className,'a-destination-menu');assert.ok(owner.scrollTop>0);
  await p.keyboard.press('Home');await expect(rows(p).nth(1)).toBeFocused();await hit(rows(p).nth(1));return {producerEntries:30,AXNames:names,actualScrollOwner:owner};
 });
 await run('T21','workspace-current-matches-tab-not-only-id',async p=>{
  await set(p,'tab-mismatch');const h=await p.evaluate(()=>window.fixture.snapshot());assert.equal(h.current.tab,'files');assert.equal(h.recent[0].tab,'work');
  await open(p);await expect(rows(p)).toBeEnabled();await expect(rows(p)).not.toHaveAttribute('aria-current','page');await expect(rows(p)).toHaveAccessibleName('Literal tab project work');
  await p.keyboard.press('Enter');assert.deepEqual(await calls(p),[{kind:'recent',key:'["workspace","literal-tab-project"]'}]);
  await set(p,'tab-mismatch');await patch(p,{current:{...h.current,tab:'work'}});await open(p);await expect(rows(p)).toBeDisabled();await expect(rows(p)).toHaveAttribute('aria-current','page');
 });
 // T22: separate paths, avoiding a single early failure hiding independent focus cases.
 for(const method of ['pointer','blur'])await run('T22','dismiss-'+method,async p=>{
  await open(p);const outside=p.locator('#outside');
  if(method==='pointer')await outside.click();else await outside.focus();
  await absent(p);await expect(outside).toBeFocused();await noCalls(p);
 });
 for(const kind of ['recent','back'])for(const finish of (kind==='back'?['body','outside','disconnected']:['body','outside']))await run('T22',`pending-${kind}-${finish}`,async p=>{
  await open(p,kind==='back'?back:recent);await expect(rows(p).filter({visible:true}).first()).toBeVisible();
  await patch(p,{pending:true});await absent(p);
  for(const control of [back(p),forward(p),recent(p)])await expect(control).toBeDisabled();
  if(finish==='outside')await p.locator('#outside').focus();
  else{await p.evaluate(()=>window.fixture.body());assert.equal((await focused(p)).tag,'BODY')}
  if(finish==='disconnected'&&kind==='back')assert.equal(await p.evaluate(()=>window.fixture.disconnectOpener()),true);
  await patch(p,{pending:false});
  if(finish==='outside')await expect(p.locator('#outside')).toBeFocused();
  else await expect(kind==='back'&&finish!=='disconnected'?back(p):recent(p)).toBeFocused();
  await noCalls(p);return {settle:finish,opener:kind,active:await focused(p)};
 });
 await run('T23','real-visibleView-excludes-private-labels-ids-humanAX-retains',async p=>{
  await open(p);
  const cdp=await p.context().newCDPSession(p);const ax=await cdp.send('Accessibility.getFullAXTree');
  const names=ax.nodes.filter(n=>n.role?.value==='menuitem'&&!n.ignored).map(n=>n.name?.value);
  assert.ok(names.some(n=>n.includes('PRIVATE_LITERAL_ALPHA')));assert.ok(names.some(n=>n.includes('PRIVATE_LITERAL_GAMMA')));
  for(const item of await rows(p).all())await expect(item).toHaveAccessibleName(/PRIVATE_LITERAL_/);
  const projected=await p.evaluate(()=>window.fixture.projection()),text=JSON.stringify(projected);
  assert.ok(text.includes('Literal public projection sentinel'));assert.ok(text.includes('Private navigation destination'));
  for(const secret of ['PRIVATE_LITERAL_ALPHA','PRIVATE_LITERAL_BETA','PRIVATE_LITERAL_GAMMA','private-id-alpha','private-id-beta','private-id-gamma','chronological-a2'])assert.ok(!text.includes(secret),secret+' leaked');
  assert.ok(projected.controls.some(c=>c.label==='Private navigation destination'&&c.value==='[redacted]'));
  return {ordinaryProjection:projected,humanAXNames:names};
 });
 await run('T42','memoryOnly-rendered-status-and-continued-keyboard-navigation',async p=>{
  await set(p,'memory');await open(p);
  await expect(p.getByRole('status')).toHaveText('History is kept only while this page stays open.');
  await expect(p.getByRole('status')).toBeVisible();const ax=await (await p.context().newCDPSession(p)).send('Accessibility.getFullAXTree');
  assert.ok(ax.nodes.some(n=>n.role?.value==='StaticText'&&n.name?.value==='History is kept only while this page stays open.'&&!n.ignored));
  await p.keyboard.press('End');await p.keyboard.press('Enter');
  assert.deepEqual(await calls(p),[{kind:'recent',key:'["chat","private-id-beta"]'}]);await absent(p);await expect(recent(p)).toBeFocused();
  const h=await p.evaluate(()=>window.fixture.snapshot());assert.equal(h.current.id,'private-id-beta');assert.equal(h.memoryOnly,true);assert.equal(h.pending,false);
  await open(p);await expect(p.getByRole('status')).toBeVisible();await p.keyboard.press('Escape');
  return {retentionNotice:'page-only; actual local model navigation confirmed with literal frames, no transport or durable claim',currentAfter:h.current};
 });
 for(const treatment of [false,true])await run('T45','first-mount320-'+(treatment?'2x-spacing':'normal'),async p=>{
  await set(p,'large');await expect(menu(p)).toHaveCount(0);await open(p);
  const measure=await p.locator('.a-destination-menu').evaluate(el=>{
   const s=getComputedStyle(el.querySelector('strong')),small=getComputedStyle(el.querySelector('small')),b=el.getBoundingClientRect();
   return {strong:{font:s.fontSize,line:s.lineHeight,letter:s.letterSpacing,word:s.wordSpacing},small:{font:small.fontSize,line:small.lineHeight,letter:small.letterSpacing,word:small.wordSpacing,paragraphSpacing:small.marginBottom},rect:{x:b.x,width:b.width,right:b.right},documentWidth:document.documentElement.scrollWidth,viewport:innerWidth,scrollHeight:el.scrollHeight,clientHeight:el.clientHeight};
  });
  assert.equal(measure.strong.font,treatment?'26px':'13px');assert.equal(measure.small.font,treatment?'22px':'11px');
  if(treatment){assert.equal(measure.strong.line,'39px');assert.equal(measure.strong.letter,'3.12px');assert.equal(measure.strong.word,'4.16px');assert.equal(measure.small.line,'33px');assert.equal(measure.small.letter,'2.64px');assert.equal(measure.small.word,'3.52px');assert.equal(measure.small.paragraphSpacing,'44px')}
  assert.ok(measure.rect.x>=0&&measure.rect.right<=320&&measure.documentWidth<=320);
  assert.ok(measure.scrollHeight>measure.clientHeight);
  const h=await p.evaluate(()=>window.fixture.snapshot()),eligible=h.recent.slice(1),reached=[];
  for(let i=0;i<eligible.length;i++){
   const expected=JSON.stringify([eligible[i].kind,eligible[i].id||null]);
   assert.equal((await focused(p)).place,expected);const item=rows(p).nth(i+1);await hit(item);
   const readable=await item.locator('strong,small').evaluateAll(nodes=>nodes.map(node=>({text:node.textContent,scrollWidth:node.scrollWidth,clientWidth:node.clientWidth,scrollHeight:node.scrollHeight,clientHeight:node.clientHeight,whiteSpace:getComputedStyle(node).whiteSpace})));
   for(const value of readable)assert.ok(value.scrollWidth<=value.clientWidth+1&&value.scrollHeight<=value.clientHeight+1,'Focused history label/context is clipped: '+JSON.stringify(value));
   await expect(item).toHaveAccessibleName(new RegExp(eligible[i].label.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
   reached.push(expected);await p.keyboard.press('ArrowDown');
  }
  assert.equal((await focused(p)).place,reached[0]);await p.keyboard.press('End');await hit(rows(p).last());
  const scroll=await p.locator('.a-destination-menu').evaluate(el=>({owner:el.className,top:el.scrollTop,left:el.scrollLeft,height:el.clientHeight}));
  assert.ok(scroll.top>0);assert.equal(scroll.left,0);await p.keyboard.press('Home');await hit(rows(p).nth(1));
  await p.keyboard.press('Escape');await expect(recent(p)).toBeFocused();await noCalls(p);
  return {initialMountMeasured:measure,all29EligibleReached:reached,actualScrollOwner:scroll};
 },{width:320,height:800,treatment});
 assert.deepEqual(effects,[]);
}finally{
 await browser?.close();await vite?.close();closed=true;
 await writeFile(output+'/report.json',JSON.stringify({kind:'SYNTHETIC_95D_PRODUCTION_COMPONENT_NOT_ACTUAL_HOST_OR_PHYSICAL_AT',sourceHashes,port,cases,effects,closed,leafIds:[...new Set(cases.map(c=>c.leaf))]},null,2));
 console.log(JSON.stringify({port,closed,cases:cases.map(({leaf,id,status,error})=>({leaf,id,status,error})),effects}));
}
if(cases.some(c=>c.status!=='PASS'))process.exitCode=1;