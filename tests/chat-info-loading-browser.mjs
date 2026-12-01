import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const dir=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/chat-info-loading';await mkdir(dir,{recursive:true});
let vite,browser,page;const errors=[],cases=[];
try{
 vite=await createServer({configFile:false,cacheDir:fileURLToPath(new URL('../.vite-chat-info-local',import.meta.url)),root:fileURLToPath(new URL('../',import.meta.url)),server:{host:'127.0.0.1',port:0,hmr:false}});await vite.listen();
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,args:['--disable-dev-shm-usage','--single-process','--no-zygote','--disable-gpu']});
 page=await browser.newPage({viewport:{width:1000,height:900}});page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/info-fixture*',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><title>Chat info fixture</title></head><body><div id="root"></div><script type="module" src="/tests/chat-info-loading-fixture.jsx"></script></body></html>'}));
 const start=chat=>page.goto(vite.resolvedUrls.local[0]+'info-fixture'+(chat?'?chat='+chat:''));
 const details=()=>page.locator('details').filter({has:page.getByText('Locations & identifiers',{exact:true})});
 await start();await page.getByText('Locations & identifiers',{exact:true}).click();await expect(details()).toHaveAttribute('aria-busy','true');await expect(details().getByRole('status')).toHaveText('Reading saved locations…');
 await page.getByRole('textbox',{name:'Unrelated draft',exact:true}).focus();await page.evaluate(()=>window.infoProbe.pending.one.resolve({accepted:true,result:{historyDirectory:'/synthetic/history/one',executionDirectory:'/synthetic/work/one'}}));
 await expect(details()).toContainText('/synthetic/history/one');await expect(details().getByRole('status')).toHaveCount(0);await expect(page.getByRole('textbox',{name:'Unrelated draft',exact:true})).toBeFocused();cases.push('Expanded locations announces pending, then shows exact resolved paths without focus movement.');
 for(const refusal of [false,true]){await start();await page.getByText('Locations & identifiers',{exact:true}).click();await page.evaluate(refusal=>{if(refusal)window.infoProbe.pending.one.resolve({accepted:false,error:'Synthetic locations refused'});else window.infoProbe.pending.one.reject(Error('Synthetic locations unavailable'))},refusal);await expect(details().getByRole('alert')).toContainText(refusal?'refused':'unavailable');await expect(details().getByRole('status')).toHaveCount(0);assert.equal(await details().getAttribute('aria-busy'),null);cases.push(`Locations ${refusal?'refusal':'failure'} ends progress and preserves actionable error.`);}
 await start();await page.getByText('Locations & identifiers',{exact:true}).click();await page.evaluate(()=>window.infoProbe.show('two'));await expect(page.locator('main')).toHaveAttribute('data-session','two');await page.getByText('Locations & identifiers',{exact:true}).click();await page.evaluate(()=>window.infoProbe.pending.one.resolve({accepted:true,result:{historyDirectory:'/departed-old-one'}}));await expect(details()).toHaveAttribute('aria-busy','true');await expect(details()).not.toContainText('departed-old-one');await page.evaluate(()=>window.infoProbe.pending.two.resolve({accepted:true,result:{historyDirectory:'/synthetic/history/two'}}));await expect(details()).toContainText('/synthetic/history/two');cases.push('Departed-chat success cannot settle the new chat progress or expose its old paths.');
 await start();await page.setViewportSize({width:390,height:900});await page.getByText('Locations & identifiers',{exact:true}).focus();await page.keyboard.press('Enter');await expect(details().getByRole('status')).toBeVisible();const size=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(size.scroll<=size.width+1);cases.push('390px keyboard disclosure exposes pending feedback without horizontal overflow.');
 for(const width of [1440,390])for(const chat of ['healthy','failed']){
  await page.setViewportSize({width,height:900});await start(chat);
  const info=page.locator('.a-chat-info'),summary=page.getByText('Locations & identifiers',{exact:true});
  await expect(details()).toHaveAttribute('aria-busy','true');
  await page.evaluate(chat=>window.infoProbe.pending[chat].resolve({accepted:true,result:{historyDirectory:'/synthetic/history/'+chat,executionDirectory:'/synthetic/execution/'+chat}}),chat);
  await expect(details()).not.toHaveAttribute('aria-busy','true');
  await expect(info.getByText('Status',{exact:true})).toBeVisible();await expect(info.getByText(chat==='failed'?'error':'idle',{exact:true})).toBeVisible();
  await expect(info.getByText('Created',{exact:true})).toBeVisible();await expect(info.getByText('/synthetic/'+chat,{exact:true})).toBeVisible();
  await expect(info.getByRole('button',{name:'Access & approvals',exact:true})).toBeVisible();
  if(chat==='failed'){await expect(info.getByRole('region',{name:'Recorded error details'})).toBeVisible();await expect(info.getByText('Synthetic service unavailable',{exact:true})).toBeVisible();await expect(info.getByText('Review the saved problem before continuing.',{exact:true})).toBeVisible()}
  const closed=await info.ariaSnapshot();assert.doesNotMatch(closed,/Session ID|App record ID|synthetic-runtime|synthetic:bundle|Inspect last observed model request/);
  await expect(details().getByRole('button',{name:'Copy session id',exact:true})).not.toBeVisible();
  await summary.focus();await page.keyboard.press('Tab');await expect(info.getByText('Questions & answers',{exact:true})).toBeFocused();
  await summary.focus();await page.screenshot({path:`${dir}/${width}-${chat}-closed.png`,fullPage:true});
  await page.keyboard.press('Enter');await expect(details()).toHaveAttribute('open','');
  await page.keyboard.press('Tab');await expect(details().getByRole('button',{name:'Copy session id',exact:true})).toBeFocused();
  await expect(details()).toContainText('synthetic-runtime-'+chat);await expect(details()).toContainText('synthetic:bundle');
  await expect(details().getByRole('button',{name:'Copy app record id',exact:true})).toBeVisible();
  const expanded=await info.ariaSnapshot();assert.match(expanded,/Copy session id/);assert.match(expanded,/Inspect last observed model request/);
  assert.equal(await page.evaluate(()=>window.infoProbe.calls.filter(call=>call.action==='canvas.show'||call.action==='context.inspect').length),0);
  await page.keyboard.press('Tab');await expect(details().getByRole('button',{name:'Inspect last observed model request',exact:true})).toBeFocused();await page.keyboard.press('Enter');
  assert.deepEqual(await page.evaluate(()=>window.infoProbe.calls.filter(call=>call.action==='canvas.show')),[{action:'canvas.show',args:{kind:'context-inspector',sessionId:chat}}]);
  assert.equal(await page.evaluate(()=>window.infoProbe.calls.filter(call=>call.action==='context.inspect').length),0);
  const geometry=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(geometry.scroll<=geometry.width+1);
  await summary.focus();await page.screenshot({path:`${dir}/${width}-${chat}-expanded.png`,fullPage:true});
  await page.keyboard.press('Enter');await expect(details()).not.toHaveAttribute('open','');await expect(summary).toBeFocused();await expect(details().getByRole('button',{name:'Copy session id',exact:true})).not.toBeVisible();
  await info.getByRole('button',{name:'Access & approvals',exact:true}).click();assert.deepEqual(await page.evaluate(()=>window.infoProbe.opened),['chat-write-files']);
  await writeFile(`${dir}/${width}-${chat}-accessibility.json`,JSON.stringify({closed,expanded},null,2));
  cases.push(`${width}px ${chat}: closed technical content absent from accessibility tree and Tab order; Enter opens/closes with focus preserved, exact inert inspector navigation and Access route retained.`);
 }
 await start('external');await expect(page.locator('[data-external-agent-info]')).toBeVisible();await expect(page.getByText('Project assistant',{exact:true})).toBeVisible();await expect(page.getByText('synthetic-agent-session',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Access & approvals',exact:true})).toBeVisible();await expect(details()).toHaveCount(0);assert.deepEqual(await page.evaluate(()=>window.infoProbe.calls),[]);cases.push('External-agent Info keeps its distinct identities and access entry with no native inspection.');
 assert.deepEqual(errors,[]);const result={synthetic:true,cases,passed:cases.length,pageErrors:errors};await writeFile(`${dir}/result.json`,JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}catch(error){console.error(JSON.stringify({failure:error.message,cases,pageErrors:errors}));throw error}
finally{await browser?.close();await vite?.close()}
