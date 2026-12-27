// Built production App, native keyboard, and a synthetic loopback peer.
// Run `npm run build` first (or pass --build); no Unified server or provider.
// Pass --exact-appearance-matrix with a verified bundled CSS export to run
// Default first, then Reference and the other looks at 1440x900 and 390x844.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,expect as baseExpect} from '@playwright/test';
import {startClientArtifactFixture} from './client-artifact-fixture.mjs';
import {createShellHttpFixture} from './shell-http-fixture.mjs';
import {settingsButton} from './browser-settings.mjs';
import {buildIdentity} from '../scripts/build-identity.mjs';

const expect=baseExpect.configure({timeout:4000});
const out=process.env.AMPLIFIER_TEST_ARTIFACTS||'output/settings-reverse-tab';
// Optional verified Unified export of bundled appearance CSS. The default
// standalone client check uses Reference and needs no Unified checkout.
const lookDirectory=process.env.AMPLIFIER_TEST_BUNDLED_APPEARANCES;
const exactAppearance=process.argv.includes('--exact-appearance-matrix');
assert.ok(!exactAppearance||lookDirectory,'--exact-appearance-matrix requires AMPLIFIER_TEST_BUNDLED_APPEARANCES');
const themes=[{id:'reference',name:'Reference',css:''}];
if(lookDirectory)for(const name of ['default','atelier','aurora','graphite','digital-rain','lightline','ready']){
 themes.push({id:`builtin:${name}`,name,css:await readFile(join(lookDirectory,`${name}.amplifier.css`),'utf8')});
}
const dist=fileURLToPath(new URL('../dist',import.meta.url));
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
if(process.argv.includes('--build'))execFileSync('npm',['run','build'],{stdio:'inherit'});
const built=JSON.parse(await readFile(dist+'/build.json','utf8'));
assert.deepEqual(built,buildIdentity(fileURLToPath(new URL('../',import.meta.url))),'Use a build of the current client source');
const pageHTML=await readFile(dist+'/index.html','utf8');
const assets=['index.html','build.json','appearance-bootstrap.js','pwa.js',...Array.from(pageHTML.matchAll(/(?:src|href)="\/(assets\/[^"]+)"/g),match=>match[1])];
const report={
 revision:git('rev-parse','HEAD'),built,
 hashes:Object.fromEntries(await Promise.all(['src/main.jsx','src/settings-mobile.css','tests/settings-reverse-tab-browser.mjs','tests/shell-http-fixture.mjs','package-lock.json','build-inputs.lock.json'].map(async path=>[path,hash(await readFile(path))]))),
 appearances:Object.fromEntries(themes.map(theme=>[theme.id,hash(theme.css)])),
 assets:Object.fromEntries(await Promise.all(assets.map(async path=>[path,hash(await readFile(dist+'/'+path))]))),
 cases:[],unexpected:[],offOrigin:[],serverErrors:[],
};
const exactCases=exactAppearance?[
 themes.find(theme=>theme.id==='builtin:default'),...themes.filter(theme=>theme.id!=='builtin:default'),
].flatMap(theme=>[[1440,900],[390,844]].flatMap(([width,height])=>['light','dark'].map(colorScheme=>
 ({width,height,forcedColors:'none',colorScheme,theme})))):null;
if(exactAppearance)report.matrix='exact-appearance';
await mkdir(out,{recursive:true});
const save=()=>writeFile(out+'/journey.json',JSON.stringify(report,null,2)+'\n');
const draftText='Synthetic unsent Settings keyboard draft';
const base=theme=>({
 revision:1,settings:{workspace:'/synthetic'},runtime:{available:true},
 view:{mode:'chat',workSurface:'chat',setupJourney:'done',navPinned:true,panel:null,draft:draftText,draftDocument:null},
 sessions:[{id:'draft-chat',title:'Synthetic draft chat',sessionKind:'root',workspace:'/synthetic',workspaceId:'literal',
  status:'idle',historyManaged:true,historyLoaded:true,messages:[],workers:[]}],
 selectedSessionId:'draft-chat',selectedWorkspaceId:'literal',workspaces:[{id:'literal',name:'Synthetic workspace',path:'/synthetic',available:true}],
 appearance:{namespace:'amplifier.appearance.v2:'+'0'.repeat(32),generation:'fixture',availability:'disconnected',
  theme,renderedPreferences:{appearanceId:theme.id}},
 // A literal configured row suppresses first-run onboarding. It has no model
 // or credentials, and the fixture refuses every action that could execute it.
 canvas:{open:false},setup:{providers:[{id:'synthetic',enabled:true,config:{}}],providersLoadedAt:1,providersWorkspace:'/synthetic'},
 diagnostics:{config:{streams:[],destinations:[]}},
});
const readActions=new Set(['shell.report','appearance.client.report','attention.read','theme.list','configuration.defaults','providers.list',
 'providers.decisionModels','providers.suggestionModels','routing.list','modules.diagnostics','externalAgents.list','bundles.list','computers.list']);
const streams=new Set();
let state,shell,current,fixture,browser;
const json=(res,body,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body))};
const emit=()=>{for(const res of streams)res.write(`event: state\ndata: ${JSON.stringify(shell.state())}\n\n`)};

