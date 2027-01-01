// Compiled production client, real Chromium input, synthetic loopback-only host.
// The sideChat.* peer is synthetic, in the payload shapes of side-chat-wire.mjs:
// this is not paired-host, model or policy proof.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,expect as baseExpect} from '@playwright/test';
import {buildIdentity} from '../scripts/build-identity.mjs';
import {startClientArtifactFixture} from './client-artifact-fixture.mjs';
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';
import * as wire from './side-chat-wire.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),dist=join(root,'dist');
const out=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/side-chat-browser';
const expect=baseExpect.configure({timeout:7000});
if(process.argv.includes('--build'))execFileSync('npm',['run','build'],{cwd:root,stdio:'inherit'});
const built=JSON.parse(await readFile(join(dist,'build.json')));
assert.deepEqual(built,buildIdentity(root),'Build first, or pass --build');
const report={scope:'built client; synthetic sideChat.* peer; no installed host, provider or policy acceptance',cases:[],errors:[],unexpected:[],offOrigin:[]};

const wid='side-work',sid='side-main';
const workspace={id:wid,name:'Synthetic workspace',path:'/synthetic-workspace',available:true};
const answerText='You chose SQLite because it needs no server.\n\n```\n'+'x'.repeat(220)+'\n```\n\n| a | b |\n|---|---|\n| '+'long-cell-'.repeat(12)+' | 2 |';
const mainAnswer='We chose SQLite for the local store. It keeps the install small.';
const now=()=>Math.floor(Date.now()/1000);
const seed=()=>({revision:1,settings:{workspace:workspace.path,suggestedMessages:false},runtime:{available:true},
 selectedSessionId:sid,selectedWorkspaceId:wid,workspaces:[workspace],
 sessions:[{id:sid,title:'Import fix',workspace:workspace.path,workspaceId:wid,sessionKind:'root',status:'working',historyManaged:true,historyLoaded:true,
  messages:[{id:'m1',role:'user',text:'Why SQLite?',createdAt:now()-100},{id:'m2',role:'assistant',text:mainAnswer,createdAt:now()-90}]}],
 canvas:{placeholder:true,open:false,sessionId:sid,workspaceId:wid},canvasWorkspace:{views:[]},canvasArtifacts:[],
 view:{setupJourney:'done',workSurface:'chat',navPinned:false,navExpanded:false,draft:'',canvasDraft:{}}});

let state,shell,host;
const json=(res,data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data))};
const update=patch=>{state={...state,...patch,revision:state.revision+1}};
const mainRow=()=>state.sessions.find(row=>row.id===sid);
const busy=()=>host.side?.status==='working';
// The host sends the side row only while this client has its Side chat tab open.
function frame(){
 const open=state.canvas.kind==='side-chat'&&state.canvas.open&&state.canvas.sessionId===state.selectedSessionId;
 if(!open||!host.side||host.hideRows)return state;
 const {id,status,messages,streaming,streamingId}=host.side;
 return {...state,sessions:[mainRow(),wire.sideRow({id,sourceSessionId:sid,workspaceId:wid,workspace:workspace.path,copy:host.capture,
  status,messages,...(streaming?{streaming,streamingId}:{})})]};
}
const putSide=patch=>{host.side={...host.side,...patch};update({})};
const catalog=()=>(host.older?['conversation.send','canvas.show']:['conversation.send','canvas.show','sideChat.ask','sideChat.read','sideChat.stop','sideChat.discard','sideChat.addToDraft'])
 .map(name=>({name,description:name,inputSchema:{type:'object'}}));

function ask(args,id,delivery='accepted',receiptDelivery='accepted'){
 if(host.receipts.has(id))return {...host.receipts.get(id),duplicate:true};
 const created=!host.side,count=host.receipts.size;
 host.capture||=wire.capture({capturedAt:now(),included:85,total:312,characters:95200});
 const passage=args.quote&&[...mainAnswer].slice(args.quote.spans[0].start,args.quote.spans[0].end).join('');
 const text=passage?`Passage from the main chat, by Amplifier:\n> ${passage}\n\n${args.text}`:args.text;
 // Every new side chat is a new session, never a reused ID.
 putSide({id:host.side?.id||'side-'+(count+1),status:'working',streaming:'',streamingId:'stream-'+count,
  messages:[...(host.side?.messages||[]),wire.question('q'+count,id,text,delivery)]});
 host.questions.push(args);
 const value=wire.receipt(wire.askResult(id,{sessionId:sid,created,copy:host.capture,delivery:receiptDelivery}),state.revision);
 host.receipts.set(id,value);return value;
}
// Only the saved question changes; the host keeps replaying its first receipt.
const delivered=()=>putSide({messages:host.side.messages.map(row=>row.delivery?{...row,delivery:{status:'accepted'}}:row)});
function finishAnswer(text=answerText){
 const {messages}=host.side;
 putSide({status:'idle',streaming:'',streamingId:null,
  messages:[...messages,wire.answer('a'+messages.length,text,{inputId:messages.at(-1).inputId})]});
}

