// Private loopback production WorkSurface/ArchiveNotice consumer checks.
// Caller holds the existing /tmp/entry65-v33-browser.lock for this whole command.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createServer as createHttpServer} from 'node:http';
import {resolve,extname} from 'node:path';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
const root=fileURLToPath(new URL('../',import.meta.url)),output=process.env.WORKSPACE62_OUTPUT;
assert.ok(output?.startsWith('/tmp/workspace62-'),'Output must be own local temporary evidence');
await mkdir(output,{recursive:true});
const report={kind:'WORKSPACE62_SELECTED_ACTUAL_CONSUMER_COMPONENTS_WITH_LITERAL_PRODUCER',base:'adb88f38975321c05fba4e5733c46e541d6a0f80',
 cases:[],pageErrors:[],forbidden:[],hashes:{},startedAt:new Date().toISOString(),
 limits:['No actual AppService/provider/filesystem/cleanup/archive/global preferences or live LAN effects.',
  'Literal callback arguments and real production component DOM/AX/storage; not installed host, pixels, AT or backend acceptance.',
  'Frozen62 is a different unit from scene/subprobe counts; no aggregate screen or exhaustive product verdict.']};
for(const name of ['src/work-shell.jsx','src/work-landing.jsx','src/adaptive-work.jsx','src/adaptive-work.js',
 'src/bundle-controls.jsx','src/storage-settings.jsx','src/workspace-work.jsx','src/archive-feedback.jsx','src/archive-action.js',
 'src/work-projection-status.jsx','tests/fixtures/workspace62.jsx','tests/workspace62-browser.mjs']){
 report.hashes[name]=createHash('sha256').update(await readFile(root+name)).digest('hex');
}
let vite,browser,page;
const save=()=>writeFile(output+'/report.json',JSON.stringify(report,null,2)+'\n');
try{
 assert.equal(process.getuid(),65534);
 const moduleResponse=(req,res)=>{
  const marker={'/literal-module-a.mjs':'Literal module A','/literal-module-b.mjs':'Literal module B','/literal-invalid.mjs':'INVALID'}[new URL(req.url,'http://literal').pathname];
  if(!marker)return false;
  res.setHeader('Content-Type','text/javascript');
  res.end(marker==='INVALID'?'export default ()=>({notAComponent:true})':`export default ({React})=>{const key=${JSON.stringify(marker)};window.literalModuleFactories??={};const visit=window.literalModuleFactories[key]=(window.literalModuleFactories[key]||0)+1;return function(){return React.createElement('p',{'data-literal-module':key,'data-literal-factory':visit},key)}}`);
  return true;
 };
 if(process.env.WORKSPACE62_STATIC){
  const base=resolve(process.env.WORKSPACE62_STATIC);
  const server=createHttpServer(async(req,res)=>{
   if(moduleResponse(req,res))return;
   const path=resolve(base,'.'+decodeURIComponent(new URL(req.url,'http://literal').pathname));
   if(!path.startsWith(base+'/')){res.writeHead(403);res.end();return}
   try{const bytes=await readFile(path);res.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.woff2':'font/woff2'})[extname(path)]||'application/octet-stream');res.end(bytes)}
   catch{res.writeHead(404);res.end('Literal asset not found')}
  });
  await new Promise(done=>server.listen(0,'127.0.0.1',done));
  vite={resolvedUrls:{local:['http://127.0.0.1:'+server.address().port+'/']},httpServer:server,
   close:()=>new Promise(done=>server.close(done))};
  report.serving='COMPILED_FIXTURE_STATIC_HTTP; compiler process ended before browser command';
 }else{
 vite=await createServer({configFile:false,root,cacheDir:root+'node_modules/.vite-workspace62',server:{host:'127.0.0.1',port:0,hmr:false},
  optimizeDeps:{entries:['tests/fixtures/workspace62.html'],include:['react','react-dom','react-dom/client','lucide-react']},
  plugins:[{name:'literal-module-only',configureServer(server){server.middlewares.use((req,res,next)=>{
  if(!moduleResponse(req,res))next();
 })}}]});
 await vite.listen();
 }
 const origin=vite.resolvedUrls.local[0];report.origin=origin;
 browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',
  args:['--renderer-process-limit=1','--no-zygote','--no-sandbox','--disable-dev-shm-usage']});
 page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'});page.setDefaultTimeout(5000);
 page.on('pageerror',e=>report.pageErrors.push(e.message));
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(url.origin!==new URL(origin).origin||url.pathname.startsWith('/api/')){
   report.forbidden.push({method:route.request().method(),path:url.pathname});return route.abort();
  }return route.continue();
 });
 const state=()=>page.evaluate(()=>window.workspace62.state());
 const calls=async action=>(await state()).calls.filter(c=>c.action===action);
 const btn=name=>page.getByRole('button',{name,exact:true});
 const enter=async target=>{await target.focus();await page.keyboard.press('Enter')};
 const show=async(scene='workspace',config={})=>{
  const client=await page.context().newCDPSession(page);
  await client.send('DOMStorage.enable');
  await client.send('Storage.clearDataForOrigin',{origin,storageTypes:'local_storage'});
  await client.detach();
  await page.goto(origin+'tests/fixtures/workspace62.html?scene='+scene);
  await page.evaluate(()=>sessionStorage.clear());
  await page.waitForFunction(()=>window.workspace62);
  await page.evaluate(config=>window.workspace62.setup(config),config);
 };
 const tab=async name=>{const label=name==='Details'?'Settings':name;await enter(page.getByRole('tablist',{name:'Workspace sections',exact:true}).getByRole('tab',{name:label,exact:true}))};
 async function measured(row,control){
  await control.scrollIntoViewIfNeeded();await control.focus();await expect(control).toBeFocused();
  const m=await control.evaluate(n=>{const r=n.getBoundingClientRect();return {name:n.getAttribute('aria-label')||n.textContent.trim(),
   rect:{left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height},
   inViewport:r.left>=-1&&r.top>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1,
   overflow:document.documentElement.scrollWidth>innerWidth+1,active:document.activeElement===n}});
  assert.equal(m.inViewport,true);assert.equal(m.overflow,false);row.measurements??=[];row.measurements.push(m);
 }
 async function check(id,classes,fn){
  if(process.env.WORKSPACE62_FILTER&&!id.includes(process.env.WORKSPACE62_FILTER))return;
  const row={id,classes,status:'RUNNING'};report.cases.push(row);
  try{await fn(row);row.status='PASS';row.observed=await state()}
  catch(e){row.status='FAIL';row.error=e.message;row.body=(await page.locator('body').innerText()).slice(0,12000)}
  await save();
 }
 for(const width of [1440,320]){
  await page.setViewportSize({width,height:1000});
  await check('workspace-detail-copy.'+width,['/surfaces/3/classes/2','/surfaces/7/classes/0'],async row=>{
   await show();await tab('Details');
   const copy=btn('Copy folder');await measured(row,copy);await enter(copy);
   assert.deepEqual(await calls('INERT_CLIPBOARD'),[{action:'INERT_CLIPBOARD',args:{text:'/literal/workspace/A'}}]);
   await expect(page.getByText('Copied',{exact:true})).toBeVisible();
   await page.evaluate(()=>window.workspace62.clip('denied'));await enter(copy);
   await expect(page.getByText('Select the text and copy it manually.',{exact:true})).toBeVisible();
   row.AX=await page.locator('.a-work-details').first().ariaSnapshot();
  });
  await check('workspace-chats-local-choices.'+width,['/surfaces/3/classes/1'],async row=>{
   await show();const chats=page.getByRole('region',{name:'Workspace chats',exact:true});
   const before=(await state()).state;const search=chats.getByRole('searchbox',{name:'Search your work'});
   await search.fill('Literal');await search.blur();
   await expect.poll(async()=>(await state()).state.view.workWorkspaceChats?.query).toBe('Literal');
   await enter(chats.getByRole('group',{name:'Filter work'}).getByRole('button',{name:'Pick up again',exact:true}));
   const next=chats.getByRole('button',{name:'Next',exact:true});await measured(row,next);await enter(next);
   await expect(chats.locator('[data-session-id="literal-8"]')).toBeVisible();
   await expect(chats.locator('.a-work-pagination')).toContainText('9–12 of 12');
   await enter(chats.getByRole('button',{name:'One at a time',exact:true}));
   await expect(chats.locator('.a-work-card')).toHaveCount(1);
   const live=chats.getByRole('navigation',{name:'Browse Focus items'}).getByRole('status');await expect(live).toContainText('9 of 12');
   await enter(chats.getByRole('button',{name:'Next Focus item'}));await expect(live).toContainText('10 of 12');
   await tab('Files');await tab('Chats');
   await expect(search).toHaveValue('Literal');await expect(chats.getByRole('button',{name:'One at a time',exact:true})).toHaveAttribute('aria-pressed','true');
   assert.equal((await state()).state.view.draft,before.view.draft);
   assert.equal((await state()).state.selectedSessionId,before.selectedSessionId);
   assert.equal((await calls('session.select')).length,0);
   row.AX=await chats.ariaSnapshot();
  });
  await check('workspace-empty-pending-unavailable.'+width,['/surfaces/3/classes/5'],async row=>{
   await show('workspace',{empty:true});
   await expect(page.getByRole('heading',{name:'A fresh place to begin.'})).toBeVisible();
   await page.evaluate(()=>window.workspace62.change({pending:true}));
   await expect(page.getByText('Loading workspace…',{exact:true})).toHaveCount(2);
   await expect(page.getByRole('region',{name:'Workspace chats'})).toHaveCount(0);
   await show('workspace',{missing:true});await expect(page.getByText('This workspace is no longer available. Choose another workspace from the sidebar.')).toBeVisible();
   row.actions=(await state()).calls;
  });
  await check('workspace-bundle-inherit-override.'+width,['/surfaces/3/classes/3'],async row=>{
   await show();await tab('Details');
   const section=page.getByRole('region',{name:'Workspace bundle default',exact:true});
   await expect(section.getByRole('button',{name:'Use inherited workspace default'})).toBeEnabled();
   await section.getByRole('combobox',{name:'Registered root bundles'}).selectOption('literal-custom');
   await expect(section).toContainText('New chats use Custom literal.');
   assert.deepEqual((await calls('bundle.default'))[0].args,{scope:'workspace',bundle:'literal-custom',workspace:'/literal/workspace/A'});
   await enter(section.getByRole('button',{name:'Use inherited workspace default'}));
   assert.deepEqual((await calls('bundle.default'))[1].args,{scope:'workspace',bundle:null,workspace:'/literal/workspace/A'});
   await expect(section).toContainText('Existing chats keep their bundle.');
   await show('workspace',{bundleUnavailable:true});await tab('Details');await expect(page.getByRole('alert').filter({hasText:'Literal default unavailable'})).toBeVisible();
   await expect(btn('Use inherited workspace default')).toBeDisabled();
   row.title='Workspace-mounted inherited/unavailable path; custom override requires exact BundlePicker fixture separately if not reused.';
  });
  await check('workspace-rename-cancel.'+width,['/surfaces/3/classes/4','/surfaces/7/classes/1'],async row=>{
   await show();await tab('Details');await enter(btn('Rename workspace'));
   await expect(page.locator('.a-nav-form input')).toHaveValue('Literal workspace');
   await expect(page.locator('.a-nav-form input')).toBeFocused();
   await page.locator('.a-nav-form input').fill('Private unsaved Ω');await enter(btn('Cancel navigation edit'));
   await expect(page.locator('.a-nav-form')).toHaveCount(0);
   assert.equal((await calls('workspace.rename')).length,0);assert.equal((await calls('workspace.remove')).length,0);
   row.savedName=(await state()).state.workspaces[0].name;assert.equal(row.savedName,'Literal workspace');
  });
  await check('workspace-cleanup-review-only.'+width,['/surfaces/7/classes/2','/surfaces/7/classes/3'],async row=>{
   await show();await tab('Details');await enter(btn('Review workspace file cleanup'));
   const field=page.getByRole('textbox',{name:'Type A to confirm, or paste the full folder path',exact:true}),confirm=btn('Permanently delete workspace files');
   await expect(confirm).toBeDisabled();
   for(const wrong of ['workspace','A/extra',' A','/literal/workspace/A/']){await field.fill(wrong);await expect(confirm).toBeDisabled()}
   await field.fill('A');await expect(confirm).toBeEnabled();
   await field.fill('/literal/workspace/A');await expect(confirm).toBeEnabled();
   assert.deepEqual(await calls('workspace.deleteFilesPreview'),[{action:'workspace.deleteFilesPreview',args:{id:'literal-w1'}}]);
   await tab('Chats');assert.equal((await calls('workspace.deleteFiles')).length,0);
   await show('workspace',{protected:true});await tab('Details');await enter(btn('Review workspace file cleanup'));
   await expect(page.getByRole('alert').filter({hasText:'Literal protected/nonowned/unavailable folder'})).toBeVisible();
   await expect(field).toHaveCount(0);row.disposition='SAFE_REVIEW_SUBCASES_ONLY; ACTUAL_DELETE_AND_I01_UNKNOWN_BLOCKED';
  });
  await check('workspace-passive-coordination-readiness.'+width,['/surfaces/7/classes/5'],async row=>{
   await show();await tab('Details');
   const entry=page.locator('.a-workspace-work-entry');assert.equal((await calls('coordination.list')).length,0);
   await entry.locator('summary').focus();await page.keyboard.press('Enter');
   await expect(page.getByRole('region',{name:'Inspect workspace work'})).toBeVisible();
   await expect.poll(async()=>(await calls('coordination.list')).length).toBe(1);
   assert.deepEqual((await calls('coordination.list'))[0].args,{workspace:'/literal/workspace/A',offset:0,limit:20,includeWorkers:false});
   row.calls=(await state()).calls;assert.ok(row.calls.every(c=>!c.action.startsWith('worker.')&&!c.action.startsWith('task.')));
  });
  await check('projection-too-large.'+width,['/surfaces/35/classes/1'],async row=>{
   await show('projection');await expect(page.getByRole('status')).toContainText('Work details exceed the current loading limit. Your conversation is still available.');
   await expect(page.getByText('Saved conversation still here')).toBeVisible();
   await page.evaluate(()=>window.workspace62.change({status:'loading'}));await expect(page.locator('[data-part=work-projection-status]')).toHaveCount(0);
   await page.evaluate(()=>window.workspace62.change({status:'retrying'}));await expect(page.getByRole('status')).toContainText('Retrying shortly');
   assert.deepEqual((await state()).calls,[]);row.AX=await page.locator('main').ariaSnapshot();
  });
  await check('workspace-named-resource-ownership.'+width,['/surfaces/35/classes/0','/surfaces/35/classes/2'],async row=>{
   await show('resource',{cold:true,resourceStatus:'pending'});
   await expect(page.getByRole('status')).toHaveText('Loading workspace chats…');
   await page.evaluate(()=>window.workspace62.change({cold:false,resourceStatus:'pending'}));await expect(page.getByRole('status')).toHaveCount(0);
   await page.evaluate(()=>window.workspace62.change({resourceStatus:'retry'}));
   const retry=btn('Retry workspace chats');await enter(retry);await expect(retry).toBeDisabled();
   await page.evaluate(()=>window.workspace62.change({resourceQuery:'B'}));await expect(retry).toBeEnabled();
   await page.evaluate(()=>window.workspace62.change({resourceQuery:'A'}));await enter(retry);await expect(retry).toBeDisabled();
   await page.evaluate(()=>window.workspace62.releaseResource(0));await expect(retry).toBeDisabled();
   await expect(page.getByRole('alert')).not.toContainText('Literal old workspace query error');
   await page.evaluate(()=>window.workspace62.releaseResource(1,'accepted'));await expect(retry).toBeEnabled();
   assert.equal((await calls('INERT_RESOURCE_READ')).length,2);row.AX=await page.locator('main').ariaSnapshot();
  });
  await check('archive-notice-keep-dismiss.'+width,['/surfaces/1/classes/2','/surfaces/1/classes/3'],async row=>{
   await show('archive');
   await enter(btn('Archive'));await expect(page.locator('[data-archive-notice]')).toContainText('Chat archived');
   await enter(btn('Keep open'));await expect(btn('Keeping open')).toHaveAttribute('aria-pressed','true');
   await page.evaluate(()=>window.workspace62.expire());await expect(page.locator('[data-archive-notice]')).toBeVisible();
   await enter(btn('Keeping open'));await expect(btn('Keep open')).toHaveAttribute('aria-pressed','false');
   await enter(btn('Dismiss archive notification'));await expect(page.locator('[data-archive-notice]')).toHaveCount(0);
   assert.equal((await calls('session.archive')).length,1);assert.equal((await calls('session.restore')).length,0);
   row.expiry='Explicit same-operation expire while kept; real timer pause/resume is a separate subprobe.';
  });
  await check('shell-recovery-button-refusals.'+width,['/surfaces/2/classes/0'],async row=>{
   for(const target of ['lastGood','default']){
    await show('modules',{recoverMode:'held'});
    await expect(page.getByText('Literal module A',{exact:true})).toBeVisible();
    const details=page.locator('.a-shell-recovery');await details.locator('summary').click();await expect(details).toHaveAttribute('open','');
    const label=target==='lastGood'?'Restore last working shell':'Restore default shell';
    await enter(btn(label));await expect(btn(label)).toBeDisabled();await expect(page.getByText('Restoring shell…',{exact:true})).toBeVisible();
    await page.keyboard.press('Enter');assert.equal((await calls('INERT_RECOVER')).length,1);
    await page.evaluate(()=>window.workspace62.releaseRecover('refused'));
    await expect(page.getByRole('alert').filter({hasText:'Literal deferred recovery refused'})).toBeVisible();
    assert.deepEqual((await calls('INERT_RECOVER'))[0].args,{target});
    row.AX=await details.ariaSnapshot();
   }
  });
  await check('shell-module-identity.'+width,['/surfaces/2/classes/1'],async row=>{
   await show('modules');await expect(page.getByText('Literal module A',{exact:true})).toBeVisible();
   await page.evaluate(()=>window.workspace62.change({moduleUrl:'/literal-module-b.mjs'}));
   await expect(page.getByText('Literal module B',{exact:true})).toBeVisible();
   await expect(page.getByText('Literal module A',{exact:true})).toHaveCount(0);
   await page.evaluate(()=>window.workspace62.change({modulePackage:'literal.replacement',moduleGeneration:2,moduleUrl:'/literal-invalid.mjs'}));
   await expect(page.getByRole('alert').filter({hasText:'Invalid module factory.'})).toBeVisible();
   await page.evaluate(()=>window.workspace62.change({modulePackage:'literal.replacement',moduleGeneration:3,moduleUrl:'/literal-module-a.mjs'}));
   await expect(page.getByText('Literal module A',{exact:true})).toBeVisible();
   await expect(page.getByRole('alert').filter({hasText:'Invalid module factory.'})).toHaveCount(0);
   // Same URL independently: a URL-only identity would leave the same factory.
   const factory=page.locator('[data-literal-module="Literal module A"]');
   const beforePackage=Number(await factory.getAttribute('data-literal-factory'));
   await page.evaluate(()=>window.workspace62.change({modulePackage:'literal.package-only'}));
   await expect(factory).toHaveAttribute('data-literal-factory',String(beforePackage+1));
   await page.evaluate(()=>window.workspace62.change({moduleGeneration:4}));
   await expect(factory).toHaveAttribute('data-literal-factory',String(beforePackage+2));
   row.sameUrlIdentity={beforePackage,afterPackage:beforePackage+1,afterGeneration:beforePackage+2};
   row.statusCallbacks=await calls('MODULE_STATUS');
  });
  await check('shell-missing-builtin-recovery.'+width,['/surfaces/2/classes/3'],async row=>{
   await show('modules',{noBuiltin:true,recovery:true});
   await expect(page.getByText('Recovery mode: optional components are disabled.',{exact:true})).toBeVisible();
   await expect(page.getByRole('link',{name:'Open with standard navigation',exact:true})).toHaveAttribute('href','?shell=recovery');
   await expect(page.locator('[data-shell-package="literal.optional"]')).toHaveCount(0);
   assert.equal((await calls('INERT_RECOVER')).length,0);
   row.limits='Frontend decoded invalid/missing/custom composition recovery only; not server-side manifest validator or optional package execution.';
  });
 }
 report.summary={scenes:report.cases.length,pass:report.cases.filter(r=>r.status==='PASS').length,fail:report.cases.filter(r=>r.status==='FAIL').length};
 if(report.summary.fail||report.pageErrors.length||report.forbidden.length)process.exitCode=1;
 console.log(JSON.stringify({summary:report.summary,failed:report.cases.filter(r=>r.status==='FAIL').map(r=>({id:r.id,error:r.error})),pageErrors:report.pageErrors,forbidden:report.forbidden}));
}finally{
 await browser?.close();await vite?.close();report.closure={browserDisconnected:browser?!browser.isConnected():true,listenerClosed:!vite?.httpServer?.listening};
 report.finishedAt=new Date().toISOString();await save();
}