function outlineGeometry(el){
 const rect=el.getBoundingClientRect().toJSON();
 const clip={left:0,top:0,right:innerWidth,bottom:innerHeight};
 const scrollports=[];
 for(let parent=el.parentElement;parent;parent=parent.parentElement){
  const style=getComputedStyle(parent),r=parent.getBoundingClientRect();
  const x=r.left+parent.clientLeft,y=r.top+parent.clientTop;
  if(style.overflowX!=='visible'){
   clip.left=Math.max(clip.left,x);clip.right=Math.min(clip.right,x+parent.clientWidth);
  }
  if(style.overflowY!=='visible'){
   clip.top=Math.max(clip.top,y);clip.bottom=Math.min(clip.bottom,y+parent.clientHeight);
   scrollports.push({className:parent.className,scrollTop:parent.scrollTop,scrollHeight:parent.scrollHeight,
    clientHeight:parent.clientHeight,scrollPaddingBlock:style.scrollPaddingBlock});
  }
 }
 const style=getComputedStyle(el);
 const outline={style:style.outlineStyle,width:parseFloat(style.outlineWidth),offset:parseFloat(style.outlineOffset),color:style.outlineColor};
 const extent=Math.max(0,outline.width+outline.offset);
 const clearance={left:rect.left-clip.left,right:clip.right-rect.right,top:rect.top-clip.top,bottom:clip.bottom-rect.bottom};
 return {rect,clip,clearance,scrollports,outline,outlineWithinClip:Object.values(clearance).every(space=>space>=extent)};
}

