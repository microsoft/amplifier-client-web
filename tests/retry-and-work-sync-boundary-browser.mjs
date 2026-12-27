// Real bundled UI, synthetic HTTP/SSE only; no live model, runtime, or provider execution.
// Verifies two regression paths in headless Chromium across light and dark modes:
// 1) Older uncertain (unknown) saved messages keep passive Check delivery and hide Send again
//    with explicit guidance (matching server service.py:4412-4416), while older positively
//    failed and latest failed messages retain working Retry without client-induced 409s.
// 2) Long Work detail views (>800 resident rows via Load earlier steps and HTTP 400
//    work-sync reset) cleanly detect, surface a user-visible boundary status notice,
//    recover via /api/conversation/detail, keep Load earlier steps re-paginating, survive
//    scrolling and page.reload(), and never render "Retry loading work".
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const artifact=process.env.AMPLIFIER_TEST_ARTIFACTS||'output/retry-and-work-sync-boundary';
await mkdir(artifact,{recursive:true});

function makeWorkRows(start,count){
 return Array.from({length:count},(_,index)=>{
  const n=start+index;
  return {
   id:`work-node-${n}`,
   turnId:'turn-large',
   kind:'tool',
   label:`Inspect step ${n}`,
   summary:`Completed synthetic tool step ${n}`,
   status:'completed',
   detailVersion:`v-${n}`,
  };
 });
}

function makeInitialState(scheme){
 const now=Math.floor(Date.now()/1000);
 return {
  revision:1,
  settings:{workspace:'/fixture',theme:scheme},
  runtime:{available:true},
  view:{navPinned:true,workSurface:'chat',setupJourney:'done',showWork:true},
  sessions:[{
   id:'chat-boundary',
   title:'Retry and Work Boundary',
   sessionKind:'root',
   workspace:'/fixture',
   workspaceId:'project',
   status:'idle',
   historyManaged:true,
   historyLoaded:true,
   messages:[
    {
     id:'msg-older-unknown',
     inputId:'input-older-unknown',
     role:'user',
     text:'Older uncertain request that is no longer the latest message.',
     createdAt:now-120,
     delivery:{status:'unknown'},
    },
    {
     id:'msg-older-failed',
     inputId:'input-older-failed',
     role:'user',
     text:'Older failed request that remains deliberately retryable per server contract.',
     createdAt:now-90,
     delivery:{status:'failed',error:'Earlier turn failed before completion.'},
    },
    {
     id:'msg-middle-user',
     inputId:'input-middle-user',
     role:'user',
     text:'Inspect the large workspace across all 900 steps.',
     createdAt:now-60,
     delivery:{status:'accepted'},
    },
    {
     id:'msg-later-assistant',
     role:'assistant',
     text:'A subsequent turn ran and completed with extensive tool work.',
     createdAt:now-30,
    },
    {
     id:'msg-latest-failed',
     inputId:'input-latest-failed',
     role:'user',
     text:'Latest failed request that can still be retried.',
     createdAt:now-5,
     delivery:{status:'failed',error:'Transient provider timeout.'},
    },
    {
     id:'msg-trailing-notice',
     role:'assistant',
     via:'owner_outbox',
     text:'Background status notice following the latest failed user message.',
     createdAt:now-2,
    },
   ],
   execution:{
    nodes:[],
    turns:[{
     id:'turn-large',
     messageId:'msg-middle-user',
     anchorMessageId:'msg-middle-user',
     label:'Inspect large workspace',
     status:'completed',
     startedAt:now-59,
     endedAt:now-31,
     detailRevision:'rev-1',
    }],
    segments:[{
     id:'turn-large@msg-middle-user',
     turnId:'turn-large',
     anchorMessageId:'msg-middle-user',
     startedAt:now-59,
     endedAt:now-31,
     phase:'completed',
     detailRevision:'rev-1',
     nodeCounts:{tools:900,models:0},
    }],
    detailsDeferred:true,
   },
   workers:[],
  }],
  workspaces:[{id:'project',name:'Fixture',path:'/fixture',available:true}],
  selectedSessionId:'chat-boundary',
  selectedWorkspaceId:'project',
  setup:{
   providers:[{id:'fixture',module:'provider-fixture',config:{default_model:'fixture-model'}}],
   providersLoadedAt:1,
   providersWorkspace:'/fixture',
  },
  canvas:{open:false},
 };
}

