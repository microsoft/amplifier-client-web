// Rendered production UI with synthetic HTTP/SSE; no model or installed-host acceptance.
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const output=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/live-activity-provenance';
await mkdir(output,{recursive:true});

// Simulate a 1-hour server/client clock skew to verify HTTP Date-header anchoring.
const SKEW_SECONDS=3600;
const serverNowSec=()=>Math.floor(Date.now()/1000)-SKEW_SECONDS;
const workStartedAt=serverNowSec()-65;

function parseElapsedSeconds(text){
 const match=/^working · (?:(\d+):)?(\d+):(\d{2})$/.exec((text||'').trim());
 assert.ok(match,`expected "working · M:SS" or "working · H:MM:SS", got ${JSON.stringify(text)}`);
 return (match[1]?Number(match[1])*3600:0)+Number(match[2])*60+Number(match[3]);
}

let state={
 revision:1,
 settings:{workspace:'/fixture'},
 runtime:{available:true},
 view:{setupJourney:'done',navPinned:true},
 sessions:[{
  id:'chat-live',
  title:'Elapsed timer & provenance fixture',
  sessionKind:'root',
  workspace:'/fixture',
  workspaceId:'project',
  status:'working',
  historyManaged:true,
  historyLoaded:true,
  activity:{startedAt:workStartedAt,activeTools:[]},
  workers:[],
  execution:{currentTurnId:'turn-1',turns:[{id:'turn-1',phase:'running',startedAt:workStartedAt}],nodes:[]},
  messages:[
   {id:'m-chat-user',role:'user',via:'chat',text:'Ordinary chat question.',createdAt:workStartedAt-120,delivery:{status:'accepted'}},
   {id:'m-chat-assistant',role:'assistant',via:'chat',text:'Ordinary chat answer.',createdAt:workStartedAt-110},
   {id:'m-voice',role:'user',via:'voice',text:'Spoken check-in.',createdAt:workStartedAt-90,delivery:{status:'accepted'}},
   {id:'m-schedule',role:'assistant',via:'schedule',text:'Scheduled morning summary.',createdAt:workStartedAt-80},
   {id:'m-observation',role:'assistant',via:'observation',text:'Background follow-up item.',createdAt:workStartedAt-75},
   {id:'m-remote',role:'user',via:'remote',text:'Remote client prompt.',createdAt:workStartedAt-70,delivery:{status:'accepted'}},
   {id:'m-peer',role:'assistant',via:'peer',text:'Peer forwarded note.',createdAt:workStartedAt-68},
  ],
 }],
 workspaces:[{id:'project',name:'Fixture',path:'/fixture',available:true}],
 selectedSessionId:'chat-live',
 selectedWorkspaceId:'project',
 setup:{providers:[{id:'fixture',module:'provider-fixture',config:{default_model:'fixture-model'}}],providersLoadedAt:1,providersWorkspace:'/fixture'},
 canvas:{open:false},
};

const shell=createShellHttpFixture(()=>state);
const report={scope:'production source UI with synthetic HTTP/SSE; not paired server',checks:[],errors:[]};
let vite,browser,page;

const emit=async()=>{
 const revision=++state.revision;
 await page.evaluate(next=>window.emitState(next),shell.state());
 await expect.poll(()=>page.evaluate(()=>window.amplifier.getState().revision)).toBeGreaterThanOrEqual(revision);
};

