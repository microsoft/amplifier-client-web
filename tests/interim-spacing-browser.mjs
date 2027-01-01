// Built client with bounded synthetic state. No runtime or provider calls.
// Transcript spacing and interim-update folding (#3431, #3432, #3433).
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium,expect} from '@playwright/test';
import {preview} from 'vite';
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';

const output=process.env.AMPLIFIER_TEST_ARTIFACTS||'output/interim-spacing';
const root=fileURLToPath(new URL('../',import.meta.url));
const report={cases:[],measurements:{}};
const LONG=('Synthetic progress note with enough words to wrap onto several lines in the reading column. ').repeat(4);

const user=(id,text=id)=>({id,inputId:id+'-input',role:'user',text,createdAt:1700000000});
const reply=(id,text=id,extra={})=>({id,role:'assistant',text,createdAt:1700000001,...extra});
// A settled turn: host-annotated interim updates plus the final answer.
function settled(key,count,{text=index=>`${key} update ${index}. ${LONG}`,finalText=`${key} final answer.`,inputId}={}){
 const generationId=key+'-generation',input=inputId||key+'-input',finalId=key+'-final';
 const response={version:1,generationId,status:'completed',phase:'interim',finalMessageIds:[finalId],inputIds:[input]};
 const request={...user(key+'-user',key+' request'),inputId:input};
 const updates=Array.from({length:count},(_,index)=>reply(`${key}-update-${index}`,text(index),{generationId,inputId:input,response}));
 const final=reply(finalId,finalText,{generationId,inputId:input,response:{...response,phase:'final'}});
 const turn={id:`${input}@${request.id}`,originalTurnId:input,anchorMessageId:request.id,phase:'completed',startedAt:10,endedAt:75};
 return {messages:[request,...updates,final],turn,request,updates,final};
}

// Mirror the paired Unified host projection (microsoft/amplifier-unified#3453):
// /api/state, SSE updates, and /api/conversation/detail?part=messages annotate
// assistant messages that own linked media with hasLinkedMedia: true and omit
// the field on text-only messages.
const annotateLinkedMedia=(rows,linkedIds)=>rows.map(row=>{
 if(row.role==='assistant'&&!row.observation&&linkedIds.has(row.id))return {...row,hasLinkedMedia:true};
 if(Object.hasOwn(row,'hasLinkedMedia')){const {hasLinkedMedia,...rest}=row;return rest}
 return row;
});

