// Production SmartToolsSettings with finite synthetic delayed projection.
// Does not claim the original installed c57 failure's post-click cause.
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const root=fileURLToPath(new URL('../',import.meta.url)),output=process.env.AMPLIFIER_TEST_OUTPUT;
const checks=[],errors=[];let vite,browser,page;
try{
  vite=await createServer({configFile:false,root,appType:'custom',cacheDir:root+'.vite-connection-loading',server:{host:'127.0.0.1',port:0,hmr:false}});
  vite.middlewares.use((req,res,next)=>{
    if(req.url!=='/__loading')return next();
    res.setHeader('Content-Type','text/html');
    res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/tests/fixtures/smart-tools-connection-loading-page.jsx"></script>');
  });
  await vite.listen();
  browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),args:['--no-sandbox','--disable-dev-shm-usage',...(process.env.UNIFIED_BROWSER_SINGLE_PROCESS==='1'?['--single-process','--no-zygote']:[])]});
  page=await browser.newPage({viewport:{width:1280,height:900}});
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(vite.resolvedUrls.local[0]+'__loading');
  const edit=page.getByRole('button',{name:'Edit Legacy connection',exact:true});
  await expect(edit).toBeDisabled();
  await expect(page.getByRole('status').filter({hasText:'Loading connection details'})).toBeVisible();
  await edit.evaluate(button=>button.click());
  await expect(page.locator('#smart-connection-form')).toHaveCount(0);
  checks.push('Summary row disables Edit and native click cannot open an incomplete form');
  await page.evaluate(()=>window.connectionFixture.full());
  await expect(edit).toBeEnabled();
  await expect(page.locator('#smart-tool-details-loading')).toHaveCount(0);
  await expect(page.locator('#smart-connection-form')).toHaveCount(0);
  await edit.focus();await page.keyboard.press('Enter');
  await expect(page.getByLabel('Connection type',{exact:true})).toHaveValue('streamable-http');
  await expect(page.getByLabel('Authorization',{exact:true})).toHaveValue('oauth');
  await expect(page.getByLabel('Sign-in setup',{exact:true})).toHaveValue('keep');
  checks.push('Full legacy row enables explicit keyboard Edit with original HTTP/OAuth/keep settings');
  const name=page.getByLabel('Display name',{exact:true}),url=page.getByLabel('MCP endpoint',{exact:true});
  await name.fill('My unsaved name');await url.fill('https://draft.example/mcp');
  await name.focus();
  for(const method of ['summary','changed']){
    await page.evaluate(method=>window.connectionFixture[method](),method);
    await expect(name).toHaveValue('My unsaved name');
    await expect(url).toHaveValue('https://draft.example/mcp');
    await expect(name).toBeFocused();
  }
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Connection type',{exact:true})).toBeFocused();
  assert.equal(await page.evaluate(()=>window.connectionFixture.calls.some(call=>call.action==='smartTools.configure')),false);
  checks.push('Later summary/full updates preserve unsaved fields, current focus and next Tab without saving');
  await page.getByRole('button',{name:'Save connection',exact:true}).click();
  const saved=await page.evaluate(()=>window.connectionFixture.calls.findLast(call=>call.action==='smartTools.configure')?.args);
  assert.equal(saved.name,'My unsaved name');assert.equal(saved.url,'https://draft.example/mcp');
  assert.equal(saved.auth,'oauth');assert.equal(Object.hasOwn(saved,'oauth'),false);
  checks.push('Explicit save uses edited fields and omits unchanged legacy OAuth setup');
  await page.evaluate(()=>{window.connectionFixture.summary();window.connectionFixture.selectLegacy()});
  await expect(edit).toBeDisabled();
  await page.getByRole('button',{name:'Add from Git',exact:true}).click();
  const repository=page.getByLabel('Repository URL',{exact:true});
  await repository.fill('https://example.invalid/unfinished');await repository.focus();
  await page.evaluate(()=>window.connectionFixture.full());
  await expect(repository).toHaveValue('https://example.invalid/unfinished');await expect(repository).toBeFocused();
  await expect(page.locator('#smart-connection-form')).toHaveCount(0);
  checks.push('Late full row leaves a newer editor and focus untouched');
  await page.getByRole('button',{name:'Add MCP connection',exact:true}).click();
  await expect(name).toHaveValue('');
  await expect(page.getByLabel('Executable',{exact:true})).toHaveValue('');
  checks.push('New local connection remains available without a saved full row');
  assert.deepEqual(errors,[]);
}finally{
  if(output){await mkdir(output,{recursive:true});await writeFile(`${output}/connection-loading-checks.json`,JSON.stringify({checks,errors,scope:'Finite real component/delayed synthetic projection, not installed-host incident attribution'},null,2));}
  await browser?.close();await vite?.close();
}
console.log(JSON.stringify({checks,errors}));