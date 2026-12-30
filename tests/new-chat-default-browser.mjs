// Headless Chromium verification of the PR #3347 persistent new-chat-only default UI
// (state.newChatDefaults, newChat.default.get, newChat.default.set) in AI Connections
// across desktop (1280x900) and mobile (390x844), light and dark modes:
// - distinguishing workspace default vs app-wide default vs fallback to connection priority
// - excluding decision-only accounts and requiring paired provider+model
// - setting app and workspace defaults via newChat.default.set
// - clearing saved defaults via selection: null
// - surfacing the host's all-null corrupt state, refusing to claim a rejected or
//   wrong-scope repair, and confirming the repair that removes the error
// - returning focus to Change after Save, Clear, Cancel and Repair
// - keyboard accessibility, non-overflowing layout, and zero page/console errors
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer,transformWithEsbuild} from 'vite';
import {chromium,expect} from '@playwright/test';

const evidence=resolve(process.env.AMPLIFIER_TEST_ARTIFACTS||'output/browser-checks/new-chat-default');
await mkdir(evidence,{recursive:true});

function resolveChromiumExecutable(){
 if(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH)return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
 const bundled=chromium.executablePath();
 if(bundled&&existsSync(bundled))return undefined;
 for(const candidate of ['/usr/local/bin/chromium','/usr/bin/chromium','/usr/bin/chromium-browser']){
  if(existsSync(candidate))return candidate;
 }
 return undefined;
}

const fixtureHtml=`<!doctype html>
<html lang="en">
<head>
 <meta charset="utf-8">
 <meta name="viewport" content="width=device-width,initial-scale=1">
 <link rel="icon" href="data:,">
 <title>New Chat Default Fixture</title>
</head>
<body>
 <div id="fixture"></div>
 <script type="module" src="/new-chat-default-fixture.jsx"></script>
</body>
</html>`;

