// Real compiled Chromium verification of the responsive long-response top rail:
// D (Card Spine Rail) on wide panes -> B (Top-Center Mirror Pill) on narrow panes,
// targeting the top of the active assistant response with wheel forwarding,
// wide-table clearance, short-response silence, streaming finalization, and
// keyboard focus/modal hygiene.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,expect as baseExpect} from '@playwright/test';
import {startClientArtifactFixture} from './client-artifact-fixture.mjs';
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';
import {buildIdentity} from '../scripts/build-identity.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),dist=join(root,'dist');
const expect=baseExpect.configure({timeout:5000});
if(process.argv.includes('--build'))execFileSync('npm',['run','build'],{stdio:'inherit'});
const built=JSON.parse(await readFile(join(dist,'build.json')));
assert.deepEqual(built,buildIdentity(root));

function makeLongMarkdown(label,sections=12){
 return [
  `## ${label} Overview`,
  `Read the [release notes](https://example.com/${label}) for full details.`,
  ...Array.from({length:sections},(_,i)=>`### Section ${i+1}\n\n`+
   `Paragraph ${i+1} for ${label}: `+
   'Detailed verification evidence covering layout stability, focus ordering, and passive overflow detection. '.repeat(6)),
 ].join('\n\n');
}

function makeWideTableMarkdown(){
 const cols=['Component','Owner','Viewport','Breakout','Gutter','Fallback','Status'];
 const header='| '+cols.join(' | ')+' |';
 const sep='| '+cols.map(()=>'---').join(' | ')+' |';
 const rows=Array.from({length:18},(_,i)=>
  `| module-component-row-${i+1} | amplifier-client-web-owner | 1440x820-desktop | symmetric-1240px-wide | measured-inline-start | top-center-pill | verified-pass-${i+1} |`
 );
 return [
  '## Wide Table Audit',
  'Introductory paragraph before a wide 7-column table.',
  [header,sep,...rows].join('\n'),
  ...Array.from({length:8},(_,i)=>`### Post-table section ${i+1}\n\n`+'Additional prose below the wide table to ensure the response spans multiple viewports cleanly. '.repeat(5)),
 ].join('\n\n');
}

const workspace={id:'work',name:'Fixture workspace',path:'/fixture-workspace',available:true};
const longChat={
 id:'chat-long',sessionKind:'root',title:'Long response chat',workspace:workspace.path,workspaceId:workspace.id,status:'idle',
 historyManaged:false,historyLoaded:true,draft:'',
 messages:[
  {id:'u-1',role:'user',text:'First short question',createdAt:1000},
  {id:'a-1',role:'assistant',text:Array.from({length:6},(_,i)=>`Short reply paragraph ${i+1} that still fits easily on one screen.`).join('\n\n'),createdAt:1001},
  {id:'u-2',role:'user',text:'Give me the full audit report',createdAt:1002},
  {id:'a-2',role:'assistant',text:makeLongMarkdown('audit',14),createdAt:1003},
 ],
 execution:{nodes:[],turns:[]},
};
const wideTableChat={
 id:'chat-table',sessionKind:'root',title:'Wide table chat',workspace:workspace.path,workspaceId:workspace.id,status:'idle',
 historyManaged:false,historyLoaded:true,draft:'',
 messages:[
  {id:'wtu-1',role:'user',text:'Show the wide matrix',createdAt:2500},
  {id:'wta-1',role:'assistant',text:makeWideTableMarkdown(),createdAt:2501},
 ],
 execution:{nodes:[],turns:[]},
};
const shortChat={
 id:'chat-short',sessionKind:'root',title:'Short chat',workspace:workspace.path,workspaceId:workspace.id,status:'idle',
 historyManaged:false,historyLoaded:true,draft:'',
 messages:[
  {id:'su-1',role:'user',text:'Quick ping',createdAt:2000},
  {id:'sa-1',role:'assistant',text:'Everything is green.',createdAt:2001},
 ],
 execution:{nodes:[],turns:[]},
};
const streamChat={
 id:'chat-stream',sessionKind:'root',title:'Streaming chat',workspace:workspace.path,workspaceId:workspace.id,status:'running',
 historyManaged:false,historyLoaded:true,draft:'',
 streamingId:'stream-live-1',
 streaming:makeLongMarkdown('live-stream',12),
 messages:[
  {id:'tu-1',role:'user',text:'Stream a long architectural walkthrough',createdAt:3000},
 ],
 execution:{nodes:[],turns:[]},
};

