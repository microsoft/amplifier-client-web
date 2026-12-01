// Real useShell + controlled loopback HTTP. No AppService or actual host effects.
import assert from 'node:assert/strict';import {mkdir,writeFile} from 'node:fs/promises';import {fileURLToPath} from 'node:url';import {createServer,transformWithEsbuild} from 'vite';import {chromium,expect} from '@playwright/test';
const out=process.env.AMPLIFIER_TEST_ARTIFACTS||'output/shell-refresh-recovery';await mkdir(out,{recursive:true});
const fixture=`
import React,{useState,useRef} from 'react';import {createRoot} from 'react-dom/client';import {useShell} from '/src/shell/runtime.jsx';
const instance={id:'chats',package:'builtin.chats',slot:'navigation'};
function Probe(){
 const [state,setState]=useState({revision:1,shellBootstrapKey:'key-1',selectedSessionId:'chat-a',selectedWorkspaceId:'workspace-a',view:{workSurface:'chat',navPinned:true,navExpanded:true},sessions:[]}),[feedback,setFeedback]=useState({}),[recovered,setRecovered]=useState(0);
 const actions=useRef([]);window.fixtureActions=actions.current;
 const shell=useShell(state,async(action,args)=>{actions.current.push({action,args});return {accepted:true,result:{status:'awaiting-browser',revision:2}}},'inert-refresh-client',state,{onRecovered:()=>setRecovered(n=>n+1)});
 const perform=(name,fn)=>{setFeedback(old=>({...old,[name]:'pending'}));fn().then(value=>setFeedback(old=>({...old,[name]:value===false?'false':'confirmed'})),error=>setFeedback(old=>({...old,[name]:'rejected: '+error.message})))};
 const snapshot=shell.data?.snapshots?.chats,resources=snapshot?.navigationResources||[],name=resources[0],resource=name?.startsWith('sidebar')?snapshot.sidebarNavigation?.[name.slice(7).toLowerCase()]:snapshot?.[name];
 return <main><h1>Controlled shell refresh fixture</h1><p role="status">{shell.ready?'Shell ready':'Connecting fixture'}</p>
 <button type="button" onClick={()=>perform('manual',()=>shell.refresh('manual'))}>Refresh resources</button>
 <button type="button" disabled={!shell.ready} onClick={()=>perform('host',()=>shell.hostFor(instance).refreshResources())}>Refresh through component host</button>
 <button type="button" onClick={()=>perform('composition',()=>shell.refresh('composition'))}>Read composition</button>
 <button type="button" onClick={()=>perform('recovery',()=>shell.recover('default'))}>Recover inert shell</button>
 <button type="button" onClick={()=>setState(s=>({...s,revision:s.revision+1,selectedWorkspaceId:'workspace-b',shellBootstrapKey:'key-2'}))}>Change fixture workspace</button>
 {shell.error&&<p role="alert">{shell.error}</p>}
 <dl><dt>Recovered callbacks</dt><dd data-recovered>{recovered}</dd><dt>Generation</dt><dd data-generation>{snapshot?.generation??'none'}</dd><dt>Bootstrap</dt><dd data-bootstrap>{shell.data?.shellBootstrapKey||'none'}</dd><dt>Workspace</dt><dd data-workspace>{snapshot?.selectedWorkspaceId||'none'}</dd><dt>Coverage</dt><dd data-coverage>{JSON.stringify(resources)}</dd><dt>Pending resources</dt><dd data-partial>{JSON.stringify(snapshot?.navigationResourcePending||{})}</dd><dt>Row marker</dt><dd data-marker>{resource?.items?.[0]?.id||'none'}</dd></dl>
 <section aria-label="Read outcomes">{Object.entries(feedback).map(([name,value])=><p key={name} data-result={name}>{value}</p>)}</section>
 </main>;
}
createRoot(document.getElementById('fixture')).render(<Probe/>);
`;
let calls=[],held=[],initialized=false,currentRun='';const reports=[],blocked=[],cases=[];let vite,browser,failure;
const instance={id:'chats',package:'builtin.chats',slot:'navigation'};
function payload(call,{error=false,partial=false,generation=1,key,marker='initial',revision=1}={}){
 const input=call.demand,keyValue=key||input.key||'key-1',resources={context:{revision,value:{view:{workSurface:'chat',navPinned:true,navExpanded:true},viewRevision:revision,selectedSessionId:input.scope[0],selectedWorkspaceId:input.scope[1],library:{bounded:true},sidebarNavigation:{recentView:{}}}}};
 for(const name of input.resources){const page={items:[{id:marker,title:'Inert row '+marker}],total:1,scope:{workspaceId:input.scope[1]}};resources[name]={revision,value:name.startsWith('sidebar')?{sidebarNavigation:{[name.slice(7).toLowerCase()]:page}}:{[name]:page}}}
 const pending={};if(partial){pending[input.resources[0]]={status:'retry',retryAfterMs:5000};delete resources[input.resources[0]]}
 const envelope={hostInstanceId:'inert-host',clientId:'inert-refresh-client',bootstrapKey:keyValue,demandId:input.demandId,scope:input.scope,instances:error?{}:{chats:{generation,stateRevision:revision,pending,resources}},...(error?{error:{code:'shell_resource_limit',message:'Controlled resource budget refused'}}:{})};
 return call.method==='GET'?{clientId:'inert-refresh-client',hostInstanceId:'inert-host',shellBootstrapKey:keyValue,revision,effectiveComposition:{instances:[instance],presentation:{}},resolvedInstances:[instance],instanceGenerations:{chats:generation},packages:{},shellResources:envelope}:envelope;
}
const json=(res,value,status=200)=>{res.statusCode=status;res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value))};
try{
 vite=await createServer({configFile:false,root:fileURLToPath(new URL('../',import.meta.url)),cacheDir:'.vite-shell-refresh-recovery',server:{host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{noDiscovery:true,include:['react','react-dom','react-dom/client','react/jsx-runtime','lucide-react']},plugins:[{name:'shell-refresh-fixture',resolveId(id){if(id==='/refresh-fixture.jsx')return id},async load(id){if(id==='/refresh-fixture.jsx')return (await transformWithEsbuild(fixture,'refresh-fixture.jsx',{loader:'jsx',jsx:'automatic'})).code},configureServer(server){server.middlewares.use(async(req,res,next)=>{
 const url=new URL(req.url,'http://fixture');
 if((url.pathname.startsWith('/api/')||url.pathname.startsWith('/fixture/'))&&req.headers['x-fixture-run']!==currentRun){json(res,{error:'Obsolete fixture page'},409);return}
 if(url.pathname==='/refresh-fixture'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:12px;font:16px sans-serif}main{max-width:1000px;margin:auto;overflow-wrap:anywhere}button{margin:4px;padding:10px}dd{margin-left:12px}</style><div id="fixture"></div><script type="module" src="/refresh-fixture.jsx"></script>');return}
 if(url.pathname==='/fixture/reads'){json(res,calls.map(({res,...call})=>call));return}
 if(url.pathname==='/fixture/release'){let body='';for await(const chunk of req)body+=chunk;const {index,...options}=JSON.parse(body),call=held[index];if(!call){json(res,{error:'Unknown controlled read'},404);return}if(options.httpError)json(call.res,{error:'Controlled descriptor unavailable'},503);else json(call.res,payload(call,options));held[index]=null;json(res,{released:index});return}
 if(url.pathname==='/api/actions'){reports.push({method:req.method,path:url.pathname});json(res,{accepted:true});return}
 if(url.pathname==='/api/shell'||url.pathname==='/api/shell/resources'){
 let body='';for await(const chunk of req)body+=chunk;
 const demand=req.method==='POST'?JSON.parse(body):{clientId:url.searchParams.get('clientId'),demandId:Number(url.searchParams.get('demandId')),scope:JSON.parse(url.searchParams.get('scope')),resources:JSON.parse(url.searchParams.get('navigationResources'))};
 const call={index:calls.length,path:url.pathname,method:req.method,demand,res};calls.push(call);held[call.index]=call;
 if(!initialized){initialized=true;json(res,payload(call));held[call.index]=null}return;
 }
 if(url.pathname.startsWith('/api/')){blocked.push({path:url.pathname,method:req.method});json(res,{error:'Fixture refuses this endpoint'},403);return}next();
 })}}]});await vite.listen();const origin='http://127.0.0.1:'+vite.httpServer.address().port;
 browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=1','--no-zygote','--disable-gpu']});
 const release=(page,index,options={})=>page.evaluate(async value=>{const r=await fetch('/fixture/release',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});if(!r.ok)throw Error('Controlled release failed')}, {index,...options});
 const run=async(id,width,fn)=>{calls=[];held=[];initialized=false;currentRun=id;const page=await browser.newPage({viewport:{width,height:900},extraHTTPHeaders:{'X-Fixture-Run':id}}),errors=[];page.on('pageerror',error=>errors.push(error.message));await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());try{
 await page.goto(origin+'/refresh-fixture');await expect(page.getByText('Shell ready',{exact:true})).toBeVisible();await expect(page.locator('[data-generation]')).toHaveText('1');await expect(page.locator('[data-marker]')).toHaveText('initial');
 await fn(page);assert.deepEqual(errors,[]);const geometry=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth}));assert.ok(geometry.scrollWidth<=geometry.width);cases.push({id,width,status:'PASS',errors,geometry,reads:calls.map(({res,...c})=>c)});
 }catch(error){cases.push({id,width,status:'FAIL',error:error.message,errors});throw error}finally{await page.close();for(const call of held)if(call&&!call.res.destroyed)call.res.end()}};
 for(const width of [1440,390,320]){
 await run('I02.budget-then-fresh.'+width,width,async page=>{
  await page.getByRole('button',{name:'Refresh resources',exact:true}).click();await page.getByRole('button',{name:'Refresh through component host'}).click();assert.equal(calls.length,2);
  await release(page,1,{error:true});await expect(page.getByRole('alert')).toHaveText('Controlled resource budget refused');await expect(page.locator('[data-result="manual"]')).toHaveText('false');await expect(page.locator('[data-result="host"]')).toContainText('rejected:');await expect(page.locator('[data-recovered]')).toHaveText('1');
  await page.getByRole('button',{name:'Refresh resources',exact:true}).click();await release(page,2,{revision:2,marker:'fresh-success'});await expect(page.locator('[data-result="manual"]')).toHaveText('confirmed');await expect(page.locator('[data-marker]')).toHaveText('fresh-success');await expect(page.getByRole('alert')).toHaveCount(0);await expect(page.locator('[data-recovered]')).toHaveText('2');assert.equal(calls.length,3);
 });
 await run('I02.valid-partial.'+width,width,async page=>{
  await page.getByRole('button',{name:'Refresh resources',exact:true}).click();await page.getByRole('button',{name:'Refresh through component host'}).click();await release(page,1,{partial:true,revision:2});await expect(page.locator('[data-result="manual"]')).toHaveText('confirmed');await expect(page.locator('[data-result="host"]')).toHaveText('confirmed');await expect(page.locator('[data-partial]')).toContainText('retry');await expect(page.getByRole('alert')).toHaveCount(0);assert.equal(calls.length,2);
 });
 await run('I02.composition-awaited.'+width,width,async page=>{
  await page.getByRole('button',{name:'Refresh resources',exact:true}).click();await page.getByRole('button',{name:'Read composition'}).click();await page.getByRole('button',{name:'Read composition'}).click();assert.equal(calls.length,2);
  await release(page,1,{revision:2,marker:'old-post'});await expect(page.locator('[data-result="manual"]')).toHaveText('confirmed');await expect(page.locator('[data-result="composition"]')).toHaveText('pending');await expect.poll(()=>calls.length).toBe(3);assert.equal(calls[2].method,'GET');
  await page.getByRole('button',{name:'Read composition'}).click();assert.equal(calls.length,3);await release(page,2,{revision:3,generation:2,marker:'new-descriptor'});await expect(page.locator('[data-result="composition"]')).toHaveText('confirmed');await expect(page.locator('[data-generation]')).toHaveText('2');await expect(page.locator('[data-marker]')).toHaveText('new-descriptor');assert.equal(calls.length,3);
 });
 await run('I02.recovery-failed-read-no-replay.'+width,width,async page=>{
  await page.getByRole('button',{name:'Refresh resources',exact:true}).click();await page.getByRole('button',{name:'Recover inert shell'}).click();assert.equal((await page.evaluate(()=>window.fixtureActions)).length,1);await release(page,1);await expect.poll(()=>calls.length).toBe(3);await expect(page.locator('[data-result="recovery"]')).toHaveText('pending');await release(page,2,{httpError:true});await expect(page.locator('[data-result="recovery"]')).toContainText('rejected:');await expect(page.getByRole('alert')).toHaveText('Controlled descriptor unavailable');assert.equal((await page.evaluate(()=>window.fixtureActions)).length,1);assert.equal(calls.length,3);
 });
 await run('I02.pre-mutation-descriptor-barrier.'+width,width,async page=>{
  await page.getByRole('button',{name:'Read composition'}).click();await expect.poll(()=>calls.length).toBe(2);assert.equal(calls[1].method,'GET');
  await page.getByRole('button',{name:'Recover inert shell'}).click();assert.equal((await page.evaluate(()=>window.fixtureActions)).length,1);
  await release(page,1,{revision:1,marker:'before-mutation'});await expect.poll(()=>calls.length).toBe(3);
  await expect(page.locator('[data-result="recovery"]')).toHaveText('pending');await expect(page.locator('[data-generation]')).toHaveText('1');
  await release(page,2,{revision:2,generation:2,marker:'after-mutation'});await expect(page.locator('[data-result="recovery"]')).toHaveText('confirmed');
  await expect(page.locator('[data-generation]')).toHaveText('2');await expect(page.locator('[data-marker]')).toHaveText('after-mutation');assert.equal((await page.evaluate(()=>window.fixtureActions)).length,1);assert.equal(calls.length,3);
 });
 }
 await run('I02.changed-demand-order',390,async page=>{
  await page.getByRole('button',{name:'Refresh resources',exact:true}).click();await page.getByRole('button',{name:'Read composition'}).click();await page.getByRole('button',{name:'Change fixture workspace'}).click();await release(page,1,{marker:'old-workspace'});await expect.poll(()=>calls.length).toBe(3);await expect(page.locator('[data-result="composition"]')).toHaveText('pending');assert.equal(calls[2].demand.scope[1],'workspace-b');await release(page,2,{generation:2,key:'key-2',revision:3,marker:'current-workspace'});await expect(page.locator('[data-result="composition"]')).toHaveText('confirmed');await expect(page.locator('[data-workspace]')).toHaveText('workspace-b');await expect(page.locator('[data-marker]')).toHaveText('current-workspace');await expect(page.locator('[data-generation]')).toHaveText('2');
 });
 assert.deepEqual(blocked,[]);
}catch(error){failure=error}finally{await browser?.close();await vite?.close();await writeFile(out+'/report.json',JSON.stringify({kind:'REAL_USE_SHELL_CONTROLLED_LOOPBACK_HTTP_DOM_NOT_ACTUAL_APP',cases,blocked,reports,error:failure?.message||null,closed:true},null,2))}
if(failure)throw failure;
