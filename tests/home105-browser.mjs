// Each frozen leaf has its own executed oracle; shared scenarios are not totals.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
const root=fileURLToPath(new URL('../',import.meta.url)),out=process.env.HOME105_OUTPUT||'output/home105';
const freeze=JSON.parse(await readFile(root+'working-files/home105/frozen105.json','utf8'));
await mkdir(out,{recursive:true});
const report={schemaVersion:1,base:freeze.sourceBase,freezeSha256:createHash('sha256').update(await readFile(root+'working-files/home105/frozen105.json')).digest('hex'),
 tier:'PRODUCTION HOME + SDK EXTERNAL STORE HOOK / COHERENT INERT PRODUCER',cases:[],pageErrors:[],forbidden:[],
 sourceHashes:{},startedAt:new Date().toISOString(),limits:[
 'No actual host/provider/runtime/newchat/real response acknowledgement or Global preference operation',
 'Fixture callbacks, resource replies and storage are literal controlled preconditions, not AppService acceptance',
 'Geometry/AX/computed style facts only; no native pixels, contrast/WCAG/AT or human acceptance']};
for(const path of ['src/adaptive-work.jsx','src/adaptive-work.js','src/work-landing.jsx','src/work-status.js',
 'src/shell/navigation-components.jsx','src/shell/navigation-resource-status.jsx','src/attention.jsx',
 'src/reference.css','src/adaptive-work.css','src/responsive-navigation.css','src/work-shell.css','src/window-controls-overlay.css',
 'src/chat-presentation.css','src/main-refresh.css','src/canvas-experience.css','src/compact-composer.css',
 'tests/fixtures/home105.jsx','tests/home105-browser.mjs']){
 report.sourceHashes[path]=createHash('sha256').update(await readFile(root+path)).digest('hex');
}
const kinds=['attention','unread','working','waiting','paused','idle'];
const titles={attention:'Needs you',unread:'Ready for you',working:'Working',waiting:'Waiting',paused:'Paused',idle:'Pick up again'};
const cssBase='/home/test/ux-candidates/pair-f5c22901-95d4ee74/runtime/amplifier_web/static';
const cssPath=cssBase+'/assets/app-DP0yf3om.css',cssBytes=await readFile(cssPath);
assert.equal(createHash('sha256').update(cssBytes).digest('hex'),'9d8f34054a30d14a23708841579b69a0c1e5389e94a81270d6015f2740fb4ea7');
const deltaRoot='/home/test/ux-candidates/pair-f5c22901-95d4ee74/source/amplifier_web/appearances/';
const deltas={reference:Buffer.from('')};
for(const name of ['default','graphite','aurora','ready','digital-rain','lightline','atelier'])deltas[name]=await readFile(deltaRoot+name+'.amplifier.css');
report.treatmentInputs={builtCSS:{path:cssPath,sha256:createHash('sha256').update(cssBytes).digest('hex')},
 deltas:Object.fromEntries(Object.entries(deltas).map(([k,b])=>[k,createHash('sha256').update(b).digest('hex')]))};
