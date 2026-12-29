// Compiled App + real Chromium verification of composer focus, typing/paste/Tab routing,
// per-chat scroll & cursor persistence, and bottom-fade overflow accuracy.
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

const workspace={id:'work',name:'Fixture workspace',path:'/fixture-workspace',available:true};
const setup={title:'',workspace:'',location:{kind:'managed'},bundle:'',selection:{}};
const defaults={phase:'ready',bundle:'fixture-bundle',effective:{instance:'fixture',model:'fixture-model'},providers:[{id:'fixture',info:{display_name:'Fixture'}}]};
const chatA={
 id:'chat-a',sessionKind:'root',title:'Alpha chat',workspace:workspace.path,workspaceId:workspace.id,status:'idle',
 historyManaged:true,historyLoaded:true,draft:'Existing alpha draft',
 messages:[{id:'a-1',role:'assistant',text:'Copyable snippet from Alpha chat.'}],
};
const chatB={
 id:'chat-b',sessionKind:'root',title:'Beta chat',workspace:workspace.path,workspaceId:workspace.id,status:'idle',
 historyManaged:true,historyLoaded:true,draft:'',
 messages:[{id:'b-1',role:'assistant',text:'Reference note in Beta chat.'}],
};

let drafts={null:'',['chat-a']:chatA.draft,['chat-b']:chatB.draft};
let attachmentsUploaded=[];
let state={
 revision:1,
 view:{setupJourney:'done',workSurface:'chat',navPinned:true,navExpanded:true,draft:'',newSessionDraft:setup},
 settings:{workspace:workspace.path,suggestedMessages:false},
 runtime:{available:true},
 selectedSessionId:null,
 selectedWorkspaceId:workspace.id,
 workspaces:[workspace],
 sessions:[chatA,chatB],
 canvas:{open:false},
 attachmentDraftId:'draft-1',
 draftAttachments:[],
 workHomeContext:{scope:'all',requestedScope:'all'},
 setup:{providers:[{id:'fixture',module:'provider-fixture',config:{model:'fixture-model'}}],providersLoadedAt:1,providersWorkspace:workspace.path},
 registeredBundles:[{value:'fixture-bundle',label:'Fixture bundle'}],
 draftDefaults:{'["","","managed"]':defaults},
};

const quiet=new Set(['appearance.client.report','shell.report','theme.list','attention.read','providers.suggestionModels','configuration.defaults',
 'providers.list','providers.decisionModels','externalAgents.list','capacity.read','computers.list','settings.read','bundles.list','routing.list','modules.diagnostics','modelCapacity.read','updates.read','appearance.preferences.read']);
