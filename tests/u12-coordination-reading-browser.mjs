// Opt-in: node tests/u12-coordination-reading-browser.mjs (cached Chromium only).
// Do not invoke the broader U12 sequence to exercise this read-only journey.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {access,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,expect} from '@playwright/test';
import {build} from 'vite';

const root=fileURLToPath(new URL('../',import.meta.url));
const fixture='tests/fixtures/u12-coordination.html', pathname='/'+fixture;
const output=join(root,'output/u12-reading');
await mkdir(output,{recursive:true});
const out=await mkdtemp(join(output,'run-'));
const viewports=[{width:1440,height:900},{width:390,height:844}];
const own={sessionId:'own'}, draft='  Synthetic draft — not sent\nsecond line  ';
const storageKey='amplifier-assignment-tasks:own';
const savedDraft='{"draft":{"title":"  Synthetic unsaved title  ","description":"first line\\nsecond line","blockedReason":"","dependsOn":[]}}';
const report={tier:'component only / synthetic reads',host:'none',source:process.env.AMPLIFIER_TEST_SOURCE||null,command:'node tests/u12-coordination-reading-browser.mjs',
 startedAt:new Date().toISOString(),cases:[],sourceHashes:{},builtFiles:{},servedRequests:[],deniedRequests:[],teardown:{}};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const bytesOfStorage=page=>page.evaluate(()=>Object.entries(sessionStorage).sort());
const boundary=page=>page.evaluate(()=>window.u12ReadBoundary);
const calls=page=>page.evaluate(()=>window.u12Calls.map(({action,args})=>({action,args})));
const activeElement=page=>page.evaluate(()=>{
 const node=document.activeElement;
 return {tag:node.tagName,text:node.getAttribute('aria-label')||(['BUTTON','SUMMARY','A'].includes(node.tagName)?node.textContent.trim():'')};
});
let server,browser,origin,caseId;
const mime={html:'text/html',js:'text/javascript',css:'text/css'};

function actions(populated){
 const active={...own,view:'active',limit:8},history={...active,view:'history'};
 return [
  ['coordination.context',own],['coordination.list',{workspace:'/synthetic',limit:20,includeWorkers:false}],['assignment.read',own],
  ...(populated?[
   ['assignment.tasks.list',active],['assignment.tasks.wait',{...active,afterVersion:'synthetic-active',waitMs:30000}],
   ['assignment.tasks.list',history],['assignment.tasks.wait',{...history,afterVersion:'synthetic-history',waitMs:30000}],
   ['assignment.tasks.read',{...own,taskId:'synthetic-task'}],
   ['assignment.tasks.read',{...own,taskId:'synthetic-task'}],
   ['coordination.result',{requestId:'request-0'}],
   ...Array.from({length:3},()=>['coordination.read',{sessionId:'peer',messageId:'terminal',scope:'all',textLimit:4000}]),
  ]:[]),
 ].map(([action,args])=>({action,args}));
}

