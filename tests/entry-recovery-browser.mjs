// Canonical entry UI against controlled peers; never signs in, grants access or calls a model.
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),out=process.env.AMPLIFIER_TEST_ARTIFACTS;
if(out)await mkdir(out,{recursive:true});
const report={kind:'synthetic-client-entry-and-recovery',checks:[],limits:['No real PAM failure, external sign-in, AI connection, model, device grant, installation or native Windows test. Simulated network/host states do not prove physical-device or assistive-technology acceptance.']};
const check=name=>report.checks.push(name);
let browser,vite;
try{
 browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),args:process.env.UNIFIED_BROWSER_SINGLE_PROCESS?['--no-sandbox','--single-process','--no-zygote','--disable-dev-shm-usage']:[]});
 const context=await browser.newContext({serviceWorkers:'block'}),page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 let loginError=false,loginPosts=0,offline=true,offlineProbes=0,windowsGuidance='Open Amplifier from this installation’s Start menu entry.';
 const text=path=>readFile(root+path,'utf8');
 await page.route('https://localhost/**',async route=>{
  const request=route.request(),url=new URL(request.url()),path=url.pathname;
  if(path==='/login'){
   if(request.method()==='POST'){loginPosts++;loginError=true;}
   return route.fulfill({contentType:'text/html',body:(await text('public/login.html')).replace('__ERROR__',loginError?'Could not sign in. Check your host username and password and try again.':'').replaceAll('__NEXT__','%2Fsetup').replaceAll('__CSRF__','synthetic-no-authority')});
  }
  if(path==='/windows')return route.fulfill({contentType:'text/html',body:(await text('public/windows-login.html')).replaceAll('__REOPEN__',windowsGuidance).replaceAll('__CSRF__','synthetic-no-authority')});
  if(path==='/offline')return route.fulfill({contentType:'text/html',body:await text('public/offline.html')});
  if(path==='/api/health'){offlineProbes++;return offline?route.abort('connectionrefused'):route.fulfill({json:{ok:true,app:'amplifier-unified'}});}
  if(path==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><h1>Fixture host recovered</h1>'});
  if(['/browser-entry.js','/pwa.js','/app-pages.css'].includes(path))return route.fulfill({contentType:path.endsWith('.css')?'text/css':'text/javascript',body:await text('public'+path)});
  return route.fulfill({status:404,body:''});
 });
 for(const width of [1440,320]){
  await page.setViewportSize({width,height:900});loginError=false;await page.goto('https://localhost/login');
  await expect(page.getByRole('heading',{name:'Sign in to Amplifier'})).toBeVisible();
  await page.getByRole('button',{name:'Sign in',exact:true}).click();assert.equal(loginPosts,width===1440?0:1);
  await page.getByLabel('Username',{exact:true}).fill('fixture-user');await page.getByLabel('Password',{exact:true}).fill('synthetic-not-a-real-password');
  await page.getByRole('button',{name:'Sign in',exact:true}).press('Enter');await expect(page.getByRole('alert')).toContainText('Could not sign in.');
  await expect(page.getByLabel('Username',{exact:true})).toHaveAttribute('aria-describedby','sign-in-help sign-in-error');
  assert.ok(!(await page.content()).includes('synthetic-not-a-real-password'));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(out)await page.screenshot({path:out+'/login-error-'+width+'.png',mask:[page.locator('input')]});
  check('PAM-shaped required fields, keyboard submission and associated error at '+width+' (synthetic)');
  await page.goto('https://localhost/windows#ticket=invalid');await expect(page.locator('#entry-status')).toHaveText(windowsGuidance);assert.equal(new URL(page.url()).hash,'');
  const summary=page.getByText('Using another device?',{exact:true});await summary.focus();await page.keyboard.press('Enter');await expect(page.getByText(/sign in with your Amplifier username and password/)).toBeVisible();assert.equal(await page.getByText('amplifier-unified browsers code',{exact:true}).count(),0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));if(out)await page.screenshot({path:out+'/windows-'+width+'.png'});
  check('Windows local guidance retained, fragment scrubbed, remote password help keyboard disclosure at '+width+' (not native)');
  offline=true;await page.goto('https://localhost/offline');await expect(page.locator('[data-offline-status]')).toContainText('Still waiting');
  const before=offlineProbes;await page.getByRole('button',{name:'Try again',exact:true}).click();await expect.poll(()=>offlineProbes).toBeGreaterThan(before);
  if(out)await page.screenshot({path:out+'/offline-'+width+'.png'});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  offline=false;await page.getByRole('button',{name:'Try again',exact:true}).click();await expect(page.getByRole('heading',{name:'Fixture host recovered'})).toBeVisible();
  check('Offline failure, explicit retry and recovered HTML navigation at '+width);
 }
 let documentSignIn=false;
 vite=await createServer({configFile:false,root,cacheDir:root+'output/entry-recovery-vite',server:{host:'127.0.0.1',port:0,hmr:false},plugins:[{name:'entry-sign-in-document',configureServer(server){server.middlewares.use(async(req,res,next)=>{
  const url=new URL(req.url,'http://fixture');
  if(!documentSignIn||!['/','/login'].includes(url.pathname)||!req.headers.accept?.includes('text/html'))return next();
  if(url.pathname==='/login'){res.writeHead(200,{'Content-Type':'text/html'});res.end((await text('public/login.html')).replace('__ERROR__','').replaceAll('__NEXT__',encodeURIComponent(url.searchParams.get('next'))).replaceAll('__CSRF__','synthetic-no-authority'));return;}
  res.writeHead(302,{Location:'/login?next='+encodeURIComponent(url.pathname+url.search)});res.end();
 })}}]});await vite.listen();
 let state={revision:1,settings:{workspace:'/fixture'},runtime:{available:true},view:{setupJourney:'done',navPinned:true},sessions:[],workspaces:[],selectedSessionId:null,setup:{configurationTarget:{kind:'global'},providers:[],providersLoadedAt:1,providersLocation:{kind:'managed'},providersWorkspace:'/fixture'},canvas:{open:false}};
 const calls=[],requests=[],shell=createShellHttpFixture(()=>state);let attachmentFailure=401,attached=false;
 const app=await context.newPage();await app.setViewportSize({width:1440,height:900});app.on('pageerror',e=>errors.push(e.message));await app.addInitScript(installFixtureEvents);
 const savedDraft=JSON.stringify({owner:'retained-client',rows:[{sessionId:null,text:'Private unsent draft',revision:'retained-edit'}]}),savedOutbox=JSON.stringify([{id:'retained-message',commandId:'retained-command',sessionId:null,text:'Unconfirmed submission',attachmentIds:[],status:'unknown'}]);
 await app.addInitScript(({savedDraft,savedOutbox})=>{
  if(sessionStorage.getItem('entry-auth-seeded'))return;
  sessionStorage.setItem('entry-auth-seeded','true');sessionStorage.setItem('amplifier.clientId','retained-client');
  sessionStorage.setItem('amplifier.pendingDrafts.v1',savedDraft);sessionStorage.setItem('amplifier.messageOutbox.v1',savedOutbox);
 },{savedDraft,savedOutbox});
 const navigations=[];
 app.on('request',request=>{if(request.isNavigationRequest()){const url=new URL(request.url());navigations.push(url.pathname+url.search)}});
 await app.route('**/api/**',async route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  requests.push({path,method:request.method()});
  if(attachmentFailure===401||['/api/clients/attach','/api/shell','/api/shell/resources'].includes(path)&&attachmentFailure)return route.fulfill({status:attachmentFailure,json:{error:attachmentFailure===401?'Authentication required.':'Fixture host unavailable. Your saved work is unchanged.'}});
  if(['/api/shell','/api/shell/resources'].includes(path)&&!attached){
   for(let i=0;i<40&&!attached;i++)await new Promise(resolve=>setTimeout(resolve,25));
   if(!attached)return route.fulfill({status:503,json:{error:'Fixture client is not attached yet.'}});
  }
  const response=shell.response(request);if(response!==undefined){if(path==='/api/clients/attach')attached=true;return route.fulfill({json:response});}
  if(path==='/api/state')return route.fulfill({json:shell.state()});
  if(path==='/api/actions'&&request.method()==='GET')return route.fulfill({json:[]});
  if(path==='/api/actions'){
   const body=request.postDataJSON();calls.push(body);
   if(body.action==='view.update')state={...state,revision:state.revision+1,view:{...state.view,...body.args.patch}};
   let result;
   if(body.action==='settings.connection.start'||body.action==='settings.connection.select'){
    const editor=body.action.endsWith('start')?{step:'services'}:{step:'connect',id:'fixture-openai',module:body.args.module,credentialMode:'private'};
    state={...state,revision:state.revision+1,view:{...state.view,aiConnectionEditor:editor}};
    if(body.action.endsWith('select'))state={...state,setup:{...state.setup,operations:{...state.setup.operations,['providers.credentials:'+body.args.module]:{phase:'ready',commandId:'fixture-credential',configurationTarget:{kind:'global'}}},credentialCheck:{module:body.args.module,commandId:'fixture-credential',checkedAt:1,available:false}}};
    result={editor};
   }
   return route.fulfill({json:{accepted:true,operationId:body.id,...(result?{result}:{}),state:shell.state()}});
  }
  return route.fulfill({json:{ok:true}});
 });
 const retainedEntry=new URL('?view=chat&session=retained#message',vite.resolvedUrls.local[0]).href;
 await app.goto(retainedEntry);await expect(app.getByRole('main',{name:'Connect to Amplifier'})).toBeVisible();
 const signIn=app.getByRole('button',{name:'Sign in',exact:true});await expect(signIn).toBeVisible();await expect(app.getByRole('button',{name:'Retry connection',exact:true})).toHaveCount(0);await expect(app.getByRole('link',{name:'Open recovery mode',exact:true})).toHaveCount(0);
 const storage=()=>app.evaluate(()=>({draft:sessionStorage.getItem('amplifier.pendingDrafts.v1'),outbox:sessionStorage.getItem('amplifier.messageOutbox.v1')}));
 assert.deepEqual(await storage(),{draft:savedDraft,outbox:savedOutbox});assert.equal(navigations.length,1,'401 must not automatically leave the document');
 await signIn.focus();await expect(signIn).toBeFocused();documentSignIn=true;await signIn.press('Enter');
 await expect(app.getByRole('heading',{name:'Sign in to Amplifier',exact:true})).toBeVisible().catch(async error=>{console.error(JSON.stringify({navigations,url:app.url(),errors,requests,body:await app.locator('body').innerText()}));throw error});
 const loginUrl=new URL(app.url());assert.equal(loginUrl.origin,new URL(retainedEntry).origin);assert.equal(loginUrl.pathname,'/login');assert.equal(loginUrl.searchParams.get('next'),'/?view=chat&session=retained');assert.equal(loginUrl.hash,'#message');
 assert.deepEqual(await storage(),{draft:savedDraft,outbox:savedOutbox});assert.equal(navigations.length,3);assert.equal(calls.length,0);assert.ok(requests.every(row=>row.path!=='/api/actions'),'Authentication recovery must not replay an action');
 check('Initial401 offers keyboard Sign in through normal same-origin document/login redirect with return route, draft and unknown outbox preserved; no automatic navigation or replay');
 await app.evaluate(()=>{sessionStorage.removeItem('amplifier.pendingDrafts.v1');sessionStorage.removeItem('amplifier.messageOutbox.v1');sessionStorage.removeItem('amplifier.clientId')});
 documentSignIn=false;attachmentFailure=500;
 await app.goto(vite.resolvedUrls.local[0]);await expect(app.getByRole('main',{name:'Connect to Amplifier'})).toBeVisible();await expect(app.getByRole('alert')).toContainText('Fixture host unavailable');
 for(const scheme of ['light','dark'])for(const width of [1440,320]){
  await app.setViewportSize({width,height:900});await app.emulateMedia({colorScheme:scheme});
  await app.evaluate(scheme=>{const root=document.documentElement;root.style.colorScheme=scheme;root.style.setProperty('--boot-bg',scheme==='dark'?'#151b31':'#e8eeff');root.style.setProperty('--boot-ink',scheme==='dark'?'#eef2ff':'#263459')},scheme);
  const retry=app.getByRole('button',{name:'Retry connection',exact:true});await retry.focus();await expect(retry).toBeFocused();
  const contrast=await retry.evaluate(node=>{
   const css=getComputedStyle(node),channels=value=>value.match(/[\d.]+/g).slice(0,3).map(Number),luminance=value=>channels(value).map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((v,x,i)=>v+x*[.2126,.7152,.0722][i],0),foreground=luminance(css.color),background=luminance(css.backgroundColor);
   return {ratio:(Math.max(foreground,background)+.05)/(Math.min(foreground,background)+.05),outline:css.outlineStyle,outlineWidth:parseFloat(css.outlineWidth)};
  });
  assert.ok(contrast.ratio>=4.5,JSON.stringify({scheme,width,...contrast}));assert.notEqual(contrast.outline,'none');assert.ok(contrast.outlineWidth>=2);assert.ok(await app.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(out)await app.screenshot({path:out+'/boot-error-'+scheme+'-'+width+'.png'});
 }
 check('Non-auth500 keeps Retry with readable matched colors and keyboard focus in light/dark, narrow/wide');
 const recovery=app.getByRole('link',{name:'Open recovery mode',exact:true});await expect(recovery).toHaveAttribute('href','?shell=recovery');await recovery.focus();await expect(recovery).toBeFocused();check('Boot failure landmark, announced error, keyboard retry/recovery routes and narrow/wide layout');
 attachmentFailure=0;await app.getByRole('button',{name:'Retry connection',exact:true}).press('Enter');
 await expect(app.getByRole('region',{name:'Get started',exact:true})).toBeVisible();await expect(app.getByText('Welcome to Amplifier',{exact:true})).toBeVisible();
 check('Retry boots same client into zero-AI-connection setup without reset');
 for(const width of [1440,320]){await app.setViewportSize({width,height:900});assert.ok(await app.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));if(out)await app.screenshot({path:out+'/zero-connection-'+width+'.png',mask:[app.locator('input[type=password]')]});}
 const beforeCalls=calls.length;await app.evaluate(()=>window.dispatchEvent(new Event('focus')));await app.waitForTimeout(200);
 assert.ok(calls.slice(beforeCalls).every(c=>!['providers.save','session.create','conversation.send','providers.login'].includes(c.action)));check('Returning to zero-connection setup performs no login, save, chat creation or send');
 await app.setViewportSize({width:1440,height:900});await app.getByRole('button',{name:'Connect AI',exact:true}).click();
 await expect(app.getByRole('heading',{name:'Which service would you like to use?',exact:true})).toBeVisible();
 await app.getByRole('button',{name:/^OpenAI API/}).click();
 const privateKey=app.getByLabel('API key',{exact:true});await expect(privateKey).toBeVisible();await privateKey.fill('synthetic-private-draft-only');
 await app.getByRole('button',{name:'Close panel',exact:true}).click();
 await expect(app.getByRole('alertdialog')).toBeVisible();await app.getByRole('button',{name:'Keep settings open',exact:true}).click();
 await expect(privateKey).toHaveValue('synthetic-private-draft-only');
 assert.ok(!JSON.stringify(await app.evaluate(()=>window.amplifier.getState().view)).includes('synthetic-private-draft-only'));
 check('Leave/cancel keeps unfinished private first-connection input local without saving');
 await app.getByRole('button',{name:'Close panel',exact:true}).click();await app.getByRole('button',{name:'Discard changes',exact:true}).click();
 await expect(app.getByRole('alertdialog')).toHaveCount(0);
 await app.evaluate(()=>window.amplifier.dispatch('view.update',{patch:{panel:'settings',settingsExpanded:['ai-connections'],settingsCanvas:false,aiConnectionEditor:{step:'list'},setupJourney:'connect'}}));
 await expect(app.getByRole('button',{name:'Connect AI',exact:true})).toBeVisible();
 check('Explicit discard then return resumes first-connection entry without provider or login mutation');
 state={...state,revision:state.revision+1,setup:{...state.setup,providersLoadedAt:2,providers:[{id:'fixture',module:'provider-openai',enabled:true,credentialsConfigured:true,config:{default_model:'fixture-model'}}]}};
 await app.evaluate(value=>window.emitState(value),shell.state());await expect(app.getByText('Your first connection is ready',{exact:true})).toBeVisible();
 await expect(app.getByRole('button',{name:'Set up with the assistant',exact:true})).toBeVisible();
 await app.getByRole('button',{name:'Start a chat',exact:true}).click();
 await expect(app.getByRole('region',{name:'Get started',exact:true})).toHaveCount(0);
 assert.ok(!calls.some(c=>['providers.save','providers.login','conversation.send'].includes(c.action)));check('Synthetic ready connection offers optional tour or direct chat without sending/model call');
 // Authentication can also disappear after an edit. The existing shell returns
 // to entry; its local draft must survive until the person chooses Sign in.
 const composer=app.getByRole('textbox',{name:'Message Amplifier',exact:true});await expect(composer).toBeVisible();await composer.fill('Keep this unfinished message');
 attachmentFailure=401;const beforeExpired=calls.length,navigationCount=navigations.length;
 await app.evaluate(async()=>{try{await window.amplifier.dispatch('view.update',{patch:{toolbarMenuOpen:false}})}catch{}});
 await expect(app.getByRole('button',{name:'Sign in',exact:true})).toBeVisible();await expect(app.getByRole('button',{name:'Retry connection',exact:true})).toHaveCount(0);await expect(app.getByRole('button',{name:'Dismiss error',exact:true})).toHaveCount(0);assert.equal(await app.evaluate(()=>window.amplifier.getState().view.draft),'Keep this unfinished message');assert.equal(navigations.length,navigationCount);assert.equal(calls.length,beforeExpired);
 assert.equal(JSON.parse((await storage()).draft).rows[0].text,'Keep this unfinished message');
 check('Lost authentication keeps current-view and journaled draft and offers explicit Sign in without navigation or uncertain-action replay');
 documentSignIn=true;await app.getByRole('button',{name:'Sign in',exact:true}).press('Enter');await expect(app.getByRole('heading',{name:'Sign in to Amplifier',exact:true})).toBeVisible();
 assert.equal(JSON.parse((await storage()).draft).rows[0].text,'Keep this unfinished message');
 check('Chosen Sign in preserves locally journaled live draft through ordinary document navigation');
 assert.deepEqual(errors,[]);check('zero page errors');
 if(out)await writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{await browser?.close();await vite?.close();}