async function handle(req,res){
 const url=new URL(req.url,'http://127.0.0.1');
 if(!url.pathname.startsWith('/api/'))return false;
 let raw='';
 for await(const chunk of req)raw+=chunk;
 const body=raw?JSON.parse(raw):{};
 const adapted=shell.response({url:()=>url.href,postDataJSON:()=>body});
 if(adapted!==undefined){json(res,adapted);return true}
 if(url.pathname==='/api/conversation/navigation'&&req.method==='GET'&&!raw&&url.searchParams.size===1){
  const session=state.sessions.find(row=>row.id===url.searchParams.get('sessionId'));
  if(Array.isArray(session?.messages)&&session.messages.length===0){
   json(res,{revision:hash(''),source:'saved',turns:[],totalMessages:0});return true;
  }
 }
 if(url.pathname==='/api/events'&&req.method==='GET'){
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache'});
  streams.add(res);res.on('close',()=>streams.delete(res));emit();return true;
 }
 if(url.pathname==='/api/state'&&req.method==='GET')json(res,shell.state());
 else if(url.pathname==='/api/view'&&req.method==='POST')json(res,{accepted:true});
 else if(url.pathname==='/api/actions'&&req.method==='GET')json(res,[]);
 else if(url.pathname==='/api/actions'&&req.method==='POST'&&body.action==='view.update'){
  const {patch}=body.args;
  current.patches.push(patch);
  state={...state,revision:state.revision+1,view:{...state.view,...patch}};
  emit();json(res,{accepted:true,state:shell.state()});
 }else if(url.pathname==='/api/actions'&&req.method==='POST'&&body.action==='diagnostics.records'){
  const result={action:body.action,items:[{event:'synthetic:started'}]};
  state={...state,revision:state.revision+1,diagnostics:{...state.diagnostics,lastResult:result}};
  emit();json(res,{accepted:true,result});
 }else if(url.pathname==='/api/actions'&&req.method==='POST'&&readActions.has(body.action)){
  // The computer chooser reads its list for each chat: a host with no computer.
  json(res,{accepted:true,result:body.action==='theme.list'?{items:[],errors:[]}:
   body.action==='computers.list'?{sessionId:body.args?.sessionId||null,devices:[]}:{}});
 }else{
  report.unexpected.push({method:req.method,path:url.pathname,action:body.action});
  json(res,{accepted:false,error:'Synthetic fixture refused unplanned request'},403);
 }
 return true;
}

