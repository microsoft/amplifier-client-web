// The production PathField DIV receives a copied-path DragEvent/DataTransfer.
// This is browser DOM dispatch, not a physical OS drag or an app filesystem call.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readFile,readdir,stat,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {resolve,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,expect} from '@playwright/test';

const root=fileURLToPath(new URL('../',import.meta.url)),out=process.env.PATHDROP_OUTPUT;
assert.equal(process.getuid(),65534);
assert.ok(out?.startsWith('/tmp/workspace62-root-results-b738/pathdrop-'),'Use owned guest-local output only');
await mkdir(out,{recursive:true});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const inputs=['src/workspace-setup.jsx','src/settings-ui.jsx','src/workspace-starters.jsx',
 'tests/workspace62-create-files-fixture.jsx','tests/workspace62-pathdrop-browser.mjs','tests/fixtures/workspace62-pathdrop.html',
 'package-lock.json','build-inputs.lock.json'];
const hashes=Object.fromEntries(await Promise.all(inputs.map(async path=>[path,hash(await readFile(root+path))])));
const bundle=out+'/static';
if(process.argv.includes('--build')){
 const {build}=await import('vite');
 await build({configFile:false,root,build:{outDir:bundle,emptyOutDir:false,
  rollupOptions:{input:root+'tests/fixtures/workspace62-pathdrop.html'}}});
 const files={};
 async function inventory(path,prefix=''){
  for(const entry of await readdir(path,{withFileTypes:true})){
   if(entry.isDirectory())await inventory(path+'/'+entry.name,prefix+entry.name+'/');
   else files[prefix+entry.name]=hash(await readFile(path+'/'+entry.name));
  }
 }
 await inventory(bundle);
 await writeFile(out+'/build.json',JSON.stringify({kind:'COMPILED_PATHDROP_CONSUMER_NOT_RELEASE',hashes,files},null,2)+'\n');
 process.exit(0);
}
const build=JSON.parse(await readFile(out+'/build.json','utf8'));
assert.deepEqual(hashes,build.hashes,'Browser command must use the exact separately completed build inputs');
for(const [path,digest] of Object.entries(build.files))assert.equal(hash(await readFile(bundle+'/'+path)),digest,path);
const report={kind:'ACTUAL_PRODUCTION_PATHFIELD_DROP_CONSUMER_LITERAL_ADAPTER',sourceHashes:hashes,
 buildSHA256:hash(await readFile(out+'/build.json')),cases:[],forbidden:[],errors:[],closedContexts:0,
 resourceEpoch:'manager-cache-aware-v69',resourceCheckpoints:[],resourceQualified:true,
 limits:['Copied-path DataTransfer is dispatched to the actual production wrapper; not a physical OS drag/clipboard grant.',
  'Only literal callback effects; no host API/filesystem operation, provider, app configuration or I01 consequence.',
  'Compiled consumer bundle, compiler process ended before browser. No whole Workspace62 rerun/qualification.']};
