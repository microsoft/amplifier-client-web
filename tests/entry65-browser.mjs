// Finite ED22 entry consumers: real HTTP/native EventSource, inert local producers only.
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {chromium,expect} from '@playwright/test';
import {createShellHttpFixture} from './shell-http-fixture.mjs';
import {openSettingsPage} from './browser-settings.mjs';
import {bounded} from './shared-work-async.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),out=process.env.ENTRY65_OUTPUT||root+'output/entry65-v33';await mkdir(out,{recursive:true});
const sha=b=>createHash('sha256').update(b).digest('hex');
const inputs=['src/main.jsx','src/base.css','src/api.js','src/shell/runtime.jsx','src/shell/resources.js','src/settings-experience.jsx','src/configuration-scope.jsx','src/setup-journey.jsx','src/new-chat.jsx','src/settings-drafts.jsx','src/window-controls-overlay.js','src/window-controls-overlay.css','public/login.html','public/offline.html','public/pwa.js','public/manifest.webmanifest','public/app-pages.css','tests/entry65-browser.mjs','tests/fixtures/entry65-scenes.jsx','tests/shell-http-fixture.mjs','package-lock.json','build-inputs.lock.json'];
const report={kind:'FINITE_ENTRY65_NATIVE_HTTP_SSE_AND_COMPONENT',sourceBase:'c62783f66e6ea215466496f16e578c395aeaed49',inputs:Object.fromEntries(await Promise.all(inputs.map(async p=>[p,sha(await readFile(root+p))]))),cases:[],http:[],pageErrors:[],forbidden:[],sseFrames:0,closures:[],limits:['No actual PAM/account/provider/model/grant/OSinstall/permissions; no screenshots/pixels/physicalzoom/AT/compliance.','Fake HTTP producer schema-valid presentation receipts, not actual Unified persistence. Normal-signin historical is delegated actualauth handler fakePAM bridge, not real PAM.']};
const baseState=()=>({revision:1,settings:{workspace:'/entry65'},runtime:{available:true},view:{setupJourney:'done',navPinned:false,mode:'chat',workSurface:'chat',draft:'Retained public fixture draft'},sessions:[],workspaces:[],selectedSessionId:null,setup:{configurationTarget:{kind:'global'},providers:[],providersLoadedAt:1,providersLocation:{kind:'managed'},providersWorkspace:'/entry65'},canvas:{open:false}});
let state=baseState(),shell=createShellHttpFixture(()=>state),mode='normal',streams=new Set(),loginError=false,loginPosts=0,offline=true,attached=false,holdFrames=false,holdShell=false,releaseShell,optional=false,holdAttach=false,releaseAttach;
const shells=new Map();
const snapshot=clientKey=>(shells.get(clientKey)||shell).state();
const json=(res,value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value))};
function emit(){state={...state,revision:state.revision+1};for(const res of streams)if(!res.destroyed&&!holdFrames){res.write('event: state\ndata: '+JSON.stringify(snapshot(res.entry65Client))+'\n\n');report.sseFrames++;}}
let vite,browser,context,page,origin,failure;
// No step waits without a limit: a case, the launch and each close end with a
// failure of their own, well inside the time a registry row is given.
const caseLimitMs=90000,closeLimitMs=20000;
const ED=id=>'ED22.'+id;
const optionalSource='export default ({React})=>function EntryOptional(){return React.createElement("span",{"data-entry65-optional":true},"Optional entry witness")}';
const optionalDigest=sha(optionalSource);
async function check(id,leafIds,options,expected,run){if(process.env.ENTRY65_CASES&&!process.env.ENTRY65_CASES.split(',').some(prefix=>id.startsWith(prefix)))return;const row={id,leafIds,options,expected,status:'RUNNING',httpStart:report.http.length,sseStart:report.sseFrames};report.cases.push(row);try{row.observed=await bounded(run(row),caseLimitMs,'Case '+id);row.status='PASS'}catch(e){row.status='FAIL';row.error=e.message;row.body=(await page?.locator('body').innerText().catch(()=>''))?.slice(0,3500);throw e}finally{row.httpEnd=report.http.length;row.sseFrames=report.sseFrames-row.sseStart;await writeFile(out+'/report.json',JSON.stringify(report,null,2)+'\n')}}
async function newPage(path='/',width=1440){await page?.close();page=await context.newPage();page.setDefaultTimeout(8000);await page.setViewportSize({width,height:1000});page.on('pageerror',e=>report.pageErrors.push(e.message));await page.goto(new URL(path,origin).href);}
async function press(target){await target.focus();await expect(target).toBeFocused();await page.keyboard.press('Enter');}
async function sensory(scope='body'){
 // Finish the fixture's bounded initial read responses before taking per-node
 // font witnesses; streaming/in-flight mutations are exercised in other cases.
 await page.waitForTimeout(650);
 await page.emulateMedia({forcedColors:'active',reducedMotion:'reduce'});
 const fonts=await page.locator(scope).evaluate(n=>{
  const nodes=[...n.querySelectorAll('*')].filter(x=>x.namespaceURI==='http://www.w3.org/1999/xhtml'&&x.getClientRects().length&&getComputedStyle(x).visibility!=='hidden'&&!x.closest('[inert]')&&([...x.childNodes].some(t=>t.nodeType===Node.TEXT_NODE&&t.textContent.trim())||x.matches('input,textarea,select')));
  const before=nodes.map(node=>parseFloat(getComputedStyle(node).fontSize));
  return nodes.map((node,i)=>{node.dataset.entry65Font=String(i);node.style.setProperty('font-size',before[i]*2+'px','important');return {id:i,before:before[i]};});
 });
 await page.addStyleTag({content:'html{font-size:200%!important}body,body *{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}p{margin-bottom:2em!important}'});
 const measured=await page.locator(scope).evaluate(n=>{const d=document.documentElement;const root=parseFloat(getComputedStyle(d).fontSize);return {root,scroll:d.scrollWidth,width:innerWidth,forced:matchMedia('(forced-colors: active)').matches,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,controls:[...n.querySelectorAll('button,input:not([type=hidden]),textarea,select,summary,a')].filter(x=>x.getClientRects().length&&!x.disabled).length,overflowNodes:[...n.querySelectorAll('*')].filter(x=>x.getClientRects().length).map(x=>({tag:x.tagName,id:x.id,cls:x.className,x:x.getBoundingClientRect().x,right:x.getBoundingClientRect().right,font:getComputedStyle(x).fontSize,minWidth:getComputedStyle(x).minWidth})).filter(x=>x.right>innerWidth+1||x.x< -1).slice(0,8)}});
 assert.equal(measured.root,32);assert.equal(measured.forced,true);assert.equal(measured.reduced,true);assert.ok(measured.scroll<=measured.width+1,JSON.stringify(measured));
 for(const font of fonts){const value=await page.locator('[data-entry65-font="'+font.id+'"]').evaluate(n=>parseFloat(getComputedStyle(n).fontSize));assert.ok(Math.abs(value/font.before-2)<.01);}
 const textGeometry=await page.locator(scope).evaluate(n=>{
  const failures=[],walker=document.createTreeWalker(n,NodeFilter.SHOW_TEXT);let t;
  while((t=walker.nextNode())){
   const owner=t.parentElement;if(!t.textContent.trim()||!owner.getClientRects().length||getComputedStyle(owner).visibility==='hidden'||owner.closest('[inert],svg,textarea,option'))continue;
   const range=document.createRange();range.selectNodeContents(t);
   for(const b of range.getClientRects()){
    if(!b.width)continue;
    if(b.x< -1||b.right>innerWidth+1)failures.push({tag:owner.tagName,kind:'viewport',x:b.x,right:b.right});
    let scrollReachableX=false,scrollReachableY=false;
    for(let a=owner;a;a=a.parentElement){
     const s=getComputedStyle(a),r=a.getBoundingClientRect();
     if(/auto|scroll/.test(s.overflowX)&&a.scrollWidth>a.clientWidth+1)scrollReachableX=true;
     if(/auto|scroll/.test(s.overflowY)&&a.scrollHeight>a.clientHeight+1)scrollReachableY=true;
     if(!scrollReachableX&&/hidden|clip/.test(s.overflowX)&&(b.x<r.x-1||b.right>r.right+1)||!scrollReachableY&&/hidden|clip/.test(s.overflowY)&&(b.y<r.y-1||b.bottom>r.bottom+1))failures.push({tag:owner.tagName,ancestor:a.tagName,kind:'permanent-ancestor-clip',x:b.x,right:b.right,y:b.y,bottom:b.bottom});
    }
   }
  }return failures;
 });
 assert.deepEqual(textGeometry,[],'Public text must wrap inside ordinary viewport; code/table exceptions are not present in these entry scenes');
 const controls=page.locator(scope).locator('button,input:not([type=hidden]),textarea,select,summary,a').filter({visible:true});
 const focus=[];
 for(const target of await controls.all()){
  if(await target.isDisabled()||await target.evaluate(n=>!!n.closest('[inert]')))continue;
  await target.scrollIntoViewIfNeeded();await target.focus();await page.keyboard.press('Tab');assert.equal(await target.evaluate(n=>n===document.activeElement),false,'Tab must leave the target');await page.keyboard.press('Shift+Tab');await expect(target).toBeFocused();
  const state=await target.evaluate(n=>{const s=getComputedStyle(n),b=n.getBoundingClientRect(),x=Math.max(0,Math.min(innerWidth-1,b.x+b.width/2)),y=Math.max(0,Math.min(innerHeight-1,b.y+b.height/2)),hit=document.elementFromPoint(x,y);return {label:n.getAttribute('aria-label')||n.textContent.trim().slice(0,80)||n.labels?.[0]?.textContent,outline:s.outlineStyle,outlineWidth:parseFloat(s.outlineWidth),boxShadow:s.boxShadow,bounds:{x:b.x,y:b.y,right:b.right,bottom:b.bottom},viewportHeight:innerHeight,visibleCenter:hit===n||n.contains(hit),inert:!!n.closest('[inert]')};});
  assert.ok(state.bounds.x>=-1&&state.bounds.right<=measured.width+1);assert.ok(state.bounds.y>=-1&&state.bounds.bottom<=state.viewportHeight+1,'Focused control vertically clipped: '+JSON.stringify(state));assert.equal(state.visibleCenter,true,'Focused control obscured');assert.ok(state.outline!=='none'&&state.outlineWidth>0,'Focus outline missing: '+JSON.stringify(state));focus.push(state);
 }
 const ax=await page.locator(scope).ariaSnapshot();assert.ok(ax.length>10);return {...measured,fontDoublings:fonts.length,textRangeOverflow:textGeometry,focus,ax:ax.slice(0,1200)};
}
try{
 vite=await createServer({configFile:false,root,cacheDir:root+'output/entry65-v33/vite',server:{host:'127.0.0.1',port:0,hmr:{port:0}},optimizeDeps:{include:['react','react-dom','react-dom/client','react/jsx-runtime','react/jsx-dev-runtime']},plugins:[{name:'entry65-typed-producer',configureServer(server){server.middlewares.use(async(req,res,next)=>{
  const u=new URL(req.url,'http://entry65.invalid');
  const clientKey=req.headers['x-amplifier-client']||u.searchParams.get('clientId');
  try{
   if(u.pathname==='/entry65-scene'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="entry65-fixture"></div><script type="module" src="/tests/fixtures/entry65-scenes.jsx"></script></html>');return;}
   if(u.pathname==='/entry65-optional.js'){res.setHeader('Content-Type','text/javascript');res.end(optionalSource);return;}
   if(u.pathname.startsWith('/entry65-built/')){const path=u.pathname.slice('/entry65-built/'.length);assert.ok(!path.includes('..'));res.setHeader('Content-Type',path.endsWith('.json')||path.endsWith('.webmanifest')?'application/json':path.endsWith('.png')?'image/png':path.endsWith('.css')?'text/css':'text/html');res.end(await readFile(root+'dist/'+path));return;}
   if(u.pathname==='/entry65-login'){let body='';for await(const b of req)body+=b;if(req.method==='POST'){const f=new URLSearchParams(body);assert.equal(f.get('username'),'literal-user');assert.equal(f.get('password'),'literal-paste-password');assert.equal(f.get('csrf'),'literal-csrf');loginPosts++;loginError=true;}res.setHeader('Content-Type','text/html');res.end((await readFile(root+'public/login.html','utf8')).replace('__ERROR__',loginError?'Could not sign in. Check your host username and password and try again.':'').replace('__NEXT__','/').replace('__CSRF__','literal-csrf').replace('action="/login?next=/"','action="/entry65-login"'));return;}
   if(u.pathname==='/entry65-offline'){res.setHeader('Content-Type','text/html');res.end(await readFile(root+'public/offline.html','utf8'));return;}
   if(u.pathname==='/api/health'){report.http.push({method:req.method,path:u.pathname});return offline?json(res,{ok:false},503):json(res,{ok:true,app:'amplifier-unified'});}
   if(u.pathname==='/api/events'){
    report.http.push({method:req.method,path:u.pathname});res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});res.entry65Client=clientKey;streams.add(res);req.on('close',()=>streams.delete(res));if(!holdFrames){res.write('event: state\ndata: '+JSON.stringify(snapshot(clientKey))+'\n\n');report.sseFrames++;}return;
   }
   if(!u.pathname.startsWith('/api/'))return next();
   let raw='';for await(const chunk of req)raw+=chunk;const body=raw?JSON.parse(raw):{};report.http.push({method:req.method,path:u.pathname,...(body.action?{action:body.action,args:body.args,id:body.id}:{})});
   if(['/api/clients/attach','/api/shell','/api/shell/resources'].includes(u.pathname)&&mode==='fail')return json(res,{error:'Literal entry host unavailable'},503);
   if(u.pathname==='/api/clients/attach'){assert.equal(body.kind,'web');if(holdAttach)await new Promise(resolve=>{releaseAttach=resolve});let adapter=shells.get(body.clientId);if(!adapter){adapter=createShellHttpFixture(()=>state);shells.set(body.clientId,adapter);}const value=adapter.response({url:()=>u.href,postDataJSON:()=>body});attached=true;return json(res,value);}
   if(['/api/shell','/api/shell/resources'].includes(u.pathname)&&!attached){
    for(let i=0;i<80&&!attached;i++)await new Promise(resolve=>setTimeout(resolve,25));
    if(!attached)return json(res,{error:'Literal client attachment pending'},503);
   }
   if(['/api/shell','/api/shell/resources'].includes(u.pathname)&&holdShell)await new Promise(resolve=>{releaseShell=resolve});
   const adapter=shells.get(clientKey)||shell;
   const value=adapter.response({url:()=>u.href,postDataJSON:()=>body});
   if(value!==undefined){
    if(optional&&u.pathname==='/api/shell'){
     const instance={id:'entry-optional',package:optionalDigest,slot:'navigation'};
     value.packages[optionalDigest]={url:'/entry65-optional.js',manifest:{id:'entry.safe.optional',version:'1.0.0',apiVersion:'1.0',profile:'trusted-native-component-v1',stateSchema:'entry65-v1',label:'Entry optional witness',slots:['navigation'],capabilities:[]}};value.resolvedInstances.push(instance);value.instanceGenerations[instance.id]=0;value.composition={...value.composition,instances:[...value.composition.instances,instance]};value.effectiveComposition=value.composition;
     value.shellResources.instances[instance.id]={generation:0,stateRevision:state.revision,pending:{},resources:{customSnapshot:{revision:state.revision,value:{view:{}}}}};
    }return json(res,value);
   }
   if(u.pathname==='/api/state')return json(res,snapshot(clientKey));if(u.pathname==='/api/view')return json(res,{accepted:true});
   if(u.pathname==='/api/actions'&&req.method==='GET')return json(res,[]);
   if(u.pathname==='/api/actions'){
    const a=body.action,args=body.args||{};
    if(a==='view.update'){state={...state,view:{...state.view,...args.patch}};emit();return json(res,{accepted:true,id:body.id,state:snapshot(clientKey)});}
    if(a==='session.draft'){state={...state,view:{...state.view,draft:'',panel:null},selectedSessionId:null};emit();return json(res,{accepted:true,id:body.id,state:snapshot(clientKey)});}
    if(a==='settings.connection.start'||a==='settings.connection.select'){
     const editor=a.endsWith('start')?{step:'services'}:{step:'connect',id:'literal-connection',module:args.module,credentialMode:'private'};state={...state,view:{...state.view,aiConnectionEditor:editor}};
     if(a.endsWith('select'))state={...state,setup:{...state.setup,operations:{...state.setup.operations,['providers.credentials:'+args.module]:{phase:'ready',commandId:'literal-credentials',configurationTarget:{kind:'global'}}},credentialCheck:{module:args.module,commandId:'literal-credentials',checkedAt:1,available:false}}};emit();return json(res,{accepted:true,operationId:body.id,result:{editor},state:snapshot(clientKey)});
    }
    if(a==='theme.list')return json(res,{accepted:true,operationId:body.id,result:{items:[],errors:[]}});
    if(a==='externalAgents.list')return json(res,{accepted:true,operationId:body.id,result:{agents:[]}});
    // The computer chooser reads its list for each chat: a host with no computer.
    if(a==='computers.list')return json(res,{accepted:true,operationId:body.id,result:{sessionId:args.sessionId||null,devices:[]}});
    if(a==='modules.diagnostics'){assert.equal(args.scope,'global');state={...state,registry:{configurationTarget:{kind:'global'},diagnostics:{scope:'global',items:[]}}};emit();return json(res,{accepted:true,operationId:body.id,state:snapshot(clientKey)});}
    if(a==='configuration.defaults'){assert.ok(typeof args.workspace==='string');const key=JSON.stringify([args.workspace,args.bundle||'',...(args.location?.kind==='managed'?['managed']:[])]);state={...state,draftDefaults:{...state.draftDefaults,[key]:{phase:'ready',selection:{},bundle:args.bundle||''}}};emit();return json(res,{accepted:true,operationId:body.id,state:snapshot(clientKey)});}
    if(['providers.list','providers.decisionModels','routing.list','externalAgents.list','shell.report','appearance.preview.cancel'].includes(a))return json(res,{accepted:true,operationId:body.id,result:{},state:snapshot(clientKey)});
    report.forbidden.push(a);return json(res,{accepted:false,error:'Unplanned action blocked'},403);
   }
   report.forbidden.push(req.method+' '+u.pathname);return json(res,{error:'Unplanned route blocked'},403);
  }catch(e){report.forbidden.push('producer:'+e.message);if(!res.headersSent)json(res,{error:'Literal producer refused invalid request'},500);else res.end();}
 })}}]});await vite.listen();origin=new URL(vite.resolvedUrls.local[0]).origin;
 browser=await chromium.launch({headless:true,timeout:60000,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),args:process.env.CHROMIUM_SINGLE_PROCESS==='1'?['--no-sandbox','--single-process','--no-zygote','--disable-dev-shm-usage']:['--disable-dev-shm-usage']});
 // Playwright's own Chromium asks for this before a page may write the clipboard.
 context=await browser.newContext({permissions:['clipboard-read','clipboard-write']});
 await context.addInitScript(()=>{
  if(!new URLSearchParams(location.search).has('wco'))return;
  const overlay=new EventTarget();let rect={x:0,y:0,width:innerWidth-80,height:48};overlay.visible=true;overlay.getTitlebarAreaRect=()=>rect;
  Object.defineProperty(navigator,'windowControlsOverlay',{configurable:true,value:overlay});
  window.entry65ActualOverlay={change:(next,visible=true)=>{rect=next;overlay.visible=visible;overlay.dispatchEvent(new Event('geometrychange'))}};
 });
 await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin===origin||u.protocol==='data:'||u.protocol==='about:')return route.continue();report.forbidden.push('off-origin:'+u.origin);return route.abort();});
 // Trusted keyboard paste in the isolated guest browser; no real credentials or
 // claim about an OS password manager's separate autofill integration.
 for(const width of [1440,320])await check('entry-paste-sensory-'+width,[ED('entry.login.password-paste-manager'),ED('entry.login.sensory-reflow-remainder')],{width},'Synthetic password paste and keyboard progression; no secret in retained log or DOM; sensory reflow',async()=>{
  loginError=false;await newPage('/entry65-login',width);const before=loginPosts,username=page.getByLabel('Username',{exact:true}),password=page.getByLabel('Password',{exact:true});
  await expect(page.locator('form')).toHaveAttribute('action','/entry65-login');await expect(page.locator('form')).toHaveAttribute('method',/post/i);
  await username.fill('literal-user');await password.focus();await page.evaluate(async()=>{window.entry65Paste=[];document.querySelector('#password').addEventListener('paste',e=>window.entry65Paste.push({trusted:e.isTrusted,text:e.clipboardData.getData('text/plain')}));await navigator.clipboard.writeText('literal-paste-password')});await page.keyboard.press('Control+V');await expect(password).toHaveValue('literal-paste-password');assert.deepEqual(await page.evaluate(()=>window.entry65Paste),[{trusted:true,text:'literal-paste-password'}]);await expect(password).toHaveAttribute('autocomplete','current-password');await expect(username).toHaveAttribute('autocomplete','username');await page.keyboard.press('Tab');await expect(page.getByRole('button',{name:'Sign in',exact:true})).toBeFocused();await page.keyboard.press('Enter');await expect(page.getByRole('alert')).toContainText('Could not sign in');await expect(password).toHaveValue('');
  // Synthetic autofill-shaped input in both native fields. This exercises form
  // compatibility, not an OS/password-manager credential store or extension.
  await username.fill('literal-user');await password.fill('literal-paste-password');await password.focus();await page.keyboard.press('Shift+Tab');await expect(username).toBeFocused();await page.keyboard.press('Tab');await expect(password).toBeFocused();await page.keyboard.press('Tab');await page.keyboard.press('Enter');await expect(page.getByRole('alert')).toContainText('Could not sign in');await expect(password).toHaveValue('');assert.equal(loginPosts-before,2);assert.ok(!(await page.content()).includes('literal-paste-password'));return {submissions:2,trustedClipboardPaste:true,syntheticAutofillBothFields:true,autofillTier:'Synthetic native field input and autocomplete metadata only; actual OS/password-manager integration remains named-resource blocked',geometry:await sensory()};
 });
 for(const width of [1440,320])await check('offline-noscript-'+width,[ED('entry.offline.noscript-return')],{width,javaScript:false},'NoJS Return is visible keyboard reachable and navigates sameorigin root',async()=>{
  await page?.close();page=await context.newPage();await page.setViewportSize({width,height:1000});
  const cdp=await context.newCDPSession(page);await cdp.send('Emulation.setScriptExecutionDisabled',{value:true});
  try{
   await page.goto(origin+'/entry65-offline');const link=page.getByRole('link',{name:'Return to Amplifier',exact:true});await expect(link).toBeVisible();await link.focus();await expect(link).toBeFocused();await page.keyboard.press('Enter');await page.waitForURL(origin+'/');return {path:new URL(page.url()).pathname,scriptingDisabledViaCDP:true};
  }finally{await cdp.send('Emulation.setScriptExecutionDisabled',{value:false});await cdp.detach();}
 });
 for(const width of [1440,320])await check('offline-sensory-'+width,[ED('entry.offline.sensory-reflow-remainder')],{width},'Offline retry/status readable at2x spacing sensory modes without realnetwork disruption',async()=>{await newPage('/entry65-offline',width);await expect(page.locator('[data-offline-status]')).toContainText('Still waiting');return sensory();});
 // Manifest/icon transport uses only public locked branding copied by maintained predev generator.
 await check('manifest-icons-theme',[ED('entry.pwa.manifest-icon-theme')],{schemes:['light','dark']},'Publicmanifest HTTP and declared icon bytes decode at192/512; app metadata intact, no install',async()=>{
  const response=await context.request.get(origin+'/entry65-built/manifest.webmanifest');assert.equal(response.status(),200);const m=await response.json();assert.equal(m.name,'Amplifier');assert.equal(m.display,'standalone');assert.deepEqual(m.icons.map(x=>x.sizes),['192x192','512x512']);const icons=[];await newPage('/entry65-login');
  for(const icon of m.icons){const url=origin+'/entry65-built'+icon.src;const r=await context.request.get(url);assert.equal(r.status(),200);const b=await r.body();const dimensions=await page.evaluate(async url=>{const img=new Image();img.src=url;await img.decode();return [img.naturalWidth,img.naturalHeight]},url);const size=Number(icon.sizes.split('x')[0]);assert.deepEqual(dimensions,[size,size]);icons.push({src:icon.src,dimensions,bytes:b.length,sha256:sha(b)});}
  const metadata=[];for(const scheme of ['light','dark'])for(const name of ['index.html','login.html','offline.html']){
   await newPage('/entry65-login');const cdp=await context.newCDPSession(page);await cdp.send('Emulation.setScriptExecutionDisabled',{value:true});await page.emulateMedia({colorScheme:scheme});await page.goto(origin+'/entry65-built/'+name);const color=await page.locator('meta[name=theme-color]').getAttribute('content');assert.equal(color,m.theme_color);metadata.push({name,scheme,color});await cdp.send('Emulation.setScriptExecutionDisabled',{value:false});await cdp.detach();
  }return {icons,metadata,theme:m.theme_color,display:m.display,builtIdentity:JSON.parse(await readFile(root+'dist/build.json','utf8'))};
 });
 for(const width of [1440,320])await check('window-overlay-'+width,[ED('entry.pwa.window-overlay'),ED('entry.pwa.sensory-reflow-remainder')],{width},'RealWCOcontroller accepts geometry/hide/resize; actualbutton focus kept and safe placement in rendered rules',async()=>{
  await reset();state.setup.providers=[{id:'literal',enabled:true,config:{default_model:'literal-model'}}];await newPage('/?wco=1',width);
  const root=page.locator('#amp-one'),header=root.locator('.a-work-header');await expect(header).toBeVisible();await expect(root).toHaveAttribute('data-window-controls-overlay','true');
  // Hold the element itself: once the header stacks, another button is the
  // first visible one, and a positional locator would name that control.
  const button=await header.getByRole('button').filter({visible:true}).first().elementHandle();await button.focus();await page.evaluate(()=>window.entry65ActualOverlay.change({x:0,y:8,width:innerWidth-80,height:32}));
  await expect(root).toHaveAttribute('data-window-controls-overlay-stacked','true');await expect.poll(()=>button.evaluate(node=>node.isConnected&&node===document.activeElement)).toBe(true);let bounds=await header.boundingBox();assert.ok(bounds.y>=48,'Production header must move below measured native strip');
  const active=await sensory('.a-work-header');await expect(root).toHaveAttribute('data-window-controls-overlay','true');bounds=await header.boundingBox();assert.ok(bounds.y>=48,'Enlarged production header must remain below native strip');for(const control of active.focus)assert.ok(control.bounds.y>=48);await page.evaluate(()=>window.entry65ActualOverlay.change({x:0,y:0,width:innerWidth-80,height:48},false));await expect(root).not.toHaveAttribute('data-window-controls-overlay','true');return {active,headerBelowNativeStrip:bounds.y};
 });
 for(const width of [1440,320])await check('suggestions-'+width,[ED('entry.new-user.prompt-suggestions')],{width,choices:3},'Threeproductionstarterbuttons fill exactdraft andhidewithoutSend; nonempty hides,clearrestores',async()=>{
  await newPage('/entry65-scene?mode=suggestions',width);const expected=[['Summarize a file','Summarize the file I attach. Highlight the main points, decisions, and next steps. If I have not attached a file yet, ask me for it.'],['Draft an email','Help me draft an email. Ask me who it is for, what I want to say, and the tone I would like.'],['Organize my notes','Help me organize my notes into a summary and action list. Ask me to paste or attach my notes, and keep any missing owners or dates marked as unknown.']];const values=[];
  for(const activation of ['pointer','keyboard'])for(const [title,prompt] of expected){const b=page.getByRole('button',{name:new RegExp('^'+title)});if(activation==='pointer')await b.click();else await press(b);const v=await page.getByRole('textbox',{name:'Literal message draft'}).inputValue();assert.equal(v,prompt);values.push({title,activation,prompt:v});await expect(page.locator('.a-chat-starters')).toHaveCount(0);await press(page.getByRole('button',{name:'Clear local draft'}));}
  assert.deepEqual(await page.evaluate(()=>window.entry65Local.calls),[]);await newPage('/entry65-scene?mode=suggestions-unavailable',width);await expect(page.locator('.a-chat-starters')).toHaveCount(0);return {chosen:values,unavailable:true,send:0};
 });
 for(const variant of ['empty','disabled','auth','decisions','ready'])await check('journey-help-'+variant,[ED('entry.new-user.entry-help-readiness')],{variant},'ProductionSetupJourney readiness, no-chat variant, visible request/cost andblankdraft distinction; no assistant activation',async()=>{
  await newPage('/entry65-scene?mode=journey&variant='+variant);const buttons=page.getByRole('button');if(variant==='ready'){await expect(page.getByRole('button',{name:'Set up with the assistant'})).toBeVisible();await expect(page.getByText('AI service charges may apply.',{exact:false})).toBeVisible();await expect(page.getByRole('button',{name:'Set up with the assistant'})).toHaveAttribute('aria-description',/charges may apply/);}else await expect(buttons).toHaveCount(0);assert.deepEqual(await page.evaluate(()=>window.entry65Local.calls),[]);return {buttons:await buttons.count(),calls:0};
 });
 // One literal full-client producer is reset between pages; native EventSource is never replaced.
 async function reset(m='normal',appearance){await page?.close();page=null;for(const res of streams)res.end();await new Promise(resolve=>setTimeout(resolve,50));state=baseState();if(appearance!==undefined)state.appearance=appearance;mode=m;attached=false;holdFrames=false;holdShell=false;holdAttach=false;optional=false;shell=createShellHttpFixture(()=>state);}
 await check('fullapp-boot-delay-retry',[ED('entry.boot.connecting-error-retry')],{nativeSSE:true},'Attach503 visibleerror; retry,heldbaseline connects timeout, sameclient retry loads fullApp; no writes',async()=>{
  await reset('fail');await newPage('/');await expect(page.getByRole('alert')).toContainText('Literal entry host unavailable');mode='normal';holdFrames=true;await press(page.getByRole('button',{name:'Retry connection'}));await expect(page.getByRole('status')).toContainText('Connecting');await expect(page.getByRole('alert')).toContainText('taking too long',{timeout:15000});holdFrames=false;await press(page.getByRole('button',{name:'Retry connection'}));await expect(page.locator('#amp-one')).toBeVisible();return {nativeEventSource:await page.evaluate(()=>String(EventSource).includes('[native code]')),sseFrames:report.sseFrames};
 });
 await check('fullapp-state-ready-shell-pending',[ED('entry.boot.connecting-error-retry')],{nativeSSE:true},'Valid state is consumed while shell response pending; repeated deliberate Retry remains presentation-only and recovers',async()=>{
  await reset();holdShell=true;await newPage('/');await expect.poll(()=>typeof releaseShell).toBe('function');await page.waitForFunction(()=>window.amplifier?.getState()?.revision>=1);
  await expect(page.getByRole('main',{name:'Connect to Amplifier'})).toBeVisible();assert.ok(await page.getByRole('status').count()>0);holdShell=false;releaseShell();releaseShell=null;await expect(page.locator('#amp-one')).toBeVisible();
  await reset('fail');await newPage('/');await expect(page.getByRole('alert')).toContainText('Literal entry host unavailable');const retry=page.getByRole('button',{name:'Retry connection'}),start=report.http.length;mode='normal';holdAttach=true;await retry.dblclick();
  // The second activation aborts the first one's attachment read. Whether that
  // request reached the host before the abort is the browser's timing, so wait
  // for either outcome; two activations must never make two attachment requests.
  await expect.poll(async()=>typeof releaseAttach==='function'||await page.getByRole('alert').filter({hasText:/connection.*(interrupted|retry)/i}).count()>0).toBe(true);await page.waitForTimeout(100);
  const attempts=report.http.slice(start).filter(r=>r.path==='/api/clients/attach').length;assert.ok(attempts<=1,'Two Retry activations make at most one client attachment request');holdAttach=false;releaseAttach?.();releaseAttach=null;
  // An abort from a superseded attachment read must not be silently swallowed by
  // the still-live successor. Keep a visible, supported explicit recovery.
  await expect(page.getByRole('alert')).toContainText(/connection.*(interrupted|retry)|taking too long/i,{timeout:15000});await press(retry);await expect(page.locator('#amp-one')).toBeVisible();
  assert.ok(report.http.slice(start).every(r=>!r.action||['view.update','providers.list','providers.decisionModels','routing.list','theme.list','modules.diagnostics','externalAgents.list','shell.report','configuration.defaults','computers.list'].includes(r.action)));
  return {nativeFrames:report.sseFrames,pendingDoubleRetryAttachAttempts:attempts,firstReadInvalidated:true,boundedTimeoutAndExplicitRetry:true,noEffectfulAction:true};
 });
 for(const variant of ['missing','failed'])await check('fullapp-appearance-'+variant,[ED('entry.boot.appearance-failure')],{variant,nativeSSE:true},'Missing/failedappearance retained unavailable withretry, noGlobalfallback; newauthoritativereadrecovers',async()=>{
  const valid={namespace:'amplifier.appearance.v2:'+'0'.repeat(32),generation:'entry65',availability:'disconnected',theme:{id:'reference',css:''},renderedPreferences:{}};
  await reset('normal',variant==='missing'?{}:{...valid,availability:'failed',error:'Literal appearance unavailable'});await newPage('/');await expect(page.getByRole('heading',{name:'Appearance unavailable',exact:true})).toBeVisible();if(variant==='failed')await expect(page.getByRole('alert')).toContainText('Literal appearance unavailable');state.appearance=valid;await press(page.getByRole('button',{name:'Retry connection'}));await expect(page.locator('#amp-one')).toBeVisible();return {recovered:true,globalWrites:report.http.filter(x=>x.action?.startsWith('appearance.preferences.')&&x.action!=='appearance.preferences.read').length};
 });
 await check('fullapp-recovery-mode',[ED('entry.boot.recovery-link')],{nativeSSE:true},'Keyboard recoverylink navigates ?shell=recovery; optionalcomponentsdisabled, no restore/reset and draft retained',async()=>{
  await reset('normal',{namespace:'amplifier.appearance.v2:'+'0'.repeat(32),generation:'entry65-recovery',availability:'disconnected',theme:{id:'reference',css:''},renderedPreferences:{interfaceDetail:'detailed'}});
  optional=true;state.view.navPinned=true;state.setup.providers=[{id:'literal',enabled:true,config:{default_model:'literal'}}];await newPage('/');await expect(page.locator('[data-entry65-optional]')).toBeVisible();await press(page.getByText('Shell controls',{exact:true}));const recovery=page.getByRole('link',{name:'Open recovery mode'});await press(recovery);
  await page.waitForURL(/shell=recovery/);await expect(page.locator('#amp-one')).toBeVisible();await expect(page.locator('[data-entry65-optional]')).toHaveCount(0);assert.equal(await page.evaluate(()=>window.amplifier.getState().view.draft),'Retained public fixture draft');
  await page.goBack();await expect(page.locator('[data-entry65-optional]')).toBeVisible();assert.equal(await page.evaluate(()=>window.amplifier.getState().view.draft),'Retained public fixture draft');assert.ok(!report.http.some(x=>['shell.restore','shell.recover','settings.reset'].includes(x.action)));return {samePageHistoryRoundTrip:true,retainedDraft:true,optionalVisibleNormal:true,optionalAbsentRecovery:true,restores:0};
 });
 for(const width of [1440,320])await check('boot-sensory-'+width,[ED('entry.boot.sensory-reflow-remainder')],{width},'Realbooterror controls/announcedstatus keyboard survive2x/sensoryspacing',async()=>{await reset('fail');await newPage('/',width);await expect(page.getByRole('alert')).toContainText('Literal entry host unavailable');return sensory();});
 await check('fullapp-entry-private-guard',[ED('entry.new-user.welcome-ready-directchat')],{nativeSSE:true,width:1440},'EmptyAI entry/privatefirstconnection Keep+discard+return; no save/login/send, ready->blankdraft',async()=>{
  await reset();await newPage('/');await expect(page.getByRole('region',{name:'Get started',exact:true})).toBeVisible();await page.getByRole('button',{name:'Connect AI',exact:true}).click();await page.getByRole('button',{name:/^OpenAI API/}).click();const key=page.getByLabel('API key',{exact:true});await key.fill('literal-private-unsaved');await page.getByRole('button',{name:'Close panel',exact:true}).click();await page.getByRole('button',{name:'Keep settings open',exact:true}).click();await expect(key).toHaveValue('literal-private-unsaved');assert.ok(!JSON.stringify(state.view).includes('literal-private-unsaved'));await page.getByRole('button',{name:'Close panel',exact:true}).click();await page.getByRole('button',{name:'Discard changes',exact:true}).click();await expect(page.locator('.a-settings-experience')).toHaveCount(0);await openSettingsPage(page,'ai-connections');await expect(page.getByRole('button',{name:'Connect AI',exact:true})).toBeVisible();state.setup.providers=[{id:'literal',module:'provider-openai',enabled:true,credentialsConfigured:true,config:{default_model:'literal'}}];emit();await expect(page.getByRole('button',{name:'Start a chat',exact:true})).toBeVisible();await press(page.getByRole('button',{name:'Start a chat',exact:true}));await expect(page.getByRole('region',{name:'Get started',exact:true})).toHaveCount(0);return {privateKeptBeforeDiscard:true,realSSE:true,noSend:true};
 });
 for(const width of [1440,320])await check('entry-sensory-'+width,[ED('entry.new-user.sensory-reflow-remainder')],{width},'Actualfirstconnection/readyjourney controls at2x/sensorymodes remainreadableandoperable',async()=>{await reset();await newPage('/',width);await expect(page.getByRole('region',{name:'Get started',exact:true})).toBeVisible();return sensory('.a-settings-experience');});
 assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.forbidden,[]);report.status='PASS_FINITE';
}catch(e){report.status='FAIL';report.error=e.message;failure=e;throw e}
finally{for(const res of streams)res.end();
 const unclosed=[];
 for(const [label,close] of [['Browser close',()=>browser?.close()],['Vite close',()=>vite?.close()]])await bounded(Promise.resolve().then(close),closeLimitMs,label).catch(e=>unclosed.push(e.message));
 if(unclosed.length){report.status='FAIL';report.error??=unclosed.join('; ')}
 report.closures.push({browserDisconnected:browser?!browser.isConnected():true,viteClosed:!vite?.httpServer?.listening,sseRemaining:streams.size,...(unclosed.length?{unclosed}:{})});report.finishedUtc=new Date().toISOString();await writeFile(out+'/report.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({status:report.status,cases:report.cases.length,pass:report.cases.filter(x=>x.status==='PASS').length,fail:report.cases.filter(x=>x.status==='FAIL').length,pageErrors:report.pageErrors,forbidden:report.forbidden,closures:report.closures}));
 // An unclosed browser or server would keep Node alive after a passing run.
 if(unclosed.length&&!failure)throw Error(unclosed.join('; '));}
