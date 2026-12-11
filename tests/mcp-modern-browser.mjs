// Real components and MCP App SDK, synthetic HTTP peer. Not installed-host,
// provider consent, installed TLS delivery or browser-exit qualification.
import {createServer,build} from 'vite';
import {createServer as httpServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../',import.meta.url)),output=process.env.AMPLIFIER_TEST_OUTPUT;
let vite,proxy,browser,page;const checks=[],errors=[],operations=new Map();let hostOrigin,upstreamCalls=0;
const record=label=>checks.push(label);
try{
  const fixture=await build({configFile:false,root,logLevel:'error',build:{write:false,minify:false,lib:{entry:root+'tests/fixtures/mcp-teardown-app.js',formats:['iife'],name:'TeardownFixture'},rollupOptions:{output:{inlineDynamicImports:true}}}});
  const fixtureCode=(Array.isArray(fixture)?fixture[0]:fixture).output.find(item=>item.type==='chunk').code;
  const proxyHtml=await readFile(root+'public/sandbox.html'),proxyCode=await readFile(root+'public/assets/sandbox-proxy.js');
  proxy=httpServer((req,res)=>{
    res.setHeader('Content-Security-Policy',`default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'self'; form-action 'none'; frame-ancestors ${hostOrigin}`);
    if(req.url==='/sandbox.html'){res.setHeader('Content-Type','text/html');res.end(proxyHtml);}
    else if(req.url==='/assets/sandbox-proxy.js'){res.setHeader('Content-Type','text/javascript');res.end(proxyCode);}
    else{res.statusCode=404;res.end();}
  });
  await new Promise(resolve=>proxy.listen(0,'127.0.0.1',resolve));
  const proxyOrigin=`http://mcp.localhost:${proxy.address().port}`;
  vite=await createServer({configFile:false,root,appType:'custom',define:{__AMPLIFIER_BUILD__:JSON.stringify({id:'1111111111111111',version:'fixture-loaded'})},cacheDir:root+'.vite-mcp-modern',server:{host:'127.0.0.1',port:0,hmr:false,cors:true}});
  vite.middlewares.use((req,res,next)=>{
    if(req.url.startsWith('/__modern')){
      res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/tests/fixtures/mcp-modern-page.jsx"></script>');return;
    }
    if(/^\/api\/canvas\/[^/]+\/sandbox/.test(req.url)){
      const nonce=crypto.randomUUID().replaceAll('-','');
      res.setHeader('Content-Type','application/json');res.end(JSON.stringify({proxyUrl:`${proxyOrigin}/sandbox.html#${new URLSearchParams({parentOrigin:hostOrigin,nonce})}`,proxyOrigin,hostOrigin,nonce,csp:{},permissions:{},html:'<!doctype html><label>Draft <input aria-label="Draft"></label><script>'+fixtureCode.replace(/<\/script/gi,'<\\/script')+'</script>'}));return;
    }
    if(/^\/api\/canvas\/[^/]+\/status/.test(req.url)){
      res.setHeader('Content-Type','application/json');res.end(JSON.stringify({source:'available',status:'ready',message:'Tool view connected',canReconnect:true}));return;
    }
    if(/^\/api\/canvas\/[^/]+\/tools\/call/.test(req.url)){
      upstreamCalls++;let body='';
      req.on('data',chunk=>body+=chunk);req.on('end',()=>{const {id}=JSON.parse(body);operations.set(id,Date.now());res.setHeader('Content-Type','application/json');res.end(JSON.stringify({id,status:'running'}));});return;
    }
    if(/^\/api\/canvas\/[^/]+\/tools(?:\?|$)/.test(req.url)){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({tools:[{name:'slow',inputSchema:{type:'object'}}]}));return;}
    if(req.url.startsWith('/api/smart-tools/operations/')){
      const id=req.url.split('/').at(-1),finished=Date.now()-operations.get(id)>650;
      res.setHeader('Content-Type','application/json');res.end(JSON.stringify({id,status:finished?'completed':'running',...(finished?{result:{content:[{type:'text',text:'original operation finished'}]}}:{})}));return;
    }
    if(req.url.startsWith('/__protected')){upstreamCalls++;res.end('must not reach');return;}
    next();
  });
  await vite.listen();
  hostOrigin=vite.resolvedUrls.local[0].replace('127.0.0.1','localhost').replace(/\/$/,'');
  // Require Chromium's process sandbox; unsupported runtimes fail without a
  // no-sandbox or single-process fallback. Certificate verification is unchanged.
  browser=await chromium.launch({headless:true,chromiumSandbox:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),args:['--disable-dev-shm-usage']});
  page=await browser.newPage({viewport:{width:1280,height:900}});page.on('pageerror',error=>errors.push(error.message));
  const url=hostOrigin+'/__modern';
  await page.goto(url);
  await page.getByRole('button',{name:'Add MCP connection',exact:true}).click();
  await page.getByLabel('Display name',{exact:true}).fill('Modern tool');
  await page.getByLabel('Connection type',{exact:true}).selectOption('streamable-http');
  await page.getByLabel('MCP endpoint',{exact:true}).fill('https://tool.example/mcp');
  await expect(page.locator('#smart-tool-sign-in-setup')).toHaveCount(0);
  await page.getByLabel('Authorization',{exact:true}).selectOption('oauth');
  await page.getByLabel('Sign-in setup',{exact:true}).selectOption('url');
  await expect(page.locator('#smart-tool-client-id')).toHaveCount(0);
  await page.getByLabel('Sign-in setup URL',{exact:true}).fill('https://client.example/setup.json');
  await page.getByRole('button',{name:'Save connection',exact:true}).click();
  const saved=()=>page.evaluate(()=>window.modernFixture.calls.filter(call=>call.action==='smartTools.configure').at(-1)?.args);
  await expect.poll(async()=> (await saved())?.oauth).toEqual({clientMetadataUrl:'https://client.example/setup.json'});
  record('Setup URL submits only client metadata; unrelated registration fields absent');
  await page.getByLabel('Sign-in setup',{exact:true}).selectOption('registered');
  await page.getByLabel('Authorization server URL',{exact:true}).fill('https://login.example');
  await page.getByLabel('Client ID',{exact:true}).fill('fixture-client');
  await page.getByLabel('Secret environment variable name (optional)',{exact:true}).fill('CLIENT_SECRET');
  await page.getByRole('button',{name:'Save connection',exact:true}).click();
  await expect.poll(async()=> (await saved())?.oauth).toEqual({issuer:'https://login.example',clientId:'fixture-client',clientSecretEnv:'CLIENT_SECRET'});
  record('Registered client submits issuer/client ID and only secret environment NAME');
  await page.getByLabel('Authorization',{exact:true}).selectOption('environment');
  await page.getByLabel('Header references (optional)',{exact:true}).fill('Authorization=MY_TOKEN');
  await page.getByRole('button',{name:'Save connection',exact:true}).click();
  await expect.poll(async()=> (await saved())?.headers).toEqual({Authorization:'MY_TOKEN'});
  assert.equal(Object.hasOwn(await saved(),'oauth'),false);
  record('Existing environment-header mode unchanged and omits OAuth');
  for(const oauth of [null,{clientMetadataUrl:'https://client.example/setup.json'},{issuer:'https://login.example',clientId:'saved-client',clientSecretEnv:'SAVED_SECRET'}]){
    await page.evaluate(oauth=>window.modernFixture.saved(oauth),oauth);
    await page.getByRole('button',{name:'Edit Saved tool',exact:true}).click();
    await page.getByRole('button',{name:'Save connection',exact:true}).click();
    await expect.poll(async()=> (await saved())?.name).toBe('Saved tool');
    assert.equal(Object.hasOwn(await saved(),'oauth'),false);
  }
  record('Editing legacy/CIMD/registered rows without setup changes omits OAuth');
  await page.getByLabel('Sign-in setup',{exact:true}).selectOption('clear');
  await page.getByRole('button',{name:'Save connection',exact:true}).click();
  await expect.poll(async()=> (await saved())?.oauth).toEqual({});
  record('Only explicit Clear sends empty registration');
  await page.getByLabel('Sign-in setup',{exact:true}).selectOption('registered');
  for(const width of [1280,320]){
    await page.setViewportSize({width,height:900});
    assert.equal(await page.locator('#smart-connection-form').evaluate(form=>[...form.querySelectorAll('input,select')].every(el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1})),true);
    if(output){await mkdir(output,{recursive:true});await page.screenshot({path:`${output}/oauth-${width}.png`,fullPage:true});}
  }
  record('OAuth fields fit desktop and narrow viewport');
  await page.goto(url+'?mode=teardown');
  const count=type=>page.evaluate(type=>window.modernFixture.events.filter(event=>event.type===type).length,type);
  await expect.poll(()=>count('ready')).toBe(1);
  await expect.poll(()=>count('preinit-rejected')).toBe(1);
  await expect.poll(()=>count('tool-result')).toBe(1);
  const handshake=await page.evaluate(()=>window.modernFixture.events.filter(event=>event.type.startsWith('wire-')));
  const position=method=>handshake.findIndex(event=>event.method===method);
  assert.ok(position('ui/notifications/sandbox-proxy-ready')<position('ui/notifications/sandbox-resource-ready'));
  assert.ok(position('ui/notifications/sandbox-resource-ready')<position('ui/initialize'));
  assert.ok(position('ui/initialize')<position('ui/notifications/initialized'));
  assert.ok(position('ui/notifications/initialized')<position('ui/notifications/tool-input'));
  assert.ok(position('ui/notifications/tool-input')<position('ui/notifications/tool-result'));
  assert.equal(upstreamCalls,0);
  record('Actual SDK wire initializes only after bound proxy resource; preinitialize call is rejected with zero upstream effects');
  const appFrame=()=>page.frameLocator('iframe.a-canvas-html').frameLocator('iframe');
  // Resolve through the actual outer/inner iframe elements, not a browser's
  // reported srcdoc URL or the order of unrelated frame targets.
  const appDocument=()=>appFrame().locator('html');
  const fixtureMode=mode=>appDocument().evaluate((element,mode)=>window.fixtureMode(mode),mode);
  const isolation=await appDocument().evaluate(async(element,origin)=>{
   let parentDenied=false,hostDenied=false,networkDenied=false;
   try{void parent.document.body}catch{parentDenied=true}
   try{void top.document.body}catch{hostDenied=true}
   try{await fetch(origin+'/__protected')}catch{networkDenied=true}
   top.postMessage({jsonrpc:'2.0',id:'foreign-child',method:'tools/call',params:{name:'forbidden'}},'*');
   parent.postMessage({jsonrpc:'2.0',method:'ui/notifications/sandbox-proxy-ready',params:{}},'*');
   return {parentDenied,hostDenied,networkDenied,attackPosted:true};
  },hostOrigin);
  assert.deepEqual(isolation,{parentDenied:true,hostDenied:true,networkDenied:true,attackPosted:true});
  // Same proxy origin, different real WindowProxy: origin alone must not suffice.
  await page.evaluate(({proxyOrigin,hostOrigin})=>{
   const original=document.querySelector('iframe.a-canvas-html');
   const nonce=new URL(original.src).hash;
   const sibling=document.createElement('iframe');sibling.id='hostile-sibling';
   sibling.src=proxyOrigin+'/sandbox.html'+nonce;document.body.append(sibling);
   window.hostileOriginal=original;
  },{proxyOrigin,hostOrigin});
  await expect.poll(()=>page.frames().filter(frame=>frame.url().startsWith(proxyOrigin+'/sandbox.html')).length).toBe(2);
  await expect(page.frameLocator('#hostile-sibling').locator('iframe')).toHaveCount(1);
  const sibling=page.frameLocator('#hostile-sibling').locator('html');
  await sibling.evaluate(()=>{
   parent.postMessage({jsonrpc:'2.0',id:'same-origin-sibling',method:'tools/call',params:{name:'forbidden'}},new URLSearchParams(location.hash.slice(1)).get('parentOrigin'));
   parent.postMessage({fixture:'mcp-teardown',type:'attack-posted'},'*');
  });
  await expect.poll(()=>count('attack-posted')).toBe(1);
  assert.equal(upstreamCalls,0);
  assert.equal(await sibling.evaluate(()=>document.querySelector('iframe').getAttribute('srcdoc')),null);
  record('Opaque App cannot access proxy/host DOM or fetch host API; real foreign child and same-origin sibling posts cause no effect or HTML leak');
  const slowResult=await appDocument().evaluate(()=>window.fixtureCall());
  assert.equal(slowResult.content[0].text,'original operation finished');
  assert.equal(upstreamCalls,1);
  assert.ok(await count('request-progress')>0);
  record('Actual SDK request survives multiple request-timeout periods using host progress; exactly one original tool call');
  await appFrame().getByLabel('Draft').fill('Keep this input');
  await page.evaluate(()=>{
   const frame=document.querySelector('iframe.a-canvas-html');
   window.retainedMcpFrame={element:frame,window:frame.contentWindow,src:frame.src};
  });
  await page.evaluate(()=>window.modernFixture.visible(false));
  await expect(page.locator('iframe.a-canvas-html')).toBeHidden();
  await page.evaluate(()=>window.modernFixture.visible(true));
  await expect(appFrame().getByLabel('Draft')).toHaveValue('Keep this input');
  assert.deepEqual(await page.evaluate(()=>{
   const frame=document.querySelector('iframe.a-canvas-html'),before=window.retainedMcpFrame;
   return {element:frame===before.element,window:frame.contentWindow===before.window,src:frame.src===before.src};
  }),{element:true,window:true,src:true});
  assert.equal(await count('ready'),1,'hide/show must not initialize a replacement document');
  assert.equal(await count('tool-input'),1,'hide/show must not replay initial tool input');
  assert.equal(await count('teardown'),0);
  record('Hidden/visible keeps live iframe draft and sends no teardown');
  await page.evaluate(()=>window.modernFixture.pending(true));
  await expect(page.locator('iframe.a-canvas-html')).toBeHidden();
  await page.evaluate(()=>window.modernFixture.pending(false));
  await expect(appFrame().getByLabel('Draft')).toHaveValue('Keep this input');
  assert.equal(await count('teardown'),0);
  record('Optimistic navigation hold and rollback preserve the exact App draft without teardown');
  await page.evaluate(()=>window.modernFixture.reload());
  await expect.poll(()=>count('teardown')).toBe(1);
  assert.equal(await count('ready'),1);
  await expect(appFrame().getByLabel('Draft')).toHaveValue('Keep this input');
  const teardownId=await page.evaluate(()=>window.modernFixture.events.findLast(event=>event.type==='wire-out'&&event.method==='ui/resource-teardown').id);
  await sibling.evaluate((element,id)=>{
   const origin=new URLSearchParams(location.hash.slice(1)).get('parentOrigin');
   parent.postMessage({jsonrpc:'2.0',id,result:{}},origin);
   parent.postMessage({fixture:'mcp-teardown',type:'attack-posted'},origin);
  },teardownId);
  await expect.poll(()=>count('attack-posted')).toBe(2);
  assert.equal(await count('host-teardown-ack'),0);
  assert.equal(await count('ready'),1);
  await page.locator('#hostile-sibling').evaluate(element=>element.remove());
  record('Real same-origin sibling posts a matching teardown response ID without settling the pending host request');
  await fixtureMode('release');
  await expect.poll(()=>count('host-teardown-ack')).toBe(1);
  await expect.poll(()=>count('ready')).toBe(2);
  assert.deepEqual(await page.evaluate(()=>{
   const next=document.querySelector('iframe.a-canvas-html'),before=window.retainedMcpFrame;
   const previousUrl=new URL(before.src),nextUrl=new URL(next.src);
   return {newElement:next!==before.element,newWindow:next.contentWindow!==before.window,
    sameDocumentUrl:nextUrl.origin+nextUrl.pathname+nextUrl.search===previousUrl.origin+previousUrl.pathname+previousUrl.search,
    newNonce:nextUrl.hash!==previousUrl.hash};
  }),{newElement:true,newWindow:true,sameDocumentUrl:true,newNonce:true});
  const events=await page.evaluate(()=>window.modernFixture.events);
  const teardown=events.find(event=>event.type==='teardown'),ack=events.findIndex(event=>event.type==='host-teardown-ack');
  assert.equal(teardown.draft,'Keep this input');assert.equal(teardown.framePresent,true);
  assert.ok(ack>0&&ack<events.findLastIndex(event=>event.type==='ready'));
  record('Real SDK teardown sees old draft; ACK precedes a fresh iframe and replacement handshake even for fragment-only proxy URL changes');
  await fixtureMode('timeout');
  await page.evaluate(()=>window.modernFixture.reload('latest'));
  await expect.poll(()=>count('teardown')).toBe(2);
  await expect.poll(()=>count('ready')).toBe(3);
  assert.equal(await count('ack'),1);
  assert.equal(await count('host-teardown-ack'),1);
  record('Unresponsive teardown is bounded; replacement starts without false ACK');
  await expect.poll(()=>count('tool-input')).toBe(3);
  const beforeUnmount=await page.evaluate(()=>window.modernFixture.events.length);
  await page.evaluate(()=>window.modernFixture.unmount());
  await expect.poll(()=>count('teardown')).toBe(3);
  await expect(page.locator('iframe.a-canvas-html')).toHaveCount(1);
  await fixtureMode('release');
  await expect(page.locator('iframe')).toHaveCount(0);
  const unmount=await page.evaluate(offset=>window.modernFixture.events.slice(offset),beforeUnmount);
  const sent=unmount.findIndex(event=>event.type==='transport-send'),removed=unmount.findIndex(event=>event.type==='dom-remove');
  const received=unmount.findIndex(event=>event.type==='host-teardown-ack');
  assert.ok(sent>=0&&received>sent&&removed>received,JSON.stringify(unmount));
  assert.equal(unmount[sent].framePresent,true);
  record('Retained resource close waits for actual SDK teardown acknowledgement before DOM removal');
  for(const mode of ['release','timeout']){
    await page.goto(url+`?mode=teardown&reloadCase=${mode}`);
    await expect.poll(()=>count('ready')).toBe(1);
    await fixtureMode(mode);
    await page.evaluate(()=>sessionStorage.removeItem('mcp-reload-test'));
    const navigation=page.waitForEvent('framenavigated',{predicate:frame=>frame===page.mainFrame()});
    await page.getByRole('button',{name:'Reload now',exact:true}).click();
    await navigation;
    const reloadEvents=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('mcp-reload-test')||'[]'));
    const saved=reloadEvents.findIndex(event=>event.type==='reload-saved'),sent=reloadEvents.findIndex(event=>event.type==='transport-send'),exit=reloadEvents.findIndex(event=>event.type==='pagehide'),ack=reloadEvents.findIndex(event=>event.type==='host-teardown-ack');
    assert.ok(saved>=0&&sent>saved&&exit>sent,JSON.stringify(reloadEvents));
    if(mode==='release')assert.ok(ack>sent&&exit>ack,JSON.stringify(reloadEvents));
    else{assert.equal(ack,-1);assert.ok(reloadEvents[exit].at-reloadEvents[sent].at>=850);}
    record(`Production Reload now saves and awaits ${mode==='release'?'actual SDK teardown ACK':'bounded teardown timeout without false ACK'} before real page navigation`);
  }
  assert.deepEqual(errors,[]);
}catch(error){
  // Bounded public synthetic diagnostics from this same failed run. No rerun,
  // screenshot inference, private input, or change to the assertion/deadline.
  if(output&&page&&!page.isClosed()){
    const failure=await page.evaluate(()=>({
      events:window.modernFixture?.events?.slice(-100),
      frames:[...document.querySelectorAll('iframe')].map(frame=>({src:frame.src,connected:frame.isConnected})),
      status:document.querySelector('.a-mcp-status')?.textContent,
    })).catch(()=>({unavailable:true}));
    await mkdir(output,{recursive:true});
    await writeFile(`${output}/mcp-modern-failure.json`,JSON.stringify(failure,null,2));
  }
  throw error;
}finally{
  if(output){await mkdir(output,{recursive:true});await writeFile(`${output}/mcp-modern-checks.json`,JSON.stringify({checks,errors,scope:'Client synthetic HTTP + actual MCP App SDK; not installed host/provider consent/browser-exit proof'},null,2));}
  await browser?.close();await vite?.close();if(proxy)await new Promise(resolve=>proxy.close(resolve));
}
console.log(JSON.stringify({checks,errors}));