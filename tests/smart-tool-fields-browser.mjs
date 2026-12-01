// Actual owned components with a synthetic local peer, not installed-host proof.
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../',import.meta.url)),output=process.env.AMPLIFIER_TEST_OUTPUT;
let vite,browser,page;
const errors=[],checks=[];
const record=label=>checks.push({label,status:'PASS'});
try{
 vite=await createServer({configFile:false,root,appType:'custom',cacheDir:root+'.vite-tools-check',server:{host:'127.0.0.1',port:0,hmr:false}});
 vite.middlewares.use((req,res,next)=>{if(req.url!=='/__tools')return next();res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/tests/fixtures/smart-tool-fields-page.jsx"></script>')});
 await vite.listen();
 browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),args:['--no-sandbox','--disable-dev-shm-usage',...(process.env.UNIFIED_BROWSER_SINGLE_PROCESS==='1'?['--single-process','--no-zygote']:[])]});
 page=await browser.newPage({viewport:{width:1280,height:900}});page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
 await page.goto(vite.resolvedUrls.local[0]+'__tools');await page.locator('#smart-tool-form').waitFor();
 const label=page.locator('#smart-tool-field-label'),details=page.locator('#smart-tool-field-details'),tags=page.locator('#smart-tool-field-tags');
 await label.fill('Keep this draft');await details.fill('{unfinished');
 await page.getByRole('button',{name:'Edit arguments as JSON',exact:true}).focus();await page.keyboard.press('Enter');
 if(process.env.AMPLIFIER_EXPECT_BASELINE==='1'){
  await expect(page.locator('#smart-tool-json')).toHaveValue('{}');
  await page.getByRole('button',{name:'Use form fields',exact:true}).click();await expect(label).toHaveValue('');
  checks.push({label:'Invalid field conversion discards the whole draft',status:'REPRODUCED FAILURE'});
 }else{
  await expect(details).toHaveValue('{unfinished');await expect(label).toHaveValue('Keep this draft');
  await expect(page.locator('#smart-tool-json')).toHaveCount(0);await expect(details).toBeFocused();await expect(details).toHaveAttribute('aria-invalid','true');
  await expect(page.locator('#smart-tool-argument-error')).toContainText('Details must be a JSON object');record('Invalid mode switch retains fields, announces precise error and focuses that field');
  await details.fill('{"local":true}');await tags.fill('["safe"]');
  await page.locator('#smart-tool-field-quantity').fill('2');await page.locator('#smart-tool-field-ratio').fill('0.5');
  await page.locator('#smart-tool-field-confirmed').selectOption('false');await page.locator('#smart-tool-field-format').selectOption('"brief"');
  for(const name of ['label','quantity','confirmed','format','details','tags'])assert.equal(await page.locator('#smart-tool-field-'+name).evaluate(el=>el.required),true);
  record('All six required fields expose native required semantics');
  await page.getByRole('button',{name:'Edit arguments as JSON',exact:true}).click();
  const args=JSON.parse(await page.locator('#smart-tool-json').inputValue());assert.deepEqual(args,{label:'Keep this draft',quantity:2,ratio:0.5,confirmed:false,format:'brief',details:{local:true},tags:['safe']});
  await page.locator('#smart-tool-json').fill(JSON.stringify({...args,extra:'keep me'}));await page.getByRole('button',{name:'Use form fields',exact:true}).click();
  await expect(page.locator('#smart-tool-json')).toBeFocused();await expect(page.locator('#smart-tool-argument-error')).toContainText('extra properties');
  await page.locator('#smart-tool-json').fill(JSON.stringify(args));await page.getByRole('button',{name:'Use form fields',exact:true}).click();await expect(label).toHaveValue('Keep this draft');record('Typed roundtrip keeps false/number/enum/object/array; unknown raw properties prevent lossy conversion');
  await tags.fill('{}');await page.getByRole('button',{name:'Run tool',exact:true}).click();await expect(tags).toBeFocused();await expect(tags).toHaveAttribute('aria-invalid','true');record('Wrong JSON shape fails beside preserved input');
  await tags.fill('["safe"]');await page.getByRole('button',{name:'Run tool',exact:true}).click();await expect(page.getByRole('button',{name:'Run tool',exact:true})).toBeDisabled();await expect(page.getByText('Running the tool…',{exact:true})).toBeVisible();
  await label.fill('Draft during pending');await page.evaluate(()=>window.toolsFixture.release());await expect(page.getByText('Tool finished',{exact:true})).toBeVisible();await expect(label).toHaveValue('Draft during pending');record('Pending is visible and cannot resubmit; completion preserves later draft');
  const review=page.getByRole('button',{name:'Review tool changes',exact:true});await review.focus();await page.keyboard.press('Enter');await expect(page.getByRole('heading',{name:'Review tool changes',exact:true})).toBeFocused();
  await page.getByRole('checkbox',{name:/Open updated live view/}).check();await page.getByRole('checkbox',{name:/I understand this replaces/}).check();await page.getByRole('button',{name:'Cancel review',exact:true}).click();await expect(review).toBeFocused();record('Review/cancel moves focus logically without approving or resetting the document');
  if(output)await mkdir(output,{recursive:true});
  for(const width of [1280,320]){
   await page.setViewportSize({width,height:900});await label.focus();
   const geometry=await page.locator('#smart-tool-form').evaluate(form=>({viewport:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth+1,fields:[...form.querySelectorAll('input,select,textarea')].map(el=>{const r=el.getBoundingClientRect();return {id:el.id,left:r.left,right:r.right,width:r.width}})}));
   assert.equal(geometry.overflow,false,JSON.stringify(geometry));assert.ok(geometry.fields.every(r=>r.left>=0&&r.right<=width+1));
   if(output)await page.screenshot({path:`${output}/component-${width}.png`,fullPage:true,mask:[page.locator('input,textarea,[contenteditable="true"]')]});record(`Fields/actions reflow at ${width} CSS px`);
  }
  await page.evaluate(()=>window.toolsFixture.setStale());await expect(page.getByRole('button',{name:'Load tool fields',exact:true})).toBeDisabled();await expect(page.getByRole('button',{name:'Run tool',exact:true})).toHaveCount(0);record('Stale catalog blocks calls and requires refresh');
 }
 assert.deepEqual(errors,[]);
}catch(error){
 if(page)console.error(JSON.stringify({error:error.message,body:(await page.locator('body').innerText()).slice(0,3000),forms:await page.locator('#smart-tool-form').count(),pageErrors:errors}));
 throw error;
}finally{
 if(output){await mkdir(output,{recursive:true});await writeFile(`${output}/component-checks.json`,JSON.stringify({checks,pageErrors:errors,scope:'Synthetic owned components only; not actual host, AT, contrast or human acceptance'},null,2))}
 await browser?.close();await vite?.close();
}
console.log(JSON.stringify({checks,pageErrors:errors}));
