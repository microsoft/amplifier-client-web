// Shared browser harness for the adapted scope/control journeys. Synthetic peer
// only; no personal devices, provider, permission grants or Reach URL navigation.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
export async function computersMaintenance(mode){
 const out=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/computers-maintenance-'+mode;
 await mkdir(out,{recursive:true});
 const calls=[],errors=[],checks=[],held=[];
 const device={id:'device',name:'Fixture computer',state:'ready',accessMode:'browser-only',canManage:true};
 let listFailure=false,selectFailure='',holdList=false,holdManage=false;
 const projection=sid=>({sessionId:sid,devices:[{...device,name:sid?'Computer '+sid:'No-chat computer'}],selected:null,activity:{state:'idle'}});
 const vite=await createServer({configFile:false,root:process.cwd(),server:{host:'127.0.0.1',port:0,hmr:false},plugins:[{name:'computer-maintenance',configureServer(server){server.middlewares.use(async(req,res,next)=>{
  if(req.url==='/'){res.setHeader('content-type','text/html');res.end('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/tests/computers-maintenance-fixture.jsx"></script></html>');return}
  if(req.url!=='/fixture/actions')return next();
  let raw='';for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw);calls.push(body);
  const finish=value=>{res.setHeader('content-type','application/json');res.end(JSON.stringify(value))};
  const {action,args}=body;
  if(action==='computers.list'){
   const value=listFailure?{accepted:false,error:'Synthetic list unavailable'}:{accepted:true,result:projection(args.sessionId||null)};
   if(holdList)held.push(()=>finish(value));else finish(value);return;
  }
  if(action==='computers.manage'){
   const value={accepted:true,result:{kind:'reach-manage',url:'https://reach.invalid/settings',reason:'Manage access in Amplifier Reach.'}};
   if(holdManage)held.push(()=>finish(value));else finish(value);return;
  }
  if(action==='computers.select'){finish({accepted:false,error:'Synthetic '+selectFailure});return}
  finish({accepted:false,error:'Forbidden fixture action '+action});errors.push('Unexpected '+action);
 })}}]});
 let browser;
 try{
  await vite.listen();browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined});
  for(const width of [1440,390]){
   const page=await browser.newPage({viewport:{width,height:1000}});page.on('pageerror',e=>errors.push(e.message));
   const origin=new URL(vite.resolvedUrls.local[0]).origin;
   await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():(errors.push('External request'),route.abort()));
   await page.goto(origin);await expect(page.getByRole('heading',{name:'Computer explicit-chat',exact:true})).toBeVisible();
   const binding=async value=>{await page.evaluate(value=>window.fixtureBinding(value),value);await expect(page.locator('[data-binding]')).toHaveAttribute('data-binding',JSON.stringify(value))};
   const draft=page.getByLabel('Message',{exact:true});await draft.fill('Private unsent draft '+width);
   if(mode==='scope'){
    for(const [selected,explicit,sid] of [['selected-chat','explicit-chat','explicit-chat'],['fallback-chat',null,'fallback-chat'],[null,null,null]]){
     await binding({selected,explicit});await expect(page.getByRole('heading',{name:sid?'Computer '+sid:'No-chat computer',exact:true})).toBeVisible();
     const before=calls.length;await page.getByRole('button',{name:'Manage in Amplifier Reach'}).press('Enter');
     await expect(page.getByRole('link',{name:'Open Amplifier Reach'})).toHaveAttribute('href','https://reach.invalid/settings');
     assert.deepEqual(calls.slice(before).find(c=>c.action==='computers.manage').args,{...(sid?{sessionId:sid}:{}),deviceId:'device',section:'settings'});
     await expect(page.getByRole('combobox')).toHaveCount(0);checks.push(`scope:${sid}:${width}`);
    }
    holdList=true;await binding({selected:'old-held',explicit:null});await expect.poll(()=>held.length).toBe(1);
    holdList=false;await binding({selected:'new-chat',explicit:null});await expect(page.getByRole('heading',{name:'Computer new-chat',exact:true})).toBeVisible();
    for(const release of held.splice(0))release();await expect(page.getByRole('heading',{name:'Computer old-held',exact:true})).toHaveCount(0);
    holdManage=true;await page.getByRole('button',{name:'Manage in Amplifier Reach'}).click();await expect.poll(()=>held.length).toBe(1);
    await binding({selected:null,explicit:null});await expect(page.getByRole('heading',{name:'No-chat computer'})).toBeVisible();
    holdManage=false;for(const release of held.splice(0))release();await expect(page.getByRole('link',{name:'Open Amplifier Reach'})).toHaveCount(0);checks.push(`late-list-and-handoff:${width}`);
   }else{
    for(const reason of ['blocked','denied','unknown','HTTP failure']){
     selectFailure=reason;await page.locator('.a-computer-picker').press('Enter');const dialog=page.getByRole('dialog');await expect(dialog).toBeVisible();
     const before=calls.length;await dialog.getByRole('button',{name:'Computer explicit-chat Ready · Browser only',exact:true}).press('Enter');
     await expect(dialog.getByRole('alert')).toHaveText('Synthetic '+reason);
     assert.equal(calls.slice(before).filter(c=>c.action==='computers.select').length,1);
     await expect(dialog).toBeVisible();await expect(draft).toHaveValue('Private unsent draft '+width);
     await page.keyboard.press('Escape');await expect(page.locator('.a-computer-picker')).toBeFocused();checks.push(`selection-feedback:${reason}:${width}`);
    }
    listFailure=true;await binding({selected:'error-chat',explicit:null});await expect(page.getByRole('alert')).toHaveText('Synthetic list unavailable');
    listFailure=false;await page.getByRole('button',{name:'Refresh computer status'}).press('Enter');await expect(page.getByRole('heading',{name:'Computer error-chat'})).toBeVisible();checks.push(`list-error-recovery:${width}`);
    await page.emulateMedia({forcedColors:'active',reducedMotion:'reduce'});
    await page.locator('.a-computer-picker').focus();await page.keyboard.press('Tab');await expect(page.locator('#next-focus')).toBeFocused();await page.keyboard.press('Shift+Tab');await expect(page.locator('.a-computer-picker')).toBeFocused();
    const focus=await page.locator('.a-computer-picker').evaluate(n=>{const s=getComputedStyle(n),r=n.getBoundingClientRect();return {visible:n.matches(':focus-visible'),style:s.outlineStyle,width:parseFloat(s.outlineWidth),left:r.left,right:r.right}});
    assert.ok(focus.visible&&focus.style!=='none'&&focus.width>0&&focus.left>=0&&focus.right<=width);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));checks.push(`keyboard-media-reflow:${width}`);
   }
   await expect(draft).toHaveValue('Private unsent draft '+width);await page.close();
  }
  assert.deepEqual(errors,[]);
 }finally{for(const release of held.splice(0))release();await browser?.close();await vite.close();await writeFile(out+'/report.json',JSON.stringify({mode,checks,calls,errors,scope:'Production component DOM and synthetic current Computers receipts; no real host/device/AT/pixels'},null,2));}
 console.log(JSON.stringify({mode,passed:checks.length,errors}));
}
