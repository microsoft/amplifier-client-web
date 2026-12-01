// Full public App normal HTTP/native EventSource. Every effect is inert before wire.
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {createShellHttpFixture} from './shell-http-fixture.mjs';
import './composer-test-helpers.mjs';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
const output=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/chat38-model-new-app';await mkdir(output,{recursive:true});
const root=fileURLToPath(new URL('../',import.meta.url));
const initial=()=>({revision:1,settings:{workspace:'/synthetic',bundle:'work'},runtime:{available:true},view:{workSurface:'chat',setupJourney:'done',navPinned:true,panel:null,draft:'',newSessionDraft:{workspace:'/synthetic'}},sessions:[],workspaces:[{id:'synthetic',name:'Synthetic workspace',path:'/synthetic',available:true}],selectedSessionId:null,selectedWorkspaceId:'synthetic',registeredBundles:[{value:'work',label:'Work'}],setup:{providers:[{id:'fixture',module:'provider-fixture',config:{default_model:'literal-model'}}],providersLoadedAt:1,providersRequestedWorkspace:'/synthetic',providersWorkspace:'/synthetic'},draftDefaults:{'["/synthetic",""]':{phase:'ready',bundle:'work',effective:{instance:'fixture',model:'literal-model'},providers:[{id:'fixture'}]}},canvas:{open:false}});
const externalAgent={id:'remote',label:'Remote assistant',participation:'shared',participants:[{id:'remote',label:'Remote assistant'},{id:'second',label:'Second assistant'}]};
let state=initial(),shell=createShellHttpFixture(()=>state),streams=new Set(),pendingResponses=new Set(),vite,browser,context,page;
const report={kind:'chat38-E-FULL_APP_HTTP_NATIVE_SSE_INERT',base:'adb88f38975321c05fba4e5733c46e541d6a0f80',cases:[],commands:[],forbidden:[],pageErrors:[],sseOpened:0,sseFrames:0,closure:[],limits:['Loopback controlled HTTP/native SSE full App, not actual backend/external account/provider/model.','No real creation/send/permission/tool effects.','Full shared appearance/AT/human acceptance remains unqualified.']};
const selectedCases=process.env.CHAT38_CASES?.split(',');
const snapshot=()=>shell.state();
const json=(res,value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value))};
const emit=()=>{state={...state,revision:state.revision+1};for(const res of streams){res.write('event: state\ndata: '+JSON.stringify(snapshot())+'\n\n');report.sseFrames++}};
try{
 vite=await createServer({configFile:false,root,cacheDir:output+'/vite-cache',server:{host:'127.0.0.1',port:43910,strictPort:true,hmr:false},optimizeDeps:{include:['react','react-dom/client','react/jsx-dev-runtime']},plugins:[{name:'chat38-E-inert-http',configureServer(server){server.middlewares.use(async(req,res,next)=>{
  const url=new URL(req.url,'http://fixture');if(!url.pathname.startsWith('/api/'))return next();
  try{
   if(url.pathname==='/api/events'){report.sseOpened++;res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});streams.add(res);req.on('close',()=>streams.delete(res));res.write('event: state\ndata: '+JSON.stringify(snapshot())+'\n\n');report.sseFrames++;return}
   pendingResponses.add(res);res.once('close',()=>pendingResponses.delete(res));
   let text='';for await(const chunk of req)text+=chunk;const body=text?JSON.parse(text):{};
   const basic=shell.response({url:()=>url.href,postDataJSON:()=>body});if(basic!==undefined)return json(res,basic);
   if(url.pathname==='/api/state')return json(res,snapshot());if(url.pathname==='/api/actions'&&req.method==='GET')return json(res,[]);
   if(url.pathname==='/api/actions'){
    report.commands.push(body);
    if(['shell.report','shell.view.update','client.viewReport','client.update','appearance.preferences.read'].includes(body.action))return json(res,{accepted:true,result:{}});
    if(body.action==='view.update'){state={...state,view:{...state.view,...body.args.patch}};emit();return json(res,{accepted:true,state:snapshot(),result:{patch:body.args.patch}})}
    if(body.action==='externalAgents.list')return json(res,{accepted:true,result:{agents:[{id:'remote',label:'Remote assistant'},{id:'second',label:'Second assistant'}]}});
    if(body.action==='theme.list')return json(res,{accepted:true,result:{items:[],errors:[]}});
    if(body.action==='bundles.list')return json(res,{accepted:true,result:{items:state.registeredBundles}});
    if(body.action==='session.inspect')return json(res,{accepted:true,result:{sessionId:body.args.sessionId,externalAgent,status:'error'}});
    report.forbidden.push(body.action);return json(res,{accepted:false,error:'Inert fixture refuses '+body.action},403);
   }
   if(req.method==='POST'&&url.pathname==='/api/view')return json(res,{accepted:true});
   report.forbidden.push(req.method+' '+url.pathname);return json(res,{accepted:false,error:'No such fixture route'},403);
  }catch(error){report.forbidden.push('middleware:'+error.message);if(!res.headersSent)json(res,{accepted:false,error:'Fixture error'},500);else res.end()}
 })}}]});await vite.listen();
 // Chromium single-process mode can exit when its sole context closes. Keep
 // one ordinary browser and sequential isolated contexts, with bounded renderers.
 browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--renderer-process-limit=1']});
 const origin=vite.resolvedUrls.local[0];
 async function scene(id,setup,run){
  if(selectedCases&&!selectedCases.includes(id))return;
  // Close the prior client and its pending shell requests before replacing the
  // exact attachment producer. Different cases must not share an attached client.
  const pendingClosed=[...pendingResponses].map(res=>new Promise(done=>res.once('close',done)));
  await context?.close();for(const res of streams)res.end();streams.clear();await Promise.all(pendingClosed);
  state=initial();setup?.();shell=createShellHttpFixture(()=>state);
  context=await browser.newContext({viewport:{width:1440,height:1000}});
  await context.route('**/*',route=>new URL(route.request().url()).origin===new URL(origin).origin?route.continue():(report.forbidden.push('off-origin'),route.abort()));
  page=await context.newPage();page.setDefaultTimeout(10000);page.on('pageerror',error=>report.pageErrors.push(error.message));const row={id,status:'running',commandStart:report.commands.length};report.cases.push(row);
  try{await page.goto(origin);await expect(page.locator('#amp-one[data-app-connection="connected"]')).toBeVisible();await run();row.status='PASS';row.observed={selectedSessionId:state.selectedSessionId,commands:report.commands.slice(row.commandStart),sseOpened:report.sseOpened}}catch(error){row.status='FAIL';row.error=error.stack;row.text=(await page.locator('body').innerText()).slice(0,18000);throw error}
 }
 await scene('A01',null,async()=>{
  const composer=page.getByRole('textbox',{name:'Message Amplifier',exact:true});
  for(const [index,name] of ['Summarize a file','Draft an email','Organize my notes'].entries()){
   if(index){state.view={...state.view,draft:''};emit();await composer.fill('')}
   const starter=page.getByRole('button',{name:new RegExp('^'+name)});await expect(starter).toBeVisible();await starter.focus();await page.keyboard.press('Enter');await expect(composer).toBeFocused();await expect(composer).toContainText(index===0?'Summarize the file I attach.':index===1?'Help me draft an email.':'Help me organize my notes');
   await composer.fill('Private edited résumé');await expect(composer).toContainText('Private edited résumé');
  }
  assert.equal(report.commands.some(row=>['session.create','conversation.send'].includes(row.action)),false);
 });
 await scene('A02-workspace',()=>{state.view.newSessionDraft={workspace:'',externalAgentId:'remote'};state.selectedWorkspaceId=null},async()=>{
  const composer=page.getByRole('textbox',{name:'Message Amplifier',exact:true});await composer.fill('Private external text');await page.getByRole('button',{name:'Send message',exact:true}).click();await expect(page.getByText('Choose an existing workspace before starting a chat with an external agent.',{exact:true})).toBeVisible();await expect(composer).toContainText('Private external text');await expect(page.getByRole('button',{name:'Add attachments',exact:true})).toHaveCount(0);assert.equal(report.commands.some(row=>['session.create','conversation.send'].includes(row.action)),false);
 });
 await scene('A02-quote',()=>{
  const id='external-chat';state.selectedSessionId=id;state.sessions=[{id,title:'Synthetic external chat',sessionKind:'root',workspace:'/synthetic',workspaceId:'synthetic',status:'idle',externalAgent,historyManaged:true,historyLoaded:true,messages:[],workers:[]}];
  state.view.messageReply={version:1,sessionId:id,id:'reply',messageId:'source-message',text:'Synthetic private quote'};
 },async()=>{
  const composer=page.getByRole('textbox',{name:'Message Amplifier',exact:true});await composer.fill('Private external quotation');await page.getByRole('button',{name:'Send message',exact:true}).click();await expect(page.getByText('This agent currently accepts text messages. Remove attachments or quotations before sending.',{exact:true})).toBeVisible();await expect(composer).toContainText('Private external quotation');assert.equal(report.commands.some(row=>['session.create','conversation.send'].includes(row.action)),false);
 });
 await scene('A02-attachments',()=>{
  const id='external-chat';state.selectedSessionId=id;state.sessions=[{id,title:'Synthetic external attachment chat',sessionKind:'root',workspace:'/synthetic',workspaceId:'synthetic',status:'idle',externalAgent:{id:'remote',label:'Remote assistant'},historyManaged:true,historyLoaded:true,messages:[],workers:[],draftAttachments:[{id:'a'.repeat(32),name:'synthetic.txt',mime:'text/plain',size:12}]}];
 },async()=>{
  const composer=page.getByRole('textbox',{name:'Message Amplifier',exact:true});await composer.fill('Private external attachment message');await page.getByRole('button',{name:'Send message',exact:true}).click();await expect(page.getByText('This agent currently accepts text messages. Remove attachments or quotations before sending.',{exact:true})).toBeVisible();await expect(composer).toContainText('Private external attachment message');await expect(page.getByRole('button',{name:'Add attachments',exact:true})).toHaveCount(0);assert.equal(report.commands.some(row=>['session.create','conversation.send'].includes(row.action)),false);
 });
 await scene('A03',()=>{
  state.selectedSessionId='external-chat';state.sessions=[{id:'external-chat',title:'Synthetic external chat',sessionKind:'root',workspace:'/synthetic',workspaceId:'synthetic',status:'error',error:'Synthetic external connection failed',externalAgent,historyManaged:true,historyLoaded:true,messages:[{id:'reply-one',role:'assistant',text:'Synthetic first response',agentId:'remote',agentLabel:'Remote assistant'},{id:'reply-two',role:'assistant',text:'Synthetic second response',agentId:'second',agentLabel:'Second assistant'}],workers:[]}];
 },async()=>{
  await expect(page.getByText('Synthetic first response',{exact:true})).toBeVisible();await expect(page.getByText('Synthetic second response',{exact:true})).toBeVisible();await expect(page.getByText('Everyone in this chat can reply. Address an agent by name when useful.',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Model and reasoning settings',exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'Conversation bundle',exact:true})).toHaveCount(0);assert.equal(report.commands.slice(report.cases.at(-1).commandStart).some(row=>['runtime.control','providers.list','providers.models'].includes(row.action)),false);
 });
 assert.ok(report.sseOpened>=report.cases.length);assert.deepEqual(report.forbidden,[]);assert.deepEqual(report.pageErrors,[]);report.status='PASS';
}catch(error){report.status='FAIL';report.error=error.stack;throw error}
finally{
 for(const [resource,close,present] of [['context',()=>context.close(),!!context],['browser',()=>browser.close(),!!browser],['nativeSSE',async()=>{for(const res of streams)res.end();streams.clear()},true],['vite',()=>vite.close(),!!vite]]){const item={resource,attempted:present,closed:false};report.closure.push(item);if(present)try{await close();item.closed=true}catch(error){item.error=error.message}}
 if(report.closure.some(x=>x.attempted&&!x.closed))report.status='FAIL';await writeFile(output+'/result.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({output,status:report.status,cases:report.cases.map(x=>[x.id,x.status]),forbidden:report.forbidden,pageErrors:report.pageErrors,closure:report.closure}));
}