async function journey(viewport,populated){
 const variant=populated?'reading-populated':'reading-empty';
 caseId=`${viewport.width}x${viewport.height}-${variant}`;
 const row={id:caseId,viewport,status:'RUNNING',focus:[],checks:{},errors:[],screenshots:[]};
 report.cases.push(row);
 const context=await browser.newContext({viewport,reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:false});
 try{
  await context.route('**/*',route=>{
   const req=route.request(),url=new URL(req.url());
   const led={caseId,method:req.method(),url:req.url(),type:req.resourceType()};
   if(url.origin===origin&&req.method()==='GET'&&Object.hasOwn(report.builtFiles,url.pathname))return route.continue();
   report.deniedRequests.push(led);return route.abort();
  });
  await context.routeWebSocket('**/*',socket=>{
   report.deniedRequests.push({caseId,method:'WebSocket',url:socket.url()});return socket.close();
  });
  const page=await context.newPage();
  page.setDefaultTimeout(3000);
  page.on('pageerror',err=>row.errors.push(err.message));
  const main=page.getByRole('main',{name:'Audited U12 component'});
  const summary=text=>main.locator('summary').filter({hasText:new RegExp(`^${text}$`)});
  const button=(name,within=main)=>within.getByRole('button',{name,exact:true});
  const assignment=summary('Shared tasks and assignment'),shared=summary('Shared task list');
  async function clean(){
   assert.deepEqual(report.deniedRequests,[]);
   assert.deepEqual((await boundary(page)).denials,[]);
   assert.deepEqual(row.errors,[]);
  }
  async function tabTo(target,label,key='Tab'){
   await expect(target).toBeVisible({timeout:3000});
   const focused=()=>target.evaluate(el=>el===document.activeElement);
   const traversed=[];
   while(!await focused()&&traversed.length<32){
    await page.keyboard.press(key);
    traversed.push(await activeElement(page));
    await clean();
   }
   const step={label,key,traversed};
   row.focus.push(step);
   await expect(target,label).toBeFocused({timeout:500});
   await expect(target,label).toBeInViewport({ratio:0.9,timeout:1000});
   const outline=await target.evaluate(el=>{
    const css=getComputedStyle(el);
    return {visible:el.matches(':focus-visible'),style:css.outlineStyle,width:css.outlineWidth,color:css.outlineColor};
   });
   step.outline=outline;
   assert.ok(outline.visible&&outline.style!=='none'&&parseFloat(outline.width)>0,label);
   assert.notEqual(outline.color,'rgba(0, 0, 0, 0)',label);
  }
  async function press(key='Enter'){
   await page.keyboard.press(key);await clean();
  }
  async function shot(label){
   const filename=`${caseId}-${label}.png`;
   await page.screenshot({path:join(out,filename),animations:'disabled'});
   row.screenshots.push(filename);
  }
  async function read(selector,text,key){
   await expect(selector).toHaveText(text,{timeout:3000});
   row.checks[key]=text;
  }
  async function closeDetail(control,detail,trigger,label,{closeKey='Tab',activate='Enter',returnKey='Tab'}={}){
   const opener=await trigger.elementHandle();
   row.checks[label+'OpenFocus']=await activeElement(page);
   await tabTo(control,`Close ${label}`,closeKey);
   await shot(label);
   await press(activate);
   await expect(detail).toHaveCount(0);
   const immediate=await activeElement(page),restored=await opener.evaluate(el=>el===document.activeElement);
   row.checks[label+'Close']={removed:true,immediate,restored};
   // Record a failure before recovering the tour so both details and sizes are measured.
   if(!restored){
    focusFailures.push(label+' closed with focus on '+immediate.tag+' '+immediate.text);
    await tabTo(trigger,`Recover keyboard position at ${label} opener`,returnKey);
   }else{
    await tabTo(trigger,`Focus returned to ${label} opener`);
   }
  }
  const focusFailures=[];
  const draftInput=page.getByLabel('Private unaffected draft');
  try{
   await page.goto(origin+pathname+'?variant='+variant);
   await expect(main.getByRole('region',{name:'Attention and requests'})).toBeVisible({timeout:3000});
   await tabTo(draftInput,'Fixture draft');
   await page.keyboard.insertText(draft);
   await expect(draftInput).toHaveValue(draft);
   assert.deepEqual(await bytesOfStorage(page),[[storageKey,savedDraft]]);
   const attention=main.getByRole('region',{name:'Attention and requests'});
   if(populated){
    await read(attention.getByText(/^10 recent requests retained/),
     '10 recent requests retained; showing the latest eight. Recent requests are limited to this chat. A question or deferral keeps the request open; a failed or unknown result is not success.',
     'recentBound');
    await expect(attention.getByText('Awaiting a result',{exact:false})).toHaveCount(6);
    await expect(attention.getByText('Completed with terminal evidence',{exact:false})).toHaveCount(1);
    await expect(attention.getByText('Success reported; not qualified',{exact:false})).toHaveCount(1);
    row.checks.recentRows=8;
   }else{
    await read(attention.getByText(/^No attention requests/),
     'No attention requests in the loaded workspace page or this chat’s recent requests.','emptyAttention');
   }
   await tabTo(assignment,'Open assignment');await press();
   if(populated){
    await read(main.getByText(/^Assignment active/),
     'Assignment active · 2 current members · 2 retained members · Unknown recorded calls','assignment');
    await tabTo(shared,'Open shared task list');await press('Space');
    await read(main.getByText(/^No active tasks/),
     'No active tasks. Completed and cancelled tasks are in Task history.','emptyActiveTasks');
    await tabTo(button('Task history'),'Switch to task history');await press();
    const task=main.locator('[data-task-id="synthetic-task"]');
    await read(task.getByText('Reported complete',{exact:true}),'Reported complete','taskStatus');
    const viewTask=button('View task details',task);
    await tabTo(viewTask,'Open saved task detail');await press();
    const detail=main.getByRole('region',{name:'Task details'});
    await read(detail.getByText(/^Synthetic task detail/),'Synthetic task detail: verify the draft stayed local.','taskDetail');
    await read(detail.getByText(/^Reported by/),
     'Reported by This chat. Artifact verification and integration remain separate.','taskQualification');
    const closeTask=button('Close task details',detail);
    await closeDetail(closeTask,detail,viewTask,'task',{returnKey:'Shift+Tab'});
    await press();
    await expect(detail.getByText(/^Synthetic task detail/)).toBeVisible();
    await draftInput.focus();
    await closeTask.dispatchEvent('click',{detail:0});
    await expect(detail).toHaveCount(0);
    await expect(draftInput).toBeFocused();
    row.checks.taskPreservedNewerFocus=true;
    await viewTask.focus();
    await tabTo(shared,'Return to shared list disclosure','Shift+Tab');await press();
    await expect(shared.locator('..')).not.toHaveAttribute('open','');
    await expect.poll(async()=>(await boundary(page)).waits,{timeout:2000})
     .toEqual([{view:'active',aborted:true},{view:'history',aborted:true}]);
   }else{
    await read(main.getByText(/^This chat has no assignment/),
     'This chat has no assignment. Commissioning a helper starts one automatically.','emptyAssignment');
    await expect(shared).toHaveCount(0);
   }
   await tabTo(assignment,'Return to assignment disclosure','Shift+Tab');await press();
   await expect(assignment.locator('..')).not.toHaveAttribute('open','');
   await expect(assignment).toBeFocused();
   const exact=summary('Exact requests, messages and saved results');
   await tabTo(exact,'Open exact requests');await press();
   await expect(exact.locator('..')).toHaveAttribute('open','');
   const requestRows=main.locator('[data-request-id]');
   await expect(requestRows).toHaveCount(populated?10:0);
   row.checks.exactRows=populated?10:0;
   if(populated){
    const request=main.locator('[data-request-id="request-0"]');
    await tabTo(button('Inspect exact result',request),'Inspect exact result');await press();
    await read(request.getByText(/^Result: sealed/),'Result: sealed · success · Qualified terminal evidence','requestQualification');
    const openMessage=button('Open exact terminal message',request);
    await tabTo(openMessage,'Open bounded terminal message');await press();
    const original=main.getByRole('article',{name:'Original message'});
    await read(original.getByText(/^Bounded excerpt/),'Bounded excerpt; original retained.','excerptWording');
    const excerpt=await original.locator('p').textContent();
    assert.match(excerpt,/^Synthetic terminal excerpt\n/);
    assert.equal(excerpt.length,4000);
    row.checks.excerptLength=excerpt.length;
    const closeMessage=button('Close original message',original);
    await closeDetail(closeMessage,original,openMessage,'message',{closeKey:'Shift+Tab',activate:'Space'});
    await press();
    await closeMessage.click();
    await expect(original).toHaveCount(0);
    assert.equal((await activeElement(page)).tag,'BODY','Pointer close does not move focus to the opener');
    row.checks.messagePointerCloseUnchanged=true;
    await openMessage.press('Enter');
    await expect(original).toBeVisible();
    // Simulate the originating row becoming unavailable while its excerpt is open.
    await request.evaluate(node=>{node.hidden=true});
    await closeMessage.press('Enter');
    await expect(original).toHaveCount(0);
    assert.equal((await activeElement(page)).tag,'BODY','No replacement row gets focus when the original is hidden');
    row.checks.messageHiddenOpenerSkipped=true;
    await request.evaluate(node=>{node.hidden=false});
    await openMessage.focus();
   }
   await tabTo(exact,'Return to exact-requests disclosure','Shift+Tab');await press();
   await expect(exact.locator('..')).not.toHaveAttribute('open','');
   await expect(exact).toBeFocused();
   await tabTo(draftInput,'Return to unaffected draft','Shift+Tab');
   await expect(draftInput).toHaveValue(draft);
   assert.deepEqual(await bytesOfStorage(page),[[storageKey,savedDraft]]);
   row.checks.draft={uiExact:true,storageBytesExact:true};
   assert.deepEqual(await calls(page),actions(populated));
   await clean();
   assert.deepEqual(focusFailures,[],'Keyboard close must return to each exact opener');
   row.status='PASS';
  }finally{
   row.actions=await calls(page).catch(()=>null);
   row.boundary=await boundary(page).catch(()=>null);
  }
 }catch(error){row.status='FAIL';row.error=error.stack}
 finally{await context.close();row.contextClosed=true}
}