async function handle(req,res){
 const url=new URL(req.url,'http://127.0.0.1'),path=url.pathname;
 if(!path.startsWith('/api/'))return false;
 let raw='';for await(const chunk of req)raw+=chunk;
 const body=raw?JSON.parse(raw):null;
 const adapted=shell.response({url:()=>url.href,postDataJSON:()=>body});
 if(adapted!==undefined){json(res,adapted);return true}
 if(path==='/api/conversation/navigation'){json(res,{revision:'r',source:'saved',turns:[],totalMessages:0});return true}
 if(path==='/api/state'){json(res,shell.state());return true}
 if(path==='/api/actions'&&req.method==='GET'){json(res,catalog());return true}
 if(path==='/api/view'){json(res,{accepted:true});return true}
 if(path==='/api/actions'){
  const {action,args,id}=body;
  const send=value=>json(res,{...value,state:shell.state()});
  const reply=result=>send(wire.receipt(result,state.revision));
  const refuse=({status,code,error})=>json(res,{accepted:false,code,error},status);
  host.actions.push({action,args,id});
  if(action==='view.update'){update({view:{...state.view,...args.patch}});reply({});return true}
  if(action==='canvas.visibility'){update({canvas:{...state.canvas,open:args.open}});reply({});return true}
  if(action==='canvas.show'){
   assert.equal(args.kind,'side-chat');assert.equal(args.sessionId,sid);
   for(const key of ['content','path','url','surface'])assert.equal(args[key],undefined,'Side chat accepts no '+key);
   const tab=wire.canvasTab({sessionId:sid,workspaceId:wid});
   update({canvas:tab.canvas,canvasArtifacts:[tab.artifact],canvasWorkspace:{views:[tab.view],presentations:[]},
    view:{...state.view,panel:null,canvasDraft:{...state.view.canvasDraft,library:false,open:false,browser:false,overview:false}}});
   reply(tab.result);return true;
  }
  if(action==='sideChat.read'){
   if(!host.side){refuse(wire.HOST_ERRORS.missing);return true}
   json(res,wire.receipt(wire.readResult({sessionId:sid,status:host.side.status,answering:busy(),copy:host.capture,mainEdited:host.mainEdited,
    used:wire.usage(1000),messages:host.side.messages,offset:args.offset,limit:args.limit,streaming:host.side.streaming||null}),state.revision));return true;
  }
  if(action==='sideChat.ask'){
   if(host.askMode==='refuse'){refuse(wire.HOST_ERRORS.readOnly);return true}
   if(host.askMode==='hold'){host.held=()=>send(ask(args,id));return true}
   // The real order: the question is saved and published before the reply.
   if(host.askMode==='publish-first'){const value=ask(args,id,'sending');host.held=()=>{delivered();send(value)};return true}
   // Saved by the host, which cannot yet say whether it was delivered.
   if(host.askMode==='unknown'){send(ask(args,id,'unknown','unknown'));return true}
   // Accepted by the host, but the reply is replaced by a gateway page. (A dropped
   // socket would make Chromium itself repeat the POST with the same command ID.)
   if(host.askMode==='lose'){host.askMode='';ask(args,id);res.writeHead(502,{'Content-Type':'text/html'});res.end('<html>Bad gateway</html>');return true}
   send(ask(args,id));return true;
  }
  if(action==='sideChat.stop'){
   const stopped=busy();
   if(stopped)putSide({status:'stopped',streaming:'',streamingId:null,
    messages:[...host.side.messages,...(host.side.streaming?[wire.interrupted('stopped-1',host.side.streaming)]:[])]});
   reply({sessionId:sid,stopped});return true;
  }
  if(action==='sideChat.discard'){
   if(!host.side){refuse(wire.HOST_ERRORS.missing);return true}
   if(!args.confirmationToken){reply(wire.discardPreview({sessionId:sid,answering:busy(),messages:host.side.messages.length}));return true}
   assert.equal(args.confirmationToken,'token-1');host.capture=null;host.side=null;host.deletes++;
   update({});reply({sessionId:sid,discarded:true});return true;
  }
  if(action==='sideChat.addToDraft'){
   assert.equal(typeof args.expectedDraft,'string');assert.equal(typeof args.clientId,'string');
   assert.deepEqual(Object.keys(args).filter(key=>!['sessionId','messageId','clientId','expectedDraft','selection'].includes(key)),[]);
   if(host.addMode==='conflict'||args.expectedDraft!==(state.view.draft||'')){refuse(wire.HOST_ERRORS.draft);return true}
   const message=host.side.messages.find(row=>row.id===args.messageId);
   update({view:{...state.view,draft:wire.draftWith(state.view.draft||'',message.text)}});
   reply({sessionId:sid,messageId:message.id,clientId:args.clientId,added:true,sent:false,draftRevision:2});return true;
  }
  reply(action==='computers.list'?{sessionId:args?.sessionId||null,devices:[]}:{});return true;
 }
 report.unexpected.push({path,method:req.method});
 json(res,{accepted:false,error:'Outside the synthetic fixture scope'},403);return true;
}

