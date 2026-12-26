// Real bundled UI, synthetic HTTP/SSE only; no live model, runtime, or provider execution.
// Verifies two regression paths in headless Chromium across light and dark modes:
// 1) Older saved failed messages do not render Retry, while the latest saved failed
//    message retains a working Retry button (no client-induced 400).
// 2) Opening Work with >800 resident rows (via Load earlier steps) and receiving live
//    revision refreshes never sends >800 known entries to /api/conversation/work-sync,
//    never renders "Retry loading work", and stays interactive.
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
     id:'msg-older-failed',
     inputId:'input-older-failed',
     role:'user',
     text:'Older failed request that is no longer the latest message.',
     createdAt:now-120,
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
  const context=await browser.newContext({
   viewport:{width:1440,height:960},
   colorScheme:scheme,
   reducedMotion:'reduce',
   serviceWorkers:'block',
  });
  const page=await context.newPage();
  page.on('pageerror',e=>{modeErrors.push(e.message);report.pageErrors.push(`${scheme}: ${e.message}`)});
  page.on('console',msg=>{if(msg.type()==='error'){modeConsoleErrors.push(msg.text());report.consoleErrors.push(`${scheme}: ${msg.text()}`)}});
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
    workSyncRequests.push({knownCount,group:body.group});
    if(knownCount>800){
     return route.fulfill({status:400,json:{error:'known map exceeds 800-entry limit'}});
    }
    const rev=state.sessions[0].execution.segments[0].detailRevision;
    const latest=allWorkRows.slice(-600);
    return route.fulfill({json:{group:body.group,revision:rev,items:latest.slice(-2),order:latest.map(r=>r.id),before:latest[0].id}});
   }

   if(path==='/api/actions'){
    const body=req.postDataJSON();
    actions.push(body);
    if(body.action==='conversation.retry'){
     const session=state.sessions[0];
     const target=session.messages.find(m=>m.inputId===body.args.inputId);
     const isLatest=session.messages.at(-1)?.inputId===body.args.inputId;
     if(!target||!isLatest){
      return route.fulfill({status:400,json:{error:'Only the latest saved message can be retried.'}});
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

  // 1) Older saved failed message hides Retry; latest saved failed message keeps Retry.
  const olderRow=page.locator('[data-input-id="input-older-failed"]');
  const latestRow=page.locator('[data-input-id="input-latest-failed"]');
  await expect(olderRow).toBeVisible();
  await expect(latestRow).toBeVisible();
  await expect(olderRow).toContainText('Not sent');
  await expect(olderRow.getByRole('button',{name:'Retry',exact:true})).toHaveCount(0);
  await expect(olderRow.getByRole('button',{name:'Send again',exact:true})).toHaveCount(0);
  await expect(olderRow.getByRole('button',{name:'Dismiss warning',exact:true})).toBeEnabled();

  const latestRetryBtn=latestRow.getByRole('button',{name:'Retry',exact:true});
  await expect(latestRetryBtn).toBeVisible();
  await expect(latestRetryBtn).toBeEnabled();

  const beforeRetryShot=`${artifact}/${scheme}-older-vs-latest-retry.png`;
  await page.screenshot({path:beforeRetryShot,fullPage:false});

  // Trigger Retry on the latest failed message and confirm it sends cleanly (no 400).
  await latestRetryBtn.click();
  await expect(latestRow).toContainText('Sending\u2026');
  const retryActions=actions.filter(a=>a.action==='conversation.retry');
  assert.equal(retryActions.length,1,'expected exactly one conversation.retry dispatch');
  assert.equal(retryActions[0].args.inputId,'input-latest-failed');

  // Settle the retry back to accepted so the chat is idle for the Work verification.
  state.sessions[0].messages[3].delivery={status:'accepted'};
  state.sessions[0].status='idle';
  await emit();

  // 2) Open the deferred Work group, load earlier steps past 800 rows, then trigger live refreshes.
  const workRegion=page.getByRole('region',{name:'Execution details'}).first();
  const workToggle=workRegion.getByRole('button',{name:/Worked for/});
  await expect(workToggle).toBeVisible();
  await workToggle.click();

  const loadEarlierBtn=workRegion.getByRole('button',{name:'Load earlier steps',exact:true});
  await expect(loadEarlierBtn).toBeVisible();
  await expect(workRegion).toContainText('Inspect step 900');

  // Click "Load earlier steps" so resident rows become 900 (>800).
  await loadEarlierBtn.click();
  await expect(workRegion).toContainText('Inspect step 1');
  await expect(loadEarlierBtn).toHaveCount(0);

  // Trigger live detailRevision refresh while 900 rows are resident.
  state.sessions[0].execution.turns[0].detailRevision='rev-2';
  state.sessions[0].execution.segments[0].detailRevision='rev-2';
  await emit();
  // Wait for the debounced 100ms refresh + fetch to complete (initial + earlier + fallback detail = 3).
  await expect.poll(()=>detailRequests.length).toBeGreaterThanOrEqual(3);

  // Trigger another live revision refresh (now resident <= 800, should resume work-sync cleanly).
  state.sessions[0].execution.turns[0].detailRevision='rev-3';
  state.sessions[0].execution.segments[0].detailRevision='rev-3';
  await emit();
  await expect.poll(()=>workSyncRequests.length).toBeGreaterThanOrEqual(1);

  await expect(workRegion.getByRole('button',{name:'Retry loading work',exact:true})).toHaveCount(0);
  await expect(workRegion.getByRole('alert')).toHaveCount(0);
  await expect(workRegion).toContainText('Inspect step 900');

  const workAfterSyncShot=`${artifact}/${scheme}-work-after-800-refresh.png`;
  await page.screenshot({path:workAfterSyncShot,fullPage:false});

  assert.equal(workSyncRequests.filter(r=>r.knownCount>800).length,0,`${scheme}: work-sync must never send >800 known entries`);
  assert.deepEqual(modeErrors,[],`${scheme}: unexpected pageerror`);
  assert.deepEqual(modeConsoleErrors,[],`${scheme}: unexpected console error`);

  report.modes.push({
   scheme,
   olderRetryButtonCount:0,
   latestRetryDispatchedInputId:retryActions[0].args.inputId,
   detailRequestCount:detailRequests.length,
   workSyncRequests,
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