let state={
 revision:1,
 view:{setupJourney:'done',workSurface:'chat',navPinned:true,navExpanded:true,draft:''},
 settings:{workspace:workspace.path,suggestedMessages:false},
 runtime:{available:true},
 selectedSessionId:'chat-long',
 selectedWorkspaceId:workspace.id,
 workspaces:[workspace],
 sessions:[longChat,wideTableChat,shortChat,streamChat],
 canvas:{open:false},
};

const quiet=new Set(['appearance.client.report','shell.report','theme.list','attention.read','providers.suggestionModels','configuration.defaults',
 'providers.list','providers.decisionModels','externalAgents.list','capacity.read','computers.list','settings.read','bundles.list','routing.list','modules.diagnostics','modelCapacity.read','updates.read','appearance.preferences.read']);
const shell=createShellHttpFixture(()=>state);
const snapshot=()=>{const frame=shell.state();return {...frame,client:{...frame.client,historyScope:'response-top-rail'}}};
const json=(res,body,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body))};
const errors=[];

async function handle(req,res){
 const url=new URL(req.url,'http://127.0.0.1'),path=url.pathname;
 if(!path.startsWith('/api/'))return false;
 let raw='';for await(const chunk of req)raw+=chunk;
 const body=raw?JSON.parse(raw):null;
 const adapted=shell.response({url:()=>url.href,postDataJSON:()=>body});
 if(adapted!==undefined){json(res,adapted);return true}
 if(path==='/api/conversation/navigation'&&req.method==='GET'){
  const sid=url.searchParams.get('sessionId');
  const row=state.sessions.find(s=>s.id===sid);
  const turns=(row?.messages||[]).filter(m=>m.role==='user').map(m=>({id:m.id,text:m.text}));
  json(res,{revision:createHash('sha256').update(sid||'').digest('hex'),source:'saved',turns,totalMessages:row?.messages?.length||0});
  return true;
 }
 if(path==='/api/conversation/annotations'){
  const items=Object.fromEntries((body?.messageIds||[]).map(id=>[id,{reactions:[],assistantReactions:[]}]));
  json(res,{sessionId:body?.sessionId,revision:0,items});
  return true;
 }
 if(path==='/api/outputs/media'&&req.method==='GET'){json(res,{items:[],overflow:false,mediaRevision:0});return true}
 if(path==='/api/state'&&req.method==='GET'){json(res,snapshot());return true}
 if(path==='/api/actions'&&req.method==='GET'){json(res,[]);return true}
 if(path==='/api/view'&&req.method==='POST'){json(res,{accepted:true});return true}
 if(path==='/api/actions'&&req.method==='POST'){
  const action=body.action==='shell.command'?body.args.action:body.action;
  const args=body.action==='shell.command'?body.args.args:body.args;
  if(quiet.has(action)){json(res,{accepted:true,result:{}});return true}
  if(action==='session.select'){
   state={...state,revision:state.revision+1,selectedSessionId:args.id};
  }else if(action==='view.update'||action==='shell.view.update'){
   state={...state,revision:state.revision+1,view:{...state.view,...(args.patch||{})}};
  }
  const frame=snapshot();
  json(res,{accepted:true,hostInstanceId:frame.client.hostInstanceId,stateRevision:frame.revision,state:frame});
  return true;
 }
 json(res,{ok:true});
 return true;
}

const server=await startClientArtifactFixture({webDirectory:dist},{handleRequest:handle,errors});
const browser=await chromium.launch({
 headless:true,
 ...(process.env.UNIFIED_BROWSER_SINGLE_PROCESS?{args:['--no-zygote','--single-process','--disable-gpu']}:{}),
});