const emit=async page=>{await page.evaluate(snapshot=>window.emitState(snapshot),shell.state())};
const focusInfo=page=>page.evaluate(()=>{const node=document.activeElement;return {label:node?.getAttribute('aria-label'),text:node?.textContent?.trim().slice(0,80),inSide:!!node?.closest('.a-side-chat'),inComposer:!!node?.closest('[data-part="composer"]'),inert:!!node?.closest('[inert]')}});
const noOverflow=page=>page.evaluate(()=>{
 const side=document.querySelector('.a-side-chat'),box=side?.getBoundingClientRect();
 return {page:document.documentElement.scrollWidth<=innerWidth,side:!side||side.scrollWidth<=side.clientWidth+1,
  inside:!box||box.left>=-1&&box.right<=innerWidth+1};
});

let fixture,browser;
async function journey(name,viewport,run,{older=false,reducedMotion='no-preference',hasTouch=false}={}){
 state=seed();host={older,actions:[],receipts:new Map(),questions:[],capture:null,side:null,hideRows:false,mainEdited:false,askMode:'',addMode:'',held:null,deletes:0};
 shell=createShellHttpFixture(frame);
 const record={name,viewport};report.cases.push(record);
 const context=await browser.newContext({viewport,hasTouch,reducedMotion,serviceWorkers:'block'});
 try{
  await context.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin===fixture.origin||['data:','blob:'].includes(url.protocol))return route.continue();
   report.offOrigin.push(url.origin);return route.abort();
  });
  await context.routeWebSocket('**/*',socket=>socket.close());
  const page=await context.newPage();page.on('pageerror',error=>report.errors.push(name+': '+error.message));
  await page.addInitScript(installFixtureEvents);
  await page.goto(fixture.origin);
  const editor=page.getByRole('textbox',{name:'Message Amplifier',exact:true,includeHidden:true});
  await expect(editor).toBeVisible();
  const ui={page,editor,record,
   side:page.locator('.a-side-chat'),canvas:page.locator('#workspace-canvas'),
   input:page.getByRole('textbox',{name:'Ask about this chat'}),
   async type(text){await editor.click();await editor.press('ControlOrMeta+A');await editor.press('Backspace');await page.keyboard.insertText(text);await expect(editor).toHaveText(text)},
   async sendMenu(){await page.locator('.a-send-timing>summary').click()},
   askRow:()=>page.locator('.a-send-timing-menu').getByRole('button',{name:'Ask on the side',exact:true}),
   asks:()=>host.actions.filter(row=>row.action==='sideChat.ask'),
   async openCanvas(){await page.locator('#canvas-toggle').click();await expect(this.canvas).toBeVisible()},
   async openFromPlus(){await this.openCanvas();await this.canvas.getByRole('button',{name:'Add to Canvas',exact:true}).click();await page.getByRole('menuitem',{name:'Ask on the side'}).click();await expect(this.side).toBeVisible()},
   async answered(question){await this.input.fill(question);await this.side.getByRole('button',{name:'Send to side chat',exact:true}).click();await expect.poll(()=>host.questions.length).toBeGreaterThan(0);await expect(this.side.getByRole('article',{name:'You'}).last()).toContainText(question);await expect(this.input).toHaveValue('');finishAnswer();await emit(page);await expect(this.side.getByRole('button',{name:'Add to main draft'}).last()).toBeVisible()},
   async status(text){await expect(page.locator('[data-part="side-chat-status"]').filter({hasText:text})).toHaveCount(1)},
  };
  await run(ui);
  record.status='PASS';
 }catch(error){
  record.status='FAIL';record.failure=error.stack||String(error);record.actions=host.actions.map(row=>row.action);
  await context.pages()[0]?.screenshot({path:join(out,name+'-failure.png')}).catch(()=>{});
  throw error;
 }finally{await context.close()}
}

