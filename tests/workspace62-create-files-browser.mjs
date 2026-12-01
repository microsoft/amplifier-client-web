// Finite selected G03 consumers, not actual filesystem/provider/host acceptance.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';

assert.equal(process.env.WORKSPACE62_BROWSER_LOCK,'/tmp/entry65-v33-browser.lock','Run under the shared-lock runner');
const root=fileURLToPath(new URL('../',import.meta.url));
const output=process.env.WORKSPACE62_OUTPUT;
assert.ok(output?.startsWith('/tmp/workspace62-createfiles-results-b738/'),'Explicit LOCAL guest result directory');
const only=(process.env.WORKSPACE62_CASE||'').split(',').filter(Boolean);
const cases=[],effects=[],closures={contexts:0,pages:0,browser:false,listener:false};
const sources={};
for(const file of ['src/workspace-setup.jsx','src/work-shell.jsx','src/settings-ui.jsx','src/workspace-starters.jsx','package-lock.json','build-inputs.lock.json','tests/workspace62-create-files-fixture.jsx','tests/workspace62-create-files-browser.mjs'])
 sources[file]=createHash('sha256').update(await readFile(root+file)).digest('hex');
let vite,browser,fatal;
const btn=(page,name)=>page.getByRole('button',{name,exact:true});
const key=async(page,control,press='Enter')=>{await control.focus();await expect(control).toBeFocused();await page.keyboard.press(press)};
const calls=(page,action)=>page.evaluate(action=>window.calls.filter(row=>row.action===action),action);
const mutations=page=>page.evaluate(()=>window.calls.filter(row=>['workspace.prepare','workspace.create','workspace.add','locations.create'].includes(row.action)));
await mkdir(output,{recursive:true});
try{
 vite=await createServer({root,configFile:false,server:{host:'127.0.0.1',port:0,hmr:false},
  optimizeDeps:{include:['react','react-dom/client','react/jsx-runtime']},
  plugins:[{name:'workspace62-consumers',configureServer(server){server.middlewares.use((req,res,next)=>{
   if(!req.url?.startsWith('/workspace62-fixture'))return next();
   res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:auto!important;overflow:auto!important}#fixture{max-width:900px;margin:auto;padding:12px;min-width:0}#amp-one{min-height:100vh}</style><div id="root"></div><script type="module" src="/tests/workspace62-create-files-fixture.jsx"></script>');
  })}}]});
 await vite.listen();const server=vite.httpServer,origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=1','--disable-gpu','--no-zygote']});
 async function run(id,config,check){
  if(only.length&&!only.some(part=>id.includes(part)))return;
  const context=await browser.newContext({viewport:{width:390,height:900}}),page=await context.newPage(),errors=[];
  page.setDefaultTimeout(5000);
  page.on('pageerror',error=>errors.push(error.message));
  await context.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin!==origin||url.pathname.startsWith('/api/')){effects.push({id,url:route.request().url()});return route.abort()}
   return route.continue();
  });
  let row={id,config,status:'FAIL'};
  try{
   await page.goto(origin+'/workspace62-fixture?config='+encodeURIComponent(JSON.stringify(config)));
   await expect(page.getByRole('heading',{name:'Inert workspace consumers'})).toBeVisible();
   await check(page);
   assert.deepEqual(errors,[],'No unhandled browser errors');
   row={...row,status:'PASS'};
  }catch(error){row.error=error.message}
  finally{
   row.calls=await page.evaluate(()=>window.calls).catch(()=>[]);
   row.choices=await page.evaluate(()=>window.choices).catch(()=>[]);
   row.done=await page.evaluate(()=>window.done).catch(()=>[]);
   row.clipboardCalls=await page.evaluate(()=>window.clipboardCalls).catch(()=>[]);
   row.observations=await page.evaluate(()=>window.observations).catch(()=>[]);
   row.ax=await page.locator('#fixture').ariaSnapshot({timeout:1000}).catch(()=>null);
   row.geometry=await page.evaluate(()=>({scrollWidth:document.documentElement.scrollWidth,width:innerWidth})).catch(()=>null);
   row.pageErrors=errors;
   await page.close();closures.pages++;await context.close();closures.contexts++;
   row.closed=true;cases.push(row);await writeFile(output+'/'+id+'.json',JSON.stringify(row,null,2));
   console.log(id+': '+row.status);
  }
 }

 await run('create3.starters',{starters:'hold'},async p=>{
  const select=p.getByRole('combobox',{name:'Start from…'});
  await expect(select).toHaveValue('blank');await expect(select.locator('option')).toHaveText(['Blank']);
  await p.evaluate(()=>window.settle('starters',{accepted:true,result:{items:[
   {id:'blank',name:'Blank',description:'Empty synthetic folder',repositories:[],rootGit:false},
   {id:'custom',name:'Team notes',description:'Synthetic custom starter',repositories:[],rootGit:false}
  ],bundles:[]}}));
  await expect(select.locator('option')).toHaveText(['Blank','Team notes']);
  await select.focus();await p.keyboard.press('ArrowDown');await p.keyboard.press('Enter');
  await expect(select).toHaveValue('custom');
  await expect(p.getByText('Synthetic custom starter',{exact:false})).toBeVisible();
  await p.getByLabel('Workspace name',{exact:true}).fill('Notes');
  await key(p,btn(p,'Create workspace'));
  assert.equal((await calls(p,'workspace.prepare'))[0].args.starterId,'custom');
  assert.equal((await calls(p,'workspace.create'))[0].args.planId,'synthetic-plan-001');
 });
 await run('create3.unavailable',{starters:'error'},async p=>{
  await expect(p.getByRole('alert')).toContainText('Blank creation remains available');
  await expect(p.getByRole('combobox')).toHaveValue('blank');
  await p.getByLabel('Workspace name',{exact:true}).fill('Blank fallback');
  await key(p,btn(p,'Create workspace'));
  assert.equal((await calls(p,'workspace.prepare'))[0].args.starterId,'blank');
 });
 await run('create4.path-child',{surface:'form'},async p=>{
  await key(p,p.locator('summary').filter({hasText:'More options'}));
  await p.getByLabel('Create in',{exact:true}).fill('/synthetic');
  await key(p,btn(p,'Browse'));
  await expect(p.getByText('Choose a folder',{exact:true})).toBeVisible();
  await key(p,btn(p,'Up'));
  assert.equal((await calls(p,'locations.list')).at(-1).args.path,'/');
  await key(p,btn(p,'New folder'));await p.getByLabel('New folder name').fill('never-created');
  await key(p,p.locator('.a-create-folder').getByRole('button',{name:'Cancel',exact:true}));
  assert.equal((await calls(p,'locations.create')).length,0);
  await key(p,btn(p,'Close location picker'));
  assert.equal((await mutations(p)).length,0);
  await key(p,btn(p,'Browse'));await key(p,btn(p,'Use this folder'));
  await expect(p.getByLabel('Create in',{exact:true})).toHaveValue('/synthetic');
  await p.getByLabel('Workspace name',{exact:true}).fill('Root checked');
  await key(p,btn(p,'Create workspace'));
  assert.equal((await calls(p,'workspace.prepare'))[0].args.root,'/synthetic');
 });
 await run('create5.switch-back',{},async p=>{
  await p.getByLabel('Workspace name',{exact:true}).fill('Kept name');
  await key(p,btn(p,'Use an existing folder'));
  await expect(p.getByRole('form',{name:'Use existing folder'})).toBeVisible();
  await p.getByLabel('Folder on inert host',{exact:true}).fill('/synthetic/existing');
  await key(p,btn(p,'Create a new workspace'));
  await expect(p.getByLabel('Workspace name',{exact:true})).toHaveValue('Kept name');
  await key(p,btn(p,'Use an existing folder'));
  await expect(p.getByLabel('Folder on inert host',{exact:true})).toHaveValue('/synthetic/existing');
  assert.deepEqual(await mutations(p),[]);
 });
 for(const name of ['Cancel workspace setup','Cancel'])await run('create6.cancel-'+(name==='Cancel'?'text':'x'),{},async p=>{
  await p.getByLabel('Workspace name',{exact:true}).fill('Not created');await key(p,btn(p,name));
  assert.equal(await p.evaluate(()=>window.cancelled),1);assert.deepEqual(await mutations(p),[]);
 });
 await run('create7.limits',{},async p=>{
  const input=p.getByLabel('Workspace name',{exact:true}),submit=btn(p,'Create workspace');
  await expect(input).toBeFocused();await expect(submit).toBeDisabled();
  await input.fill('   ');await expect(submit).toBeDisabled();
  await input.fill('');await input.pressSequentially('a'.repeat(201));await expect(input).toHaveValue('a'.repeat(200));
  await key(p,submit);assert.equal((await calls(p,'workspace.prepare'))[0].args.name.length,200);
 });
 for(const mode of ['create','attach'])await run('create8.pending-'+mode,{mode,save:'hold'},async p=>{
  await p.getByLabel(mode==='create'?'Workspace name':'Folder on inert host',{exact:true}).fill(mode==='create'?'Pending':'/synthetic/existing');
  await key(p,btn(p,mode==='create'?'Create workspace':'Use folder'));
  await expect(p.getByRole('form')).toHaveAttribute('aria-busy','true');
  await expect(btn(p,'Saving…')).toBeDisabled();await expect(btn(p,'Cancel workspace setup')).toBeDisabled();
  await expect(p.getByLabel(mode==='create'?'Workspace name':'Folder on inert host',{exact:true})).toBeDisabled();
  await p.locator('form').evaluate(node=>{node.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));node.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))});
  assert.equal((await calls(p,mode==='create'?'workspace.create':'workspace.add')).length,1);
  await p.evaluate(()=>window.settle('save',{accepted:true,result:{workspaceId:'synthetic-new',path:'/synthetic/workspace-new'}}));
  await expect(p.getByRole('form')).toHaveAttribute('aria-busy','false');
  assert.equal(await p.evaluate(()=>window.done.length),1);
 });
 for(const mode of ['create','attach'])await run('create8.lost-'+mode,{mode,save:'lost'},async p=>{
  await p.getByLabel(mode==='create'?'Workspace name':'Folder on inert host',{exact:true}).fill(mode==='create'?'Unknown':'/synthetic/existing');
  await key(p,btn(p,mode==='create'?'Create workspace':'Use folder'));
  await expect(p.getByRole('alert')).toContainText('Synthetic ACK lost');
  await expect(p.getByRole('alert')).toContainText('not confirmed');
  await expect(btn(p,mode==='create'?'Create workspace':'Use folder')).toBeDisabled();
  await p.locator('form').evaluate(node=>node.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
  assert.equal((await calls(p,mode==='create'?'workspace.create':'workspace.add')).length,1);
  assert.equal(await p.evaluate(()=>window.done.length),0);
 });
 await run('create8.definite-refusal',{save:'refused'},async p=>{
  await p.getByLabel('Workspace name',{exact:true}).fill('Retained');
  await key(p,btn(p,'Create workspace'));await expect(p.getByRole('alert')).toHaveText('Synthetic save refused');
  await expect(p.getByLabel('Workspace name',{exact:true})).toHaveValue('Retained');
  await expect(btn(p,'Create workspace')).toBeEnabled();
 });

 await run('picker3.previous',{surface:'picker'},async p=>{
  await expect(btn(p,'Previous')).toBeDisabled();await key(p,btn(p,'Next'));
  await expect(btn(p,'Workspace 79 · /synthetic/79')).toBeVisible();
  await key(p,btn(p,'Previous'));await expect(btn(p,'Workspace 0 · /synthetic/0')).toBeVisible();
  assert.deepEqual((await calls(p,'workspace.list')).map(row=>row.args.offset),[0,40,0]);
 });
 await run('picker4.no-workspace',{surface:'picker'},async p=>{
  const control=p.getByRole('button',{name:/^No workspace/});
  await expect(control).toHaveAttribute('aria-pressed','false');await key(p,control,'Space');
  await expect(control).toHaveAttribute('aria-pressed','true');
  assert.deepEqual(await p.evaluate(()=>window.choices),[{workspace:'',location:{kind:'managed'}}]);
 });
 await run('picker5.nested-back',{surface:'picker'},async p=>{
  await key(p,btn(p,'New workspace'));await expect(p.getByLabel('Workspace name',{exact:true})).toBeFocused();
  await key(p,btn(p,'Back to workspaces'));await expect(p.getByRole('searchbox')).toBeFocused();
  await key(p,btn(p,'Use existing folder'));await expect(p.getByLabel('Folder on inert host',{exact:true})).toBeFocused();
  await key(p,btn(p,'Cancel'));await expect(p.getByRole('searchbox')).toBeFocused();assert.deepEqual(await mutations(p),[]);
 });
 for(const mode of ['create','attach'])for(const save of ['hold','lost'])await run('nested.back-'+mode+'-'+save,{surface:'picker',save},async p=>{
  const enter=async()=>{
   await key(p,btn(p,mode==='create'?'New workspace':'Use existing folder'));
   await p.getByLabel(mode==='create'?'Workspace name':'Folder on inert host',{exact:true}).fill(mode==='create'?'Same intention':'/synthetic/existing');
   await key(p,btn(p,mode==='create'?'Create workspace':'Use folder'));
   if(save==='hold')await expect(p.getByRole('form')).toHaveAttribute('aria-busy','true');
   else await expect(p.getByRole('alert')).toContainText('not confirmed');
  };
  await enter();
  const back=btn(p,'Back to workspaces'),enabled=await back.isEnabled();
  await p.evaluate(enabled=>window.observations.push({backEnabled:enabled}),enabled);
  if(enabled){
   // Discriminator: reproduce the reviewer's exposed Back -> reentry route.
   await key(p,back);await expect(p.getByRole('searchbox')).toBeVisible();await enter();
  }else{
   await expect(back).toBeDisabled();await back.evaluate(node=>node.click());
   await expect(p.getByRole('form')).toBeVisible();
   await p.locator('form').evaluate(node=>node.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
  }
  const action=mode==='create'?'workspace.create':'workspace.add',writes=await calls(p,action);
  await p.evaluate(writes=>window.observations.push({writes}),writes);
  if(save==='hold'){
   await p.evaluate(()=>window.settleAll('save',{accepted:true,result:{path:'/synthetic/workspace-new'}}));
   await expect(p.getByRole('form')).toHaveAttribute('aria-busy','false');
  }else{
   await expect(p.getByRole('alert')).toContainText(mode==='create'?'synthetic-plan-001':'/synthetic/existing');
  }
  assert.deepEqual(writes.map(row=>row.args),[mode==='create'?{planId:'synthetic-plan-001',fromDraft:true}:{path:'/synthetic/existing',fromDraft:true}],'Back/reentry must not issue a second same-intention mutation');
  assert.equal(enabled,false,'Nested Back honors the child pending/unconfirmed lock');
  assert.equal((await p.evaluate(()=>window.choices)).length,save==='hold'?1:0);
  if(mode==='create')assert.equal((await calls(p,'workspace.prepare')).length,1);
 });
 for(const mode of ['create','attach'])await run('nested.abandoned-'+mode,{surface:'picker',save:'hold'},async p=>{
  await key(p,btn(p,mode==='create'?'New workspace':'Use existing folder'));
  await p.getByLabel(mode==='create'?'Workspace name':'Folder on inert host',{exact:true}).fill(mode==='create'?'Abandoned':'/synthetic/existing');
  await key(p,btn(p,mode==='create'?'Create workspace':'Use folder'));
  await expect(p.getByRole('form')).toHaveAttribute('aria-busy','true');
  await p.evaluate(()=>window.abandon());await expect(p.locator('.a-workspace-picker')).toHaveCount(0);
  await p.evaluate(()=>window.remount());await expect(p.getByRole('searchbox')).toBeVisible();
  await p.evaluate(()=>window.settleAll('save',{accepted:true,result:{path:'/synthetic/workspace-new'}}));
  // Flush the exact settled callback chain; no timed status read or second action.
  await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.deepEqual(await p.evaluate(()=>window.choices),[],'An abandoned form must not choose into the replacement picker');
  assert.equal((await calls(p,mode==='create'?'workspace.create':'workspace.add')).length,1);
  await expect(btn(p,'Workspace 2 · /synthetic/2')).toHaveAttribute('aria-pressed','true');
 });
 await run('nested.abandoned-prepare',{surface:'picker',prepare:'hold'},async p=>{
  await key(p,btn(p,'New workspace'));await p.getByLabel('Workspace name',{exact:true}).fill('Abandoned preparation');
  await key(p,btn(p,'Create workspace'));await expect(p.getByRole('form')).toHaveAttribute('aria-busy','true');
  await p.evaluate(()=>window.abandon());await expect(p.locator('.a-workspace-picker')).toHaveCount(0);
  await p.evaluate(()=>window.settleAll('prepare',{accepted:true,result:{disposition:'create',planId:'synthetic-plan-001',path:'/synthetic/workspace-new'}}));
  await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.deepEqual(await calls(p,'workspace.create'),[],'Abandoned read preparation must not advance into creation');
  assert.deepEqual(await p.evaluate(()=>window.choices),[]);
 });
 for(const mode of ['create','attach'])await run('nested.refused-'+mode,{surface:'picker',save:'refused'},async p=>{
  await key(p,btn(p,mode==='create'?'New workspace':'Use existing folder'));
  await p.getByLabel(mode==='create'?'Workspace name':'Folder on inert host',{exact:true}).fill(mode==='create'?'Refused':'/synthetic/existing');
  await key(p,btn(p,mode==='create'?'Create workspace':'Use folder'));
  await expect(p.getByRole('alert')).toHaveText('Synthetic save refused');
  await expect(btn(p,'Back to workspaces')).toBeEnabled();await key(p,btn(p,'Back to workspaces'));
  await expect(p.getByRole('searchbox')).toBeFocused();
  assert.equal((await calls(p,mode==='create'?'workspace.create':'workspace.add')).length,1);
  assert.deepEqual(await p.evaluate(()=>window.choices),[]);
 });
 await run('picker6.cold-empty',{surface:'picker',list:'hold'},async p=>{
  await expect(p.getByRole('status')).toHaveText('Finding workspaces…');
  await expect(p.getByLabel('Workspaces',{exact:true})).toHaveAttribute('aria-busy','true');
  await p.evaluate(()=>window.settle('list',{accepted:true,result:{items:[],total:0,nextOffset:null}}));
  await expect(p.getByRole('status')).toContainText('No workspaces yet');
  await expect(btn(p,'New workspace')).toBeEnabled();
 });
 await run('picker6.failed-retry',{surface:'picker',list:'error'},async p=>{
  await expect(p.getByRole('alert')).toContainText('Synthetic workspace list refused');
  await p.evaluate(()=>window.config.list='empty');await key(p,btn(p,'Try again'));
  await expect(p.getByRole('status')).toContainText('No workspaces yet');await expect(p.getByRole('alert')).toHaveCount(0);
 });
 await run('picker7.held-refused-choice',{surface:'picker',choose:'hold'},async p=>{
  const choice=btn(p,'Workspace 0 · /synthetic/0'),none=p.getByRole('button',{name:/^No workspace/});
  await expect(choice).toBeVisible();await key(p,choice);
  await expect(p.locator('.a-workspace-picker')).toHaveAttribute('aria-busy','true');
  await expect(choice).toBeDisabled();await expect(none).toBeDisabled();await expect(btn(p,'New workspace')).toBeDisabled();
  await p.evaluate(()=>window.settle('choose',{message:'Synthetic selection refused'},true));
  await expect(p.getByRole('alert')).toContainText('Synthetic selection refused');
  await expect(choice).toHaveAttribute('aria-pressed','false');await expect(none).toHaveAttribute('aria-pressed','false');
  await expect(btn(p,'Workspace 2 · /synthetic/2')).toHaveAttribute('aria-pressed','true');
  assert.deepEqual(await p.evaluate(()=>window.choices),[{workspace:'/synthetic/0',location:{kind:'workspace'}}]);
 });

 await run('files2.directory-parent',{surface:'files'},async p=>{
  await expect(btn(p,'Parent folder')).toBeDisabled();await key(p,btn(p,'child'));
  await expect(p.locator('.a-work-file-path code')).toHaveText('/synthetic/workspace/child');
  await key(p,btn(p,'Parent folder'));await expect(p.locator('.a-work-file-path code')).toHaveText('/synthetic/workspace');
  assert.deepEqual((await calls(p,'locations.list')).map(row=>row.args.path),['/synthetic/workspace','/synthetic/workspace/child','/synthetic/workspace']);
  assert.deepEqual(await calls(p,'canvas.openFile'),[]);
 });
 for(const clipboard of ['success','denied'])await run('files3.copy-'+clipboard,{surface:'files',clipboard},async p=>{
  await key(p,btn(p,'Copy path for notes.txt'));
  if(clipboard==='success')await expect(p.getByRole('status')).toHaveText('Path copied: notes.txt');
  else await expect(p.getByRole('alert')).toHaveText('Clipboard unavailable.');
  assert.deepEqual(await p.evaluate(()=>window.clipboardCalls),['/synthetic/workspace/notes.txt']);
  assert.deepEqual(await calls(p,'canvas.openFile'),[]);
 });
 for(const selectedSessionId of [null,'foreign'])await run('files4.'+(selectedSessionId||'no-chat'),{surface:'files'},async p=>{
  await p.evaluate(id=>window.patch({selectedSessionId:id,sessions:id?[{id,workspace:'/synthetic/other',title:'Foreign'}]:[]}),selectedSessionId);
  await expect(p.locator('[data-action="canvas.openFile"]')).toBeDisabled();
  await expect(p.getByText('Open a chat in this workspace to preview a file beside it.')).toBeVisible();
  assert.deepEqual(await calls(p,'canvas.openFile'),[]);
 });
 await run('files4.pending-open',{surface:'files',open:'hold'},async p=>{
  const file=p.locator('[data-action="canvas.openFile"]');await expect(file).toBeEnabled();
  await p.evaluate(()=>window.patch({navigationPending:true}));await expect(file).toBeDisabled();
  await p.evaluate(()=>window.patch({navigationPending:false}));await key(p,file);
  await expect(file).toHaveAttribute('aria-busy','true');await expect(file).toContainText('Opening…');
  await expect(file).toBeDisabled();await expect(btn(p,'child')).toBeDisabled();
  assert.deepEqual((await calls(p,'canvas.openFile'))[0].args,{sessionId:'synthetic-chat',workspace:'/synthetic/workspace',path:'/synthetic/workspace/notes.txt',showConversation:true});
  await p.evaluate(()=>{window.patch({selectedSessionId:null});window.settle('open',{accepted:false,error:'OBSOLETE refusal'})});
  await expect(p.getByRole('alert')).toHaveCount(0);assert.equal((await calls(p,'canvas.openFile')).length,1);
 });
 for(const locations of ['missing','denied','empty'])await run('files5.list-'+locations,{surface:'files',locations},async p=>{
  if(locations==='empty'){await expect(p.getByRole('status').filter({hasText:'Loading files'})).toHaveCount(0);await expect(p.locator('.a-work-file-row')).toHaveCount(0);await expect(p.getByRole('alert')).toHaveCount(0)}
  else await expect(p.getByRole('alert')).toHaveText('Synthetic '+locations+' location');
  assert.equal((await calls(p,'locations.list')).length,1);assert.deepEqual(await calls(p,'canvas.openFile'),[]);
 });
 await run('files5.loading',{surface:'files',locations:'hold'},async p=>{
  await expect(p.getByRole('status')).toHaveText('Loading files…');
  await p.evaluate(()=>window.settle('locations',{accepted:false,error:'Synthetic list refused'}));
  await expect(p.getByRole('alert')).toHaveText('Synthetic list refused');
 });
 await run('files5.open-refusal',{surface:'files'},async p=>{
  await key(p,p.locator('[data-action="canvas.openFile"]'));
  await expect(p.getByRole('alert')).toHaveText('Synthetic open refused');
  assert.equal((await calls(p,'canvas.openFile')).length,1);
 });
 assert.deepEqual(effects,[],'No external or backend network effects');
}catch(error){fatal=error.message}
finally{
 if(browser){await browser.close();closures.browser=!browser.isConnected()}
 if(vite){const server=vite.httpServer;await vite.close();closures.listener=!server.listening}
 await writeFile(output+'/report.json',JSON.stringify({tier:'INERT_PRODUCTION_COMPONENT_BROWSER_NOT_HOST',sources,cases,effects,fatal,closures,failures:cases.filter(row=>row.status!=='PASS').map(row=>({id:row.id,error:row.error}))},null,2));
}
if(fatal||cases.some(row=>row.status!=='PASS'))process.exitCode=1;