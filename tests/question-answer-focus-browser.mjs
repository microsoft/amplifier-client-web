// Built App, native keyboard, synthetic loopback peer. No installed host or runtime.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {connect} from 'node:net';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,expect as baseExpect} from '@playwright/test';
import {startClientArtifactFixture} from './client-artifact-fixture.mjs';
import {createShellHttpFixture} from './shell-http-fixture.mjs';
import {buildIdentity} from '../scripts/build-identity.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),dist=join(root,'dist');
const out=process.env.AMPLIFIER_TEST_ARTIFACTS||'output/question-answer-focus';
const baseline=process.argv.includes('--baseline'),expect=baseExpect.configure({timeout:5000});
if(process.argv.includes('--build'))execFileSync('npm',['run','build'],{stdio:'inherit'});
const built=JSON.parse(await readFile(join(dist,'build.json')));
assert.deepEqual(built,buildIdentity(root));
const hash=async path=>createHash('sha256').update(await readFile(join(root,path))).digest('hex');
const html=await readFile(join(dist,'index.html'),'utf8');
const paths=['src/main.jsx','src/questions.jsx','src/questions.css','src/question-compose.jsx','src/markdown-composer.jsx',
 'tests/question-answer-focus-browser.mjs','tests/client-artifact-fixture.mjs','tests/shell-http-fixture.mjs',
 'dist/build.json','dist/index.html',...Array.from(html.matchAll(/(?:src|href)="\/(assets\/[^"]+)"/g),m=>'dist/'+m[1])];
const report={baseline,built,source:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),
 hashes:Object.fromEntries(await Promise.all(paths.map(async path=>[path,await hash(path)]))),cases:[],errors:[],unexpected:[],offOrigin:[]};
const draft='Unsent café — keep  these spaces.';
const draftDocument={type:'doc',content:[{type:'paragraph',content:[{type:'text',text:draft}]}]};
const workspace={id:'work',name:'Synthetic workspace',path:'/synthetic-workspace',available:true};
const makeQuestion=(id,prompt,options=[])=>({id,prompt,dependency:'',required:true,status:'pending',
 revision:1,contentRevision:1,allowFreeText:true,options});
const chat=(id,questions,draft='')=>({id,title:id==='chat'?'Question focus chat':'Other chat',status:'idle',
 workspace:workspace.path,workspaceId:workspace.id,messages:[],questions,draft});
const seed=()=>({revision:1,view:{setupJourney:'done',workSurface:'chat',navPinned:false,draft,draftDocument},
 settings:{workspace:workspace.path,suggestedMessages:false},runtime:{available:true},canvas:{open:false},
 selectedSessionId:'chat',selectedWorkspaceId:workspace.id,workspaces:[workspace],draftAttachments:[],
 sessions:[chat('chat',[makeQuestion('report','Which report?',[{id:'short',label:'Short report'},{id:'full',label:'Full report'}]),
  makeQuestion('title','What title?'),makeQuestion('subtitle','What subtitle?')],draft),
 chat('other',[makeQuestion('title','Unrelated question')],'Other draft')]});
let state,shell,fixture,browser,current,held;
const streams=new Set(),historyScope='fixture-question-focus';
const readState=()=>{const value=shell.state();return {...value,client:{...value.client,historyScope}}};
const json=(res,body,status=200)=>{res.writeHead(status,{'Content-Type':'application/json','X-Amplifier-History-Scope':historyScope});res.end(JSON.stringify(body))};
const emit=()=>{for(const res of streams)res.write(`event: state\ndata: ${JSON.stringify(readState())}\n\n`)};
function update(patch){state={...state,...patch,revision:state.revision+1};emit()}
function questionSnapshot(answered){
 update({sessions:state.sessions.map(s=>s.id!==answered.sessionId?s:{...s,questions:s.questions.map(q=>q.id===answered.id?answered:q)})});
}
function answerProjection(request,delivery='accepted'){
 const {args}=request,session=state.sessions.find(s=>s.id===args.sessionId),q=session.questions.find(q=>q.id===args.id);
 assert.equal(args.expectedRevision,1);
 return {...q,sessionId:session.id,status:'answered',revision:delivery==='sending'?2:3,
  answer:{text:args.optionId?q.options.find(o=>o.id===args.optionId).label:args.text,optionId:args.optionId||null,
   questionRevision:1,provenance:{origin:'ui',clientId:readState().client.id,via:'ui'}},
  delivery:{status:delivery,inputId:`question:${q.id}:answer`}};
}
const reads=new Set(['appearance.client.report','shell.report','theme.list','attention.read','providers.suggestionModels',
 'configuration.defaults','providers.list','externalAgents.list','capacity.read','computers.list']);