try{
 vite=await createServer({
  configFile:false,
  root:fileURLToPath(new URL('../',import.meta.url)),
  cacheDir:output+'/vite-cache',
  server:{host:'127.0.0.1',port:0,hmr:false},
  optimizeDeps:{include:['react','react-dom/client','react/jsx-dev-runtime']},
 });
 await vite.listen();
 browser=await chromium.launch({
  headless:true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),
  ...(process.env.UNIFIED_BROWSER_SINGLE_PROCESS==='1'?{args:['--no-sandbox','--single-process','--no-zygote']}:{}),
 });
 page=await browser.newPage({viewport:{width:1280,height:800}});
 page.setDefaultTimeout(15000);
 page.on('pageerror',err=>report.errors.push(err.stack||err.message));
 await page.addInitScript(installFixtureEvents);
 await page.route('**/api/**',async route=>{
  const headers={Date:new Date(serverNowSec()*1000).toUTCString()};
  const path=new URL(route.request().url()).pathname;
  const shellResponse=shell.response(route.request());
  if(shellResponse!==undefined)return route.fulfill({headers,json:shellResponse});
  if(path==='/api/state')return route.fulfill({headers,json:shell.state()});
  if(path==='/api/conversation/navigation')return route.fulfill({headers,json:{source:'saved',turns:[],totalMessages:0}});
  if(path==='/api/conversation/annotations'){
   const {sessionId,messageIds}=route.request().postDataJSON();
   return route.fulfill({headers,json:{sessionId,revision:0,items:Object.fromEntries(messageIds.map(id=>[id,{reactions:[],assistantReactions:[]}]))}});
  }
  if(path==='/api/outputs/media'&&route.request().method()==='GET')return route.fulfill({headers,json:{items:[],overflow:false,mediaRevision:0}});
  if(path==='/api/actions'&&route.request().method()==='GET')return route.fulfill({headers,json:[]});
  if(path==='/api/actions'){
   const body=route.request().postDataJSON();
   if(body.action==='shell.report')return route.fulfill({headers,json:{accepted:true}});
   if(body.action==='view.update')state={...state,revision:state.revision+1,view:{...state.view,...body.args.patch}};
   return route.fulfill({headers,json:{accepted:true,state:shell.state()}});
  }
  return route.fulfill({headers,json:{ok:true}});
 });

 async function inspectLayoutAndAccessibility(label){
  const activity=page.locator('.a-live-activity');
  await expect(activity).toBeVisible();
  const details=await activity.evaluate(node=>{
   const status=node.querySelector('.a-activity-status');
   const timer=node.querySelector('.a-activity-elapsed');
   const nodeBox=node.getBoundingClientRect();
   const timerBox=timer.getBoundingClientRect();
   const style=getComputedStyle(timer);
   return {
    containerRole:node.getAttribute('role'),
    containerAriaLive:node.getAttribute('aria-live'),
    statusRole:status?.getAttribute('role')??null,
    statusAriaLive:status?.getAttribute('aria-live')??null,
    statusText:status?.textContent?.trim()??'',
    timerRole:timer?.getAttribute('role')??null,
    timerAriaLive:timer?.getAttribute('aria-live')??null,
    timerAriaLabel:timer?.getAttribute('aria-label')??null,
    timerText:timer?.textContent?.trim()??'',
    timerInsideStatus:!!(status&&timer&&status.contains(timer)),
    fontVariantNumeric:style.fontVariantNumeric,
    whiteSpace:style.whiteSpace,
    timerWidth:timerBox.width,
    timerHeight:timerBox.height,
    timerClipped:timerBox.right>nodeBox.right+1||timerBox.right>window.innerWidth+1||timerBox.left<nodeBox.left-1,
    overflowX:document.documentElement.scrollWidth>window.innerWidth,
   };
  });
  assert.equal(details.containerRole,null,`${label}: outer activity container must not have role=status`);
  assert.equal(details.containerAriaLive,null,`${label}: outer activity container must not be an aria-live region`);
  assert.equal(details.statusRole,'status',`${label}: status node has role=status`);
  assert.equal(details.statusAriaLive,'polite',`${label}: status node has aria-live=polite`);
  assert.equal(details.timerRole,'timer',`${label}: elapsed timer has role=timer`);
  assert.equal(details.timerAriaLive,'off',`${label}: elapsed timer has aria-live=off`);
  assert.match(details.timerAriaLabel||'',/^Working for \d+ /,`${label}: elapsed timer has spelled-out accessible label`);
  assert.equal(details.timerInsideStatus,false,`${label}: elapsed timer is outside aria-live polite status node`);
  assert.match(details.fontVariantNumeric,/tabular-nums/,`${label}: elapsed timer uses tabular-nums`);
  assert.equal(details.whiteSpace,'nowrap',`${label}: elapsed timer stays on a single line`);
  assert.ok(details.timerWidth>0&&details.timerHeight>0,`${label}: elapsed timer is rendered`);
  assert.equal(details.timerClipped,false,`${label}: elapsed timer is not clipped`);
  assert.equal(details.overflowX,false,`${label}: no horizontal page overflow`);
  const elapsedSeconds=parseElapsedSeconds(details.timerText);
  // Server work started 65s ago in server time despite 3600s device skew.
  assert.ok(elapsedSeconds>=64&&elapsedSeconds<180,`${label}: timer anchored to server clock (${details.timerText}), not 3600s skewed device clock`);
  return {details,elapsedSeconds};
 }

 await page.goto(vite.resolvedUrls.local[0]);
 const desktopInitial=await inspectLayoutAndAccessibility('desktop');
 report.desktopInitial=desktopInitial.details;

 // Observe polite live-region mutations while the elapsed timer ticks over >1s.
 await page.evaluate(()=>{
  window.__politeMutations=0;
  const status=document.querySelector('.a-live-activity .a-activity-status');
  window.__politeObserver=new MutationObserver(()=>{window.__politeMutations++});
  window.__politeObserver.observe(status,{childList:true,subtree:true,characterData:true});
 });
 await expect.poll(async()=>parseElapsedSeconds(await page.locator('.a-activity-elapsed').textContent()),{timeout:4000}).toBeGreaterThan(desktopInitial.elapsedSeconds);
 const politeMutationsDuringTick=await page.evaluate(()=>{
  window.__politeObserver.disconnect();
  return window.__politeMutations;
 });
 assert.equal(politeMutationsDuringTick,0,'per-second timer tick must not mutate the aria-live polite status region');
 report.checks.push('desktop working · M:SS format, HTTP Date skew anchoring, and quiet aria-live separation');

 // Verify footer provenance and absence of routine Read timestamps on desktop.
 const footerAudit=await page.evaluate(()=>{
  const channels=[...document.querySelectorAll('.a-message-channel')].map(el=>el.textContent.trim());
  const messageFooters=[...document.querySelectorAll('[data-message-id] .a-message-actions')].map(el=>el.textContent.trim());
  const inputStatuses=document.querySelectorAll('.a-input-status').length;
  return {channels,messageFooters,inputStatuses};
 });
 assert.ok(footerAudit.messageFooters.length>=7,'all message footers rendered');
 assert.equal(footerAudit.channels.some(text=>/via chat/i.test(text)),false,'default via chat channel must be omitted');
 assert.equal(footerAudit.messageFooters.some(text=>/via chat/i.test(text)),false,'message footers must not render via chat');
 assert.equal(footerAudit.messageFooters.some(text=>/\bRead\b/.test(text)),false,'routine Read timestamps must be omitted');
 assert.equal(footerAudit.inputStatuses,0,'routine accepted messages omit Read status badges');
 assert.deepEqual(footerAudit.channels,['via voice','via schedule','Background follow-up','via remote','via peer']);
 report.footerAudit=footerAudit;
 report.checks.push('default via chat omitted, routine Read omitted, non-default channels preserved');

 await page.screenshot({path:output+'/desktop-working.png'});

 // Reload page (reconnect) while still working: timer resumes from server work start.
 const beforeReloadSeconds=parseElapsedSeconds(await page.locator('.a-activity-elapsed').textContent());
 await page.reload();
 const afterReload=await inspectLayoutAndAccessibility('desktop-after-reload');
 assert.ok(afterReload.elapsedSeconds>=beforeReloadSeconds,`timer must not reset across reload (${beforeReloadSeconds}s -> ${afterReload.elapsedSeconds}s)`);
 report.afterReload=afterReload.details;
 report.checks.push('elapsed timer survives page reload/reconnect without resetting');

 // Status transition updates the accessible polite status while elapsed keeps running.
 state={
  ...state,
  sessions:state.sessions.map(s=>s.id==='chat-live'?{...s,activity:{startedAt:workStartedAt,activeTools:[{callId:'c1',tool:'read_file'}]}}:s),
 };
 await emit();
 await expect(page.locator('.a-live-activity .a-activity-status')).toContainText('Running 1 tool');
 await expect(page.locator('.a-live-activity .a-activity-status')).toContainText('read_file');
 const afterTransitionSeconds=parseElapsedSeconds(await page.locator('.a-activity-elapsed').textContent());
 assert.ok(afterTransitionSeconds>=afterReload.elapsedSeconds,'status transition preserves elapsed time');
 report.checks.push('status transitions remain accessible inside polite status node');

 // Mobile viewports (390x844 and 320x844): unclipped, single-line, no horizontal overflow.
 for(const width of [390,320]){
  await page.setViewportSize({width,height:844});
  const mobile=await inspectLayoutAndAccessibility(`mobile-${width}`);
  report[`mobile_${width}`]=mobile.details;
  if(width===390)await page.screenshot({path:output+'/mobile-390-working.png'});
 }
 report.checks.push('mobile 390px and 320px viewports render unclipped working · M:SS with aria-live separation');

 // Terminal states stop and remove the live activity timer cleanly.
 for(const terminalStatus of ['idle','completed','failed','cancelled','error']){
  state={
   ...state,
   sessions:state.sessions.map(s=>s.id==='chat-live'?{...s,status:terminalStatus,workers:[]}:s),
  };
  await emit();
  await expect(page.locator('.a-live-activity')).toHaveCount(0);
  await expect(page.locator('.a-activity-elapsed')).toHaveCount(0);
 }
 report.checks.push('terminal states (idle, completed, failed, cancelled, error) stop and remove the elapsed timer');

 assert.deepEqual(report.errors,[],'no uncaught page errors');
 report.status='PASS';
}catch(error){
 report.status='FAIL';
 report.failure=error.stack||String(error);
 if(page)await page.screenshot({path:output+'/failure.png'}).catch(()=>{});
 throw error;
}finally{
 await writeFile(output+'/result.json',JSON.stringify(report,null,2)+'\n');
 await browser?.close();
 await vite?.close();
}
console.log(JSON.stringify(report));