const allWorkRows=makeWorkRows(1,900);
const report={
 schemaVersion:1,
 kind:'REAL BUNDLED UI / SYNTHETIC HTTP+SSE',
 browserVersion:null,
 launchOptions:null,
 modes:[],
 pageErrors:[],
 consoleErrors:[],
};

let vite,browser;
try{
 vite=await createServer({
  configFile:false,
  root:fileURLToPath(new URL('../',import.meta.url)),
  server:{host:'127.0.0.1',port:0,hmr:false},
  optimizeDeps:{include:['react','react-dom/client','react/jsx-dev-runtime']},
 });
 await vite.listen();
 const launchOptions={
  headless:true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),
  args:['--disable-dev-shm-usage'],
 };
 report.launchOptions=launchOptions;
 browser=await chromium.launch(launchOptions);
 report.browserVersion=browser.version();

 for(const scheme of ['light','dark']){
  let state=makeInitialState(scheme);
  let forceNextWorkSync400=false;
  const adapter=createShellHttpFixture(()=>state);
  const historyScope='synthetic-host/boundary-account';
  const shell={
   response:adapter.response,
   state:()=>{
    const value=adapter.state();
    return {...value,client:{...value.client,historyScope}};
   },
  };
  const actions=[],workSyncRequests=[],detailRequests=[],modeErrors=[],modeConsoleErrors=[];
  let expectingForced400Console=false;
  const context=await browser.newContext({
   viewport:{width:1440,height:960},
   colorScheme:scheme,
   reducedMotion:'reduce',
   serviceWorkers:'block',
  });
  const page=await context.newPage();
  page.on('pageerror',e=>{modeErrors.push(e.message);report.pageErrors.push(`${scheme}: ${e.message}`)});
  page.on('console',msg=>{
   if(msg.type()==='error'){
    const text=msg.text();
    if(expectingForced400Console&&text.includes('400 (Bad Request)')){expectingForced400Console=false;return}
    modeConsoleErrors.push(text);
    report.consoleErrors.push(`${scheme}: ${text}`);
   }
  });
  await page.addInitScript(installFixtureEvents);
  const emit=async()=>{
   state.revision++;
   await page.evaluate(s=>window.emitState(s),shell.state());
  };

  await page.route('**/api/**',async route=>{
   const req=route.request();
   const url=new URL(req.url());
   const path=url.pathname;
   const shellResp=shell.response(req);
   if(shellResp!==undefined)return route.fulfill({json:shellResp});
   if(path==='/api/state')return route.fulfill({json:shell.state()});
   if(path==='/api/actions'&&req.method()==='GET')return route.fulfill({json:[]});

   if(path==='/api/conversation/detail'){
    const before=url.searchParams.get('before');
    const group=url.searchParams.get('group');
    detailRequests.push({before,group});
    const rev=state.sessions[0].execution.segments[0].detailRevision;
    if(before==='work-node-301'){
     return route.fulfill({json:{group,revision:rev,items:allWorkRows.slice(0,300),before:null}});
    }
    const latest=allWorkRows.slice(-600);
    return route.fulfill({json:{group,revision:rev,items:latest,before:latest[0].id}});
   }

   if(path==='/api/conversation/work-sync'){
    const body=req.postDataJSON();
    const knownCount=Object.keys(body.known||{}).length;
    const forced400=forceNextWorkSync400;
    forceNextWorkSync400=false;
    workSyncRequests.push({knownCount,group:body.group,forced400});
    if(knownCount>800||forced400){
     return route.fulfill({status:400,json:{error:'known map exceeds 800-entry limit'}});
    }
    const rev=state.sessions[0].execution.segments[0].detailRevision;
    const latest=allWorkRows.slice(-600);
    return route.fulfill({json:{group:body.group,revision:rev,items:latest.slice(-2),order:latest.map(r=>r.id),before:latest[0].id}});
   }

   if(path==='/api/actions'){
    const body=req.postDataJSON();
    actions.push(body);
    if(body.action==='conversation.delivery'){
     return route.fulfill({json:{accepted:true,result:{sessionId:body.args.sessionId,inputId:body.args.inputId,delivery:'unknown',message:'Delivery is still uncertain.',source:{workspace:'/fixture',nativeIdentity:'chat-boundary'}},state:shell.state()}});
    }
    if(body.action==='conversation.retry'){
     const session=state.sessions[0];
     const userMessages=session.messages.filter(m=>m.role==='user'&&!m.observation);
     const target=userMessages.find(m=>m.inputId===body.args.inputId);
     const isLatestUser=userMessages.at(-1)?.inputId===body.args.inputId;
     if(!target||(target.delivery?.status!=='failed'&&!isLatestUser)){
      return route.fulfill({status:409,json:{error:'Only the latest unconfirmed message can be resent. Review later messages first.'}});
     }
     target.delivery={status:'sending'};
     session.status='working';
     state.revision++;
     return route.fulfill({json:{accepted:true,result:{delivery:'sending',resent:true},state:shell.state()}});
    }
    if(body.action==='view.update')state.view={...state.view,...body.args.patch};
    state.revision++;
    return route.fulfill({json:{accepted:true,state:shell.state()}});
   }

   return route.fulfill({json:{ok:true}});
  });

  await page.goto(vite.resolvedUrls.local[0]);

  // 1) Older uncertain message keeps Check delivery but hides Send again;
  //    older positively failed and latest failed messages keep working Retry (service.py:4412-4416).
  const olderUnknownRow=page.locator('[data-input-id="input-older-unknown"]');
  const olderFailedRow=page.locator('[data-input-id="input-older-failed"]');
  const latestRow=page.locator('[data-input-id="input-latest-failed"]');
  await expect(olderUnknownRow).toBeVisible();
  await expect(olderFailedRow).toBeVisible();
  await expect(latestRow).toBeVisible();
  await olderUnknownRow.getByRole('button',{name:'Check delivery',exact:true}).click();
  await expect(olderUnknownRow).toContainText('Only the latest unconfirmed message can be sent again.');
  await expect(olderUnknownRow.getByRole('button',{name:'Send again',exact:true})).toHaveCount(0);
  await expect(olderUnknownRow.getByRole('button',{name:'Dismiss warning',exact:true})).toBeEnabled();
  await expect(olderFailedRow.getByRole('button',{name:'Retry',exact:true})).toBeEnabled();

  const latestRetryBtn=latestRow.getByRole('button',{name:'Retry',exact:true});
  await expect(latestRetryBtn).toBeVisible();
  await expect(latestRetryBtn).toBeEnabled();

  const beforeRetryShot=`${artifact}/${scheme}-older-vs-latest-retry.png`;
  await page.screenshot({path:beforeRetryShot,fullPage:false});

  // Reload the page before clicking Retry and verify gating persists across reload.
  await page.reload();
  await expect(olderUnknownRow).toBeVisible();
  await olderUnknownRow.getByRole('button',{name:'Check delivery',exact:true}).click();
  await expect(olderUnknownRow.getByRole('button',{name:'Send again',exact:true})).toHaveCount(0);
  await expect(latestRow.getByRole('button',{name:'Retry',exact:true})).toBeEnabled();

  // Trigger Retry on the older positively failed message (deliberately allowed by server
  // service.py:4412-4416) and confirm it dispatches cleanly, then settle back to idle.
  await olderFailedRow.getByRole('button',{name:'Retry',exact:true}).click();
  await expect(olderFailedRow).toContainText('Sending\u2026');
  state.sessions[0].messages.find(m=>m.inputId==='input-older-failed').delivery={status:'accepted'};
  state.sessions[0].status='idle';
  await emit();

  // Trigger Retry on the latest failed message and confirm it sends cleanly (no 409).
  await latestRow.getByRole('button',{name:'Retry',exact:true}).click();
  await expect(latestRow).toContainText('Sending\u2026');
  const retryActions=actions.filter(a=>a.action==='conversation.retry');
  assert.deepEqual(retryActions.map(a=>a.args.inputId),['input-older-failed','input-latest-failed'],'expected both older-failed and latest-failed conversation.retry dispatches');

  // Settle the retry back to accepted so the chat is idle for the Work verification.
  state.sessions[0].messages.find(m=>m.inputId==='input-latest-failed').delivery={status:'accepted'};
  state.sessions[0].status='idle';
  await emit();

  // 2) Open the deferred Work group, load earlier steps past 800 rows, then trigger
  //    live refreshes, scroll checks, HTTP 400 work-sync fallback, re-pagination, and reload.
  const workRegion=page.getByRole('region',{name:'Execution details'}).first();
  const workToggle=workRegion.getByRole('button',{name:/Worked for/});
  await expect(workToggle).toBeVisible();
  await workToggle.click();

  const loadEarlierBtn=workRegion.getByRole('button',{name:'Load earlier steps',exact:true});
  await expect(loadEarlierBtn).toBeVisible();
  await expect(workRegion).toContainText('Inspect step 900');

  // Click "Load earlier steps" so resident rows become 900 (>800).
  await loadEarlierBtn.click();
  await expect(workRegion.getByRole('button',{name:/^Inspect step 1 ·/})).toBeVisible();
  await expect(loadEarlierBtn).toHaveCount(0);

  // Scroll within the transcript viewport to confirm earlier steps are genuinely scrollable.
  const scrollMetricsBefore=await page.evaluate(()=>{
   const scroller=document.querySelector('.a-messages')||document.querySelector('[data-part="messages"]')||document.scrollingElement;
   if(!scroller)return null;
   scroller.scrollTop=0;
   const topPos=scroller.scrollTop;
   scroller.scrollTop=scroller.scrollHeight;
   return {scrollHeight:scroller.scrollHeight,clientHeight:scroller.clientHeight,topPos,bottomPos:scroller.scrollTop};
  });
  assert.ok(scrollMetricsBefore&&scrollMetricsBefore.scrollHeight>scrollMetricsBefore.clientHeight,`${scheme}: expected scrollable Work timeline`);

  // Trigger live detailRevision refresh while 900 rows are resident (>800 boundary).
  const detailsBeforeRefresh=detailRequests.length;
  state.sessions[0].execution.turns[0].detailRevision='rev-2';
  state.sessions[0].execution.segments[0].detailRevision='rev-2';
  await emit();
  await expect.poll(()=>detailRequests.length).toBeGreaterThanOrEqual(detailsBeforeRefresh+1);

  // Boundary recovery must surface a user-visible notice and restore "Load earlier steps".
  await expect(workRegion).toContainText('Showing the latest work window after a live update.');
  await expect(loadEarlierBtn).toBeVisible();
  await expect(workRegion.getByRole('button',{name:'Retry loading work',exact:true})).toHaveCount(0);
  await expect(workRegion.getByRole('alert')).toHaveCount(0);

  // Post-reset re-pagination: clicking "Load earlier steps" again loads earlier steps cleanly and clears the notice.
  await loadEarlierBtn.click();
  await expect(workRegion.getByRole('button',{name:/^Inspect step 1 ·/})).toBeVisible();
  await expect(workRegion).not.toContainText('Showing the latest work window after a live update.');

  // Trigger another live refresh back to <=800, then force an HTTP 400 on work-sync
  // to prove browser-level 400 fallback to /api/conversation/detail works without showing an error.
  const detailsBeforeRev3=detailRequests.length;
  state.sessions[0].execution.turns[0].detailRevision='rev-3';
  state.sessions[0].execution.segments[0].detailRevision='rev-3';
  await emit();
  await expect.poll(()=>detailRequests.length).toBeGreaterThanOrEqual(detailsBeforeRev3+1);

  forceNextWorkSync400=true;
  expectingForced400Console=true;
  const detailsBefore400=detailRequests.length;
  state.sessions[0].execution.turns[0].detailRevision='rev-4';
  state.sessions[0].execution.segments[0].detailRevision='rev-4';
  await emit();
  await expect.poll(()=>workSyncRequests.some(r=>r.forced400)).toBe(true);
  await expect.poll(()=>detailRequests.length).toBeGreaterThanOrEqual(detailsBefore400+1);

  // After the 400 fallback, no error alert or "Retry loading work" appears, boundary notice and Load earlier steps remain available.
  await expect(workRegion).toContainText('Showing the latest work window after a live update.');
  await expect(loadEarlierBtn).toBeVisible();
  await expect(workRegion.getByRole('button',{name:'Retry loading work',exact:true})).toHaveCount(0);
  await expect(workRegion.getByRole('alert')).toHaveCount(0);

  // One more normal live revision refresh confirms work-sync resumes cleanly <= 800.
  const normalSyncsBefore=workSyncRequests.filter(r=>!r.forced400).length;
  state.sessions[0].execution.turns[0].detailRevision='rev-5';
  state.sessions[0].execution.segments[0].detailRevision='rev-5';
  await emit();
  await expect.poll(()=>workSyncRequests.filter(r=>!r.forced400).length).toBeGreaterThanOrEqual(normalSyncsBefore+1);
  await expect(workRegion).toContainText('Inspect step 900');

  const workAfterSyncShot=`${artifact}/${scheme}-work-after-800-refresh.png`;
  await page.screenshot({path:workAfterSyncShot,fullPage:false});

  // Reload the page with Work expanded and verify clean hydration + pagination + scrolling after reload.
  const detailsBeforeReload=detailRequests.length;
  await page.reload();
  await expect(workRegion).toBeVisible();
  await expect.poll(()=>detailRequests.length).toBeGreaterThanOrEqual(detailsBeforeReload+1);
  await expect(workRegion).toContainText('Inspect step 900');
  await expect(loadEarlierBtn).toBeVisible();
  await loadEarlierBtn.click();
  await expect(workRegion.getByRole('button',{name:/^Inspect step 1 ·/})).toBeVisible();
  await expect(workRegion.getByRole('button',{name:'Retry loading work',exact:true})).toHaveCount(0);

  assert.equal(workSyncRequests.filter(r=>r.knownCount>800).length,0,`${scheme}: work-sync must never send >800 known entries`);
  assert.deepEqual(modeErrors,[],`${scheme}: unexpected pageerror`);
  assert.deepEqual(modeConsoleErrors,[],`${scheme}: unexpected console error`);

  report.modes.push({
   scheme,
   olderUnknownSendAgainCount:0,
   olderFailedRetryDispatchedInputId:retryActions[0].args.inputId,
   latestRetryDispatchedInputId:retryActions[1].args.inputId,
   reloadedRetryCheckPassed:true,
   scrollMetricsBefore,
   detailRequestCount:detailRequests.length,
   workSyncRequests,
   forced400Recovered:true,
   postResetRepaginationPassed:true,
   postReloadWorkPaginationPassed:true,
   screenshots:[beforeRetryShot,workAfterSyncShot],
  });
  await context.close();
 }

 await writeFile(`${artifact}/report.json`,JSON.stringify(report,null,2));
 console.log(JSON.stringify(report,null,2));
}finally{
 await browser?.close();
 await vite?.close();
}
