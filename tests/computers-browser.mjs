// Real browser events and HTTP roundtrips with an explicitly synthetic host.
import assert from 'node:assert/strict';
import {chromium,expect} from '@playwright/test';
import {createServer} from 'vite';
import {mkdir,writeFile} from 'node:fs/promises';
const output=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/amplifier-computers-browser';
const target={kind:'browser',id:'opaque-profile:tab-42',document_id:'unsaved-doc',profile:'opaque-profile',title:'Draft form'};
const device={id:'mac',name:'Office Mac',state:'ready',accessMode:'browser-only',canManage:true};
let projection={sessionId:'a',devices:[device],selected:null,activity:{state:'idle'}},previewRelease=null,holdPreview=false,connectReady=false;
const calls=[],errors=[],checks=[];
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/a9sAAAAASUVORK5CYII=';
const vite=await createServer({configFile:false,root:process.cwd(),server:{host:'127.0.0.1',port:0,hmr:false},plugins:[{name:'computers-fixture',configureServer(server){server.middlewares.use(async(req,res,next)=>{
 if(req.url==='/computers-fixture'){res.setHeader('content-type','text/html');res.end('<div id="root"></div><script type="module" src="/tests/computers-fixture.jsx"></script>');return}
 if(req.url!=='/fixture/actions')return next();
 let raw='';for await(const chunk of req)raw+=chunk;const {action,args}=JSON.parse(raw);calls.push({action,args});let result;
 if(action==='computers.list')result=projection;
 else if(action==='computers.targets')result={deviceId:'mac',targets:[{target,label:'Draft form',kind:'browser'}]};
 else if(action==='computers.select'){projection={...projection,selected:{deviceId:args.deviceId,...(args.target?{target:args.target}:{})}};result=projection}
 else if(action==='computers.preview'){if(holdPreview)await new Promise(resolve=>previewRelease=resolve);result={deviceId:'mac',target,image:{mimeType:'image/png',data:png},capturedAt:1}}
 else if(action==='computers.interrupt'){projection={...projection,activity:{state:'interrupted',summary:'Interrupted',canInterrupt:false}};result={state:'interrupted'}}
 else if(action==='computers.connect')result=connectReady?{ready:true}:{kind:'reach-setup',ready:false,url:'https://setup.example.test/once',reason:'Finish connecting in Amplifier Reach.'};
 else if(action==='computers.manage')result={kind:'reach-manage',url:'https://setup.example.test/settings',expires_in:60,section:'settings'};
 else throw Error('Unexpected fixture action '+action);
 res.setHeader('content-type','application/json');res.end(JSON.stringify({accepted:true,result}));
 })}}]});
let browser;
try{
 await mkdir(output,{recursive:true});await vite.listen();
 browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{})});
 const page=await browser.newPage({viewport:{width:1000,height:800}});page.on('pageerror',e=>errors.push(e.message));
 await page.goto(new URL('/computers-fixture',vite.resolvedUrls.local[0]).href);
 await page.getByLabel('Message',{exact:true}).fill('Keep this unsent draft');
 const picker=page.locator('.a-computer-picker');await picker.click();await expect(page.getByRole('dialog')).toBeVisible();
 await page.getByRole('button',{name:'Office Mac Ready · Browser only',exact:true}).click();
 await expect(page.getByRole('dialog')).toHaveCount(0);await expect(picker).toContainText('Office Mac');
 assert.deepEqual(calls.find(c=>c.action==='computers.select').args,{sessionId:'a',deviceId:'mac'});assert.equal(calls.some(c=>c.action==='computers.targets'),false);checks.push('device selection without window or capture');
 await picker.click();await page.getByRole('button',{name:'Choose a window or tab'}).click();await page.getByRole('button',{name:'Draft form browser',exact:true}).click();
 await expect(picker).toContainText('Draft form');assert.deepEqual(calls.filter(c=>c.action==='computers.select').at(-1).args.target,target);checks.push('optional exact target identity');
 await page.getByRole('button',{name:'View',exact:true}).click();const image=page.getByRole('img',{name:'Snapshot of the selected window or browser'});await expect(image).toBeVisible();await expect.poll(()=>image.evaluate(n=>n.complete&&n.naturalWidth>0)).toBe(true);
 await page.getByRole('button',{name:'Close view',exact:true}).click();await expect(image).toHaveCount(0);checks.push('explicit decoded snapshot and collapsed preview');
 projection={...projection,activity:{state:'working',summary:'Working in Draft form',canInterrupt:true}};await page.evaluate(value=>window.setComputerFixture(value),projection);holdPreview=true;
 await page.getByRole('button',{name:'View',exact:true}).click();await expect.poll(()=>!!previewRelease).toBe(true);await page.getByRole('button',{name:'Interrupt',exact:true}).click();await expect(page.getByRole('status').filter({hasText:'Interrupted'})).toBeVisible();previewRelease();holdPreview=false;checks.push('Interrupt remains available during pending preview');
 await picker.click();await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).toHaveCount(0);await expect(picker).toBeFocused();checks.push('dialog Escape returns focus');
 await picker.click();await page.getByRole('button',{name:'Share screen — view only'}).click();assert.equal(await page.evaluate(()=>window.fixtureSharedWithActivation),true);checks.push('view-only sharing retains browser user activation');
 await page.getByRole('button',{name:'Settings',exact:true}).click();await page.getByRole('button',{name:'Connect a computer',exact:true}).click();await page.getByRole('button',{name:'Connect with Amplifier Reach'}).click();await expect(page.getByRole('link',{name:'Open Amplifier Reach'})).toHaveAttribute('href','https://setup.example.test/once');checks.push('setup uses existing Reach handoff');
 await page.getByRole('button',{name:'Close computer chooser'}).click();await page.getByRole('button',{name:'Manage in Amplifier Reach'}).click();await expect(page.getByRole('link',{name:'Open Amplifier Reach'})).toHaveAttribute('href','https://setup.example.test/settings');
 projection={...projection,devices:[{...device,state:'offline'}]};await page.evaluate(value=>window.setComputerFixture(value),projection);await expect(page.getByRole('status').filter({hasText:'Office Mac is disconnected'})).toBeVisible();assert.equal(await page.getByRole('button',{name:/Resume/}).count(),0);checks.push('offline recovery without permanent pause');
 await expect(page.getByLabel('Message',{exact:true})).toHaveValue('Keep this unsent draft');checks.push('draft preserved across setup and activity');
 await page.setViewportSize({width:390,height:844});await picker.click();await expect(page.getByRole('dialog')).toBeVisible();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:output+'/mobile.png'});checks.push('narrow viewport fits');
 assert.deepEqual(errors,[]);await writeFile(output+'/report.json',JSON.stringify({scope:'Synthetic host, real production components/browser events/HTTP; no installed helper or physical device claim',checks,calls,errors},null,2));console.log(JSON.stringify({output,passed:checks.length}));
}finally{previewRelease?.();await browser?.close();await vite.close()}
