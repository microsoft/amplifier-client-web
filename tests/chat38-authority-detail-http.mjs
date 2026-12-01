// Full public App over real loopback HTTP/native EventSource. Synthetic owned
// requests only; middleware is an inert producer, never an actual Unified host.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {finiteServer} from './chat38-authority-detail-server.mjs';
import {chromium,expect} from '@playwright/test';
import {createShellHttpFixture} from './shell-http-fixture.mjs';
const out=process.env.AMPLIFIER_TEST_ARTIFACTS||'output/f-http';await mkdir(out,{recursive:true});
const report={tier:'Full public App / real loopback HTTP / native SSE / inert producer',cases:[],errors:[],network:[],closure:{},source:process.env.AMPLIFIER_TEST_SOURCE};
const streams=new Map(),clients=new Map(),calls=[],applied=new Map();let state,mode,loseAck=false,browser,vite,page,sseOpened=0,sseClosed=0;
const approvalHash=createHash('sha256').update('Synthetic HTTP approval only').digest('hex');
const question=()=>({id:'f-http-question',revision:2,contentRevision:1,status:'pending',prompt:'Choose the synthetic HTTP answer Ω',dependency:'Only a synthetic question; no work resumes.',required:true,allowFreeText:true,options:[]});
function initial(){return {revision:1,settings:{workspace:'/synthetic/f-http'},runtime:{available:true},view:{setupJourney:'done',scheme:'light',navPinned:true,draft:'UNSENT HTTP DRAFT Ω'},sessions:[{id:'f-http-chat',runtimeSessionId:'f-native-execution',title:'Synthetic HTTP F',sessionKind:'root',workspace:'/synthetic/f-http',workspaceId:'f-project',status:'idle',historyManaged:true,historyLoaded:true,messages:[],workers:[],ownership:{status:'owned'},questions:mode==='question'?[question()]:[],approvals:mode==='approval'?[{id:'f-http-approval',status:'pending',prompt:'Synthetic HTTP approval only',requestHash:approvalHash}]:[]}],workspaces:[{id:'f-project',name:'Synthetic F',path:'/synthetic/f-http',available:true}],selectedSessionId:'f-http-chat',selectedWorkspaceId:'f-project',setup:{providers:[{id:'synthetic',module:'provider-synthetic',enabled:true,config:{default_model:'synthetic-model'}}],providersLoadedAt:1,providersWorkspace:'/synthetic/f-http'},canvas:{open:false},attention:{items:[],sessions:{}}};}
const session=()=>state.sessions[0];
function emit(){state.revision++;for(const [stream,shell] of streams)stream.write('event: state\ndata: '+JSON.stringify(shell.state())+'\n\n')}
const json=(res,value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value))};
async function api(req,res,next){
 const url=new URL(req.url,'http://127.0.0.1');if(!url.pathname.startsWith('/api/'))return next();
 let body;try{if(req.method==='POST'){let bytes='';for await(const part of req)bytes+=part;body=bytes?JSON.parse(bytes):{}}}catch{return json(res,{accepted:false,error:'Invalid synthetic producer body'},400)}
 const request={url:()=>url.href,postDataJSON:()=>body,method:()=>req.method,headers:()=>req.headers};
 const clientId=body?.clientId||req.headers['x-amplifier-client']||url.searchParams.get('clientId');
 if(url.pathname==='/api/clients/attach'&&!clients.has(clientId))clients.set(clientId,createShellHttpFixture(()=>state));
 const shell=clients.get(clientId);
 if(!shell)return json(res,{accepted:false,error:'Unknown synthetic client'},403);
 if(url.pathname==='/api/events'){
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache',Connection:'keep-alive'});res.flushHeaders();streams.set(res,shell);sseOpened++;
  res.write('event: state\ndata: '+JSON.stringify(shell.state())+'\n\n');res.on('close',()=>{streams.delete(res);sseClosed++});return;
 }
 const shellResult=shell.response(request);if(shellResult!==undefined)return json(res,shellResult);
 if(url.pathname==='/api/state')return json(res,shell.state());
 if(url.pathname==='/api/actions'&&req.method==='GET')return json(res,[]);
 if(url.pathname==='/api/rendered-view'||url.pathname==='/api/client-view')return json(res,{accepted:true});
 if(url.pathname!=='/api/actions')return json(res,{accepted:false,error:'Unlisted inert HTTP route '+url.pathname},404);
 calls.push(structuredClone(body));const {action,args={}}=body;
 if(action==='view.update'){state.view={...state.view,...args.patch};state.revision++;return json(res,{accepted:true,result:{saved:true},state:shell.state()})}
 if(action==='capacity.read')return json(res,{accepted:true,result:{observedAt:1,usage:{sessionId:'f-http-chat',calls:0,metrics:{},providers:[],coverage:'No recorded synthetic calls'}},state:shell.state()});
 if(action==='session.inspect')return json(res,{accepted:true,result:{id:'f-http-chat',executionDirectory:'/synthetic/f-http'},state:shell.state()});
 if(action==='theme.list')return json(res,{accepted:true,result:{items:[],errors:[]},state:shell.state()});
 if(action==='runtime.control'&&args.operation==='location.inspect')return json(res,{accepted:true,result:{executionDirectory:'/synthetic/f-http',sessionId:'f-http-chat'},state:shell.state()});
 if(['shell.report','client.report','view.report','chatNavigation.read','session.read','providers.list'].includes(action))return json(res,{accepted:true,result:{},state:shell.state()});
 if(action==='question.answer'){
  assert.equal(args.sessionId,'f-http-chat');assert.equal(args.id,'f-http-question');assert.equal(args.expectedRevision,2);assert.ok(typeof body.id==='string');
  if(applied.has(body.id))return json(res,{accepted:true,result:applied.get(body.id),state:shell.state()});
  const q=session().questions[0];if(q.status!=='pending')return json(res,{accepted:false,error:'Question already answered',status:409,state:shell.state()});
  session().questions=[{...q,revision:3,status:'answered',answer:{text:args.text,questionRevision:2,provenance:{origin:'user',clientId,via:'ui'}},delivery:{status:loseAck?'unknown':'accepted',inputId:'question:f-http-question:answer'}}];state.revision++;
  applied.set(body.id,{id:q.id,revision:3});
  // An unreadable acknowledgement models uncertainty after commitment without
  // asking Chromium to transparently retry a connection reset before headers.
  if(loseAck){res.writeHead(200,{'Content-Type':'application/json'});res.end('{"accepted":');return}emit();return json(res,{accepted:true,result:{id:q.id,revision:3},state:shell.state()});
 }
 if(action==='approval.respond'){
  assert.equal(args.sessionId,'f-http-chat');assert.equal(args.id,'f-http-approval');
  if(applied.has(body.id))return json(res,{accepted:true,result:applied.get(body.id),state:shell.state()});
  if(!loseAck)return json(res,{accepted:false,error:'Synthetic current request refused',status:409,state:shell.state()});
  // Native waiter outcome is deliberately unknown, so the saved original stays
  // pending. This fixture must not erase it and call that durable history.
  session().approvals[0].deliveryError='Synthetic original decision outcome remains unconfirmed.';
  state.revision++;applied.set(body.id,{id:args.id,decision:args.decision});
  res.writeHead(200,{'Content-Type':'application/json'});res.end('{"accepted":');return;
 }
 if(action==='conversation.delivery')return json(res,{accepted:true,result:{sessionId:args.sessionId,inputId:args.inputId,source:{workspace:session().workspace,nativeIdentity:session().runtimeSessionId},delivery:'unknown',message:'Synthetic original delivery remains unconfirmed'},state:shell.state()});
 return json(res,{accepted:false,error:'No runtime effects: '+action+' is refused by inert F producer'},403);
}
async function run(id,fn){const record={id,status:'RUNNING',callsStart:calls.length,sseStart:sseOpened};report.cases.push(record);try{await fn();record.status='PASS'}catch(error){record.status='FAIL';record.error=error.message;record.dom=(await page.locator('body').innerText()).slice(0,20000)}record.calls=calls.slice(record.callsStart);record.sseOpened=sseOpened-record.sseStart;await writeFile(out+'/report.json',JSON.stringify(report,null,2)+'\n');console.log(record.status+' '+id+(record.error?' '+record.error.split('\n')[0]:''));}
async function open(nextMode){await page.goto('about:blank');mode=nextMode;state=initial();await page.goto(vite.resolvedUrls.local[0]);await expect(page.getByRole('textbox',{name:'Message Amplifier'})).toBeVisible({timeout:25000});}
async function hydrated(){await expect.poll(()=>page.evaluate(()=>window.amplifier?.getState()?.selectedSessionId)).toBe('f-http-chat');await expect(page.getByRole('textbox',{name:'Message Amplifier'})).toBeVisible();}
async function answerHistory(text,status){
 await hydrated();await page.getByRole('textbox',{name:'Message Amplifier'}).focus();
 // Read-only Questions history is the actual Chat info route, reached through
 // its ordinary panel state (no question mutation or answer submission).
 await page.evaluate(()=>window.amplifier.dispatch('view.update',{patch:{panel:'session-details'}}));
 await page.locator('summary').filter({hasText:'Questions & answers'}).click();
 const history=page.locator('.a-question-history>summary');
 if(await history.count())await history.click();
 const closed=page.locator('.a-question-summary').first();if(await closed.count())await closed.click();
 await expect(page.locator('[data-question-id="f-http-question"]')).toContainText(text);
 await expect(page.locator('[data-question-id="f-http-question"]')).toContainText(status);
 const q=await page.evaluate(()=>window.amplifier.getState().sessions.find(s=>s.id==='f-http-chat').questions[0]);
 assert.equal(q.delivery.inputId,'question:f-http-question:answer');assert.equal(q.answer.questionRevision,2);
 return q;
}
try{
 mode='question';state=initial();
 vite=await finiteServer({port:43912,api:(req,res,next)=>api(req,res,next).catch(error=>{report.errors.push(error.message);if(!res.headersSent)json(res,{accepted:false,error:error.message},500);else res.end()})});
 browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--single-process','--no-zygote','--no-sandbox','--disable-dev-shm-usage']});page=await browser.newPage({viewport:{width:1440,height:1000}});page.setDefaultTimeout(6000);page.on('pageerror',error=>report.errors.push(error.message));
 await page.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url());
  let allowed=url.origin==='http://127.0.0.1:43912';
  if(allowed&&request.method()==='POST'&&url.pathname==='/api/actions'){
   const body=request.postDataJSON();
   allowed=['appearance.preferences.read','theme.list','view.update','shell.report','client.report','view.report','chatNavigation.read','session.read','session.inspect','providers.list','question.answer','approval.respond','conversation.delivery','capacity.read'].includes(body.action)||body.action==='runtime.control'&&body.args?.operation==='location.inspect';
  }
  report.network.push({method:request.method(),url:request.url(),...(request.method()==='POST'&&url.pathname==='/api/actions'?{action:request.postDataJSON().action}:{}),allowed,expectedCanary:url.href==='http://127.0.0.1:43913/f-http-guard-canary'});
  if(allowed)await route.continue();else await route.abort('blockedbyclient');
 });
 await page.goto(vite.resolvedUrls.local[0]);
 await page.evaluate(()=>fetch('http://127.0.0.1:43913/f-http-guard-canary').then(()=>{throw Error('HTTP guard failed open')},()=>{}));
 assert.ok(report.network.some(row=>row.expectedCanary&&!row.allowed));
 report.canaryScope='Observed blocked before wire in the already-loaded App browser context; not a separate pre-App context.';
 await run('F.protocol.native-sse.applied-checkpoint',async()=>{
  await open('question');await hydrated();
  // Keep the checkpoint out of the HTTP producer until the consumer applies
  // it. A concurrent background action response cannot satisfy this oracle.
  const revision=state.revision+1;
  for(const [stream,shell] of streams){
   const checkpoint=structuredClone(shell.state());checkpoint.revision=revision;
   checkpoint.sessions.find(s=>s.id==='f-http-chat').title='SSE ONLY CHECKPOINT Ω';
   stream.write('event: state\ndata: '+JSON.stringify(checkpoint)+'\n\n');
  }
  await expect.poll(()=>page.evaluate(()=>window.amplifier.getState().sessions.find(s=>s.id==='f-http-chat').title)).toBe('SSE ONLY CHECKPOINT Ω');
  assert.equal(await page.evaluate(()=>window.amplifier.getState().revision),revision);
  session().title='SSE ONLY CHECKPOINT Ω';state.revision=revision;
  report.sseApplied={revision,title:'SSE ONLY CHECKPOINT Ω',method:'Checkpoint available only in native SSE frame until current App applied exact title/revision; HTTP producer updated afterward'};
 });
 await run('F.protocol.question-answer.private-draft-reload',async()=>{
  await open('question');const answer=page.getByRole('textbox',{name:'Your answer: Choose the synthetic HTTP answer Ω'});await answer.fill('PRIVATE HTTP ANSWER Ω');await page.reload();await expect(answer).toHaveValue('PRIVATE HTTP ANSWER Ω');assert.equal(calls.filter(c=>c.action==='question.answer').length,0);
 });
 await run('F.protocol.question-answer.saved-answer-reload',async()=>{
  loseAck=false;await page.getByRole('button',{name:'Submit answer',exact:true}).click();await expect.poll(()=>session().questions[0].status).toBe('answered');await page.reload();
  const q=await answerHistory('PRIVATE HTTP ANSWER Ω','Answer saved and delivered');assert.equal(q.delivery.status,'accepted');await expect(page.getByRole('button',{name:'Submit answer',exact:true})).toHaveCount(0);assert.equal(calls.filter(c=>c.action==='question.answer').length,1);
 });
 await run('F.protocol.question-answer.lost-ack-remount',async()=>{
  await open('question');loseAck=true;const before=calls.filter(c=>c.action==='question.answer').length;await page.getByRole('textbox',{name:'Your answer: Choose the synthetic HTTP answer Ω'}).fill('NEW LOST ACK ANSWER Ω');await page.getByRole('button',{name:'Submit answer',exact:true}).click();
  const acknowledgementAlert=page.locator('[data-question-id="f-http-question"]').getByRole('alert');
  await expect(acknowledgementAlert).toHaveText('The server returned an unexpected response (200).');
  report.questionMalformedAckWitness={questionId:'f-http-question',alert:await acknowledgementAlert.innerText(),phase:'Current App before reload'};
  await page.reload();
  await hydrated();await expect(page.locator('[data-question-id="f-http-question"]')).toContainText('NEW LOST ACK ANSWER Ω');await expect(page.locator('[data-question-id="f-http-question"]')).toContainText('Delivery is unconfirmed');
  assert.equal((await page.evaluate(()=>window.amplifier.getState().sessions[0].questions[0])).delivery.inputId,'question:f-http-question:answer');
  assert.equal(calls.filter(c=>c.action==='question.answer').length,before+1);await expect(page.getByRole('button',{name:'Submit answer',exact:true})).toHaveCount(0);await expect(page.getByRole('textbox',{name:'Message Amplifier'})).toContainText('UNSENT HTTP DRAFT Ω');
 });
 await run('F.protocol.approval-unknown.saved-current-refused',async()=>{
  await open('approval');loseAck=false;await page.getByRole('textbox',{name:'Note to Amplifier (optional)'}).fill('Only current synthetic scope Ω');await page.getByRole('button',{name:'Deny',exact:true}).click();await expect(page.locator('[data-approval-id="f-http-approval"]')).toContainText('Decision not confirmed');await expect(page.getByRole('textbox',{name:'Note to Amplifier (optional)'})).toHaveValue('Only current synthetic scope Ω');
  const before=calls.filter(c=>c.action==='approval.respond').length;await page.reload();await hydrated();await expect(page.locator('[data-approval-id="f-http-approval"]')).toContainText('Synthetic HTTP approval only');assert.equal(calls.filter(c=>c.action==='approval.respond').length,before);
 });
 await run('F.protocol.approval-unknown.committed-lost-ack-reload',async()=>{
  await open('approval');loseAck=true;const before=calls.filter(c=>c.action==='approval.respond').length;await page.getByRole('button',{name:'Deny',exact:true}).click();await expect(page.locator('[data-approval-id="f-http-approval"]')).toContainText('Decision not confirmed');
  await page.reload();await hydrated();await expect(page.locator('[data-approval-id="f-http-approval"]')).toContainText('original decision outcome remains unconfirmed');assert.equal(calls.filter(c=>c.action==='approval.respond').length,before+1);
  assert.equal((await page.evaluate(()=>window.amplifier.getState().sessions[0].approvals[0])).requestHash,approvalHash);
  report.nativeUnknownLimit='Saved pending projection/no automatic replay only. Native mount-local lock and note do not survive reload; no durable decision journal/history or backend settlement claimed.';
 });
}finally{
 if(page){await page.goto('about:blank');await page.close();report.closure.page=true}
 if(browser){await browser.close();report.closure.browser=true}
 await Promise.all([...streams.keys()].map(stream=>new Promise(resolve=>{stream.once('close',resolve);stream.end()})));
 if(vite){await vite.close();report.closure.vite=true}
 report.closure.nativeSSE={opened:sseOpened,closed:sseClosed,remaining:streams.size};report.summary={pass:report.cases.filter(c=>c.status==='PASS').length,fail:report.cases.filter(c=>c.status==='FAIL').length};
 await writeFile(out+'/report.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report.summary));
}
assert.equal(report.summary.fail,0);assert.deepEqual(report.errors,[]);assert.equal(streams.size,0);assert.deepEqual(report.network.filter(row=>!row.allowed&&!row.expectedCanary),[]);