async function journey(name,{messages,turns=[],extra={},collapse=true,media,flaggedMedia,holdMedia=false,earlier,artifacts},run){
 const entry={name,status:'running'};report.cases.push(entry);
 let mediaIds=new Set(media||[]),flagIds=new Set(flaggedMedia??(media||[])),holdingMedia=holdMedia;
 const heldMedia=[];
 const session={id:'spacing-chat',sessionKind:'root',title:'Spacing fixture',workspace:'/fixture',workspaceId:'project',
  status:'idle',historyManaged:true,historyLoaded:true,messages:annotateLinkedMedia(messages,flagIds),execution:{nodes:[],turns},workers:[],ownership:{status:'owned'},...extra};
 let state={revision:1,settings:{workspace:'/fixture'},runtime:{available:true},
  view:{setupJourney:'done',workSurface:'chat',navPinned:true},sessions:[session],
  workspaces:[{id:'project',name:'Fixture',path:'/fixture',available:true}],
  selectedSessionId:session.id,selectedWorkspaceId:'project',canvas:{open:false},...(artifacts?{canvasArtifacts:artifacts}:{}),
  appearance:{namespace:'amplifier.appearance.v2:'+'0'.repeat(32),generation:'fixture-neutral-document',availability:'disconnected',
   theme:{id:'reference',name:'Reference',css:''},renderedPreferences:{collapseInterimReplies:collapse}}};
 const shell=createShellHttpFixture(()=>state),errors=[],mediaReads=[],sends=[];
 const context=await browser.newContext({viewport:{width:1280,height:800},reducedMotion:'reduce'});
 const page=await context.newPage();page.setDefaultTimeout(8000);
 page.on('pageerror',error=>errors.push(error.message));
 await page.addInitScript(installFixtureEvents);
 await page.route('**/api/**',async route=>{
  const url=new URL(route.request().url()),path=url.pathname;
  const response=shell.response(route.request());
  if(response!==undefined)return route.fulfill({json:response});
  if(path==='/api/state')return route.fulfill({json:shell.state()});
  if(path==='/api/outputs/media'){
   const messageId=url.searchParams.get('messageId');mediaReads.push(messageId);
   // `overflow` is the smallest non-empty retained-media projection.
   const respond=()=>route.fulfill({json:{items:[],overflow:mediaIds.has(messageId),mediaRevision:session.mediaRevision||1}}).catch(()=>{});
   if(holdingMedia)return new Promise(resolve=>heldMedia.push(()=>respond().finally(resolve)));
   return respond();
  }
  if(path==='/api/conversation/detail'&&url.searchParams.get('part')==='messages'&&earlier)
   return route.fulfill({json:{items:annotateLinkedMedia(earlier.items,flagIds),mode:'cursor',before:null,hasEarlier:false,windowKey:'earlier-page'}});
  if(path==='/api/actions'&&route.request().method()==='GET')return route.fulfill({json:[]});
  if(path==='/api/actions'){
   const envelope=route.request().postDataJSON(),body=envelope.action==='shell.command'?(envelope.args.command||envelope.args):envelope;
   if(body.action==='view.update')state={...state,revision:state.revision+1,view:{...state.view,...body.args.patch}};
   // Like the host, the send receipt already carries the saved message; a
   // receipt without it would drop the local bubble for a frame.
   if(body.action==='conversation.send'){
    const id=body.id||envelope.id;sends.push({...body,id});
    session.messages=[...session.messages,{...user('live-user','live request'),inputId:id}];state={...state,revision:state.revision+1};
   }
   return route.fulfill({json:{accepted:true,operationId:envelope.id,state:shell.state()}});
  }
  return route.fulfill({json:{ok:true}});
 });
 const paint=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
 const setMedia=(ids,{flagged=ids,hold=false}={})=>{
  mediaIds=new Set(ids);flagIds=new Set(flagged);holdingMedia=hold;
  session.messages=annotateLinkedMedia(session.messages,flagIds);
 };
 const releaseMedia=async()=>{holdingMedia=false;await Promise.all(heldMedia.splice(0).map(finish=>finish()));await paint()};
 const publish=async(patch,{preferences}={})=>{
  Object.assign(session,patch.messages?{...patch,messages:annotateLinkedMedia(patch.messages,flagIds)}:patch);
  state={...state,revision:state.revision+1,...(preferences?{appearance:{...state.appearance,renderedPreferences:preferences}}:{})};
  await page.evaluate(value=>window.emitState(value),shell.state());await paint();
 };
 const pane=page.locator('.a-messages'),row=id=>pane.locator(`[data-message-id="${id}"]`);
 try{
  await page.goto(origin);
  await expect(page.getByRole('textbox',{name:'Message Amplifier'})).toBeVisible({timeout:25000});
  await expect(pane.locator('[data-message-id]').first()).toBeAttached();
  await paint();
  await run({page,pane,row,paint,publish,setMedia,releaseMedia,session,mediaReads,sends,state:()=>state});
  assert.deepEqual(errors,[]);
  entry.status='passed';
 }catch(error){
  entry.status='failed';entry.error=String(error.message).split('\n').slice(0,12).join('\n');
  await page.screenshot({path:`${output}/${name}.png`}).catch(()=>{});
 }finally{holdingMedia=false;await Promise.all(heldMedia.splice(0).map(finish=>finish()));await context.close()}
 console.log(`${entry.status} ${name}${entry.error?': '+entry.error.split('\n')[0]:''}`);
}

