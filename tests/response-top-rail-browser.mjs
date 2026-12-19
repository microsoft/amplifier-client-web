// Real compiled Chromium verification of the responsive long-response top rail:
// D (Card Spine Rail) on wide panes -> B (Top-Center Mirror Pill) on narrow panes,
// targeting the top of the active assistant response with keyboard focus hygiene
// and live-stream follow-tail pausing.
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

const workspace={id:'work',name:'Fixture workspace',path:'/fixture-workspace',available:true};
const longChat={
 id:'chat-long',sessionKind:'root',title:'Long response chat',workspace:workspace.path,workspaceId:workspace.id,status:'idle',
 historyManaged:false,historyLoaded:true,draft:'',
 messages:[
  {id:'u-1',role:'user',text:'First short question',createdAt:1000},
  {id:'a-1',role:'assistant',text:'Short reply that fits easily on screen.',createdAt:1001},
  {id:'u-2',role:'user',text:'Give me the full audit report',createdAt:1002},
  {id:'a-2',role:'assistant',text:makeLongMarkdown('audit',14),createdAt:1003},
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
 sessions:[longChat,shortChat,streamChat],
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
 page.on('pageerror',e=>errors.push(e.stack||e.message));
 await page.addInitScript(installFixtureEvents);
 await page.goto(server.origin);

 const pane=page.locator('.a-messages');
 const rail=page.locator('[data-part="response-top-rail"]');
 const button=page.locator('[data-part="response-top-button"]');
 const jumpBottom=page.locator('.a-chat-jump button');
 const longArticle=page.locator('article[data-message-id="a-2"]');

 // 1. Wide desktop at bottom of long response -> Spine mode (D), zero overlap, unclipped focus outline.
 await expect(longArticle).toBeVisible();
 await expect(rail).toHaveAttribute('data-mode','spine');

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
 assert.ok(wideGeom.cap.left>=wideGeom.vp.left+4,'spine cap focus outline must not clip against viewport start edge');
 if(wideGeom.convRailRect&&wideGeom.convRailRect.width>0){
  assert.ok(wideGeom.spine.left>=wideGeom.convRailRect.right,'spine must clear visible ConversationRail');
 }

 // Clicking spine cap scrolls cleanly to top of assistant response (NOT user prompt above) and hides rail.
 await button.click();
 await expect(rail).toHaveCount(0);
 await expect(jumpBottom).toHaveCount(1);
 const landed=await page.evaluate(()=>{
  const p=document.querySelector('.a-messages').getBoundingClientRect();
  const a=document.querySelector('article[data-message-id="a-2"]').getBoundingClientRect();
  const u=document.querySelector('article[data-message-id="u-2"]').getBoundingClientRect();
  return {articleOffset:Math.round(a.top-p.top),userTop:Math.round(u.top-p.top)};
 });
 assert.ok(Math.abs(landed.articleOffset-16)<=4,`expected assistant top near 16px scroll padding, got ${landed.articleOffset}`);
 assert.ok(landed.userTop<0,'target should be assistant response top, not the preceding user prompt');

 // 2. Mid-response scroll shows spine again; clicking the vertical spine track jumps back to top.
 await pane.evaluate(el=>{
  const a=el.querySelector('article[data-message-id="a-2"]');
  el.scrollTop=a.offsetTop+Math.round(a.offsetHeight*0.45);
  el.dispatchEvent(new Event('scroll'));
 });
 await expect(rail).toHaveAttribute('data-mode','spine');
 await page.locator('.a-response-spine-track').click();
 await expect(rail).toHaveCount(0);

 // 3. Keyboard navigation: Enter on spine cap + Alt+ArrowUp + text-input guard + next Tab inside response.
 await pane.evaluate(el=>{el.scrollTop=el.scrollHeight;el.dispatchEvent(new Event('scroll'))});
 await expect(rail).toHaveAttribute('data-mode','spine');

 // Focus inside composer: Alt+ArrowUp must NOT hijack text editing.
 const composer=page.locator('.a-markdown-composer');
 await composer.click();
 const scrollBeforeComposerKey=await pane.evaluate(el=>el.scrollTop);
 await page.keyboard.press('Alt+ArrowUp');
 await page.waitForTimeout(120);
 assert.equal(await pane.evaluate(el=>el.scrollTop),scrollBeforeComposerKey,'Alt+ArrowUp must not hijack composer editing');

 // Blur composer -> Alt+ArrowUp jumps to assistant top, focuses <article>, and Tab moves into its link.
 await page.evaluate(()=>document.activeElement?.blur());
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

 // 4. Short chat stays completely quiet.
 state={...state,revision:state.revision+1,selectedSessionId:'chat-short'};
 await page.evaluate(s=>window.emitState(s),snapshot());
 await expect(pane).toHaveAttribute('data-session-id','chat-short');
 await expect(rail).toHaveCount(0);

 // 5. Live streaming response: jumping to top pauses follow-tail so new streamed chunks do not yank back down.
 state={...state,revision:state.revision+1,selectedSessionId:'chat-stream'};
 await page.evaluate(s=>window.emitState(s),snapshot());
 await expect(pane).toHaveAttribute('data-session-id','chat-stream');
 await expect(rail).toHaveAttribute('data-mode','spine');
 await button.click();
 await expect(rail).toHaveCount(0);
 const topAfterStreamJump=await pane.evaluate(el=>el.scrollTop);
 state={
  ...state,
  revision:state.revision+1,
  sessions:state.sessions.map(s=>s.id==='chat-stream'
   ?{...s,streaming:s.streaming+'\n\n### Streamed appendix\n\n'+'Fresh live tokens arriving while reading the top. '.repeat(24)}
   :s),
 };
 await page.evaluate(s=>window.emitState(s),snapshot());
 await page.waitForTimeout(180);
 const topAfterMoreTokens=await pane.evaluate(el=>el.scrollTop);
 assert.ok(Math.abs(topAfterMoreTokens-topAfterStreamJump)<=4,`streaming must not yank scrollTop back to bottom (${topAfterStreamJump} -> ${topAfterMoreTokens})`);
 await expect(jumpBottom).toHaveCount(1);

 // 6. Narrow viewport (480x800): automatically switches to B (Top-Center Mirror Pill) and jumps cleanly.
 state={...state,revision:state.revision+1,selectedSessionId:'chat-long'};
 await page.evaluate(s=>window.emitState(s),snapshot());
 await expect(pane).toHaveAttribute('data-session-id','chat-long');
 await page.setViewportSize({width:480,height:800});
 await pane.evaluate(el=>{el.scrollTop=el.scrollHeight;el.dispatchEvent(new Event('scroll'))});
 await expect(rail).toHaveAttribute('data-mode','pill');
 await expect(button).toContainText('Top of response');
 await button.click();
 await expect(rail).toHaveCount(0);

 assert.deepEqual(errors,[]);
 console.log('response-top-rail-browser: all desktop spine, keyboard, streaming, short-reply, and narrow pill checks passed');
}finally{
 await browser.close();
 await server.close();
}
