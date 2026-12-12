// Synthetic production-component/action-adapter checks for Chat helpers & inline suggestions.
import {createServer,transformWithEsbuild} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const root=fileURLToPath(new URL('../',import.meta.url)),fixture='tests/fixtures/transcript-suggestion-mounted.jsx';
const output=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/transcript-suggestion-mounted';

if(process.argv.includes('--preflight')){
 await transformWithEsbuild(await readFile(root+fixture,'utf8'),fixture,{loader:'jsx',jsx:'automatic'});
 console.log('Suggestion fixture JSX preflight passed; browser not run.');
}else{
 let vite,browser,page;
 const errors=[];
 await mkdir(output,{recursive:true});
 try{
  vite=await createServer({
   configFile:false,
   root,
   server:{host:'127.0.0.1',port:0,hmr:false},
   optimizeDeps:{include:['react','react-dom/client','react/jsx-dev-runtime']},
   plugins:[{
    name:'suggestion-fixture',
    configureServer(server){
     server.middlewares.use((req,res,next)=>{
      if(req.url!=='/suggestion-mounted')return next();
      res.setHeader('Content-Type','text/html');
      res.end('<!doctype html><main id="amp-one"><div id="fixture"></div></main><script type="module" src="/'+fixture+'"></script>');
     });
    },
   }],
  });
  await vite.listen();
  browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{})});
  page=await browser.newPage({viewport:{width:1100,height:900}});
  page.on('pageerror',error=>errors.push(error.message));

  await page.goto(vite.resolvedUrls.local[0]+'suggestion-mounted');
  const editor=page.getByRole('textbox',{name:'Message Amplifier',exact:true});
  const acceptBtn=page.getByRole('button',{name:'Use suggested message'});
  await expect(editor).toBeVisible();
  await expect(acceptBtn).toBeVisible();

  // Suggestion renders inline as the placeholder with no banner label.
  await expect(page.locator('.a-composer-suggestion-text')).toHaveText('**literal** follow-up');
  await expect(page.locator('.a-composer-suggestion-label')).toHaveCount(0);

  // Clicking empty space inside the composer surface borders focuses the editor.
  await page.evaluate(()=>document.activeElement?.blur?.());
  const surface=page.locator('.a-compose-surface');
  const box=await surface.boundingBox();
  await page.mouse.click(box.x+6,box.y+6);
  await expect(editor).toBeFocused();

  // Pressing Tab accepts the suggestion literally into the editor.
  await editor.press('Tab');
  await expect(acceptBtn).toHaveCount(0);
  const snapAfterTab=await page.evaluate(()=>window.suggestionFixture.snapshot());
  assert.equal(snapAfterTab.draft,'\\*\\*literal\\*\\* follow-up');

  // Switching to chat two loads its suggestion cleanly.
  await page.evaluate(()=>window.suggestionFixture.select('two'));
  await expect(page.locator('.a-composer-suggestion-text')).toHaveText('Second chat follow-up');

  // Typing immediately replaces/clears the suggestion.
  await editor.click();
  await editor.pressSequentially('My own message');
  await expect(acceptBtn).toHaveCount(0);

  // Chat helpers settings: open Helper model popover and switch to ChatGPT Plan.
  const trigger=page.locator('.a-helper-model-trigger');
  await expect(trigger).toContainText('Auto');
  await trigger.click();
  const dialog=page.getByRole('dialog',{name:'Helper model'});
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Connection',{exact:true}).selectOption('chatgpt');
  await dialog.getByLabel('Helper model',{exact:true}).selectOption('gpt-5.4-mini');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toContainText('ChatGPT Plan');
  await expect(trigger).toContainText('gpt-5.4-mini');

  assert.deepEqual(errors,[]);
  await writeFile(output+'/report.json',JSON.stringify({ok:true,errors},null,2));
 }finally{
  await page?.close();
  await browser?.close();
  await vite?.close();
 }
}
