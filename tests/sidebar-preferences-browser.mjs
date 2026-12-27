// Mounted production App with synthetic HTTP/SSE peers. This qualifies client
// interaction/storage, not an installed host, provider, device or PWA lifecycle.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';
import {workGroups} from '../src/work-status.js';
import {sameScope,shellScope} from '../src/shell/resources.js';

const output=process.env.AMPLIFIER_TEST_ARTIFACTS||'output/sidebar-preferences';
const account='sidebar-browser-account',host='fixture-shell-host';
const storageKey='amplifier.sidebar.v1:'+account;
const report={scope:'mounted production App; synthetic host/action/resource receipts',cases:[],errors:[],external:[],staleRequests:[]};
let vite,browser,currentCase='initial launch';
await mkdir(output,{recursive:true});
try{
 const root=fileURLToPath(new URL('../',import.meta.url));
 vite=await createServer({configFile:false,root,server:{host:'127.0.0.1',port:0,hmr:false},
  optimizeDeps:{include:['react','react-dom/client','react/jsx-dev-runtime']}});
 await vite.listen();
 const origin=new URL(vite.resolvedUrls.local[0]).origin;
 browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
  ?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{})});
 async function open(context,{principal=account,defaultPinned=false,runtimeHost=host,appOrigin=origin,restoreFailure=false,home=false}={}){
  const page=await context.newPage(),calls=[],attachments=[],confirmation={fail:false,reads:0};
  const runtime=value=>{
   if(Array.isArray(value))return value.map(runtime);
   if(!value||typeof value!=='object')return value;
   return Object.fromEntries(Object.entries(value).map(([key,item])=>[key,key==='hostInstanceId'&&item===host?runtimeHost:runtime(item)]));
  };
  const chats=['a','b','c','d'].map(id=>({id,title:'Sidebar '+id.toUpperCase(),sessionKind:'root',status:'idle',
   historyManaged:true,historyLoaded:true,workspace:'/fixture',workspaceId:'project',workspaceName:'Fixture',
   messages:[],workers:[],recentActivityAt:Date.now()/1000}));
  const defaults=()=>({setupJourney:'done',workSurface:home?'home':'chat',navPinned:defaultPinned,navExpanded:false,navMode:'browse',navAge:'all'});
  const state={revision:1,settings:{workspace:'/fixture',suggestedMessages:false},runtime:{available:true},view:defaults(),
   instanceBranding:{name:'Amplifier - fixture:8765'},sessions:chats,selectedSessionId:'a',selectedWorkspaceId:'project',
   workspaces:[{id:'project',name:'Fixture',path:'/fixture',available:true}],canvas:{open:false},
   setup:{providers:[{id:'fixture',module:'provider-fixture',config:{default_model:'fixture-model'}}],providersLoadedAt:1,providersWorkspace:'/fixture'},
   attention:{items:[],sessions:{}},pinnedNavigation:{items:[{kind:'session',id:'a',row:chats[0]}],total:1,pages:1}};
  const fixture=createShellHttpFixture(()=>state,{resourceValue:(name,value,input)=>{
   if(name==='workspaceShortcuts')return {workspaceShortcuts:[{workspaceId:'project',name:'Fixture',path:'/fixture',chatCount:4}]};
   if(name.startsWith('workStatus')){
    const kind=Object.keys(workGroups).find(key=>workGroups[key].resource===name),idle=kind==='idle';
    return {[name]:{items:idle?chats:[],total:idle?4:0,pages:1,index:0,requestedIndex:0,start:0,end:idle?4:0,
     workScope:'all',scope:{age:input.view.navAge||'all'}}};
   }
   return value;
  },contextValue:(value)=>({...value,workHomePinnedScope:'all',navigationActivityById:{}})});
  const snapshot=()=>{const value=runtime(fixture.state());return {...value,client:{...value.client,historyScope:principal}}};
  page.on('pageerror',error=>report.errors.push(error.message));
  await page.addInitScript(installFixtureEvents);
  await page.route('**/*',async route=>{
   const request=route.request(),url=new URL(request.url());
   try{
   if(url.origin!==appOrigin){report.external.push(url.href);return route.abort()}
   // The second browser origin uses the identical fixture asset server. Its
   // localStorage is genuinely separate; no DNS/listener/network setup is needed.
   if(!url.pathname.startsWith('/api/'))return appOrigin===origin?route.continue()
    :route.fulfill({response:await route.fetch({url:origin+url.pathname+url.search})});
   if(url.pathname==='/api/clients/attach'){
    const body=request.postDataJSON(),reply=fixture.response(request);attachments.push(body);
    // Deliberately fresh presentation on every attach, including reload. A
    // successful restore cannot be an accidental fixture-side view resume.
    state.view=defaults();state.revision++;
    return route.fulfill({json:{...runtime(reply),historyScope:principal,resumedClientId:body.resumeClientId}});
   }
   if(url.pathname==='/api/actions'&&request.method()==='GET')return route.fulfill({json:
    ['view.update','shell.command','shell.view.update','session.select','session.draft'].map(name=>({name}))});
   if(['/api/shell','/api/shell/resources'].includes(url.pathname)){
    const requested=url.pathname==='/api/shell/resources'?request.postDataJSON().scope:JSON.parse(url.searchParams.get('scope'));
    const current=shellScope(state);
    if(!sameScope(requested,current)){
     // A previously issued resource read may arrive after session.select. The
     // production server refuses that old query; never feed it to an adapter
     // which correctly asserts that its accepted demand is current.
     const evidence={case:currentCase,path:url.pathname,requested,current};
     report.staleRequests.push(evidence);console.log(JSON.stringify({staleRequest:evidence}));
     return route.fulfill({status:409,json:{error:'Synthetic demand scope changed'}});
    }
   }
   const reply=fixture.response(request);if(reply!==undefined)return route.fulfill({json:runtime(reply)});
   if(url.pathname==='/api/state'){
    if(confirmation.fail){confirmation.reads++;return route.abort('failed')}
    return route.fulfill({json:snapshot()});
   }
   if(url.pathname!=='/api/actions')return route.fulfill({json:{ok:true}});
   const body=request.postDataJSON();calls.push(body);let action=body.action,args=body.args||{};
   if(restoreFailure&&action==='view.update'&&Object.hasOwn(args.patch||{},'navPinned'))return route.abort('failed');
   if(action==='shell.command'){action=args.action;args=args.args||{}}
   if(['view.update','shell.view.update'].includes(action)){state.view={...state.view,...args.patch};state.revision++}
   if(confirmation.fail&&action==='view.update')return route.fulfill({json:{accepted:true,stateRevision:state.revision,hostInstanceId:runtimeHost}});
   if(action==='session.select'){state.selectedSessionId=args.id;state.revision++}
   if(action==='session.draft'){state.selectedSessionId=null;state.attachmentDraftId='fresh-draft';state.revision++}
   return route.fulfill({json:{accepted:true,state:snapshot()}});
   }catch(error){
    const evidence={case:currentCase,path:url.pathname,current:shellScope(state),message:error.stack};
    report.errors.push(evidence);console.error(JSON.stringify({fixtureFailure:evidence}));
    return route.fulfill({status:500,json:{error:'Synthetic fixture failed; see retained request evidence'}});
   }
  });
  await page.goto(appOrigin);await expect(page.locator('#navigation-toggle')).toBeVisible();
  return {page,state,calls,attachments,snapshot,confirmation};
 }
 const saved=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)||'null'),storageKey);
 const visibleRail=async nav=>{
  // The unpinned outer slot deliberately has zero width. Its normal-width rail
  // is the visible overlay: assert real geometry and hit testing, not just
  // data-peeking or an ancestor's attributes.
  const rail=nav.locator('.a-nav-rail');await expect(rail).toBeVisible();
  await expect.poll(()=>rail.evaluate(node=>{
   const r=node.getBoundingClientRect(),style=getComputedStyle(node);
   const control=node.querySelector('button:not(:disabled)'),c=control?.getBoundingClientRect();
   const hit=c&&document.elementFromPoint(c.left+c.width/2,c.top+c.height/2);
   return r.width>=216&&r.height>0&&r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1&&
    style.visibility==='visible'&&style.pointerEvents!=='none'&&!node.closest('[hidden],[inert]')&&!!control?.contains(hit);
  })).toBe(true);
 };
 const hiddenRail=nav=>expect(nav.locator('.a-nav-rail')).toBeHidden();
 const outside=page=>page.mouse.move(1000,500);
 // A bounded dwell beyond the 200ms close timer proves delayed non-dismissal;
 // appearance/disappearance itself always uses retrying DOM assertions.
 const dwell=page=>page.evaluate(()=>new Promise(resolve=>setTimeout(resolve,450)));
 const homeLaunch=await browser.newContext({viewport:{width:1280,height:900}});
 try{
  currentCase='fresh Home restores sidebar';
  const expected={navPinned:true,navMode:'browse',navSectionsCollapsed:['pinned','recent']};
  await homeLaunch.addInitScript(({storageKey,expected})=>localStorage.setItem(storageKey,JSON.stringify(expected)),{storageKey,expected});
  const {page}=await open(homeLaunch,{home:true});
  await expect(page.locator('[data-part="work-browser"]')).toHaveAttribute('data-view','brief');
  await visibleRail(page.locator('#workspace-navigation'));
  await expect(page.getByRole('button',{name:'Recent chats',exact:true})).toHaveAttribute('aria-expanded','false');
  assert.deepEqual(await saved(page),expected,'Home initialization preserves restored pin and disclosure choices');
  report.cases.push('fresh Home initializes its display without overwriting restored sidebar choices');
 }finally{await homeLaunch.close()}
 currentCase='initial launch';
 const context=await browser.newContext({viewport:{width:1280,height:900}});
 try{
  const {page,calls,attachments}=await open(context),toggle=page.locator('#navigation-toggle'),nav=page.locator('#workspace-navigation');
  await hiddenRail(nav);assert.equal(attachments[0].resumeClientId,undefined);
  // Keyboard is an explicit persistent toggle, independent of hover.
  await toggle.focus();await toggle.press('Enter');await visibleRail(nav);
  await expect.poll(async()=> (await saved(page))?.navPinned).toBe(true);
  const normalWidth=await nav.evaluate(node=>node.getBoundingClientRect().width);
  await toggle.press('Enter');await hiddenRail(nav);
  await expect.poll(async()=> (await saved(page))?.navPinned).toBe(false);
  await outside(page);
  const before=await saved(page),commands=calls.length;
  await toggle.hover();await visibleRail(nav);await expect(nav).toHaveAttribute('data-peeking','true');
  await expect(toggle).toHaveAccessibleName('Pin navigation open');
  await expect(nav).toHaveAttribute('data-docked','false');
  const rail=nav.locator('.a-nav-rail');
  assert.equal(Math.round(await rail.evaluate(node=>node.getBoundingClientRect().width)),Math.round(normalWidth),'normal-width overlay');
  await nav.getByRole('button',{name:'Activity view',exact:true}).hover();await dwell(page);
  await visibleRail(nav);assert.deepEqual(await saved(page),before);
  // Sidebar-owned menu stays open and takes the first Escape itself.
  const appOptions=nav.getByRole('button',{name:'App options',exact:true});
  await appOptions.click();await outside(page);await dwell(page);
  await expect(nav.getByRole('group',{name:'App options',exact:true})).toBeVisible();
  await page.keyboard.press('Escape');await expect(appOptions).toBeFocused();await visibleRail(nav);
  const openRecentFilters=async()=>{const btn=nav.getByRole('button',{name:/^Recent chat filters/});if(await btn.getAttribute('aria-expanded')!=='true')await btn.click()};
  await openRecentFilters();
  const age=nav.getByRole('slider',{name:'Show chats active within'});
  await age.focus();await outside(page);await dwell(page);
  await expect(age).toBeFocused();await visibleRail(nav);
  await page.keyboard.press('Escape');await hiddenRail(nav);await expect(toggle).toBeFocused();
  assert.deepEqual(await saved(page),before);assert.equal(calls.length,commands,'peek/focus/menu dismissal sends no actions');
  await outside(page);await toggle.hover();await visibleRail(nav);
  await outside(page);await hiddenRail(nav);
  await toggle.hover();await visibleRail(nav);await toggle.click();await outside(page);
  await visibleRail(nav);await expect(nav).toHaveAttribute('data-docked','true');
  await expect.poll(async()=> (await saved(page))?.navPinned).toBe(true);
  currentCase='programmatic A/B/A selection';
  await page.evaluate(async()=>{
   await window.amplifier.dispatch('view.update',{patch:{navPinned:false,navExpanded:false}});
   await window.amplifier.dispatch('session.select',{id:'b'});
   await window.amplifier.dispatch('view.update',{patch:{navPinned:true,navExpanded:false}});
   await window.amplifier.dispatch('session.select',{id:'a'});
  });
  await visibleRail(nav);
  await expect.poll(async()=> (await saved(page))?.navPinned).toBe(true);
  assert.equal(await page.evaluate(()=>window.amplifier.getState().view.navPinned),true,'old per-chat false cannot fight browser-wide true');
  currentCase='sidebar preference edits';
  report.cases.push('keyboard toggle; hover traversal/close delay; menu/focus retention; Escape; click pins; hover never saved or dispatched');
  await openRecentFilters();
  await age.fill('4');
  // Browser-owned disclosures use the root view, not disposable module views.
  for(const name of ['Pinned','Workspaces','Recent chats']){
   const heading=nav.getByRole('button',{name,exact:true});await expect(heading).toHaveAttribute('aria-expanded','true');
   await heading.click();await expect(heading).toHaveAttribute('aria-expanded','false');
  }
  await nav.getByRole('button',{name:'Activity view',exact:true}).click();
  const idle=nav.locator('[data-status-group="idle"]');
  await idle.getByRole('button',{name:'Show more pick up again chats',exact:true}).click();
  for(const kind of ['attention','idle'])await nav.locator(`[data-status-group="${kind}"] .a-sidebar-section-heading button`).click();
  await expect.poll(async()=> (await saved(page))?.navStatusCollapsed).toEqual(['attention','idle']);
  const unreadHeading=nav.locator('[data-status-group="unread"] .a-sidebar-section-heading button');
  await unreadHeading.click();
  await expect(unreadHeading).toHaveAttribute('aria-expanded','false');
  await expect.poll(async()=> (await saved(page))?.navStatusCollapsed).toEqual(['attention','idle']);
  await expect.poll(async()=> (await saved(page))?.navSectionsCollapsed).toEqual(['pinned','workspaces','recent']);
  await expect.poll(async()=> (await saved(page))?.navAge).toBe('14d');
  await expect(nav.locator('.a-instance-footer-label')).toHaveCount(0);
  assert.ok(!(await nav.locator('.a-work-footer').innerText()).includes('fixture:8765'));
  await expect(appOptions).toBeVisible();await expect(page.getByRole('button',{name:'Amplifier Home',exact:true}).locator('img')).toBeVisible();
  await page.screenshot({path:output+'/desktop-status.png'});
  const expected=await saved(page);
  assert.deepEqual(expected,{navPinned:true,navMode:'status',navAge:'14d',navSectionsCollapsed:['pinned','workspaces','recent'],
   navStatusExpanded:['idle'],navStatusCollapsed:['attention','idle']});
  currentCase='reload restore';
  await page.reload();await visibleRail(nav);
  await expect(nav.getByRole('button',{name:'Back to Browse',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(nav.locator('[data-status-group="unread"] .a-sidebar-section-heading button')).toHaveAttribute('aria-expanded','true');
  assert.equal(await page.evaluate(()=>window.amplifier.getState().view.navAge),'14d');
  assert.deepEqual(await saved(page),expected);
  currentCase='runtime restart restore';
  // A fresh real host attachment opens Home without workHomeView. Its Home
  // initialization must not overwrite the sidebar restored before mounting.
  const restarted=await open(context,{runtimeHost:'new-runtime-after-update',home:true});
  await expect(restarted.page.locator('[data-part="work-browser"]')).toHaveAttribute('data-view','brief');
  await visibleRail(restarted.page.locator('#workspace-navigation'));
  await expect(restarted.page.getByRole('button',{name:'Back to Browse',exact:true})).toHaveAttribute('aria-pressed','true');
  assert.equal(await restarted.page.evaluate(()=>window.amplifier.getState().client.hostInstanceId),'new-runtime-after-update');
  assert.deepEqual(await saved(restarted.page),expected,'same authenticated scope restores after runtime UUID changes');
  assert.ok(restarted.calls.some(call=>call.action==='view.update'&&call.args.patch.navPinned===true));
  await restarted.page.close();
  currentCase='different origin';
  const separate=await open(context,{appOrigin:`http://localhost:${new URL(origin).port}`,runtimeHost:'new-runtime-after-update'});
  await hiddenRail(separate.page.locator('#workspace-navigation'));
  assert.equal(await saved(separate.page),null,'different browser origin has no saved record for the same account');
  assert.equal(separate.calls.filter(call=>call.action==='view.update').length,0);
  await separate.page.close();
  currentCase='optional restore failure';
  const failed=await open(context,{restoreFailure:true});
  await expect(failed.page.locator('#navigation-toggle')).toBeVisible();
  await expect(failed.page.getByText('Your saved sidebar layout could not be confirmed.',{exact:false})).toBeVisible();
  assert.equal(failed.attachments.length,1);
  assert.equal(failed.calls.filter(call=>call.action==='view.update').length,1,'unknown restore was not replayed');
  await failed.page.getByRole('button',{name:'Dismiss sidebar layout notice'}).click();
  assert.deepEqual(await saved(failed.page),expected,'optional restore failure retains saved preferences');
  await failed.page.close();
  report.cases.push('runtime UUID changes restore same stable authenticated scope; other origin is isolated; optional unknown restore leaves mounted app usable without replay');
  currentCase='fresh launch and expansion edits';
  await nav.getByRole('button',{name:'Back to Browse',exact:true}).click();
  for(const name of ['Pinned','Workspaces','Recent chats'])await expect(nav.getByRole('button',{name,exact:true})).toHaveAttribute('aria-expanded','false');
  // Restore expansion edits as well as collapses; unrelated search is excluded.
  await nav.getByRole('button',{name:'Workspaces',exact:true}).click();
  await page.evaluate(()=>window.amplifier.dispatch('view.update',{patch:{navFilter:'private search'}}));
  await expect.poll(async()=> (await saved(page))?.navSectionsCollapsed).toEqual(['pinned','recent']);
  const fresh=await open(context,{home:true});
  await expect(fresh.page.locator('[data-part="work-browser"]')).toHaveAttribute('data-view','brief');
  assert.equal(fresh.attachments[0].resumeClientId,undefined,'a new page has no sessionStorage predecessor');
  await visibleRail(fresh.page.locator('#workspace-navigation'));
  assert.equal(await fresh.page.evaluate(()=>window.amplifier.getState().view.navFilter),undefined);
  const freshNav=fresh.page.locator('#workspace-navigation');
  await expect(freshNav.getByRole('button',{name:'Workspaces',exact:true})).toHaveAttribute('aria-expanded','true');
  await expect(freshNav.getByRole('button',{name:'Recent chats',exact:true})).toHaveAttribute('aria-expanded','false');
  await fresh.page.locator('#navigation-toggle').focus();await fresh.page.locator('#navigation-toggle').press('Enter');
  await hiddenRail(freshNav);await expect.poll(async()=> (await saved(fresh.page))?.navPinned).toBe(false);
  const closed=await open(context,{defaultPinned:true});
  await hiddenRail(closed.page.locator('#workspace-navigation'));
  assert.ok(closed.calls.some(call=>call.action==='view.update'&&call.args.patch.navPinned===false),'fresh saved closed overrides an open host default');
  await closed.page.close();
  report.cases.push('reload and fresh page without sessionStorage restore mode, age and edited disclosures; search excluded; footer text absent with icon/Home and App options retained');
  const other=await open(context,{principal:'other-sidebar-account'});
  await hiddenRail(other.page.locator('#workspace-navigation'));
  assert.equal(other.calls.filter(call=>call.action==='view.update').length,0,'other account does not restore preferences');
  await other.page.close();await fresh.page.close();
 }finally{await context.close()}
 const twoTabs=await browser.newContext({viewport:{width:1280,height:900}});
 try{
  currentCase='two stale tabs';
  const a=await open(twoTabs),toggle=a.page.locator('#navigation-toggle');
  await toggle.focus();await toggle.press('Enter');
  await expect.poll(async()=> (await saved(a.page))?.navPinned).toBe(true);
  const b=await open(twoTabs);
  await visibleRail(b.page.locator('#workspace-navigation'));
  await toggle.focus();await toggle.press('Enter');
  await expect.poll(async()=> (await saved(a.page))?.navPinned).toBe(false);
  await visibleRail(b.page.locator('#workspace-navigation'));
  await b.page.getByRole('button',{name:'Activity view',exact:true}).click();
  await expect.poll(async()=> (await saved(b.page))?.navMode).toBe('status');
  assert.equal((await saved(b.page)).navPinned,false,'stale tab mode save does not overwrite another tab close');
  const fresh=await open(twoTabs,{defaultPinned:true});
  await hiddenRail(fresh.page.locator('#workspace-navigation'));
  assert.equal(await fresh.page.evaluate(()=>window.amplifier.getState().view.navMode),'status');
  report.cases.push('two stale tabs: A closes, B changes mode without live layout sync; fresh launch retains both fields');
 }finally{await twoTabs.close()}
 const failedConfirmation=await browser.newContext({viewport:{width:1280,height:900}});
 try{
  currentCase='failed state confirmation';
  const {page,calls,confirmation}=await open(failedConfirmation);
  confirmation.fail=true;
  await page.evaluate(()=>{
   window.sidebarConfirmation=window.amplifier.dispatch('view.update',{patch:{navPinned:true}})
    .then(()=>({status:'fulfilled'}),error=>({status:'failed',message:error.message}));
  });
  // Persistence must precede awaitState's delayed fallback, not depend on it.
  await expect.poll(async()=> (await saved(page))?.navPinned).toBe(true);
  const result=await page.evaluate(()=>window.sidebarConfirmation);
  assert.equal(result.status,'failed');assert.ok(confirmation.reads>0,'post-acceptance authoritative state recovery really failed');
  assert.equal(calls.filter(call=>call.action==='view.update').length,1,'accepted preference is not replayed');
  assert.equal((await saved(page)).navPinned,true);
  report.cases.push('positive preference receipt persists before failed state confirmation/recovery; no mutation replay');
 }finally{await failedConfirmation.close()}
 for(const failure of ['blocked','corrupt','full']){
  currentCase=failure+' storage';
  const isolated=await browser.newContext({viewport:{width:1280,height:900}});
  try{
   await isolated.addInitScript(({failure,storageKey})=>{
    if(failure==='blocked')Object.defineProperty(window,'localStorage',{configurable:true,get(){throw new DOMException('Fixture storage blocked','SecurityError')}});
    if(failure==='corrupt')localStorage.setItem(storageKey,'{not JSON');
    if(failure==='full'){const write=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key===storageKey)throw new DOMException('Fixture full','QuotaExceededError');return write.call(this,key,value)}}
   },{failure,storageKey});
   const fixture=await open(isolated),nav=fixture.page.locator('#workspace-navigation'),toggle=fixture.page.locator('#navigation-toggle');
   await hiddenRail(nav);await toggle.focus();await toggle.press('Enter');await visibleRail(nav);
   await nav.getByRole('button',{name:'Activity view',exact:true}).click();
   await expect(nav.getByRole('button',{name:'Back to Browse',exact:true})).toHaveAttribute('aria-pressed','true');
   await toggle.focus();await toggle.press('Enter');await hiddenRail(nav);
   report.cases.push(failure+' storage keeps sidebar usable');
  }finally{await isolated.close()}
 }
 const touch=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 try{
  currentCase='touch modal';
  await touch.addInitScript(({storageKey})=>localStorage.setItem(storageKey,JSON.stringify({navPinned:true,navMode:'status'})),{storageKey});
  const {page}=await open(touch),nav=page.locator('#workspace-navigation'),toggle=page.locator('#navigation-toggle');
  await hiddenRail(nav);
  await toggle.hover();await dwell(page);await hiddenRail(nav);
  await toggle.tap();await visibleRail(nav);await expect(nav).toHaveAttribute('role','dialog');
  await expect(nav).toHaveAttribute('aria-modal','true');await expect(nav).not.toHaveAttribute('data-peeking','true');
  await expect(nav.getByRole('button',{name:'Back to Browse',exact:true})).toHaveAttribute('aria-pressed','true');
  assert.ok(await page.locator('[data-part="conversation"]').evaluate(node=>!!node.closest('[inert]')));
  await page.screenshot({path:output+'/touch-status.png'});
  await page.keyboard.press('Escape');await hiddenRail(nav);await expect(toggle).toBeFocused();
  assert.equal((await saved(page)).navPinned,true,'touch modal closing never overwrites desktop pin preference');
  report.cases.push('touch/coarse pointer has no hover peek; restored desktop pin does not open a modal; explicit touch and Escape preserve modal focus/inertness');
 }finally{await touch.close()}
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[]);
 report.status='PASS';console.log(JSON.stringify(report));
}catch(error){report.status='FAIL';report.case=currentCase;report.error=error.stack;throw error}
finally{
 const cleanup=await Promise.allSettled([Promise.resolve().then(()=>browser?.close()),Promise.resolve().then(()=>vite?.close())]);
 report.cleanup=cleanup.map((entry,index)=>({resource:['browser','vite'][index],status:entry.status,...(entry.status==='rejected'?{error:String(entry.reason)}:{})}));
 if(cleanup.some(entry=>entry.status==='rejected')){report.status='FAIL';process.exitCode=1}
 await writeFile(output+'/result.json',JSON.stringify(report,null,2)+'\n');
}