const shell=createShellHttpFixture(()=>state,{contextValue:context=>({...context,workHomeContext:state.workHomeContext})});
const snapshot=()=>{const frame=shell.state();return {...frame,client:{...frame.client,historyScope:'composer-focus-ux'}}};
const json=(res,body,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body))};
const update=patch=>{state={...state,...patch,revision:state.revision+1};return state.revision};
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
  json(res,{revision:createHash('sha256').update(row?.messages?.[0]?.id||'empty').digest('hex'),source:'saved',turns:[],totalMessages:row?.messages?.length||0});
  return true;
 }
 if(path==='/api/state'&&req.method==='GET'){json(res,snapshot());return true}
 if(path==='/api/actions'&&req.method==='GET'){json(res,[]);return true}
 if(path==='/api/view'&&req.method==='POST'){json(res,{accepted:true});return true}
 if(path==='/api/actions'&&req.method==='POST'){
  const action=body.action==='shell.command'?body.args.action:body.action;
  const args=body.action==='shell.command'?body.args.args:body.args;
  if(quiet.has(action)){
   json(res,{accepted:true,result:action==='configuration.defaults'?defaults:action==='externalAgents.list'?{agents:[]}:
    action==='computers.list'?{sessionId:args?.sessionId||null,devices:[]}:{}});
   return true;
  }
  const reply=()=>{const frame=snapshot();json(res,{accepted:true,hostInstanceId:frame.client.hostInstanceId,stateRevision:frame.revision,state:frame});};
  if(action==='view.update'||action==='shell.view.update'){
   const patch=args.patch||{};
   const key=String(args.sessionId!==undefined?args.sessionId:state.selectedSessionId);
   if(Object.hasOwn(patch,'draft')){
    drafts[key]=patch.draft;
    state={...state,sessions:state.sessions.map(s=>s.id===args.sessionId?{...s,draft:patch.draft}:s)};
   }
   if(args.sessionId===undefined||args.sessionId===state.selectedSessionId)update({view:{...state.view,...patch}});
   else update({});
   reply();return true;
  }
  if(action==='session.select'){
   const target=state.sessions.find(s=>s.id===args.id);
   update({selectedSessionId:target.id,view:{...state.view,workSurface:'chat',panel:null,draft:drafts[target.id]||'',draftDocument:null}});
   reply();return true;
  }
  if(action==='session.draft'){
   update({selectedSessionId:null,view:{...state.view,workSurface:'chat',panel:null,draft:drafts['null']||'',draftDocument:null,newSessionDraft:setup}});
   reply();return true;
  }
  if(action==='attachment.add'){
   attachmentsUploaded.push({sessionId:args.sessionId??null,name:args.name});
   const item={id:'att-'+attachmentsUploaded.length,name:args.name,kind:'file',size:16};
   if(args.sessionId){
    update({sessions:state.sessions.map(s=>s.id===args.sessionId?{...s,draftAttachments:[...(s.draftAttachments||[]),item]}:s)});
   }else{
    update({draftAttachments:[...state.draftAttachments,item]});
   }
   reply();return true;
  }
 }
 json(res,{accepted:false,error:'Unhandled fixture action: '+path},403);return true;
}

