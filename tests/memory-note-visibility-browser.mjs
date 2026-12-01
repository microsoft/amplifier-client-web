// Controlled lifecycle events around a real RecallSettings component, not OS/tab acceptance.
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const dir=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/memory-note-visibility';await mkdir(dir,{recursive:true});
let vite,browser;const cases=[],pageErrors=[];
try{
 vite=await createServer({configFile:false,cacheDir:fileURLToPath(new URL('../.vite-memory-visibility-local',import.meta.url)),root:fileURLToPath(new URL('../',import.meta.url)),server:{host:'127.0.0.1',port:0,hmr:false}});await vite.listen();
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,args:['--disable-dev-shm-usage','--single-process','--no-zygote','--disable-gpu']});
 const context=await browser.newContext({viewport:{width:1000,height:900}});
 const page=await context.newPage();page.on('pageerror',error=>pageErrors.push(error.message));
 await page.route('**/memory-fixture',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><html><head><title>Memory visibility fixture</title></head><body><div id="root"></div><script type="module" src="/tests/memory-note-editor-fixture.jsx"></script></body></html>'}));
 for(const mode of ['active','active-body','blur-then-return','blur-body-then-return','hidden-then-visible','hidden-at-completion','unfocused-at-completion','missing-focus-api']){
  try{
   await page.goto(vite.resolvedUrls.local[0]+'memory-fixture');await page.bringToFront();
   await page.getByRole('button',{name:'Inspect saved memory',exact:true}).click();
   await page.evaluate(()=>window.memoryProbe.hold=true);
   const trigger=page.getByRole('button',{name:'Inspect or correct',exact:true}),editor=page.getByRole('textbox',{name:'Memory note',exact:true});
   await trigger.focus();await page.keyboard.press('Enter');await expect(editor).toBeDisabled();
   if(mode.includes('body'))await trigger.evaluate(element=>element.blur());
   const before=await page.evaluate(()=>({focused:document.hasFocus(),hidden:document.hidden,active:document.activeElement?.getAttribute('data-action'),body:document.activeElement===document.body}));
   assert.equal(before.hidden,false);assert.equal(before.focused,true,'Active positive setup must really have document focus');
   assert.ok(before.active==='memory.read'||before.body,'Pending read must retain the exact trigger/body fallback implicated by the finding');
   if(mode.includes('body'))assert.equal(before.body,true);
   await page.evaluate(mode=>{
    if(mode==='blur-then-return'||mode==='blur-body-then-return'){window.dispatchEvent(new Event('blur'));window.dispatchEvent(new Event('focus'));}
    if(mode==='hidden-then-visible'||mode==='hidden-at-completion'){
     window.visibilityFixtureHidden=true;Object.defineProperty(document,'hidden',{configurable:true,get:()=>window.visibilityFixtureHidden});
     if(mode==='hidden-then-visible'){document.dispatchEvent(new Event('visibilitychange'));window.visibilityFixtureHidden=false;document.dispatchEvent(new Event('visibilitychange'));}
    }
    if(mode==='unfocused-at-completion')Object.defineProperty(document,'hasFocus',{configurable:true,value:()=>false});
    if(mode==='missing-focus-api')Object.defineProperty(document,'hasFocus',{configurable:true,value:undefined});
    window.memoryProbe.release();
   },mode);
   await expect(editor).toHaveValue('Synthetic picnic note to correct.');await expect(editor).toBeEnabled();
   const observed=await page.evaluate(()=>({editorFocused:document.activeElement===document.getElementById('memory-text'),hidden:document.hidden,documentFocused:typeof document.hasFocus==='function'?document.hasFocus():null,readCalls:window.memoryProbe.calls.filter(call=>call.action==='memory.read').length,updateCalls:window.memoryProbe.calls.filter(call=>call.action==='memory.update').length}));
   assert.equal(observed.readCalls,1);assert.equal(observed.updateCalls,0);
   const expectedFocus=mode==='active'||mode==='active-body';
   cases.push({id:mode,before,expectedEditorFocus:expectedFocus,observed,status:observed.editorFocused===expectedFocus?'PASS':'FAIL'});
  }catch(error){cases.push({id:mode,status:'FAIL',error:error.message});}
 }
 await context.close();
 const result={kind:'controlled-component-lifecycle-regression',syntheticEvents:true,claimLimit:'No actual OS-window activation, physical tab switch, browser-family, actual8467 or AT acceptance.',cases,pageErrors,pass:cases.filter(row=>row.status==='PASS').length,fail:cases.filter(row=>row.status==='FAIL').length};
 await writeFile(`${dir}/result.json`,JSON.stringify(result,null,2));console.log(JSON.stringify(result));
 assert.deepEqual(pageErrors,[]);assert.equal(result.fail,0,'All lifecycle focus assertions must pass.');
}finally{await browser?.close();await vite?.close()}
