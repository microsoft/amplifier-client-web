// Unchanged full client over a refusing synthetic HTTP peer; no external agent.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';
const out=process.env.AMPLIFIER_TEST_ARTIFACTS||'output/u10-external-input';
await mkdir(out,{recursive:true});
const results=[],calls=[],errors=[];let vite,browser;
try{
 vite=await createServer({configFile:false,root:fileURLToPath(new URL('../',import.meta.url)),resolve:{preserveSymlinks:true},
  server:{host:'127.0.0.1',port:0,hmr:false}});
 await vite.listen();
 browser=await chromium.launch({headless:true,executablePath:'/usr/bin/chromium',
  args:['--single-process','--no-zygote','--no-sandbox','--disable-dev-shm-usage']});
 const context=await browser.newContext();
 for(const width of (process.env.U10_WIDTHS||'1440,390').split(',').map(Number))for(const kind of (process.env.U10_EXTERNAL_KIND||'attachments,quotation').split(',')){
  const owner='inert-external-'+kind,attachments=kind==='attachments'?[{id:'a'.repeat(32),name:'synthetic.txt',mime:'text/plain',size:12}]:[];
  const session={id:owner,title:'Inert external conversation',workspace:'/synthetic/external',workspaceId:'workspace',status:'idle',
   sessionKind:'root',historyLoaded:true,messages:[],workers:[],draftAttachments:attachments,
   externalAgent:{id:'external-fixture',label:'Inert text-only fixture'}};
  let state={revision:1,settings:{workspace:session.workspace},runtime:{available:true},
   view:{workSurface:'chat',navExpanded:false,navPinned:false,draft:'',
    ...(kind==='quotation'?{messageReply:{id:'reply',sessionId:owner,messageId:'original',text:'Saved synthetic quote'}}:{})},
   sessions:[session],selectedSessionId:owner,selectedWorkspaceId:'workspace',
   workspaces:[{id:'workspace',name:'External fixture',path:session.workspace,available:true}],canvas:{open:false}};
  const shell=createShellHttpFixture(()=>state);
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));page.setDefaultTimeout(10000);
  await page.setViewportSize({width,height:1000});
  await page.addInitScript(installFixtureEvents);
  await page.route('**/api/**',async route=>{
   const req=route.request(),path=new URL(req.url()).pathname,adapted=shell.response(req);
   if(adapted!==undefined)return route.fulfill({json:adapted});
   if(path==='/api/state')return route.fulfill({json:shell.state()});
   if(path==='/api/actions'&&req.method()==='GET')return route.fulfill({json:[]});
   if(path==='/api/actions'){
    const body=req.postDataJSON();calls.push({kind,width,action:body.action,args:body.args});
    if(body.action==='view.update'){state={...state,revision:state.revision+1,view:{...state.view,...body.args.patch}};return route.fulfill({json:{accepted:true,state:shell.state()}})}
    if(['conversation.send','attachment.add','worker.spawn'].includes(body.action))return route.fulfill({status:403,json:{accepted:false,error:'Inert peer refuses work'}});
    return route.fulfill({json:{accepted:true,result:{items:[]},state:shell.state()}});
   }
   return route.fulfill({json:{items:[]}});
  });
  const row={id:'U10.external.unsupported-'+kind+'::'+width,width,kind,tier:'UNCHANGED FULL CLIENT / REFUSING SYNTHETIC PEER'};
  try{
   await page.goto(vite.resolvedUrls.local[0]);await expect(page.locator('#amp-one')).toBeVisible({timeout:30000});
   await expect(page.getByRole('button',{name:'Add attachments',exact:true})).toHaveCount(0);
   const composer=page.getByRole('textbox',{name:'Message Amplifier',exact:true});await composer.fill('Do not send unsupported input');
   await page.getByRole('button',{name:'Send message',exact:true}).click();
   await expect(page.getByText('This agent currently accepts text messages. Remove attachments or quotations before sending.',{exact:true})).toBeVisible();
   assert.equal(calls.filter(c=>c.kind===kind&&c.width===width&&c.action==='conversation.send').length,0);
   await expect(composer).toContainText('Do not send unsupported input');row.status='PASS';
  }catch(error){row.status='FAIL';row.error=error.message;row.body=(await page.locator('body').innerText()).slice(0,5000)}
  row.screenshot=kind+'-'+width+'.png';await page.screenshot({path:out+'/'+row.screenshot,mask:[page.locator('input,textarea,[contenteditable],[data-private]')],animations:'disabled'});
  results.push(row);await writeFile(out+'/report.json',JSON.stringify({cases:results,calls,errors},null,2)+'\n');await page.close();
 }
 const summary={cases:results.length,pass:results.filter(r=>r.status==='PASS').length,fail:results.filter(r=>r.status==='FAIL').length,pageErrors:errors.length};
 await writeFile(out+'/report.json',JSON.stringify({summary,cases:results,calls,errors},null,2)+'\n');
 console.log(JSON.stringify({...summary,firstFailure:results.find(r=>r.status==='FAIL')?.error}));
 assert.equal(summary.fail,0);assert.deepEqual(errors,[]);
}finally{await browser?.close();await vite?.close()}