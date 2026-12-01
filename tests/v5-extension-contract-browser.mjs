// I03/I10 only: exact captured contracts + inert producers, no authoritative host.
import assert from 'node:assert/strict';import {readFile,writeFile,mkdir} from 'node:fs/promises';import {fileURLToPath} from 'node:url';import {createServer,transformWithEsbuild} from 'vite';import {chromium,expect} from '@playwright/test';
const extension=JSON.parse(await readFile(new URL('./fixtures/v5-extension-producer.json',import.meta.url),'utf8'));
const backend=JSON.parse(await readFile(new URL('./fixtures/v5-advertised-backend-catalog.json',import.meta.url),'utf8'));
const out=process.env.AMPLIFIER_TEST_ARTIFACTS||'output/v5-contracts';await mkdir(out,{recursive:true});
const fixture=`
import React,{useState,useRef} from 'react';import {createRoot} from 'react-dom/client';
import {SettingsExperience} from '/src/settings-experience.jsx';import {ShellContext} from '/src/shell/runtime.jsx';import {AgentActionForm} from '/src/agent-action-form.jsx';import {visibleView} from '/src/api.js';
import '/src/reference.css';import '/src/settings-everyday.css';import '/src/settings-mobile.css';
const contract=${JSON.stringify(extension)},backend=${JSON.stringify(backend.actions)};window.calls=[];
function App(){
 const [state,setState]=useState({view:{settingsSection:'advanced',settingsExpanded:['advanced']},setup:{providers:[]},workspaces:[],attention:{items:[],sections:{},pages:{}}}),[descriptor,setDescriptor]=useState(contract.descriptor),[notice,setNotice]=useState('');
 const hosts=useRef(new Map()),report=React.useCallback(()=>{},[]);
 const act=async(action,args)=>{window.calls.push({action,args});if(action==='view.update'){setState(s=>({...s,view:{...s.view,...args.patch}}));return {accepted:true}}throw Error('Inert Settings fixture refuses '+action)};
 const shell={ready:true,data:descriptor,hostFor:instance=>{const generation=descriptor.instanceGenerations[instance.id],key=instance.id+':'+instance.package+':'+generation;if(!hosts.current.has(key))hosts.current.set(key,{instanceId:instance.id,getSnapshot:()=>({generation,slot:instance.slot,view:{},revision:1}),subscribe:()=>()=>{},dispatch:async(action,args)=>{window.calls.push({instanceId:instance.id,generation,action,args});throw Object.assign(Error('Module has not declared this capability.'),{accepted:false,status:403})}});return hosts.current.get(key)},statusFor:()=>report};
 window.replaceFirst=()=>setDescriptor(d=>({...d,revision:d.revision+1,effectiveComposition:contract.changedComposition,resolvedInstances:d.resolvedInstances.map(row=>row.id==='settings-one'?{...row,package:contract.changedComposition.instances[0].package}:row),instanceGenerations:{...d.instanceGenerations,'settings-one':d.instanceGenerations['settings-one']+1}}));
 window.invalidateFirst=()=>setDescriptor(d=>({...d,packages:{...d.packages,[d.resolvedInstances.find(row=>row.id==='settings-one').package]:{error:'Package requires current host validation.'}}}));
 const scene=new URLSearchParams(location.search).get('scene');
 return <><h1>Inert contract bridge</h1><p role="status">{notice}</p>{scene==='backend'?<Backend/>:<ShellContext.Provider value={shell}><SettingsExperience state={state} act={act} dispatch={act}/></ShellContext.Provider>}</>;
}
function Backend(){const [action,setAction]=useState(backend[0].name),[args,setArgs]=useState('{}'),operation=useRef({});
 const act=async(action,args)=>{window.calls.push({action,args});return {accepted:true,result:window.inertResult||{synthetic:true,operationId:'inert-operation',state:'outcome_unknown',gap:{reason:'synthetic expired segment'}}}};
 return <AgentActionForm catalog={backend} action={action} args={args} onAction={setAction} onArgs={setArgs} operation={operation.current} scope="synthetic-contract" act={act}/>;
}
createRoot(document.getElementById('fixture')).render(<App/>);
`;
const cases=[],errors=[],blocked=[];let vite,browser,failure;
try{
 vite=await createServer({configFile:false,root:fileURLToPath(new URL('../',import.meta.url)),cacheDir:'.vite-v5-contract-browser',server:{host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{include:['react','react-dom','react-dom/client','react/jsx-runtime','lucide-react']},plugins:[{name:'v5-inert-contract',resolveId(id){if(id==='/v5.jsx')return id},async load(id){if(id==='/v5.jsx')return (await transformWithEsbuild(fixture,'v5.jsx',{loader:'jsx',jsx:'automatic'})).code},configureServer(server){server.middlewares.use((req,res,next)=>{
 if(req.url?.startsWith('/module/')){const digest=req.url.split('/').at(-1).split('.')[0];if(!extension.sources[digest]){res.statusCode=404;res.end('Unknown inert module');return}res.setHeader('Content-Type','text/javascript');res.end(extension.sources[digest]);return}
 if(!req.url?.startsWith('/v5-contract'))return next();res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}html,body{height:auto!important;overflow:auto!important}#amp-one{padding:12px}#fixture{max-width:1050px;margin:auto;min-width:0}</style><main id="amp-one"><div id="fixture"></div></main><script type="module" src="/v5.jsx"></script>');
 })}}]});await vite.listen();const origin='http://127.0.0.1:'+vite.httpServer.address().port;
 browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=1','--no-zygote','--disable-gpu']});
 const run=async(id,scene,width,fn)=>{const page=await browser.newPage({viewport:{width,height:950}}),pageErrors=[];page.on('pageerror',error=>pageErrors.push(error.message));await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin!==origin||u.pathname.startsWith('/api/')){blocked.push({id,path:u.pathname});return route.abort()}return route.continue()});try{await page.goto(origin+'/v5-contract?scene='+scene);await expect(page.getByRole('heading',{name:'Inert contract bridge'})).toBeVisible();await fn(page);const geometry=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth}));assert.ok(geometry.scrollWidth<=geometry.width);assert.deepEqual(pageErrors,[]);cases.push({id,width,status:'PASS',geometry,pageErrors})}catch(error){cases.push({id,width,status:'FAIL',error:error.message,pageErrors});throw error}finally{await page.close()}};
 for(const width of [1440,390,320]){
 await run('I03.instances.private-separation.'+width,'extension',width,async page=>{
  const one=page.getByRole('button',{name:'Audit extension',exact:true}),two=page.getByRole('button',{name:'Audit extension v2',exact:true});await expect(one).toBeVisible();await expect(two).toBeVisible();
  await one.focus();await page.keyboard.press('Enter');await page.getByLabel('Private settings-one').fill('PRIVATE_ONE');await page.getByRole('button',{name:'Back to Advanced',exact:true}).click();await two.click();await page.getByLabel('Private settings-two').fill('PRIVATE_TWO');
  await page.getByRole('button',{name:'Request panel settings-two',exact:true}).click();await expect(page.getByRole('alert')).toHaveText('Module has not declared this capability.');await expect(page.getByLabel('Private settings-two')).toHaveValue('PRIVATE_TWO');
  await page.getByRole('button',{name:'Back to Advanced',exact:true}).click();await one.click();await expect(page.getByLabel('Private settings-one')).toHaveValue('PRIVATE_ONE');assert.equal(await page.getByLabel('Private settings-one').count(),1);assert.equal(await page.getByLabel('Private settings-two').count(),1);
  const calls=await page.evaluate(()=>window.calls.filter(x=>x.action==='panel.open'));assert.deepEqual(calls,[{instanceId:'settings-two',generation:1,action:'panel.open',args:{panel:'settings'}}]);
 });
 await run('I03.revision-replacement.'+width,'extension',width,async page=>{
  await page.getByRole('button',{name:'Audit extension v2',exact:true}).click();await page.getByLabel('Private settings-two').fill('SECOND_RETAINED');await page.getByRole('button',{name:'Back to Advanced',exact:true}).click();
  await page.getByRole('button',{name:'Audit extension',exact:true}).click();await page.getByLabel('Private settings-one').fill('FIRST_OLD');await expect(page.getByRole('region',{name:'Instance settings-one'})).toContainText('Implementation v1');
  await page.evaluate(()=>window.replaceFirst());await expect(page.getByLabel('Private settings-one')).toHaveValue('');await expect(page.getByLabel('Private settings-one')).toHaveCount(1);await expect(page.getByRole('region',{name:'Instance settings-one'})).toContainText('Implementation v2');
  await page.getByRole('button',{name:'Back to Advanced',exact:true}).click();await expect(page.getByRole('button',{name:'Audit extension v2',exact:true})).toHaveCount(2);
  // Characterize existing duplicate-label ambiguity, not user-facing
  // disambiguation. Exact destination attributes preserve instance identity.
  await page.locator('[data-settings-destination="shell:settings-two"]').click();await expect(page.getByLabel('Private settings-two')).toHaveValue('SECOND_RETAINED');
 });
 await run('I03.package-policy-metadata-error.'+width,'extension',width,async page=>{
  await page.getByRole('button',{name:'Audit extension',exact:true}).click();await page.evaluate(()=>window.invalidateFirst());await expect(page.getByRole('alert')).toContainText('Package requires current host validation.');await expect(page.getByLabel('Private settings-one')).toHaveCount(0);await expect(page.getByRole('button',{name:'Back to Advanced',exact:true})).toBeVisible();
 });
 await run('I10.actual-catalog-consumer.'+width,'backend',width,async page=>{
  assert.equal(await page.getByRole('combobox',{name:'Run an app action',exact:true}).locator('option').count(),16);
  for(const row of backend.actions){await page.getByRole('combobox',{name:'Run an app action',exact:true}).selectOption(row.name);const details=page.locator('details').filter({hasText:'Arguments schema'});if(!await details.evaluate(n=>n.open))await details.locator('summary').click();const shown=JSON.parse(await details.locator('pre').textContent());assert.deepEqual(shown,row.inputSchema)}
  const submissions=[
   ['operations.status',{sessionId:'inert',id:'inert-op'},{state:'outcome_unknown',returncode:null}],
   ['operations.read',{sessionId:'inert',id:'inert-op',cursor:0,maxBytes:4096},{chunks:[],gap:{reason:'expired'},nextCursor:1}],
   ['operations.write',{sessionId:'inert',id:'inert-op',requestId:'inert-eof',closeStdin:true},{status:'unknown',acceptedInput:false}],
   ['operations.cancel',{sessionId:'inert',id:'inert-op'},{cancellationRequested:true,state:'running'}],
   ['kernels.status',{sessionId:'inert',kernelId:'inert-kernel',generation:2},{state:'interrupted',generation:2,variablesRestored:false}],
  ];
  for(const [name,args,result] of submissions){await page.getByRole('combobox',{name:'Run an app action',exact:true}).selectOption(name);await page.getByLabel('Arguments (JSON)').fill(JSON.stringify(args));await page.evaluate(value=>window.inertResult=value,result);await page.getByRole('button',{name:'Run action',exact:true}).focus();await page.keyboard.press('Enter');const receipt=page.getByRole('region',{name:'App action result'});await expect(receipt).toBeVisible();assert.deepEqual(JSON.parse(await receipt.locator('pre').textContent()),result);await expect(receipt.locator('pre')).toHaveAttribute('data-private','true')}
  const calls=await page.evaluate(()=>window.calls);assert.deepEqual(calls,submissions.map(([action,args])=>({action,args})));
 });
 }
 assert.deepEqual(blocked,[]);
}catch(error){failure=error;errors.push(error.message)}finally{await browser?.close();await vite?.close();await writeFile(out+'/report.json',JSON.stringify({kind:'I03_I10_INERT_CAPTURED_CONTRACT_CONSUMERS_NOT_ACTUAL_EFFECTS',cases,errors,blocked,closed:true},null,2))}
if(failure)throw failure;