try{
 const sourcePaths=['build-inputs.lock.json','package-lock.json',fixture,'tests/fixtures/u12-coordination.jsx',
  'tests/u12-coordination-reading-browser.mjs','src/coordination.jsx','src/coordination.css',
  'src/assignment-controls.jsx','src/assignment-task-list.jsx','src/assignment-task-list.css','src/coordination-detail-focus.js'];
 for(const file of sourcePaths)report.sourceHashes[file]=sha(await readFile(join(root,file)));
 const result=await build({configFile:false,root,base:'/',publicDir:false,logLevel:'error',
  build:{write:false,modulePreload:{polyfill:false},rollupOptions:{input:join(root,fixture)}}});
 const assets=new Map(result.output.map(item=>['/'+item.fileName,item.type==='asset'?item.source:item.code]));
 assert.ok(assets.has(pathname));
 for(const [path,data] of assets)report.builtFiles[path]=sha(data);
 server=createServer((req,res)=>{
  const path=new URL(req.url,origin).pathname,body=assets.get(path),type=mime[path.split('.').at(-1)];
  const led={caseId,method:req.method,path};
  if(req.headers.host!==new URL(origin).host||req.method!=='GET'||body===undefined||!type){
   report.deniedRequests.push(led);res.writeHead(403).end();return;
  }
  report.servedRequests.push(led);
  res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'none'; form-action 'none'; base-uri 'none'"}).end(body);
 });
 server.on('upgrade',(req,socket)=>{report.deniedRequests.push({caseId,method:'upgrade',path:req.url});socket.destroy()});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 origin=`http://127.0.0.1:${server.address().port}`;report.origin=origin;
 const executablePath=chromium.executablePath();
 await access(executablePath);
 browser=await chromium.launch({headless:true,executablePath,args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
 report.runtime={node:process.version,chromium:browser.version(),executablePath};
 for(const viewport of viewports)for(const populated of [false,true])await journey(viewport,populated);
 report.status=report.cases.every(row=>row.status==='PASS')?'PASS':'FAIL';
 if(report.status==='FAIL')process.exitCode=1;
}catch(error){report.status='FAIL';report.error=error.stack;process.exitCode=1}
finally{
 const cleanup=await Promise.allSettled([
  browser?.close(),
  server?.listening&&new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve())),
 ]);
 report.teardown={browserDisconnected:browser?!browser.isConnected():null,loopbackStopped:server?!server.listening:null,
  errors:cleanup.filter(item=>item.status==='rejected').map(item=>String(item.reason))};
 if(report.teardown.errors.length||report.teardown.browserDisconnected===false||report.teardown.loopbackStopped===false||report.deniedRequests.length){
  report.status='FAIL';process.exitCode=1;
 }
 report.finishedAt=new Date().toISOString();
 await writeFile(join(out,'browser-report.json'),JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({status:report.status,output:out,cases:report.cases.map(({id,status,error})=>({id,status,error})),
  error:report.error,deniedRequests:report.deniedRequests,teardown:report.teardown}));
}