async function journey(row){
 const {width,height,forcedColors,colorScheme}=row;
 const context=await browser.newContext({viewport:{width,height},forcedColors,colorScheme,serviceWorkers:'block'});
 let page,active;
 try{
  await context.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin===fixture.origin||['data:','blob:'].includes(url.protocol))return route.continue();
   report.offOrigin.push(url.origin);return route.abort();
  });
  await context.routeWebSocket('**/*',socket=>{report.unexpected.push({websocket:new URL(socket.url()).pathname});socket.close()});
  page=await context.newPage();
  page.on('pageerror',error=>row.pageErrors.push(error.message));
  page.on('response',response=>{
   if(response.status()>=400)row.httpErrors.push({path:new URL(response.url()).pathname,status:response.status()});
  });
  const dialog=page.getByRole('dialog',{name:'Settings',exact:true});
  const settings=dialog.locator('.a-settings-experience');
  const compact=width===390;
  const heading=title=>settings.locator(compact?'.a-settings-mobile-head h3':'.a-settings-page-heading h3').filter({hasText:new RegExp(`^${title}$`)});
  const close=dialog.getByRole('button',{name:compact?'Close settings':'Close panel',exact:true});
  const options=page.getByRole('button',{name:'App options',exact:true});
  const composer=page.locator('.ProseMirror[contenteditable=true]');
  const section=id=>settings.locator(`button[data-settings-section="${id}"]`);
  const search=settings.getByRole('searchbox',{name:'Find a setting',exact:true});
  const focused=locator=>locator.evaluate(n=>n===document.activeElement);
  active=()=>page.evaluate(()=>{
   const el=document.activeElement,r=el.getBoundingClientRect();
   const hits=el===document.body?0:[.1,.5,.9].flatMap(x=>[.2,.5,.8].map(y=>document.elementFromPoint(r.left+x*r.width,r.top+y*r.height)))
    .filter(hit=>hit&&(el.contains(hit)||Array.from(el.labels||[]).some(label=>label.contains(hit)))).length;
   const content=document.querySelector('.a-settings-content');
   return {tag:el.tagName,name:el.getAttribute('aria-label')||el.labels?.[0]?.innerText||el.innerText?.trim().slice(0,90),rect:r.toJSON(),
    scroll:content?{top:content.scrollTop,rect:content.getBoundingClientRect().toJSON()}:null,
    inDialog:!!el.closest('.a-overlay [role=dialog][aria-modal=true]'),focusVisible:el.matches(':focus-visible'),hits};
  });
  async function key(input,stage,inside=false){
   await page.keyboard.press(input);
   const focus=await active();row.keys.push({input,stage,...focus});
   if(inside)assert.ok(focus.inDialog,`${stage}: ${input} escaped Settings to ${focus.name} (${focus.hits}/9 hits)`);
   return focus;
  }
  async function reach(locator,stage,input='Tab',inside=false){
   await expect(locator).toBeVisible();
   for(let i=0;i<80;i++){
    if(await focused(locator))return;
    await key(input,stage,inside);
   }
   assert.fail(`${stage}: target not reached by native ${input}`);
  }
  async function open(){
   const direct=settingsButton(page);
   const nav=page.getByRole('button',{name:'Open navigation',exact:true});
   if(!await direct.isVisible()&&!await options.isVisible()&&await nav.isVisible()){
    await reach(nav,'Open navigation');await key('Enter','Open navigation');
   }
   if(!await direct.isVisible()){
    await reach(options,'App options');await key('Enter','Open App options');
   }
   const exactOpener=await direct.elementHandle();
   await reach(direct,'Settings entry');
   await key('Enter','Open Settings');
   await expect(dialog).toBeVisible();
   await expect(settings).toHaveAttribute('data-compact',String(compact));
  if(compact){
   await expect(heading('Settings')).toBeFocused();
   await key('Tab','Forward from index heading',true);
   await expect(close).toBeFocused();
  }
   return exactOpener;
  }
  async function appearance(){
   const alreadySelected=await settings.getAttribute('data-settings-page')==='appearance'&&!compact;
   await reach(section('appearance'),'Appearance section','Tab',true);
   await key('Enter','Open Appearance');
   await expect(settings).toHaveAttribute('data-settings-page','appearance');
   await expect(alreadySelected?section('appearance'):heading('Appearance')).toBeFocused();
  if(compact){
   await key('Shift+Tab','Reverse from Appearance heading',true);
   await expect(dialog.getByRole('button',{name:'Back to Settings',exact:true})).toBeFocused();
   await key('Tab','Forward from Back',true);
   await expect(close).toBeFocused();
  }
   const system=settings.getByRole('radiogroup',{name:'Color mode',exact:true}).getByRole('radio',{name:'System',exact:true});
   await expect(system).toBeChecked();
   await reach(system,'System color','Tab',true);
  }
  async function returned(opener){
   await expect(dialog).toHaveCount(0);
   await expect(settingsButton(page)).toBeFocused();
   await expect(composer).toHaveText(draftText);
   assert.equal(state.selectedSessionId,'draft-chat');
   assert.equal(state.view.draft,draftText);
   assert.equal(state.view.draftDocument,null);
   assert.equal(await opener.evaluate(button=>button===document.activeElement),true,'Return to the same opener element');
   assert.equal((await active()).hits,9,'The opener is uncovered');
   await expect(page.locator('[data-part=workspace]')).not.toHaveAttribute('inert','');
   const next=await key('Tab','After close, forward');
   assert.equal(next.inDialog,false);
   assert.ok(next.hits>0 && next.tag!=='BODY','Native Tab resumes in the revealed app');
   await reach(settingsButton(page),'After close, reverse','Shift+Tab');
  }
  async function captureOutline(target,label){
   await expect(target).toBeFocused();
   const geometry=await target.evaluate(outlineGeometry);
   const file=`${width}x${height}-${row.appearance.replace('builtin:','')}-${colorScheme}-${forcedColors}-${label}.png`;
   const bytes=await page.screenshot({path:join(out,file)});
   return {...geometry,file,sha256:hash(bytes)};
  }
  const frames=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  async function activate(target,label,direction='Tab'){
   await reach(target,label,direction,true);
   assert.ok((await active()).hits>0,`${label} must be visible before activation`);
   await key('Enter',label);
  }
  async function returnFrom(parent,title,destination,beforeBack){
   await activate(section(parent),`Open ${title}`);
   await activate(settings.locator(`[data-settings-destination="${destination}"]:visible`),`Open ${destination}`);
   await expect(settings).toHaveAttribute('data-settings-page',destination);
   await beforeBack();
   await activate(settings.locator('.a-settings-breadcrumb:visible'),`Back from ${destination}`);
   await expect(settings).toHaveAttribute('data-settings-page',parent);
   await expect(heading(title)).toBeFocused();
   await frames();
   (row.returnFocus??={})[destination]=await active();
  }
  await page.goto(fixture.origin);
  await expect(composer).toHaveText(draftText);
  await expect(page.locator('#amp-one')).toHaveAttribute('data-theme-scheme',colorScheme);
  await composer.focus(); // Start from the synthetic working draft, then use native keys only.
  await expect(dialog).toHaveCount(0);
  assert.equal(await page.evaluate(()=>matchMedia('(forced-colors: active)').matches),forcedColors==='active');
  let opener=await open();
  if(exactAppearance){
   const {styles,...observed}=await dialog.evaluate(node=>{
    const root=document.querySelector('#amp-one');
    const ai=node.querySelector('button[data-settings-section="ai"]');
    const css=getComputedStyle(node),aiCss=getComputedStyle(ai),rootCss=getComputedStyle(root);
    return {
     viewport:[innerWidth,innerHeight],devicePixelRatio,colorScheme:css.colorScheme,
     prefersDark:matchMedia('(prefers-color-scheme: dark)').matches,
     dialog:{background:css.backgroundColor,color:css.color},
     ai:{background:aiCss.backgroundColor,color:aiCss.color},
     tokens:Object.fromEntries(['--a-surface','--a-ink','--a-accent'].map(name=>[name,rootCss.getPropertyValue(name).trim()])),
     styles:Array.from(root.querySelectorAll(':scope > style'),style=>({text:style.textContent,rules:style.sheet?.cssRules.length||0})),
    };
   });
   const expectedCss=themes.find(theme=>theme.id===row.appearance).css;
   const matching=expectedCss?styles.find(style=>style.text===expectedCss):null;
   const activeDeltas=themes.filter(theme=>theme.css&&styles.some(style=>style.text===theme.css&&style.rules>0)).map(theme=>theme.id);
   row.rendered={...observed,activeDeltas,delta:matching?{sha256:hash(matching.text),rules:matching.rules}:null};
   assert.deepEqual(observed.viewport,[width,height],'Exact browser viewport');
   assert.equal(observed.prefersDark,colorScheme==='dark','Exact browser scheme preference');
   assert.deepEqual(activeDeltas,row.appearance==='reference'?[]:[row.appearance],'Expected parsed bundled delta, or Reference without a delta');
  }
  await appearance();
  if(compact){
   const back=dialog.getByRole('button',{name:'Back to Settings',exact:true});
   await reach(back,'Back to Settings','Shift+Tab',true);
   await key('Enter','Activate Back');
   await expect(settings).toHaveAttribute('data-settings-route','index');
   await expect(heading('Settings')).toBeFocused();
   row.onBack=await active();
   row.firstReverse=await key('Shift+Tab','First reverse Tab after Back');
   if(!row.firstReverse.inDialog){
    row.nextReverse=await key('Shift+Tab','Diagnostic: next reverse Tab after escape');
   }
   assert.ok(row.firstReverse.inDialog,`Shift+Tab after Back escaped to ${row.firstReverse.name} (${row.firstReverse.hits}/9 hits)`);
   await expect(section('privacy')).toBeFocused();
   assert.ok(row.firstReverse.hits>0,'Wrapped target is not covered');
   row.privacyOutline=await captureOutline(section('privacy'),'privacy-after-back');
   await key('Tab','Wrap forward to Close',true);
   await expect(close).toBeFocused();
   await key('Shift+Tab','Wrap reverse to Privacy & data',true);
   await expect(section('privacy')).toBeFocused();
   await key('Tab','Wrap forward again',true);
   await expect(close).toBeFocused();
   await key('Tab','Traverse forward from Close',true);
   await expect(search).toBeFocused();
   row.searchOutline=await captureOutline(search,'search-from-close');
   await key('Shift+Tab','Traverse reverse to Close',true);
  }else{
   await expect(dialog.getByRole('button',{name:'Back to Settings',exact:true})).toHaveCount(0);
   await reach(close,'Desktop reverse traversal from System to Close','Shift+Tab',true);
   await key('Tab','Desktop forward from Close',true);
   await expect(search).toBeFocused();
   await key('Shift+Tab','Desktop reverse to Close',true);
  }
  await expect(close).toBeFocused();
  await key('Enter','Close button');
  await returned(opener);
  opener=await open();
  if(compact){
   await activate(section('connected-apps'),'Open Connected apps');
   const picker=settings.getByRole('combobox',{name:'Settings page',exact:true});
   await reach(picker,'Connected apps Settings page','Tab',true);
   await key('End','Choose Advanced Settings page',true);
   await expect(picker).toHaveValue('advanced');
   await expect(settings).toHaveAttribute('data-settings-page','advanced');
   // Traverse forward past the last visible summary with disclosures closed.
   // Still run the exact Back/reverse sequence if baseline traversal escapes.
   const last=settings.locator('summary:visible').filter({hasText:'Troubleshooting & recovery'});
   await reach(last,'Last visible Advanced control','Tab',true);
   row.forwardFromAdvanced=await key('Tab','Forward from last visible Advanced control');
   const back=dialog.getByRole('button',{name:'Back to Settings',exact:true});
   if(!row.forwardFromAdvanced.inDialog)await key('Tab','Recover from baseline focus loss',true);
   await activate(back,'Back from Advanced','Shift+Tab');
   await expect(settings).toHaveAttribute('data-settings-route','index');
   await expect(heading('Settings')).toBeFocused();
   row.reverseAfterAdvanced=await key('Shift+Tab','First reverse Tab after Back from Advanced',true);
   await expect(section('privacy')).toBeFocused();
  }else{
   await returnFrom('privacy','Privacy & files','diagnostics',async()=>{
    await activate(dialog.getByRole('button',{name:'Read records',exact:true}),'Read synthetic diagnostics');
    await expect(settings.locator('pre:visible')).toContainText('synthetic:started');
   });
   await returnFrom('privacy','Privacy & files','reset',async()=>{
    // This navigation-only peer has no Reset account identity. The dedicated
    // preference-reset journey covers ready review/confirmation keyboard focus.
    await expect(dialog.getByRole('button',{name:'Review reset',exact:true})).toBeDisabled();
    await expect(dialog.getByRole('checkbox',{name:'Remove saved conversations from the app',exact:true})).toHaveCount(0);
    await expect(dialog.getByRole('button',{name:'Reset preferences',exact:true})).toHaveCount(0);
   });
  }
  // A covered composer must not be able to steal focus on an app rerender.
  // Probe focus only; never type in or activate the covered app.
  await composer.evaluate(el=>el.focus());
  row.afterCoveredFocusAttempt=await active();
  await appearance();
  // Escape closes Settings on screen at once. Its request keeps its place in
  // the page's command order, so the host can receive it after the opener has
  // focus again. Count the dismissals once the host has answered this one.
  const dismissed=page.waitForResponse(response=>response.url().endsWith('/api/actions')&&response.request().postDataJSON()?.action==='view.update'&&response.request().postDataJSON().args?.patch?.panel===null);
  // A step that fails before the await below reports itself, not this wait.
  dismissed.catch(()=>{});
  await key('Escape','Escape from System color');
  await returned(opener);
  await dismissed;
  assert.equal(row.patches.filter(p=>p.panel===null).length,2,'Exactly one dismissal per keyboard command');
  assert.deepEqual(row.patches.filter(p=>Object.keys(p).some(k=>['draft','draftDocument','maintenanceDraft','selectedSessionId'].includes(k))),[]);
  row.workflowComplete=true;
  const occluded=Object.entries(row.returnFocus||{}).filter(([,focus])=>!focus.inDialog||focus.hits!==9);
  assert.deepEqual(occluded.map(([destination,focus])=>[destination,focus.hits]),[],'Back must leave its focused heading visible');
  if(compact)assert.ok(row.forwardFromAdvanced.inDialog,'Forward Tab from a closed Advanced disclosure escaped Settings');
  assert.ok(row.afterCoveredFocusAttempt.inDialog,'Covered composer could take focus while Settings was modal');
  if(compact){
   const {outline,outlineWithinClip,clearance}=row.privacyOutline;
   assert.ok(row.firstReverse.focusVisible,'Privacy & data is keyboard focus-visible');
   assert.ok(outline.style==='solid'&&outline.width>=2&&!['transparent','rgba(0, 0, 0, 0)'].includes(outline.color),'Privacy & data retains a solid visible focus ring');
   assert.ok(outlineWithinClip,`Privacy & data focus outline extends beyond the clip: ${JSON.stringify(clearance)}`);
  }
 }catch(error){
  row.failureFocus=await active?.().catch(()=>null);
  row.failureText=await page?.locator('body').innerText({timeout:1000}).then(text=>text.slice(0,1500),()=>null);
  throw error;
 }finally{
  await context.close();
  row.contextClosed=true;
 }
}

