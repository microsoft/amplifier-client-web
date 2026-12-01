import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const dir=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/memory-note-editor';await mkdir(dir,{recursive:true});
let vite,browser,page;const errors=[],cases=[];
try{
 vite=await createServer({configFile:false,cacheDir:fileURLToPath(new URL('../.vite-memory-editor-local',import.meta.url)),root:fileURLToPath(new URL('../',import.meta.url)),server:{host:'127.0.0.1',port:0,hmr:false}});await vite.listen();
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,args:['--disable-dev-shm-usage','--single-process','--no-zygote','--disable-gpu']});
 page=await browser.newPage({viewport:{width:1000,height:900}});page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/memory-fixture',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><title>Memory note fixture</title></head><body><div id="root"></div><script type="module" src="/tests/memory-note-editor-fixture.jsx"></script></body></html>'}));
 const start=async()=>{await page.goto(vite.resolvedUrls.local[0]+'memory-fixture');await page.getByRole('button',{name:'Inspect saved memory',exact:true}).click();};
 const edit=()=>page.getByRole('button',{name:'Inspect or correct',exact:true}),editor=()=>page.getByRole('textbox',{name:'Memory note',exact:true}),outside=()=>page.getByRole('textbox',{name:'Unrelated draft',exact:true});
 await start();await edit().focus();await page.keyboard.press('Enter');await expect(editor()).toHaveValue('Synthetic picnic note to correct.');await expect(editor()).toBeFocused();
 cases.push('Immediate keyboard Inspect or correct populates and focuses the named Memory note editor.');
 await page.getByRole('button',{name:'Cancel edit',exact:true}).click();await expect(editor()).toHaveValue('');
 cases.push('Cancel retains saved note and clears local editor.');
 await start();await page.evaluate(()=>window.memoryProbe.hold=true);await edit().focus();await page.keyboard.press('Enter');await expect(editor()).toBeDisabled();await page.evaluate(()=>window.memoryProbe.release());await expect(editor()).toHaveValue('Synthetic picnic note to correct.');await expect(editor()).toBeFocused();
 cases.push('Held successful read without newer interaction focuses only after editor is enabled.');
 await start();await page.evaluate(()=>window.memoryProbe.hold=true);await edit().click();await expect(editor()).toBeDisabled();await outside().focus();await page.evaluate(()=>window.memoryProbe.release());await expect(editor()).toHaveValue('Synthetic picnic note to correct.');await expect(outside()).toBeFocused();
 cases.push('Delayed read cannot steal newer explicit outside focus.');
 await start();await page.evaluate(()=>window.memoryProbe.hold=true);await edit().focus();await page.keyboard.press('Enter');await page.keyboard.press('Escape');await page.evaluate(()=>window.memoryProbe.release());await expect(editor()).toHaveValue('Synthetic picnic note to correct.');await expect(editor()).not.toBeFocused();
 cases.push('Escape cancels deferred editor focus without cancelling the read or losing content.');
 await start();await page.evaluate(()=>window.memoryProbe.hold=true);await edit().click();await page.getByRole('button',{name:'Another chat panel',exact:true}).click();await page.evaluate(()=>window.memoryProbe.release());await expect(page.getByRole('button',{name:'Another chat panel',exact:true})).toBeFocused();await expect(editor()).toHaveCount(0);
 await page.getByRole('button',{name:'Another chat panel',exact:true}).click();await expect(editor()).toHaveValue('Synthetic picnic note to correct.');await expect(editor()).not.toBeFocused();
 cases.push('Retained hidden page gets no deferred focus; reopening preserves loaded note.');
 await start();await page.evaluate(()=>window.memoryProbe.hold=true);await edit().click();await page.evaluate(()=>{window.memoryProbe.switch('two');window.memoryProbe.switch('three')});await page.evaluate(()=>window.memoryProbe.release());await expect(editor()).toHaveValue('');await expect(page.getByRole('button',{name:'Save correction',exact:true})).toHaveCount(0);
 cases.push('Another conversation never receives an earlier note read or its focus request.');
 await start();await page.evaluate(()=>window.memoryProbe.fail=true);await edit().click();await expect(page.getByRole('alert')).toContainText('read failed');await expect(editor()).toHaveValue('');await expect(editor()).not.toBeFocused();
 cases.push('Failed read preserves empty draft, displays exact error, and does not focus editor.');
 for(const outcome of ['fail','refuse']){
  await start();await edit().click();await expect(editor()).toBeFocused();await page.evaluate(outcome=>window.memoryProbe[outcome]=true,outcome);await edit().click();await expect(page.getByRole('alert')).toContainText(outcome==='fail'?'read failed':'not accepted');await expect(editor()).toHaveValue('Synthetic picnic note to correct.');await expect(editor()).not.toBeFocused();
  assert.equal(await page.evaluate(()=>window.memoryProbe.calls.filter(call=>call.action==='memory.update').length),0);
  cases.push(`Same-note ${outcome} re-read keeps prior editor content but never grants the failed read a focus handoff.`);
 }
 await start();await page.evaluate(()=>window.memoryProbe.hold=true);await edit().click();await page.evaluate(()=>window.memoryProbe.switch('two'));await expect(page.locator('main')).toHaveAttribute('data-test-session','two');await expect(editor()).toHaveValue('');await page.evaluate(()=>window.memoryProbe.switch('one'));await expect(page.locator('main')).toHaveAttribute('data-test-session','one');await page.evaluate(()=>window.memoryProbe.release());await expect(page.getByRole('button',{name:'Inspect saved memory',exact:true})).toBeEnabled();await expect(editor()).toHaveValue('');await expect(page.getByRole('button',{name:'Save correction',exact:true})).toHaveCount(0);await expect(editor()).not.toBeFocused();
 cases.push('A separately committed A-to-B-to-A chat switch rejects the old read and its focus, despite the same final session ID.');
 await start();await page.setViewportSize({width:390,height:900});await edit().focus();await page.keyboard.press('Enter');await expect(editor()).toBeFocused();await expect(editor()).toHaveValue('Synthetic picnic note to correct.');
 const dimensions=await page.evaluate(()=>({width:innerWidth,document:document.documentElement.scrollWidth}));assert.ok(dimensions.document<=dimensions.width+1,JSON.stringify(dimensions));cases.push('390px keyboard edit remains reachable without page horizontal overflow.');
 assert.deepEqual(errors,[]);const result={synthetic:true,cases,passed:cases.length,pageErrors:errors};await writeFile(`${dir}/result.json`,JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}catch(error){console.error(JSON.stringify({failure:error.message,cases,pageErrors:errors,focus:page?await page.evaluate(()=>document.activeElement?.outerHTML?.slice(0,600)).catch(()=>null):null}));throw error}
finally{await browser?.close();await vite?.close()}