const sceneSource=`
import React,{useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {AIConnections} from '/src/ai-connections.jsx';
import {ConfigurationBoundary} from '/src/configuration-scope.jsx';
import {SettingsLayoutContext} from '/src/settings-layout.jsx';
import {SettingsDraftProvider,useSettingsDrafts} from '/src/settings-drafts.jsx';
import '/src/base.css';
import '/src/reference.css';
import '/src/settings-experience.css';
import '/src/settings-everyday.css';
import '/src/settings-mobile.css';

const params=new URL(location.href).searchParams;
const initialScheme=params.get('scheme')||'light';
const workspacePath='/repo/alpha';
const configurationTarget={kind:'global'};

const initialProviders=[
 {id:'decision',module:'provider-azure',sharedCatalogKey:'cat:decision',displayName:'Decision Router',credentialsConfigured:true,enabled:true,config:{chat_enabled:false,default_model:'decision-mini'}},
 {id:'openai',module:'provider-openai',sharedCatalogKey:'cat:openai',displayName:'OpenAI Work',credentialsConfigured:true,enabled:true,config:{default_model:'gpt-5.4'}},
 {id:'anthropic',module:'provider-anthropic',sharedCatalogKey:'cat:anthropic',displayName:'Anthropic Team',credentialsConfigured:true,enabled:true,config:{default_model:'claude-sonnet-4-6'}},
 {id:'disabled-p',module:'provider-openai',sharedCatalogKey:'cat:disabled',displayName:'Disabled',credentialsConfigured:true,enabled:false,config:{default_model:'old-model'}},
];

const initialCatalogs={
 'cat:openai':{
  phase:'ready',
  provenance:'configured',
  models:[
   {id:'gpt-5.4',displayName:'GPT-5.4'},
   {id:'gpt-5.4-mini',displayName:'GPT-5.4 Mini'},
  ],
 },
 'cat:anthropic':{
  phase:'ready',
  provenance:'configured',
  models:[
   {id:'claude-sonnet-4-6',displayName:'Claude Sonnet 4.6'},
   {id:'claude-opus-4-6',displayName:'Claude Opus 4.6'},
  ],
 },
};

function computeEffective(app,workspace,wsPath){
 const effective=workspace||app||null;
 const source=workspace?'workspace':app?'app':null;
 return {app,workspace,effective,source,workspacePath:wsPath};
}

window.fixtureCalls=[];
window.fixtureFailNext=null;
window.fixtureCorrupt=null;

function Scene(){
 const ownerRef=useRef(null);
 const drafts=useSettingsDrafts({ownerRef});
 const [scheme]=useState(initialScheme);
 const [state,setState]=useState({
  revision:1,
  client:{hostInstanceId:'new-chat-default-fixture'},
  view:{aiConnectionEditor:{step:'list'}},
  modelCatalogs:initialCatalogs,
  newChatDefaults:computeEffective(null,null,workspacePath),
  setup:{
   configurationTarget,
   providers:initialProviders,
   providersLoadedAt:1,
   operations:{},
  },
 });

 // What the host holds. Damaged files read as all-null selections plus an
 // error, and only clearing the damaged scope removes it.
 const host=useRef({app:null,workspace:null,damaged:null,error:''});
 const snapshot=()=>{
  const {app,workspace,error}=host.current;
  return error
   ?{app:null,workspace:null,effective:null,source:null,workspacePath,error}
   :computeEffective(app,workspace,workspacePath);
 };
 const publish=()=>setState(prev=>({...prev,revision:prev.revision+1,newChatDefaults:snapshot()}));

 window.fixtureCorrupt=(damaged,error)=>{
  Object.assign(host.current,{damaged,error});
  publish();
 };

 const dispatch=async(action,args)=>{
  window.fixtureCalls.push({action,args});
  if(window.fixtureFailNext===action){
   window.fixtureFailNext=null;
   throw new Error('Fixture refused '+action);
  }
  if(action==='newChat.default.get'){
   const current=snapshot();
   // Like the host: damaged defaults are refused, not returned.
   if(current.error)throw Object.assign(new Error(current.error),{status:409,accepted:false});
   return {accepted:true,result:current};
  }
  if(action==='newChat.default.set'){
   host.current[args.scope]=args.selection;
   if(args.scope===host.current.damaged)Object.assign(host.current,{damaged:null,error:''});
   publish();
   return {accepted:true,result:snapshot()};
  }
  return {accepted:true};
 };
 // Same contract as the app's act: a refusal resolves undefined unless the
 // caller asks for the error.
 const act=(action,args={},meta={})=>dispatch(action,args).catch(error=>{if(meta.propagateError)throw error;});

 return <div
  id="amp-one"
  className="a-chat-shell a-approachable-shell"
  data-theme-scheme={scheme}
  style={{colorScheme:scheme,minHeight:'100vh',padding:'20px',background:'var(--a-bg)',color:'var(--a-ink)'}}
 >
  <main ref={ownerRef} tabIndex={-1} className="a-settings-main" style={{maxWidth:'760px',margin:'0 auto',background:'var(--a-surface)',border:'1px solid var(--a-line)',borderRadius:'12px',padding:'20px'}}>
   <SettingsLayoutContext.Provider value={{compact:window.innerWidth<=600,active:true,footer:null}}>
    <SettingsDraftProvider value={drafts.context}>
     <ConfigurationBoundary state={state} target={configurationTarget} act={act}>
      {props=><AIConnections {...props} navigate={()=>{}}/>}
     </ConfigurationBoundary>
     {drafts.dialog}
    </SettingsDraftProvider>
   </SettingsLayoutContext.Provider>
  </main>
 </div>;
}

createRoot(document.getElementById('fixture')).render(<Scene/>);
`;

const resolvedExecutable=resolveChromiumExecutable();
const launchOptions={
 headless:true,
 ...(resolvedExecutable?{executablePath:resolvedExecutable}:{}),
 args:['--disable-dev-shm-usage'],
};

const report={
 schemaVersion:1,
 check:'new-chat-default',
 launchOptions:{headless:launchOptions.headless,executablePath:launchOptions.executablePath||null,args:launchOptions.args},
 chromiumVersion:null,
 cases:[],
 screenshots:[],
 pageErrors:[],
 consoleErrors:[],
};

let vite,browser;

