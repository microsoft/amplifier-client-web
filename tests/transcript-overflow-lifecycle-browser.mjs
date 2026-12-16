import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';

function makeMessages(prefix,count){
 return Array.from({length:count},(_,i)=>({
  id:`${prefix}-m${i}`,
  role:i%2===0?'user':'assistant',
  text:`${prefix} message ${i}: `+`word `.repeat(32),
  createdAt:1000+i,
 }));
}

let hostInstanceId='host-instance-1';
const neutralAppearance={
 namespace:'amplifier.appearance.v2:'+'0'.repeat(32),
 generation:'fixture-neutral-document',
 availability:'disconnected',
 composition:{id:'reference'},
 theme:{id:'reference',name:'Reference',css:''},
 renderedPreferences:{},
};

let state={
 revision:1,
 settings:{workspace:'/fixture'},
 runtime:{available:true},
 view:{setupJourney:'done',navPinned:true},
 instanceBranding:{name:'Fixture',colorMode:'appearance',revision:1},
 appearance:structuredClone(neutralAppearance),
 sessions:[
  {id:'long-a',sessionKind:'root',title:'Long chat A',workspace:'/fixture',workspaceId:'project',status:'idle',
   historyManaged:false,historyLoaded:true,historyLoading:false,messages:makeMessages('a',40),execution:{nodes:[],turns:[]}},
  {id:'short-b',sessionKind:'root',title:'Short chat B',workspace:'/fixture',workspaceId:'project',status:'idle',
   historyManaged:false,historyLoaded:true,historyLoading:false,messages:makeMessages('b',2),execution:{nodes:[],turns:[]}},
 ],
 workspaces:[{id:'project',name:'Fixture',path:'/fixture',available:true}],
 selectedSessionId:'long-a',
 selectedWorkspaceId:'project',
 canvas:{open:false},
};

const shell=createShellHttpFixture(()=>state);
const snapshot=()=>{
 const base=shell.state();
 return {
  ...base,
  client:{...base.client,hostInstanceId},
  ...(base.shellResources?{shellResources:{...base.shellResources,hostInstanceId}}:{}),
 };
};

