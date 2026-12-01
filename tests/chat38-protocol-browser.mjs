// Full production App + native loopback HTTP/EventSource. All producers inert.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,mkdirSync,writeFileSync,existsSync,statSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {chromium,expect} from '@playwright/test';
import {createShellHttpFixture} from './shell-http-fixture.mjs';
import {composerPrimaryAction} from '../src/composer.js';
import {readComposerDraft} from './composer-test-helpers.mjs';
import {verifyInputs,inventory} from '../scripts/prepare-inputs.mjs';
import {shellScope,sameScope} from '../src/shell/resources.js';
const root=fileURLToPath(new URL('../',import.meta.url));
const require=createRequire(import.meta.url);
const out=process.env.AMPLIFIER_TEST_ARTIFACTS;if(!out)throw Error('Explicit output directory required');mkdirSync(out,{recursive:true});
const sha=x=>createHash('sha256').update(x).digest('hex');
const report={scope:'chat38 package D: full public App/native HTTP-SSE + explicitly named pure presentation assertions; synthetic only',cases:[],requests:[],pageErrors:[],unexpected:[],external:[],closure:{},source:{}};
const selected=new Set((process.env.CHAT38_CASES||'').split(',').filter(Boolean));
report.selection=selected.size?[...selected]:'all frozen cases';
const sourceFiles=['src/main.jsx','src/message-actions.jsx','src/pending-message-edits.js','src/message-delivery.jsx','src/message-outbox.jsx','src/pending-delivery-checks.js','src/composer.js','src/conversation-detail.jsx','src/history-window.js','src/chat-scroll.js','src/conversation-rail.jsx','src/shell-panels.jsx','src/api.js','src/state-stream.js','src/draft-journal.js','tests/chat38-protocol-build.mjs','tests/chat38-protocol-browser.mjs','tests/shell-http-fixture.mjs','tests/shell-host.mjs','package-lock.json','build-inputs.lock.json'];
for(const name of sourceFiles)report.source[name]=sha(readFileSync(path.join(root,name)));
const A='chat38-a',B='chat38-b',workspace='/synthetic',scope=id=>JSON.stringify(['fixture-shell-host',workspace,id]);
const unicode='  Unicode café é 東京\nKeep spacing.  ',newer='Private newer draft';
// A native contenteditable fill creates two paragraphs. Compare the serialized
// Markdown, not textarea.value or textContent; textarea edits stay byte-exact.
const composerUnicode=unicode.replace('\n','\n\n');
const long='Deferred retained text — 東京 é\n'+'Synthetic retained detail; no user data. '.repeat(150);
const ref={sessionId:A,part:'messages',id:'long-message',field:'text',digest:sha(long),length:[...long].length};
const attachment={id:'chat38-file',name:'finite.txt',mime:'text/plain',size:6};
const provider={id:'chat38-inert',info:{display_name:'Inert metadata',defaults:{model:'no-inference'},config_fields:[]},configSchema:{fields:[]}};
const catalog={configurationRevision:0,nextMessageRevision:0,providers:[provider],effective:{instance:provider.id,model:'no-inference'}};
const msg=(id,role='user',text=id)=>({id,role,text,createdAt:100,inputId:role==='user'?`input-${id}`:undefined});
const session=(id,title)=>({id,title,sessionKind:'root',workspace,workspaceId:'project',location:{kind:'workspace',path:workspace},status:'idle',historyManaged:true,historyLoaded:true,messages:[],workers:[],questions:[],approvals:[],draftAttachments:[],savedDraft:'',pinned:true});
const seed=(id,status='unknown',extra={})=>({id,commandId:`chat38-original-${id}`,sessionId:A,scope:scope(A),text:'Same label text',status,attachmentIds:[],via:'chat',createdAt:100,...extra});
let state,shell,server,browser,context,page,origin,streams=new Set(),sockets=new Set(),held=[],mode='ready',current='boot',sequence=0,frozenFrame=null;
const bundle=process.env.CHAT38_BUNDLE_DIR;if(!bundle)throw Error('Explicit compiled bundle required');
const pythonExecutable=process.env.CHAT38_PYTHON_EXECUTABLE,chromiumExecutable=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
if(!pythonExecutable||!chromiumExecutable)throw Error('Explicit owner-selected Python and Chromium executables required');
const serverPort=Number(process.env.CHAT38_HTTP_PORT||43907);
assert.ok(Number.isSafeInteger(serverPort)&&serverPort>=0&&serverPort<=65535,'Private loopback port must be valid');
report.staticProvenance={limit:512,served:[],browser:[],failures:[]};
const pendingStaticResponses=new Set();
function failStatic(failure){if(report.staticProvenance.failures.length<report.staticProvenance.limit)report.staticProvenance.failures.push(failure);else report.staticProvenance.omittedFailures=(report.staticProvenance.omittedFailures||0)+1}
function observeStatic(channel,{pathname,status,sha256,finished=true,fromServiceWorker=false,caseId=current}){
 assert.ok(pathname.length<=256,'Bounded static request path');
 const name=pathname==='/'?'index.html':pathname.slice(1),expected=report.build?.assets?.[name];
 const matched=status===200&&typeof expected==='string'&&expected===sha256;
 const rows=report.staticProvenance[channel],found=rows.find(row=>row.path===pathname&&row.status===status&&row.sha256===sha256&&row.fromServiceWorker===fromServiceWorker);
 if(found){found.requests++;found.finishedRequests+=finished?1:0;if(!found.cases.includes(caseId))found.cases.push(caseId);found.finished=found.finishedRequests===found.requests;return found}
 assert.ok(rows.length<report.staticProvenance.limit,'Bounded requested static-path ledger');
 const row={path:pathname,status,sha256:sha256??null,receiptSha256:expected??null,matched,finished,finishedRequests:finished?1:0,fromServiceWorker,requests:1,cases:[caseId]};rows.push(row);
 if(!matched)failStatic({channel,path:pathname,status,sha256:sha256??null,reason:'Static response did not match compiled receipt'});
 return row;
}
async function drainStaticResponses(){while(pendingStaticResponses.size)await Promise.all([...pendingStaticResponses])}
function inspectBrowserStatic(response,caseId){
 const url=new URL(response.url());if(url.origin!==origin||url.pathname.startsWith('/api/'))return;
 const pending=(async()=>{try{observeStatic('browser',{pathname:url.pathname,status:response.status(),sha256:sha(await response.body()),fromServiceWorker:response.fromServiceWorker(),caseId})}catch(error){failStatic({channel:'browser',path:url.pathname.slice(0,256),status:response.status(),reason:error.message,case:caseId})}})();
 pendingStaticResponses.add(pending);pending.finally(()=>pendingStaticResponses.delete(pending));
}
function rawCapacity(phase){
 const guard=process.env.CHAT38_ADMISSION_GUARD,baseline=process.env.CHAT38_ADMISSION_BASELINE;
 if(!guard||!baseline)throw Error('Explicit current admission guard and baseline required');
 let record;
 try{record=JSON.parse(execFileSync(pythonExecutable,[guard,phase,baseline,path.join(out,'admission-'+phase+'.json')],{encoding:'utf8'}))}
 catch(error){try{record=JSON.parse(error.stdout)}catch{record={decision:{admitted:false,reason:'UNREADABLE_GUARD_RESULT',unqualified:true}}}}
 (report.resourcePhases??=[]).push(record);
 if(!record.decision.admitted)throw Object.assign(Error('CAPACITY_INSUFFICIENT_NO_BROWSER: '+record.decision.reason),{capacity:record});
}
function staticFile(req,res){
 const pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
 const file=path.resolve(bundle,'.'+(pathname==='/'?'/index.html':pathname));
 if(!file.startsWith(path.resolve(bundle)+path.sep)||!existsSync(file)||!statSync(file).isFile()){observeStatic('served',{pathname,status:404});res.writeHead(404);res.end('Not found');return}
 const bytes=readFileSync(file),digest=sha(bytes),name=pathname==='/'?'index.html':pathname.slice(1);
 if(report.build?.assets?.[name]!==digest){observeStatic('served',{pathname,status:409,sha256:digest});res.writeHead(409);res.end('Static provenance mismatch');return}
 const served=observeStatic('served',{pathname,status:200,sha256:digest,finished:false});
 res.once('finish',()=>{served.finishedRequests++;served.finished=served.finishedRequests===served.requests});
 const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.ico':'image/x-icon','.svg':'image/svg+xml','.woff2':'font/woff2','.webmanifest':'application/manifest+json'};
 res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});res.end(bytes);
}
const target=()=>state.sessions.find(s=>s.id===state.selectedSessionId);
const composer=()=>page.getByRole('textbox',{name:'Message Amplifier',exact:true});
const editor=()=>page.getByRole('textbox',{name:'Edit your message',exact:true});
const primary=()=>page.locator('[data-part="composer-primary-action"]');
const row=id=>page.locator(`[data-message-id="${id}"]`);
const calls=action=>report.requests.filter(r=>r.case===current&&r.action===action);
const outbox=()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('amplifier.messageOutbox.v1')||'[]'));
const json=(res,body,status=200)=>{if(!res.destroyed){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(body))}};
const peerState=()=>frozenFrame||shell.state();
function emit(){for(const res of streams)res.write(`id: ${++sequence}\nevent: state\ndata: ${JSON.stringify(peerState())}\n\n`)}
async function update(fn){fn();state.revision++;emit();await expect.poll(()=>page.evaluate(()=>window.amplifier.getState().revision)).toBeGreaterThanOrEqual(state.revision)}
function reset(){mode='ready';held=[];state={revision:1,settings:{workspace},runtime:{available:true},view:{mode:'chat',workSurface:'chat',setupJourney:'done',navPinned:false,draft:''},sessions:[session(A,'Protocol original'),session(B,'Protocol other')],workspaces:[{id:'project',name:'Synthetic',path:workspace,available:true}],selectedSessionId:A,selectedWorkspaceId:'project',attachmentDraftId:'1'.repeat(32),draftAttachments:[],canvas:{open:false},setup:{providers:[provider],providersLoadedAt:1,providersWorkspace:workspace},registeredBundles:[],runtimeControl:{[A]:{'configuration.catalog':catalog},[B]:{'configuration.catalog':catalog}}};shell=createShellHttpFixture(()=>state)}
const frame=()=>({hostInstanceId:'fixture-shell-host',stateRevision:state.revision});
async function api(req,res,next){
 const url=new URL(req.url,'http://127.0.0.1');if(!url.pathname.startsWith('/api/'))return next();
 let body;if(req.method==='POST'){let raw='';for await(const part of req){raw+=part;if(raw.length>2e6)throw Error('Bounded fixture input')}body=raw?JSON.parse(raw):{}}
 if(url.pathname==='/api/shell'||url.pathname==='/api/shell/resources'){
  const demandScope=body?.scope||JSON.parse(url.searchParams.get('scope'));
  if(!sameScope(demandScope,shellScope(state))){
   (report.staleReadRefusals??=[]).push({case:current,path:url.pathname,scope:demandScope});
   return json(res,{accepted:false,error:'Synthetic stale navigation read; request current scope.'},409);
  }
 }
 const adapted=shell.response({url:()=>url.href,postDataJSON:()=>body,method:()=>req.method});if(adapted!==undefined)return json(res,adapted);
 if(url.pathname==='/api/events'){res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});res.write(': native inert chat38 SSE\n\n');streams.add(res);res.on('close',()=>streams.delete(res));emit();return}
 if(url.pathname==='/api/state')return json(res,peerState());
 if(url.pathname==='/api/view')return json(res,{accepted:true});
 if(url.pathname==='/api/outputs/media')return json(res,{items:[],overflow:false,mediaRevision:0});
 if(url.pathname==='/api/conversation/detail'){
  report.requests.push({case:current,path:url.pathname,query:Object.fromEntries(url.searchParams)});
  assert.equal(url.searchParams.get('digest'),ref.digest);assert.equal(Number(url.searchParams.get('length')),ref.length);
  return json(res,{error:'Synthetic full text read refused'},409);
 }
 if(url.pathname==='/api/actions'&&req.method==='GET')return json(res,[]);
 if(url.pathname!=='/api/actions'){report.unexpected.push({case:current,path:url.pathname});return json(res,{error:'Unsupported inert endpoint'},403)}
 const command=body.action==='shell.command'?(body.args.command||body.args):body;
 let {action,args={}}=command;if(action==='shell.view.update')action='view.update';
 report.requests.push({case:current,action,id:body.id,args,at:Date.now()});
 if(['conversation.send','message.edit','conversation.retry','session.fork'].includes(action)){
  held.push({res,body:{...body,action,args}});return;
 }
 if(action==='attachment.add'){
  const apply=()=>{target().draftAttachments.push(attachment);state.revision++;emit();json(res,{accepted:true,id:body.id,result:{status:'attached'},...frame()})};
  if(mode==='upload-hold'){held.push({res,body:{...body,action,args},apply});return}return apply();
 }
 if(action==='conversation.delivery'){
  const found=state.sessions.find(s=>s.id===args.sessionId);assert.ok(found);assert.equal(typeof args.inputId,'string');
  const result={sessionId:args.sessionId,inputId:args.inputId,delivery:['check-accepted','wrong-input','wrong-source'].includes(mode)&&args.inputId!=='chat38-original-sentinel'?'accepted':'unknown',source:{workspace:found.workspace,nativeIdentity:found.nativeIdentity||found.id},message:'Synthetic exact receipt. Nothing was sent again.'};
  if(mode==='wrong-input'&&args.inputId!=='chat38-original-sentinel')result.inputId='different-original';
  if(mode==='wrong-source'&&args.inputId!=='chat38-original-sentinel')result.source={workspace,nativeIdentity:'different-native-target'};
  if(mode==='check-hold'){held.push({res,body:{...body,action,args},result});return}
  return json(res,{accepted:true,result,state:shell.state()});
 }
 if(action==='view.update'){
  if(mode==='draft-refused'&&Object.hasOwn(args.patch||{},'draft'))return json(res,{accepted:false,error:'Synthetic draft save refused'},409);
  if(Object.hasOwn(args.patch||{},'draft')){const id=args.sessionId??state.selectedSessionId;const s=state.sessions.find(s=>s.id===id);if(s)s.savedDraft=args.patch.draft;if(id===state.selectedSessionId)state.view={...state.view,...args.patch}}
  else state.view={...state.view,...args.patch};
 }else if(action==='session.select'){assert.ok(state.sessions.some(s=>s.id===args.id));state.selectedSessionId=args.id;state.view={...state.view,draft:target().savedDraft||'',panel:null}}
 else if(action==='capacity.read'){assert.equal(args.sessionId,state.selectedSessionId);return json(res,{accepted:true,result:{observedAt:100,usage:{sessionId:args.sessionId,calls:0,metrics:{},providers:[],coverage:'synthetic-empty'}},...frame()})}
 else if(action==='session.inspect'){assert.equal(args.id,state.selectedSessionId);return json(res,{accepted:true,result:{sessionId:args.id,executionDirectory:workspace,historyDirectory:'/synthetic/history'},...frame()})}
 else if(action==='runtime.control'){assert.equal(args.operation,'configuration.catalog');return json(res,{accepted:true,result:catalog,...frame()})}
 else if(!['attention.read','shell.report','shell.component.report','bundles.list','configuration.defaults','providers.list','appearance.catalog','appearance.preferences.read','theme.list','action.result','session.plans','externalAgents.list','canvas.views.inspect','context.inspect'].includes(action)){
  report.unexpected.push({case:current,action});return json(res,{accepted:false,error:'Effect not implemented by inert producer'},403);
 }
 state.revision++;emit();let result={};
 if(action==='providers.list')result={providers:[provider],loadedAt:1};
 if(action==='configuration.defaults')result={selection:catalog.effective};
 if(action==='bundles.list')result={items:[]};
 json(res,{accepted:true,id:body.id,result,state:peerState(),...frame()});
}
async function start({configure=()=>{},entries=[],width=1440}={}){
 await drainStaticResponses();if(context){await context.close();context=null}if(browser){await browser.close();browser=null}
 await drainStaticResponses();
 for(const h of held)if(!h.res.destroyed)h.res.destroy();for(const s of streams)s.end();streams.clear();frozenFrame=null;reset();configure();
 const caseId=current;
 rawCapacity(current);
 browser=await chromium.launch({headless:true,executablePath:chromiumExecutable,args:['--single-process','--no-zygote','--disable-dev-shm-usage','--disable-gpu']});
 context=await browser.newContext({viewport:{width,height:1000}});await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===origin||['blob:','data:'].includes(u.protocol))return route.continue();report.external.push({case:current,url:u.origin+u.pathname});return route.abort()});
 await context.addInitScript(entries=>{if(!sessionStorage.getItem('chat38-seeded')){sessionStorage.setItem('amplifier.messageOutbox.v1',JSON.stringify(entries));sessionStorage.setItem('chat38-seeded','yes')}},entries);
 page=await context.newPage();page.setDefaultTimeout(6000);page.on('pageerror',e=>report.pageErrors.push({case:caseId,message:e.message}));page.on('response',response=>inspectBrowserStatic(response,caseId));await page.goto(origin,{waitUntil:'domcontentloaded'});await composer().waitFor();await expect.poll(()=>streams.size).toBe(1);await page.waitForFunction(()=>window.amplifier?.getState()?.client?.id);
 assert.equal(await page.evaluate(()=>EventSource.toString().includes('[native code]')),true);
}
async function save(text){await composer().fill(text);await expect.poll(()=>target().savedDraft).toBe(text)}
async function select(id){await update(()=>{state.selectedSessionId=id;state.view={...state.view,panel:null,draft:target().savedDraft||''}});await expect(page.locator('.a-messages')).toHaveAttribute('data-session-id',id)}
async function navigate(id){const title=state.sessions.find(s=>s.id===id).title;const item=page.locator('.a-nav-chat-select').and(page.getByRole('button',{name:title,exact:true}));if(!await item.isVisible())await page.getByRole('button',{name:'Open navigation',exact:true}).click();await item.click();await expect(page.locator('.a-messages')).toHaveAttribute('data-session-id',id)}
async function pending(action='conversation.send'){await expect.poll(()=>held.filter(h=>h.body.action===action).length).toBe(1);return held.find(h=>h.body.action===action)}
async function send(text){await save(text);await primary().click();return pending()}
async function settle(item,{delivery='accepted',refused=false,unknown=false}={}){
 if(refused){json(item.res,{accepted:false,error:'Synthetic input refused'},409);return}
 if(unknown){json(item.res,{error:'Synthetic operation unconfirmed',code:'runtime_pending',...(item.body.action==='conversation.send'?{delivery:'unknown'}:{})},504);return}
 const s=state.sessions.find(s=>s.id===item.body.args.sessionId);s.messages.push({...msg('saved-'+item.body.id,'user',item.body.args.text),inputId:item.body.id,delivery:{status:delivery}});s.draftAttachments=[];state.revision++;emit();json(item.res,{accepted:true,delivery,state:shell.state(),...frame()});
}
async function info(){await page.getByRole('button',{name:'Chat',exact:true}).click();await page.getByRole('button',{name:'Chat info',exact:true}).click();await page.getByText(/Closed delivery items/).waitFor()}
async function enlargeTextAndSpacing(){
 return page.evaluate(()=>{
  const nodes=[...document.querySelectorAll('#amp-one p,#amp-one button,#amp-one textarea,#amp-one [contenteditable=true]')];
  const original=new Map(nodes.map(node=>[node,Number.parseFloat(getComputedStyle(node).fontSize)]));
  const sample=document.querySelector('[data-message-id="u"] .a-message-body p');
  if(!sample)throw Error('Expected ordinary rendered paragraph for positive text override');
  const before=Number.parseFloat(getComputedStyle(sample).fontSize);
  for(const node of nodes){
   node.style.setProperty('font-size',original.get(node)*2+'px','important');
   node.style.setProperty('line-height','1.5','important');
   node.style.setProperty('letter-spacing','.12em','important');
   node.style.setProperty('word-spacing','.16em','important');
   if(node.tagName==='P')node.style.setProperty('margin-bottom','2em','important');
  }
  const style=getComputedStyle(sample),after=Number.parseFloat(style.fontSize);
  return {before,after,ratio:after/before,lineHeight:style.lineHeight,letterSpacing:style.letterSpacing,wordSpacing:style.wordSpacing,paragraphMargin:style.marginBottom};
 });
}
async function snapshot(){return {selected:state.selectedSessionId,draft:await readComposerDraft(composer()),outbox:await outbox(),alerts:await page.getByRole('alert').allTextContents(),focus:await page.evaluate(()=>({name:document.activeElement?.getAttribute('aria-label'),text:document.activeElement?.textContent?.slice(0,160)}))}}
async function check(id,fn){if(selected.size&&!selected.has(id))return;current=id;const record={id,expectedPlanCase:id,tier:'Full App/native HTTP-SSE',startedAt:new Date().toISOString()};let capacityError;try{record.observed=await fn();record.status='PASS'}catch(e){record.status=e.capacity?'BLOCKED_CAPACITY':'FAIL';record.error=e.stack;process.exitCode=e.capacity?76:1;if(e.capacity)capacityError=e}try{record.snapshot=await snapshot()}catch(e){record.snapshotError=e.message}record.finishedAt=new Date().toISOString();report.cases.push(record);writeFileSync(path.join(out,'result.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({id,status:record.status,error:record.error?.split('\n')[0]}));if(capacityError)throw capacityError}
try{
 reset();report.build=JSON.parse(readFileSync(path.join(bundle,'chat38-build-receipt.json'),'utf8'));assert.equal(report.build.status,'built');assert.equal(report.build.compilerServiceStopped,true);
 assert.equal(report.build.freshDestination,true);
 assert.equal(report.build.packageLock,sha(readFileSync(path.join(root,'package-lock.json'))),'Compiled package-lock join');
 assert.equal(report.build.buildInputsLock,sha(readFileSync(path.join(root,'build-inputs.lock.json'))),'Compiled canonical-lock join');
 const prepared=verifyInputs(root,path.join(root,'.build-inputs'));assert.deepEqual(report.build.preparedInputs.source,prepared.source);assert.deepEqual(report.build.preparedInputs.files,prepared.inputs);
 assert.equal(report.build.lockComparisons.length,3);for(const row of report.build.lockComparisons){assert.equal(row.matched,true);assert.equal(row.sha256,sha(readFileSync(path.join(root,row.selected))))}
 const compilerPackage=readFileSync(require.resolve('esbuild/package.json'));assert.equal(report.build.compilerResolved.packageSha256,sha(compilerPackage));assert.equal(report.build.compilerResolved.version,JSON.parse(compilerPackage).version);
 for(const [name,digest] of Object.entries(report.build.sourceFiles))assert.equal(sha(readFileSync(path.join(root,name))),digest,'Compiled source join '+name);
 const observedAssets=Object.fromEntries(Object.entries(inventory(bundle)).filter(([name])=>name!=='chat38-build-receipt.json').map(([name,value])=>[name,value.sha256]));
 assert.ok(Object.keys(observedAssets).length<=512);assert.deepEqual(observedAssets,report.build.assets,'Exact postcompile static output inventory/hash join');
 for(const name of ['index.html','main.js','main.css','graphviz.worker.js','appearance-bootstrap.js','pwa.js','manifest.webmanifest','sw.js','favicon.ico',...report.build.requiredAssets]){
  assert.equal(typeof observedAssets[name],'string','Required asset must be present: '+name);assert.equal(observedAssets[name],report.build.assets[name],'Required compiled/public asset '+name);
 }
 for(const [name,origin] of Object.entries(report.build.publicOrigins)){
  assert.equal(observedAssets[name],origin.sha256,'Generated/copied public output '+name);
  if(!origin.transform)assert.equal(sha(readFileSync(path.join(root,origin.source))),origin.sha256,'Public/prepared source bytes '+origin.source);
 }
 report.provenanceVerified={source:true,preparedInputBytes:true,threeLocks:true,compilerVersion:report.build.compilerResolved.version,assetCount:Object.keys(observedAssets).length,assets:true};
 server=createServer((req,res)=>api(req,res,()=>staticFile(req,res)).catch(e=>{report.unexpected.push({case:current,serverError:e.message});json(res,{error:'Inert producer assertion failed'},500)}));
 server.on('connection',socket=>{sockets.add(socket);socket.on('close',()=>sockets.delete(socket))});await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(serverPort,'127.0.0.1',resolve)});origin='http://127.0.0.1:'+server.address().port;report.origin=origin;report.compilerRunningDuringBrowser=false;
 await check('D-C01',async()=>{await start();await expect(primary()).toHaveAccessibleName('Start voice call');assert.equal(calls('call.start').length,0);return {nativeEventSource:true,emptyVoicePresentationOnly:true}});
 await check('D-C02',async()=>{await start();await composer().fill(unicode);await expect.poll(()=>target().savedDraft).toBe(composerUnicode);await primary().click();const p=await pending();assert.equal(p.body.args.text,composerUnicode);await expect(composer()).toHaveDraft('');await composer().fill(unicode);await expect.poll(()=>target().savedDraft).toBe(composerUnicode);await settle(p);await expect.poll(async()=> (await outbox()).length).toBe(0);await expect(composer()).toHaveDraft(composerUnicode);assert.equal(await page.locator(`[data-input-id="${p.body.id}"]`).count(),1);return {exactSubmittedUnicode:true,paragraphSerialization:'native fill newline => Markdown paragraph separation',oneSend:calls('conversation.send').length,newerIdenticalDraftPreserved:true}});
 await check('D-C03',async()=>{await start({configure:()=>target().draftAttachments=[attachment]});await expect(primary()).toHaveAccessibleName('Send message');await expect(primary()).toBeEnabled();await primary().click();const p=await pending();assert.equal(p.body.args.text,'');assert.deepEqual(p.body.args.attachmentIds,[attachment.id]);await settle(p);await expect.poll(async()=> (await outbox()).length).toBe(0);return {attachmentsOnly:true,exactIds:p.body.args.attachmentIds}});
 await check('D-C04',async()=>{await start();mode='upload-hold';await page.locator('input[type=file][aria-label="Attach files"]').setInputFiles({name:'finite.txt',mimeType:'text/plain',buffer:Buffer.from('finite')});const p=await pending('attachment.add');await expect(page.getByText('Uploading attachments…',{exact:true})).toBeVisible();await expect(primary()).toHaveAccessibleName('Send message');await expect(primary()).toBeDisabled();p.apply();await expect(primary()).toBeEnabled();assert.equal(calls('conversation.send').length,0);return {uploadNeverVoice:true}});
 await check('D-C05',async()=>{await start({configure:()=>{target().historyLoaded=false;target().historyLoading=true;state.view.draft='Ordinary draft'}});await expect(page.getByText('Loading conversation…',{exact:true})).toBeVisible();await expect(primary()).toBeDisabled();await expect(composer()).toHaveDraft('Ordinary draft');return {historyGate:true}});
 await check('D-C06',async()=>{await start({configure:()=>{state.view.draft='Ordinary draft';target().ownership={status:'blocked',reason:'owned',detail:'Synthetic other owner'}}});await expect(page.getByRole('region',{name:'Conversation access'})).toBeVisible();assert.equal(await composer().isEditable(),false);await expect(composer()).toHaveDraft('Ordinary draft');assert.equal(calls('conversation.send').length,0);return {ownershipGate:true}});
 await check('D-C07',async()=>{await start({configure:()=>{target().status='working'}});await expect(primary()).toHaveAccessibleName('Cancel response');await update(()=>target().status='stopping');await expect(primary()).toBeDisabled();await save('Ordinary draft');await expect(primary()).toHaveAccessibleName('Send message');for(const voiceStatus of ['connected','ending']){const p=composerPrimaryAction({voiceStatus});assert.equal(p.action,'call.end');assert.equal(p.disabled,voiceStatus==='ending')}assert.equal(calls('conversation.stop').length,0);assert.equal(calls('call.start').length,0);return {stopPresentation:true,voiceTier:'pure composerPrimaryAction only; no device activation'}});
 await check('D-C08',async()=>{await start();await composer().fill(unicode);await expect.poll(()=>target().savedDraft).toBe(composerUnicode);await navigate(B);await save(newer);await navigate(A);await expect(composer()).toHaveDraft(composerUnicode);await page.reload();await composer().waitFor();await expect(composer()).toHaveDraft(composerUnicode);assert.equal(state.sessions[1].savedDraft,newer);assert.deepEqual(calls('session.select').map(c=>c.args.id),[B,A]);return {privateDraftsAcrossVisibleNavigationAndReload:true}});
 await check('D-C09',async()=>{await start();mode='draft-refused';await composer().fill(unicode);await expect.poll(()=>calls('view.update').filter(c=>c.args.patch?.draft===composerUnicode).length).toBeGreaterThan(0);await expect(page.getByRole('alert').filter({hasText:'Synthetic draft save refused'}).first()).toBeVisible();await expect(composer()).toHaveDraft(composerUnicode);mode='ready';await save(newer);return {failedAutosaveRetainsLocalDraft:true}});
 await check('D-C10',async()=>{await start();await composer().fill(unicode);await expect.poll(()=>target().savedDraft).toBe(composerUnicode);await context.setOffline(true);for(const s of streams)s.destroy();await page.waitForTimeout(250);await expect(composer()).toHaveDraft(composerUnicode);await context.setOffline(false);await expect.poll(()=>streams.size,{timeout:10000}).toBeGreaterThan(0);assert.equal(calls('conversation.send').length,0);return {offlineDraftRetained:true,automaticReplay:0}});
 await check('D-C11',async()=>{const observations=[];for(const delivery of ['queued_for_update','held']){await start();const p=await send('Ordinary draft');await save(newer);await settle(p,{delivery});await expect(page.getByRole('status').filter({hasText:delivery==='held'?'Message retained without sending.':'waiting for the app update'}).first()).toBeVisible();await expect(composer()).toHaveDraft(newer);observations.push({delivery,inputId:p.body.id})}return observations});
 await check('D-C12',async()=>{const outcomes=[];for(const variant of ['refused','unknown']){await start();const p=await send('Ordinary draft');await settle(p,{[variant]:true});await expect(page.locator('.a-message-delivery').filter({hasText:variant==='refused'?'Not sent':'Delivery not confirmed'})).toBeVisible();assert.equal(calls('conversation.send').filter(c=>c.id===p.body.id).length,1);outcomes.push({variant,inputId:p.body.id})}return outcomes});
 await check('D-T01',async()=>{await start();await expect(page.getByRole('heading',{name:'What shall we work on?'})).toBeVisible();await expect(page.getByText('Loading conversation…',{exact:true})).toHaveCount(0);return {emptyNotLoading:true}});
 await check('D-T02',async()=>{await start({configure:()=>target().messages=[msg('anchor','assistant','Stable selectable text')]});await save(newer);await composer().focus();await update(()=>{target().status='working';target().streaming='Arriving synthetic content'});await expect(page.getByText('Arriving synthetic content',{exact:true})).toBeVisible();await expect(composer()).toBeFocused();return {streamingDoesNotStealDraftFocus:true}});
 await check('D-T03',async()=>{await start({configure:()=>{target().historyLoaded=false;target().historyError='Synthetic saved history refused'}});await expect(page.getByRole('alert').filter({hasText:'Synthetic saved history refused'})).toBeVisible();await page.getByRole('button',{name:'Try again',exact:true}).click();assert.equal(calls('session.select').at(-1).args.id,A);assert.equal(calls('conversation.send').length,0);return {passiveRetryExactSession:true}});
 await check('D-T04',async()=>{await start({configure:()=>{target().messages=[msg('retained','assistant','Retained original text')];target().historyActivity={diagnostics:[{code:'scan_limit'},{code:'recovered_backup'}]}}});await expect(page.getByText('Showing a recovered history backup. Original files are unchanged.',{exact:true})).toBeVisible();await expect(page.getByText('Some saved activity is unavailable or outside the loaded window. Conversation text comes from the saved transcript.',{exact:true})).toBeVisible();await expect(row('retained')).toContainText('Retained original text');return {separatePartialBackupNotices:true}});
 await check('D-T05',async()=>{for(const patch of [{historyReadOnlyReason:'Synthetic retained read-only history'},{workspaceAvailable:false}]){await start({configure:()=>Object.assign(target(),patch,{messages:[msg('retained','user','Saved readable text')]})});await expect(row('retained')).toContainText('Saved readable text');await expect(row('retained').getByRole('button',{name:'Edit message',exact:true})).toBeDisabled();assert.equal(await composer().isEditable(),false)}return {readonlyAndUnavailableReadable:true}});
 await check('D-T06',async()=>{await start({configure:()=>target().messages=Array.from({length:20},(_,i)=>msg('rail-'+i,i%2?'assistant':'user','Rail '+i+'\n'+('Saved paragraph. '.repeat(60))))});const first=page.getByRole('button',{name:/Jump to message 1:/});await first.focus();await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');await page.locator('.a-rail-mark[data-turn-id="rail-2"]').focus();await page.keyboard.press('Tab');await page.keyboard.press('Tab');await expect(page.getByRole('button',{name:'Bookmark message',exact:true})).toBeFocused();await page.keyboard.press('Space');const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('amplifier.message-bookmarks.v1')));assert.deepEqual(stored[A],['rail-2']);await page.reload();await composer().waitFor();await expect(page.locator('.a-rail-mark[data-turn-id="rail-2"]')).toHaveAttribute('data-bookmarked','true');return {nativeRailExactMessage:true,bookmark:stored}});
 await check('D-T07',async()=>{for(const variant of ['fork','worker']){await start({configure:()=>{target().parentId=B;target().sessionKind=variant==='worker'?'worker':'root';target().messages=[msg('child-text','assistant','Child saved text')]}});await page.getByRole('button',{name:variant==='worker'?'Open parent chat':'Open original chat',exact:true}).click();await expect(page.locator('.a-messages')).toHaveAttribute('data-session-id',B);assert.equal(calls('session.select').at(-1).args.id,B)}return {exactParentOriginalRoutes:true}});
 await check('D-T08',async()=>{await start({configure:()=>target().messages=[{...msg('long-message','user',long.slice(0,4096)),textDetail:ref}]});await row('long-message').getByRole('button',{name:'Show full text',exact:true}).click();await expect(row('long-message').getByRole('alert')).toContainText('Synthetic full text read refused');await expect(row('long-message').getByRole('button',{name:'Retry loading full text'})).toBeVisible();await expect(row('long-message')).toContainText('Deferred retained text');return {validReference:ref,boundedTextPreserved:true}});
 await check('D-T09',async()=>{await start({configure:()=>target().messages=Array.from({length:30},(_,i)=>msg('read-'+i,i%2?'assistant':'user','Reading '+i+' '+('Retained reading paragraph. '.repeat(45))))});const pane=page.locator('.a-messages');await pane.evaluate(n=>n.scrollTop=n.scrollHeight*.35);await page.waitForTimeout(80);const before=await pane.evaluate(n=>n.scrollTop);await row('read-10').locator('.a-message-body').evaluate(n=>{const walker=document.createTreeWalker(n,NodeFilter.SHOW_TEXT);let text;while((text=walker.nextNode())&&!text.textContent.includes('Reading 10'));if(!text)throw Error('Expected rendered reading text');const r=document.createRange();r.setStart(text,0);r.setEnd(text,7);const s=getSelection();s.removeAllRanges();s.addRange(r)});const selected=await page.evaluate(()=>getSelection().toString());assert.ok(selected);await update(()=>target().messages.push(msg('arrival','assistant','Arriving saved message')));assert.equal(await page.evaluate(()=>getSelection().toString()),selected);const anchorDelta=(await pane.evaluate(n=>n.scrollTop))-before;assert.ok(Math.abs(anchorDelta)<3);await page.getByRole('button',{name:'End & follow',exact:true}).click();await expect.poll(()=>pane.evaluate(n=>n.scrollHeight-n.scrollTop-n.clientHeight)).toBeLessThan(4);return {selected,anchorDelta,explicitLatest:true}});
 await check('D-D01',async()=>{await start({entries:[seed('one','unknown',{closed:true}),seed('two','failed',{closed:true})]});await info();await page.getByText('Closed delivery items (2)',{exact:true}).click();const buttons=page.getByRole('button',{name:'Reopen delivery item',exact:true});const descriptions=await buttons.evaluateAll(ns=>ns.map(n=>({id:n.getAttribute('aria-describedby'),text:document.getElementById(n.getAttribute('aria-describedby'))?.textContent})));assert.notEqual(descriptions[0].id,descriptions[1].id);assert.deepEqual(descriptions.map(d=>d.text),['Same label text','Same label text']);await buttons.first().focus();await page.keyboard.press('Enter');await expect(buttons).toHaveCount(1);await expect(buttons).toBeFocused();const rows=await outbox();assert.equal(rows.find(r=>r.id==='one').closed,false);assert.equal(rows.find(r=>r.id==='two').closed,true);assert.equal(calls('conversation.send').length,0);return {descriptions,originalIds:rows.map(r=>r.commandId),nativeFocus:true}});
 await check('D-D02',async()=>{await start({entries:[seed('one','failed',{closed:true})]});await page.reload();await composer().waitFor();assert.equal((await outbox())[0].closed,true);await info();await page.getByText('Closed delivery items (1)',{exact:true}).click();const reopen=page.getByRole('button',{name:'Reopen delivery item'});await reopen.focus();await page.keyboard.press('Space');const status=page.getByText('All closed delivery items reopened. Nothing was sent again.',{exact:true});await expect(status).toBeFocused();assert.equal(calls('conversation.send').length,0);return {remountRetainsClosed:true,emptyStatusFocus:true}});
 await check('D-D03',async()=>{await start();const p=await send('Ordinary draft');p.res.writeHead(200,{'Content-Type':'application/json','Content-Length':'4096'});p.res.flushHeaders();p.res.write('{"accepted":');setImmediate(()=>p.res.destroy());await expect(page.locator('.a-message-delivery').filter({hasText:'Delivery not confirmed'})).toBeVisible();await page.reload();await composer().waitFor();await expect.poll(()=>calls('conversation.delivery').some(c=>c.args.inputId===p.body.id)).toBe(true);assert.equal(calls('conversation.send').filter(c=>c.id===p.body.id).length,1);return {original:p.body.id,noReplayAcrossReload:true}});
 await check('D-D04',async()=>{await start();const p=await send('Ordinary draft');await settle(p);await expect.poll(async()=> (await outbox()).length).toBe(0);for(const s of streams)s.destroy();await page.reload();await composer().waitFor();assert.equal((await outbox()).length,0);assert.equal(calls('conversation.send').length,1);return {httpAndSSEConvergedThenDisconnectedNoReplay:true,limit:'Both channels carry acceptance; this does not isolate HTTP receipt clearing'}});
 await check('D-D05',async()=>{const entries=[seed('legacy','unknown',{scope:undefined,text:'Synthetic unbound secret'}),seed('auth','unknown',{scope:JSON.stringify(['foreign-history',workspace,A]),text:'Synthetic foreign secret'}),seed('target','unknown',{scope:scope(B),text:'Synthetic target secret'})];await start({entries});for(const text of entries.map(e=>e.text))await expect(page.getByText(text,{exact:true})).toHaveCount(0);assert.equal(calls('conversation.delivery').length,0);assert.deepEqual(await outbox(),JSON.parse(JSON.stringify(entries)));return {syntheticUnboundAndForeignNeverRenderedCheckedOrReplayed:true}});
 await check('D-D06',async()=>{await start({entries:[seed('failed','failed')]});await page.getByRole('button',{name:'Edit message',exact:true}).click();await editor().fill(unicode);await page.getByRole('button',{name:'Save & regenerate',exact:true}).click();const p=await pending();assert.notEqual(p.body.id,'chat38-original-failed');assert.equal(p.body.args.text,unicode);assert.equal(calls('message.edit').length,0);await select(B);await select(A);await expect(page.locator(`[data-input-id="${p.body.id}"]`).getByRole('button',{name:'Edit message',exact:true})).toBeDisabled();assert.equal(calls('conversation.send').length,1);await settle(p);await expect.poll(async()=> (await outbox()).length).toBe(0);return {definitiveFailedFreshCommand:p.body.id,exactCorrectedText:true,noFork:true,pendingRetryLockedAcrossRemount:true}});
 await check('D-D07',async()=>{await start({entries:[seed('unknown')]});await page.getByRole('button',{name:'Retry original submission',exact:true}).waitFor();const before=await outbox();await page.getByRole('button',{name:'Retry original submission',exact:true}).click();await expect(page.getByText(/Sending again could repeat that work/)).toBeVisible();await page.getByRole('button',{name:'Cancel',exact:true}).click();assert.deepEqual(await outbox(),before);assert.equal(calls('conversation.send').length,0);return {unknownOriginalConfirmCancelNoReplay:true}});
 await check('D-D08',async()=>{await start({configure:()=>target().messages=[{...msg('saved-unknown'),delivery:{status:'unknown'}}]});await page.getByRole('button',{name:'Send again',exact:true}).waitFor();await page.getByRole('button',{name:'Send again',exact:true}).click();await expect(page.getByText(/Sending again could repeat that work/)).toBeVisible();await page.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal(calls('conversation.retry').length,0);return {savedUnknownConfirmCancelNoRetry:true}});
 await check('D-D09',async()=>{await start({entries:[seed('unknown'),seed('sentinel','unknown',{text:'Unrelated sentinel'})],configure:()=>mode='wrong-input'});const original=page.locator('[data-input-id="chat38-original-unknown"]');await expect(original.getByRole('alert')).toContainText('Delivery evidence could not be verified');assert.equal((await outbox()).length,2);mode='wrong-source';await original.getByRole('button',{name:'Check delivery',exact:true}).click();await expect(original.getByRole('alert')).toContainText('The delivery source could not be verified');assert.equal((await outbox()).length,2);mode='check-accepted';await original.getByRole('button',{name:'Check delivery',exact:true}).click();await expect.poll(async()=> (await outbox()).map(r=>r.id)).toEqual(['sentinel']);assert.equal((await outbox())[0].commandId,'chat38-original-sentinel');assert.equal(calls('conversation.send').length,0);return {acceptedWrongInputAndWrongSourceClearNeither:true,exactAcceptedOriginalClearsOnlyOriginal:true,sentinelRetained:true}});
 await check('D-E01',async()=>{await start({configure:()=>target().messages=[msg('edit-original')]});await row('edit-original').getByRole('button',{name:'Edit message',exact:true}).click();await editor().fill(unicode);await page.getByRole('button',{name:'Save & regenerate',exact:true}).click();const p=await pending('message.edit');assert.equal(p.body.args.mode,'current');await select(B);await select(A);await expect(editor()).toHaveAttribute('readonly','');await expect(page.getByRole('button',{name:'Cancel',exact:true})).toBeDisabled();await editor().press('Escape');await page.locator('.a-message-editor').evaluate(n=>{n.requestSubmit();n.requestSubmit()});assert.equal(calls('message.edit').length,1);json(p.res,{accepted:false,error:'Synthetic edit refused'},409);await expect(editor()).toBeEditable();await expect(editor()).toHaveValue(unicode);return {sameInputPendingSurvivesRowRemount:true,onlyOneEdit:true}});
 await check('D-E02',async()=>{await start({configure:()=>target().messages=[msg('edit-original')]});await row('edit-original').getByRole('button',{name:'Edit message',exact:true}).click();await editor().fill(unicode);await page.getByRole('button',{name:'Save & regenerate',exact:true}).click();const p=await pending('message.edit');await update(()=>{target().configurationBusy=false;target().historyEdit={operationId:p.body.id,messageId:'edit-original',text:unicode.trim(),phase:'error',error:'Synthetic edit refused'}});json(p.res,{accepted:false,error:'Synthetic edit refused',code:'edit_failed'},409);await expect(row('edit-original').getByRole('alert')).toContainText('Synthetic edit refused');await expect(editor()).toHaveValue(unicode);await select(B);await select(A);await expect(editor()).toHaveValue(unicode);assert.equal(calls('message.edit').length,1);return {structuredEditFailedRefusalKeepsDraft:true,noAutomaticReplayAcrossProducerDrivenRemount:true,unknownClass:'Only genuine lost transport case D-E06'}});
 await check('D-E03',async()=>{await start({configure:()=>target().messages=[msg('edit-original')]});const original=structuredClone(target());await row('edit-original').getByRole('button',{name:'Edit message',exact:true}).click();await editor().fill(unicode);await page.getByLabel('Create a separate chat (fork)').check();await page.getByRole('button',{name:'Create edited chat',exact:true}).click();const p=await pending('message.edit');assert.deepEqual(p.body.args,{sessionId:A,messageId:'edit-original',text:unicode,mode:'fork'});const fork={...session('chat38-edited',original.title+' · edited'),parentId:A,editOrigin:{sessionId:A,messageId:'edit-original'},pinned:false,status:'working',messages:[{...msg('fork-edited-input','user',unicode.trim()),inputId:p.body.id,delivery:{status:'sending'}}]};await update(()=>{state.sessions.push(fork);state.selectedSessionId=fork.id;state.view={...state.view,messageEdit:null,draft:''}});json(p.res,{accepted:true,revision:state.revision,effects:[],state:shell.state()});await expect(editor()).toHaveCount(0);await expect(page.locator('.a-messages')).toHaveAttribute('data-session-id',fork.id);assert.deepEqual(state.sessions.find(s=>s.id===A).messages,original.messages);assert.equal(state.sessions.find(s=>s.id===A).pinned,true);assert.equal(fork.workspace,original.workspace);await expect(row('fork-edited-input')).toContainText('Unicode café');return {exactForkIntent:p.body.args,newSelectedInertFork:fork.id,originalUnchanged:true,limit:'coherent synthetic in-memory state, no real history regeneration'}});
 await check('D-E04',async()=>{await start({configure:()=>{target().messages=[msg('turn-one'),msg('answer-one','assistant'),msg('turn-two'),msg('answer-two','assistant')];target().status='working';target().execution={turns:[{inputId:'input-turn-one',phase:'completed'},{inputId:'input-turn-two',phase:'running'}]}}});await expect(row('answer-two').getByRole('button',{name:/Fork conversation/})).toHaveCount(0);await update(()=>{target().status='idle';target().execution.turns[1].phase='completed'});const original=structuredClone(target());await row('answer-one').getByRole('button',{name:'Fork conversation after turn 1',exact:true}).click();const p=await pending('session.fork');assert.deepEqual(p.body.args,{id:A,afterMessageId:'turn-one'});const fork={...session('chat38-turn-fork',original.title+' · fork'),parentId:A,pinned:false,messages:structuredClone(original.messages.slice(0,2))};await update(()=>{state.sessions.push(fork);state.selectedSessionId=fork.id;state.view={...state.view,messageEdit:null,draft:''}});json(p.res,{accepted:true,revision:state.revision,effects:[],state:shell.state()});await expect(page.locator('.a-messages')).toHaveAttribute('data-session-id',fork.id);assert.deepEqual(state.sessions.find(s=>s.id===A).messages,original.messages);assert.deepEqual(fork.messages.map(m=>m.id),['turn-one','answer-one']);return {chosenCompletedUserMessage:'turn-one',noPartialFork:true,newSelectedInertFork:fork.id}});
 await check('D-E05',async()=>{await start({configure:()=>target().messages=[{...msg('external'),inputOrigin:'scheduler'},{...msg('immutable'),replyTo:{version:2,segments:[{type:'text',text:'Immutable quoted document'}]}}]});await expect(row('external').getByRole('button',{name:'Edit message',exact:true})).toHaveCount(0);await expect(row('immutable').getByRole('button',{name:'Edit message',exact:true})).toBeDisabled();await expect(row('immutable').getByRole('button',{name:'Edit message',exact:true})).toHaveAttribute('title',/Send a correction/);assert.equal(calls('message.edit').length,0);return {externalReadonly:true,immutableCorrectionOnly:true,pendingCancel:'D-E01'}});
 await check('D-U01',async()=>{const observations=[];for(const width of [1440,390,320]){const interfaceDetail=width===1440?'standard':'minimal',density=width===390?'compact':'comfortable',scheme=width===390?'dark':'light';await start({width,configure:()=>{target().messages=[msg('u','user','Ordinary saved text')];state.appearance={namespace:'amplifier.appearance.v2:'+'0'.repeat(32),generation:'chat38-minimal',availability:'disconnected',theme:{id:'reference',name:'Reference',css:''},renderedPreferences:{interfaceDetail,density,scheme}}}});await expect(page.locator('#amp-one')).toHaveAttribute('data-interface-detail',interfaceDetail);await expect(page.locator('#amp-one')).toHaveAttribute('data-density',density);await expect(page.locator('#amp-one')).toHaveAttribute('data-theme-scheme',scheme);const textOverride=width===320?await enlargeTextAndSpacing():null;if(textOverride)assert.equal(textOverride.ratio,2);await save(newer);await row('u').getByRole('button',{name:'Edit message',exact:true}).focus();await page.keyboard.press('Enter');await expect(editor()).toBeFocused();await expect(editor()).toBeInViewport();await editor().press('Escape');await expect(editor()).toHaveCount(0);await expect(composer()).toHaveDraft(newer);const geometry=await page.locator('.a-messages').evaluate(n=>({client:n.clientWidth,scroll:n.scrollWidth}));assert.ok(geometry.scroll<=geometry.client+1);const dangling=await page.locator('[aria-describedby]').evaluateAll(ns=>ns.flatMap(n=>(n.getAttribute('aria-describedby')||'').split(/\s+/).filter(id=>id&&!document.getElementById(id))));assert.deepEqual(dangling,[]);observations.push({width,interfaceDetail,density,scheme,geometry,textOverride})}return {observations,limits:'Selected DOM/native-key/reflow assertions only; not complete appearance, AT, physical input or human acceptance'}});
 await check('D-C13',async()=>{await start();mode='draft-refused';await composer().fill(unicode);await expect.poll(()=>calls('view.update').filter(c=>c.args.patch?.draft===composerUnicode).length).toBeGreaterThan(0);await expect(page.getByRole('alert').filter({hasText:'Synthetic draft save refused'}).first()).toBeVisible();assert.equal(target().savedDraft,'');await page.reload();await expect(page.getByRole('main',{name:'Connect to Amplifier'}).getByRole('alert')).toContainText('Synthetic draft save refused');const journal=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('amplifier.pendingDrafts.v1')));assert.equal(journal.rows.find(r=>r.sessionId===A).text,composerUnicode);mode='ready';await page.getByRole('button',{name:'Retry connection',exact:true}).click();await composer().waitFor();await expect(composer()).toHaveDraft(composerUnicode);assert.equal(calls('conversation.send').length,0);return {unacknowledgedPrivateDraftRetainedDuringRefusedRestore:true,nativeConnectionRetryRestoresWithoutSend:true}});
 await check('D-D10',async()=>{const observations=[];for(const delivery of ['queued_for_update','held']){await start({configure:()=>{target().nextMessageRevision=7;target().interruptionRevision=3}});const p=await send('Ordinary draft');assert.equal(p.body.args.expectedConfigurationRevision,7);assert.equal(p.body.args.expectedInterruptionRevision,3);assert.deepEqual(p.body.args.expectedSource,{workspace,nativeIdentity:A});await save(newer);await settle(p,{delivery});await expect.poll(async()=> (await outbox()).length).toBe(0);await page.reload();await composer().waitFor();await expect(page.getByRole('status').filter({hasText:delivery==='held'?'Message retained without sending.':'waiting for the app update'}).first()).toBeVisible();await expect(composer()).toHaveDraft(newer);observations.push({delivery,inputId:p.body.id,configurationRevision:7,interruptionRevision:3});assert.equal(calls('conversation.send').filter(c=>c.id===p.body.id).length,1)}return observations});
 await check('D-D11',async()=>{await start({entries:[seed('source')],configure:()=>mode='check-hold'});const p=await pending('conversation.delivery');await update(()=>target().nativeIdentity='chat38-native-replacement');await expect(page.getByText('Same label text',{exact:true})).toHaveCount(0);json(p.res,{accepted:true,result:{...p.result,delivery:'accepted'},state:shell.state()});await page.waitForTimeout(80);assert.equal((await outbox()).length,1);assert.equal((await outbox())[0].commandId,'chat38-original-source');mode='ready';await update(()=>delete target().nativeIdentity);await expect(page.getByText('Same label text',{exact:true})).toBeVisible();assert.equal(calls('conversation.send').length,0);return {departedReceiptCannotClearOriginal:true,noReplacementTargetEffect:true}});
 await check('D-D12',async()=>{await start({configure:()=>{target().nextMessageRevision=7;target().interruptionRevision=3}});const p=await send('Ordinary draft');assert.equal(p.body.args.expectedConfigurationRevision,7);assert.equal(p.body.args.expectedInterruptionRevision,3);json(p.res,{accepted:false,error:'Next message settings changed. Review them before sending.'},409);await expect(page.locator('.a-message-delivery').filter({hasText:'Not sent'})).toBeVisible();assert.equal(calls('conversation.send').length,1);const original=(await outbox())[0];assert.equal(original.expectedConfigurationRevision,7);assert.equal(original.expectedInterruptionRevision,3);await update(()=>{target().nextMessageRevision=8;target().interruptionRevision=4});held=[];await page.getByRole('button',{name:'Retry',exact:true}).click();const retry=await pending();assert.notEqual(retry.body.id,p.body.id);assert.equal(retry.body.args.expectedConfigurationRevision,8);assert.equal(retry.body.args.expectedInterruptionRevision,4);await settle(retry);return {original:p.body.id,retry:retry.body.id,explicitFreshRevisionRetry:true}});
 await check('D-U02',async()=>{await start({width:390,entries:[seed('minimal-unknown')],configure:()=>{state.appearance={namespace:'amplifier.appearance.v2:'+'0'.repeat(32),generation:'chat38-delivery-minimal',availability:'disconnected',theme:{id:'reference',name:'Reference',css:''},renderedPreferences:{interfaceDetail:'minimal',density:'compact',scheme:'dark'}}}});await expect(page.locator('#amp-one')).toHaveAttribute('data-interface-detail','minimal');await expect(page.locator('#amp-one')).toHaveAttribute('data-density','compact');await expect(page.locator('#amp-one')).toHaveAttribute('data-theme-scheme','dark');await save(newer);const retry=page.getByRole('button',{name:'Retry original submission',exact:true});await retry.waitFor();await retry.focus();await page.keyboard.press('Enter');const cancel=page.getByRole('button',{name:'Cancel',exact:true});await expect(page.getByText(/Sending again could repeat that work/)).toBeVisible();await cancel.focus();await page.keyboard.press('Enter');await expect(page.getByRole('button',{name:'Send this message again',exact:true})).toHaveCount(0);await expect(composer()).toHaveDraft(newer);assert.equal(calls('conversation.send').length,0);assert.equal(calls('conversation.retry').length,0);return {nativeUnknownConsequenceCancelMinimal:true,exactPassiveOriginal:calls('conversation.delivery').map(c=>c.args)}});
 await check('D-E06',async()=>{await start({configure:()=>target().messages=[msg('unknown-edit')]});await row('unknown-edit').getByRole('button',{name:'Edit message',exact:true}).click();await editor().fill(unicode);await page.getByRole('button',{name:'Save & regenerate',exact:true}).click();const p=await pending('message.edit');frozenFrame=structuredClone(shell.state());const original=state.sessions.find(s=>s.id===A);original.configurationBusy=true;original.historyEdit={operationId:p.body.id,messageId:'unknown-edit',text:unicode.trim(),phase:'working'};state.revision++;p.res.writeHead(200,{'Content-Type':'application/json','Content-Length':'4096'});p.res.flushHeaders();p.res.write('{"accepted":');setImmediate(()=>p.res.destroy());await expect(row('unknown-edit').getByRole('alert')).toContainText(/connection to Amplifier was interrupted|Edit delivery could not be confirmed/);assert.equal(calls('message.edit').length,1);const clientPending=await page.evaluate(()=>window.amplifier.getState().sessions.find(s=>s.id==='chat38-a').configurationBusy||false);assert.equal(clientPending,false,'Positive control: accepted edit state is not yet visible to this client');const controls=await page.locator('.a-message-editor').evaluate(n=>({readOnly:n.querySelector('textarea').readOnly,submitDisabled:n.querySelector('button[type=submit]').disabled,text:n.textContent}));report.unknownEditControlObservation={...controls,clientPending,commandId:p.body.id,serverPending:original.historyEdit};frozenFrame=null;await update(()=>{});await select(B);await select(A);await expect(editor()).toHaveValue(unicode);await expect(editor()).toHaveAttribute('readonly','');assert.equal(calls('message.edit').length,1);assert.equal(controls.submitDisabled,true,'Unknown edit admission must not expose ordinary fresh Save replay before canonical reconciliation');await expect(page.getByRole('button',{name:'Delivery unconfirmed',exact:true})).toBeDisabled();await update(()=>{original.configurationBusy=false;original.historyEdit={...original.historyEdit,operationId:'different-operation',phase:'error'}});await expect(editor()).toHaveAttribute('readonly','');await update(()=>{original.historyEdit={...original.historyEdit,operationId:p.body.id,messageId:'different-message'}});await expect(editor()).toHaveAttribute('readonly','');await update(()=>{original.historyEdit={...original.historyEdit,messageId:'unknown-edit',error:'Exact original edit refused'}});await expect(editor()).toBeEditable();await expect(editor()).toHaveValue(unicode);assert.equal(calls('message.edit').length,1);return {unknownEditReplayFencedAcrossRemount:true,wrongOperationAndMessageCannotUnlock:true,exactTerminalReceiptUnlocks:true}});
 await check('D-E07',async()=>{
  const variants=[],kinds=process.env.CHAT38_FORK_VARIANT?[process.env.CHAT38_FORK_VARIANT]:['workspace','managed'];
  for(const kind of kinds){
  assert.ok(['workspace','managed'].includes(kind),'Only the frozen fork-location variants are allowed');
  const managed=kind==='managed',sourceId=managed?'11111111-1111-4111-8111-111111111111':A;
  const forkId=managed?'22222222-2222-4222-8222-222222222222':'33333333-3333-4333-8333-333333333333';
  await start({configure:()=>{
   const source=target();source.messages=[msg('fork-original')];
   if(managed){
    Object.assign(source,{id:sourceId,workspace:`/synthetic-managed/chats/${sourceId}/files`,workspaceId:null,location:{kind:'managed'},runtimeSessionId:sourceId,nativeIdentity:sourceId});
    state.selectedSessionId=sourceId;state.selectedWorkspaceId=null;state.runtimeControl[sourceId]={'configuration.catalog':catalog};
   }
  }});
  await save(newer);
  const original=structuredClone(target());
  await row('fork-original').getByRole('button',{name:'Edit message',exact:true}).click();
  await editor().fill(unicode);await page.getByLabel('Create a separate chat (fork)').check();
  await page.getByRole('button',{name:'Create edited chat',exact:true}).click();
  const p=await pending('message.edit');
  assert.deepEqual(p.body.args,{sessionId:sourceId,messageId:'fork-original',text:unicode,mode:'fork'},'Validate the actual complete request before publishing a canonical fork');
  assert.equal(calls('conversation.send').length,0,'No Send is allowed before publishing the canonical fork, including the expected failing baseline');
  frozenFrame=structuredClone(shell.state());
  const fork={...session(forkId,original.title+' · edited'),parentId:sourceId,
   editOrigin:{sessionId:sourceId,messageId:'fork-original'},runtimeSessionId:forkId,nativeIdentity:forkId,pinned:false,status:'working',
   workspace:managed?`/synthetic-managed/chats/${forkId}/files`:original.workspace,
   workspaceId:managed?null:original.workspaceId,location:managed?{kind:'managed'}:{kind:'workspace',path:original.workspace},
   messages:[{...msg('fork-bound-input','user',unicode.trim()),inputId:p.body.id,delivery:{status:'sending'}}]};
  if(managed)assert.notEqual(fork.workspace,original.workspace,'Managed producer allocates a distinct target folder');
  else assert.equal(fork.workspace,original.workspace);
  state.sessions.push(fork);state.selectedSessionId=fork.id;state.selectedWorkspaceId=fork.workspaceId;state.view={...state.view,messageEdit:null,draft:''};state.revision++;
  p.res.writeHead(200,{'Content-Type':'application/json','Content-Length':'4096'});p.res.flushHeaders();p.res.write('{"accepted":');setImmediate(()=>p.res.destroy());
  await expect(row('fork-original').getByRole('alert')).toContainText(/connection to Amplifier was interrupted|Edit delivery could not be confirmed/);
  await expect(editor()).toHaveAttribute('readonly','');
  frozenFrame=null;await update(()=>{});
  await expect(page.locator('.a-messages')).toHaveAttribute('data-session-id',fork.id);
  assert.equal(state.sessions.find(s=>s.id===sourceId).historyEdit,undefined,'Fork does not publish a current-edit receipt on its source');
  await navigate(sourceId);
  await expect(composer()).toHaveDraft(newer);
  const edit=row('fork-original').getByRole('button',{name:'Edit message',exact:true});
  const locked=await edit.isDisabled();
  const observation={kind,commandId:p.body.id,editOrigin:fork.editOrigin,forkInput:fork.messages[0].inputId,sourceWorkspace:original.workspace,targetWorkspace:fork.workspace,sourceLocation:original.location,targetLocation:fork.location,targetRuntimeId:fork.runtimeSessionId,targetNativeId:fork.nativeIdentity,sourceHasHistoryEdit:false,sourceEditDisabled:locked};
  (report.forkUnknownObservations??=[]).push(observation);
  await expect(edit).toBeEnabled();await edit.click();await expect(editor()).toBeEditable();
  await expect(editor()).toHaveValue(original.messages[0].text);
  assert.deepEqual(state.sessions.find(s=>s.id===sourceId).messages,original.messages);
  assert.equal(calls('message.edit').filter(c=>c.id===p.body.id).length,1,'Returning and explicitly opening Edit never resends the uncertain command');
  assert.equal(calls('conversation.send').length,0);
  variants.push({...observation,exactCanonicalForkReconciles:true,originalUnchanged:true,noReplay:true,draftKept:true});
  }
  assert.equal(calls('message.edit').length,kinds.length,'Each explicit fork-location variant has one distinct inert command only');
  return {variants,limit:'Managed allocation is represented by canonical fields and distinct synthetic folders only; no actual host storage or model work.'};
 });
 await check('D-E08',async()=>{
  const variants=[];
  for(const transport of ['partial-ack','structured-rejection']){
  const a=msg('off-a'),b=msg('off-b');
  await start({configure:()=>target().messages=[a,b]});await save(newer);
  const requestCursor=report.requests.length;
  const variantCalls=action=>report.requests.slice(requestCursor).filter(request=>request.case===current&&request.action===action);
  await row(a.id).getByRole('button',{name:'Edit message',exact:true}).click();await editor().fill(unicode);
  await page.getByRole('button',{name:'Save & regenerate',exact:true}).click();
  const first=await pending('message.edit');frozenFrame=structuredClone(shell.state());
  const source=target();source.configurationBusy=true;source.historyEdit={operationId:first.body.id,messageId:a.id,text:unicode.trim(),phase:'working'};state.revision++;
  if(transport==='partial-ack'){
   first.res.writeHead(200,{'Content-Type':'application/json','Content-Length':'4096'});first.res.flushHeaders();first.res.write('{"accepted":');setImmediate(()=>first.res.destroy());
   await expect(row(a.id).getByRole('alert')).toContainText(/connection to Amplifier was interrupted|Edit delivery could not be confirmed/);
  }
  frozenFrame=null;await update(()=>{});
  await expect(editor()).toHaveAttribute('readonly','');
  await update(()=>{source.messages=[b]});await expect(row(a.id)).toHaveCount(0);
  await composer().focus();
  const viewWrites=calls('view.update').length;
  await update(()=>{source.configurationBusy=false;source.historyEdit={...source.historyEdit,phase:'error',error:'Exact offloaded A refused'}});
  const originalError=page.getByRole('alert').filter({hasText:'Edit to message off-a'});
  await expect(originalError).toHaveCount(1);await expect(originalError).toContainText('Protocol original');await expect(originalError).toContainText(A);await expect(originalError).toContainText('Exact offloaded A refused');
  if(transport==='structured-rejection')json(first.res,{accepted:false,error:'Exact offloaded A refused',code:'edit_failed'},409);
  await update(()=>{});
  await expect(originalError).toHaveCount(1);await expect(row(b.id).getByRole('alert')).toHaveCount(0);
  assert.equal(calls('view.update').length,viewWrites,'Passive failure delivery neither writes private drafts nor navigates');
  await expect(composer()).toBeFocused();await expect(composer()).toHaveDraft(newer);
  await row(b.id).getByRole('button',{name:'Edit message',exact:true}).click();await editor().fill('Independent B edit');
  await page.getByRole('button',{name:'Save & regenerate',exact:true}).click();
  await expect.poll(()=>held.filter(h=>h.body.action==='message.edit').length).toBe(2);
  const second=held.filter(h=>h.body.action==='message.edit')[1];
  assert.notEqual(second.body.id,first.body.id);assert.equal(second.body.args.messageId,b.id);
  await update(()=>{source.configurationBusy=true;source.historyEdit={operationId:second.body.id,messageId:b.id,text:'Independent B edit',phase:'working'}});
  await update(()=>{source.configurationBusy=false;source.historyEdit={...source.historyEdit,phase:'error',error:'Exact B refused'}});
  json(second.res,{accepted:false,error:'Exact B refused',code:'edit_failed'},409);
  await expect(editor()).toBeEditable();await expect(row(b.id).getByRole('alert')).toContainText('Exact B refused');
  await expect(row(b.id).getByRole('alert')).not.toContainText('Exact offloaded A refused');await expect(originalError).toHaveCount(1);
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  await composer().focus();await update(()=>{source.messages=[a,b]});
  await expect(composer()).toBeFocused();await expect(composer()).toHaveDraft(newer);
  const edit=row(a.id).getByRole('button',{name:'Edit message',exact:true});
  const observation={transport,requestCursor,aCommand:first.body.id,bCommand:second.body.id,finalHistoryEdit:source.historyEdit,aEditDisabled:await edit.isDisabled(),originalAppError:await originalError.textContent(),originalErrorCount:await originalError.count()};
  (report.offloadedUnknownObservations??=[]).push(observation);
  await expect(edit).toBeEnabled();await edit.click();await expect(editor()).toBeEditable();await expect(editor()).toHaveValue(a.text);
  assert.equal(calls('message.edit').filter(c=>c.id===first.body.id).length,1);
  assert.equal(calls('message.edit').filter(c=>c.id===second.body.id).length,1);
  assert.equal(variantCalls('message.edit').length,2);assert.equal(variantCalls('conversation.send').length,0);
  variants.push({...observation,editCommandDelta:variantCalls('message.edit').length,offloadedATerminalRetainedAcrossBEdit:true,noReplay:true,draftAndPassiveFocusKept:true});
  }
  assert.equal(calls('message.edit').length,variants.length*2,'Both transport variants retain their distinct commands in the case ledger');
  assert.equal(calls('conversation.send').length,0);
  return {variants,limit:'Hook checks separately assert a late known structured rejection remains rejected; HTTP uses the literal409 producer and actual App feedback channel.'};
 });
 await drainStaticResponses();assert.deepEqual(report.staticProvenance.failures,[]);
 for(const name of ['index.html','main.js','main.css'])assert.ok(report.staticProvenance.browser.some(row=>row.path===(name==='index.html'?'/':'/'+name)&&row.matched),'Actual browser received compiled '+name);
 assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.unexpected,[]);assert.deepEqual(report.external,[]);
}catch(e){report.setupFailure=e.stack;process.exitCode=1}
finally{
 for(const h of held)if(!h.res.destroyed)h.res.destroy();
 await drainStaticResponses();if(context){await context.close();report.closure.contextAwaited=true;context=null}
 if(browser){await browser.close();report.closure.browserAwaited=true}
 await drainStaticResponses();
 await Promise.all([...streams].map(response=>new Promise(resolve=>{if(response.closed){resolve();return}response.once('close',resolve);response.end()})));
 report.closure.nativeSSEOpen=streams.size;
 if(server){await new Promise(resolve=>server.close(resolve));report.closure.staticServerAwaited=true}report.closure.socketsOpen=sockets.size;
 if(report.staticProvenance.failures.length||report.staticProvenance.served.some(row=>!row.finished)){report.staticProvenance.closedWithMismatch=true;process.exitCode=1}
 report.finishedAt=new Date().toISOString();report.pass=report.cases.filter(c=>c.status==='PASS').length;report.fail=report.cases.filter(c=>c.status==='FAIL').length;
 writeFileSync(path.join(out,'result.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({pass:report.pass,fail:report.fail,setupFailure:report.setupFailure,closure:report.closure}));
}