try{
 const page=await browser.newPage({viewport:{width:1440,height:820}});
 await page.emulateMedia({reducedMotion:'no-preference'});
 page.on('pageerror',e=>errors.push(e.stack||e.message));
 await page.addInitScript(installFixtureEvents);
 await page.goto(server.origin);

 const pane=page.locator('.a-messages');
 const rail=page.locator('[data-part="response-top-rail"]');
 const button=page.locator('[data-part="response-top-button"]');
 const jumpBottom=page.locator('.a-chat-jump button');
 const longArticle=page.locator('article[data-message-id="a-2"]');

 // 1. Wide desktop at bottom of long response -> Spine mode (D), zero overlap, unclipped focused outline.
 await expect(longArticle).toBeVisible();
 await expect(rail).toHaveAttribute('data-mode','spine');

 await button.focus();
 const wideGeom=await page.evaluate(()=>{
  const vp=document.querySelector('[data-part="transcript-viewport"]').getBoundingClientRect();
  const spine=document.querySelector('[data-part="response-top-rail"]').getBoundingClientRect();
  const cap=document.querySelector('[data-part="response-top-button"]').getBoundingClientRect();
  const card=document.querySelector('article[data-message-id="a-2"] > .a-message-body').getBoundingClientRect();
  const convRail=document.querySelector('.a-conversation-rail');
  const convRailRect=convRail&&getComputedStyle(convRail).visibility!=='hidden'&&getComputedStyle(convRail).display!=='none'?convRail.getBoundingClientRect():null;
  return {vp,spine,cap,card,convRailRect};
 });
 assert.ok(wideGeom.spine.right<=wideGeom.card.left,'spine must sit outside the assistant card with zero text overlap');
 assert.ok(wideGeom.cap.left>=wideGeom.vp.left+4,'focused spine cap outline must not clip against viewport start edge');
 if(wideGeom.convRailRect&&wideGeom.convRailRect.width>0){
  assert.ok(wideGeom.spine.left>=wideGeom.convRailRect.right,'spine must clear visible ConversationRail');
 }

 // Clicking spine cap smoothly glides (eased over ~190-340ms under standard motion)
 // to top of assistant response (NOT user prompt above) and hides rail.
 const capCenter={x:wideGeom.cap.left+wideGeom.cap.width/2,y:wideGeom.cap.top+wideGeom.cap.height/2};
 await page.evaluate(()=>{
  const p=document.querySelector('.a-messages');
  window.__scrollTrace=[Math.round(p.scrollTop)];
  window.__scrollTraceHandler=()=>window.__scrollTrace.push(Math.round(p.scrollTop));
  p.addEventListener('scroll',window.__scrollTraceHandler,{passive:true});
 });
 await page.mouse.click(capCenter.x,capCenter.y);
 await expect(rail).toHaveCount(0);
 await expect(jumpBottom).toHaveCount(1);
 await expect.poll(()=>page.evaluate(()=>{
  const p=document.querySelector('.a-messages').getBoundingClientRect();
  const a=document.querySelector('article[data-message-id="a-2"]').getBoundingClientRect();
  return Math.abs(Math.round(a.top-p.top)-16)<=4;
 })).toBe(true);
 const landed=await page.evaluate(()=>{
  const p=document.querySelector('.a-messages');
  p.removeEventListener('scroll',window.__scrollTraceHandler);
  const pRect=p.getBoundingClientRect();
  const a=document.querySelector('article[data-message-id="a-2"]').getBoundingClientRect();
  const u=document.querySelector('article[data-message-id="u-2"]').getBoundingClientRect();
  const trace=[...new Set(window.__scrollTrace)];
  const start=trace[0],end=Math.round(p.scrollTop);
  const intermediates=trace.filter(v=>v<start-20&&v>end+20);
  return {articleOffset:Math.round(a.top-pRect.top),userTop:Math.round(u.top-pRect.top),intermediates:intermediates.length,trace};
 });
 assert.ok(Math.abs(landed.articleOffset-16)<=4,`expected assistant top near 16px scroll padding, got ${landed.articleOffset}`);
 assert.ok(landed.userTop<0,'target should be assistant response top, not the preceding user prompt');
 assert.ok(landed.intermediates>=2,`standard motion should ease across intermediate frames, got trace=${JSON.stringify(landed.trace)}`);

 // 2. Wheel forwarding: leave pointer right where cap reappears and wheel down continuously -> pane never stalls!
 let prevTop=await pane.evaluate(el=>el.scrollTop);
 for(let i=0;i<5;i++){
  await page.mouse.wheel(0,180);
  await expect.poll(()=>pane.evaluate(el=>el.scrollTop)).toBeGreaterThan(prevTop);
  prevTop=await pane.evaluate(el=>el.scrollTop);
 }
 await expect(rail).toHaveAttribute('data-mode','spine');

 // Clicking the vertical spine track smoothly glides back to top; double-clicking the cap
 // mid-glide (second click landing on pane after rail unmounts) must still finish cleanly at 16px!
 await page.locator('.a-response-spine-track').click();
 await expect(rail).toHaveCount(0);
 await expect.poll(()=>page.evaluate(()=>{
  const p=document.querySelector('.a-messages').getBoundingClientRect();
  const a=document.querySelector('article[data-message-id="a-2"]').getBoundingClientRect();
  return Math.abs(Math.round(a.top-p.top)-16)<=2;
 })).toBe(true);

 await pane.evaluate(el=>{el.scrollTop=el.scrollHeight;el.dispatchEvent(new Event('scroll'))});
 await expect(rail).toHaveAttribute('data-mode','spine');
 const dblBox=await button.boundingBox();
 await page.mouse.click(dblBox.x+dblBox.width/2,dblBox.y+dblBox.height/2);
 // Second click fires as rail hides so pointerdown lands on pane — glide must still finish cleanly at 16px.
 await expect(rail).toHaveCount(0);
 await page.mouse.click(dblBox.x+dblBox.width/2,dblBox.y+dblBox.height/2);
 await expect.poll(()=>page.evaluate(()=>{
  const p=document.querySelector('.a-messages').getBoundingClientRect();
  const a=document.querySelector('article[data-message-id="a-2"]').getBoundingClientRect();
  return Math.abs(Math.round(a.top-p.top)-16)<=2;
 })).toBe(true);

 // 3. Short response (~256px, fits on screen) scrolled partway off-screen with >64px still visible stays hidden!
 await pane.evaluate(el=>{
  const a=el.querySelector('article[data-message-id="a-1"]');
  el.scrollTop=a.offsetTop+70;
  el.dispatchEvent(new Event('scroll'));
 });
 await expect.poll(()=>pane.evaluate(el=>{
  const p=el.getBoundingClientRect(),a=el.querySelector('article[data-message-id="a-1"]').getBoundingClientRect();
  return p.top-a.top>48&&a.bottom-p.top>80&&a.height<p.height-16;
 })).toBe(true);
 // Wait two animation frames so the rAF-coalesced observer settles before asserting absence.
 await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 await expect(rail).toHaveCount(0);

 // 4. Wide breakout table (7 columns): once data-wide settles, spine NEVER overlaps the table
 //    (either clears it or falls back to pill), and in pill mode with a pinned sticky table header
 //    the pill shifts below the pinned thead th cells instead of hiding column labels.
 state={...state,revision:state.revision+1,selectedSessionId:'chat-table'};
 await page.evaluate(s=>window.emitState(s),snapshot());
 await expect(pane).toHaveAttribute('data-session-id','chat-table');
 await expect(page.locator('article[data-message-id="wta-1"] .a-table-frame[data-wide="true"]')).toHaveCount(1);
 await expect.poll(()=>page.evaluate(()=>{
  const r=document.querySelector('[data-part="response-top-rail"]');
  const t=document.querySelector('article[data-message-id="wta-1"] .a-table-frame[data-wide="true"]');
  if(!r||!t)return 'unsettled';
  return r.dataset.mode==='pill'||r.getBoundingClientRect().right<=t.getBoundingClientRect().left?'clear':'overlap';
 })).toBe('clear');

 // Scroll into the middle of the wide table at 1180px so the table header pins and the rail uses pill mode -> pill clears pinned thead th!
 await page.setViewportSize({width:1180,height:820});
 await pane.evaluate(el=>{
  const table=el.querySelector('article[data-message-id="wta-1"] .a-table-frame');
  const pRect=el.getBoundingClientRect(),tRect=table.getBoundingClientRect();
  el.scrollTop=el.scrollTop+(tRect.top-pRect.top)+140;
  el.dispatchEvent(new Event('scroll'));
 });
 await expect.poll(()=>page.evaluate(()=>{
  const r=document.querySelector('[data-part="response-top-rail"]');
  const btn=document.querySelector('[data-part="response-top-button"]');
  const th=document.querySelector('article[data-message-id="wta-1"] .a-table-frame[data-sticky-header="true"][data-sticky-pinned="true"] thead th');
  if(!r||!btn||!th)return 'waiting';
  if(r.dataset.mode!=='pill')return 'not-pill';
  return btn.getBoundingClientRect().top>=th.getBoundingClientRect().bottom?'pill-below-header':'pill-overlap';
 })).toBe('pill-below-header');
 await page.setViewportSize({width:1440,height:820});

 // 5. Keyboard navigation: Alt+ArrowUp, composer guard, modal guard, Enter focus handoff, next Tab, blur cleanup.
 state={...state,revision:state.revision+1,selectedSessionId:'chat-long'};
 await page.evaluate(s=>window.emitState(s),snapshot());
 await expect(pane).toHaveAttribute('data-session-id','chat-long');
 await pane.evaluate(el=>{el.scrollTop=el.scrollHeight;el.dispatchEvent(new Event('scroll'))});
 await expect(rail).toHaveAttribute('data-mode','spine');

 // Composer guard: Alt+ArrowUp inside composer must not jump.
 const composer=page.locator('.a-markdown-composer');
 await composer.click();
 const scrollBeforeComposerKey=await pane.evaluate(el=>el.scrollTop);
 await page.keyboard.press('Alt+ArrowUp');
 await expect.poll(()=>pane.evaluate(el=>el.scrollTop)).toBe(scrollBeforeComposerKey);

 // Blocking modal guard: Alt+ArrowUp with dialog open must not scroll transcript behind modal.
 await page.evaluate(()=>{
  document.activeElement?.blur();
  const dlg=document.createElement('div');
  dlg.id='test-blocking-dialog';
  dlg.setAttribute('role','dialog');
  dlg.style.cssText='position:fixed;inset:40px;width:200px;height:100px;background:#000';
  document.body.appendChild(dlg);
 });
 await page.keyboard.press('Alt+ArrowUp');
 await expect.poll(()=>pane.evaluate(el=>el.scrollTop)).toBe(scrollBeforeComposerKey);
 await page.evaluate(()=>document.getElementById('test-blocking-dialog')?.remove());

 // Unblocked Alt+ArrowUp jumps to assistant top, focuses <article>, and Tab enters its first link.
 await page.keyboard.press('Alt+ArrowUp');
 await expect(rail).toHaveCount(0);
 const activeAfterShortcut=await page.evaluate(()=>({
  id:document.activeElement?.dataset?.messageId||null,
  tabIndex:document.activeElement?.getAttribute('tabindex'),
 }));
 assert.equal(activeAfterShortcut.id,'a-2','Alt+ArrowUp should move focus to the assistant response article');
 assert.equal(activeAfterShortcut.tabIndex,'-1');
 await page.keyboard.press('Tab');
 const activeAfterTab=await page.evaluate(()=>({
  tag:document.activeElement?.tagName,
  href:document.activeElement?.getAttribute?.('href')||null,
  articleTabIndex:document.querySelector('article[data-message-id="a-2"]')?.getAttribute('tabindex'),
 }));
 assert.equal(activeAfterTab.tag,'A','next Tab after jumping to top should enter the response content');
 assert.equal(activeAfterTab.href,'https://example.com/audit');
 assert.equal(activeAfterTab.articleTabIndex,null,'temporary tabindex=-1 should clean up on blur');

 // Button keyboard Enter (trigger unmounts) also moves focus cleanly to destination article.
 await pane.evaluate(el=>{el.scrollTop=el.scrollHeight;el.dispatchEvent(new Event('scroll'))});
 await expect(button).toBeVisible();
 await button.focus();
 await page.keyboard.press('Enter');
 await expect(rail).toHaveCount(0);
 assert.equal(await page.evaluate(()=>document.activeElement?.dataset?.messageId),'a-2');

 // 6. Short chat stays completely quiet.
 state={...state,revision:state.revision+1,selectedSessionId:'chat-short'};
 await page.evaluate(s=>window.emitState(s),snapshot());
 await expect(pane).toHaveAttribute('data-session-id','chat-short');
 await expect(rail).toHaveCount(0);

 // 7. Live streaming response: jump pauses follow-tail (verified after new tokens actually render + increase height),
 //    and finalizing stream into same-ID persisted article keeps the button functional!
 state={...state,revision:state.revision+1,selectedSessionId:'chat-stream'};
 await page.evaluate(s=>window.emitState(s),snapshot());
 await expect(pane).toHaveAttribute('data-session-id','chat-stream');
 await expect(rail).toHaveAttribute('data-mode','spine');
 await button.click();
 await expect(rail).toHaveCount(0);
 await expect.poll(()=>page.evaluate(()=>{
  const p=document.querySelector('.a-messages').getBoundingClientRect();
  const a=document.querySelector('article[data-stream-id="stream-live-1"]').getBoundingClientRect();
  return Math.abs(Math.round(a.top-p.top)-16)<=4;
 })).toBe(true);
 const beforeStreamMore=await pane.evaluate(el=>({top:el.scrollTop,height:el.scrollHeight}));
 const appendedText=streamChat.streaming+'\n\n### Streamed appendix\n\n'+'Fresh live tokens arriving while reading the top. '.repeat(24);
 state={
  ...state,
  revision:state.revision+1,
  sessions:state.sessions.map(s=>s.id==='chat-stream'?{...s,streaming:appendedText}:s),
 };
 await page.evaluate(s=>window.emitState(s),snapshot());
 await expect(page.getByRole('heading',{name:'Streamed appendix'})).toBeAttached();
 await expect.poll(()=>pane.evaluate(el=>el.scrollHeight)).toBeGreaterThan(beforeStreamMore.height);
 const topAfterMoreTokens=await pane.evaluate(el=>el.scrollTop);
 assert.ok(Math.abs(topAfterMoreTokens-beforeStreamMore.top)<=4,`streaming must not yank scrollTop back to bottom (${beforeStreamMore.top} -> ${topAfterMoreTokens})`);
 await expect(jumpBottom).toHaveCount(1);

 // Scroll back to bottom of stream, activate via keyboard (Alt+ArrowUp), and finalize stream into
 // persisted article with SAME ID ('stream-live-1') MID-GLIDE -> glide finishes at 16px AND transfers focus!
 await pane.evaluate(el=>{el.scrollTop=el.scrollHeight;el.dispatchEvent(new Event('scroll'))});
 await expect(rail).toHaveAttribute('data-mode','spine');
 await page.evaluate(()=>document.activeElement?.blur());
 await page.keyboard.press('Alt+ArrowUp');
 state={
  ...state,
  revision:state.revision+1,
  sessions:state.sessions.map(s=>s.id==='chat-stream'
   ?{...s,status:'idle',streaming:'',streamingId:undefined,messages:[...s.messages,{id:'stream-live-1',role:'assistant',text:appendedText,createdAt:3001}]}
   :s),
 };
 await page.evaluate(s=>window.emitState(s),snapshot());
 await expect(page.locator('article[data-message-id="stream-live-1"]')).toBeVisible();
 await expect(rail).toHaveCount(0);
 await expect.poll(()=>page.evaluate(()=>{
  const p=document.querySelector('.a-messages').getBoundingClientRect();
  const a=document.querySelector('article[data-message-id="stream-live-1"]').getBoundingClientRect();
  return Math.abs(Math.round(a.top-p.top)-16)<=2;
 })).toBe(true);
 assert.equal(await page.evaluate(()=>document.activeElement?.dataset?.messageId),'stream-live-1','mid-glide same-ID stream finalization should preserve keyboard focus on the finalized article');

 // 8. Resize focus preservation (spine -> pill keeps button focused) + Space activation + wheel over pill.
 state={...state,revision:state.revision+1,selectedSessionId:'chat-long'};
 await page.evaluate(s=>window.emitState(s),snapshot());
 await expect(pane).toHaveAttribute('data-session-id','chat-long');
 await pane.evaluate(el=>{el.scrollTop=el.scrollHeight;el.dispatchEvent(new Event('scroll'))});
 await expect(rail).toHaveAttribute('data-mode','spine');
 await button.focus();
 await page.setViewportSize({width:480,height:800});
 await expect(rail).toHaveAttribute('data-mode','pill');
 await expect(button).toContainText('Top of response');
 await expect(button).toBeFocused();

 // Wheel over the narrow pill forwards cleanly to the transcript pane.
 const pillBox=await button.boundingBox();
 const beforePillWheel=await pane.evaluate(el=>el.scrollTop);
 await page.mouse.move(pillBox.x+pillBox.width/2,pillBox.y+pillBox.height/2);
 await page.mouse.wheel(0,-160);
 await expect.poll(()=>pane.evaluate(el=>el.scrollTop)).toBeLessThan(beforePillWheel);

 // Space key activates the focused narrow pill and focuses destination article.
 await button.focus();
 await page.keyboard.press('Space');
 await expect(rail).toHaveCount(0);
 assert.equal(await page.evaluate(()=>document.activeElement?.dataset?.messageId),'a-2');

 // 9. Reduced motion (Appearance -> Motion / prefers-reduced-motion: reduce) jumps immediately without intermediate frames.
 await page.setViewportSize({width:1440,height:820});
 await page.emulateMedia({reducedMotion:'reduce'});
 await pane.evaluate(el=>{el.scrollTop=el.scrollHeight;el.dispatchEvent(new Event('scroll'))});
 await expect(rail).toHaveAttribute('data-mode','spine');
 const reducedResult=await page.evaluate(async()=>{
  const p=document.querySelector('.a-messages');
  const start=Math.round(p.scrollTop);
  const trace=[start];
  const handler=()=>trace.push(Math.round(p.scrollTop));
  p.addEventListener('scroll',handler,{passive:true});
  document.querySelector('[data-part="response-top-button"]').click();
  const immediateTop=Math.round(p.scrollTop);
  const a=document.querySelector('article[data-message-id="a-2"]').getBoundingClientRect();
  const pRect=p.getBoundingClientRect();
  const articleOffset=Math.round(a.top-pRect.top);
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  const finalTop=Math.round(p.scrollTop);
  p.removeEventListener('scroll',handler);
  const intermediates=[...new Set(trace)].filter(v=>v<start-20&&v>finalTop+20);
  return {start,immediateTop,finalTop,articleOffset,intermediates};
 });
 assert.ok(reducedResult.immediateTop<reducedResult.start-200,'reduced motion should jump immediately on click');
 assert.ok(Math.abs(reducedResult.articleOffset-16)<=4,`reduced motion should land synchronously at 16px, got ${reducedResult.articleOffset}`);
 assert.equal(reducedResult.finalTop,reducedResult.immediateTop,'reduced motion should not continue animating after click');
 assert.deepEqual(reducedResult.intermediates,[],'reduced motion must have zero intermediate scroll positions');
 await expect(rail).toHaveCount(0);

 assert.deepEqual(errors,[]);
 console.log('response-top-rail-browser: all wide spine, smooth-scroll, reduced-motion, wheel-forwarding, wide-table, short-reply, streaming-finalization, keyboard/modal, and narrow pill checks passed');
}finally{
 await browser.close();
 await server.close();
}