// Distances in CSS pixels, measured on the laid-out production DOM.
const actionGap=(pane,id,selector)=>pane.evaluate((element,{id,selector})=>{
 const article=element.querySelector(`[data-message-id="${id}"]`);
 const content=[...article.querySelectorAll('.a-markdown '+selector)].at(-1);
 const actions=article.querySelector(':scope>.a-message-actions');
 // A quote frame keeps its own padding; only margins inside it are space lost.
 const quote=content.closest('blockquote'),framed=quote&&quote!==content?parseFloat(getComputedStyle(quote).paddingBottom):0;
 return {text:+(actions.getBoundingClientRect().top-content.getBoundingClientRect().bottom-framed).toFixed(2),
  body:+(actions.getBoundingClientRect().top-article.querySelector(':scope>.a-message-body').getBoundingClientRect().bottom).toFixed(2)};
},{id,selector});
const receiptGap=(pane,finalId)=>pane.evaluate((element,finalId)=>{
 const receipt=element.querySelector('.a-work-group.a-interim-collapsed');
 const answer=element.querySelector(`[data-message-id="${finalId}"]`);
 const outputs=[...element.querySelectorAll('[data-interim-output]')];
 const history=element.querySelector(':scope>.a-session-history');
 return {gap:+(answer.getBoundingClientRect().top-receipt.getBoundingClientRect().bottom).toFixed(2),
  standard:parseFloat(getComputedStyle(element).rowGap),outputs:outputs.length,
  historyDisplay:history&&!history.childNodes.length?getComputedStyle(history).display:null};
},finalId);
const remaining=pane=>pane.evaluate(element=>element.scrollHeight-element.clientHeight-element.scrollTop);
const offset=(pane,id)=>pane.evaluate((element,id)=>
 element.querySelector(`[data-message-id="${id}"]`).getBoundingClientRect().top-element.getBoundingClientRect().top,id);

