// Finite Settings17 AI remainder, not a live provider/server acceptance suite.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {chromium,expect} from '@playwright/test';
const output=resolve(process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/settings17-ai-evidence');
await mkdir(output,{recursive:true});
const frozen=JSON.parse(await readFile('tests/settings17-ai-cases.json','utf8'));
const captured=JSON.parse(await readFile('tests/fixtures/model-options-depth.json','utf8'));
const [openai,anthropic]=captured.providers;
const configurationTarget={kind:'global'};
const operationKey=(action,id='',target=configurationTarget)=>(target.kind==='global'?'global':'workspace:'+target.workspaceId)+'\n'+action+':'+id;
const catalogKey=id=>'fixture-account:'+id;
const row=(id='one',patch={})=>({id,module:'provider-openai',sharedCatalogKey:catalogKey(id),credentialsConfigured:true,enabled:true,config:{default_model:'gpt-6-luna'},...patch});
const catalog={phase:'ready',models:openai.models,provenance:'configured',metadata:{configSchema:{fields:openai.fields}}};
const base=(editor={},providers=[row()],extra={},entry=catalog)=>({revision:1,client:{hostInstanceId:'settings17-ai-inert'},view:{aiConnectionEditor:{step:'list',...editor}},setup:{configurationTarget,providers,providersLoadedAt:1,operations:{},...extra},modelCatalogs:providers.some(provider=>provider.sharedCatalogKey===catalogKey('one'))?{[catalogKey('one')]:entry}:{}});
const providerState=(config={},options={})=>{
 const s=base({},options.providers||[row(),row('two')],options.setup,options.catalog);
 const d={id:'one',selectionKey:'one',module:'provider-openai',source:'',config:JSON.stringify(config),model:'gpt-6-luna',scope:'global',credentialMode:'private',detailOpen:true,dirty:true,...options.editor};
 s.view.providerEditor=d;
 if(options.target?.kind==='workspace'){
  s.view.configurationDrafts={['workspace:'+options.target.workspaceId]:{providerEditor:d}};
  s.setup.configurationTarget=options.target;
 }
 return s;
};
const compiled=await build({entryPoints:['tests/settings17-ai-fixture.jsx'],bundle:true,write:false,format:'iife',platform:'browser',resolveExtensions:['.js','.jsx','.json'],loader:{'.css':'empty'}});
let state,calls=[],wireLog=[],sequence=0,mountSequence=0,mode='refuse',held=[],streams=new Set();
const report={packet:'settings17-ai',source:frozen.source,domainSHA256:frozen.domainSHA256,tier:frozen.tier,cases:[],pageErrors:[],unexpectedNetwork:[],closure:{},limits:frozen.limits};
const reads=['providers.list','providers.decisionModels','routing.list','modules.diagnostics','view.update'];
const allowed={
 'AI-W01':[...reads,'settings.connection.start','settings.connection.select'],
 'AI-W02':[...reads,'providers.save','providers.credentials'],
 'AI-W03':reads,'AI-W04':[...reads,'providers.reorder','providers.remove'],
 'AI-W05':[...reads,'providers.save','providers.models','providers.finishSetup'],
 'AI-S01':[],'AI-S02':[],'AI-S03':[],'AI-S04':[],'AI-S05':[],
 'AI-P01':reads,'AI-P02':reads,'AI-P03':[...reads,'providers.save'],
 'AI-P04':[...reads,'providers.save','providers.reorder','providers.remove'],
 'AI-P05':[...reads,'providers.schema'],
 'AI-M01':['view.update'],'AI-M02':[],
 'AI-M03':[...reads,'providers.test','providers.credentials'],
 'AI-M04':[...reads,'providers.testMessage']
};
const json=(res,value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value))};
function publish(changes){
 const delta={baseRevision:state.revision,revision:state.revision+1,changes:[]};
 delta.changes=[{path:['revision'],value:delta.revision},...changes];
 const replace=(obj,path,value)=>{if(!path.length)return value;const [key,...tail]=path;return {...obj,[key]:replace(obj?.[key],tail,value)}};
 for(const patch of delta.changes)state=replace(state,patch.path,patch.value);
 for(const stream of streams)stream.write('event: state-delta\ndata: '+JSON.stringify(delta)+'\n\n');
}
function op(name,args,id,phase,error){
 const key=operationKey(name,['providers.credentials','providers.schema'].includes(name)?args.module:args.id||'',args.configurationTarget);
 publish([{path:['setup','operations',key],value:{commandId:id,phase,configurationTarget:args.configurationTarget||configurationTarget,error,updatedAt:Date.now()/1000}}]);
}
const server=createServer(async(req,res)=>{
 try{
  const path=new URL(req.url,'http://fixture').pathname;
  if(path==='/fixture/events'){
   res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});res.write(': inert producer\n\n');streams.add(res);req.on('close',()=>streams.delete(res));return;
  }
  if(path==='/fixture.js'){res.writeHead(200,{'Content-Type':'text/javascript'});res.end(compiled.outputFiles[0].text);return}
  if(path==='/'){res.writeHead(200,{'Content-Type':'text/html'});res.end('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Settings17 AI inert fixture</title><div id="fixture"></div><script src="/fixture.js"></script></html>');return}
  if(path==='/favicon.ico'){res.writeHead(204);res.end();return}
  if(path!=='/api/actions'){report.unexpectedNetwork.push(req.method+' '+path);json(res,{accepted:false,error:'Unadvertised fixture route'},404);return}
  let text='';for await(const chunk of req)text+=chunk;
  const {action,args}=JSON.parse(text),id='settings17-ai-'+(++sequence),call={action,args,id};calls.push(call);wireLog.push(call);
  if(action==='view.update'){
   publish(Object.entries(args.patch).map(([key,value])=>({path:['view',key],value})));
   json(res,{accepted:true,stateRevision:state.revision,hostInstanceId:state.client.hostInstanceId});return;
  }
  if(['providers.list','providers.decisionModels','routing.list','modules.diagnostics'].includes(action)){json(res,{accepted:true});return}
  if(['settings.connection.start','settings.connection.select'].includes(action)){
   const key=args.configurationTarget?.kind==='workspace'?'workspace:'+args.configurationTarget.workspaceId:null;
   const editor=action.endsWith('start')?{step:'services'}:{step:'connect',id:'inert-new',module:args.module,credentialMode:'auto',scope:args.scope};
   const credentialCheck=action.endsWith('select')?{operationId:id+'-credential',action:'providers.credentials'}:undefined;
   publish([{path:key?['view','configurationDrafts',key,'aiConnectionEditor']:['view','aiConnectionEditor'],value:editor},
    ...(credentialCheck?[{path:['setup','operations',operationKey('providers.credentials',args.module,args.configurationTarget)],value:{commandId:credentialCheck.operationId,phase:'queued',configurationTarget:args.configurationTarget}}]:[])]);
   json(res,{accepted:true,result:{editor,credentialCheck},stateRevision:state.revision,hostInstanceId:state.client.hostInstanceId});return;
  }
  if(mode==='hold-message'&&action==='providers.testMessage'){held.push({res,action,args,id});return}
  if(mode==='accept-memory'&&['providers.save','providers.remove','providers.reorder','providers.models','providers.finishSetup','providers.testMessage','providers.credentials'].includes(action)){
   json(res,{accepted:true,operationId:id});return;
  }
  json(res,{accepted:false,status:409,error:'Inert fixture refused '+action},409);
 }catch(error){json(res,{accepted:false,error:error.message},500)}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const url='http://127.0.0.1:'+server.address().port;
