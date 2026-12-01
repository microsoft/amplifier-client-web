import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const out=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/edit-init';await mkdir(out,{recursive:true});
let vite,browser,page;const report={scope:'Production MessageEntry textarea initialization; controlled event timing, inert fork dispatch; not live regeneration/IME/OS acceptance',cases:[],pageErrors:[]};
try{
 vite=await createServer({configFile:false,root:fileURLToPath(new URL('../',import.meta.url)),cacheDir:fileURLToPath(new URL('../.vite-edit-init-local',import.meta.url)),server:{host:'127.0.0.1',port:0,hmr:false}});await vite.listen();browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,args:['--single-process','--no-zygote','--disable-dev-shm-usage','--disable-gpu']});page=await browser.newPage();page.on('pageerror',e=>report.pageErrors.push(e.message));
 await page.route('**/edit-init',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><title>Edit initialization</title></head><body><div id="root"></div><script type="module" src="/tests/message-edit-initialization-fixture.jsx"></script></body></html>'}));await page.goto(vite.resolvedUrls.local[0]+'edit-init');await page.waitForFunction(()=>window.editInit?.reset);
 const field=()=>page.getByRole('textbox',{name:'Edit your message',exact:true});
 for(const mode of ['atFocus','selectFrame','initialized','immediateFill']){
  const item={id:mode};
  try{
   await page.evaluate(mode=>window.editInit.reset({[mode]:true}),mode);await expect(page.getByRole('button',{name:'Edit message',exact:true})).toBeVisible();await page.getByRole('button',{name:'Edit message',exact:true}).click();
   if(mode==='immediateFill')await field().fill('Synthetic revised text');
   else{
    if(mode==='selectFrame')await expect.poll(()=>page.evaluate(()=>window.editInit.firstFrame)).toBe(true);
    await expect(field()).toHaveValue('Synthetic original');
    if(mode==='initialized'){await field().focus();await field().press('Control+a');}
    item.beforeInput=await field().evaluate(el=>({value:el.value,start:el.selectionStart,end:el.selectionEnd}));
    await page.keyboard.insertText('Synthetic revised text');
   }
   await expect(field()).toHaveValue('Synthetic revised text');await page.getByRole('checkbox',{name:'Create a separate chat (fork)',exact:true}).check();await page.getByRole('button',{name:'Create edited chat',exact:true}).click();
   const calls=await page.evaluate(()=>window.editInit.calls.filter(row=>row.action==='message.edit'));assert.equal(calls.length,1);assert.equal(calls[0].args.text,'Synthetic revised text');assert.equal(calls[0].args.mode,'fork');item.payload=calls[0];item.status='PASS';
  }catch(error){item.status='FAIL';item.error=error.message;}
  item.events=await page.evaluate(()=>window.editInit.events);report.cases.push(item);
 }
 const literal='Before **bold**\n> exact quote\nliteral \\\\n · café e\u0301 東京';
 const revised='Revised **literal**\n> retained quote\nliteral \\\\n · café e\u0301 東京';
 await page.evaluate(original=>window.editInit.reset({original,atFocus:true}),literal);await page.getByRole('button',{name:'Edit message',exact:true}).click();await expect(field()).toHaveValue(literal);await field().fill('Discard only this local modification');await page.getByRole('button',{name:'Cancel',exact:true}).click();await page.getByRole('button',{name:'Edit message',exact:true}).click();await expect(field()).toHaveValue(literal);
 const reopen=await field().evaluate(el=>({value:el.value,start:el.selectionStart,end:el.selectionEnd}));assert.equal(reopen.start,0);assert.equal(reopen.end,literal.length);await page.keyboard.insertText(revised);await page.getByRole('checkbox',{name:'Create a separate chat (fork)',exact:true}).check();await page.getByRole('button',{name:'Create edited chat',exact:true}).click();let latest=await page.evaluate(()=>window.editInit.calls.filter(row=>row.action==='message.edit').at(-1));assert.equal(latest.args.text,revised);report.cases.push({id:'same-instance-cancel-reopen-literal',status:'PASS',beforeInput:reopen,payload:latest});
 let releaseDetail,detailFailure=false;await page.route('**/api/conversation/detail?*',async route=>{await new Promise(resolve=>releaseDetail=resolve);await route.fulfill(detailFailure?{status:503,json:{error:'Synthetic saved text unavailable'}}:{json:{value:literal,total:[...literal].length,nextOffset:null}})});
 await page.evaluate(()=>window.editInit.reset({detail:true,atFocus:true}));await page.getByRole('button',{name:'Edit message',exact:true}).click();await expect.poll(()=>!!releaseDetail).toBe(true);await expect(field()).toHaveCount(0);releaseDetail();await expect(field()).toHaveValue(literal);const detailStart=await page.evaluate(()=>window.editInit.events.find(row=>row.kind==='focus'));assert.equal(detailStart.value,literal);report.cases.push({id:'deferred-detail-original-at-autofocus',status:'PASS',observed:detailStart});
 releaseDetail=null;detailFailure=true;await page.evaluate(()=>window.editInit.reset({detail:true}));await page.getByRole('button',{name:'Edit message',exact:true}).click();await expect.poll(()=>!!releaseDetail).toBe(true);releaseDetail();await expect(page.getByRole('alert')).toContainText('Synthetic saved text unavailable');await expect(field()).toHaveCount(0);const opening=await page.evaluate(()=>window.editInit.calls.filter(row=>row.action==='view.update'&&row.args.patch?.messageEdit));assert.equal(opening.length,0);report.cases.push({id:'deferred-detail-refusal-keeps-editor-closed',status:'PASS',openingPatches:0});
 assert.deepEqual(report.pageErrors,[]);
 report.pass=report.cases.filter(x=>x.status==='PASS').length;report.fail=report.cases.filter(x=>x.status==='FAIL').length;
 await writeFile(out+'/result.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));assert.equal(report.fail,0,'Fresh transition and initialized controls must all preserve exact replacement.');
}finally{await browser?.close();await vite?.close()}