async function checkLayout(page,label){
 const metrics=await page.evaluate(()=>{
  const card=document.querySelector('[data-part="new-chat-default"]');
  const main=document.querySelector('main');
  const rect=card.getBoundingClientRect();
  const mainRect=main.getBoundingClientRect();
  const docOverflow=document.documentElement.scrollWidth>window.innerWidth+1;
  const cardOverflow=rect.right>mainRect.right+1||rect.left<mainRect.left-1;
  const style=getComputedStyle(card);
  const title=card.querySelector('.a-new-chat-default-title');
  const titleStyle=getComputedStyle(title);
  return {
   docOverflow,
   cardOverflow,
   cardWidth:Math.round(rect.width),
   cardHeight:Math.round(rect.height),
   bg:style.backgroundColor,
   ink:titleStyle.color,
   border:style.borderColor,
  };
 });
 assert.equal(metrics.docOverflow,false,`${label}: horizontal overflow detected`);
 assert.equal(metrics.cardOverflow,false,`${label}: card overflows container`);
 assert.ok(metrics.cardWidth>200,`${label}: card width reasonable (${metrics.cardWidth})`);
 return metrics;
}

try{
 vite=await createServer({
  configFile:false,
  root:fileURLToPath(new URL('../',import.meta.url)),
  cacheDir:fileURLToPath(new URL('../output/vite-new-chat-default',import.meta.url)),
  server:{host:'127.0.0.1',port:0,hmr:false},
  optimizeDeps:{include:['react','react-dom/client','react/jsx-runtime','lucide-react']},
  plugins:[{
   name:'new-chat-default-fixture',
   resolveId(id){if(id==='/new-chat-default-fixture.jsx')return id},
   async load(id){
    if(id==='/new-chat-default-fixture.jsx'){
     return (await transformWithEsbuild(sceneSource,'new-chat-default-fixture.jsx',{loader:'jsx',jsx:'automatic'})).code;
    }
   },
   configureServer(server){
    server.middlewares.use((req,res,next)=>{
     const pathname=req.url.split('?')[0];
     if(pathname!=='/new-chat-default')return next();
     res.setHeader('Content-Type','text/html');
     res.end(fixtureHtml);
    });
   },
  }],
 });
 await vite.listen();
 const baseUrl=vite.resolvedUrls.local[0];
 browser=await chromium.launch(launchOptions);
 report.chromiumVersion=browser.version();

 const matrix=[
  {id:'desktop-light',width:1280,height:900,scheme:'light'},
  {id:'desktop-dark',width:1280,height:900,scheme:'dark'},
  {id:'mobile-light',width:390,height:844,scheme:'light'},
  {id:'mobile-dark',width:360,height:800,scheme:'dark'},
 ];

 for(const scenario of matrix){
  const context=await browser.newContext({
   viewport:{width:scenario.width,height:scenario.height},
   colorScheme:scenario.scheme,
   isMobile:scenario.width<600,
   hasTouch:scenario.width<600,
  });
  const page=await context.newPage();
  page.setDefaultTimeout(7000);
  page.on('pageerror',err=>report.pageErrors.push(`${scenario.id}: ${err.message}`));
  page.on('console',msg=>{if(msg.type()==='error')report.consoleErrors.push(`${scenario.id}: ${msg.text()}`)});

  await page.goto(`${baseUrl}new-chat-default?scheme=${scenario.scheme}`);
  const card=page.locator('[data-part="new-chat-default"]');
  await expect(card).toBeVisible();

  // 1. Initially falls back to connection priority (OpenAI Work / GPT-5.4)
  await expect(card).toHaveAttribute('data-source','priority');
  await expect(card.locator('[data-part="new-chat-default-source"]')).toContainText('Fallback to connection priority');
  await expect(card.locator('[data-part="new-chat-default-model"]')).toContainText('GPT-5.4');
  await expect(card.locator('[data-part="new-chat-default-connection"]')).toContainText('OpenAI Work');
  await expect(card).toContainText('Existing chats keep their choices.');
  // Preferred chat connection control remains independently visible
  await expect(page.getByLabel('Preferred chat connection',{exact:true})).toBeVisible();

  const collapsedMetrics=await checkLayout(page,`${scenario.id}-priority`);
  const priorityShot=`${scenario.id}-priority.png`;
  await page.screenshot({path:resolve(evidence,priorityShot),animations:'disabled'});
  report.screenshots.push(priorityShot);

  // 2. Open Change editor via keyboard -> triggers newChat.default.get, excludes decision-only & disabled accounts
  const changeBtn=card.getByRole('button',{name:'Change',exact:true});
  await changeBtn.focus();
  await page.keyboard.press('Enter');
  await expect(card.locator('[data-part="new-chat-default-editor"]')).toBeVisible();

  const providerSelect=card.getByLabel('New-chat connection',{exact:true});
  const providerValues=await providerSelect.locator('option').evaluateAll(nodes=>nodes.map(n=>n.value));
  assert.deepEqual(providerValues,['openai','anthropic']);

  // 3. Set an app-wide default (Anthropic Team / Claude Sonnet 4.6) via newChat.default.set
  await providerSelect.selectOption('anthropic');
  const modelSelect=card.getByLabel('New-chat model',{exact:true});
  await modelSelect.selectOption('claude-sonnet-4-6');
  const expandedMetrics=await checkLayout(page,`${scenario.id}-editor`);
  const editorShot=`${scenario.id}-editor.png`;
  await page.screenshot({path:resolve(evidence,editorShot),animations:'disabled'});
  report.screenshots.push(editorShot);

  await card.getByRole('button',{name:'Save app default',exact:true}).click();
  await expect(card).toHaveAttribute('data-source','app');
  await expect(changeBtn).toBeFocused();
  await expect(card.locator('[data-part="new-chat-default-source"]')).toContainText('App-wide default');
  await expect(card.locator('[data-part="new-chat-default-model"]')).toContainText('Claude Sonnet 4.6');
  await expect(card.locator('[data-part="new-chat-default-connection"]')).toContainText('Anthropic Team');

  // 4. Set a workspace-scope override (OpenAI Work / GPT-5.4 Mini) via newChat.default.set
  await card.getByRole('button',{name:'Change',exact:true}).click();
  await card.getByLabel('Scope',{exact:true}).selectOption('workspace');
  await card.getByLabel('New-chat connection',{exact:true}).selectOption('openai');
  await card.getByLabel('New-chat model',{exact:true}).selectOption('gpt-5.4-mini');
  await card.getByRole('button',{name:'Save workspace default',exact:true}).click();

  await expect(card).toHaveAttribute('data-source','workspace');
  await expect(card.locator('[data-part="new-chat-default-source"]')).toContainText('Workspace default');
  await expect(card.locator('[data-part="new-chat-default-model"]')).toContainText('GPT-5.4 Mini');
  await expect(card.locator('[data-part="new-chat-default-connection"]')).toContainText('OpenAI Work');
  await expect(changeBtn).toBeFocused();

  const workspaceShot=`${scenario.id}-workspace.png`;
  await page.screenshot({path:resolve(evidence,workspaceShot),animations:'disabled'});
  report.screenshots.push(workspaceShot);

  // 5. Clear workspace default via selection: null -> falls back to App-wide default
  await card.getByRole('button',{name:'Change',exact:true}).click();
  await card.getByRole('button',{name:'Clear workspace default',exact:true}).click();
  await expect(card).toHaveAttribute('data-source','app');
  await expect(card.locator('[data-part="new-chat-default-source"]')).toContainText('App-wide default');
  await expect(card.locator('[data-part="new-chat-default-model"]')).toContainText('Claude Sonnet 4.6');
  await expect(changeBtn).toBeFocused();

  await changeBtn.click();
  await card.getByRole('button',{name:'Cancel',exact:true}).click();
  await expect(card.locator('[data-part="new-chat-default-editor"]')).toHaveCount(0);
  await expect(changeBtn).toBeFocused();

  // 6. A damaged workspace file blocks new chats until that scope is cleared
  await page.evaluate(()=>window.fixtureCorrupt('workspace','Corrupt new-chat defaults file: invalid JSON'));
  const diag=card.locator('[data-part="new-chat-default-error"]');
  await expect(diag).toBeVisible();
  await expect(diag).toContainText('Corrupt new-chat defaults file: invalid JSON');
  await expect(card.locator('[data-part="new-chat-default-source"]')).toHaveText('Saved default needs repair');
  await expect(card).not.toContainText('Fallback to connection priority');
  await expect(card.locator('[data-part="new-chat-default-model"]')).toHaveCount(0);
  const errorMetrics=await checkLayout(page,`${scenario.id}-error`);
  const errorShot=`${scenario.id}-error-diagnostic.png`;
  await page.screenshot({path:resolve(evidence,errorShot),animations:'disabled'});
  report.screenshots.push(errorShot);

  const repairWorkspace=diag.getByRole('button',{name:'Clear workspace default',exact:true});
  const notice=card.locator('[data-part="new-chat-default-notice"]');
  const failure=card.locator('[data-part="new-chat-default-action-error"]');

  // Opening the editor reads the damaged file, is refused with 409, and keeps the repair
  const readsBefore=await page.evaluate(()=>window.fixtureCalls.filter(c=>c.action==='newChat.default.get').length);
  await changeBtn.click();
  await expect(card.locator('[data-part="new-chat-default-editor"]')).toBeVisible();
  await expect(repairWorkspace).toBeEnabled();
  await expect(diag).toContainText('Corrupt new-chat defaults file: invalid JSON');
  await expect(failure).toHaveCount(0);
  assert.equal(await page.evaluate(()=>window.fixtureCalls.filter(c=>c.action==='newChat.default.get').length),readsBefore+1);
  await card.getByRole('button',{name:'Cancel',exact:true}).click();
  await expect(changeBtn).toBeFocused();

  // A rejected mutation is reported, never announced as a repair
  await page.evaluate(()=>{window.fixtureFailNext='newChat.default.set'});
  await repairWorkspace.click();
  await expect(failure).toContainText('Fixture refused newChat.default.set');
  await expect(notice).toHaveCount(0);
  await expect(diag).toBeVisible();

  // An accepted clear of the undamaged scope leaves the error
  await diag.getByRole('button',{name:'Clear app-wide default',exact:true}).click();
  await expect(failure).toContainText('still needs repair');
  await expect(notice).toHaveCount(0);
  await expect(diag).toBeVisible();

  await repairWorkspace.click();
  await expect(diag).toHaveCount(0);
  await expect(notice).toContainText('Workspace default for new chats cleared');
  await expect(failure).toHaveCount(0);
  await expect(card).toHaveAttribute('data-source','priority');
  await expect(changeBtn).toBeFocused();

  const calls=await page.evaluate(()=>window.fixtureCalls);
  const setCalls=calls.filter(c=>c.action==='newChat.default.set');
  assert.deepEqual(setCalls.map(c=>c.args),[
   {scope:'app',selection:{instance:'anthropic',model:'claude-sonnet-4-6'}},
   {scope:'workspace',workspace:'/repo/alpha',selection:{instance:'openai',model:'gpt-5.4-mini'}},
   {scope:'workspace',workspace:'/repo/alpha',selection:null},
   {scope:'workspace',workspace:'/repo/alpha',selection:null},
   {scope:'app',selection:null},
   {scope:'workspace',workspace:'/repo/alpha',selection:null},
  ],`${scenario.id}: unexpected newChat.default.set calls`);
  assert.equal(calls.some(c=>c.action==='providers.reorder'||c.action==='providers.finishSetup'),false);
  assert.ok(calls.some(c=>c.action==='newChat.default.get'));

  report.cases.push({
   id:scenario.id,
   viewport:{width:scenario.width,height:scenario.height},
   scheme:scenario.scheme,
   collapsedMetrics,
   expandedMetrics,
   errorMetrics,
   setCalls:setCalls.map(c=>c.args),
   getCalls:calls.filter(c=>c.action==='newChat.default.get').length,
   status:'PASS',
  });
  await context.close();
 }

 assert.deepEqual(report.pageErrors,[],'unexpected page errors');
 assert.deepEqual(report.consoleErrors,[],'unexpected console errors');
 await writeFile(resolve(evidence,'result.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify({result:resolve(evidence,'result.json'),chromiumVersion:report.chromiumVersion,passed:report.cases.length,failed:0,screenshots:report.screenshots.length}));
}finally{
 await browser?.close().catch(()=>{});
 await vite?.close().catch(()=>{});
}