let vite,browser,page;
const errors=[];
try{
 vite=await createServer({
  configFile:false,
  cacheDir:fileURLToPath(new URL('../.vite-legacy-mocks',import.meta.url)),
  root:fileURLToPath(new URL('../',import.meta.url)),
  server:{host:'127.0.0.1',port:0,hmr:false},
 });
 await vite.listen();
 browser=await chromium.launch({
  headless:true,
  ...(process.env.UNIFIED_BROWSER_SINGLE_PROCESS?{args:['--no-zygote','--single-process','--disable-gpu']}:{}),
 });
 page=await browser.newPage({viewport:{width:1280,height:800}});
 page.on('pageerror',e=>errors.push(e.stack||e.message));
 await page.addInitScript(installFixtureEvents);
 await page.route('**/api/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  const shellResponse=shell.response(route.request());
  if(shellResponse!==undefined){
   if(path==='/api/clients/attach'||path==='/api/shell'||path==='/api/shell/resources'){
    return route.fulfill({json:{...shellResponse,hostInstanceId}});
   }
   return route.fulfill({json:shellResponse});
  }
  if(path==='/api/state')return route.fulfill({json:snapshot()});
  if(path==='/api/conversation/navigation')return route.fulfill({json:{source:'saved',turns:[],totalMessages:0}});
  if(path==='/api/conversation/annotations'){
   const {sessionId,messageIds}=route.request().postDataJSON();
   return route.fulfill({json:{sessionId,revision:0,items:Object.fromEntries(messageIds.map(id=>[id,{reactions:[],assistantReactions:[]}]))}});
  }
  if(path==='/api/outputs/media'&&route.request().method()==='GET')return route.fulfill({json:{items:[],overflow:false,mediaRevision:0}});
  if(path==='/api/actions'&&route.request().method()==='GET')return route.fulfill({json:[]});
  if(path==='/api/actions'){
   const envelope=route.request().postDataJSON(),body=envelope.action==='shell.command'?envelope.args:envelope;
   if(body.action==='session.select'){
    state={...state,revision:state.revision+1,selectedSessionId:body.args.id};
   }else if(body.action==='view.update'){
    state={...state,revision:state.revision+1,view:{...state.view,...body.args.patch}};
   }
   return route.fulfill({json:{accepted:true,operationId:body.id,state:snapshot()}});
  }
  return route.fulfill({json:{ok:true}});
 });

 await page.goto(vite.resolvedUrls.local[0]);
 const pane=page.locator('.a-messages');
 const jump=page.locator('.a-chat-jump button');
 const waitFrames=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));

 // Initial load: pinned at bottom, overflowAbove=true, overflowBelow=false, jump hidden.
 await expect(pane).toHaveAttribute('data-overflow-above','true');
 await expect(pane).toHaveAttribute('data-overflow-below','false');
 await expect(jump).toHaveCount(0);

 // 1. Chat switch long -> short -> long: fades, jump, and reading position survive.
 await pane.evaluate(el=>{el.scrollTop=300;el.dispatchEvent(new Event('scroll'))});
 await expect(pane).toHaveAttribute('data-overflow-above','true');
 await expect(pane).toHaveAttribute('data-overflow-below','true');
 await expect(jump).toHaveCount(1);

 state={...state,revision:state.revision+1,selectedSessionId:'short-b'};
 await page.evaluate(s=>window.emitState(s),snapshot());
 await expect(pane).toHaveAttribute('data-session-id','short-b');
 await expect(pane).toHaveAttribute('data-overflow-above','false');
 await expect(pane).toHaveAttribute('data-overflow-below','false');
 await expect(jump).toHaveCount(0);

 state={...state,revision:state.revision+1,selectedSessionId:'long-a'};
 await page.evaluate(s=>window.emitState(s),snapshot());
 await expect(pane).toHaveAttribute('data-session-id','long-a');
 await expect(pane).toHaveAttribute('data-overflow-above','true');
 await expect(pane).toHaveAttribute('data-overflow-below','true');
 await expect(jump).toHaveCount(1);

 // 2. Host restart (hostInstanceId change -> ComputersProvider remounts entire DOM subtree).
 await page.evaluate(()=>{window.__oldPane=document.querySelector('.a-messages');window.__oldAppRoot=document.getElementById('amp-one')});
 hostInstanceId='host-instance-2';
 state={...state,revision:state.revision+1};
 await page.evaluate(s=>window.emitState(s),snapshot());
 await expect(pane).toHaveAttribute('data-host-instance-id','host-instance-2');
 await waitFrames();
 const remountedAfterHost=await page.evaluate(()=>document.querySelector('.a-messages')!==window.__oldPane&&document.getElementById('amp-one')!==window.__oldAppRoot);
 assert.equal(remountedAfterHost,true,'hostInstanceId change must remount #amp-one and .a-messages via ComputersProvider');

 // Root-bound theme hooks (useWindowChrome, useInstanceAccent) and column width must rebind on remounted nodes.
 const chromeBlendPresent=await page.evaluate(()=>document.getElementById('amp-one')?.hasAttribute('data-window-chrome-blend')===true);
 assert.equal(chromeBlendPresent,true,'useWindowChrome must rebind data-window-chrome-blend on remounted #amp-one');
 await page.evaluate(()=>{document.getElementById('amp-one')?.style.setProperty('--a-accent','#e11d48')});
 await expect.poll(()=>page.evaluate(()=>{
  const src=document.querySelector('[data-instance-brand] img')?.getAttribute('src')||'';
  return src.includes('accent=e11d48');
 })).toBe(true);

 // Column width CSS var must be re-applied on the new .a-conversation node.
 const colWidth=await page.evaluate(()=>document.querySelector('.a-conversation')?.style.getPropertyValue('--a-chat-column-width'));
 assert.ok(colWidth&&colWidth.endsWith('px'),'useChatColumn must rebind on remounted .a-conversation');

 // Scroll up on the new pane, verify fades + jump button + clicking End & follow actually works!
 await pane.evaluate(el=>{el.scrollTop=250;el.dispatchEvent(new Event('scroll'))});
 await expect(pane).toHaveAttribute('data-overflow-above','true');
 await expect(pane).toHaveAttribute('data-overflow-below','true');
 await expect(jump).toHaveCount(1);
 await jump.click();
 await expect(pane).toHaveAttribute('data-overflow-below','false');
 await expect(jump).toHaveCount(0);

 // Appending a new message after End & follow must tail-follow on the remounted controller.
 state={
  ...state,
  revision:state.revision+1,
  sessions:state.sessions.map(s=>s.id==='long-a'?{
   ...s,
   messages:[...s.messages,{id:'a-after-host',role:'assistant',text:'Post-restart follow '+('tail '.repeat(80)),createdAt:5000}],
  }:s),
 };
 await page.evaluate(s=>window.emitState(s),snapshot());
 await waitFrames();
 const remainingAfterHostAppend=await pane.evaluate(el=>Math.max(0,el.scrollHeight-el.clientHeight-el.scrollTop));
 assert.ok(remainingAfterHostAppend<=2,`expected tail-follow after hostInstanceId remount, remaining=${remainingAfterHostAppend}`);

 // 3. Appearance failure -> recovery remounts .a-messages and rebinds both controller and observer.
 await page.evaluate(()=>{window.__paneBeforeAppearance=document.querySelector('.a-messages')});
 state={...state,revision:state.revision+1,appearance:{availability:'failed',error:'Transient read error'}};
 await page.evaluate(s=>window.emitState(s),snapshot());
 await expect(page.getByRole('heading',{name:'Appearance unavailable'})).toBeVisible();

 state={...state,revision:state.revision+1,appearance:structuredClone(neutralAppearance)};
 await page.evaluate(s=>window.emitState(s),snapshot());
 await expect(pane).toBeVisible();
 await waitFrames();
 const remountedAfterAppearance=await page.evaluate(()=>document.querySelector('.a-messages')!==window.__paneBeforeAppearance);
 assert.equal(remountedAfterAppearance,true,'appearance recovery must remount .a-messages');
 await pane.evaluate(el=>{el.scrollTop=200;el.dispatchEvent(new Event('scroll'))});
 await expect(pane).toHaveAttribute('data-overflow-above','true');
 await expect(pane).toHaveAttribute('data-overflow-below','true');
 await expect(jump).toHaveCount(1);
 await jump.click();
 await expect(pane).toHaveAttribute('data-overflow-below','false');
 await expect(jump).toHaveCount(0);

 // 4. Rapid streaming growth while pinned to bottom: zero stale bottom-fade or jump-button frames.
 const initialStreamHeight=await pane.evaluate(el=>el.scrollHeight);
 await page.evaluate(()=>{
  window.__staleBelowFrames=0;
  window.__paintedBelowFrames=0;
  window.__jumpFlashFrames=0;
  window.__sampledFrames=0;
  window.__sampling=true;
  const channel=new MessageChannel();
  channel.port1.onmessage=()=>{
   if(!window.__sampling)return;
   const el=document.querySelector('.a-messages');
   if(el){
    const rem=Math.max(0,el.scrollHeight-el.clientHeight-el.scrollTop);
    window.__sampledFrames++;
    if(el.dataset.overflowBelow==='true'&&rem<=1)window.__staleBelowFrames++;
    if(el.dataset.overflowBelow==='true')window.__paintedBelowFrames++;
    if(document.querySelector('.a-chat-jump'))window.__jumpFlashFrames++;
   }
  };
  const sample=()=>{
   if(!window.__sampling)return;
   // Post to MessageChannel so sampling runs after ALL rAF callbacks for this frame finish.
   channel.port2.postMessage(null);
   requestAnimationFrame(sample);
  };
  requestAnimationFrame(sample);
 });

 let streamText='Streaming start ';
 for(let step=0;step<25;step++){
  streamText+=Array.from({length:40},(_,i)=>`token${step}_${i}`).join(' ')+' ';
  state={
   ...state,
   revision:state.revision+1,
   sessions:state.sessions.map(s=>s.id==='long-a'?{
    ...s,
    status:'running',
    streaming:streamText,
    streamingId:'stream-fast',
   }:s),
  };
  await page.evaluate(s=>window.emitState(s),snapshot());
  await page.waitForTimeout(16);
 }
 await waitFrames();
 const streamStats=await page.evaluate(()=>{
  window.__sampling=false;
  const el=document.querySelector('.a-messages');
  return {
   sampled:window.__sampledFrames,
   staleBelow:window.__staleBelowFrames,
   paintedBelow:window.__paintedBelowFrames,
   jumpFlash:window.__jumpFlashFrames,
   remaining:Math.max(0,el.scrollHeight-el.clientHeight-el.scrollTop),
   scrollHeight:el.scrollHeight,
  };
 });
 assert.ok(streamStats.scrollHeight>initialStreamHeight,`expected transcript scrollHeight to grow during rapid stream (${initialStreamHeight} -> ${streamStats.scrollHeight})`);
 assert.ok(streamStats.sampled>10,`expected sampled frames during rapid stream, got ${streamStats.sampled}`);
 assert.equal(streamStats.staleBelow,0,`expected 0 stale data-overflow-below frames during rapid streaming, got ${JSON.stringify(streamStats)}`);
 assert.equal(streamStats.paintedBelow,0,`expected 0 bottom-fade frames after rAF settlement during rapid streaming, got ${JSON.stringify(streamStats)}`);
 assert.equal(streamStats.jumpFlash,0,`expected 0 jump-button flash frames during rapid streaming, got ${JSON.stringify(streamStats)}`);
 assert.ok(streamStats.remaining<=2,`expected still pinned to bottom after rapid streaming, remaining=${streamStats.remaining}`);

 assert.deepEqual(errors,[],'no uncaught page errors');
 console.log('PASS: chat switches, hostInstanceId remount, appearance recovery remount, and rapid streaming (0 stale frames).',JSON.stringify(streamStats));
}finally{
 await browser?.close();
 await vite?.close();
}