let vite,browser,page;
const save=()=>writeFile(out+'/report.json',JSON.stringify(report,null,2)+'\n');
try{
 vite=await createServer({configFile:false,root,resolve:{preserveSymlinks:true},cacheDir:root+'node_modules/.vite-home105',
  server:{host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{entries:['tests/fixtures/home105.html'],include:['react','react-dom','react-dom/client','lucide-react']}});
 vite.middlewares.use('/literal-current.css',(_req,res)=>{res.setHeader('Content-Type','text/css');res.end(cssBytes)});
 await vite.listen();const origin=vite.resolvedUrls.local[0];report.origin=origin;
 browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--single-process','--no-zygote','--no-sandbox','--disable-dev-shm-usage']});
 page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
 page.setDefaultTimeout(3000);expect.setState?.({timeout:3000});
 page.on('pageerror',e=>report.pageErrors.push(e.message));
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==new URL(origin).origin||url.pathname.startsWith('/api/')){
   report.forbidden.push(url.origin+url.pathname);return route.abort();
  }return route.continue();
 });
 await page.addInitScript(()=>{
  for(const storage of ['sessionStorage','localStorage']){
   const original=window[storage],prefix='home105-only:'+new URLSearchParams(location.search).get('leaf')+':';
   Object.defineProperty(window,storage,{value:{getItem:k=>original.getItem(prefix+k),
    setItem:(k,v)=>original.setItem(prefix+k,String(v)),removeItem:k=>original.removeItem(prefix+k)}});
  }
  Object.defineProperty(navigator,'mediaDevices',{value:{getUserMedia(){throw Error('Forbidden microphone')},enumerateDevices(){throw Error('Forbidden devices')}}});
 });
 const state=()=>page.evaluate(()=>window.home105.state());
 let currentLeaf='';
 const setup=async(config={})=>{
  await page.goto(origin+'tests/fixtures/home105.html?leaf='+encodeURIComponent(currentLeaf)+'&config='+encodeURIComponent(JSON.stringify(config)));
  await page.waitForFunction(()=>window.home105?.state()?.snapshot);
  await expect(page.getByRole('heading',{level:1})).toBeVisible({timeout:15000});
 };
 const reset=config=>page.evaluate(c=>window.home105.setup(c),config);
 const card=()=>page.locator('.a-work-card');
 const group=kind=>page.getByRole('region',{name:titles[kind],exact:true});
 const filter=kind=>page.getByRole('group',{name:'Filter work'}).getByRole('button',{name:new RegExp('^'+(kind==='all'?'Overview':titles[kind]))});
 const search=()=>page.getByRole('searchbox',{name:'Search your work'});
 const button=name=>page.getByRole('button',{name,exact:true});
 const setView=view=>page.evaluate(v=>window.home105.view(v),view);
 const cfg=patch=>page.evaluate(p=>window.home105.patchConfig(p),patch);
 const selectedId=()=>card().first().getAttribute('data-session-id');
 const writes=(value,action)=>value.calls.filter(c=>c.action===action);
 const noEffects=value=>assert.ok(value.calls.every(c=>['view.update','attention.read','resource.read','session.select',
  'INERT_PRESENTATION','INERT_BROWSE','INERT_NEW_CHAT_INTENT'].includes(c.action)),'Only explicit inert vocabulary');
 const enter=async locator=>{await locator.focus();await page.keyboard.press('Enter')};
 async function measure(row,label){
  const data=await page.locator('.a-adaptive-home').evaluate(node=>{
   const s=getComputedStyle(node),h=node.querySelector('h1'),b=h.getBoundingClientRect();
   return {clientWidth:node.clientWidth,scrollWidth:node.scrollWidth,scrollTop:node.scrollTop,
    height:node.clientHeight,scrollHeight:node.scrollHeight,font:getComputedStyle(h).fontSize,
    headingBox:{x:b.x,y:b.y,width:b.width,height:b.height},documentOverflow:document.documentElement.scrollWidth>innerWidth+1,
    paneOverflow:node.scrollWidth>node.clientWidth+1};
  });row.measurements??=[];row.measurements.push({label,...data});return data;
 }
 async function visibleAction(row,target,label){
  await target.scrollIntoViewIfNeeded();await expect(target).toBeVisible();await target.focus();await expect(target).toBeFocused();
  const box=await target.evaluate(n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,
   inWidth:r.left>=-1&&r.right<=innerWidth+1,inHeight:r.top>=-1&&r.bottom<=innerHeight+1}});
  assert.equal(box.inWidth,true,label+' horizontally contained');assert.equal(box.inHeight,true,label+' scroll reachable');
  row.probes.push({label,...box});
 }
 async function appearance(row,name,schemes){
  for(const scheme of schemes)for(const width of [1440,390]){
   await page.setViewportSize({width,height:900});await page.emulateMedia({colorScheme:scheme,reducedMotion:'reduce'});
   await setup({view:{workHomeView:'studio'}});
   const css=deltas[name].toString();
   await page.evaluate(({scheme,css})=>window.home105.treatment({scheme,css}),{scheme,css});
   const before=await state();
   await expect(page.getByRole('group',{name:'Work view'})).toBeVisible();
   await enter(filter('unread'));await expect(group('unread')).toBeVisible();
   await cfg({pending:'retry'});await expect(button('Retry your work')).toBeVisible();
   await enter(group('unread').getByRole('button',{name:'Mark response reviewed: unread literal 0',exact:true}));
   await expect.poll(async()=>writes(await state(),'attention.read').length).toBe(1);
   await enter(button('Home appearance'));await expect(page.getByRole('region',{name:'Home appearance'})).toBeVisible();
   await page.keyboard.press('Escape');await expect(button('Home appearance')).toBeFocused();
   assert.equal((await state()).snapshot.privateDraft,before.snapshot.privateDraft);
   await visibleAction(row,button('Home appearance'),'Display '+name);await visibleAction(row,button('Retry your work'),'Retry '+name);
   const geometry=await measure(row,name+'-'+scheme+'-'+width);assert.equal(geometry.documentOverflow,false);assert.equal(geometry.paneOverflow,false);
   const palette=await page.locator('#amp-one').evaluate(n=>({scheme:getComputedStyle(n).colorScheme,ink:getComputedStyle(n).color,bg:getComputedStyle(n).backgroundColor}));
   assert.equal(palette.scheme,scheme);row.probes.push({name,scheme,width,palette,geometry,status:'PASS'});
  }
 }
 for(const leaf of freeze.leaves){
  const [id,,,,label,oracle,,,source,,groupId]=leaf;
  if(process.env.HOME105_FILTER&&!id.includes(process.env.HOME105_FILTER))continue;
  const row={id,label,oracle,source,group:groupId,status:'RUNNING',probes:[]};report.cases.push(row);
  try{
   currentLeaf=id;await page.setViewportSize({width:1440,height:1000});await setup();
   const key=id.replace('SH1-H-','');row.before=await state();
   if(key.startsWith('view-')){
    await setView({workHomeQuery:'literal',workHomeFilter:'idle',workHomePages:{idle:1},navPinned:true,navExpanded:false});
    const preserved=(await state()).view,mode=key.slice(5);await enter(button(mode[0].toUpperCase()+mode.slice(1)));
    await expect(page.locator('[data-landing=home]')).toHaveAttribute('data-view',mode);
    const after=await state();assert.equal(after.view.workHomeScope,'all');
    for(const k of ['workHomeQuery','workHomeFilter','workHomePages','navPinned','navExpanded'])assert.deepEqual(after.view[k],preserved[k]);
    assert.equal(after.snapshot.privateDraft,row.before.snapshot.privateDraft);
    await expect(button(mode[0].toUpperCase()+mode.slice(1))).toHaveAttribute('aria-pressed','true');
   }else if(groupId==='H-DISPLAY'){
    await enter(button('Home appearance'));const panel=page.getByRole('region',{name:'Home appearance'});
    await expect(panel).toBeVisible();
    if(key==='display-open'){await expect(button('Home appearance')).toHaveAttribute('aria-expanded','true');await expect(panel.getByRole('group',{name:'App display detail'})).toBeVisible()}
    else if(key.startsWith('detail-')){
     const v=key.slice(7),text={minimal:'Focused',standard:'Balanced'}[v];await enter(panel.getByRole('button',{name:text,exact:true}));
     const s=await state();assert.deepEqual(s.calls.at(-1),{action:'INERT_PRESENTATION',args:{interfaceDetail:v,executionDetail:v}});
     assert.equal(s.view.workHomeView,'brief');
    }else if(key.startsWith('start-')){
     const value=key.slice(6);await panel.getByRole('combobox',{name:'Starting work view'}).selectOption(value);
     const s=await state();assert.equal(s.presentation.workStartView,value);assert.equal(s.view.workHomeView,'brief');
     await setView({workHomeView:null});await expect(page.locator('[data-landing=home]')).toHaveAttribute('data-view',value==='appearance'?'brief':value);
    }else if(key==='reset'){
     await cfg({});await page.evaluate(()=>window.home105.view({workHomeScope:'w1',workHomeQuery:'unread',workHomeFilter:'working',workHomeView:'studio'}));
     await enter(panel.getByRole('button',{name:'Go to starting view',exact:true}));
     const s=await state();assert.equal(s.view.workHomeView,'brief');assert.equal(s.view.workHomeFilter,'all');assert.equal(s.view.workHomeScope,'w1');assert.equal(s.view.workHomeQuery,'unread');
     await expect(button('Home appearance')).toBeFocused();
    }else{
     if(key==='display-close-button')await enter(button('Close home appearance'));
     else if(key==='display-Escape'){await panel.getByRole('button',{name:'Focused',exact:true}).focus();await page.keyboard.press('Escape')}
     else await enter(button('Home appearance'));
     await expect(panel).toHaveCount(0);await expect(button('Home appearance')).toBeFocused();
    }
   }else if(groupId==='H-QUERY'){
    if(key==='query-literalphrase-case-spaces'){
     await search().fill('  UNREAD literal 1  ');await search().blur();
     await expect.poll(async()=>(await state()).view.workHomeQuery).toBe('  UNREAD literal 1  ');
     await expect(card()).toHaveCount(1);assert.equal(await selectedId(),'unread-1');
    }else if(key==='query-500char-Unicode-punctuation'){
     const phrase='é🧭?.'.repeat(120);await search().fill(phrase);await search().blur();
     const value=await search().inputValue();assert.equal(value.length,500);assert.equal((await state()).view.workHomeQuery,value);
    }else if(key==='query-rapid220ms-debounce-blurflush'){
     await search().fill('a');await search().fill('unread');await search().fill('unread literal 2');
     await expect.poll(async()=>(await state()).view.workHomeQuery).toBe('unread literal 2');
     assert.equal(writes(await state(),'view.update').filter(c=>Object.hasOwn(c.args.patch,'workHomeQuery')).length,1);
     await search().fill('working literal 0');await search().blur();assert.equal((await state()).view.workHomeQuery,'working literal 0');
    }else if(key==='query-pending-unmount-flush-return'){
     await search().fill('paused literal 1');await page.evaluate(()=>window.home105.leave());
     await expect.poll(async()=>(await state()).view.workHomeQuery).toBe('paused literal 1');
     await page.evaluate(()=>window.home105.return());await expect(search()).toHaveValue('paused literal 1');
    }else{
     await search().fill('NO SUCH LITERAL');await search().blur();await expect(page.getByRole('heading',{name:'No matching work.'})).toBeVisible();
     if(key==='no-match'){await enter(button('Clear search'))}
     else if(key==='query-no-match-clear'){await enter(button('Clear search'))}
     else{await enter(button('Clear work search'));await expect(search()).toBeFocused()}
     await expect.poll(async()=>(await state()).view.workHomeQuery).toBe('');await expect(card().first()).toBeVisible();
    }
   }else if(groupId==='H-SCOPE'){
    if(key==='scope-pinned-unavailable-disabled'){
     await reset({pin:'gone',unavailable:true});await expect(page.getByRole('combobox',{name:'Work scope'})).toBeDisabled();
     await expect(page.getByRole('option',{name:'Unavailable workspace'})).toHaveCount(1);
     await expect(button('Show all work')).toHaveCount(0);await expect(button('New chat')).toBeDisabled();
    }else if(key==='scope-unavailable-showall'){
     await reset({view:{workHomeScope:'w1'},unavailable:true});await expect(page.getByRole('alert')).toContainText('workspace is unavailable');
     await enter(button('Show all work'));assert.equal((await state()).view.workHomeScope,'all');
     await expect(card().first()).toBeVisible();await expect(button('New chat')).toBeEnabled();
    }else if(key==='scope-confirmed-openworkspace'){
     await page.getByRole('combobox',{name:'Work scope'}).selectOption('w1');await enter(button('Open workspace'));
     assert.deepEqual((await state()).calls.at(-1),{action:'INERT_BROWSE',args:['workspace','w1']});
    }else{
     const target=key==='scope-managed'?'managed':key==='scope-all'?'all':'w2';
     await setView({workHomeScope:'w1',workHomeQuery:'old',workHomePages:{idle:1}});
     await page.getByRole('combobox',{name:'Work scope'}).selectOption(target);
     const s=await state();assert.equal(s.view.workHomeScope,target);assert.equal(s.view.workHomeQuery,'');assert.deepEqual(s.view.workHomePages,{});
     assert.equal(s.snapshot.selectedSessionId,'draft-owner');
     if(target==='w2')assert.equal(s.snapshot.workHomeContext.workspace.path,'/literal/B');
    }
   }else if(groupId==='H-NEW'){
    const suffix=key.slice(4);
    if(suffix==='contextmissing-disabled'){await reset({contextMissing:true});await expect(button('New chat')).toBeDisabled()}
    else{
     const scope=suffix==='managed'?'managed':['confirmedworkspace','resultsloading-contextconfirmed'].includes(suffix)?'w1':'all';
     await reset({view:{workHomeScope:scope},...(suffix==='authoritativeempty-welcome'?{counts:Object.fromEntries(kinds.map(k=>[k,0]))}:{})});
     if(suffix==='resultsloading-contextconfirmed'){
      await cfg({holdPage:true});await search().fill('unread');await button('New chat').click();
      await expect(button('New chat')).toBeEnabled();
     }else await enter(button(suffix==='authoritativeempty-welcome'?'Start a chat':'New chat'));
     const intents=writes(await state(),'INERT_NEW_CHAT_INTENT');assert.equal(intents.length,1);
     assert.deepEqual(intents[0].args,scope==='w1'?{workspaceId:'w1',workspace:'/literal/A',location:{kind:'workspace'}}:{location:{kind:'managed'}});
    }
   }else if(key.startsWith('filter-')){
    await setView({workHomeQuery:'literal',workHomePages:{working:1},navPinned:true});
    const beforeFilter=(await state()).view;
    if(key==='filter-clear'){await enter(filter('working'));await enter(button('Clear status filter'));assert.equal((await state()).view.workHomeFilter,'all')}
    else{
     const kind=key.slice(7);await enter(filter(kind));assert.equal((await state()).view.workHomeFilter,kind);
     await expect(filter(kind)).toHaveAttribute('aria-pressed','true');
     if(kind!=='all'){
      const current=(await state()).snapshot.workHome.groups[kind];await expect(card()).toHaveCount(current.items.length);
      assert.deepEqual(await card().evaluateAll(ns=>ns.map(n=>n.dataset.sessionId)),current.items.map(r=>r.id));
     }
    }
    const result=await state();for(const k of ['workHomeQuery','workHomePages','navPinned'])assert.deepEqual(result.view[k],beforeFilter[k]);
    assert.equal(writes(result,'attention.read').length,0);
    for(const kind of kinds)await expect(filter(kind).locator('span')).toHaveCount(kind==='idle'?0:1);
   }else if(key.startsWith('group-')){
    const kind=key.slice(6);
    for(const mode of ['brief','studio']){
     await reset({view:{workHomeView:mode},pageSize:10});const expected=kind==='idle'?(mode==='brief'?4:6):mode==='brief'?3:4;
     await expect(group(kind).locator('.a-work-card')).toHaveCount(expected);
     await expect(group(kind).locator('.a-work-group-heading>span')).toHaveCount(kind==='idle'?0:1);
     if(kind!=='idle')await expect(group(kind).locator('.a-work-group-heading>span')).toHaveText('8');
     assert.ok((await group(kind).locator('.a-work-card').evaluateAll(ns=>ns.map(n=>n.dataset.kind))).every(k=>k===kind));
     assert.equal(writes(await state(),'attention.read').length,0);
     row.probes.push({mode,kind,preview:expected,total:8});
    }
    await reset({view:{workHomeFilter:kind},counts:{[kind]:0}});
    await expect(group(kind)).toContainText(({attention:'Nothing needs your attention.',unread:'No unread responses.',working:'Nothing running right now.',waiting:'No verified chat dependencies waiting.',paused:'No paused or stopped chats.',idle:'Your saved chats will appear here.'})[kind]);
   }else if(key.startsWith('all-')){
    const kind=key.slice(4);await enter(group(kind).getByRole('button',{name:new RegExp('^See all '+titles[kind].toLowerCase())}));
    assert.equal((await state()).view.workHomeFilter,kind);await expect(group(kind).locator('.a-work-card')).toHaveCount(5);
    await expect(group(kind).locator('.a-work-pagination')).toContainText('1–5 of 8');assert.equal(writes(await state(),'attention.read').length,0);
   }else if(key.startsWith('composition-')){
    if(key==='composition-brief-up-to-date-workingretained'){
     await reset({counts:{attention:0,unread:0}});await expect(page.getByRole('heading',{name:'You’re up to date.'})).toBeVisible();await expect(group('working')).toBeVisible();
    }else if(key==='composition-focus-selectedempty-othernonzero'){
     await reset({view:{workHomeView:'focus',workHomeFilter:'attention'},counts:{attention:0}});
     await expect(page.getByText('Nothing needs your attention.',{exact:true})).toBeVisible();await expect(card()).toHaveCount(0);
    }else{
     await reset({view:{workHomeView:key==='composition-studio-sixgroups'?'studio':'brief'}});
     for(const kind of kinds)await expect(group(kind)).toBeVisible();
    }
   }else if(groupId==='H-PAGES'){
    await setView({workHomeFilter:'idle'});const next=group('idle').getByRole('button',{name:'Next',exact:true}),prev=group('idle').getByRole('button',{name:'Previous',exact:true});
    if(key==='page-first-last-disabled'){await expect(prev).toBeDisabled();await enter(next);await expect(next).toBeDisabled();await expect(prev).toBeEnabled()}
    else if(key==='page-independent-cursors'){
     await setView({workHomePages:{working:1},workHomeFilter:'idle'});await enter(next);
     assert.deepEqual((await state()).view.workHomePages,{working:1,idle:1});
    }else{
     await enter(next);await expect(group('idle').locator('.a-work-card').first()).toHaveAttribute('data-session-id','idle-5');
     if(key==='page-previous'){await enter(prev);await expect(group('idle').locator('.a-work-card').first()).toHaveAttribute('data-session-id','idle-0')}
    }
    await expect(key==='page-previous'?prev:next).toBeFocused();
    await expect(group('idle').locator('.a-work-pagination')).toContainText(key==='page-previous'?'1–5 of 8':'6–8 of 8');
    const disabled=key==='page-previous'?prev:next,count=writes(await state(),'view.update').length;
    await enter(disabled);assert.equal(writes(await state(),'view.update').length,count,'Disabled page edge never requests another page');
    const disabledPaint=await disabled.evaluate(n=>({opacity:getComputedStyle(n).opacity,cursor:getComputedStyle(n).cursor}));
    assert.equal(disabledPaint.opacity,'0.45');assert.equal(disabledPaint.cursor,'default');row.probes.push({disabledPaint});
    assert.equal(writes(await state(),'attention.read').length,0);
   }else if(groupId==='H-FOCUS'){
    await reset({view:{workHomeView:'focus',workHomeFilter:'unread'},counts:{unread:7},pageSize:3});
    const next=()=>button('Next Focus item'),prev=()=>button('Previous Focus item');
    if(key==='focus-dom-seeall-FocusToBrief'){
     await enter(button('See all 7'));assert.equal((await state()).view.workHomeView,'brief');assert.equal((await state()).view.workHomeFilter,'unread');
    }else if(key==='focus-dom-query-scope-age-reset-othermode'){
     for(const change of [{workHomeQuery:'unread'},{workHomeScope:'managed'},{navAge:'24h'}]){
      await setup({view:{workHomeView:'focus',workHomeFilter:'unread'},counts:{unread:7},pageSize:3});
      await page.evaluate(()=>sessionStorage.removeItem('amplifier.work-home-focus.v1'));
      await reset({view:{workHomeView:'focus',workHomeFilter:'unread'},counts:{unread:7},pageSize:3});
      await enter(next());assert.equal(await selectedId(),'unread-1');
      await setView({workHomeView:'brief',...change});await enter(button('Focus'));assert.equal(await selectedId(),'unread-0');
      row.probes.push({change});
     }
     await setView({workHomeQuery:'NO SUCH'});await setView({workHomeQuery:''});assert.equal(await selectedId(),'unread-0');
    }else if(key==='focus-dom-latepage-currentdirectionalfocus'){
     await enter(next());await enter(next());await cfg({holdPage:true});await enter(next());
     assert.equal((await state()).snapshot.navigationResourcePending.workHome.status,'pending');
     await expect(card()).toHaveCount(0);await expect(page.getByRole('heading',{name:'A fresh place to begin.'})).toHaveCount(0);
     await setView({workHomeQuery:'NO SUCH'});await page.evaluate(()=>window.home105.releasePage({index:0}));
     await expect(card()).toHaveCount(0);
     await page.evaluate(()=>window.home105.releasePage({index:1}));
     await expect(page.getByRole('heading',{name:'No matching work.'})).toBeVisible();
     // Current response restores direction only while the same gesture owns it.
     await page.evaluate(()=>sessionStorage.removeItem('amplifier.work-home-focus.v1'));
     await reset({view:{workHomeView:'focus',workHomeFilter:'unread'},counts:{unread:7},pageSize:3});
     await enter(next());await enter(next());await cfg({holdPage:true});await enter(next());
     await page.evaluate(()=>window.home105.releasePage());await expect(next()).toBeFocused();assert.equal(await selectedId(),'unread-3');
     for(const action of ['search','blank','removed-control','blur','hidden','group']){
      await page.evaluate(()=>sessionStorage.removeItem('amplifier.work-home-focus.v1'));
      await reset({view:{workHomeView:'focus',workHomeFilter:'unread'},counts:{unread:7},pageSize:3});
      await enter(next());await enter(next());await cfg({holdPage:true});await enter(next());
      if(action==='search')await search().focus();
      if(action==='blank')await page.locator('h1').click();
      if(action==='removed-control')await page.evaluate(()=>{const n=document.createElement('button');document.body.append(n);n.focus();n.remove()});
      if(action==='blur')await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
      if(action==='hidden')await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
      if(action==='group')await setView({workHomeFilter:'working'});
      await page.evaluate(()=>window.home105.releasePage());
      if(action==='search')await expect(search()).toBeFocused();
      else await expect(next()).not.toBeFocused();
      if(action!=='group')assert.equal(await selectedId(),'unread-3');
      else assert.equal(await selectedId(),'working-0');
      row.probes.push({cancelRestoreBy:action});
     }
    }else{
     await expect(prev()).toBeDisabled();await expect(page.getByRole('navigation',{name:'Browse Focus items'}).getByRole('status')).toContainText('1 of 7');
     const moves=key==='focus-dom-last-startagain'?6:key==='focus-dom-next-within-crosspage'||key==='focus-dom-previous-first-interior-boundary'?3:1;
     for(let i=0;i<moves;i++)await enter(next());
     await expect(page.getByRole('navigation',{name:'Browse Focus items'}).getByRole('status')).toContainText((moves+1)+' of 7');
     assert.equal(await selectedId(),'unread-'+moves);
     if(key==='focus-dom-previous-first-interior-boundary'){await enter(prev());assert.equal(await selectedId(),'unread-2');await expect(prev()).toBeFocused()}
     if(key==='focus-dom-last-startagain'){await enter(button('Start Focus pass again'));assert.equal(await selectedId(),'unread-0')}
     row.AX=await page.getByRole('navigation',{name:'Browse Focus items'}).ariaSnapshot();
     const live=page.getByRole('navigation',{name:'Browse Focus items'}).getByRole('status');
     await expect(live).toHaveAttribute('aria-live','polite');await expect(live).toHaveAttribute('aria-atomic','true');
     await expect(live).toContainText(await card().locator('h3').textContent());
    }
    assert.equal(writes(await state(),'attention.read').length,0);
   }else if(groupId==='H-CARDS'){
    await reset({view:{workHomeFilter:'attention'},counts:Object.fromEntries(kinds.map(k=>[k,k==='attention'?1:0]))});
    const all=(await state()).records;const record=all[0];let expected;
    if(key.startsWith('card-')){
     const k=key.slice(5),label={question:'Answer requested',approval:'Approval requested',blocked:'Work blocked',other:'Needs attention'}[k];
     const kind=label?'attention':k;
     await page.evaluate(({record,kind,label})=>window.home105.records([{...record,kind,activity:{kind,label:label||kind}}]),{record,kind,label});
     await setView({workHomeFilter:kind});
     expected={question:'Review question',approval:'Review approval',blocked:'See what’s blocked',other:'See what needs you',unread:'Read response',working:'View progress',waiting:'View dependencies',paused:'Open chat',idle:'Continue chat'}[k];
     const open=card().getByRole('button',{name:new RegExp(expected)});await enter(open);
     assert.deepEqual(writes(await state(),'session.select').map(c=>c.args),[{id:record.id}]);
     assert.equal(writes(await state(),'attention.read').length,0);
    }else if(key==='meta-managed-vs-workspace'){
     for(const kind of ['managed','workspace']){
      await page.evaluate(({record,kind})=>window.home105.records([{...record,location:{kind},workspaceName:'Literal project'}]),{record,kind});
      await expect(card()).toContainText(kind==='managed'?'No workspace':'Literal project');
     }
    }else if(key==='meta-known-vs-missing-invalidtime'){
     for(const at of [1700000000,0,-1,null,'invalid',Infinity,9e30]){
      await page.evaluate(({record,at})=>window.home105.records([{...record,recentActivityAt:at,createdAt:at}]),{record,at});
      await expect(card()).toBeVisible();if(typeof at==='number'&&Number.isFinite(at)&&at>0&&Number.isFinite(new Date(at*1000).getTime()))await expect(card().locator('time')).toHaveCount(1);
      else await expect(card().locator('time')).toHaveCount(0);
      row.probes.push({at:String(at)});
     }
    }else if(key==='meta-retained-updating-not-staleAnswer'){
     await page.evaluate(record=>window.home105.records([{...record,navigationActivityRetained:true}]),record);
     await expect(card()).toContainText('Updating status…');await expect(card()).not.toContainText('Answer requested');
    }else{
     await page.evaluate(record=>window.home105.records([{...record,title:'Duplicate 🧭 '+('long '.repeat(30)),description:undefined},
      {...record,id:'other-literal',title:'Duplicate 🧭 '+('long '.repeat(30)),description:'literal extra'}]),record);
     await expect(card()).toHaveCount(2);await expect(card().nth(1)).toContainText('literal extra');row.AX=await page.locator('.a-adaptive-home').ariaSnapshot();
    }
    if(key.startsWith('meta-')){
     for(const width of [1440,390])for(const detail of ['minimal','detailed']){
      await page.setViewportSize({width,height:900});
      await page.evaluate(detail=>window.home105.presentation({interfaceDetail:detail}),detail);
      await visibleAction(row,card().first().getByRole('button',{name:/Review question|See what needs you/}),'metadata '+width+' '+detail);
      assert.equal((await measure(row,'metadata-'+width+'-'+detail)).paneOverflow,false);
     }
    }
   }else if(groupId==='H-READ'){
    await reset({view:{workHomeFilter:'unread'},counts:{unread:2}});
    const read=()=>button('Mark response reviewed: unread literal 0');
    if(key==='read-noreceipts-hide-passfilter-neverread'){
     await page.evaluate(()=>window.home105.records(window.home105.state().records.map(r=>({...r,read:true}))));
     await expect(read()).toHaveCount(0);await enter(filter('working'));assert.equal(writes(await state(),'attention.read').length,0);
    }else if(key==='read-refused-thrown-error'){
     for(const mode of ['refused','throw']){
      await reset({view:{workHomeFilter:'unread'},counts:{unread:2},readMode:mode});await enter(read());
      await expect(card().first().getByRole('alert')).toContainText(mode==='refused'?'Literal read refused':'Literal read failed');
      assert.equal((await state()).records.find(r=>r.id==='unread-0').read,undefined);
     }
     await reset({view:{workHomeFilter:'unread'},counts:{unread:2},readMode:'held'});await enter(read());
     await page.evaluate(()=>window.home105.records(window.home105.state().records.map(r=>r.id==='unread-0'?{...r,fingerprint:'fp:NEWER'}:r)));
     await page.evaluate(()=>window.home105.readReply('refused'));
     await expect(card().first().getByRole('alert')).toHaveCount(0);await expect(read()).toBeEnabled();
    }else{
     if(key==='read-busy-doubleactivate')await cfg({readMode:'held'});
     await enter(read());const calls=writes(await state(),'attention.read');assert.equal(calls.length,1);
     assert.deepEqual(calls[0].args,{ids:['completion:unread-0'],fingerprints:{'completion:unread-0':'fp:unread-0'}});
     if(key==='read-busy-doubleactivate'){
      await expect(read()).toBeDisabled();await expect(read()).toContainText('Saving…');
      await page.keyboard.press('Enter');assert.equal(writes(await state(),'attention.read').length,1);
      await page.evaluate(()=>window.home105.records(window.home105.state().records.map(r=>r.id==='unread-0'?{...r,fingerprint:'fp:NEWER'}:r)));
      await page.evaluate(()=>window.home105.readReply());await expect(read()).toBeEnabled();
      assert.equal((await state()).records.find(r=>r.id==='unread-0').read,undefined);
     }else await expect(read()).toHaveCount(0);
     assert.equal((await state()).records.find(r=>r.id==='unread-1').read,undefined);
     if(key==='read-success-exactread'){
      assert.equal((await state()).snapshot.workHome.groups.unread.total,1);
      assert.equal((await state()).snapshot.workHome.groups.idle.total,9);
     }
    }
   }else if(groupId==='H-RESOURCE'){
    if(key==='resource-cold-absent-pending'){
     await reset({cold:true,pending:'pending'});await expect(page.getByText('Loading your work…',{exact:true})).toBeVisible();await expect(card()).toHaveCount(0);
     await cfg({cold:false,pending:null});await expect(card().first()).toBeVisible();
    }else if(key==='resource-retained-matching-refresh'){
     const before=await selectedId();await cfg({pending:'pending',retained:true});assert.equal(await selectedId(),before);
     await expect(page.getByText('Loading your work…',{exact:true})).toHaveCount(0);
    }else if(key==='resource-failed-alert-retry-retained'){
     await cfg({pending:'retry',retained:true});await expect(page.getByRole('alert')).toContainText('Could not update your work.');
     await expect(card().first()).toBeVisible();await enter(button('Retry your work'));await expect(page.getByRole('alert')).toHaveCount(0);
     assert.equal(writes(await state(),'resource.read').length,1);
    }else if(key==='resource-retry-fail-success-double'){
     await cfg({pending:'retry',refreshMode:'held'});await enter(button('Retry your work'));await expect(button('Retry your work')).toBeDisabled();
     await page.keyboard.press('Enter');assert.equal(writes(await state(),'resource.read').length,1);
     await page.evaluate(()=>window.home105.refreshReply('throw'));await expect(page.getByRole('alert')).toContainText('Literal delayed refresh failed');
     await cfg({refreshMode:null});await enter(button('Retry your work'));await expect(page.getByRole('alert')).toHaveCount(0);
    }else{
     for(const boundary of ['scope','query','unmount']){
      await reset({pending:'retry',refreshMode:'held'});await enter(button('Retry your work'));
      if(boundary==='unmount'){await page.evaluate(()=>window.home105.leave());await page.evaluate(()=>window.home105.refreshReply('throw'));await page.evaluate(()=>window.home105.return())}
      else{await setView(boundary==='scope'?{workHomeScope:'w1'}:{workHomeQuery:'unread'});await page.evaluate(()=>window.home105.refreshReply('throw'))}
      await expect(page.getByText('Literal delayed refresh failed',{exact:false})).toHaveCount(0);row.probes.push({boundary});
     }
    }
   }else if(groupId==='H-PERSIST'){
    if(key==='scroll'){
     await page.setViewportSize({width:390,height:500});await reset({view:{workHomeView:'studio'},counts:Object.fromEntries(kinds.map(k=>[k,25]))});
     const pane=page.locator('.a-adaptive-home');assert.ok(await pane.evaluate(n=>n.scrollHeight>n.clientHeight));
     await pane.evaluate(n=>{n.scrollTop=400;n.dispatchEvent(new Event('scroll'))});assert.equal(await pane.evaluate(n=>n.scrollTop),400);
     await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));await page.evaluate(()=>window.home105.leave());await page.evaluate(()=>window.home105.return());
     await expect.poll(()=>pane.evaluate(n=>n.scrollTop)).toBe(400);
     for(const change of [{workHomeQuery:'literal'},{workHomeScope:'managed'},{workHomeFilter:'working'},{navAge:'24h'},{workHomePages:{working:1}},{workHomeView:'brief'}]){
      await pane.evaluate(n=>{n.scrollTop=200;n.dispatchEvent(new Event('scroll'))});
      await setView(change);await expect.poll(()=>pane.evaluate(n=>n.scrollTop)).toBe(0);
      row.probes.push({readingKeyChange:change});
     }
     for(const corrupt of ['{not-json',JSON.stringify({key:'wrong',top:900}),JSON.stringify({key:'wrong',top:'invalid'})]){
      await page.evaluate(value=>{window.home105.leave();sessionStorage.setItem('amplifier.work-home-reading.v1',value)},corrupt);
      await page.evaluate(()=>window.home105.return());await expect.poll(()=>pane.evaluate(n=>n.scrollTop)).toBe(0);
     }
     await page.evaluate(()=>{
      window.home105.leave();const storage=window.sessionStorage;
      window.home105.restoreStorage=()=>Object.defineProperty(window,'sessionStorage',{value:storage,configurable:true});
      Object.defineProperty(window,'sessionStorage',{get(){throw Error('Literal denied storage')},configurable:true});
     });
     await page.evaluate(()=>window.home105.return());await expect(card().first()).toBeVisible();
     await page.evaluate(()=>window.home105.restoreStorage());
    }else{
     await reset({client:'a'});await enter(button('Studio'));await search().fill('unread');await search().blur();
     await reset({client:'b'});await enter(button('Focus'));await search().fill('working');await search().blur();
     await reset({client:'a',resume:true});assert.equal((await state()).view.workHomeView,'studio');await expect(search()).toHaveValue('unread');
     await reset({client:'b',resume:true});assert.equal((await state()).view.workHomeView,'focus');await expect(search()).toHaveValue('working');
     row.tier='COMPONENT PRIVATE STORAGE NAMESPACES, NOT FULL APP HTTP/SSE OR TWO BROWSER CLIENTS';row.status='PARTIAL';
    }
   }else if(groupId==='H-APPEARANCE'){
    const token=key.slice('appearance-'.length);
    const name=token.split('-')[0].toLowerCase(),mapped={referencelight:'reference',DigitalRain:'digital-rain'};
    if(['Reference-light','Reference-dark'].includes(token))await appearance(row,'reference',[token.endsWith('light')?'light':'dark']);
    else if(token.endsWith('light-dark')){
     const file={Default:'default',Graphite:'graphite',Aurora:'aurora',Ready:'ready',DigitalRain:'digital-rain',Lightline:'lightline',Atelier:'atelier'}[token.split('-')[0]];
     await appearance(row,file,['light','dark']);
    }else if(token==='3detail-levels-independent-workdetail'){
     for(const interfaceDetail of ['minimal','standard','detailed'])for(const executionDetail of ['minimal','standard','detailed']){
      await reset({presentation:{interfaceDetail,executionDetail},view:{workHomeView:'studio'}});
      await expect(button('Studio')).toHaveAttribute('aria-pressed','true');await expect(button('New chat')).toBeEnabled();
      row.probes.push({interfaceDetail,executionDetail,...await measure(row,'detail')});
      assert.equal((await measure(row,'detail-contained')).paneOverflow,false);
      await visibleAction(row,button('Home appearance'),'detail Display');
     }
    }else if(token==='comfortable-compact'){
     for(const density of ['comfortable','compact']){
      await reset({presentation:{density},view:{workHomeView:'studio'},pending:'retry'});
      await expect(button('Retry your work')).toBeVisible();await enter(button('Home appearance'));await expect(button('Close home appearance')).toBeVisible();
      row.probes.push({density,...await measure(row,density)});
      assert.equal((await measure(row,'density-contained')).paneOverflow,false);await visibleAction(row,button('Close home appearance'),'density Close');
     }
    }else if(token==='320CSS-200percenttext-spacing'){
     await page.setViewportSize({width:320,height:900});await reset({view:{workHomeView:'studio'},pending:'retry'});
     const before=await measure(row,'before');
     const treatment='#amp-one{--a-text-base:28px;--a-text-sm:26px;--a-text-xs:24px;--a-text-lg:32px}#amp-one *{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}#amp-one p{margin-bottom:2em!important}';
     row.treatmentSha256=createHash('sha256').update(treatment).digest('hex');await page.addStyleTag({content:treatment});
     await enter(button('Home appearance'));await expect(button('Close home appearance')).toBeVisible();
     await visibleAction(row,button('Close home appearance'),'2xnewmounted Close');
     await visibleAction(row,page.getByRole('combobox',{name:'Starting work view'}),'2xnewmounted select');
     await enter(button('Close home appearance'));await enter(filter('working'));await expect(card().first()).toBeVisible();
     const after=await measure(row,'320spacing-rootfont28');assert.ok(parseFloat(after.font)/parseFloat(before.font)>=1.99);
     assert.equal(after.documentOverflow,false);
     row.overflowNodes=await page.locator('.a-adaptive-home').evaluate(pane=>[...pane.querySelectorAll('*')].map(n=>{
      const r=n.getBoundingClientRect();return {tag:n.tagName,class:n.className,text:n.textContent?.slice(0,90),x:r.x,right:r.right,width:r.width,
       scroll:n.scrollWidth,client:n.clientWidth,font:getComputedStyle(n).fontSize,whiteSpace:getComputedStyle(n).whiteSpace};
     }).filter(r=>r.right>innerWidth+1||r.x< -1||r.scroll>r.client+2).slice(0,35));
     assert.equal(after.paneOverflow,false);
     row.probes.push({treatment:'Root font28 literal style; text spacing on new mounted Display, not browser zoom',before});
    }else{
     await page.emulateMedia({forcedColors:'active',reducedMotion:'reduce'});await reset({view:{workHomeView:'focus'},pending:'retry'});
     await expect(button('Retry your work')).toBeVisible();await expect(button('Next Focus item')).toBeVisible();
     row.media=await page.evaluate(()=>({forced:matchMedia('(forced-colors: active)').matches,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches}));
     assert.deepEqual(row.media,{forced:true,reduced:true});await page.emulateMedia({forcedColors:'none',reducedMotion:'reduce'});
    }
   }else throw Error('Missing executable handler '+id);
   row.after=await state();noEffects(row.after);
   if(row.status!=='PARTIAL')row.status='PASS';
  }catch(e){row.status='FAIL';row.error=e.message}
  await save();
 }
 report.summary={selected:freeze.leaves.length,executed:report.cases.length,
  statusCounts:report.cases.reduce((a,r)=>(a[r.status]=(a[r.status]||0)+1,a),{}),pageErrors:report.pageErrors.length,forbidden:report.forbidden.length};
 console.log(JSON.stringify({summary:report.summary,failures:report.cases.filter(r=>r.status!=='PASS').map(r=>({id:r.id,status:r.status,error:r.error}))}));
 if(!process.env.HOME105_FILTER)assert.deepEqual(report.cases.map(r=>r.id).sort(),freeze.leaves.map(r=>r[0]).sort());
 else report.limits.push('FOCUSED SUBSET ONLY: not full105 execution');
 if(report.cases.some(r=>r.status!=='PASS')||report.pageErrors.length||report.forbidden.length)process.exitCode=1;
}finally{
 await browser?.close();await vite?.close();report.closure={browserDisconnected:browser?!browser.isConnected():true,listenerClosed:!vite?.httpServer?.listening};
 report.finishedAt=new Date().toISOString();await save();
}