let server,browser,origin;
await mkdir(output,{recursive:true});
try{
 server=await preview({configFile:false,root,build:{outDir:root+'dist'},preview:{host:'127.0.0.1',port:0}});
 origin=server.resolvedUrls.local[0];
 browser=await chromium.launch({headless:true});

 const endings={
  paragraph:['First paragraph.\n\nThe final paragraph of this answer.','p'],
  list:['Steps:\n\n- One\n- Two\n- Three','li'],
  loose:['Steps:\n\n1. One\n\n2. Two\n\n3. Three','li p'],
  nested:['Steps:\n\n- One\n\n  - Deeper\n\n- Two\n\n  - Deepest\n\n    Closing nested paragraph.','li p'],
  quote:['Quoting:\n\n> The quoted closing line.','blockquote p'],
  code:['Example:\n\n```\nconst done = true;\n```','pre'],
  heading:['# Opening heading\n\nBody under the heading.','p'],
  table:['Totals:\n\n| Item | Count |\n| --- | --- |\n| One | 1 |','table'],
  quotedList:['Quoted list:\n\n> Points:\n>\n> - One\n> - Two','li'],
 };
 await journey('3431-message-to-actions-gap',{messages:Object.entries(endings).flatMap(([key,[text]])=>[
  user('user-'+key,'Show the '+key+' ending.'),reply('reply-'+key,text)])},async({pane})=>{
  const measured={};
  for(const [key,[,selector]] of Object.entries(endings))measured[key]=await actionGap(pane,'reply-'+key,selector);
  measured.user=await actionGap(pane,'user-paragraph','p');
  report.measurements.actions=measured;
  console.log('measured message-to-actions',JSON.stringify(measured));
  // The action row sits on the same 4px rhythm below assistant content as
  // below a user bubble. A code block may keep its own frame border.
  for(const key of Object.keys(endings))
   assert.ok(measured[key].text>=0&&measured[key].text<=6,`${key}: ${measured[key].text}px below the last line`);
  assert.equal(measured.paragraph.body,measured.user.body);
  const heading=await pane.evaluate(element=>parseFloat(getComputedStyle(element.querySelector('[data-message-id="reply-heading"] h1')).marginTop));
  assert.equal(heading,0,'A leading heading adds no top margin');
  // Consecutive messages keep the standard transcript gap.
  const spacing=await pane.evaluate(element=>{
   const first=element.querySelector('[data-message-id="reply-paragraph"]'),next=element.querySelector('[data-message-id="user-list"]');
   return {between:next.getBoundingClientRect().top-first.getBoundingClientRect().bottom,standard:parseFloat(getComputedStyle(element).rowGap)};
  });
  assert.ok(Math.abs(spacing.between-spacing.standard)<1,`consecutive gap ${spacing.between}px, standard ${spacing.standard}px`);
 });

 for(const linked of [false,true]){
  const turn=settled('many',16);
  await journey(linked?'3432-linked-media-collapsed-gap':'3432-text-only-collapsed-gap',
   {messages:turn.messages,turns:[turn.turn],extra:linked?{linkedMediaAvailable:true,mediaRevision:1}:{}},
   async({pane,mediaReads,page})=>{
    await expect(pane.locator('.a-work-group.a-interim-collapsed')).toHaveCount(1);
    // Non-collapsed MessageEntry keeps its chat-level linkedMediaAvailable
    // lookup on turn.final; collapsed text-only updates trigger zero lookups.
    if(linked)await expect.poll(()=>new Set(mediaReads).size).toBe(1);
    await page.waitForTimeout(300);
    const measured=await receiptGap(pane,turn.final.id);
    report.measurements[linked?'linkedCollapsed':'textCollapsed']=measured;
    console.log('measured collapsed interim gap',JSON.stringify(measured));
    assert.ok(Math.abs(measured.gap-measured.standard)<1,`receipt-to-answer gap ${measured.gap}px, standard ${measured.standard}px`);
    // Collapsed text-only updates mount no output wrappers or media lookups,
    // even in a chat where linkedMediaAvailable is true.
    assert.equal(measured.outputs,0);
    assert.deepEqual([...new Set(mediaReads)],linked?[turn.final.id]:[]);
    assert.equal(measured.historyDisplay,'none');
   });
 }

 {
  const turn=settled('retained',4);
  await journey('3432-retained-media-stays-visible',{messages:turn.messages,turns:[turn.turn],media:[turn.updates[2].id],
   extra:{linkedMediaAvailable:true,mediaRevision:1}},async({pane,mediaReads,setMedia,publish})=>{
   const retained=pane.locator(`[data-interim-output="${turn.updates[2].id}"]`);
   await expect(retained).toContainText('Only the first 20 media attachments are displayed.');
   await expect(retained).toBeVisible();
   await expect(pane.locator('[data-interim-output]')).toHaveCount(1);
   assert.deepEqual([...new Set(mediaReads.filter(id=>id!==turn.final.id))],[turn.updates[2].id]);
   assert.ok((await retained.boundingBox()).height>0);
   const measured=await pane.evaluate((element,ids)=>{
    const receipt=element.querySelector('.a-work-group.a-interim-collapsed'),output=element.querySelector(`[data-interim-output="${ids.output}"]`);
    const answer=element.querySelector(`[data-message-id="${ids.answer}"]`);
    return {above:output.getBoundingClientRect().top-receipt.getBoundingClientRect().bottom,
     below:answer.getBoundingClientRect().top-output.getBoundingClientRect().bottom,standard:parseFloat(getComputedStyle(element).rowGap)};
   },{output:turn.updates[2].id,answer:turn.final.id});
   report.measurements.retainedMedia=measured;
   console.log('measured retained media',JSON.stringify(measured));
   // One standard gap on each side of the only non-empty output (the media
   // component keeps its own 1rem margin inside that wrapper).
   const minGap=Math.max(1,measured.standard-1),maxGap=measured.standard+17;
   assert.ok(measured.above>=minGap&&measured.above<=maxGap&&measured.below>=minGap&&measured.below<=maxGap,JSON.stringify(measured));
   // Unlinking the media via host state update removes hasLinkedMedia and unmounts the wrapper.
   setMedia([]);
   await publish({linkedMediaAvailable:false,mediaRevision:2});
   await expect(pane.locator('[data-interim-output]')).toHaveCount(0);
   const afterUnlink=await receiptGap(pane,turn.final.id);
   assert.ok(Math.abs(afterUnlink.gap-afterUnlink.standard)<1,`post-unlink gap ${afterUnlink.gap}px, standard ${afterUnlink.standard}px`);
  });
 }

 {
  // A flagged message mounts [data-interim-output] before /api/outputs/media
  // resolves and also if the lookup returns empty (stale flag / unlinked media).
  // The scoped CSS collapse rule keeps one standard gap in both states without
  // breaking IntersectionObserver discovery when media arrives.
  const turn=settled('pending',4);
  await journey('3432-pending-and-empty-flagged-media-gap',{messages:turn.messages,turns:[turn.turn],
   media:[],flaggedMedia:[turn.updates[2].id],holdMedia:true,
   extra:{linkedMediaAvailable:true,mediaRevision:1}},async({pane,mediaReads,releaseMedia,setMedia,publish,paint})=>{
   await expect(pane.locator('.a-work-group.a-interim-collapsed')).toHaveCount(1);
   await expect(pane.locator('[data-interim-output]')).toHaveCount(1);
   await expect.poll(()=>mediaReads.includes(turn.updates[2].id)).toBe(true);
   const whilePending=await receiptGap(pane,turn.final.id);
   report.measurements.pendingFlaggedMedia=whilePending;
   assert.equal(whilePending.outputs,1);
   assert.ok(Math.abs(whilePending.gap-whilePending.standard)<1,`pending flagged gap ${whilePending.gap}px, standard ${whilePending.standard}px`);
   // Release with empty {items:[], overflow:false}: stale flag keeps the standard gap.
   await releaseMedia();
   const whenEmpty=await receiptGap(pane,turn.final.id);
   report.measurements.emptyFlaggedMedia=whenEmpty;
   assert.equal(whenEmpty.outputs,1);
   assert.ok(Math.abs(whenEmpty.gap-whenEmpty.standard)<1,`empty flagged gap ${whenEmpty.gap}px, standard ${whenEmpty.standard}px`);
   // When media arrives on the next revision, the same owner opens cleanly.
   setMedia([turn.updates[2].id]);
   await publish({linkedMediaAvailable:true,mediaRevision:2});
   const retained=pane.locator(`[data-interim-output="${turn.updates[2].id}"]`);
   await expect(retained).toContainText('Only the first 20 media attachments are displayed.');
   await paint();
   assert.ok((await retained.boundingBox()).height>0);
  });
 }

 {
  // Earlier pages loaded from /api/conversation/detail?part=messages carry
  // host-annotated hasLinkedMedia: true (microsoft/amplifier-unified#3453).
  const older=settled('paged-media',3);
  const recent=settled('paged-recent',0,{finalText:Array(40).fill('A long recent answer line.').join('\n\n')});
  await journey('3432-earlier-page-annotated-media',{messages:recent.messages,turns:[recent.turn],
   media:[older.updates[1].id],
   extra:{linkedMediaAvailable:true,mediaRevision:1,messageWindow:{mode:'cursor',hasEarlier:true,before:'cursor-media'}},
   earlier:{items:older.messages}},async({page,pane,row,paint,mediaReads})=>{
   await expect(pane.locator('[data-interim-output]')).toHaveCount(0);
   await pane.hover();
   await pane.evaluate(element=>{element.scrollTop=0});await paint();
   await page.mouse.wheel(0,-200);
   await expect(row('paged-media-user')).toBeAttached();await paint();
   await pane.evaluate(element=>{element.scrollTop=0});await paint();
   const retained=pane.locator(`[data-interim-output="${older.updates[1].id}"]`);
   await expect(retained).toContainText('Only the first 20 media attachments are displayed.');
   await expect(pane.locator('[data-interim-output]')).toHaveCount(1);
   const foldedReads=[...new Set(mediaReads.filter(id=>id!==recent.final.id&&id!==older.final.id))];
   assert.deepEqual(foldedReads,[older.updates[1].id]);
  });
 }

 {
  // Repro A: older settled turns arrive while the reader is scrolled up.
  const older=[settled('older-one',3),settled('older-two',3)];
  const recent=[settled('recent-one',0,{finalText:Array(40).fill('A long recent answer line.').join('\n\n')})];
  // The page boundary also splits one turn: only its final answer is loaded.
  const split=settled('split',3),{response,...unannotated}=split.final;
  older.push(split);
  await journey('3433-earlier-page-folds-immediately',{messages:[unannotated,...recent.flatMap(turn=>turn.messages)],
   turns:[split.turn,...recent.map(turn=>turn.turn)],extra:{messageWindow:{mode:'cursor',hasEarlier:true,before:'cursor-one'}},
   earlier:{items:[...older[0].messages,...older[1].messages,split.request,...split.updates]}},async({page,pane,row,paint})=>{
   await pane.hover();
   await pane.evaluate(element=>{element.scrollTop=0});await paint();
   await page.mouse.wheel(0,-200);
   await expect(row('older-one-user')).toBeAttached();await paint();await page.waitForTimeout(300);
   const left=await remaining(pane);
   assert.ok(left>200,`reader must stay scrolled up, ${left}px remain`);
   await expect(pane.locator('.a-work-group.a-interim-collapsed')).toHaveCount(3);
   for(const turn of older)for(const update of turn.updates)await expect(row(update.id)).toHaveCount(0);
   for(const turn of older)await expect(row(turn.final.id)).toBeAttached();
  });
 }

 // Repro B and the deliberate-reading exceptions share one live turn.
 async function live(name,interact,check,options={}){
  const history=settled('history',0,{finalText:Array(20).fill('Earlier answer line.').join('\n\n')});
  await journey(name,{messages:history.messages,turns:[history.turn],artifacts:options.artifacts},async context=>{
   const {page,pane,row,publish,sends,session,paint}=context;
   const composer=page.getByRole('textbox',{name:'Message Amplifier'});
   await composer.fill('A live request.');await composer.press('Enter');
   await expect.poll(()=>sends.length).toBe(1);
   const input=sends[0].id,turn=settled('live',8,{inputId:input,...options});
   await expect(row('live-user')).toBeAttached();
   const request={...turn.request,inputId:input};
   const running={...turn.turn,anchorMessageId:request.id,phase:'running',endedAt:undefined};
   const before=history.messages;
   await publish({status:'working',messages:[...before,request],execution:{nodes:[],turns:[history.turn,running]}});
   const unannotated=turn.updates.map(({response,...message})=>message);
   for(let count=1;count<=unannotated.length;count++)await publish({messages:[...before,request,...unannotated.slice(0,count)]});
   await expect(row(turn.updates.at(-1).id)).toBeAttached();
   // Default send-scroll: the prompt's bottom edge is pinned to the top.
   await expect.poll(()=>pane.evaluate((element,id)=>
    element.querySelector(`[data-message-id="${id}"]`).getBoundingClientRect().bottom-element.getBoundingClientRect().top,request.id)).toBeLessThan(24);
   const prompt=await offset(pane,request.id),left=await remaining(pane);
   assert.ok(left>800,`the live reply must exceed a viewport below the pinned prompt, ${left}px remain`);
   const scope={...context,turn,request,prompt};
   await interact?.(scope);
   const complete=()=>publish({status:'idle',messages:[...before,request,...turn.updates,turn.final],
    execution:{nodes:[],turns:[history.turn,turn.turn]}});
   await complete();await paint();await page.waitForTimeout(200);
   await check({...scope,complete});
  });
 }
 const folded=async({pane,row,turn})=>{
  await expect(pane.locator('.a-work-group.a-interim-collapsed')).toHaveCount(1);
  for(const update of turn.updates)await expect(row(update.id)).toHaveCount(0);
  await expect(row(turn.final.id)).toBeAttached();
 };
 const unfolded=async({pane,row,turn})=>{
  await expect(pane.locator('.a-work-group.a-interim-collapsed')).toHaveCount(0);
  for(const update of turn.updates)await expect(row(update.id)).toBeVisible();
 };

 await live('3433-live-turn-folds-under-pinned-anchor',null,async scope=>{
  await folded(scope);
  const now=await offset(scope.pane,scope.request.id);
  report.measurements.pinnedPrompt={before:scope.prompt,after:now};
  // The prompt stays put, or moves down into view when the shorter transcript
  // can no longer hold it at the top. It is never scrolled past.
  assert.ok(now>=scope.prompt-1,`prompt moved from ${scope.prompt}px to ${now}px`);
  await expect(scope.row(scope.request.id)).toBeInViewport();
  await expect(scope.row(scope.turn.final.id)).toBeInViewport();
 });

 await live('3433-unrelated-focus-and-selection-do-not-defer',async({pane,request})=>{
  await pane.evaluate((element,id)=>{
   const text=element.querySelector(`[data-message-id="${id}"] .a-markdown p`);
   getSelection().selectAllChildren(text);
  },request.id);
 },folded);

 await live('3433-selection-inside-updates-defers',async({pane,turn,paint})=>{
  await pane.evaluate((element,id)=>getSelection().selectAllChildren(element.querySelector(`[data-message-id="${id}"] .a-markdown p`)),turn.updates[1].id);
  await paint();
 },async scope=>{
  await unfolded(scope);
  await scope.page.evaluate(()=>getSelection().removeAllRanges());
  await folded(scope);
 });

 await live('3433-focus-inside-updates-defers',async({row,turn,paint})=>{
  await row(turn.updates[0].id).getByRole('button',{name:'Copy message as Markdown'}).evaluate(button=>button.focus({preventScroll:true}));
  await paint();
 },async scope=>{
  await unfolded(scope);
  await scope.page.getByRole('textbox',{name:'Message Amplifier'}).focus();
  await folded(scope);
 });

 await live('3433-manual-reading-in-updates-defers',async({page,pane,row,turn,paint})=>{
  await pane.hover();await page.mouse.wheel(0,300);await paint();await page.waitForTimeout(200);
  await expect(row(turn.updates[1].id)).toBeInViewport();
 },async scope=>{
  await unfolded(scope);
  await scope.page.getByRole('button',{name:'End & follow',exact:true}).click();
  await folded(scope);
 });

 await live('3433-reading-older-history-folds-without-moving',async scope=>{
  const {page,pane,paint}=scope;
  await pane.evaluate(element=>{element.scrollTop=0});await pane.hover();await page.mouse.wheel(0,40);
  await paint();await page.waitForTimeout(300);
  scope.reading=await offset(pane,'history-user');
 },async scope=>{
  await folded(scope);
  const now=await offset(scope.pane,'history-user');
  assert.ok(Math.abs(now-scope.reading)<1.5,`reading position moved from ${scope.reading}px to ${now}px`);
 });

 // The updates are above the viewport and less than their height remains below:
 // removing them clamps the scroll offset before the next frame.
 await live('3433-reading-below-updates-folds-without-moving',async scope=>{
  const {page,pane,row,publish,session,paint,turn}=scope;
  const {response,...streamed}=turn.final;
  await publish({messages:[...session.messages,streamed]});
  await pane.hover();await pane.evaluate(element=>{element.scrollTop=element.scrollHeight});await paint();
  await page.mouse.wheel(0,-300);await paint();await page.waitForTimeout(300);
  for(const update of turn.updates)await expect(row(update.id)).not.toBeInViewport();
  const left=await remaining(pane);assert.ok(left>200&&left<600,`${left}px remain`);
  scope.reading=await offset(pane,turn.final.id);
 },async scope=>{
  await folded(scope);
  const now=await offset(scope.pane,scope.turn.final.id);
  report.measurements.readingBelow={before:scope.reading,after:now};
  assert.ok(Math.abs(now-scope.reading)<1.5,`reading position moved from ${scope.reading}px to ${now}px`);
 },{finalText:Array(40).fill('A long streamed answer line.').join('\n\n')});

 // A saved artifact renders beside the last update, after its message.
 await live('3433-focus-on-last-update-artifact-defers',async({page,turn,paint})=>{
  const card=page.locator('[data-artifact-id="live-note"]');
  await card.getByRole('button',{name:'Open Saved note in canvas'}).evaluate(button=>button.focus({preventScroll:true}));
  await paint();
 },async scope=>{
  await unfolded(scope);
  await expect(scope.page.getByRole('button',{name:'Open Saved note in canvas'})).toBeFocused();
  await scope.page.getByRole('textbox',{name:'Message Amplifier'}).focus();
  await folded(scope);
 },{artifacts:[{id:'live-note',sessionId:'spacing-chat',workspaceId:'project',messageId:'live-update-7',kind:'markdown',title:'Saved note',revision:1}]});

 {
  const turn=settled('toggle',3);
  await journey('3433-setting-and-manual-disclosure-still-apply',{messages:turn.messages,turns:[turn.turn]},async({pane,row,publish})=>{
   const trigger=pane.locator('.a-work-group button.a-execution-turn-line').first();
   await expect(row(turn.updates[0].id)).toHaveCount(0);
   await trigger.click();await expect(row(turn.updates[0].id)).toBeVisible();
   await trigger.click();await expect(row(turn.updates[0].id)).toHaveCount(0);
   await publish({},{preferences:{collapseInterimReplies:false}});
   await expect(row(turn.updates[0].id)).toBeVisible();
   await expect(pane.locator('.a-interim-collapsed')).toHaveCount(0);
   await publish({},{preferences:{collapseInterimReplies:true}});
   await expect(row(turn.updates[0].id)).toHaveCount(0);
   await expect(pane.locator('.a-interim-collapsed')).toHaveCount(1);
  });
 }
}finally{
 await browser?.close();
 await new Promise(resolve=>server?server.httpServer.close(resolve):resolve());
 const failed=report.cases.filter(entry=>entry.status!=='passed');
 report.summary={pass:report.cases.length-failed.length,fail:failed.length};
 await writeFile(`${output}/report.json`,JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify(report.summary));
 if(failed.length||!report.cases.length)process.exitCode=1;
}