let fixture,browser;
try{
 fixture=await startClientArtifactFixture({webDirectory:dist},{handleRequest:handle,errors});
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({viewport:{width:1280,height:800},permissions:['clipboard-read','clipboard-write'],serviceWorkers:'block'});
 const page=await context.newPage();
 page.on('pageerror',err=>errors.push(err.stack||err.message));
 await page.addInitScript(installFixtureEvents);
 await page.goto(fixture.origin);

 const editor=page.getByRole('textbox',{name:'Message Amplifier',exact:true});
 await expect(editor).toBeVisible();

 // 1. Initial desktop load defaults focus into the composer automatically; when explicitly blurred to BODY, Tab starts in composer and wraps cleanly (no focus trap).
 await expect(editor).toBeFocused();
 await page.evaluate(()=>document.activeElement?.blur?.());
 assert.equal(await page.evaluate(()=>document.activeElement.tagName),'BODY');
 await page.keyboard.press('Tab');
 await expect(editor).toBeFocused();
 let reachedHome=false;
 const homeBtn=page.getByRole('button',{name:'Amplifier Home',exact:true});
 for(let i=0;i<50;i++){
  if(await homeBtn.evaluate(node=>node===document.activeElement)){reachedHome=true;break;}
  await page.keyboard.press('Tab');
 }
 assert.equal(reachedHome,true,'Tab must wrap past the composer to reach header controls without trapping');

 // 1b. Regaining window focus when unfocused (BODY) with collapsed selection restores focus to composer.
 await page.evaluate(()=>document.activeElement?.blur?.());
 assert.equal(await page.evaluate(()=>document.activeElement.tagName),'BODY');
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(editor).toBeFocused();

 // 2. Typing a long multi-line draft in New chat: bottom fade stays OFF at the last visible line, ON only when scrolled up.
 await editor.click();
 for(let i=1;i<=12;i++){
  if(i>1)await page.keyboard.press('Shift+Enter');
  await page.keyboard.insertText(`Line ${i} with descenders gypjq to verify unfaded bottom`);
 }
 await expect.poll(()=>editor.evaluate(el=>el.scrollHeight>el.clientHeight)).toBe(true);
 const overflowAtBottom=await editor.evaluate(el=>{
  const host=el.closest('.a-markdown-composer-host');
  return {above:host.dataset.overflowAbove,below:host.dataset.overflowBelow,scrollTop:el.scrollTop,max:el.scrollHeight-el.clientHeight};
 });
 assert.equal(overflowAtBottom.above,'true','Top fade should be active when lines exist above');
 assert.equal(overflowAtBottom.below,'false','Bottom fade must be OFF when scrolled to the last visible line');
 assert.ok(overflowAtBottom.scrollTop>10,'Composer should be scrolled down');

 // Scroll up to top: bottom fade turns ON because real content now lies below.
 await editor.evaluate(el=>{el.scrollTop=0;el.dispatchEvent(new Event('scroll'));});
 await expect.poll(()=>editor.evaluate(el=>el.closest('.a-markdown-composer-host').dataset.overflowBelow)).toBe('true');

 // Scroll back to the bottom and leave cursor at the end, then save draft settles.
 await editor.evaluate(el=>{el.scrollTop=el.scrollHeight-el.clientHeight;el.dispatchEvent(new Event('scroll'));});
 await expect.poll(()=>editor.evaluate(el=>el.closest('.a-markdown-composer-host').dataset.overflowBelow)).toBe('false');
 await expect.poll(()=>drafts['null']).toContain('Line 12 with descenders gypjq to verify unfaded bottom');
 const savedNewChatTop=await editor.evaluate(el=>el.scrollTop);
 assert.ok(savedNewChatTop>20,'New chat composer should be scrolled down before switching');

 // 3. Switch to Alpha chat (which has a pre-existing draft, no saved position yet):
 //    composer auto-focuses AND cursor defaults to the END of Alpha's draft!
 await page.getByRole('button',{name:'Alpha chat',exact:true}).click();
 await expect(page.getByText('Copyable snippet from Alpha chat.')).toBeVisible();
 await expect(editor).toBeFocused();
 await page.keyboard.type(' +end');
 await expect(editor).toContainText('Existing alpha draft +end');

 // 4. Switch back to New chat via sidebar "+ New chat" button:
 //    composer auto-focuses, restores scrollTop (not reset to 0!), AND restores cursor at the END!
 await page.getByRole('button',{name:'New chat',exact:true}).click();
 await expect(page.getByText('What shall we work on?')).toBeVisible();
 await expect(editor).toBeFocused();
 await expect.poll(()=>editor.evaluate(el=>el.scrollTop)).toBeGreaterThan(savedNewChatTop-4);
 await page.keyboard.type(' TAIL');
 await expect(editor).toContainText('Line 12 with descenders gypjq to verify unfaded bottom TAIL');

 // 4b. Switch Alpha -> Beta -> Back in navigation history to Alpha:
 //     verifies cursor location in the middle of Alpha's draft is preserved across chat switches!
 await page.getByRole('button',{name:'Alpha chat',exact:true}).click();
 await expect(page.getByText('Copyable snippet from Alpha chat.')).toBeVisible();
 await expect(editor).toBeFocused();
 await page.keyboard.press('ArrowLeft');
 await page.keyboard.press('ArrowLeft');
 await page.keyboard.press('ArrowLeft');
 await page.keyboard.press('ArrowLeft');
 await page.getByRole('button',{name:'Beta chat',exact:true}).click();
 await expect(page.getByText('Reference note in Beta chat.')).toBeVisible();
 await expect(editor).toBeFocused();
 await page.getByRole('button',{name:'Back in navigation history',exact:true}).click();
 await expect(page.getByText('Copyable snippet from Alpha chat.')).toBeVisible();
 await expect(editor).toBeFocused();
 await page.keyboard.type('MID');
 await expect(editor).toContainText('Existing alpha draft MID+end');
 await page.keyboard.press('ArrowRight');
 await page.keyboard.press('ArrowRight');
 await page.keyboard.press('ArrowRight');
 await page.keyboard.press('ArrowRight');

 // 5. In Alpha chat, select text in assistant message, copy, then type & paste WITHOUT clicking composer!
 // Select assistant message text and blur composer so activeElement is BODY.
 await page.evaluate(()=>{
  document.activeElement?.blur?.();
  const node=[...document.querySelectorAll('.a-messages *')].find(el=>el.childNodes.length===1&&el.firstChild.nodeType===3&&el.textContent.includes('Copyable snippet'));
  const range=document.createRange();
  range.selectNodeContents(node.firstChild);
  const sel=window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
 });
 assert.equal(await page.evaluate(()=>document.activeElement.tagName),'BODY');
 assert.equal(await page.evaluate(()=>window.getSelection().toString()),'Copyable snippet from Alpha chat.');

 // Copy does NOT steal focus or clear selection.
 await page.keyboard.press('ControlOrMeta+c');
 assert.equal(await page.evaluate(()=>document.activeElement.tagName),'BODY');

 // Start typing directly without clicking composer: EVERY character including the FIRST lands at the remembered end cursor!
 await page.keyboard.type('typed-unfocused');
 await expect(editor).toBeFocused();
 await expect(editor).toContainText('Existing alpha draft MID+endtyped-unfocused');

 // Blur again to BODY, put text on clipboard and press ControlOrMeta+v: pastes right into composer!
 await page.evaluate(async()=>{
  document.activeElement?.blur?.();
  await navigator.clipboard.writeText('pasted-text');
 });
 assert.equal(await page.evaluate(()=>document.activeElement.tagName),'BODY');
 await page.keyboard.press('ControlOrMeta+v');
 await expect(editor).toBeFocused();
 await expect(editor).toContainText('Existing alpha draft MID+endtyped-unfocusedpasted-text');

 // Blur to BODY and dispatch a document paste event with an image file (Edit -> Paste menu path): uploads attachment!
 await page.evaluate(()=>{
  document.activeElement?.blur?.();
  const dt=new DataTransfer();
  dt.items.add(new File([new Uint8Array([137,80,78,71])],'shot.png',{type:'image/png'}));
  document.body.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));
 });
 await expect(editor).toBeFocused();
 await expect.poll(()=>attachmentsUploaded.some(item=>item.name==='shot.png')).toBe(true);

 // 6. Focused button: Space/Enter activate button normally; typing a letter routes to composer.
 await homeBtn.focus();
 await page.keyboard.type('Q');
 await expect(editor).toBeFocused();
 await expect(editor).toContainText('pasted-textQ');

 // 7. Opening Settings dialog blocks composer routing (typing stays inside Settings, never leaks to composer),
 //    and closing Settings opened from BODY falls back to focusing the composer.
 const beforeSettings=await editor.innerText();
 await page.evaluate(()=>document.activeElement?.blur?.());
 await page.keyboard.press('ControlOrMeta+,');
 await expect(page.getByRole('dialog')).toBeVisible();
 await page.evaluate(()=>document.activeElement?.blur?.());
 await page.keyboard.type('blocked');
 await page.keyboard.press('Escape');
 await expect(page.getByRole('dialog')).toBeHidden();
 assert.equal(await editor.innerText(),beforeSettings,'Typing while a modal dialog is open must not leak into composer');
 await expect(editor).toBeFocused();

 // 7b. Short non-overflowing session heading is excluded from Tab order (tabIndex=-1).
 await page.getByRole('button',{name:'Alpha chat',exact:true}).click();
 await expect(page.locator('[data-part="session-heading"]')).toBeVisible();
 assert.equal(await page.locator('[data-part="session-heading"]').getAttribute('tabindex'),'-1');

 // 8. Switching back via sidebar "+ New chat" button with mouse click also focuses composer and keeps scroll position!
 await page.getByRole('button',{name:'New chat',exact:true}).click();
 await expect(page.getByText('What shall we work on?')).toBeVisible();
 await expect(editor).toBeFocused();
 await expect.poll(()=>editor.evaluate(el=>el.scrollTop)).toBeGreaterThan(savedNewChatTop-4);

 assert.deepEqual(errors,[]);
 console.log('PASS: composer-focus-ux-browser (focus routing, paste, Tab start/wrap, scroll+cursor persistence, bottom fade)');
}finally{
 await browser?.close();
 await fixture?.close();
}
