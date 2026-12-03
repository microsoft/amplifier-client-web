// Production App + Unified HTTP/actions + real SDK MCP. Synthetic runtime/device.
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {createWriteStream} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import assert from 'node:assert/strict';
const attach=process.argv.includes('--attach')?process.argv[process.argv.indexOf('--attach')+1]:null;
const serve=process.argv.includes('--serve');
const backend=attach?null:resolve(process.argv[2]),python=process.env.AMPLIFIER_TEST_PYTHON||backend+'/.venv/bin/python';
const output=resolve(process.env.AMPLIFIER_TEST_ARTIFACTS||'output/computers-paired');
await mkdir(output,{recursive:true});
let child,lines,log,browser,vite,page,meta;
if(!attach){await import('../scripts/sync-branding.mjs');log=createWriteStream(output+'/host.log');child=spawn(python,['-u','tests/computers-host-fixture.py',backend],{stdio:['ignore','pipe','pipe']});child.stderr.pipe(log);lines=createInterface({input:child.stdout})}
const errors=[],checks=[],actionRequests=[];
const authorization='Bearer synthetic-computers-fixture';
async function request(operation,extra={}){const r=await fetch(meta.url+'/fixture/computers',{method:'POST',headers:{authorization,'content-type':'application/json'},body:JSON.stringify({operation,...extra})});assert.equal(r.status,200,await r.text())}
async function facts(){return (await fetch(meta.url+'/fixture/computers',{headers:{authorization}})).json()}
async function dispatch(action,args){return page.evaluate(async({action,args})=>window.amplifier.dispatch(action,args,{propagateError:true}),{action,args})}
try{
 let origin;
 if(attach){meta={url:attach};meta={...await facts(),url:attach};origin=attach;await request('allow-origin',{origin})}
 else{
 const ready=async()=>{for await(const line of lines){try{const item=JSON.parse(line);if(item.url)return item}catch{}}throw Error('Unified fixture exited before readiness')};
 meta=await Promise.race([ready(),new Promise((_,reject)=>{const timer=setTimeout(()=>reject(Error('Unified fixture readiness timed out')),45000);timer.unref()})]);
 vite=await createServer({configFile:false,root:process.cwd(),server:{host:'127.0.0.1',port:0,hmr:false,proxy:{'/api':{target:meta.url,changeOrigin:false,ws:true},'/fixture':{target:meta.url,changeOrigin:false},'/files':{target:meta.url,changeOrigin:false},'/instance-icon':{target:meta.url,changeOrigin:false}}}});await vite.listen();origin=new URL(vite.resolvedUrls.local[0]).origin;await request('allow-origin',{origin});
 }
 if(!serve&&meta.mode==='real-computer')throw Error('This connection is a real computer. Use an explicit owned-target qualification driver; synthetic scenarios are disabled.');
 if(serve){process.prependOnceListener('SIGTERM',()=>child.kill('SIGTERM'));process.prependOnceListener('SIGINT',()=>child.kill('SIGTERM'));console.log(JSON.stringify({frontend:origin,sessions:meta.sessions,mode:meta.mode,connectionId:meta.connectionId}));await new Promise(done=>process.once('SIGTERM',done));}
 else {
 browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{})});
 const context=await browser.newContext({viewport:{width:1360,height:950},extraHTTPHeaders:{authorization}});page=await context.newPage();
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.url().endsWith('/api/actions')&&r.method()==='POST'){const body=r.postDataJSON();actionRequests.push({action:body.action,args:body.args,...(body.id?{id:body.id}:{})})}});
 // A real MediaStream from owned synthetic pixels, not OS chooser qualification.
 await page.addInitScript(()=>{navigator.mediaDevices.getDisplayMedia=async()=>{if(!navigator.userActivation.isActive)throw Error('Sharing lost user activation');const canvas=document.createElement('canvas');canvas.width=64;canvas.height=64;canvas.getContext('2d').fillRect(0,0,64,64);return canvas.captureStream(1)}});
 await page.goto(origin);await page.waitForFunction(()=>!!window.amplifier?.getState()?.selectedSessionId);await page.getByRole('button',{name:'Computer chat A Continue chat',exact:true}).click();await expect(page.locator('.a-computer-picker')).toBeVisible({timeout:30000});
 await expect.poll(()=>page.evaluate(()=>window.amplifier.getState().selectedSessionId)).toBe(meta.sessions[0]);checks.push('production App boots on actual paired Unified host');
 const picker=page.locator('.a-computer-picker');await picker.click();await page.getByRole('button',{name:'Choose a window or tab'}).click();
 const targets=page.locator('.a-computer-targets button');await expect(targets).toHaveCount(2);await targets.nth(0).click();
 const first=(await facts()).computers[meta.sessions[0]].selected.target;assert.ok(first.document);checks.push('first chat selects exact public target via real inventory');
 await dispatch('session.select',{id:meta.sessions[1]});await expect(picker).toHaveText('Computer');await picker.click();await page.getByRole('button',{name:'Choose a window or tab'}).click();await targets.nth(1).click();
 const second=(await facts()).computers[meta.sessions[1]].selected.target;assert.notDeepEqual(second,first);
 await dispatch('session.select',{id:meta.sessions[0]});await expect.poll(async()=>(await facts()).computers[meta.sessions[0]].selected.target).toEqual(first);
 await page.getByRole('button',{name:'View',exact:true}).click();const image=page.getByRole('img',{name:'Snapshot of the selected window or browser'});await expect(image).toBeVisible();await expect.poll(()=>image.evaluate(n=>n.complete&&n.naturalWidth===1)).toBe(true);checks.push('two chat targets persist and typed MCP image decodes in actual preview');
 await page.getByRole('button',{name:'Close view',exact:true}).click();await request('work',{sessionId:meta.sessions[0]});await expect.poll(async()=>(await facts()).started).toBe(true);const startedTask=(await facts()).startedTask;assert.ok(startedTask);
 await expect(page.getByRole('button',{name:'Interrupt',exact:true})).toBeVisible();await page.getByRole('button',{name:'Interrupt',exact:true}).click();await expect.poll(async()=>(await facts()).interrupted).toBe('task:'+startedTask);await expect.poll(async()=>(await facts()).finished).toEqual([true]);checks.push('Interrupt crosses actual independent MCP transport during blocked work');
 await page.getByRole('button',{name:'View',exact:true}).click();await expect(image).toBeVisible();checks.push('new observation works after Interrupt without Resume');await page.getByRole('button',{name:'Close view',exact:true}).click();
 await request('disconnect');await expect(page.getByRole('status').filter({hasText:'Test computer is disconnected'})).toBeVisible();
 let lostReceipt=false;
 await page.route('**/api/actions',async route=>{
  const body=route.request().postDataJSON();
  if(body.action==='computers.connect'&&!lostReceipt){
   lostReceipt=true;const response=await route.fetch();assert.equal(response.status(),200);
   const result=await response.json();assert.equal(result.result.request.id,body.id);assert.equal(result.result.request.state,'completed');
   // The actual server completed the original command; only its response is lost.
   await route.abort('connectionreset');
  }else await route.continue();
 });
 await picker.click();await page.getByRole('button',{name:'Connect',exact:true}).click();
 await expect(page.getByRole('dialog').getByRole('alert')).toContainText('connection result is unknown');
 const connectRequests=actionRequests.filter(row=>row.action==='computers.connect');assert.equal(connectRequests.length,1);
 await page.getByRole('button',{name:'Check connection',exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);
 await page.unroute('**/api/actions');
 await expect.poll(async()=>(await facts()).computers[meta.sessions[0]].devices[0].state).toBe('ready');
 assert.deepEqual(actionRequests.filter(row=>row.action==='computers.status').at(-1).args,{sessionId:meta.sessions[0],requestId:connectRequests[0].id});
 assert.equal(actionRequests.filter(row=>row.action==='computers.connect').length,1);
 assert.deepEqual((await facts()).computers[meta.sessions[0]].selected.target,first);
 checks.push('actual retained Connect receipt recovers after lost HTTP reply without setup replay');
 await dispatch('view.update',{patch:{panel:'settings',settingsExpanded:['computers']}});await page.getByRole('button',{name:'Manage in Amplifier Reach'}).click();await expect(page.getByText(/Open Amplifier Reach on/)).toBeVisible();assert.equal(await page.getByRole('link',{name:'Open Amplifier Reach'}).count(),0);assert.ok(!(await page.locator('body').textContent()).includes('SECRET'));checks.push('remote viewer never opens helper loopback address or sees handoff secret');
 await dispatch('view.update',{patch:{panel:null}});await picker.click();await page.getByRole('button',{name:'Share screen — view only'}).click();await expect(page.getByLabel('Screen sharing active')).toBeVisible();await request('age-sharing');const sharing=await dispatch('computer.visual.status',{sessionId:meta.sessions[0]});assert.equal(sharing.result.available,true);const capture=await dispatch('computer.visual.capture',{sessionId:meta.sessions[0]});assert.equal(capture.accepted,true);checks.push('actual server retains a live view-only grant past old renewal age');
 await dispatch('session.select',{id:meta.sessions[1]});await expect(page.getByLabel('Screen sharing active')).toHaveCount(0);checks.push('changing conversation ends browser source');
 assert.deepEqual(errors,[]);const activity=page.locator('.a-computer-activity'),composer=page.locator('[data-part="composer"]');const bounds=await Promise.all([activity.boundingBox(),composer.boundingBox()]);assert.ok(Math.abs(bounds[0].width-bounds[1].width)<4,'Activity stays aligned to the composer');await expect(page.getByText('Loading work details…',{exact:true})).toHaveCount(0);await page.screenshot({path:output+'/paired-app.png'});await writeFile(output+'/report.json',JSON.stringify({node:process.version,browser:browser.version(),scope:'Actual production App and Unified HTTP/actions/AHP/MCP; synthetic device/runtime/media, no paid model or physical platform claim',checks,actionRequests,final:await facts(),errors},null,2));console.log(JSON.stringify({passed:checks.length,output}));
 }
}catch(error){if(page)await page.screenshot({path:output+'/failure.png'}).catch(()=>{});await writeFile(output+'/failure.json',JSON.stringify({error:String(error),checks,actionRequests,errors},null,2));throw error}
finally{await browser?.close();await vite?.close();lines?.close();if(child){child.kill('SIGTERM');await Promise.race([new Promise(done=>child.once('exit',done)),new Promise(done=>setTimeout(()=>{child.kill('SIGKILL');done()},5000))]);log.end()}}