await mkdir(out,{recursive:true});
try{
 fixture=await startClientArtifactFixture({webDirectory:dist},{handleRequest:handle,errors:report.errors});
 browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{})});

 await journey('older-host',{width:1280,height:850},async ui=>{
  const {page}=ui;
  await ui.type('plain words');
  await expect(page.locator('.a-send-timing>summary')).toHaveAttribute('aria-label','Choose when to send');
  await ui.sendMenu();await expect(page.getByRole('button',{name:'Send after this turn'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Ask on the side'})).toHaveCount(0);await page.keyboard.press('Escape');
  await ui.openCanvas();await ui.canvas.getByRole('button',{name:'Add to Canvas',exact:true}).click();
  await expect(page.getByRole('menuitem',{name:/Open workspace file/})).toBeVisible();
  await expect(page.getByRole('menuitem',{name:'Ask on the side'})).toHaveCount(0);
  assert.equal(host.actions.some(row=>row.action.startsWith('sideChat.')),false);
 },{older:true});

 await journey('send-menu-exactly-once',{width:1280,height:850},async ui=>{
  const {page,editor}=ui;
  await ui.type('Why not Postgres?');host.askMode='publish-first';
  await expect(page.locator('.a-send-timing>summary')).toHaveAttribute('aria-label','Send options');
  await ui.sendMenu();await ui.askRow().click();
  await expect(ui.side).toBeVisible();await expect(ui.input).toBeFocused();
  await expect(editor).toHaveText('Why not Postgres?');
  await expect(ui.side.getByText('Sending…')).toBeVisible();
  await expect.poll(()=>ui.asks().length).toBe(1);
  await expect.poll(()=>!!host.held).toBe(true);
  // The host's copy of the question arrives before its reply: still one bubble.
  await emit(page);await expect(ui.side.locator('[data-side-message-id="q0"]')).toBeVisible();
  await expect(ui.side.getByRole('article',{name:'You'})).toHaveCount(1);
  await expect(ui.side.locator('[data-pending]')).toHaveCount(0);
  await expect(editor).toHaveText('Why not Postgres?');
  host.held();host.held=null;host.askMode='';
  await expect(editor).toBeEmpty();
  await expect(ui.side.getByRole('article',{name:'You'})).toHaveCount(1);
  await expect(ui.side.getByText('model-a \u00b7 low effort')).toBeVisible();
  await expect(ui.side.getByRole('button',{name:'Stop side answer'})).toBeVisible();
  await expect(ui.side.getByRole('button',{name:'Send to side chat',exact:true})).toBeDisabled();
  await ui.input.fill('second question');await ui.input.press('Enter');
  await ui.status('One question at a time.');assert.equal(ui.asks().length,1);
  await ui.input.fill('');
  // Streaming text shows in the panel and is never announced; focus stays.
  putSide({streaming:'Partial answer text'});await emit(page);
  await expect(ui.side.getByText('Partial answer text')).toBeVisible();
  await expect(page.locator('[role="status"]',{hasText:'Partial answer text'})).toHaveCount(0);
  await expect(ui.input).toBeFocused();
  finishAnswer();await emit(page);
  await ui.status('The side answer finished.');
  await expect(ui.side.getByText('No tools')).toBeVisible();
  await expect(ui.side.getByText(/Copied from main chat at/)).toBeVisible();
  await expect(ui.side.getByText('Includes the first message and the latest 84 of 312.')).toBeVisible();
  assert.equal(await ui.side.getAttribute('data-private'),'true');
  assert.equal(await page.locator('.a-side-chat [role="log"], .a-side-chat[role="log"]').count(),0);
  await expect(ui.side.getByRole('region',{name:'Side chat messages'})).toHaveAttribute('aria-live','off');
  await expect(ui.canvas.getByRole('tab',{name:'Side chat'})).toHaveAttribute('aria-selected','true');
  for(const label of ['Reload canvas preview','Copy canvas content','Download canvas source','View source'])await expect(ui.canvas.getByRole('button',{name:label})).toHaveCount(0);
  // The main chat moved on after the copy.
  update({sessions:[{...mainRow(),messages:[...mainRow().messages,{id:'m3',role:'assistant',text:'Main work finished.',createdAt:now()}]}]});await emit(page);
  await expect(ui.side.getByText('Main chat moved on.')).toBeVisible();
  await page.screenshot({path:join(out,'wide.png')});
  assert.equal(ui.asks().length,1);assert.equal(host.actions.filter(row=>row.action==='conversation.send').length,0);
 });

 await journey('lost-reply-and-newer-draft',{width:1280,height:850},async ui=>{
  const {page,editor}=ui;
  await ui.type('Lost question');host.askMode='lose';
  await ui.sendMenu();await ui.askRow().click();
  await expect(ui.side.getByText('Your side question could not be confirmed. Your text was kept.')).toBeVisible();
  await expect(editor).toHaveText('Lost question');
  await page.waitForTimeout(1200);assert.equal(ui.asks().length,1,'No automatic resend');
  // A second question cannot start while the first is unconfirmed.
  await ui.sendMenu();await expect(ui.askRow()).toBeDisabled();await page.keyboard.press('Escape');
  // The compiled client keeps the notice across a reload and still never resends.
  await page.reload();await expect(editor).toBeVisible();
  await expect(page.getByRole('button',{name:'Check delivery'})).toBeVisible();
  await page.waitForTimeout(800);assert.equal(ui.asks().length,1);
  await page.getByRole('button',{name:'Check delivery'}).click();
  await expect.poll(()=>ui.asks().length).toBe(2);
  assert.equal(ui.asks()[0].id,ui.asks()[1].id);assert.deepEqual(ui.asks()[0].args,ui.asks()[1].args);
  assert.equal(host.questions.length,1,'One question reached the side chat');
  await expect(editor).toBeEmpty();
  finishAnswer();await emit(page);
  // Newer edits while pending are kept.
  await ui.type('First words');host.askMode='hold';
  await ui.sendMenu();await ui.askRow().click();await expect.poll(()=>!!host.held).toBe(true);
  await ui.type('Newer words');host.held();host.held=null;host.askMode='';
  await ui.status('Asked on the side. Your newer draft was kept.');
  await expect(editor).toHaveText('Newer words');
  finishAnswer();await emit(page);
  // A positive refusal keeps the draft and says why.
  host.askMode='refuse';await ui.sendMenu();await ui.askRow().click();
  await expect(ui.side.getByText(wire.HOST_ERRORS.readOnly.error)).toBeVisible();
  await expect(editor).toHaveText('Newer words');
 });

 await journey('unknown-delivery-keeps-draft',{width:1280,height:850},async ui=>{
  const {page,editor}=ui;
  await ui.type('Unsure question');host.askMode='unknown';
  await ui.sendMenu();await ui.askRow().click();
  const notice=ui.side.getByText('Your side question could not be confirmed. Your text was kept.');
  await expect(notice).toBeVisible();await expect(editor).toHaveText('Unsure question');
  await page.waitForTimeout(800);assert.equal(ui.asks().length,1,'No automatic resend');
  // Checking replays the first receipt; the saved question is still unconfirmed.
  await page.getByRole('button',{name:'Check delivery'}).click();
  await expect.poll(()=>ui.asks().length).toBe(2);
  await expect(notice).toBeVisible();await expect(editor).toHaveText('Unsure question');
  await page.reload();await expect(editor).toHaveText('Unsure question');
  await expect(page.getByRole('button',{name:'Check delivery'})).toBeVisible();
  delivered();await emit(page);await page.waitForTimeout(500);
  await expect(editor).toHaveText('Unsure question');assert.equal(ui.asks().length,2);
  await page.getByRole('button',{name:'Check delivery'}).click();
  await expect(editor).toBeEmpty();await expect(notice).toHaveCount(0);
  assert.equal(new Set(ui.asks().map(row=>row.id)).size,1);assert.equal(host.questions.length,1);
 });

 await journey('partial-and-unmappable-answers',{width:1280,height:850},async ui=>{
  const {page,editor}=ui;
  const adds=()=>host.actions.filter(row=>row.action==='sideChat.addToDraft');
  await ui.openFromPlus();await ui.answered('A question about a table');
  const add=ui.side.getByRole('button',{name:'Add to main draft'});
  // A selection in a table has no exact source mapping.
  await ui.side.locator('[data-role=assistant] td').first().evaluate(node=>{
   const range=document.createRange();range.selectNodeContents(node);const selection=getSelection();selection.removeAllRanges();selection.addRange(range);
  });
  await add.click();
  await expect(ui.side.getByText(/clear the selection and choose Add to main draft for the whole answer\. Nothing was added\./)).toBeVisible();
  await expect(ui.side.getByRole('button',{name:'Try again'})).toHaveCount(0);
  await page.waitForTimeout(300);assert.equal(adds().length,0);await expect(editor).toBeEmpty();
  // A mapped passage the host refuses is tried again as that same passage.
  await page.evaluate(()=>getSelection().removeAllRanges());
  await ui.side.locator('[data-role=assistant]').getByText('You chose SQLite because it needs no server.').evaluate(node=>{
   const text=document.createTreeWalker(node,NodeFilter.SHOW_TEXT).nextNode(),range=document.createRange();
   range.setStart(text,0);range.setEnd(text,16);const selection=getSelection();selection.removeAllRanges();selection.addRange(range);
  });
  host.addMode='conflict';await add.click();
  await expect(ui.side.getByText(wire.HOST_ERRORS.draft.error)).toBeVisible();
  await page.evaluate(()=>getSelection().removeAllRanges());
  host.addMode='';await ui.side.getByRole('button',{name:'Try again'}).click();
  await ui.status('Added to main draft. Not sent.');
  assert.equal(adds().length,2);assert.deepEqual(adds()[1].args.selection,adds()[0].args.selection);
  assert.deepEqual(adds()[0].args.selection.spans,[{start:0,end:16}]);
  // A partial answer with no other interruption mark cannot be added.
  host.side={...host.side,status:'idle',messages:[wire.answer('partial-1','Only half of it',{partial:true})]};
  await page.reload();
  await expect(ui.side.getByText('Only half of it')).toBeVisible();
  await expect(ui.side.getByText('Interrupted. Nothing was sent again.')).toBeVisible();
  await expect(add).toHaveCount(0);
 });

 await journey('quotes-and-attachments-stay',{width:1280,height:850},async ui=>{
  const {page}=ui;
  await ui.type('With a file');
  update({sessions:[{...mainRow(),draftAttachments:[{id:'f1',name:'notes.txt',mimeType:'text/plain',size:3}]}]});await emit(page);
  await ui.sendMenu();await expect(ui.askRow()).toBeDisabled();
  await expect(page.getByText('Side chat supports text only. Your quotes and attachments stay here.')).toBeVisible();
  assert.equal(ui.asks().length,0);
 });

 await journey('plus-menu-add-to-draft-and-delete',{width:1280,height:850},async ui=>{
  const {page,editor}=ui;
  await ui.type('Keep my draft');
  await ui.openFromPlus();
  await expect(ui.input).toBeFocused();
  await expect(ui.side.getByText('Answers stay here. The main chat keeps going.')).toBeVisible();
  await expect(ui.side.getByText(/tokens of this chat will be copied/)).toBeVisible();
  assert.equal(ui.asks().length,0,'Opening starts no work');
  await ui.answered('Why SQLite again?');
  // A conflict keeps focus on the button, announces, and offers a retry.
  host.addMode='conflict';
  const add=ui.side.getByRole('button',{name:'Add to main draft'});await add.focus();await page.keyboard.press('Enter');
  await expect(ui.side.getByText(wire.HOST_ERRORS.draft.error)).toBeVisible();
  await expect(add).toBeFocused();await expect(editor).toHaveText('Keep my draft');
  host.addMode='';await ui.side.getByRole('button',{name:'Try again'}).click();
  await ui.status('Added to main draft. Not sent.');
  await expect(editor).toContainText('Keep my draft');await expect(editor).toContainText('You chose SQLite');
  await expect.poll(async()=>(await focusInfo(page)).inComposer).toBe(true);
  // The caret is at the end: typing continues after the added quotation, not in it.
  await page.keyboard.type('END');await expect.poll(()=>state.view.draft).toMatch(/\|\n\nEND$/);
  assert.equal(host.actions.filter(row=>row.action==='conversation.send').length,0,'Never sent automatically');
  // Usage and permanent choices live in More.
  const more=ui.canvas.getByRole('button',{name:'More canvas options',exact:true});
  await more.click();await expect(page.getByText(/Side usage: 1,000 tokens/)).toBeVisible();
  await page.getByRole('menuitem',{name:/New side chat/}).click();
  const dialog=page.getByRole('alertdialog',{name:'Start a new side chat?'});
  await expect(dialog).toContainText('Permanently delete this side chat and its history. The main chat and all files remain.');await expect(dialog.getByRole('button',{name:'Cancel'})).toBeFocused();
  await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);assert.equal(host.deletes,0);
  await more.click();await page.getByRole('menuitem',{name:/New side chat/}).click();
  await dialog.getByRole('button',{name:'Delete and start new'}).click();
  await expect(ui.side.getByText('Answers stay here. The main chat keeps going.')).toBeVisible();
  assert.equal(host.deletes,1);await expect(ui.input).toBeFocused();
  await ui.answered('A fresh question');
  // Stop keeps the partial answer as an interrupted one that cannot be added.
  await ui.input.fill('Stop this one');await ui.input.press('Enter');
  await expect(ui.side.getByRole('button',{name:'Stop side answer'})).toBeVisible();
  putSide({streaming:'Half an answer'});await emit(page);
  await ui.side.getByRole('button',{name:'Stop side answer'}).click();
  await expect(ui.side.getByText('Interrupted. Nothing was sent again.')).toBeVisible();
  await expect(ui.side.getByRole('button',{name:'Add to main draft'})).toHaveCount(1);
  // Discarding while the side answers warns first.
  await ui.input.fill('Still answering');await ui.input.press('Enter');
  await expect(ui.side.getByRole('button',{name:'Stop side answer'})).toBeVisible();
  await more.click();await page.getByRole('menuitem',{name:'Discard side chat'}).click();
  const discard=page.getByRole('alertdialog',{name:'Discard this side chat?'});
  await expect(discard).toContainText('The side chat is still answering.');await expect(discard).toContainText('Its answer will stop.');
  await discard.getByRole('button',{name:'Discard'}).click();
  await expect(ui.side.getByText('Answers stay here. The main chat keeps going.')).toBeVisible();
  assert.equal(host.deletes,2);
 });

 await journey('selection-attaches-without-sending',{width:1280,height:850},async ui=>{
  const {page}=ui;
  const answer=page.locator('[data-message-id="m2"] .a-detail-text');
  await expect(answer).toBeVisible();
  await answer.getByText(mainAnswer).evaluate(node=>{
   const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT),text=walker.nextNode(),range=document.createRange();
   range.setStart(text,0);range.setEnd(text,15);const selection=getSelection();selection.removeAllRanges();selection.addRange(range);
  });
  await page.locator('.a-quote-selection').getByRole('button',{name:'Ask on the side'}).click();
  await expect(ui.side).toBeVisible();await expect(ui.input).toBeFocused();
  await expect(ui.side.locator('.a-side-chat-quote blockquote')).toContainText(mainAnswer.slice(0,15));
  await page.waitForTimeout(300);assert.equal(ui.asks().length,0,'Selection never submits');
  await ui.input.fill('What does this mean?');await ui.input.press('Enter');
  await expect.poll(()=>ui.asks().length).toBe(1);
  const {quote,text}=ui.asks()[0].args;
  assert.equal(text,'What does this mean?');assert.equal(quote.messageId,'m2');assert.deepEqual(quote.spans,[{start:0,end:15}]);
  assert.match(quote.sourceDigest,/^[a-f0-9]{64}$/);assert.deepEqual(Object.keys(quote).sort(),['messageId','sourceDigest','spans']);
  await expect(ui.side.locator('.a-side-chat-quote')).toHaveCount(0);
 });

 // 761-900 px is narrow by media query but still side by side: nothing is covered.
 for(const width of [900,1280])await journey('beside-'+width,{width,height:800},async ui=>{
  const {page,editor}=ui;
  await ui.openFromPlus();await ui.answered('A question beside the chat');
  await expect(ui.side.getByRole('button',{name:/Back to main chat/})).toHaveCount(0);
  assert.equal(await page.locator('.a-conversation').evaluate(node=>node.inert),false);
  assert.deepEqual(await noOverflow(page),{page:true,side:true,inside:true});
  await ui.input.focus();await page.keyboard.press('Escape');await expect(ui.side).toBeVisible();
  // Focus mode does cover the chat; Add returns to it and keeps the side chat open.
  await ui.canvas.getByRole('button',{name:'Focus canvas'}).click();
  await expect(ui.side.getByRole('button',{name:/Back to main chat/})).toBeVisible();
  await ui.side.getByRole('button',{name:'Add to main draft'}).click();
  await ui.status('Added to main draft. Not sent.');
  await expect(ui.side).toBeVisible();await expect(editor).toContainText('You chose SQLite');
  await expect.poll(async()=>(await focusInfo(page)).inComposer).toBe(true);
 });

 for(const [name,viewport,options] of [['narrow-390',{width:390,height:844},{hasTouch:true}],['narrow-320',{width:320,height:720},{reducedMotion:'reduce',hasTouch:true}],['narrow-760',{width:760,height:800},{}],['zoom-200',{width:640,height:400},{}]]){
  await journey(name,viewport,async ui=>{
   const {page,editor}=ui;
   // The Send menu row stays reachable by pointer when the composer is cramped.
   await ui.type('Reachable?');await ui.sendMenu();await ui.askRow().click({trial:true});
   const row=await ui.askRow().boundingBox();assert.ok(row.x>=0&&row.x+row.width<=viewport.width,'Send menu row is on screen');
   await page.locator('.a-send-timing>summary').click();await editor.click();await editor.press('ControlOrMeta+A');await editor.press('Backspace');
   await ui.openFromPlus();await expect(ui.input).toBeFocused();
   await ui.answered('A narrow question');
   const send=await ui.side.getByRole('button',{name:'Send to side chat',exact:true}).boundingBox();
   assert.ok(send.width>=44&&send.height>=44,'Send target is '+send.width+'x'+send.height);
   const back=ui.side.getByRole('button',{name:/Back to main chat/});
   await expect(back).toContainText('Working');
   assert.equal((await noOverflow(page)).page,true);assert.equal((await noOverflow(page)).side,true,'No horizontal panel scroll');assert.equal((await noOverflow(page)).inside,true);
   // The covered chat cannot take focus.
   for(let i=0;i<30;i++){await page.keyboard.press('Tab');assert.equal((await focusInfo(page)).inComposer,false,'Focus left the covering panel for the main composer')}
   const composer=await ui.input.boundingBox();assert.ok(composer.y+composer.height<=viewport.height+1||name==='zoom-200','Composer stays on screen');
   await page.screenshot({path:join(out,name+'.png')});
   // Escape hides the panel and never discards.
   await ui.input.focus();await page.keyboard.press('Escape');
   await expect(ui.side).toHaveCount(0);await expect(editor).toBeVisible();assert.equal(host.deletes,0);
   assert.equal((await focusInfo(page)).inert,false);
   await ui.openFromPlus();await expect(ui.side.getByRole('button',{name:'Add to main draft'})).toBeVisible();
   await ui.side.getByRole('button',{name:'Add to main draft'}).click();
   await expect(ui.side).toHaveCount(0);await ui.status('Added to main draft. Not sent.');
   await expect(editor).toContainText('You chose SQLite');
   await expect.poll(async()=>(await focusInfo(page)).inComposer).toBe(true);
   assert.equal(host.actions.filter(row=>row.action==='conversation.send').length,0);
  },options);
 }

 // A wide touch screen matches only the coarse-pointer rule, not the width rule.
 for(const [name,hasTouch,size] of [['send-target-mouse',false,36],['send-target-touch',true,44]])await journey(name,{width:1280,height:850},async ui=>{
  await ui.openFromPlus();
  assert.equal(await ui.page.evaluate(()=>matchMedia('(pointer: coarse)').matches),hasTouch);
  const box=await ui.side.getByRole('button',{name:'Send to side chat',exact:true}).boundingBox();
  assert.deepEqual([box.width,box.height],[size,size]);
 },{hasTouch});

 await journey('read-only-host-and-focus-ownership',{width:1280,height:850},async ui=>{
  const {page,editor}=ui;
  host.hideRows=true;
  await ui.openFromPlus();await ui.input.fill('Without state rows');await ui.input.press('Enter');
  await expect(ui.side.getByText('Answering\u2026')).toBeVisible();
  // Focus returns to the main composer; polling, answers and updates leave it there.
  await editor.click();await page.keyboard.type('typing in main');
  host.side={status:'idle',messages:[...host.side.messages,wire.answer('ha','Read-delivered answer')]};
  await expect(ui.side.getByText('Read-delivered answer')).toBeVisible();
  await ui.status('The side answer finished.');
  update({});await emit(page);
  assert.equal((await focusInfo(page)).inComposer,true,'Background results stole focus');
  // A restored tab never takes focus, and opening reads nothing but the side chat.
  host.mainEdited=true;
  await page.reload();await expect(ui.side.getByText('Read-delivered answer')).toBeVisible();
  await expect(ui.side.getByText('The main chat was edited after this copy.')).toBeVisible();
  await page.waitForTimeout(500);
  assert.equal((await focusInfo(page)).inSide,false,'Restored Side chat tab took focus');
  // More than 12,000 characters is refused locally and never shortened.
  host.side={status:'idle',messages:[wire.answer('long','y'.repeat(12001))]};
  await page.reload();
  await ui.side.getByRole('button',{name:'Add to main draft'}).click();
  await expect(ui.side.getByText(/longer than 12,000 characters/)).toBeVisible();
  assert.equal(host.actions.filter(row=>row.action==='sideChat.addToDraft').length,0);
 });

 assert.deepEqual(report.errors,[]);assert.deepEqual(report.unexpected,[]);assert.deepEqual(report.offOrigin,[]);
 report.status='PASS';
}catch(error){report.status='FAIL';report.failure=error.stack||String(error);process.exitCode=1}
finally{
 await writeFile(join(out,'result.json'),JSON.stringify(report,null,2)+'\n');
 await browser?.close();await fixture?.close();
}
console.log(JSON.stringify({status:report.status,cases:report.cases.map(row=>[row.name,row.status]),errors:report.errors,unexpected:report.unexpected,failure:report.failure?.slice(0,3000)},null,1));