let browser,context,page;
async function show(kind,next,target=configurationTarget){
 await page.evaluate(()=>window.quiesceFixture());
 state=structuredClone(next);state.client.hostInstanceId='settings17-ai-inert-'+(++mountSequence);calls=[];mode='refuse';
 state.setup.operations=Object.fromEntries(Object.entries(state.setup.operations||{}).map(([key,value])=>[key.includes('\n')?key:operationKey(key.slice(0,key.indexOf(':')),key.slice(key.indexOf(':')+1),value.configurationTarget||target),value]));
 const generation=await page.evaluate(({state,kind,target})=>window.mountFixture(state,kind,target),{state,kind,target});
 await expect(page.locator('main')).toHaveAttribute('data-generation',String(generation));
 await expect(page.getByRole('button',{name:'Fixture anchor',exact:true})).toBeVisible();
 await page.waitForFunction(({revision,generation})=>window.committed?.revision>=revision&&window.committed.generation===generation,{revision:state.revision,generation});
}
async function delta(changes){publish(changes);await page.waitForFunction(revision=>window.committed?.revision>=revision,state.revision)}
async function settle(call,phase='ready',error){await page.waitForFunction(id=>window.receivedACKs.includes(id),call.id);op(call.action,call.args,call.id,phase,error);await page.waitForFunction(revision=>window.committed?.revision>=revision,state.revision)}
async function check(id,run){
 const definition=frozen.cases.find(row=>row[0]===id);assert.ok(definition,'case frozen before execution');
 const record={id,group:definition[1],expected:definition[2],status:'RUNNING'};report.cases.push(record);
 const start=wireLog.length;
 try{await run();await page.evaluate(()=>window.quiesceFixture());assert.ok(wireLog.slice(start).every(call=>allowed[id].includes(call.action)),'per-case effect allowlist');record.status='PASS';record.observed={calls:structuredClone(wireLog.slice(start)),localCalls:await page.evaluate(()=>window.localCalls),ax:await page.locator('main').ariaSnapshot()}}
 catch(error){record.status='FAIL';record.error=error.stack;record.observed={calls:structuredClone(wireLog.slice(start)),ax:await page.locator('main').ariaSnapshot()};console.error(id+': '+error.message)}
}
const find=action=>calls.filter(c=>c.action===action);
async function last(action,count=1){await expect.poll(()=>find(action).length).toBe(count);return find(action).at(-1)}
async function nativeTo(locator,{enter=false,max=50}={}){
 await page.getByRole('button',{name:'Fixture anchor',exact:true}).focus();
 for(let i=0;i<max;i++){
  await page.keyboard.press('Tab');
  if(await locator.evaluate(node=>node===document.activeElement)){if(enter)await page.keyboard.press('Enter');return}
 }
 throw Error('Native Tab did not reach '+await locator.getAttribute('id'));
}
async function openChecks(){await page.getByText('Account and connection checks',{exact:true}).click()}
try{
 browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--disable-dev-shm-usage']});
 context=await browser.newContext({viewport:{width:frozen.width,height:950},serviceWorkers:'block'});
 await context.route('**/*',route=>{
  const request=route.request(),parsed=new URL(request.url());
  if(parsed.origin===url&&['/','/fixture.js','/fixture/events','/api/actions','/favicon.ico'].includes(parsed.pathname)&&['GET','POST'].includes(request.method()))return route.continue();
  report.unexpectedNetwork.push(request.method()+' '+request.url());return route.abort();
 });
 await context.routeWebSocket('**/*',socket=>{report.unexpectedNetwork.push('WebSocket '+socket.url());socket.close()});
 page=await context.newPage();page.setDefaultTimeout(7000);
 context.on('page',popup=>{if(popup!==page){report.unexpectedNetwork.push('Unexpected popup');void popup.close()}});
 page.on('pageerror',error=>report.pageErrors.push(error.message));
 await page.addInitScript(()=>{
  window.copies=[];window.copyFails=false;
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.copies.push(value);if(window.copyFails)throw Error('Inert clipboard denied')}}});
 });
 await page.goto(url);await page.waitForFunction(()=>window.fixtureReady&&window.streamReady);
 await check('AI-W01',async()=>{
  await show('ai',{...base({},[],{}),setup:{configurationTarget,providers:[],operations:{}}});
  await expect(page.getByRole('status').filter({hasText:'Loading AI connections'})).toBeVisible();
  await delta([{path:['setup','operations',operationKey('providers.list')],value:{phase:'error',error:'Inert read unavailable',configurationTarget}}]);
  await nativeTo(page.getByRole('button',{name:'Retry loading connections'}),{enter:true});await last('providers.list',2);
  assert.deepEqual(find('providers.list').at(-1).args,{scope:'global',configurationTarget});
  await delta([{path:['setup','providersLoadedAt'],value:1},{path:['setup','operations'],value:{}}]);
  await nativeTo(page.getByRole('button',{name:'Connect AI',exact:true}),{enter:true});await last('settings.connection.start');
  await expect(page.getByRole('heading',{name:'Which service would you like to use?'})).toBeVisible();
  await page.getByRole('button',{name:/^OpenAI API/}).click();await last('settings.connection.select');
  assert.equal(find('settings.connection.select')[0].args.module,'provider-openai');
  const selected=find('settings.connection.select')[0];
  await delta([{path:['setup','credentialCheck'],value:{module:'provider-openai',commandId:selected.id+'-credential',checkedAt:1,available:false}},{path:['setup','operations',operationKey('providers.credentials','provider-openai')],value:{commandId:selected.id+'-credential',phase:'ready',configurationTarget}}]);
  await expect(page.getByRole('button',{name:'Back',exact:true})).toBeEnabled();
  await page.getByRole('button',{name:'Back',exact:true}).click();
  await page.getByRole('button',{name:'Other provider or custom endpoint'}).click();
  assert.deepEqual(await page.evaluate(()=>window.localCalls.at(-1)),{name:'navigate',value:'providers'});
  assert.equal(find('providers.save').length,0);
 });
 await check('AI-W02',async()=>{
  for(const credentialMode of ['environment','github-cli','private']){
   const module=credentialMode==='github-cli'?'provider-github-copilot':'provider-openai',s=base({step:'connect',id:'new',module,credentialMode:'auto'},[],{credentialCheck:{module,commandId:'credential-1',checkedAt:1,available:true,envVar:'INERT_KEY_NAME',githubCliAvailable:credentialMode==='github-cli'},operations:{['providers.credentials:'+module]:{commandId:'credential-1',phase:'ready',configurationTarget}}});
   await show('ai',s);
   const label=credentialMode==='environment'?'Use the key already on this host':credentialMode==='github-cli'?'Use GitHub CLI sign-in':'Use a different key';
   const radio=page.getByRole('radio',{name:new RegExp(label)});
   await radio.click();await expect(radio).toBeChecked();
   if(credentialMode==='private')await page.getByLabel('API key',{exact:true}).fill('inert-not-a-credential');
   mode='accept-memory';await page.getByRole('button',{name:'Save and check connection'}).click();const save=await last('providers.save');
   assert.deepEqual(save.args,{id:'new',module,config:{},scope:'global',configurationTarget,...(credentialMode==='environment'?{apiKeyEnv:'INERT_KEY_NAME'}:credentialMode==='github-cli'?{useGitHubCli:true}:{apiKey:'inert-not-a-credential'})});
   await settle(save,'error','Inert credential check refused');await expect(page.getByRole('alert')).toContainText('credential check refused');
   if(credentialMode==='private')await expect(page.getByLabel('API key',{exact:true})).toHaveValue('inert-not-a-credential');
   assert.ok(find('view.update').every(c=>!JSON.stringify(c.args).includes('inert-not-a-credential')));
  }
  await delta([{path:['setup','credentialCheck'],value:null},{path:['setup','operations',operationKey('providers.credentials','provider-openai')],value:{phase:'error',commandId:'credential-2',error:'Inert host check unavailable',configurationTarget}}]);
  await expect(page.getByText('The host key check did not finish. Your choices are kept.',{exact:true})).toBeVisible();
  mode='refuse';await page.getByRole('button',{name:'Check host key again'}).click();await last('providers.credentials');
  await expect(page.getByRole('alert')).toContainText('Inert fixture refused providers.credentials');
 });
 await check('AI-W03',async()=>{
  const module='provider-chat-completions';
  await show('ai',base({step:'connect',id:'local',module,baseUrl:'bad',credentialMode:'private'},[],{credentialCheck:{module,commandId:'c',checkedAt:1,available:false},operations:{['providers.credentials:'+module]:{commandId:'c',phase:'ready',configurationTarget}}}));
  await expect(page.getByRole('button',{name:'Save and check connection'})).toBeDisabled();
  await page.getByLabel('API base URL',{exact:true}).fill('http://inert.invalid/v1');
  await page.getByLabel('API key (optional)',{exact:true}).fill('inert-private-draft');
  await expect(page.getByRole('button',{name:'Save and check connection'})).toBeEnabled();
  await page.getByRole('button',{name:'Leave fixture'}).click();await expect(page.getByRole('alertdialog')).toBeVisible();
  await page.getByRole('button',{name:'Keep settings open'}).press('Enter');
  await expect(page.getByLabel('API key (optional)',{exact:true})).toHaveValue('inert-private-draft');
  await delta([{path:['setup','credentialCheck'],value:{module,commandId:'c-late',checkedAt:2,available:true,envVar:'INERT_LATE'}},{path:['setup','operations',operationKey('providers.credentials',module)],value:{commandId:'c-late',phase:'ready',configurationTarget}}]);
  await expect(page.getByLabel('API key (optional)',{exact:true})).toHaveValue('inert-private-draft');
  await page.getByRole('button',{name:'Back',exact:true}).click();await expect(page.getByRole('heading',{name:'Which service would you like to use?'})).toBeVisible();
  await delta([{path:['view','aiConnectionEditor','step'],value:'connect'}]);
  await expect(page.getByLabel('API key (optional)',{exact:true})).toHaveValue('inert-private-draft');
  await expect(page.getByLabel('API base URL',{exact:true})).toHaveValue('http://inert.invalid/v1');
  assert.equal(find('providers.save').length,0);assert.ok(!JSON.stringify(state).includes('inert-private-draft'));
 });
 await check('AI-W04',async()=>{
  await show('ai',base({},[row('one'),row('decision',{config:{chat_enabled:false}}),row('two'),row('disabled',{enabled:false})]));
  const preferred=page.getByLabel('Preferred chat connection',{exact:true});assert.deepEqual(await preferred.locator('option').evaluateAll(nodes=>nodes.map(n=>n.value)),['one','two']);
  await preferred.selectOption('two');const order=await last('providers.reorder');
  assert.deepEqual(order.args,{ids:['two','one','decision'],expectedIds:['one','decision','two'],scope:'global',configurationTarget});
  await expect(page.getByRole('alert')).toContainText('refused providers.reorder');
  await expect(preferred).toHaveValue('one');assert.deepEqual(state.setup.providers.map(p=>p.id),['one','decision','two','disabled']);
  await page.getByRole('button',{name:/^one.*gpt-6-luna/}).click();
  await page.getByRole('button',{name:'Remove connection'}).click();await last('providers.remove');
  await expect(page.getByRole('alert')).toContainText('refused providers.remove');
  mode='accept-memory';await page.getByRole('button',{name:'Remove connection'}).click();const remove=await last('providers.remove',2);
  await delta([{path:['setup','providers'],value:state.setup.providers.filter(p=>p.id!=='one')}]);await settle(remove);
  await expect(page.getByText('Connection removed. Chats that used it will need a replacement connection when resumed.')).toBeVisible();
  await page.evaluate(()=>window.quiesceFixture());
  await delta([{path:['setup','providersLoadedAt'],value:2}]);
  await expect(page.getByText('Connection removed. Chats that used it will need a replacement connection when resumed.')).toBeVisible();
 });
 await check('AI-W05',async()=>{
  const module='provider-openai';
  await show('ai',base({step:'connect',id:'one',module,credentialMode:'environment',initializeRouting:false},[],{credentialCheck:{module,commandId:'c',checkedAt:1,available:true,envVar:'INERT_KEY_NAME'},operations:{['providers.credentials:'+module]:{commandId:'c',phase:'ready',configurationTarget}}}));
  mode='accept-memory';await page.getByRole('button',{name:'Save and check connection'}).click();const saved=await last('providers.save');
  await delta([{path:['setup','providers'],value:[row()]}]);await settle(saved);
  const models=await last('providers.models');assert.deepEqual(models.args,{id:'one',scope:'global',configurationTarget});
  await delta([{path:['modelCatalogs',catalogKey('one')],value:catalog}]);await settle(models);
  await page.getByRole('button',{name:'Enter an exact model ID'}).click();await page.getByRole('textbox',{name:'Model',exact:true}).fill('inert/exact-id');
  mode='accept-memory';await page.getByRole('button',{name:'Finish setup',exact:true}).click();const finish=await last('providers.finishSetup');
  assert.deepEqual(finish.args,{id:'one',model:'inert/exact-id',scope:'global',initializeRouting:false,configurationTarget});await settle(finish);
  await nativeTo(page.getByRole('button',{name:'Return to chat',exact:true}),{enter:true});
  assert.deepEqual(await page.evaluate(()=>window.localCalls.at(-1)),{name:'return-chat'});
  assert.ok(calls.every(c=>['providers.list','providers.decisionModels','routing.list','providers.save','providers.models','providers.finishSetup','view.update','modules.diagnostics'].includes(c.action)));
 });
 await check('AI-S01',async()=>{
  await show('signin',{...base(),fixtureLogin:{status:'starting',authMode:'chatgpt_codex'}});
  await expect(page.getByRole('status')).toContainText('Getting your sign-in code');
  await nativeTo(page.getByRole('button',{name:'Cancel sign-in'}),{enter:true});assert.deepEqual(await page.evaluate(()=>window.localCalls.at(-1)),{name:'cancel'});
  await delta([{path:['fixtureBusy'],value:true},{path:['fixtureLogin'],value:{status:'waiting',authMode:'chatgpt_codex'}}]);
  await expect(page.getByRole('button',{name:'Cancel sign-in'})).toBeDisabled();await expect(page.getByRole('textbox')).toHaveCount(0);assert.equal(calls.length,0);
 });
 await check('AI-S02',async()=>{
  await page.evaluate(()=>{window.copyFails=true;window.copies=[]});
  await show('signin',{...base(),fixtureLogin:{status:'waiting',authMode:'chatgpt_codex',deviceCode:'INERT-123',url:'https://auth.example.invalid/device'}});
  await expect(page.getByRole('status').filter({hasText:'Select the code to copy'})).toBeVisible();
  const code=page.getByLabel('1. Copy your sign-in code',{exact:true});await expect(code).toHaveAttribute('readonly','');await nativeTo(code);
  assert.equal(await code.evaluate(n=>n.selectionEnd-n.selectionStart),9);
  await page.evaluate(()=>window.copyFails=false);await page.keyboard.press('Tab');await expect(page.getByRole('button',{name:'Copy sign-in code'})).toBeFocused();await page.keyboard.press('Enter');
  await expect(page.getByRole('status').filter({hasText:'Copied to your clipboard.'})).toBeVisible();
  const link=page.getByRole('link',{name:'Open ChatGPT'});await expect(link).toHaveAttribute('href','https://auth.example.invalid/device');await expect(link).toHaveAttribute('target','_blank');await expect(link).toHaveAttribute('rel','noopener noreferrer');
  assert.deepEqual(await page.evaluate(()=>window.copies),['INERT-123','INERT-123']);
 });
 await check('AI-S03',async()=>{
  for(const status of ['completed','expired','denied','cancelled']){
   await show('signin',{...base(),fixtureLogin:{status,authMode:'chatgpt_codex',...(status==='expired'||status==='denied'?{error:'Inert '+status}:{})}});
   if(status==='completed'){await expect(page.getByRole('status')).toContainText('Signed in successfully.');await expect(page.getByRole('button',{name:'Try sign-in again'})).toHaveCount(0)}
   else{await expect(page.getByRole(status==='cancelled'?'status':'alert')).toContainText(status==='cancelled'?'Sign-in was cancelled':'Inert '+status);await nativeTo(page.getByRole('button',{name:'Try sign-in again'}),{enter:true});assert.deepEqual(await page.evaluate(()=>window.localCalls.at(-1)),{name:'retry'})}
  assert.equal(calls.length,0);
  }
 });
 await check('AI-S04',async()=>{
  for(const unsafe of ['javascript:alert(1)','http://inert.invalid/','https://user:pass@inert.invalid/','https://inert.invalid/#fragment','https://inert.invalid/?access_token=INERT']){
   await show('signin',{...base(),fixtureLogin:{status:'waiting',authMode:'chatgpt_plan',url:unsafe}});await expect(page.getByRole('link',{name:'Continue with ChatGPT'})).toHaveCount(0);
  }
  await page.evaluate(()=>window.copies=[]);
  await show('signin',{...base(),fixtureActive:false,fixtureLogin:{status:'waiting',deviceCode:'INERT-A',authMode:'chatgpt_codex'}});
  assert.deepEqual(await page.evaluate(()=>window.copies),[]);
  await delta([{path:['fixtureActive'],value:true}]);await expect.poll(()=>page.evaluate(()=>window.copies)).toEqual(['INERT-A']);
  await delta([{path:['fixtureActive'],value:false},{path:['fixtureLogin','deviceCode'],value:'INERT-B'}]);
  assert.deepEqual(await page.evaluate(()=>window.copies),['INERT-A']);await delta([{path:['fixtureActive'],value:true}]);await expect.poll(()=>page.evaluate(()=>window.copies)).toEqual(['INERT-A','INERT-B']);
  await delta([{path:['fixtureLogin','url'],value:'https://auth.example.invalid/'}]);assert.deepEqual(await page.evaluate(()=>window.copies),['INERT-A','INERT-B']);
 });
 await check('AI-S05',async()=>{
  await show('signin',{...base(),fixtureLogin:{status:'waiting',authMode:'chatgpt_plan',url:'https://auth.example.invalid/authorize'}});
  const choice=page.getByLabel('ChatGPT connection',{exact:true});assert.deepEqual(await choice.locator('option').evaluateAll(nodes=>nodes.map(n=>n.value)),['chatgpt_codex','chatgpt_plan']);
  await choice.selectOption('chatgpt_plan');await nativeTo(page.getByText('Using a remote host, such as Spark?',{exact:true}),{enter:true});
  await expect(page.getByRole('link',{name:'Remote-host sign-in guide'})).toHaveAttribute('href',/self-hosted-vms/);
  await expect(page.getByRole('link',{name:'Continue with ChatGPT'})).toHaveAttribute('href','https://auth.example.invalid/authorize');
  await delta([{path:['fixtureLogin'],value:{status:'completed',authMode:'chatgpt_plan',account:{authMode:'chatgpt_plan',connected:true,planEnabled:false}}}]);
  await expect(page.getByRole('status')).toContainText('Plan access needs permission.');await expect(page.getByText('You’re using your ChatGPT plan',{exact:true})).toHaveCount(0);
  await nativeTo(page.getByRole('button',{name:'Enable ChatGPT plan access'}),{enter:true});
  assert.deepEqual(await page.evaluate(()=>window.localCalls.at(-1)),{name:'enable-plan'});
  await delta([{path:['fixtureLogin'],value:{status:'completed',authMode:'chatgpt_plan',showPlanWelcome:true,account:{authMode:'chatgpt_plan',connected:true,planEnabled:true}}}]);
  await expect(page.getByRole('link',{name:'Manage usage'})).toHaveAttribute('href','https://chatgpt.com/settings/usage');
  await nativeTo(page.getByRole('button',{name:'Got it'}),{enter:true});await expect(page.getByText('You’re using your ChatGPT plan',{exact:true})).toHaveCount(0);assert.deepEqual(await page.evaluate(()=>window.localCalls.at(-1)),{name:'welcome'});assert.equal(calls.length,0);
 });
 await check('AI-P01',async()=>{
  await show('provider',providerState({reasoning_effort:'future-saved'}));
  const effort=page.getByLabel('Reasoning Effort',{exact:true});await expect(effort).toHaveValue('future-saved');await expect(effort).toHaveAccessibleDescription(openai.fields[1].prompt);
  assert.deepEqual(await effort.locator('option').evaluateAll(nodes=>nodes.map(n=>n.value)),['','future-saved',...openai.fields[1].choices]);
  for(const value of ['',...openai.fields[1].choices]){await effort.selectOption(value);await expect.poll(()=>JSON.parse(state.view.providerEditor.config).reasoning_effort).toBe(value||null)}
  const bool=page.getByLabel('Enable long context',{exact:true});await expect(bool).toHaveAccessibleDescription(openai.fields[2].prompt);
  for(const value of ['true','false','']){await bool.selectOption(value);await expect.poll(()=>JSON.parse(state.view.providerEditor.config).enable_long_context).toBe(value===''?undefined:value==='true')}
  const s=providerState({cache_stable_region_ttl_1h:true},{editor:{module:'provider-anthropic',model:'claude-fable-5-2'},providers:[row('one',{module:'provider-anthropic'})],catalog:{phase:'ready',provenance:'configured',models:anthropic.models,metadata:{configSchema:{fields:anthropic.fields}}}});
  await show('provider',s);
  const nullable=page.getByLabel('1-Hour Cache TTL (Stable Regions)',{exact:true});
  await expect(nullable).toHaveAccessibleDescription(anthropic.fields[3].prompt);
  for(const value of ['','true','false']){await nullable.selectOption(value);await expect.poll(()=>JSON.parse(state.view.providerEditor.config).cache_stable_region_ttl_1h).toBe(value===''?undefined:value==='true')}
  await expect(page.getByLabel('1M Context Window',{exact:true})).toBeVisible();
  await page.getByRole('textbox',{name:'Default model',exact:true}).fill('claude-haiku-3-fixture');
  await expect(page.getByLabel('1M Context Window',{exact:true})).toHaveCount(0);await expect(page.getByLabel('Reasoning Effort',{exact:true})).toHaveCount(0);
  assert.equal(find('providers.schema').length,0);assert.equal(find('providers.save').length,0);
 });
 await check('AI-P02',async()=>{
  await show('provider',providerState());
  const baseURL=page.getByLabel('API Base URL',{exact:true});await expect(baseURL).toHaveAttribute('placeholder','https://api.openai.com/v1');
  await baseURL.fill('https://endpoint.example.invalid/v1');await expect.poll(()=>JSON.parse(state.view.providerEditor.config).base_url).toBe('https://endpoint.example.invalid/v1');
  await page.getByRole('textbox',{name:'Default model',exact:true}).fill('unlisted/exact');await expect(page.getByLabel('Enable long context',{exact:true})).toHaveCount(0);await expect(page.getByText('Saved selection: unlisted/exact (not in the catalog)',{exact:true})).toBeVisible();
  await page.getByRole('textbox',{name:'Default model',exact:true}).fill('');await expect(page.getByLabel('Reasoning Effort',{exact:true})).toHaveCount(0);
  await expect(baseURL).toHaveValue('https://endpoint.example.invalid/v1');await baseURL.fill('');await expect.poll(()=>JSON.parse(state.view.providerEditor.config).base_url).toBe(undefined);
 });
 await check('AI-P03',async()=>{
  await show('provider',providerState());await page.getByRole('button',{name:'Show advanced configuration'}).click();
  const jsonInput=page.getByLabel('Provider configuration (JSON)',{exact:true}),save=page.getByRole('button',{name:'Save provider',exact:true});
  for(const invalid of ['{','[]','null']){await jsonInput.fill(invalid);await expect(jsonInput).toHaveAttribute('aria-invalid','true');await expect(save).toBeDisabled();await expect(jsonInput).toHaveAccessibleDescription(/JSON/)}
  const text='{"nested":{"array":[1,false,{"text":"synthetic"}]},"base_url":"https://inert.invalid/v1"}';await jsonInput.fill(text);await expect(save).toBeEnabled();await save.click();const saved=await last('providers.save');
  assert.deepEqual(saved.args,{id:'one',module:'provider-openai',config:{...JSON.parse(text),default_model:'gpt-6-luna'},scope:'global',configurationTarget});
  await expect(page.getByRole('alert')).toContainText('refused providers.save');await expect(jsonInput).toHaveValue(text);await expect(page.getByRole('textbox',{name:'Default model',exact:true})).toHaveValue('gpt-6-luna');
  assert.equal(find('providers.schema').length,0);assert.equal(find('providers.models').length,0);
  const before=find('view.update').length;
  await jsonInput.fill('{"nested":{"password":"inert-not-a-real-secret"}}');await expect(save).toBeDisabled();await expect(jsonInput).toHaveAccessibleDescription(/private API key field/);assert.equal(find('view.update').length,before);
  await jsonInput.fill('{"nested":{"password":"${INERT_NAME}"}}');await expect(save).toBeEnabled();
  await expect.poll(()=>JSON.parse(state.view.providerEditor.config).nested.password).toBe('${INERT_NAME}');
 });
 await check('AI-P04',async()=>{
  const target={kind:'workspace',workspaceId:'inert-workspace'};
  for(const scope of ['local','project']){
   await show('provider',providerState({},{target,editor:{scope}}),target);
   const scopeInput=page.getByRole('combobox',{name:'Save in',exact:true});await expect(scopeInput).toHaveValue(scope);
   await page.getByRole('button',{name:'Save provider',exact:true}).click();const save=await last('providers.save');assert.equal(save.args.scope,scope);assert.deepEqual(save.args.configurationTarget,target);assert.ok(!('sessionId' in save.args));
  }
  await page.getByRole('button',{name:'Preference order',exact:true}).click();await page.getByRole('combobox',{name:'Position of two'}).selectOption('0');
  await page.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal(find('providers.reorder').length,0);
  await page.getByRole('button',{name:'Preference order',exact:true}).click();await page.getByRole('button',{name:'Move two up',exact:true}).click();await page.getByRole('button',{name:'Save order',exact:true}).click();
  const order=await last('providers.reorder');assert.deepEqual(order.args,{ids:['two','one'],expectedIds:['one','two'],scope:'project',configurationTarget:target});
  await expect(page.getByRole('alert')).toContainText('refused providers.reorder');await page.getByRole('button',{name:'Cancel',exact:true}).click();
  await page.getByRole('button',{name:'Remove',exact:true}).click();const remove=await last('providers.remove');assert.deepEqual(remove.args,{id:'one',scope:'project',configurationTarget:target});await expect(page.getByRole('alert').filter({hasText:'refused providers.remove'})).toBeVisible();
 });
 await check('AI-P05',async()=>{
  const s=providerState({},{editor:{model:'saved/unavailable'},
   catalog:{phase:'error',error:'Inert catalog unavailable',models:[],metadata:{configSchema:{fields:[]}}},setup:{
   operations:{'providers.schema:provider-openai':{commandId:'schema',phase:'error',error:'Inert schema unavailable',configurationTarget}}
  }});
  await show('provider',s);await expect(page.getByRole('textbox',{name:'Default model',exact:true})).toHaveValue('saved/unavailable');
  await expect(page.getByText('Inert catalog unavailable',{exact:true})).toBeVisible();await expect(page.getByText('This provider has no additional options for the selected model.',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Retry loading options'}).click();await last('providers.schema');await expect(page.getByRole('alert').filter({hasText:'refused providers.schema'})).toBeVisible();
  await expect(page.getByRole('textbox',{name:'Default model',exact:true})).toHaveValue('saved/unavailable');
  await expect(page.getByText('Sends a small message using the saved model and credentials. Provider charges may apply. No chat is created.',{exact:true})).toBeVisible();assert.equal(find('providers.models').length,0);
  const absent=providerState({},{editor:{model:'saved/unavailable'},catalog:{phase:'ready',models:[]}});
  await show('provider',absent);await last('providers.schema');await expect(page.getByRole('button',{name:'Retry loading options'})).toBeVisible();
  await page.getByRole('button',{name:'Show advanced configuration'}).click();await expect(page.getByLabel('Provider configuration (JSON)',{exact:true})).toHaveValue('{}');
  await expect(page.getByRole('textbox',{name:'Default model',exact:true})).toHaveValue('saved/unavailable');
 });
 await check('AI-M01',async()=>{
  await show('model',{...base(),fixtureModel:'gpt-6-luna',fixtureCatalog:catalog});await page.getByRole('button',{name:'Enter an exact model ID'}).click();
  await page.getByRole('textbox',{name:'Model',exact:true}).fill('unavailable/exact');await expect(page.getByText('Saved selection: unavailable/exact (not in the catalog)',{exact:true})).toBeVisible();await expect(page.getByText('Pricing unavailable for the selected model.',{exact:true})).toBeVisible();
  await page.getByRole('searchbox',{name:'Search model',exact:true}).fill('terra');assert.deepEqual(await page.getByRole('combobox',{name:'Choose model from catalog'}).locator('option').evaluateAll(nodes=>nodes.map(n=>n.value)),['','gpt-6.1-terra']);
  await page.getByRole('combobox',{name:'Choose model from catalog'}).selectOption('gpt-6.1-terra');await expect(page.getByRole('textbox',{name:'Model',exact:true})).toHaveValue('gpt-6.1-terra');
  for(const entry of [{phase:'ready',models:[]},{phase:'error',models:[],error:'Inert missing list'}]){
   await delta([{path:['fixtureCatalog'],value:entry}]);await expect(page.getByRole('textbox',{name:'Model',exact:true})).toHaveValue('gpt-6.1-terra');await expect(page.getByRole('combobox')).toHaveCount(0);
  }
  assert.equal(find('providers.models').length,0);
 });
 await check('AI-M02',async()=>{
  const priced={id:'priced',name:'Inert priced model',pricing_details:{version:1,kind:'fixed',currency:'USD',unit:'per_million_tokens',basis:'standard_global',rates:{input:'1.25',output:'5',cache_read:'0.125',cache_write_5m:'1.5',cache_write_1h:'2.5'},modifiers:{batch:'0.5'}}};
  await show('model',{...base(),fixtureModel:'priced',fixtureCatalog:{phase:'ready',models:[priced]}});
  const region=page.getByRole('region',{name:'Pricing for Inert priced model'});await expect(region).toBeVisible();
  const assertRate=async(label,value)=>{const line=region.locator('dl > div').filter({has:page.locator('dt',{hasText:new RegExp('^'+label+'$')})});await expect(line.locator('dd')).toHaveText(value)};
  await assertRate('Input','$1.25');await assertRate('Output','$5');
  await nativeTo(region.getByText('Cache rates and modifiers',{exact:true}),{enter:true});
  await assertRate('Cache read','$0.125');await assertRate('Cache write \\(5 minutes\\)','$1.5');await assertRate('Cache write \\(1 hour\\)','$2.5');await assertRate('Batch modifier','×0.5');
  await expect(region.locator('input,textarea,select,button')).toHaveCount(0);assert.equal(calls.length,0);
 });
 await check('AI-M03',async()=>{
  const apiCatalog={...catalog,provenance:'provider-api'};
  await show('ai',base({step:'detail',id:'one',module:'provider-openai'},[row('one',{enabled:false})],{},apiCatalog));await openChecks();await expect(page.getByRole('button',{name:'Check connection',exact:true})).toBeDisabled();await expect(page.getByRole('button',{name:'Send test message',exact:true})).toBeDisabled();
  await show('ai',base({step:'detail',id:'one',module:'provider-openai'},[row()],{},apiCatalog));await openChecks();
  await expect(page.getByRole('button',{name:'Check connection',exact:true})).toBeEnabled();await page.getByRole('button',{name:'Check connection',exact:true}).click();const checked=await last('providers.test');assert.deepEqual(checked.args,{id:'one',scope:'global',configurationTarget});await expect(page.getByRole('alert')).toContainText('refused providers.test');
  await page.getByRole('button',{name:'Refresh credentials',exact:true}).click();await last('providers.list',2);
  assert.deepEqual(find('providers.list').at(-1).args,{refresh:true,scope:'global',configurationTarget});
  await page.getByRole('button',{name:'Full connection settings',exact:true}).click();assert.deepEqual(await page.evaluate(()=>window.localCalls.at(-1)),{name:'navigate',value:'providers'});
  await page.getByRole('button',{name:'Change credentials',exact:true}).click();await last('providers.credentials');
  assert.deepEqual(find('providers.credentials')[0].args,{module:'provider-openai',scope:'global',configurationTarget});
  await show('ai',base({step:'detail',id:'decision',module:'provider-decision-inert'},[row('decision',{module:'provider-decision-inert',config:{chat_enabled:false}})],{decisionModels:{services:[{module:'provider-decision-inert',name:'Inert decisions',auth:'optional-key',decisionOnly:true}]}}));
  await expect(page.getByRole('button',{name:'Choose decision preferences'})).toBeVisible();await expect(page.getByRole('button',{name:'Choose model',exact:true})).toHaveCount(0);await openChecks();await expect(page.getByRole('button',{name:'Send test message'})).toHaveCount(0);await expect(page.getByRole('button',{name:'Check connection',exact:true})).toHaveCount(0);
 });
 await check('AI-M04',async()=>{
  await show('ai',base({step:'detail',id:'one',module:'provider-openai'}));await openChecks();
  await expect(page.getByText('Sends a small message using the saved model and credentials. Provider charges may apply. No chat is created.',{exact:true})).toBeVisible();
  mode='hold-message';await nativeTo(page.getByRole('button',{name:'Send test message',exact:true}),{enter:true});const message=await last('providers.testMessage');await expect(page.getByRole('button',{name:'Sending test message…'})).toBeDisabled();assert.equal(held.length,1);
  assert.deepEqual(message.args,{id:'one',scope:'global',configurationTarget});await page.keyboard.press('Enter');assert.equal(find('providers.testMessage').length,1);
  const pending=held.shift();json(pending.res,{accepted:true,operationId:pending.id});
  await page.waitForFunction(id=>window.receivedACKs.includes(id),message.id);
  await delta([{path:['setup','operations',operationKey('providers.testMessage','one')],value:{commandId:'foreign',phase:'error',error:'Foreign refused',configurationTarget}}]);await expect(page.getByRole('button',{name:'Sending test message…'})).toBeDisabled();
  await delta([{path:['setup','operations',operationKey('providers.testMessage','one',{kind:'workspace',workspaceId:'foreign'})],value:{commandId:message.id,phase:'error',error:'Wrong owner refused',configurationTarget:{kind:'workspace',workspaceId:'foreign'}}}]);await expect(page.getByRole('button',{name:'Sending test message…'})).toBeDisabled();
  await settle(message,'error','Inert matching test refused');await expect(page.getByRole('alert')).toContainText('Inert matching test refused');await expect(page.getByRole('button',{name:'Send test message',exact:true})).toBeEnabled();
  mode='refuse';await page.getByRole('button',{name:'Send test message',exact:true}).click();await last('providers.testMessage',2);await expect(page.getByRole('alert')).toContainText('Inert fixture refused providers.testMessage');
  mode='accept-memory';await page.getByRole('button',{name:'Send test message',exact:true}).click();const unavailable=await last('providers.testMessage',3);
  await delta([{path:['setup','messageTests','one'],value:{supported:false,reachable:false,model:'gpt-6-luna',elapsedMs:120,statusCode:409,error:'Inert test unsupported'}}]);await settle(unavailable);
  await expect(page.getByRole('status').filter({hasText:'Test message unavailable'})).toContainText('gpt-6-luna');await expect(page.getByRole('status').filter({hasText:'Test message unavailable'})).toContainText('HTTP 409');await expect(page.getByRole('status').filter({hasText:'Test message unavailable'})).toContainText('Inert test unsupported');
  await show('ai',base({step:'detail',id:'one',module:'provider-openai-chatgpt'},[row('one',{module:'provider-openai-chatgpt',config:{auth_mode:'chatgpt_plan'},account:{authMode:'chatgpt_plan',connected:true,planEnabled:true}})]));await openChecks();await expect(page.getByRole('button',{name:'Send test message',exact:true})).toBeDisabled();await expect(page.getByText(/ChatGPT plan does not support this test/)).toBeVisible();
  assert.equal(find('providers.testMessage').length,0);
 });
 assert.equal(report.cases.length,frozen.cases.length);assert.deepEqual(report.cases.map(row=>row.id).sort(),frozen.cases.map(row=>row[0]).sort());assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.unexpectedNetwork,[]);
 assert.deepEqual(report.cases.filter(row=>row.status!=='PASS').map(row=>row.id),[]);
}finally{
 for(const pending of held.splice(0))json(pending.res,{accepted:false,error:'Fixture closing without effect'},409);
 if(page&&!page.isClosed()){await page.evaluate(()=>window.closeFixture?.());report.closure.componentUnmounted=await page.evaluate(()=>window.fixtureClosed===true);}
 if(context){await context.close();report.closure.contextClosed=true}
 if(browser){await browser.close();report.closure.browserClosed=true}
 for(const stream of streams)stream.end();
 await new Promise(done=>server.close(done));report.closure.httpServerClosed=true;report.closure.nativeSSEClosed=streams.size===0;
 report.finishedAt=new Date().toISOString();await writeFile(output+'/result.json',JSON.stringify(report,null,2)+'\n');
}
console.log(JSON.stringify({result:output+'/result.json',passed:report.cases.filter(c=>c.status==='PASS').length,failed:report.cases.filter(c=>c.status==='FAIL').length,closure:report.closure}));