async function handle(req,res){
 const url=new URL(req.url,'http://127.0.0.1');
 if(!url.pathname.startsWith('/api/'))return false;
 let raw='';for await(const chunk of req)raw+=chunk;
 const body=raw?JSON.parse(raw):null;
 const adapter=shell.response({url:()=>url.href,postDataJSON:()=>body});
 if(adapter!==undefined){json(res,url.pathname==='/api/clients/attach'?{...adapter,historyScope}:adapter);return true}
 // The wide chat rail reads an index even when these fixture chats are empty.
 if(url.pathname==='/api/conversation/navigation'&&req.method==='GET'&&body===null&&url.searchParams.size===1&&url.searchParams.has('sessionId')){
  const session=state.sessions.find(row=>row.id===url.searchParams.get('sessionId'));
  if(Array.isArray(session?.messages)&&session.messages.length===0){
   json(res,{revision:createHash('sha256').update('').digest('hex'),source:'saved',turns:[],totalMessages:0});return true;
  }
 }
 if(url.pathname==='/api/events'&&req.method==='GET'){
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache'});
  streams.add(res);res.on('close',()=>streams.delete(res));emit();return true;
 }
 if(url.pathname==='/api/state'&&req.method==='GET'){json(res,readState());return true}
 if(url.pathname==='/api/actions'&&req.method==='GET'){json(res,[]);return true}
 if(url.pathname==='/api/view'&&req.method==='POST'){json(res,{accepted:true});return true}
 if(url.pathname==='/api/actions'&&req.method==='POST'){
  const {action,args={}}=body||{};
  // The computer chooser reads its list for each chat: a host with no computer.
  if(reads.has(action)){json(res,{accepted:true,result:action==='theme.list'?{items:[],errors:[]}:
   action==='computers.list'?{sessionId:args.sessionId||null,devices:[]}:{}});return true}
  if(action==='question.attachment.list'){json(res,{accepted:true,result:{...args,attachments:[]}});return true}
  if(action==='question.answer'&&args.sessionId==='chat'&&['report','title','subtitle'].includes(args.id)){
   assert.equal(held,null,'no parallel question submits in the fixture');
   current.answers.push(args);held={request:body,respond:value=>json(res,value)};return true;
  }
 }
 report.unexpected.push({path:url.pathname,method:req.method,action:body?.action});
 json(res,{accepted:false,error:'Outside the synthetic fixture scope'},403);return true;
}
const active=page=>page.evaluate(()=>{
 const el=document.activeElement,rect=el.getBoundingClientRect(),style=getComputedStyle(el);
 // Check hit-testing too: an element with client rects can still be clipped
 // under the scroll viewport boundary or covered by the compact composer.
 const hits=[.05,.5,.95].flatMap(x=>[.05,.5,.95].map(y=>document.elementFromPoint(rect.left+x*rect.width,rect.top+y*rect.height)))
  .filter(hit=>hit&&el.contains(hit)).length;
 return {tag:el.tagName,part:el.dataset.part||null,question:(el.dataset.part==='questions'?el.querySelector('[data-question-id]')?.dataset.questionId:null)||
  el.closest('[data-question-id]')?.dataset.questionId||null,name:el.getAttribute('aria-label')||null,
  tabIndex:el.tabIndex,editable:el.isContentEditable,focusVisible:el.matches(':focus-visible'),outline:style.outlineStyle,hits};
});
const accept=(delivery='accepted',respond=true)=>{
 assert.ok(held);
 const answered=answerProjection(held.request,delivery);
 questionSnapshot(answered);
 if(respond)resolveAnswer(answered);
 return answered;
};
function resolveAnswer(question){const {respond}=held;held=null;respond({accepted:true,result:{question},state:readState()})}
const assertOutline=sample=>{
 assert.ok(sample.hits&&sample.focusVisible&&sample.outline!=='none',JSON.stringify(sample));
 assert.equal(sample.editable,false);
 assert.equal(sample.tabIndex,-1);
};
async function journey(row){
 const context=await browser.newContext({viewport:{width:row.width,height:900},colorScheme:'light',serviceWorkers:'block'});
 try{
  await context.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin===fixture.origin||['data:','blob:'].includes(url.protocol))return route.continue();
   report.offOrigin.push(url.origin);return route.abort();
  });
  await context.routeWebSocket('**/*',socket=>{report.unexpected.push({socket:new URL(socket.url()).pathname});socket.close()});
  const page=await context.newPage();page.on('pageerror',error=>report.errors.push(error.message));
  await page.goto(fixture.origin);
  const pane=page.getByRole('log',{name:'Conversation messages'});
  const button=name=>page.getByRole('button',{name,exact:true});
  const card=id=>pane.locator(`[data-question-id="${id}"]`);
  const editor=id=>card(id).getByRole('textbox');
  const ordinary=page.getByRole('textbox',{name:'Message Amplifier',exact:true});
  const reach=async loc=>{
   await expect(loc).toBeVisible();
   for(let i=0;i<70;i++){
    if(await loc.evaluate(el=>el===document.activeElement))return;
    await page.keyboard.press('Tab');
   }
   assert.fail('Not reachable with native Tab: '+loc);
  };
  const projection=()=>page.evaluate(()=>window.amplifier.getState());
  const preserved=async()=>{
   const s=await projection();
   assert.equal(s.view.draft,draft);
   assert.deepEqual(s.view.draftDocument,draftDocument);
   assert.equal(await ordinary.innerText(),draft);
   assert.deepEqual(s.sessions.find(s=>s.id==='other'),seed().sessions[1]);
   assert.equal(s.view.panel??null,null);
  };
  const focusAfter=async (id,next)=>{
   await expect(card(id)).toHaveCount(0);
   if(!baseline){
    if(next)await expect.poll(async()=>(await active(page)).part).toBe('questions');
    else await expect(ordinary).toBeFocused();
   }
   const sample=await active(page);row.focus.push(sample);
   if(baseline)assert.equal(sample.tag,'BODY');
   else if(next){
    assertOutline(sample);
    assert.equal(sample.question,next);
   }else{
    assert.equal(sample.editable,true);
    assert.equal(sample.name,'Message Amplifier');
    assert.ok(sample.hits>0,JSON.stringify(sample));
   }
   await preserved();
   if(next){
    await page.keyboard.press('Tab');
    await expect(editor(next)).toBeFocused();
    if(!baseline){
     // No extra sequential stop: Shift+Tab goes past the programmatic target.
     await page.keyboard.press('Shift+Tab');
     assert.notEqual((await active(page)).part,sample.part);
     await page.keyboard.press('Tab');
     await expect(editor(next)).toBeFocused();
    }
   }else if(!baseline){
    // Direct editor landing leaves no intermediate composer-form wrapper stop.
    await page.keyboard.press('Shift+Tab');
    assert.notEqual((await active(page)).part,'composer');
    await page.keyboard.press('Tab');
    await expect(ordinary).toBeFocused();
   }
  };
  await expect(ordinary).toHaveText(draft);
  await preserved();
  if(row.name==='keyboard-sequence'){
   await reach(button('Short report'));await page.keyboard.press('Tab');await expect(button('Full report')).toBeFocused();
   await page.keyboard.press('Tab');await page.keyboard.press('Enter'); // open alternative
   await reach(editor('report'));await page.keyboard.insertText('Alternative to keep until choice confirmation.');
   await reach(button('Full report'));await page.keyboard.press('Enter');
   const confirm=button('Use selected option');
   await expect(confirm).toBeVisible();await expect(button('Full report')).toBeFocused();assert.equal(held,null);
   await preserved();
   await reach(confirm);await page.keyboard.press('Enter');
   await expect.poll(()=>held?.request.args.optionId).toBe('full');
   const reportAnswer=accept('sending',false); // stream before HTTP, with intermediate delivery
   await expect(card('report').getByRole('status').filter({hasText:'Confirming delivery'})).toBeVisible();
   assert.equal((await active(page)).tag,'BODY');
   const accepted={...reportAnswer,revision:3,delivery:{...reportAnswer.delivery,status:'accepted'}};
   questionSnapshot(accepted);await expect(card('report')).toHaveCount(0);
   resolveAnswer(accepted);
   await focusAfter('report','title');
   await page.keyboard.insertText('Quarterly café —  17.');
   await reach(card('title').getByRole('button',{name:'Submit answer',exact:true}));
   await page.keyboard.press('Space');await expect.poll(()=>held?.request.args.text).toBe('Quarterly café —  17.');
   // HTTP-only commit: no event needed to remove the active form.
   const answered=answerProjection(held.request);
   state={...state,revision:state.revision+1,sessions:state.sessions.map(s=>s.id!=='chat'?s:{...s,questions:s.questions.map(q=>q.id==='title'?answered:q)})};
   resolveAnswer(answered);await focusAfter('title','subtitle');
   await page.keyboard.insertText('Last answer.');
   await page.keyboard.press('Enter');await expect.poll(()=>held?.request.args.text).toBe('Last answer.');
   accept();await focusAfter('subtitle',null);
   const answers=(await projection()).sessions.find(s=>s.id==='chat').questions;
   assert.deepEqual(answers.map(q=>[q.answer.optionId,q.answer.text,q.delivery.status]),[
    ['full','Full report','accepted'],[null,'Quarterly café —  17.','accepted'],[null,'Last answer.','accepted']]);
   assert.equal(row.answers.length,3);return;
  }
  await reach(button('Short report'));await page.keyboard.press('Enter');
  await expect.poll(()=>held?.request.args.optionId).toBe('short');
  if(row.name==='newer-keyboard-focus-after-stream'){
   const answered=accept('accepted',false);
   await expect(card('report')).toHaveCount(0);
   assert.equal((await active(page)).tag,'BODY');
   // Continue natively while the request is in flight.
   await reach(editor('title'));
   resolveAnswer(answered);
  }else if(row.name==='newer-blank-click'){
   await pane.getByRole('heading',{name:'What shall we work on?'}).click();
   assert.equal((await active(page)).tag,'BODY');
  }else if(row.name==='other-chat'){
   update({selectedSessionId:'other',view:{...state.view,draft:'Other draft',draftDocument:null}});
   await expect(pane).toHaveAttribute('data-session-id','other');
   await expect(ordinary).toHaveText('Other draft');
   await reach(editor('title'));
  }else if(row.name==='refused-and-remote'){
   const {request,respond}=held;held=null;respond({accepted:false,error:'Answer refused'});
   await expect(card('report').getByRole('alert')).toContainText('Answer refused');
   await expect(card('report')).toBeVisible();
   const answered=answerProjection(request);answered.answer.provenance.clientId='other-client';
   questionSnapshot(answered);
  }
  if(held)accept();
  await expect(card('report')).toHaveCount(0);
  await expect.poll(async()=>(await projection()).revision).toBe(state.revision);
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  if(row.name==='newer-keyboard-focus-after-stream'||row.name==='other-chat')await expect(editor('title')).toBeFocused();
  else assert.equal((await active(page)).tag,'BODY');
  row.focus.push(await active(page));assert.equal(row.answers.length,1);
  if(row.name==='other-chat')assert.equal(await ordinary.innerText(),'Other draft');
  else await preserved();
 }finally{await context.close();row.contextClosed=context.pages().length===0}
}
async function closeFixture(){
 if(!fixture)return;
 for(const res of streams)res.end();
 const address=new URL(fixture.origin);
 await fixture.close();fixture=null;
 assert.equal(await new Promise(resolve=>{
  const socket=connect(Number(address.port),address.hostname);
  socket.once('error',error=>resolve(error.code));
  socket.once('connect',()=>{socket.destroy();resolve('connected')});
 }),'ECONNREFUSED');
 current.listenerClosed=true;
}
try{
 await mkdir(out,{recursive:true});
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,
  args:['--disable-dev-shm-usage','--disable-background-networking']});
 report.browser=browser.version();
 for(const width of [1440,390])for(const name of ['keyboard-sequence','newer-keyboard-focus-after-stream','newer-blank-click','other-chat','refused-and-remote']){
  current={name,width,focus:[],answers:[]};report.cases.push(current);
  state=seed();held=null;shell=createShellHttpFixture(()=>state);
  fixture=await startClientArtifactFixture({webDirectory:dist},{handleRequest:handle,errors:report.errors});
  try{await journey(current);current.passed=true}catch(error){current.error=error.message;process.exitCode=1}
  finally{await closeFixture()}
 }
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.unexpected,[]);assert.deepEqual(report.offOrigin,[]);
}finally{
 if(browser){await browser.close();report.browserClosed=!browser.isConnected()}
 await closeFixture();
 await writeFile(join(out,'result.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({report:join(out,'result.json'),cases:report.cases.length,passed:report.cases.filter(c=>c.passed).length}));
}
