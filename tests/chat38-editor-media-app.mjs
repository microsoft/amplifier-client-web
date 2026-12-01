// Public App + native HTTP/EventSource. Synthetic file/draft/navigation producer only.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {serveChat38} from './chat38-editor-media-static.mjs';
import {chromium,expect} from '@playwright/test';
import {createShellHttpFixture} from './shell-http-fixture.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),out=process.env.AMPLIFIER_TEST_ARTIFACTS;
if(!out)throw Error('Set private output');await mkdir(out,{recursive:true});
const cases=[],errors=[],requests=[],streams=new Set(),forbidden=[],blockedOutbound=[];let state,shell,vite,browser,context,page,mode='normal',version=0,heldReply,heldReveal,savedRevealSource;
const revealReads=[],revealTransport=[],draftStates=new Map();
const sid='chat38-c-native-http',other='chat38-c-other';
const pagedText='Header 😀 café 東京\n'+'Synthetic immutable source 😀. '.repeat(180);
const revealEndMarker='QR66 original full-body marker only beyond the bounded preview Ω';
const revealText=pagedText+'\n\n'+revealEndMarker;
const detailBodies=new Map([pagedText,revealText].map(text=>[createHash('sha256').update(text).digest('hex'),text]));
const pagedRequests=[];
const provider={id:'synthetic-metadata-only',info:{display_name:'Inert local metadata',defaults:{model:'never-invoked'},config_fields:[]},configSchema:{fields:[]}};
const catalog={configurationRevision:0,nextMessageRevision:0,providers:[provider],effective:{instance:provider.id,model:'never-invoked'}};
const session=(id,title)=>({id,title,status:'idle',sessionKind:'root',workspace:'/synthetic',workspaceId:'project',location:{kind:'workspace',path:'/synthetic'},historyManaged:true,historyLoaded:true,bundle:'work',messages:[{id:id+'-source',role:'assistant',text:'Original café 東京 text'}],workers:[],questions:[],approvals:[],draftAttachments:[]});
function reset(){state={revision:1,settings:{workspace:'/synthetic'},runtime:{available:true},voice:{status:'disconnected'},view:{mode:'chat',workSurface:'chat',setupJourney:'done',navPinned:false,draft:'Private retained draft'},sessions:[session(sid,'Synthetic package C'),session(other,'Synthetic other')],workspaces:[{id:'project',name:'Synthetic',path:'/synthetic',available:true}],selectedSessionId:sid,selectedWorkspaceId:'project',attachmentDraftId:'1'.repeat(32),draftAttachments:[],canvas:{open:false},setup:{providers:[provider],providersLoadedAt:1,providersWorkspace:'/synthetic'},registeredBundles:[{value:'work',label:'Work'}],runtimeControl:{[sid]:{'configuration.catalog':catalog},[other]:{'configuration.catalog':catalog}}};shell=createShellHttpFixture(()=>state)}
const json=(res,value,status=200)=>{if(res.destroyed)return;res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value))};
const emit=()=>{for(const stream of streams)stream.write(`event: state\ndata: ${JSON.stringify(shell.state())}\n\n`)};
const bump=()=>{state.revision++;emit()};
const safe=new Set(['view.update','attention.read','shell.report','shell.component.report','bundles.list','configuration.defaults','providers.list','runtime.control','appearance.catalog','appearance.preferences.read','theme.list','context.inspect','session.plans','externalAgents.list','canvas.views.inspect','action.result']);
async function api(req,res,next){
 const url=new URL(req.url,'http://127.0.0.1');if(!url.pathname.startsWith('/api/'))return next();
 let body={};if(req.method==='POST'){let raw='';for await(const chunk of req)raw+=chunk;body=raw?JSON.parse(raw):{}}
 const adapted=shell.response({url:()=>url.href,postDataJSON:()=>body,method:()=>req.method});if(adapted!==undefined)return json(res,adapted);
 if(url.pathname==='/api/events'){res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});res.write(': synthetic native SSE\n\n');streams.add(res);req.on('close',()=>streams.delete(res));emit();return}
 if(url.pathname==='/api/state')return json(res,shell.state());
 if(url.pathname==='/api/conversation/navigation'&&mode==='held-original-read'&&url.searchParams.get('window')==='true'){
  const query=Object.fromEntries(url.searchParams);
  assert.deepEqual(query,{sessionId:sid,messageId:savedRevealSource.id,window:'true'});
  const row={query,sourceDigest:savedRevealSource.textDetail.digest,sourceLength:savedRevealSource.textDetail.length,arrivedAt:Date.now(),closed:false,replied:false};revealReads.push(row);
  res.on('close',()=>{row.closed=true;row.closedAt=Date.now();row.closedBeforeReply=!row.replied});
  heldReveal={row,reply(status){
   row.replyAttemptedAt=Date.now();row.attemptedStatus=status;row.clientAlreadyClosed=res.destroyed;
   if(res.destroyed){row.disposition='client-closed-before-late-reply';return}
   row.replied=true;row.disposition=status===200?'saved-original-window':'known-original-read-refusal';
   const tail=state.sessions.find(session=>session.id===sid).messages;
   const messages=[structuredClone(savedRevealSource),...tail.filter(message=>message.id!==savedRevealSource.id)];
   return json(res,status===200?{revision:createHash('sha256').update(messages.map(message=>message.id).join('\n')).digest('hex'),messages,offset:0,sourceOffset:0,total:messages.length,before:null,after:null,userOffset:0,execution:{nodes:[],segments:[],turns:[],detailsDeferred:true}}:{error:'Synthetic original read refused after its captured request'},status);
  }};
  return;
 }
 if(url.pathname==='/api/conversation/navigation'&&mode==='missing-original')return json(res,{error:'Synthetic original no longer available'},404);
 if(url.pathname==='/api/conversation/detail'){
  const query=Object.fromEntries(url.searchParams);pagedRequests.push(query);
  assert.ok(detailBodies.has(query.digest));assert.equal(query.sessionId,sid);
  const offset=Number(query.offset),characters=[...detailBodies.get(query.digest)],cut=17;
  assert.equal(Number(query.length),characters.length);assert.equal(query.part,'messages');assert.equal(query.field,'text');
  if(mode==='page-failure'&&offset>0)return json(res,{error:'Synthetic later source page unavailable'},503);
  return json(res,{value:characters.slice(offset,offset===0?cut:undefined).join(''),total:characters.length,nextOffset:offset===0?cut:null});
 }
 if(url.pathname==='/api/view')return json(res,{accepted:true});
 if(url.pathname==='/api/outputs/media')return json(res,{items:[],overflow:false,mediaRevision:0});
 if(url.pathname==='/api/conversation/annotations'){
  assert.ok(state.sessions.some(session=>session.id===body.sessionId));assert.ok(Array.isArray(body.messageIds));
  return json(res,{sessionId:body.sessionId,revision:0,items:Object.fromEntries(body.messageIds.map(id=>[id,{reactions:[],assistantReactions:[]}]))});
 }
 if(url.pathname==='/api/actions'&&req.method==='GET')return json(res,[]);
 if(url.pathname!=='/api/actions')return json(res,{error:'Synthetic API unavailable'},404);
 const command=body.action==='shell.command'?(body.args.command||body.args):body;
 const action=command.action,args=command.args||{};requests.push({action,args,id:body.id});
 if(action==='session.select'){
  assert.ok(state.sessions.some(session=>session.id===args.id),'Known synthetic conversation only');
  draftStates.set(state.selectedSessionId,{draft:state.view.draft,draftDocument:state.view.draftDocument??null});
  state.selectedSessionId=args.id;state.view={...state.view,...(draftStates.get(args.id)||{draft:'Other initial private draft',draftDocument:null}),navExpanded:false,navPinned:false};
  bump();return json(res,{accepted:true,id:body.id,result:{selectedSessionId:args.id},hostInstanceId:'fixture-shell-host',stateRevision:state.revision,state:shell.state()});
 }
 if(action==='attachment.add'){
  const currentFiles=args.sessionId===null?state.draftAttachments:state.sessions.find(row=>row.id===args.sessionId).draftAttachments;
  if([...args.name].length>200||currentFiles.length>=8){bump();return json(res,{accepted:false,error:[...args.name].length>200?'Synthetic schema: filename up to 200 characters.':'Attach up to 8 files per message.',state:shell.state()},400)}
  if(mode==='refused'){bump();return json(res,{accepted:false,error:'Synthetic file known-refused before storage',state:shell.state()},409)}
  const bytes=Buffer.from(args.base64,'base64'),file={id:(++version).toString(16).padStart(32,'0'),name:args.name,mime:'text/plain',size:bytes.length,url:'/synthetic-files/'+version};
  if(args.sessionId===null){assert.match(args.expectedDraftId,/^[a-f0-9]{32}$/);state.draftAttachments.push(file)}else state.sessions.find(row=>row.id===args.sessionId).draftAttachments.push(file);
  bump();return json(res,{accepted:true,id:body.id,result:{status:'attached',id:file.id,sha256:createHash('sha256').update(bytes).digest('hex')},hostInstanceId:'fixture-shell-host',stateRevision:state.revision});
 }
 if(action==='attachment.remove'){const owner=state.sessions.find(row=>row.id===args.sessionId);owner.draftAttachments=owner.draftAttachments.filter(row=>row.id!==args.id);bump();return json(res,{accepted:true,result:{status:'removed',id:args.id},hostInstanceId:'fixture-shell-host',stateRevision:state.revision})}
 if(action==='message.reply'){
  const source=state.sessions.find(row=>row.id===args.sessionId)?.messages.find(row=>row.id===args.messageId);
  if(!source)return json(res,{accepted:false,error:'Original unavailable; draft kept.',state:shell.state()},404);
  const full=source.textDetail?detailBodies.get(source.textDetail.digest):source.text,digest=createHash('sha256').update(full).digest('hex');
  if(args.expectedSourceDigest&&digest!==args.expectedSourceDigest)return json(res,{accepted:false,error:'Source changed; select the passage again.',state:shell.state()},409);
  const quote={id:'quote-c-'+(++version),sessionId:args.sessionId,messageId:args.messageId,role:'assistant',origin:'assistant',speaker:'Amplifier',kind:'whole',excerpt:full,sourceDigest:digest,spans:[{start:0,end:[...full].length}]};
  const reply=()=>json(res,{accepted:true,result:{quote}});
  if(mode==='held-quote'){heldReply=reply;return}
  return reply();
 }
 if(action==='message.reveal')return json(res,{accepted:false,error:'Original unavailable; saved quote and draft retained.',state:shell.state()},404);
 if(!safe.has(action)){forbidden.push({action,args});return json(res,{accepted:false,error:'Effect forbidden by synthetic producer'},403)}
 if(action==='view.update'){
  if(Object.hasOwn(args.patch||{},'draft'))draftStates.set(args.sessionId??state.selectedSessionId,{draft:args.patch.draft,draftDocument:args.patch.draftDocument??null});
  if(!Object.hasOwn(args.patch||{},'draft')||args.sessionId==null||args.sessionId===state.selectedSessionId)state.view={...state.view,...args.patch};
 }
 let result={synthetic:true};if(action==='runtime.control')result=catalog;if(action==='providers.list')result={providers:[provider],loadedAt:1};if(action==='configuration.defaults')result={bundle:'work',selection:catalog.effective};if(action==='bundles.list')result={items:[{value:'work',label:'Work'}]};if(action==='externalAgents.list')result={agents:[]};
 bump();return json(res,{accepted:true,id:body.id,result,hostInstanceId:'fixture-shell-host',stateRevision:state.revision});
}
const record=async(id,input,expected,run)=>{if(process.env.CHAT38_CASES&&!process.env.CHAT38_CASES.split('|').some(prefix=>id.startsWith(prefix)))return;if(process.env.CHAT38_SKIP?.split('|').includes(id))return;const row={id,input,expected,tier:'full public App native HTTP/SSE',status:'RUNNING'};cases.push(row);try{row.observed=await run();row.status='PASS'}catch(error){row.status='FAIL';row.error=error.stack;row.visible=await page.locator('body').innerText().catch(()=>null)}finally{await writeFile(out+'/app-result.json',JSON.stringify({cases,errors,requests,forbidden,revealReads,revealTransport,closed:false},null,2));console.log(JSON.stringify(row))}};
async function start(){await context?.close();await browser?.close();for(const stream of streams)stream.end();streams.clear();reset();mode='normal';requests.length=0;browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||'/usr/bin/chromium',args:['--no-sandbox','--single-process','--no-zygote','--disable-dev-shm-usage','--disable-gpu']});context=await browser.newContext({viewport:{width:1280,height:900}});page=await context.newPage();page.setDefaultTimeout(6000);page.on('pageerror',error=>errors.push(error.message));await context.route('**/*',route=>{const url=new URL(route.request().url());if(url.origin===origin||['data:','blob:'].includes(url.protocol))return route.continue();blockedOutbound.push({url:url.href,method:route.request().method()});return route.abort('blockedbyclient')});await page.goto(origin,{waitUntil:'domcontentloaded'});await expect(page.getByRole('textbox',{name:'Message Amplifier',exact:true})).toBeEditable();await expect.poll(()=>streams.size).toBe(1)}
const uploads=()=>requests.filter(row=>row.action==='attachment.add');
const choose=async name=>page.locator('input[type=file][aria-label="Attach files"]').setInputFiles({name,mimeType:'text/plain',buffer:Buffer.from('benign café 東京 bytes')});
const editor=()=>page.getByRole('textbox',{name:'Message Amplifier',exact:true});
const returnToReading=()=>page.getByRole('button',{name:'Return to reading position',exact:true});
const settleFrames=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
async function prepareOriginalRead(){
 await start();draftStates.clear();revealReads.length=0;revealTransport.length=0;pagedRequests.length=0;heldReveal=null;
 page.on('requestfailed',request=>{if(request.url().includes('/api/conversation/navigation?')&&request.url().includes('window=true'))revealTransport.push({event:'requestfailed',url:request.url(),failure:request.failure(),at:Date.now()})});
 page.on('response',response=>{if(response.url().includes('/api/conversation/navigation?')&&response.url().includes('window=true'))revealTransport.push({event:'response',url:response.url(),status:response.status(),at:Date.now()})});
 const source=state.sessions[0].messages[0];source.text=[...revealText].slice(0,4096).join('');source.textDetail={sessionId:sid,part:'messages',id:source.id,field:'text',digest:createHash('sha256').update(revealText).digest('hex'),length:[...revealText].length};savedRevealSource=structuredClone(source);assert.ok(!source.text.includes(revealEndMarker),'Positive marker must not exist in the bounded preview');
 state.sessions[1].messages=Array.from({length:30},(_,index)=>({id:other+'-reading-'+index,role:'assistant',text:'Synthetic other reading paragraph '+index+' — private fixture, no user content.\n\n'+'Reading content Ω '.repeat(12)}));
 bump();await expect(page.locator(`[data-message-id="${source.id}"]`)).toBeVisible();
 await page.getByRole('button',{name:'Reply to message',exact:true}).click();await expect(editor().locator('[data-quote-instance]')).toHaveCount(1);
 await expect.poll(()=>!!state.view.draftDocument?.segments?.some(segment=>segment.type==='quote')).toBe(true);
 assert.equal(state.view.draftDocument.segments.find(segment=>segment.type==='quote').quote.sourceDigest,source.textDetail.digest);
 const draft=structuredClone({draft:state.view.draft,document:state.view.draftDocument});
 state.sessions[0].messages=[{id:sid+'-tail',role:'assistant',text:'Later saved reading context\n\n'+'Original is outside this bounded tail. Ω\n\n'.repeat(80)}];
 state.sessions[0].messageWindow={status:'ready',offset:1,total:2,before:sid+'-tail'};bump();await expect(page.locator(`[data-message-id="${source.id}"]`)).toHaveCount(0);await expect(page.locator(`[data-message-id="${sid}-tail"]`)).toBeVisible();
 await returnToReading().count().then(count=>assert.equal(count,0));
 mode='held-original-read';await page.locator('[data-part="messages"]').evaluate(node=>{node.scrollTop=60});
 return draft;
}
async function beginOriginalRead(){
 const beforeGesture=await readingState();
 await editor().getByRole('button',{name:'Go to original quoted message',exact:true}).press('Enter');await expect.poll(()=>!!heldReveal).toBe(true);
 assert.equal(revealReads.length,1);assert.deepEqual(revealReads[0].query,{sessionId:sid,messageId:savedRevealSource.id,window:'true'});
 heldReveal.beforeGesture=beforeGesture;
 return heldReveal;
}
async function selectConversation(id,title){
 const toggle=page.getByRole('button',{name:'Open navigation',exact:true});if(await toggle.count())await toggle.press('Enter');
 const navigation=page.locator('#workspace-navigation');await expect(navigation).toBeVisible();await navigation.getByRole('button',{name:title,exact:true}).press('Enter');await expect(page.locator('[data-part="messages"]')).toHaveAttribute('data-session-id',id);
}
async function enterNewPrivateDraft(text){
 await expect(editor()).toBeEditable();await editor().fill(text);await expect.poll(()=>state.view.draft).toBe(text);await expect.poll(()=>draftStates.get(state.selectedSessionId)?.draft).toBe(text);await expect.poll(()=>page.evaluate(()=>window.amplifier.getState().view?.draft)).toBe(text);await editor().evaluate(node=>node.focus({preventScroll:true}));
 await page.locator('[data-part="messages"]').evaluate(node=>{node.scrollTop=75});await settleFrames();return readingState();
}
async function readingState(){return page.locator('[data-part="messages"]').evaluate(node=>{const rect=node.getBoundingClientRect();const first=[...node.querySelectorAll('[data-message-id]')].find(row=>row.getBoundingClientRect().bottom>rect.top);return {sessionId:node.dataset.sessionId,scrollTop:node.scrollTop,first:first?.dataset.messageId,firstTop:first?first.getBoundingClientRect().top-rect.top:null}})}
async function quietSnapshot(){
 const client=await page.evaluate(()=>{const current=window.amplifier.getState();return {sessionId:current.selectedSessionId,draft:current.view?.draft,draftDocument:current.view?.draftDocument??null}});
 const visibleErrors=await page.locator('[role="alert"],.a-alert,.a-message-interaction-error,.a-composer-quote [role="status"]').evaluateAll(nodes=>[...new Set(nodes.filter(node=>node.getClientRects().length&&getComputedStyle(node).visibility!=='hidden').map(node=>node.textContent.trim()).filter(Boolean))].sort());
 return {client,server:structuredClone({sessionId:state.selectedSessionId,draft:state.view.draft,draftDocument:state.view.draftDocument??null}),savedDraft:structuredClone(draftStates.get(state.selectedSessionId)??null),visibleErrors,actionCursor:requests.length};
}
async function assertQuietCurrent(text,anchor,before){
 await settleFrames();await expect(returnToReading()).toHaveCount(0);await expect(editor()).toBeFocused();await expect(editor()).toHaveText(text);await expect(editor().locator('[data-quote-instance]')).toHaveCount(0);await expect(page.locator(`[data-message-id="${savedRevealSource.id}"]`)).toHaveCount(0);await expect(page.getByText('Original unavailable. The saved quotation remains.',{exact:true})).toHaveCount(0);
 const after=await readingState();assert.equal(after.sessionId,anchor.sessionId);assert.equal(after.first,anchor.first);assert.ok(Math.abs(after.scrollTop-anchor.scrollTop)<1);assert.ok(after.firstTop===null&&anchor.firstTop===null||Math.abs(after.firstTop-anchor.firstTop)<1);
 const settled=await quietSnapshot();assert.deepEqual(settled.client,before.client,'Client draft+document remain exactly current');assert.deepEqual(settled.server,before.server,'Shared synthetic current view remains unchanged');assert.deepEqual(settled.savedDraft,before.savedDraft,'Current chat draft entry remains unchanged');assert.deepEqual(settled.visibleErrors,before.visibleErrors,'No newly visible error, including raw fixture refusal');
 const laterActions=requests.slice(before.actionCursor);const backgroundReads=new Set(['attention.read','shell.report','shell.component.report','session.plans','canvas.views.inspect','context.inspect','theme.list','appearance.preferences.read','appearance.catalog','externalAgents.list','providers.list','bundles.list','configuration.defaults']);
 assert.deepEqual(laterActions.filter(row=>!backgroundReads.has(row.action)&&!(row.action==='runtime.control'&&row.args.operation==='configuration.catalog')),[],'Late read cannot dispatch new quote, Send, draft-bearing view.update or other write');
 assert.equal(requests.filter(request=>request.action==='conversation.send'||request.action==='conversation.stop').length,0);return {reading:after,settledDraft:settled.client,visibleErrors:settled.visibleErrors,laterActions};
}
let origin;
try{
 reset();vite=await serveChat38({port:43906,api:(req,res,next)=>api(req,res,next).catch(error=>{errors.push(error.stack);json(res,{error:'Synthetic peer failed'},500)})});origin=vite.origin;
 await record('QR66-current-read-positive',{query:'original A/window=true',digest:createHash('sha256').update(revealText).digest('hex'),length:[...revealText].length,uniqueBeyondPreview:revealEndMarker},'Actual onReveal current read reveals full saved source, focuses exact original article and explicit Return preserves quoted draft/reading origin',async()=>{
  const before=await prepareOriginalRead();const held=await beginOriginalRead();held.reply(200);
  const article=page.locator(`[data-message-id="${savedRevealSource.id}"]`);await expect(article).toBeVisible();await expect(returnToReading()).toBeVisible();await expect(article.locator('.a-detail-text .a-markdown')).toContainText(revealEndMarker);await expect(article).toBeFocused();
  const exactDetails=pagedRequests.filter(query=>query.digest===savedRevealSource.textDetail.digest);assert.ok(exactDetails.some(query=>query.offset==='0')&&exactDetails.some(query=>query.offset==='17'));for(const query of exactDetails)assert.deepEqual({...query,offset:undefined},{...Object.fromEntries(Object.entries(savedRevealSource.textDetail).map(([key,value])=>[key,String(value)])),offset:undefined});
  await returnToReading().press('Enter');await expect(editor().getByRole('button',{name:'Go to original quoted message',exact:true})).toBeFocused();assert.ok(Math.abs((await readingState()).scrollTop-held.beforeGesture.scrollTop)<1);assert.deepEqual({draft:state.view.draft,document:state.view.draftDocument},before);assert.equal(revealReads.length,1);assert.equal(requests.filter(row=>row.action==='conversation.send').length,0);
  return {reads:structuredClone(revealReads),transport:structuredClone(revealTransport),fullSourceDigest:savedRevealSource.textDetail.digest,uniqueBeyondPreview:revealEndMarker,exactDetails,originalArticleFocusedBeforeReturn:true,beforeGesture:held.beforeGesture,privateDraft:'unchanged',returnFocus:'original quoted source control',returnScrollTop:(await readingState()).scrollTop,nativeEventSource:await page.evaluate(()=>EventSource.toString().includes('[native code]'))};
 });
 await record('QR66-current-read-refused',{status:404},'Current-invocation known original-read failure remains local and preserves quote/private draft without Return',async()=>{
  const before=await prepareOriginalRead();const held=await beginOriginalRead();held.reply(404);await expect(editor()).toContainText('Original unavailable. The saved quotation remains.');await expect(returnToReading()).toHaveCount(0);assert.deepEqual({draft:state.view.draft,document:state.view.draftDocument},before);assert.equal(revealReads.length,1);
  return {reads:structuredClone(revealReads),transport:structuredClone(revealTransport),draft:'unchanged',newReturn:false};
 });
 await record('QR66-quiet-navigation',{onReveal:false},'Quiet negative control: actual UI conversation switch has no original read/Return and new private input/focus/anchor stays unchanged',async()=>{
  await prepareOriginalRead();await selectConversation(other,'Synthetic other');const text='Quiet B private input Ω';const anchor=await enterNewPrivateDraft(text);const before=await quietSnapshot();const after=await assertQuietCurrent(text,anchor,before);assert.equal(revealReads.length,0);
  return {navigation:requests.filter(row=>row.action==='session.select'),reads:[],anchor,after,draft:'preserved',focus:'new current editor'};
 });
 for(const status of [404,200])await record(status===404?'QR66-pending-read-late-failure':'QR66-pending-read-late-success',{oldOriginalReadStatus:status,navigation:'A→B'},'Actual onReveal READ captured for original A cannot add Return/source/quote/error or steal B draft/focus/anchor after navigation',async()=>{
  await prepareOriginalRead();await editor().getByRole('button',{name:'Go to original quoted message',exact:true}).evaluate(node=>{window.oldQuotedSourceControl=node});const held=await beginOriginalRead();await selectConversation(other,'Synthetic other');
  const text='New B private input after pending reveal Ω';const anchor=await enterNewPrivateDraft(text);assert.equal(await page.evaluate(()=>window.oldQuotedSourceControl.isConnected),false);await expect.poll(()=>held.row.closed).toBe(true);
  const before=await quietSnapshot();held.reply(status);await expect.poll(()=>revealTransport.some(row=>row.event==='requestfailed')).toBe(true);const after=await assertQuietCurrent(text,anchor,before);assert.equal(revealReads.length,1);assert.equal(requests.filter(row=>row.action==='message.reply').length,1,'Only initial snapshot; no late insertion redispatch');
  return {reads:structuredClone(revealReads),transport:structuredClone(revealTransport),beforeLateReply:before,anchor,after,oldControlDisconnected:true,lateServerDisposition:held.row.disposition,scope:'Natural production navigation abort observed; no ignore-abort shim or claim old response was consumed',privateDraft:'preserved',focus:'new B editor',return:false,send:0};
 });
 await record('QR66-pending-read-ABA-remount',{navigation:'A→B→A',oldReadStatus:200},'Old A original-read lifetime cannot decorate the newly mounted A editor after an A-B-A visit',async()=>{
  await prepareOriginalRead();await editor().getByRole('button',{name:'Go to original quoted message',exact:true}).evaluate(node=>{window.oldQuotedSourceControl=node});const held=await beginOriginalRead();await selectConversation(other,'Synthetic other');await enterNewPrivateDraft('Intermediate B private input');await selectConversation(sid,'Synthetic package C');
  const text='New A remounted private input Ω';const anchor=await enterNewPrivateDraft(text);assert.equal(await page.evaluate(()=>window.oldQuotedSourceControl.isConnected),false);await expect.poll(()=>held.row.closed).toBe(true);const before=await quietSnapshot();held.reply(200);await expect.poll(()=>revealTransport.some(row=>row.event==='requestfailed')).toBe(true);const after=await assertQuietCurrent(text,anchor,before);assert.equal(revealReads.length,1);
  return {reads:structuredClone(revealReads),transport:structuredClone(revealTransport),navigation:requests.filter(row=>row.action==='session.select'),beforeLateReply:before,anchor,after,oldControlDisconnected:true,newComposer:'same sessionId/new keyed mount',scope:'Natural abort may dominate; no independent claim each owner guard branch executed',privateDraft:'preserved',focus:'new A editor',return:false,send:0};
 });
 await record('QR66-external-image-paste',{event:'ClipboardEvent paste',file:'v66-benign.png',nativeOSClipboard:false},'Actual production paste handler rejects an image for a text-only external chat; this is separate from file DROP',async()=>{
  await start();draftStates.clear();state.sessions[0]={...state.sessions[0],externalAgent:{id:'synthetic-external',label:'Synthetic text agent'}};bump();await expect(page.getByRole('button',{name:'Add attachments',exact:true})).toHaveCount(0);await expect(editor()).toBeEditable();
  const paste=await editor().evaluate(async node=>{const canvas=document.createElement('canvas');canvas.width=2;canvas.height=2;canvas.getContext('2d').fillRect(0,0,2,2);const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));const file=new File([blob],'v66-benign.png',{type:'image/png'});const clipboardData=new DataTransfer();clipboardData.items.add(file);const event=new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData});const allowed=node.dispatchEvent(event);return {type:event.type,defaultPrevented:event.defaultPrevented,dispatchAllowed:allowed,mime:file.type,bytes:file.size,files:event.clipboardData.files.length,isTrusted:event.isTrusted}});
  assert.equal(paste.defaultPrevented,true);assert.equal(paste.files,1);assert.equal(paste.isTrusted,false);await expect(page.getByRole('alert').filter({hasText:'This agent currently accepts text messages.'})).toBeVisible();await expect(editor()).toHaveText('Private retained draft');assert.equal(uploads().length,0);assert.equal(requests.filter(row=>row.action==='conversation.send').length,0);
  return {paste,uploads:0,send:0,draft:'preserved',scope:'Synthetic paste DOM event through production handler, not OS clipboard permission/native paste proof',oldCaseCorrection:'C18-fullapp-external DragEvent(drop) remains DROP-only in completed raw; no retroactive paste pass'};
 });
 await record('C18-fullapp-Unicode-remove',{name:'café 東京.txt'},'Actual chooser intake exact target/name/bytes, native SSE chip, remove without Send',async()=>{
  await start();assert.equal(await page.evaluate(()=>EventSource.toString().includes('[native code]')),true);assert.equal(await page.locator('script[type="module"][src^="/assets/"]').count(),1);
  await choose('café 東京.txt');await expect(page.getByRole('button',{name:'Remove café 東京.txt',exact:true})).toBeVisible();assert.equal(uploads().length,1);assert.equal(uploads()[0].args.sessionId,sid);assert.equal(Buffer.from(uploads()[0].args.base64,'base64').toString(),'benign café 東京 bytes');await page.getByRole('button',{name:'Remove café 東京.txt',exact:true}).click();await expect(page.getByRole('button',{name:'Remove café 東京.txt',exact:true})).toHaveCount(0);await expect(page.getByRole('textbox',{name:'Message Amplifier',exact:true})).toHaveText('Private retained draft');return {nativeEventSource:true,upload:uploads()[0],remove:requests.find(row=>row.action==='attachment.remove')};
 });
 await record('C18-fullapp-refusal-retry',{},'Known file refusal retains draft; deliberate later chooser succeeds',async()=>{
  await start();mode='refused';await choose('retry.txt');await expect(page.getByRole('alert').filter({hasText:'retry.txt'})).toContainText('known-refused');assert.equal(state.sessions[0].draftAttachments.length,0);mode='normal';await choose('retry.txt');await expect(page.getByRole('button',{name:'Remove retry.txt',exact:true})).toBeVisible();assert.equal(uploads().length,2);assert.notEqual(uploads()[0].id,uploads()[1].id);return uploads();
 });
 await record('C18-fullapp-name-count-boundaries',{nameLengths:[199,200,201],files:[8,9]},'Declared filename200 and8file limits accept boundary and refuse excess without losing prior draft/files',async()=>{
  await start();
  for(const length of [199,200]){const name='東'.repeat(length-4)+'.txt';await choose(name);await expect(page.getByRole('button',{name:'Remove '+name,exact:true})).toBeVisible()}
  await choose('東'.repeat(197)+'.txt');await expect(page.getByRole('alert')).toContainText('filename up to 200');assert.equal(state.sessions[0].draftAttachments.length,2);
  for(let n=2;n<8;n++){await choose('file'+n+'.txt');await expect(page.getByRole('button',{name:'Remove file'+n+'.txt',exact:true})).toBeVisible()}
  await choose('ninth.txt');await expect(page.getByRole('alert')).toContainText('up to 8 files');assert.equal(state.sessions[0].draftAttachments.length,8);return {names:state.sessions[0].draftAttachments.map(row=>row.name),uploads:uploads().map(row=>({length:[...row.args.name].length,id:row.id}))};
 });
 await record('C18-fullapp-missing-draft',{},'Missing new-chat draft token refuses before any file request',async()=>{
  await start();state.selectedSessionId=null;delete state.attachmentDraftId;state.view={...state.view,draft:'New private draft'};bump();await expect(page.getByRole('textbox',{name:'Message Amplifier',exact:true})).toHaveText('New private draft');await choose('no-token.txt');await expect(page.getByRole('alert').filter({hasText:'new-chat draft is not ready'})).toBeVisible();assert.equal(uploads().length,0);return {uploads:0,draft:await page.getByRole('textbox',{name:'Message Amplifier',exact:true}).innerText()};
 });
 await record('C18-fullapp-external',{},'Declared text-only external chat exposes no upload menu and rejects file DROP (not paste)',async()=>{
  await start();state.sessions[0]={...state.sessions[0],engine:'external',externalAgent:{id:'synthetic-external',name:'Synthetic text agent'},external:{agentId:'synthetic-external',label:'Synthetic text agent'},conversationKind:'external'};bump();
  // The exact supported external shape is consumed by external-participants, not fabricated acceptance.
  await page.getByRole('textbox',{name:'Message Amplifier',exact:true}).evaluate(node=>{const data=new DataTransfer();data.items.add(new File(['benign'],'external.txt',{type:'text/plain'}));node.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:data}))});
  await expect(page.getByRole('alert')).toContainText('Attachments are unavailable in this view');await expect(page.getByRole('button',{name:'Add attachments',exact:true})).toHaveCount(0);assert.equal(uploads().length,0);await expect(page.getByRole('textbox',{name:'Message Amplifier',exact:true})).toHaveText('Private retained draft');return {uploads:0,entry:'No Attach control; useChatFileDrop blocks external capture before intake',draft:'preserved'};
 });
 await record('C19-fullapp-reveal-return',{},'Snapshot immutable, changed original revealed, Return restores reading draft and source focus',async()=>{
  await start();await page.getByRole('button',{name:'Reply to message',exact:true}).click();const editor=page.getByRole('textbox',{name:'Message Amplifier',exact:true});await expect(editor.locator('[data-quote-instance]')).toHaveCount(1);
  const original=state.sessions[0].messages[0].text;state.sessions[0].messages[0].text='Changed source, previous snapshot retained';bump();await editor.getByRole('button',{name:'Go to original quoted message'}).click();await expect(editor).toContainText('Source changed since quoting');await expect(editor).toContainText(original);await page.getByRole('button',{name:'Return to reading position',exact:true}).click();await expect(editor.getByRole('button',{name:'Go to original quoted message'})).toBeFocused();await expect(editor).toContainText('Private retained draft');return {snapshot:original,currentSource:state.sessions[0].messages[0].text,requests:requests.filter(row=>row.action==='message.reply')};
 });
 await record('C19-fullapp-pending-navigation',{},'Quote response from departed source cannot insert into newer chat private draft',async()=>{
  await start();heldReply=null;mode='held-quote';await page.getByRole('button',{name:'Reply to message',exact:true}).click();await expect.poll(()=>!!heldReply).toBe(true);
  state.selectedSessionId=other;state.view={...state.view,draft:'Other private draft',draftDocument:null};bump();const editor=page.getByRole('textbox',{name:'Message Amplifier',exact:true});await expect(editor).toHaveText('Other private draft');heldReply();heldReply=null;await page.waitForTimeout(100);await expect(editor.locator('[data-quote-instance]')).toHaveCount(0);await expect(editor).toHaveText('Other private draft');return {quoteCommands:requests.filter(row=>row.action==='message.reply').map(row=>({sessionId:row.args.sessionId,messageId:row.args.messageId})),newDraft:'preserved'};
 });
 await record('C19-fullapp-missing-original',{},'Original-message read failure retains immutable quote and private draft',async()=>{
  await start();await page.getByRole('button',{name:'Reply to message',exact:true}).click();const editor=page.getByRole('textbox',{name:'Message Amplifier',exact:true});await expect(editor.locator('[data-quote-instance]')).toHaveCount(1);const excerpt=await editor.locator('.a-composer-quote-text').textContent();mode='missing-original';state.sessions[0].messages=[];bump();await expect(page.locator('[data-message-id]')).toHaveCount(0);await editor.getByRole('button',{name:'Go to original quoted message'}).press('Enter');await expect(editor).toContainText('Original unavailable. The saved quotation remains.');assert.equal(await editor.locator('.a-composer-quote-text').textContent(),excerpt);await expect(editor).toContainText('Private retained draft');return {excerpt,draft:'retained',read:'known404, no replacement source'};
 });
 for(const failure of [false,true])await record('C19-fullapp-paged:'+failure,{failure,total:[...pagedText].length,firstNextOffset:17},'Valid Unicode codepoint pagination produces one exact snapshot/digest; later page failure preserves draft without snapshot command',async()=>{
  await start();pagedRequests.length=0;mode=failure?'page-failure':'normal';const source=state.sessions[0].messages[0];source.text=[...pagedText].slice(0,4096).join('');source.textDetail={sessionId:sid,part:'messages',id:source.id,field:'text',digest:createHash('sha256').update(pagedText).digest('hex'),length:[...pagedText].length};bump();await page.getByRole('button',{name:'Reply to message',exact:true}).click();const editor=page.getByRole('textbox',{name:'Message Amplifier',exact:true});
  if(failure){await expect(page.getByText(/Synthetic later source page unavailable/).first()).toBeVisible();await expect(editor.locator('[data-quote-instance]')).toHaveCount(0);assert.equal(requests.filter(row=>row.action==='message.reply').length,0)}
  else{await expect(editor.locator('[data-quote-instance]')).toHaveCount(1);const commands=requests.filter(row=>row.action==='message.reply');assert.equal(commands.length,1);assert.equal(commands[0].args.expectedSourceDigest,source.textDetail.digest);assert.equal(await editor.locator('.a-composer-quote-text').textContent(),pagedText)}
  await expect(editor).toContainText('Private retained draft');assert.ok(pagedRequests.some(row=>row.offset==='0')&&pagedRequests.some(row=>row.offset==='17'));return {queries:pagedRequests,quoteCommands:requests.filter(row=>row.action==='message.reply'),draft:'preserved'};
 });
}finally{await context?.close();for(const stream of streams)stream.end();streams.clear();await browser?.close();await vite?.close();await writeFile(out+'/app-result.json',JSON.stringify({cases,errors,requests,forbidden,blockedOutbound,revealReads,revealTransport,closed:true,streamsRemaining:streams.size,limits:['Inert synthetic producer, not real backend/provider acceptance.','Legacy B17/UNKNOWN/Stop/I01 untouched.','QR66 navigation abort is normal production read cancellation; a closed late response is not claimed consumed.']},null,2))}
if(cases.some(row=>row.status!=='PASS')||errors.length||forbidden.length||blockedOutbound.length)process.exitCode=1;
