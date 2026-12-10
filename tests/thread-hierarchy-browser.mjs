// Full production main, maintained synthetic HTTP/SSE adapter, real Chromium input.
// No installed host, private conversation, provider, or release qualification.
import './composer-test-helpers.mjs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {createServer as createHttpServer} from 'node:http';
import {createServer} from 'vite';
import {chromium,expect as baseExpect} from '@playwright/test';
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const visualOnly=process.argv.includes('--visual-only');
const evidenceRoot=join(root,'.test-evidence/threads');
await mkdir(evidenceRoot,{recursive:true});
const evidence=await mkdtemp(join(evidenceRoot,'run-'));
// Playwright's disposable profile and downloads stay with this owned fixture.
process.env.TMPDIR=join(evidence,'browser-temp');await mkdir(process.env.TMPDIR);
const expect=baseExpect.configure({timeout:6000});
const draft='Keep this unfinished parent draft.';
const capturedAt=1700000000;
const longWorkspace='/home/example/projects/workspaces/managed-checkouts/01234567-89ab-cdef-0123-456789abcdef/workspaces/customer-research/quarterly-planning/approved-project-materials/reference-documents/working-documents/review-notes';
const longRevision='8b7e6d5c4a39281706f5e4d3c2b1a09876543210fedcba9876543210abcdef12';
const readOnlyReason='This worker is controlled by its parent. Open it to inspect saved messages; sending remains unavailable.';
const attachment={id:'a'.repeat(32),name:'parent-notes.txt',mime:'text/plain',size:29};
const metadata=(parentId,counts={total:0,working:0,attention:0})=>({role:parentId?'subordinate':'primary',origin:parentId?'delegate':'human',parentId,rootId:parentId?'parent':null,override:null,revision:7,counts});
const child=(id,title,parentId='parent',counts)=>({id,title,sessionKind:'root',workspace:'/fixture',workspaceId:'project',status:'idle',thread:metadata(parentId,counts),historyManaged:true,historyLoaded:true,messages:[],workers:[]});
const children=()=>[
 child('child-a','Child A','parent',{total:1,working:0,attention:1}),
 child('child-b','Child B'),
 {...child('worker','Worker thread'),sessionKind:'worker',status:'working',historyReadOnly:true,thread:{...metadata('parent'),readOnlyReason}},
];
const configurationCatalog={configurationRevision:0,nextMessageRevision:0,pinned:true,effective:{instance:'fixture',model:'fixture-model'},providers:[{id:'fixture',sharedCatalogKey:'fixture-models',info:{display_name:'Fixture',defaults:{model:'fixture-model'}}}]};
const canvas={id:'saved-canvas',sessionId:'parent',workspaceId:'project',kind:'markdown',title:'Parent Canvas',open:true,content:'# Saved Canvas canary\n\nRetain this exact selected version.',revision:2,selectedVersion:2,view:{}};
function seed({focus=true,canvasOpen=true,unknownOrigin=false,cachedChild=false,attentionFixture=false}={}){
 const parent={...child('parent','Parent',null,{total:4,working:1,attention:1}),savedDraft:draft,draftAttachments:[attachment],messages:Array.from({length:60},(_,i)=>({id:'parent-'+i,role:i%3===0?'user':'assistant',text:'Parent message '+i,createdAt:1000+i})),execution:{nodes:[],turns:[]}};
 if(unknownOrigin)parent.thread={...parent.thread,origin:'unknown'};
 if(attentionFixture)parent.thread.counts={total:57,working:0,attention:1};
 return {revision:1,settings:{workspace:'/fixture',focusOnMyChats:focus,suggestedMessages:false},runtime:{available:true},view:{setupJourney:'done',workSurface:'chat',navPinned:false,navExpanded:false,draft,canvasWidth:500,canvasDraft:{library:false}},
  sessions:[parent,...(cachedChild?[{...child('child-b','Child B'),savedDraft:'Cached child draft.',messages:[{id:'cached-child-message',role:'assistant',text:'Cached child message must not replace Parent on refusal.'}]}]:[])],selectedSessionId:'parent',selectedWorkspaceId:'project',workspaces:[{id:'project',name:'Fixture',path:'/fixture',available:true}],
  canvas:{...canvas,open:canvasOpen},canvasArtifacts:[{...canvas,tabOpen:true}],canvasWorkspace:{views:[{viewId:'primary',resourceId:canvas.id,resourceRevision:'canvas-revision-2',generation:1,renderer:'builtin.canvas.markdown',available:true,choices:[{id:'builtin.canvas.markdown',label:'Markdown'}],selectedVersion:2,latestVersion:2,runningVersion:2,versions:[{version:2}],view:{}}]},
  runtimeControl:{parent:{'configuration.catalog':configurationCatalog}},modelCatalogs:{'fixture-models':{phase:'ready',modelsSupported:true,models:[{id:'fixture-model',name:'Fixture model'}]}}};
}
const sourcePaths=['src/main.jsx','src/api.js','src/chat-pages.jsx','src/workspace-chat-choices.jsx','src/thread-hierarchy.jsx','src/thread-preview.js','src/thread-hierarchy.css','src/panel-layout.jsx','src/work-shell.jsx','tests/thread-hierarchy-browser.mjs'];
const hashes=async()=>Object.fromEntries(await Promise.all(sourcePaths.map(async path=>[path,createHash('sha256').update(await readFile(join(root,path))).digest('hex')])));
const report={scope:'Mounted full src/main.jsx with synthetic HTTP/SSE. No live host, history, model calls, or publication.',selection:visualOnly?'long-workspace visual regression only':'all cases',evidence,startedAt:new Date().toISOString(),sourceBefore:await hashes(),cases:[],screenshots:{},offOrigin:[],cleanup:{}};
let vite,http,browser,page,fixture,origin;
const panel=()=>page.locator('[data-part="thread-hierarchy"]');
const trigger=()=>page.locator('[data-part="header"]').getByRole('button',{name:`Sub-threads of Parent (${fixture.state.sessions.find(row=>row.id==='parent').thread.counts.total})`,exact:true});
const attentionTrigger=()=>page.locator('[data-part="header"]').getByRole('button',{name:'1 sub-threads need you in Parent',exact:true});
const composer=()=>page.getByRole('textbox',{name:'Message Amplifier',exact:true});
const row=title=>panel().getByRole('button',{name:new RegExp('^'+title+' /fixture')});
const transcript=()=>panel().locator('.a-thread-transcript');
const frames=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
async function capture(name){const path=join(evidence,name+'.png');const bytes=await page.screenshot({path,animations:'disabled'});report.screenshots[name]={path,sha256:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length};return path}
function publicPreview(row,before){
 return {source:{id:row.id,title:row.title,workspace:row.workspace,workspaceLabel:row.workspaceLabel,workspaceName:row.workspaceName,status:row.status,thread:row.thread},capturedAt,page:{items:before?[{id:row.id+'-older',role:'user',text:'Earlier saved '+row.title}]:[{id:row.id+'-user',role:'user',text:'Saved user message '+row.title},{id:row.id+'-assistant',role:'assistant',text:'Saved assistant response '+row.title}],hasEarlier:!before,before:before?null:'earlier-'+row.id,revision:'saved-'+row.id+'-1'}};
}
async function newPage(options={}){
 fixture={state:seed(options),rows:children(),branches:{'child-a':[child('grandchild','Needle grandchild','child-a')]},parentRows:Array.from({length:51},(_,i)=>{const row=child('chooser-'+i,'Parent choice '+i,i===50?'another-root':null);if(i===50)row.thread.rootId='another-root';return row}),directoryRevision:'directory-1',reads:[],actions:[],errors:[],unknown:[],held:[],holdList:false,holdPreview:null,holdDisplay:false,holdOpen:false,openMode:null,listFailure:0,previewFailure:0,previewMode:null,rejectDisplay:false,rejectParent:false,allowOpen:false,expectedOpen:'child-b',allowDisplay:false};
 if(options.attentionFixture){
  fixture.rows=[...Array.from({length:55},(_,i)=>child('generic-'+i,'Generic sibling '+i)),child('late-ancestor','Late approval branch','parent',{total:1,working:0,attention:1})];
  fixture.branches={'late-ancestor':[{...child('approval-child','Approval grandchild','late-ancestor'),approvals:[{id:'synthetic-approval',status:'pending'}],activity:{label:'Needs approval'}}]};
 }
 const f=fixture,baseShell=createShellHttpFixture(()=>f.state),historyScope='synthetic-thread-history';
 f.shell={
  state(){const value=baseShell.state();return {...value,client:{...value.client,historyScope}}},
  response(request){const value=baseShell.response(request);return value&&new URL(request.url()).pathname==='/api/clients/attach'?{...value,historyScope}:value},
 };
 page=await browser.newPage({viewport:{width:options.width||1440,height:options.height||900},colorScheme:options.scheme||'light',reducedMotion:'reduce'});page.setDefaultTimeout(7000);
 page.on('pageerror',error=>f.errors.push(error.stack||error.message));
 await page.addInitScript(installFixtureEvents);
 await page.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url()),path=url.pathname;
  if(url.origin!==origin){report.offOrigin.push(url.href);return route.abort('blockedbyclient')}
  if(!path.startsWith('/api/'))return route.continue();
  try{
   const adapted=f.shell.response(request);if(adapted!==undefined)return await route.fulfill({json:adapted});
   if(path==='/api/state')return await route.fulfill({json:f.shell.state()});
   if(path==='/api/actions'&&request.method()==='GET')return await route.fulfill({json:[]});
   if(path==='/api/sessions'){
    assert.equal(request.method(),'GET');const q=Object.fromEntries(url.searchParams);delete q.clientId;f.reads.push({path,query:q});
    assert.deepEqual(q,{workspace:'/fixture',kind:'root',offset:q.offset,limit:'50'});assert.ok(['0','50'].includes(q.offset));
    const offset=Number(q.offset),items=f.parentRows.slice(offset,offset+50);
    return await route.fulfill({json:{items,offset,total:f.parentRows.length,nextOffset:offset+items.length<f.parentRows.length?offset+items.length:null}});
   }
   if(path==='/api/threads'){
    assert.equal(request.method(),'GET');const q=Object.fromEntries(url.searchParams);delete q.clientId;
    f.reads.push({path,query:q});assert.equal(q.sessionId,'parent');assert.equal(q.limit,'50');assert.ok(['all','attention'].includes(q.status));assert.ok(q.parentId==='parent'||Object.hasOwn(f.branches,q.parentId));
    if(f.holdList&&Number(q.offset)>0){let release;const gate=new Promise(resolve=>{release=resolve});f.held.push({kind:'list',release});await gate}
    if(f.listFailure-->0)return await route.fulfill({status:503,json:{error:'Synthetic thread list temporarily unavailable.'}});
    if(Number(q.offset)>0&&q.directoryRevision!==f.directoryRevision)return await route.fulfill({status:409,json:{error:'Synthetic directory changed.'}});
    let items=q.parentId==='parent'?f.rows:f.branches[q.parentId];
    if(q.query)items=items.filter(item=>item.title.toLowerCase().includes(q.query.toLowerCase())||item.id==='child-a'&&'needle grandchild'.includes(q.query.toLowerCase()));
    // This synthetic host applies the authoritative ancestor/status predicate
    // before slicing. The client must request that predicate, never filter page 1.
    if(q.status==='attention')items=items.filter(item=>item.approvals?.length||item.thread.counts.attention>0);
    const offset=Number(q.offset),total=items.length;items=items.slice(offset,offset+50);
    return await route.fulfill({json:{sessionId:'parent',parentId:q.parentId,scope:{sessionId:'parent',parentId:q.parentId,query:q.query,status:q.status,focusOnMyChats:true},directoryRevision:f.directoryRevision,offset,limit:50,items,total,nextOffset:offset+items.length<total?offset+items.length:null}});
   }
   if(path==='/api/thread-preview'){
    assert.equal(request.method(),'GET');const q=Object.fromEntries(url.searchParams);delete q.clientId;f.reads.push({path,query:q});assert.equal(q.parentId,'parent');
    const source=[...f.rows,...Object.values(f.branches).flat()].find(item=>item.id===q.sessionId);assert.ok(source);
    if(f.previewFailure-->0)return await route.fulfill({status:503,json:{error:'Synthetic preview temporarily unavailable.'}});
    if([403,404].includes(f.previewMode))return await route.fulfill({status:f.previewMode,json:{error:'Synthetic child relationship is no longer accessible.'}});
    const snapshot=publicPreview(source,q.before);
    if(f.previewRevision)snapshot.page.revision=f.previewRevision;
    if(f.previewMode==='changed-child')snapshot.source={...snapshot.source,id:'different-child'};
    if(f.previewMode==='bounded-page'){
     snapshot.page.items=Array.from({length:20},(_,i)=>({id:source.id+'-bounded-'+i,role:i%2?'assistant':'user',text:i===19?'x'.repeat(16000):'Bounded saved message '+i,...(i===19?{textTruncated:true}:{})}));
    }
    if(f.previewMode==='too-many-messages')snapshot.page.items=Array.from({length:21},(_,i)=>({id:'oversize-'+i,role:'assistant',text:'Must not replace bounded snapshot'}));
    if(f.previewMode==='oversize-text')snapshot.page.items[1].text='x'.repeat(16001);
    if(f.previewMode==='passive'){
     snapshot.page.items[1].text='[External link](https://preview.invalid/external)\n\n[Local file](/fixture/notes.txt)\n\n[Canvas link](amplifier-canvas://artifact/other)\n\n![Remote diagram](https://preview.invalid/image.png)\n\n![Private media](/api/outputs/media?fileId=hidden)\n\n<video src="/api/outputs/media?fileId=video" controls></video>';
     snapshot.page.items[1].textTruncated=true;
     // Deliberately untrusted extra reference: even if received, the preview
     // must never offer its separate full-body read surface.
     snapshot.page.items[1].textDetail={sessionId:source.id,part:'messages',id:source.id+'-assistant',field:'text',digest:'synthetic-body',length:4000};
    }
    const reply=()=>route.fulfill({json:snapshot});
    if(f.holdPreview===source.id){let release;const gate=new Promise(resolve=>{release=resolve});f.held.push({kind:'preview',id:source.id,release});await gate}
    return await reply();
   }
   if(path==='/api/actions'&&request.method()==='POST'){
    const envelope=request.postDataJSON(),body=envelope.action==='shell.command'?envelope.args:envelope;f.actions.push(body);
    if(body.action==='view.update')f.state={...f.state,revision:f.state.revision+1,view:{...f.state.view,...body.args.patch}};
    else if(body.action==='runtime.control'){assert.equal(body.args.operation,'configuration.catalog');return await route.fulfill({json:{accepted:true,result:configurationCatalog,state:f.shell.state()}})}
    else if(body.action==='session.threadDisplay'){
     assert.ok(f.allowDisplay,'Browsing must not change display automatically');assert.deepEqual(Object.keys(body.args).sort(),body.args.mode==='subordinate'?['expectedRevision','id','mode','parentId']:['expectedRevision','id','mode']);
     const target=[...f.rows,...f.state.sessions].find(item=>item.id===body.args.id);assert.ok(target);assert.equal(body.args.expectedRevision,target.thread.revision);
     if(f.holdDisplay){let release;const gate=new Promise(resolve=>{release=resolve});f.held.push({kind:'display',release});await gate}
     if(f.rejectDisplay)return await route.fulfill({json:{accepted:false,error:'Synthetic stale display revision. Review current display.'}});
     if(body.args.mode==='subordinate'){
      if(f.rejectParent)return await route.fulfill({json:{accepted:false,error:'Synthetic chosen parent is no longer valid. Refresh parent chats.'}});
      assert.ok([...f.parentRows,...f.state.sessions].some(row=>row.id===body.args.parentId),'Only an explicitly listed parent may be chosen');
     }
     const chosen=[...f.parentRows,...f.state.sessions].find(row=>row.id===body.args.parentId);
     target.thread={...target.thread,role:body.args.mode==='primary'?'primary':'subordinate',override:body.args.mode==='auto'?null:body.args.mode,revision:target.thread.revision+1,...(chosen?{parentId:chosen.id,rootId:chosen.thread.rootId||chosen.id}:{})};
     if(f.state.sessions.includes(target))f.state.revision++;
     return await route.fulfill({json:{accepted:true,result:{thread:target.thread},...(f.state.sessions.includes(target)?{state:f.shell.state()}:{})}});
    }else if(body.action==='session.select'){
     assert.ok(f.allowOpen,'Only explicit Open chat may select a child');assert.equal(body.args.id,f.expectedOpen);
     if(f.holdOpen){let release;const gate=new Promise(resolve=>{release=resolve});f.held.push({kind:'open',release});await gate}
     if(f.openMode==='refused')return await route.fulfill({status:409,json:{accepted:false,error:'Synthetic child cannot be opened right now.'}});
     if(f.openMode==='unknown')return await route.abort('failed');
     const selected=f.rows.find(item=>item.id===body.args.id);
     if(selected.sessionKind==='worker')Object.assign(selected,{historyReadOnlyReason:readOnlyReason,status:'idle',messages:publicPreview(selected).page.items});
     f.state={...f.state,revision:f.state.revision+1,selectedSessionId:selected.id,sessions:[...f.state.sessions.filter(row=>row.id!==selected.id),selected],view:{...f.state.view,draft:''},canvas:{...f.state.canvas,open:false}};
    }else if(body.action==='session.inspect'&&options.unknownOrigin){
     assert.equal(body.args.id,'parent');return await route.fulfill({json:{accepted:true,result:{executionDirectory:'/fixture'}}});
    }else if(body.action==='capacity.read'&&options.unknownOrigin){
     assert.deepEqual(body.args,{sessionId:'parent',limit:1});return await route.fulfill({json:{accepted:true,result:{observedAt:1000,usage:{sessionId:'parent',calls:0,metrics:{},providers:[]}}}});
    }else if(!['shell.report','appearance.client.report','theme.list','configuration.defaults','providers.list','externalAgents.list','computers.list','canvas.views.status','canvas.views.command','attention.read'].includes(body.action)){
     f.unknown.push({path,action:body.action});return await route.fulfill({status:403,json:{accepted:false,error:'Outside synthetic fixture scope'}});
    }
    return await route.fulfill({json:{accepted:true,operationId:body.id,result:body.action==='computers.list'?{sessionId:f.state.selectedSessionId,devices:[]}:{},state:f.shell.state()}});
   }
   if(path==='/api/outputs/media')return await route.fulfill({json:{items:[],overflow:false,mediaRevision:0}});
   if(path==='/api/view')return await route.fulfill({json:{accepted:true}});
   f.unknown.push({path,method:request.method()});return await route.fulfill({json:{ok:true}});
  }catch(error){f.errors.push(error.stack||String(error));await route.abort('failed').catch(()=>{})}
 });
 await page.goto(origin);await expect(composer()).toHaveText(draft);await expect(page.locator('[data-part="session-heading"]')).toHaveText('Parent');
 await expect(page.getByText(attachment.name,{exact:true})).toBeVisible();await frames();
 // Begin observing passive browsing after ordinary boot/current-chat reads settle.
 f.baselineActions=f.actions.length;
 return f;
}
async function openPanel(){await trigger().focus();await page.keyboard.press('Enter');await expect(panel()).toBeVisible();await expect(panel().getByRole('button',{name:'Close sub-threads',exact:true})).toBeFocused()}
async function select(title){await row(title).click();await expect(transcript().locator('[data-preview-message-id]')).toHaveCount(2)}
async function openParentPicker(){
 await page.locator('[data-part="header"]').getByRole('button',{name:'Chat',exact:true}).click();
 await page.getByRole('button',{name:'Chat info',exact:true}).click();
 const display=page.locator('.a-chat-info section[aria-label="Chat display"]');
 await display.getByRole('button',{name:'Place under a chat…',exact:true}).click();
 await expect(display.getByRole('combobox',{name:'Parent chat',exact:true})).toBeEnabled();return display;
}
const displayCalls=()=>fixture.actions.filter(row=>row.action==='session.threadDisplay');
async function preserved(before,{scroll=true,allowedActions=[]}={}){
 const now=await retained();assert.equal(now.selectedSessionId,'parent');assert.equal(now.draft,draft);assert.deepEqual(now.attachments,[attachment]);assert.deepEqual(now.canvas,before.canvas);assert.deepEqual(now.canvasWorkspace,before.canvasWorkspace);assert.deepEqual(now.messages,before.messages);
 if(scroll)assert.ok(Math.abs(now.scrollTop-before.scrollTop)<=1,`Parent scroll moved: ${before.scrollTop} -> ${now.scrollTop}`);
 await expect(composer()).toHaveText(draft);
 const changes=fixture.actions.slice(fixture.baselineActions).filter(body=>!allowedActions.includes(body.action)&&/^(session\.|conversation\.|attention\.read|attachment\.|ownership\.)/.test(body.action));assert.deepEqual(changes,[],'Preview/filter/close cannot select/read/take ownership/change attachments');
}
async function retained(){return page.evaluate(()=>{const s=window.amplifier.getState(),parent=s.sessions.find(row=>row.id==='parent');return {selectedSessionId:s.selectedSessionId,draft:s.view.draft,attachments:parent.draftAttachments,canvas:s.canvas,canvasWorkspace:s.canvasWorkspace,messages:parent.messages,scrollTop:document.querySelector('.a-messages').scrollTop}})}
async function focusGeometry(locator){return locator.evaluate(node=>{const r=node.getBoundingClientRect(),style=getComputedStyle(node),inset=parseFloat(style.outlineWidth)+parseFloat(style.outlineOffset),clips=[];for(let p=node.parentElement;p;p=p.parentElement){const s=getComputedStyle(p),b=p.getBoundingClientRect();if(/hidden|clip|auto|scroll/.test(s.overflowX)&&((r.left-inset)<b.left||(r.right+inset)>b.right))clips.push(p.className);if(/hidden|clip|auto|scroll/.test(s.overflowY)&&((r.top-inset)<b.top||(r.bottom+inset)>b.bottom))clips.push(p.className)}return {focusVisible:node.matches(':focus-visible'),outline:style.outlineStyle,hit:node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),clips}})}
async function rowGeometry(locator){
 return locator.evaluate(node=>{
  const box=element=>{const b=element.getBoundingClientRect();return {left:b.left,right:b.right,top:b.top,bottom:b.bottom,width:b.width,height:b.height}};
  const text=element=>{const range=document.createRange();range.selectNodeContents(element);const rects=[...range.getClientRects()].filter(r=>r.width&&r.height),style=getComputedStyle(element);return {...box(element),lineCount:new Set(rects.map(r=>Math.round(r.top))).size,rects:rects.map(r=>({left:r.left,right:r.right,top:r.top,bottom:r.bottom})),overflow:element.scrollWidth>element.clientWidth+1,lineClamp:style.webkitLineClamp,textOverflow:style.textOverflow}};
  // Stop at the hierarchy: the outer shell also contains intentional off-canvas
  // navigation. The document and the visible panel must still fit the viewport.
  const overflowingAncestors=[];for(let p=node;p;p=p.parentElement){if(p.scrollWidth>p.clientWidth+1)overflowingAncestors.push(p.className||p.tagName);if(p.matches('[data-part="thread-hierarchy"]'))break}
  return {button:box(node),row:box(node.closest('.a-thread-row')),panel:box(node.closest('[data-part="thread-hierarchy"]')),title:text(node.querySelector('strong')),secondary:text(node.querySelector('small')),overflowingAncestors,viewport:{width:innerWidth,height:innerHeight,documentOverflow:document.documentElement.scrollWidth>innerWidth+1}};
 });
}
function assertReadableRow(geometry){
 const {button,row,title,secondary,overflowingAncestors}=geometry;
 assert.ok(title.width>=160||title.width>=row.width*.8,`Title lost useful width: ${JSON.stringify(geometry)}`);
 assert.ok(title.width>=button.width*.8,'Title must occupy the row content width, not compete with the workspace path');
 assert.equal(title.lineCount,1,'Worker child must remain on one line');
 assert.ok(secondary.top>=title.bottom,'Workspace/status must start below the title');
 assert.ok(secondary.lineCount>=2&&secondary.lineCount<=12,'The long path must wrap into a bounded readable block');
 for(const item of [title,secondary]){
  assert.equal(item.overflow,false);assert.ok(!item.lineClamp||item.lineClamp==='none');assert.notEqual(item.textOverflow,'ellipsis');
  assert.ok(item.rects.every(r=>r.left>=item.left-1&&r.right<=item.right+1&&r.top>=item.top-1&&r.bottom<=item.bottom+1),'All text must fit inside its block without clipping');
 }
 assert.ok(secondary.bottom<=button.bottom&&button.right<=row.right+1);
 assert.deepEqual(overflowingAncestors,[],'The row and its hierarchy ancestors must not overflow horizontally');
 assert.equal(geometry.viewport.documentOverflow,false);
 assert.ok(geometry.panel.left>=-1&&geometry.panel.right<=geometry.viewport.width+1);
}
async function run(name,body,options){
 if(visualOnly&&!name.startsWith('long-workspace-'))return;
 const record={name,passed:false};report.cases.push(record);console.log('CASE '+name);
 try{await newPage(options);await body(record);assert.deepEqual(fixture.errors,[]);assert.deepEqual(fixture.unknown,[]);record.passed=true;console.log('PASS '+name)}
 catch(error){record.failure=error.stack||String(error);console.error('FAIL '+name+'\n'+record.failure);if(page)record.screenshot=await capture(name+'-failure').catch(()=>null)}
 finally{if(fixture){record.reads=fixture.reads;record.actions=fixture.actions;record.errors=fixture.errors;record.unknown=fixture.unknown;for(const held of fixture.held)held.release()}await page?.close();page=null}
}
try{
 // Vite 6 treats configured port:0 as its default development port. Mount its
 // supported middleware onto an owned Node listener to actually bind OS port 0.
 // Middleware mode otherwise creates a separate development WebSocket on 24678,
 // even with hmr:false. Reuse this listener and disable all filesystem watching.
 http=createHttpServer();
 vite=await createServer({configFile:false,root,cacheDir:join(evidence,'vite-cache'),server:{host:'127.0.0.1',middlewareMode:true,hmr:{server:http},watch:null},optimizeDeps:{include:['react','react-dom/client','react/jsx-dev-runtime']}});
 http.on('request',vite.middlewares);await new Promise((resolve,reject)=>{http.once('error',reject);http.listen(0,'127.0.0.1',resolve)});
 origin='http://127.0.0.1:'+http.address().port;
 report.origin=origin;browser=await chromium.launch({headless:true,...(process.env.UNIFIED_BROWSER_SINGLE_PROCESS?{args:['--no-zygote','--single-process','--disable-gpu']}:{})});
 await run('passive-hierarchy-filter-and-paging',async record=>{
  await expect(page.getByText('Saved Canvas canary',{exact:true})).toBeVisible();
  await page.locator('.a-messages').evaluate(el=>{el.scrollTop=250;el.dispatchEvent(new Event('scroll'))});await frames();const before=await retained();
  assert.deepEqual(fixture.reads,[]);await openPanel();await expect(row('Child A')).toBeVisible();
  assert.deepEqual(fixture.reads,[{path:'/api/threads',query:{sessionId:'parent',parentId:'parent',query:'',status:'all',offset:'0',limit:'50'}}]);
  const paneBox=await panel().boundingBox(),chatBox=await page.locator('.a-conversation').boundingBox();assert.ok(paneBox.x>=chatBox.x+chatBox.width-1,'Thread pane must be right of the parent');
  await panel().getByRole('button',{name:'Expand Child A',exact:true}).click();await expect(row('Needle grandchild')).toBeVisible();
  assert.deepEqual(fixture.reads.at(-1).query,{sessionId:'parent',parentId:'child-a',query:'',status:'all',offset:'0',limit:'50'});
  await select('Needle grandchild');await expect(panel().getByLabel('Thread ancestry')).toHaveText('Parent › Child A › Needle grandchild');
  await expect(transcript().locator('.ProseMirror')).toHaveCount(0);await expect(transcript().getByRole('button',{name:/Send|Take over|Assign|Reply/})).toHaveCount(0);
  await transcript().getByRole('button',{name:'Load earlier messages',exact:true}).click();await expect(transcript().locator('[data-preview-message-id]')).toHaveCount(3);
  assert.deepEqual(fixture.reads.at(-1),{path:'/api/thread-preview',query:{sessionId:'grandchild',parentId:'parent',before:'earlier-grandchild'}});
  await panel().getByRole('searchbox',{name:'Find sub-threads'}).fill('needle');await expect(row('Child B')).toHaveCount(0);await expect(row('Child A')).toBeVisible();
  await panel().getByRole('button',{name:'Expand Child A',exact:true}).click();await expect(row('Needle grandchild')).toBeVisible();
  assert.ok(fixture.reads.some(read=>read.query.parentId==='child-a'&&read.query.query==='needle'));
  record.screenshot=await capture('desktop-nested-filter');await preserved(before);
  await page.keyboard.press('Escape');await expect(panel()).toHaveCount(0);await expect(page.getByText('Saved Canvas canary',{exact:true})).toBeVisible();await preserved(before);
 });
 await run('directory-pagination-and-stale-recovery',async record=>{
  // The directory can grow before the next parent summary publication. Paging
  // uses the read's own scoped revision, not the older count in the header.
  fixture.rows.push(...Array.from({length:50},(_,i)=>child('extra-'+i,'Extra '+i)));
  const before=await retained();await openPanel();await expect(panel().locator('.a-thread-select')).toHaveCount(50);
  await panel().getByRole('button',{name:'More threads',exact:true}).click();await expect(panel().locator('.a-thread-select')).toHaveCount(3);
  assert.deepEqual(fixture.reads.at(-1).query,{sessionId:'parent',parentId:'parent',query:'',status:'all',offset:'50',limit:'50',directoryRevision:'directory-1'});
  await panel().getByRole('button',{name:'Previous threads',exact:true}).click();await expect(panel().locator('.a-thread-select')).toHaveCount(50);
  fixture.directoryRevision='directory-2';await panel().getByRole('button',{name:'More threads',exact:true}).click();
  await expect(panel().getByRole('alert')).toContainText('The hierarchy changed');await expect(panel().locator('.a-thread-select')).toHaveCount(0);
  const attempts=fixture.reads.length;await frames();assert.equal(fixture.reads.length,attempts,'A stale directory must not silently restart reads');
  await panel().getByRole('button',{name:'Retry list',exact:true}).click();await expect(panel().locator('.a-thread-select')).toHaveCount(50);await expect(panel().getByRole('alert')).toHaveCount(0);
  assert.equal(fixture.reads.at(-1).query.offset,'0');assert.equal(fixture.reads.at(-1).query.directoryRevision,undefined);
  await panel().getByRole('button',{name:'More threads',exact:true}).click();await expect(panel().locator('.a-thread-select')).toHaveCount(3);
  assert.equal(fixture.reads.at(-1).query.directoryRevision,'directory-2');await preserved(before);record.screenshot=await capture('directory-page-recovered');
 });
 await run('final-page-keeps-keyboard-focus-tab-and-escape',async record=>{
  fixture.rows.push(...Array.from({length:50},(_,i)=>child('extra-'+i,'Extra '+i)));
  const before=await retained();await openPanel();await select('Child B');
  const more=panel().getByRole('button',{name:'More threads',exact:true});
  await more.scrollIntoViewIfNeeded();await more.focus();await page.keyboard.press('Enter');await expect(panel().locator('.a-thread-select')).toHaveCount(3);
  await expect(more).toBeFocused();await expect(more).toHaveAttribute('aria-disabled','true');assert.equal(await more.evaluate(node=>node.disabled),false);
  record.finalPageFocus=await focusGeometry(more);assert.ok(record.finalPageFocus.focusVisible&&record.finalPageFocus.hit);assert.notEqual(record.finalPageFocus.outline,'none');assert.deepEqual(record.finalPageFocus.clips,[]);
  const reads=fixture.reads.length;await page.keyboard.press('Enter');await frames();assert.equal(fixture.reads.length,reads,'Aria-disabled More cannot request another page');await expect(more).toBeFocused();
  record.screenshot=await capture('final-page-more-keyboard-focus');
  await page.keyboard.press('Tab');await expect(transcript().getByRole('button',{name:'Refresh preview',exact:true})).toBeFocused();
  await page.keyboard.press('Shift+Tab');await expect(more).toBeFocused();await page.keyboard.press('Escape');
  await expect(panel()).toHaveCount(0);await expect(trigger()).toBeFocused();await preserved(before);
 });
 await run('removed-page-control-focuses-retry-with-next-tab',async record=>{
  fixture.rows.push(...Array.from({length:50},(_,i)=>child('extra-'+i,'Extra '+i)));
  const before=await retained();await openPanel();await select('Child B');fixture.directoryRevision='directory-2';
  const more=panel().getByRole('button',{name:'More threads',exact:true});await more.scrollIntoViewIfNeeded();await more.focus();await page.keyboard.press('Enter');
  const retry=panel().getByRole('button',{name:'Retry list',exact:true});
  await expect(panel().getByRole('alert')).toContainText('The hierarchy changed');await expect(more).toHaveCount(0);await expect(retry).toBeFocused();
  record.retryFocus=await focusGeometry(retry);assert.ok(record.retryFocus.focusVisible&&record.retryFocus.hit);assert.notEqual(record.retryFocus.outline,'none');assert.deepEqual(record.retryFocus.clips,[]);
  record.screenshot=await capture('removed-page-control-retry-focus');
  await page.keyboard.press('Tab');await expect(transcript().getByRole('button',{name:'Refresh preview',exact:true})).toBeFocused();
  await page.keyboard.press('Shift+Tab');await expect(retry).toBeFocused();await page.keyboard.press('Escape');await expect(panel()).toHaveCount(0);await expect(trigger()).toBeFocused();await preserved(before);
 });
 await run('delayed-page-error-respects-newer-focus-and-input',async record=>{
  fixture.rows.push(...Array.from({length:50},(_,i)=>child('extra-'+i,'Extra '+i)));
  const before=await retained();record.destinations=[];
  for(const target of ['filter','composer']){
   await openPanel();await expect(panel().locator('.a-thread-select')).toHaveCount(50);
   fixture.directoryRevision+='-changed';fixture.holdList=true;
   const prior=fixture.held.length,more=panel().getByRole('button',{name:'More threads',exact:true});
   await more.scrollIntoViewIfNeeded();await more.focus();await page.keyboard.press('Enter');await expect.poll(()=>fixture.held.length).toBe(prior+1);
   if(target==='filter')await panel().getByRole('searchbox',{name:'Find sub-threads'}).focus();
   else {await composer().focus();await page.keyboard.press('End');await page.keyboard.type(' Newer input wins.')}
   const focused=target==='filter'?panel().getByRole('searchbox',{name:'Find sub-threads'}):composer();
   await expect(focused).toBeFocused();fixture.held[prior].release();fixture.holdList=false;
   await expect(panel().getByRole('alert')).toContainText('The hierarchy changed');await expect(more).toHaveCount(0);await frames();await expect(focused).toBeFocused();
   if(target==='composer')await expect(composer()).toContainText('Newer input wins.');
   record.destinations.push({target,focus:await focusGeometry(focused)});
   await capture('delayed-page-error-keeps-'+target);
   await panel().getByRole('button',{name:'Close sub-threads',exact:true}).click();await expect(panel()).toHaveCount(0);
  }
  const after=await retained();assert.equal(after.selectedSessionId,before.selectedSessionId);assert.deepEqual(after.attachments,before.attachments);assert.deepEqual(after.canvas,before.canvas);
  assert.ok(!fixture.actions.some(row=>/^(session\.|conversation\.|attachment\.)/.test(row.action)));
 });
 await run('same-parent-badge-reclick-resets-passive-visit',async record=>{
  const before=await retained();record.reopens=[];
  for(const status of ['attention','all']){
   const badge=status==='attention'?attentionTrigger():trigger(),opposite=status==='attention'?'All threads':'Needs you';
   await badge.click();await expect(panel()).toBeVisible();
   await panel().getByRole('button',{name:opposite,exact:true}).click();
   await panel().getByRole('searchbox',{name:'Find sub-threads'}).fill('child');await select('Child A');
   await expect(transcript()).toBeVisible();const count=fixture.reads.length;
   // The same parent is already open. This explicit intent must create a fresh
   // passive visit, not silently reuse its altered query/status/selection.
   await badge.click();await expect(panel().getByRole('searchbox',{name:'Find sub-threads'})).toHaveValue('');
   await expect(panel().getByRole('button',{name:status==='attention'?'Needs you':'All threads',exact:true})).toHaveAttribute('aria-pressed','true');
   await expect(transcript()).toHaveCount(0);await expect(panel().locator('.a-thread-select')).toHaveCount(status==='attention'?1:3);
   await expect(panel().getByRole('button',{name:'Close sub-threads',exact:true})).toBeFocused();
   assert.deepEqual(fixture.reads.slice(count),[{path:'/api/threads',query:{sessionId:'parent',parentId:'parent',query:'',status,offset:'0',limit:'50'}}]);
   await preserved(before);record.reopens.push({status,screenshot:await capture('same-parent-'+status+'-badge-reclick')});
  }
 });
 await run('attention-filters-before-paging-and-keeps-ancestors',async record=>{
  const before=await retained();assert.equal(fixture.rows.length,56);assert.equal(fixture.rows.findIndex(row=>row.id==='late-ancestor'),55);
  await openPanel();await expect(panel().locator('.a-thread-select')).toHaveCount(50);await expect(row('Late approval branch')).toHaveCount(0);
  await panel().getByRole('button',{name:'More threads',exact:true}).click();await expect(row('Late approval branch')).toBeVisible();
  assert.equal(fixture.reads.at(-1).query.offset,'50');
  record.focusAfterPaging=await page.evaluate(()=>({tag:document.activeElement.tagName,label:document.activeElement.getAttribute('aria-label'),text:document.activeElement===document.body?'':document.activeElement.textContent,insidePanel:!!document.activeElement.closest('[data-part="thread-hierarchy"]')}));
  await expect(panel().getByRole('button',{name:'More threads',exact:true})).toBeFocused();assert.equal(record.focusAfterPaging.insidePanel,true);
  await page.keyboard.press('Escape');await expect(panel()).toHaveCount(0);
  const firstAttention=fixture.reads.length;await attentionTrigger().focus();await page.keyboard.press('Enter');await expect(panel()).toBeVisible();
  await expect(panel().getByRole('button',{name:'Needs you',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(panel().locator('.a-thread-select')).toHaveCount(1);await expect(row('Late approval branch')).toBeVisible();
  await expect(panel().getByRole('button',{name:'More threads',exact:true})).toHaveCount(0);
  assert.deepEqual(fixture.reads.slice(firstAttention),[{path:'/api/threads',query:{sessionId:'parent',parentId:'parent',query:'',status:'attention',offset:'0',limit:'50'}}]);
  await panel().getByRole('button',{name:'Expand Late approval branch',exact:true}).click();await expect(row('Approval grandchild')).toBeVisible();
  assert.deepEqual(fixture.reads.at(-1).query,{sessionId:'parent',parentId:'late-ancestor',query:'',status:'attention',offset:'0',limit:'50'});
  await select('Approval grandchild');await expect(panel().getByLabel('Thread ancestry')).toHaveText('Parent › Late approval branch › Approval grandchild');
  await expect(transcript()).toContainText('Saved assistant response Approval grandchild');
  assert.deepEqual(fixture.reads.at(-1),{path:'/api/thread-preview',query:{sessionId:'approval-child',parentId:'parent'}});
  record.screenshot=await capture('attention-page-two-ancestor-on-filtered-first-page');
  await panel().getByRole('button',{name:'All threads',exact:true}).click();await expect(panel().locator('.a-thread-select')).toHaveCount(50);await expect(row('Late approval branch')).toHaveCount(0);
  assert.equal(fixture.reads.at(-1).query.status,'all');assert.equal(fixture.reads.at(-1).query.offset,'0');
  await panel().getByRole('button',{name:'Needs you',exact:true}).click();await expect(row('Late approval branch')).toBeVisible();await expect(panel().locator('.a-thread-select')).toHaveCount(1);
  assert.equal(fixture.reads.at(-1).query.status,'attention');assert.equal(fixture.reads.at(-1).query.offset,'0');
  await preserved(before);await page.keyboard.press('Escape');await expect(panel()).toHaveCount(0);await expect(attentionTrigger()).toBeFocused();await page.keyboard.press('Tab');
  await expect(page.locator('[data-part="header"]').getByRole('button',{name:'Chat',exact:true})).toBeFocused();
 },{attentionFixture:true});
 await run('escape-focus-and-next-tab',async record=>{
  await openPanel();await select('Child B');await panel().getByRole('button',{name:'Close sub-threads',exact:true}).focus();
  await page.keyboard.press('Escape');await expect(panel()).toHaveCount(0);await expect(trigger()).toBeFocused();
  record.restored=await focusGeometry(trigger());assert.ok(record.restored.focusVisible&&record.restored.hit);assert.equal(record.restored.outline==='none',false);assert.deepEqual(record.restored.clips,[]);
  await page.keyboard.press('Tab');record.nextTab=await page.evaluate(()=>({label:document.activeElement.getAttribute('aria-label'),tag:document.activeElement.tagName,text:document.activeElement.textContent}));
  assert.equal(record.nextTab.tag,'BUTTON');assert.equal(record.nextTab.label,'1 sub-threads need you in Parent');
  await expect(page.locator('[data-part="header"]').getByRole('button',{name:'1 sub-threads need you in Parent',exact:true})).toBeFocused();
  await page.keyboard.press('Tab');await expect(page.locator('[data-part="header"]').getByRole('button',{name:'Chat',exact:true})).toBeFocused();
  record.screenshot=await capture('desktop-focus-return');
 });
 await run('late-preview-race-and-newer-focus',async record=>{
  await openPanel();fixture.holdPreview='child-a';await row('Child A').click();await expect.poll(()=>fixture.held.length).toBe(1);
  await select('Child B');fixture.held[0].release();await frames();await expect(transcript()).toHaveAccessibleName('Preview Child B');await expect(transcript()).not.toContainText('Saved assistant response Child A');
  await row('Child A').click();await expect.poll(()=>fixture.held.length).toBe(2);
  await panel().getByRole('searchbox',{name:'Find sub-threads'}).focus();fixture.held[1].release();await frames();await expect(panel().getByRole('searchbox',{name:'Find sub-threads'})).toBeFocused();
  // Queue close and a newer user focus in the same event turn, before return RAF.
  await page.evaluate(()=>{document.querySelector('[aria-label="Close sub-threads"]').click();document.querySelector('.ProseMirror').focus()});await expect(panel()).toHaveCount(0);await frames();await expect(composer()).toBeFocused();
  record.screenshot=await capture('newer-composer-focus-wins');
 });
 await run('read-errors-and-explicit-retry',async record=>{
  fixture.listFailure=1;await openPanel();await expect(panel().getByRole('alert')).toContainText('Synthetic thread list temporarily unavailable');
  await panel().getByRole('button',{name:'Retry list',exact:true}).click();await expect(row('Child B')).toBeVisible();await expect(panel().getByRole('alert')).toHaveCount(0);
  fixture.previewFailure=1;await row('Child B').click();await expect(transcript().getByRole('alert')).toContainText('Synthetic preview temporarily unavailable');await expect(transcript().getByRole('button',{name:'Open chat',exact:true})).toBeDisabled();
  await transcript().getByRole('button',{name:'Retry preview',exact:true}).click();await expect(transcript().locator('[data-preview-message-id]')).toHaveCount(2);await expect(panel().getByRole('alert')).toHaveCount(0);
  assert.equal(fixture.reads.filter(read=>read.path==='/api/threads').length,2);assert.equal(fixture.reads.filter(read=>read.path==='/api/thread-preview').length,2);record.screenshot=await capture('read-retry-recovered');
 });
 await run('worker-read-only-reason',async record=>{await openPanel();await select('Worker thread');await expect(transcript().getByText(readOnlyReason,{exact:true})).toBeVisible();record.screenshot=await capture('worker-read-only')});
 await run('passive-markdown-no-links-media-or-fulltext',async record=>{
  const before=await retained();fixture.previewMode='passive';await openPanel();await select('Child B');
  const messages=transcript().locator('[data-preview-message-id]');
  await expect(messages.getByText('External link',{exact:true})).toBeVisible();
  await expect(messages.getByText('Image: Remote diagram',{exact:true})).toBeVisible();
  await expect(messages.getByText('Message shortened for this preview. Open chat to read more.',{exact:true})).toBeVisible();
  await expect(messages.locator('a[href],img,video,audio,iframe,object,embed')).toHaveCount(0);
  await expect(messages.getByRole('button',{name:/Open|Load|Read|Full|Download|View/})).toHaveCount(0);
  await messages.getByText('External link',{exact:true}).click();await frames();
  assert.equal(page.url(),origin+'/');assert.equal(browser.contexts().reduce((sum,context)=>sum+context.pages().length,0),1);
  assert.deepEqual(fixture.reads.map(read=>read.path),['/api/threads','/api/thread-preview']);
  await preserved(before);record.screenshot=await capture('passive-markdown');
 });
 await run('bounded-preview-envelope-and-captured-time',async record=>{
  const before=await retained();fixture.previewMode='bounded-page';await openPanel();await row('Child B').click();
  const messages=transcript().locator('[data-preview-message-id]');await expect(messages).toHaveCount(20);
  assert.equal((await messages.last().locator('.a-markdown').textContent()).length,16000);
  await expect(messages.last()).toContainText('Message shortened for this preview. Open chat to read more.');
  const stamp=await page.evaluate(value=>new Date(value*1000).toLocaleString(),capturedAt);
  await expect(transcript().getByRole('status')).toHaveText(`Saved snapshot · ${stamp} · not following live work`);
  await expect(transcript().locator('.a-thread-snapshot-details')).not.toHaveAttribute('open','');
  await expect(transcript().getByRole('button',{name:'Load earlier messages',exact:true})).toBeEnabled();
  for(const [mode,message] of [['too-many-messages','identity could not be confirmed'],['oversize-text','unsupported message']]){
   fixture.previewMode=mode;await transcript().getByRole('button',{name:'Refresh preview',exact:true}).click();
   await expect(transcript().getByRole('alert')).toContainText(message);await expect(transcript().getByRole('alert')).toContainText('Previous snapshot retained; currentness unknown.');
   await expect(messages).toHaveCount(20);assert.equal((await messages.last().locator('.a-markdown').textContent()).length,16000);
  }
  fixture.previewMode=null;await transcript().getByRole('button',{name:'Refresh preview',exact:true}).click();await expect(messages).toHaveCount(2);await expect(transcript().getByRole('alert')).toHaveCount(0);
  await preserved(before);record.screenshot=await capture('bounded-preview-recovered');
 });
 await run('snapshot-refresh-errors-and-relationship-revocation',async record=>{
  const before=await retained();await openPanel();await select('Child B');
  const refresh=()=>transcript().getByRole('button',{name:'Refresh preview',exact:true}).click();
  const messages=()=>transcript().locator('[data-preview-message-id]');
  await expect(transcript().getByRole('status')).toContainText('not following live work');
  const original=await messages().allTextContents();fixture.previewFailure=1;await refresh();
  await expect(transcript().getByRole('alert')).toContainText('Previous snapshot retained; currentness unknown.');
  assert.deepEqual(await messages().allTextContents(),original);await expect(transcript().getByRole('button',{name:'Open chat',exact:true})).toBeEnabled();
  record.retainedScreenshot=await capture('ordinary-error-retains-honest-snapshot');
  await refresh();await expect(transcript().getByRole('alert')).toHaveCount(0);
  for(const mode of [403,404,'changed-child']){
   fixture.previewMode=mode;await refresh();await expect(messages()).toHaveCount(0);
   await expect(transcript().getByRole('button',{name:'Open chat',exact:true})).toBeDisabled();
   await expect(transcript().getByRole('status')).toHaveText('No saved snapshot available.');
   await expect(transcript().getByRole('alert')).toContainText(mode==='changed-child'?'no longer belongs to this child':'no longer accessible');
   const readCount=fixture.reads.length;await frames();assert.equal(fixture.reads.length,readCount,'Denied or changed relationship is not automatically retried');
   fixture.previewMode=null;await transcript().getByRole('button',{name:'Retry preview',exact:true}).click();await expect(messages()).toHaveCount(2);await expect(transcript().getByRole('alert')).toHaveCount(0);
  }
  await preserved(before);record.screenshot=await capture('relationship-explicit-recovery');
 });
 await run('unknown-origin-explicit-parent-and-bounded-pages',async record=>{
  const before=await retained(),display=await openParentPicker(),pick=display.getByRole('combobox',{name:'Parent chat',exact:true});
  await expect(pick).toHaveValue('');await expect(display.getByRole('button',{name:'Place under this chat',exact:true})).toBeDisabled();
  assert.deepEqual(fixture.reads,[{path:'/api/sessions',query:{workspace:'/fixture',kind:'root',offset:'0',limit:'50'}}]);assert.deepEqual(displayCalls(),[]);
  await pick.selectOption('chooser-49');await display.getByRole('button',{name:'More parent chats',exact:true}).click();
  await expect(pick).toBeEnabled();await expect(pick).toHaveValue('');await expect(display.getByRole('button',{name:'Place under this chat',exact:true})).toBeDisabled();
  assert.deepEqual(fixture.reads.at(-1),{path:'/api/sessions',query:{workspace:'/fixture',kind:'root',offset:'50',limit:'50'}});assert.deepEqual(displayCalls(),[]);
  await expect(pick.locator('option[value="chooser-49"]')).toHaveCount(0);
  await pick.selectOption('chooser-50');assert.equal(fixture.parentRows.at(-1).thread.role,'subordinate');
  record.screenshot=await capture('explicit-subordinate-parent-choice');fixture.allowDisplay=true;
  await display.getByRole('button',{name:'Place under this chat',exact:true}).click();
  await expect(display.getByRole('combobox',{name:'Parent chat',exact:true})).toHaveCount(0);
  assert.deepEqual(displayCalls().map(row=>row.args),[{id:'parent',mode:'subordinate',expectedRevision:7,parentId:'chooser-50'}]);
  const savedParent=()=>page.evaluate(()=>window.amplifier.getState().sessions.find(row=>row.id==='parent').thread);
  assert.equal((await savedParent()).parentId,'chooser-50');assert.equal((await savedParent()).rootId,'another-root');
  await display.getByRole('button',{name:'Show as primary',exact:true}).click();await expect(display.getByRole('button',{name:'Return to subordinate',exact:true})).toBeVisible();
  assert.deepEqual({...await savedParent(),counts:undefined},{...metadata(null),origin:'unknown',role:'primary',override:'primary',parentId:'chooser-50',rootId:'another-root',revision:9,counts:undefined});
  await display.getByRole('button',{name:'Return to subordinate',exact:true}).click();await expect(display.getByRole('button',{name:'Show as primary',exact:true})).toBeVisible();
  assert.equal((await savedParent()).parentId,'chooser-50');assert.equal((await savedParent()).role,'subordinate');assert.equal((await savedParent()).override,'subordinate');assert.equal((await savedParent()).origin,'unknown');
  assert.deepEqual(displayCalls().map(row=>row.args),[{id:'parent',mode:'subordinate',expectedRevision:7,parentId:'chooser-50'},{id:'parent',mode:'primary',expectedRevision:8},{id:'parent',mode:'subordinate',expectedRevision:9,parentId:'chooser-50'}]);
  record.roundtripScreenshot=await capture('unknown-manual-parent-retained-roundtrip');
  const after=await retained();assert.equal(after.selectedSessionId,'parent');assert.equal(after.draft,before.draft);assert.deepEqual(after.attachments,before.attachments);assert.deepEqual(after.canvas,before.canvas);
 },{unknownOrigin:true});
 await run('parent-picker-stale-choice-needs-explicit-reselection',async record=>{
  const display=await openParentPicker(),pick=display.getByRole('combobox',{name:'Parent chat',exact:true}),place=display.getByRole('button',{name:'Place under this chat',exact:true});
  await pick.selectOption('chooser-49');fixture.parentRows=fixture.parentRows.filter(row=>row.id!=='chooser-49');
  await display.getByRole('button',{name:'Refresh parent chats',exact:true}).click();await expect(pick).toBeEnabled();await expect(pick).toHaveValue('');await expect(place).toBeDisabled();await expect(pick.locator('option[value="chooser-49"]')).toHaveCount(0);assert.deepEqual(displayCalls(),[]);
  await pick.selectOption('chooser-50');fixture.rejectParent=true;fixture.allowDisplay=true;await place.click();
  await expect(display.getByRole('alert')).toContainText('Synthetic chosen parent is no longer valid');await frames();assert.equal(displayCalls().length,1);
  // A host rejection does not silently choose another parent or replay a write.
  fixture.rejectParent=false;await display.getByRole('button',{name:'Refresh parent chats',exact:true}).click();await expect(pick).toBeEnabled();await expect(pick).toHaveValue('');await expect(place).toBeDisabled();assert.equal(displayCalls().length,1);
  await pick.selectOption('chooser-50');await place.click();await expect(pick).toHaveCount(0);
  assert.equal(displayCalls().length,2);assert.deepEqual(displayCalls().map(row=>row.args),Array.from({length:2},()=>({id:'parent',mode:'subordinate',expectedRevision:7,parentId:'chooser-50'})));
  await expect(display.getByRole('alert')).toHaveCount(0);record.screenshot=await capture('parent-selection-explicit-recovery');
 },{unknownOrigin:true});
 await run('promoted-worker-open-remains-nonwritable',async record=>{
  await openPanel();await select('Worker thread');fixture.allowDisplay=true;
  await transcript().getByRole('button',{name:'Show as primary',exact:true}).click();await expect(transcript()).toHaveCount(0);
  await select('Worker thread');await expect(transcript().getByText(readOnlyReason,{exact:true})).toBeVisible();
  await expect(transcript().getByRole('button',{name:'Return to subordinate',exact:true})).toBeVisible();
  fixture.expectedOpen='worker';fixture.allowOpen=true;await transcript().getByRole('button',{name:'Open chat',exact:true}).click();await expect(panel()).toHaveCount(0);
  await expect(page.locator('[data-part="session-heading"]')).toHaveText('Worker thread');
  await expect(page.locator('.ProseMirror')).toHaveAttribute('contenteditable','false');await expect(page.locator('[data-part="composer-primary-action"]')).toBeDisabled();
  await expect(page.getByText(readOnlyReason,{exact:true})).toBeVisible();
  const before=await page.locator('.ProseMirror').textContent();await page.locator('.ProseMirror').focus();await page.keyboard.type('Must not enter worker draft');await page.keyboard.press('Enter');await frames();assert.equal(await page.locator('.ProseMirror').textContent(),before);
  assert.deepEqual(fixture.actions.filter(row=>/conversation\.(send|resume)|session\.takeover|attachment\./.test(row.action)),[]);
  const worker=await page.evaluate(()=>window.amplifier.getState().sessions.find(row=>row.id==='worker'));assert.equal(worker.sessionKind,'worker');assert.equal(worker.thread.override,'primary');assert.equal(worker.historyReadOnlyReason,readOnlyReason);
  assert.deepEqual(fixture.actions.filter(row=>row.action==='session.select').map(row=>row.args),[{id:'worker'}]);record.screenshot=await capture('promoted-worker-nonwritable');
 });
 for(const scheme of ['light','dark'])await run('narrow-modal-'+scheme,async record=>{
  await openPanel();await expect(panel()).toHaveAttribute('role','dialog');await expect(panel()).toHaveAttribute('aria-modal','true');await expect(page.locator('#amp-one')).toHaveAttribute('data-theme-scheme',scheme);
  assert.equal(await page.locator('.ProseMirror').evaluate(node=>!!node.closest('[inert]')),true);await select('Child B');
  const close=panel().getByRole('button',{name:'Close sub-threads',exact:true});await close.focus();await page.keyboard.press('Shift+Tab');assert.ok(await page.evaluate(()=>!!document.activeElement.closest('[data-part="thread-hierarchy"]')));
  await page.keyboard.press('Tab');await expect(close).toBeFocused();record.focus=await focusGeometry(close);assert.deepEqual(record.focus.clips,[]);assert.ok(record.focus.focusVisible&&record.focus.hit);
  record.bounds=await panel().evaluate(node=>{const b=node.getBoundingClientRect();return {left:b.left,right:b.right,width:innerWidth,overflow:node.scrollWidth>node.clientWidth+1}});assert.ok(record.bounds.left>=0&&record.bounds.right<=record.bounds.width&&!record.bounds.overflow,JSON.stringify(record.bounds));
  record.screenshot=await capture('narrow-'+scheme);await page.keyboard.press('Escape');await expect(panel()).toHaveCount(0);await expect(trigger()).toBeFocused();await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement===document.body),false);
 },{width:390,scheme,canvasOpen:false});
 for(const viewport of [{width:1440,height:900,scheme:'light'},{width:390,height:844,scheme:'light'},{width:390,height:900,scheme:'dark'}])await run(`long-workspace-stacked-title-${viewport.width}x${viewport.height}`,async record=>{
  assert.ok(longWorkspace.length>=180);assert.match(longRevision,/^[a-f0-9]{64}$/);
  fixture.rows=[
   {...child('worker','Worker child'),workspace:longWorkspace,sessionKind:'worker',status:'working',historyReadOnly:true,thread:{...metadata('parent'),readOnlyReason}},
   {...child('labelled-child','Labelled child'),workspace:longWorkspace,workspaceLabel:'Research workspace'},
   {...child('named-child','Named child'),workspace:longWorkspace,workspaceName:'Planning workspace'},
  ];fixture.previewRevision=longRevision;
  const before=await retained();await openPanel();
  const worker=panel().locator('.a-thread-select').filter({has:page.getByText('Worker child',{exact:true})});
  await expect(worker.locator('small')).toHaveText(`${longWorkspace} · working`);
  await expect(panel().locator('.a-thread-select').filter({has:page.getByText('Labelled child',{exact:true})}).locator('small')).toHaveText('Research workspace · idle');
  await expect(panel().locator('.a-thread-select').filter({has:page.getByText('Named child',{exact:true})}).locator('small')).toHaveText('Planning workspace · idle');
  // A supplied label/name is presentation only: do not derive a new workspace
  // identity from the basename or mutate the authoritative path.
  assert.ok(fixture.rows.every(item=>item.workspace===longWorkspace&&item.workspaceId==='project'));
  await worker.click();await expect(transcript().locator('[data-preview-message-id]')).toHaveCount(2);await frames();
  record.geometry=await rowGeometry(worker);assertReadableRow(record.geometry);
  const stamp=await page.evaluate(value=>new Date(value*1000).toLocaleString(),capturedAt);
  const status=transcript().getByRole('status'),details=transcript().locator('.a-thread-snapshot-details'),summary=details.locator('summary'),revision=details.locator('code');
  await expect(status).toHaveText(`Saved snapshot · ${stamp} · not following live work`);await expect(status).not.toContainText(longRevision);
  await expect(summary).toHaveText('Snapshot details');assert.equal(await details.evaluate(node=>node.tagName),'DETAILS');
  assert.equal(await details.evaluate(node=>node.open),false);await expect(revision).not.toBeVisible();
  record.screenshot=await capture(`long-workspace-${viewport.width}x${viewport.height}`);
  const reads=fixture.reads.length,actions=fixture.actions.length;
  await transcript().getByRole('button',{name:'Show as primary',exact:true}).focus();await page.keyboard.press('Tab');await expect(summary).toBeFocused();
  record.detailsFocus=await focusGeometry(summary);assert.ok(record.detailsFocus.focusVisible&&record.detailsFocus.hit);assert.notEqual(record.detailsFocus.outline,'none');
  record.detailsFocusBounds=await summary.evaluate(node=>{const r=node.getBoundingClientRect(),head=node.closest('.a-thread-preview-head'),h=head.getBoundingClientRect(),style=getComputedStyle(node);return {summary:{top:r.top,bottom:r.bottom,left:r.left,right:r.right},head:{top:h.top,bottom:h.bottom,left:h.left,right:h.right,scrollTop:head.scrollTop},outlineWidth:style.outlineWidth,outlineOffset:style.outlineOffset}});
  await page.keyboard.press('Enter');await expect(details).toHaveAttribute('open','');await expect(revision).toBeVisible();await expect(revision).toHaveText(longRevision);await expect(details).toContainText('Revision');
  await revision.scrollIntoViewIfNeeded();await frames();
  record.revisionGeometry=await revision.evaluate(node=>{
   const range=document.createRange();range.selectNodeContents(node);const details=node.closest('details'),b=details.getBoundingClientRect(),head=node.closest('.a-thread-preview-head').getBoundingClientRect(),panel=node.closest('[data-part="thread-hierarchy"]'),rects=[...range.getClientRects()].map(r=>({left:r.left,right:r.right,top:r.top,bottom:r.bottom}));
   return {details:{left:b.left,right:b.right,top:b.top,bottom:b.bottom},head:{top:head.top,bottom:head.bottom},rects,viewport:{width:innerWidth,height:innerHeight},overflow:details.scrollWidth>details.clientWidth+1||panel.scrollWidth>panel.clientWidth+1||document.documentElement.scrollWidth>innerWidth+1};
  });
  const g=record.revisionGeometry;assert.equal(g.overflow,false);assert.ok(g.rects.length>0&&g.rects.every(r=>r.left>=g.details.left-1&&r.right<=g.details.right+1&&r.top>=g.details.top-1&&r.bottom<=g.details.bottom+1&&r.right<=g.viewport.width+1&&r.top>=g.head.top-1&&r.bottom<=g.head.bottom+1),'Full revision must wrap within its disclosure and be readable in the scroll container');
  record.expandedScreenshot=await capture(`long-workspace-${viewport.width}x${viewport.height}-details`);
  await page.keyboard.press('Enter');await expect(revision).not.toBeVisible();assert.equal(await details.evaluate(node=>node.open),false);
  await page.keyboard.press('Tab');await expect(transcript().getByRole('button',{name:'Load earlier messages',exact:true})).toBeFocused();
  await frames();assert.equal(fixture.reads.length,reads,'Snapshot disclosure must not fetch or refresh');assert.equal(fixture.actions.length,actions,'Snapshot disclosure must not dispatch any action');
  // Reproduce the pre-fix global button inline-flex conflict only in this
  // disposable page. Never rewrite production source to obtain red evidence.
  const oldLayout=await page.addStyleTag({content:'#amp-one .a-thread-select{display:inline-flex!important;align-items:center!important;justify-content:center!important}#amp-one .a-thread-select :is(strong,small){width:auto!important;min-width:auto!important}'});
  await frames();record.oldInlineFlexGeometry=await rowGeometry(worker);
  try{assertReadableRow(record.oldInlineFlexGeometry);assert.fail('Old inline-flex layout unexpectedly passed the regression')}
  catch(error){if(error.message==='Old inline-flex layout unexpectedly passed the regression')throw error;record.oldInlineFlexRejection=error.message}
  finally{await oldLayout.evaluate(node=>node.remove());await frames()}
  assertReadableRow(await rowGeometry(worker));
  await page.keyboard.press('Escape');await expect(panel()).toHaveCount(0);await preserved(before);
  // Keep this assertion after the other evidence so a clipped outline does not
  // prevent capturing the independent title, revision and passive-read results.
  assert.deepEqual(record.detailsFocus.clips,[],'Keyboard focus outline must fit the actual preview scroll container');
 },{...viewport,canvasOpen:false});
 await run('display-promotion-cas-and-explicit-return',async record=>{
  const before=await retained();await openPanel();await select('Child B');fixture.allowDisplay=true;fixture.holdDisplay=true;
  const promote=transcript().getByRole('button',{name:'Show as primary',exact:true});await promote.focus();await page.keyboard.down('Enter');await page.keyboard.down('Enter');await page.keyboard.up('Enter');
  await expect.poll(()=>fixture.held.length).toBe(1);await expect(promote).toBeDisabled();assert.equal(fixture.actions.filter(row=>row.action==='session.threadDisplay').length,1);fixture.held[0].release();fixture.holdDisplay=false;
  await expect(transcript()).toHaveCount(0);await select('Child B');await transcript().getByRole('button',{name:'Return to subordinate',exact:true}).click();await expect(transcript()).toHaveCount(0);
  await select('Child B');await transcript().getByRole('button',{name:'Use original display',exact:true}).click();await expect(transcript()).toHaveCount(0);
  const effects=fixture.actions.filter(row=>row.action==='session.threadDisplay');assert.deepEqual(effects.map(row=>row.args),[{id:'child-b',mode:'primary',expectedRevision:7},{id:'child-b',mode:'subordinate',expectedRevision:8,parentId:'parent'},{id:'child-b',mode:'auto',expectedRevision:9}]);
  assert.deepEqual(fixture.rows.find(row=>row.id==='child-b').thread,{...metadata('parent'),revision:10});assert.equal(fixture.rows.find(row=>row.id==='child-b').sessionKind,'root');
  const after=await retained();assert.equal(after.selectedSessionId,'parent');assert.equal(after.draft,draft);assert.deepEqual(after.canvas,before.canvas);assert.deepEqual(after.attachments,before.attachments);record.screenshot=await capture('display-return-confirmed');
 });
 await run('display-stale-revision-no-replay',async record=>{
  await openPanel();await select('Child B');fixture.allowDisplay=true;fixture.rejectDisplay=true;await transcript().getByRole('button',{name:'Show as primary',exact:true}).click();
  await expect(transcript().getByRole('alert')).toContainText('Synthetic stale display revision');await frames();assert.equal(fixture.actions.filter(row=>row.action==='session.threadDisplay').length,1);
  await transcript().getByRole('button',{name:'Refresh preview',exact:true}).click();await expect(transcript().locator('[data-preview-message-id]')).toHaveCount(2);assert.equal(fixture.actions.filter(row=>row.action==='session.threadDisplay').length,1);record.screenshot=await capture('stale-display-not-replayed');
 });
 await run('open-chat-is-explicit',async record=>{
  await openPanel();await select('Child B');assert.equal(fixture.actions.filter(row=>row.action==='session.select').length,0);fixture.allowOpen=true;
  await transcript().getByRole('button',{name:'Open chat',exact:true}).click();await expect(panel()).toHaveCount(0);await expect(page.locator('[data-part="session-heading"]')).toHaveText('Child B');
  assert.deepEqual(fixture.actions.filter(row=>row.action==='session.select').map(row=>row.args),[{id:'child-b'}]);record.screenshot=await capture('explicit-open-chat');
 });
 await run('cached-child-refusal-keeps-pane-and-explicit-retry',async record=>{
  assert.ok(fixture.state.sessions.find(row=>row.id==='child-b')?.messages.length,'The child must already be available to optimistic navigation');
  await openPanel();await select('Child B');const before=await retained();fixture.allowOpen=true;fixture.holdOpen=true;fixture.openMode='refused';
  await transcript().getByRole('button',{name:'Open chat',exact:true}).click();await expect.poll(()=>fixture.held.filter(row=>row.kind==='open').length).toBe(1);
  await expect(transcript().getByRole('button',{name:'Opening…',exact:true})).toBeDisabled();await expect(page.locator('[data-part="session-heading"]')).toHaveText('Parent');await preserved(before,{allowedActions:['session.select']});
  fixture.held.find(row=>row.kind==='open').release();fixture.holdOpen=false;
  await expect(transcript().getByRole('alert')).toContainText('Synthetic child cannot be opened right now.');
  await expect(panel()).toBeVisible();await expect(transcript()).toHaveAccessibleName('Preview Child B');await expect(transcript().getByRole('button',{name:'Open chat',exact:true})).toBeEnabled();
  await preserved(before,{allowedActions:['session.select']});await frames();assert.equal(fixture.actions.filter(row=>row.action==='session.select').length,1);
  record.refusalScreenshot=await capture('cached-child-known-refusal-keeps-parent');
  fixture.openMode=null;await transcript().getByRole('button',{name:'Open chat',exact:true}).click();await expect(panel()).toHaveCount(0);await expect(page.locator('[data-part="session-heading"]')).toHaveText('Child B');
  assert.deepEqual(fixture.actions.filter(row=>row.action==='session.select').map(row=>row.args),[{id:'child-b'},{id:'child-b'}]);record.screenshot=await capture('cached-child-explicit-retry-opened');
 },{cachedChild:true});
 await run('cached-child-unknown-open-never-replayed',async record=>{
  await openPanel();await select('Child B');const before=await retained();fixture.allowOpen=true;fixture.openMode='unknown';
  await transcript().getByRole('button',{name:'Open chat',exact:true}).click();
  await expect(transcript().getByRole('alert')).toContainText('Opening was not confirmed. Check the selected chat; no automatic retry will run.');
  await expect(transcript().getByRole('button',{name:'Open chat',exact:true})).toBeDisabled();await expect(panel()).toBeVisible();
  await preserved(before,{allowedActions:['session.select']});await frames();assert.equal(fixture.actions.filter(row=>row.action==='session.select').length,1);
  record.screenshot=await capture('cached-child-unknown-open-no-replay');
 },{cachedChild:true});
 await run('focus-preference-off-no-hierarchy',async()=>{await expect(trigger()).toHaveCount(0);assert.deepEqual(fixture.reads,[])},{focus:false});
}catch(error){report.infrastructureFailure=error.stack||String(error);console.error(report.infrastructureFailure)}
finally{
 await browser?.close();report.cleanup.browserClosed=true;
 if(http){http.closeAllConnections();await new Promise(resolve=>http.close(resolve))}
 await vite?.close();report.cleanup.serverClosed=true;
 await rm(join(evidence,'vite-cache'),{recursive:true,force:true});await rm(join(evidence,'browser-temp'),{recursive:true,force:true});report.cleanup.disposableCacheAndProfileRemoved=true;
 report.sourceAfter=await hashes();report.sourcesStable=JSON.stringify(report.sourceBefore)===JSON.stringify(report.sourceAfter);report.finishedAt=new Date().toISOString();report.passed=!report.infrastructureFailure&&report.sourcesStable&&report.cases.length===(visualOnly?3:28)&&report.cases.every(row=>row.passed)&&report.offOrigin.length===0;
 await writeFile(join(evidence,'receipt.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:report.passed,cases:report.cases.map(({name,passed})=>({name,passed})),evidence,sourcesStable:report.sourcesStable}));if(!report.passed)process.exitCode=1;
}