try{
 fixture=await startClientArtifactFixture({webDirectory:dist},{handleRequest:handle,errors:report.serverErrors});
 report.origin=fixture.origin;
 browser=await chromium.launch({headless:true,args:['--disable-background-networking','--proxy-server=http://127.0.0.1:9','--proxy-bypass-list=127.0.0.1;localhost']});
 report.chromium=browser.version();
 const cases=exactCases??[
  ...[[390,900],[390,420],[390,844],[1440,900],[1100,525]].flatMap(([width,height])=>['none','active'].map(forcedColors=>
   ({width,height,forcedColors,colorScheme:'light',theme:themes[0]}))),
  ...(lookDirectory?[[390,844],[1440,900]].map(([width,height])=>
   ({width,height,forcedColors:'none',colorScheme:'light',theme:themes.find(theme=>theme.id==='builtin:default')})):[]),
  ...(lookDirectory?[900,420].flatMap(height=>themes.flatMap(theme=>['light','dark']
   .filter(colorScheme=>theme!==themes[0]||colorScheme==='dark')
   .map(colorScheme=>({width:390,height,forcedColors:'none',colorScheme,theme})))):[]),
 ];
 for(const {width,height,forcedColors,colorScheme,theme} of cases){
  if(exactAppearance&&theme.id!=='builtin:default'&&report.cases.some(row=>row.appearance==='builtin:default'&&row.status==='fail')){
   report.unrunReason='Default guard failed';
   break;
  }
  state=base(theme);shell=createShellHttpFixture(()=>state);
  current={width,height,forcedColors,colorScheme,appearance:theme.id,keys:[],patches:[],pageErrors:[],httpErrors:[]};report.cases.push(current);
  try{await journey(current);assert.deepEqual(current.pageErrors,[]);assert.deepEqual(current.httpErrors,[]);current.status='pass'}
  catch(error){current.status='fail';current.error=error.stack;process.exitCode=1}
  console.log(JSON.stringify({width,height,forcedColors,colorScheme,appearance:theme.id,status:current.status,error:current.error?.split('\n')[0]}));
  await save();
 }
 assert.deepEqual(report.unexpected,[]);assert.deepEqual(report.offOrigin,[]);assert.deepEqual(report.serverErrors,[]);
}catch(error){
 if(exactAppearance)report.matrixError=error.stack;
 throw error;
}finally{
 if(exactCases)for(const {width,height,forcedColors,colorScheme,theme} of exactCases){
  if(!report.cases.some(row=>row.width===width&&row.height===height&&row.colorScheme===colorScheme&&row.appearance===theme.id))
   report.cases.push({width,height,forcedColors,colorScheme,appearance:theme.id,status:'unrun',reason:report.unrunReason||report.matrixError?.split('\n')[0]});
 }
 await browser?.close();
 for(const stream of streams)stream.end();
 await fixture?.close();
 report.closed={browserDisconnected:browser?.isConnected()===false,server:!!fixture};
 await save();
}
