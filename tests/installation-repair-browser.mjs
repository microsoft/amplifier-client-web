import './composer-test-helpers.mjs';
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';
import {openSettingsPage} from './browser-settings.mjs';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

// Real browser, synthetic authenticated host state. No installation/model action.
const state={revision:1,settings:{workspace:'/fixture'},runtime:{available:true},view:{navPinned:true},sessions:[{id:'chat',title:'Repair fixture',sessionKind:'root',workspace:'/fixture',workspaceId:'project',status:'idle',historyManaged:true,historyLoaded:true,messages:[],workers:[]}],workspaces:[{id:'project',name:'Fixture',path:'/fixture',available:true}],selectedSessionId:'chat',selectedWorkspaceId:'project',setup:{providers:[{id:'fixture',module:'provider-fixture',config:{default_model:'fixture-model'}}],providersLoadedAt:1,providersWorkspace:'/fixture'},canvas:{open:false},maintenance:{}};
const shell=createShellHttpFixture(()=>state),calls=[],pageErrors=[],routeErrors=[],checkpoints=[];
const evidence=process.env.AMPLIFIER_TEST_ARTIFACTS;
let vite,browser,page,passed=false,failure=null,mode='available',reads=0;
async function capture(name){if(evidence){await mkdir(evidence,{recursive:true});await page.screenshot({path:evidence+'/'+name+'.png',animations:'disabled'})}}
try{
 vite=await createServer({configFile:false,root:fileURLToPath(new URL('../',import.meta.url)),cacheDir:fileURLToPath(new URL('../output/.vite-installation-repair-fixture',import.meta.url)),server:{host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{include:['react','react-dom/client','react/jsx-dev-runtime']}});
 await vite.listen();browser=await chromium.launch({headless:true,args:process.env.CHROMIUM_SINGLE_PROCESS==='1'?['--single-process','--no-zygote']:[]});
 page=await browser.newPage({viewport:{width:1280,height:1000}});page.on('pageerror',error=>pageErrors.push(error.message));
 await page.addInitScript(installFixtureEvents);
 await page.route('**/api/**',async route=>{
  try{
   const request=route.request(),path=new URL(request.url()).pathname,response=shell.response(request);
   if(response!==undefined)return await route.fulfill({json:response});
   if(path==='/api/state')return await route.fulfill({json:shell.state()});
   if(path==='/api/actions'&&request.method()==='GET')return await route.fulfill({json:[]});
   if(path!=='/api/actions')return await route.fulfill({json:{ok:true}});
   const body=request.postDataJSON();calls.push(body);
   assert.ok(['view.update','maintenance.repairInfo','theme.list','computers.list','shell.report','modules.diagnostics','providers.decisionModels','providers.list','routing.list'].includes(body.action),'No repair, reset or update mutation');
   if(body.action==='view.update')state.view={...state.view,...body.args.patch};
   if(body.action==='maintenance.repairInfo'){
    reads++;assert.deepEqual(body.args,{});
    if(mode==='offline')return await route.abort('failed');
    state.maintenance.repairInfo={schemaVersion:1,hostInstanceId:shell.state().client.hostInstanceId,
     commandId:body.id,hostLabel:'Office Ubuntu',platform:'linux',status:mode,
     message:mode==='unfinished'?'Reopen the same installer to check the unfinished setup.':'Run the installer on Office Ubuntu.',
     ...(mode==='available'?{command:"'/opt/Amplifier Python/bin/python' -B -I -m amplifier_web.cli --data-dir '/home/person/Amplifier data' repair"}:{}),
    };
   }
   state.revision++;await route.fulfill({json:{accepted:true,state:shell.state()}});
  }catch(error){routeErrors.push(String(error.stack||error));await route.abort('failed')}
 });
 await page.goto(vite.resolvedUrls.local[0]);await page.getByRole('textbox',{name:'Message Amplifier'}).waitFor();
 await openSettingsPage(page,'repair',{activate:(_label,control,options)=>control.click(options)});
 const repair=page.locator('[data-part="installation-repair"]');
 await expect(repair).toContainText('Office Ubuntu');assert.equal(reads,1);
 await expect(repair.getByRole('link',{name:'Open repair guide'})).toHaveAttribute('href','https://github.com/microsoft/amplifier-unified/blob/main/docs/RESET.md');
 await expect(page.getByRole('button',{name:'Repair runtime',exact:true})).toHaveCount(0);
 await repair.getByText('For a terminal or remote server',{exact:true}).click();
 await expect(repair.locator('pre')).toContainText('--data-dir');
 await capture('repair-host-desktop');checkpoints.push('Exact host guidance, optional command, no effect action');
 await page.setViewportSize({width:390,height:844});await repair.scrollIntoViewIfNeeded();
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Mobile repair page must fit');
 await capture('repair-host-mobile');
 mode='unfinished';await repair.getByRole('button',{name:'Check again'}).click();
 await expect(repair).toContainText('unfinished setup');await expect(repair.locator('pre')).toHaveCount(0);
 const before=reads;await page.reload();await expect(repair).toContainText('unfinished setup');assert.equal(reads,before+1);
 checkpoints.push('Unfinished setup has no command; reload performs only a read');
 mode='offline';await repair.getByRole('button',{name:'Check again'}).click();
 await expect(repair.getByRole('alert')).toContainText('Nothing was repaired');
 await expect(repair.getByRole('link',{name:'Open repair guide'})).toBeVisible();
 assert.deepEqual(pageErrors,[]);assert.deepEqual(routeErrors,[]);passed=true;
 console.log('PASS Repair browser host identity/guidance/mobile/unfinished/read failure. No installation, restart, model or mutation.');
}catch(error){failure=String(error.stack||error);console.error(failure);process.exitCode=1;try{await capture('repair-browser-failure')}catch{}}
finally{
 if(evidence){await mkdir(evidence,{recursive:true});await writeFile(evidence+'/receipt.json',JSON.stringify({passed,failure,scope:'browser UI with synthetic authenticated read projection; no installation or replacement',checkpoints,reads,calls,pageErrors,routeErrors},null,2)+'\n')}
 await browser?.close();await vite?.close();
}