let server,browser;
let resourceBaseline;
async function checkpoint(label){
 try{
 const base='/sys/fs/cgroup',inode=(await stat(base)).ino;
 const pressure=await readFile(base+'/memory.pressure','utf8'),events=await readFile(base+'/memory.events','utf8');
 const parsed=Object.fromEntries(events.trim().split('\n').map(line=>line.split(/\s+/)));
 const some=Number(/^some .*?avg10=([\d.]+)/m.exec(pressure)?.[1]);
 const full=Number(/^full .*?avg10=([\d.]+)/m.exec(pressure)?.[1]);
 const oom=Number(parsed.oom),oomKill=Number(parsed.oom_kill);
 const value={label,inode,pressure,events,some,full,oom,oomKill};
 resourceBaseline??={inode,oom,oomKill};
 value.qualified=inode===20711821&&inode===resourceBaseline.inode&&
  Number.isFinite(some)&&Number.isFinite(full)&&some>=0&&some<5&&full>=0&&full<1&&
  Number.isSafeInteger(oom)&&Number.isSafeInteger(oomKill)&&oom>=0&&oomKill>=0&&
  oom===resourceBaseline.oom&&oomKill===resourceBaseline.oomKill;
 report.resourceCheckpoints.push(value);
 if(!value.qualified){report.resourceQualified=false;throw Error('UNQUALIFIED resource checkpoint '+label)}
 }catch(error){
  report.resourceQualified=false;process.exitCode=76;
  report.resourceCheckpoints.push({label,qualified:false,readOrPredicateError:error.message});
  throw error;
 }
}
const calls=async(page,action)=>(await page.evaluate(()=>window.calls)).filter(r=>r.action===action);
const original='/literal/drop/A',replacement='/literal/drop/B';
async function drop(page,input,mime){
 const transfer=await page.evaluateHandle(({mime,replacement})=>{
  const value=new DataTransfer();value.setData(mime,mime==='text/uri-list'?'file://'+replacement:replacement);return value;
 },{mime,replacement});
 try{
  await input.locator('..').locator('..').dispatchEvent('dragover',{dataTransfer:transfer});
  await input.locator('..').locator('..').dispatchEvent('drop',{dataTransfer:transfer});
 }finally{await transfer.dispose()}
}
try{
 await checkpoint('before-browser');
 server=createServer(async(req,res)=>{
  const path=resolve(bundle,'.'+new URL(req.url,'http://literal').pathname);
  if(!path.startsWith(bundle+'/')){res.writeHead(403);res.end();return}
  try{const bytes=await readFile(path);res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css'})[extname(path)]||'application/octet-stream');res.end(bytes)}
  catch{res.writeHead(404);res.end('Fixture asset unavailable')}
 });
 await new Promise(done=>server.listen(0,'127.0.0.1',done));const origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',
  args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=1','--no-zygote','--disable-gpu']});
 for(const phase of ['held-prepare','held-add','unconfirmed-create','unconfirmed-add','editable-create','editable-attach']){
  const mode=phase.endsWith('add')||phase.endsWith('attach')?'attach':'create',positive=phase.startsWith('editable');
  const config={mode,...(phase==='held-prepare'?{prepare:'hold'}:phase==='held-add'?{save:'hold'}:phase.startsWith('unconfirmed')?{save:'lost'}:{})};
  const row={id:'pathdrop.'+phase,mime:mode==='create'?'text/plain':'text/uri-list',status:'RUNNING',config};report.cases.push(row);
  const context=await browser.newContext({viewport:{width:390,height:900}}),page=await context.newPage();page.setDefaultTimeout(5000);
  page.on('pageerror',error=>report.errors.push({id:row.id,message:error.message}));
  await context.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin!==origin||url.pathname.startsWith('/api/')){report.forbidden.push({id:row.id,url:url.href});return route.abort()}
   return route.continue();
  });
  try{
   await checkpoint('before-'+phase);
   await page.goto(origin+'/tests/fixtures/workspace62-pathdrop.html?config='+encodeURIComponent(JSON.stringify(config)));
   await expect(page.getByRole('heading',{name:'Inert workspace consumers'})).toBeVisible();
   if(mode==='create'){
    await page.getByLabel('Workspace name',{exact:true}).fill('Drop target');
    await page.locator('summary').filter({hasText:'More options'}).click();
   }
   const input=page.getByLabel(mode==='create'?'Create in':'Folder on inert host',{exact:true});
   await input.fill(original);
   const submit=page.getByRole('form').getByRole('button',{name:mode==='create'?'Create workspace':'Use folder',exact:true});
   if(!positive){
    await submit.click();
    if(phase.startsWith('held'))await expect(page.getByRole('form')).toHaveAttribute('aria-busy','true');
    else await expect(page.getByRole('alert')).toContainText('not confirmed');
   }
   row.beforeDrop={input:await input.inputValue(),alert:await page.getByRole('alert').allTextContents(),calls:await page.evaluate(()=>window.calls)};
   await drop(page,input,row.mime);
   row.afterDrop={input:await input.inputValue(),alert:await page.getByRole('alert').allTextContents(),calls:await page.evaluate(()=>window.calls)};
   // Settle the original literal operation even on a red assertion path.
   if(phase==='held-prepare')await page.evaluate(()=>window.settle('prepare',{accepted:true,result:{
    disposition:'create',planId:'literal-plan-A',path:'/literal/drop/A/Drop-target'}}));
   if(phase==='held-add')await page.evaluate(()=>window.settle('save',{accepted:true,result:{workspaceId:'literal-w-A',path:'/literal/drop/A'}}));
   if(positive){
    await expect(input).toHaveValue(replacement);await submit.click();
    const action=mode==='create'?'workspace.prepare':'workspace.add',target=mode==='create'?'root':'path';
    assert.equal((await calls(page,action))[0].args[target],replacement,'Unlocked copied-path drop must still edit normally');
   }else{
    await expect(page.getByRole('form')).toHaveAttribute('aria-busy','false');
    row.afterSettlement={input:await input.inputValue(),alert:await page.getByRole('alert').allTextContents(),calls:await page.evaluate(()=>window.calls)};
    assert.equal(row.afterDrop.input,original,'A locked wrapper drop must not change the visible target');
    assert.deepEqual(row.afterDrop.alert,row.beforeDrop.alert,'The original refusal/uncertainty feedback must not be erased');
    if(phase.startsWith('unconfirmed'))await page.getByRole('form').evaluate(node=>{node.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))});
    const action=mode==='create'?'workspace.create':'workspace.add';
    await expect.poll(async()=>(await calls(page,action)).length).toBe(1);
    if(phase==='held-prepare')assert.deepEqual((await calls(page,'workspace.create'))[0].args,{planId:'literal-plan-A',fromDraft:false});
    else if(mode==='attach')assert.equal((await calls(page,action))[0].args.path,original);
   }
   row.status='PASS';
  }catch(error){row.status='FAIL';row.error=error.message}
  finally{
   row.calls=await page.evaluate(()=>window.calls).catch(()=>[]);
   row.done=await page.evaluate(()=>window.done).catch(()=>[]);
   row.alert=await page.getByRole('alert').allTextContents().catch(()=>[]);
   row.ax=await page.locator('#fixture').ariaSnapshot().catch(()=>null);
   await context.close();report.closedContexts++;row.contextClosed=true;
   try{await checkpoint('after-'+phase)}catch(error){row.resourceError=error.message;process.exitCode=76}
  }
  if(!report.resourceQualified)break;
 }
 report.summary={cases:report.cases.length,pass:report.cases.filter(r=>r.status==='PASS').length,fail:report.cases.filter(r=>r.status==='FAIL').length};
 if(process.exitCode!==76&&(report.summary.fail||report.errors.length||report.forbidden.length))process.exitCode=1;
 console.log(JSON.stringify({summary:report.summary,failures:report.cases.filter(r=>r.status==='FAIL').map(r=>({id:r.id,error:r.error}))}));
}catch(error){
 report.fatal=error.message;
 process.exitCode=report.resourceQualified===false?76:1;
}finally{
 await browser?.close();if(server)await new Promise(done=>server.close(done));
 try{await checkpoint('after-teardown')}catch(error){report.resourceError=error.message;process.exitCode=76}
 report.closure={browserClosed:browser?!browser.isConnected():true,listenerClosed:!server?.listening,closedContexts:report.closedContexts};
 await writeFile(out+'/report.json',JSON.stringify(report,null,2)+'\n');
}