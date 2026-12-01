// Keyboard regression on the full client, with an inert shell and no device or runtime.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,expect} from '@playwright/test';
import {createServer} from 'vite';
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';
import {readComposerDraft} from './composer-test-helpers.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const output=resolve(process.env.AMPLIFIER_TEST_ARTIFACTS||'output/computer-panel-focus');
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'}).trim();
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const report={revision:git('rev-parse','HEAD'),trackedDiff:git('diff','HEAD','--name-only'),
  sourceHashes:{},cases:[],unexpected:[],errors:[]};
for(const name of ['src/main.jsx','src/work-shell.jsx','src/ui-use.jsx','tests/computer-panel-focus-browser.mjs','package-lock.json','build-inputs.lock.json']){
  report.sourceHashes[name]=sha(await readFile(resolve(root,name)));
}
await mkdir(output,{recursive:true});
const chat=id=>({id,title:`Fixture ${id}`,sessionKind:'root',workspace:'/fixture',workspaceId:'fixture',
  status:'idle',historyManaged:true,historyLoaded:true,messages:[]});
const draft='Synthetic unsent Computer access draft Ω';
const noopActions=new Set(['appearance.client.report','theme.list','shell.report','attention.read',
  'providers.list','configuration.defaults','routing.list','modules.diagnostics','providers.decisionModels']);
let vite,browser;
try{
  const devSocket='/__fixture_vite_hmr';
  vite=await createServer({root,configFile:false,server:{host:'127.0.0.1',port:0,hmr:{path:devSocket}}});
  await vite.listen();
  const origin=new URL(vite.resolvedUrls.local[0]).origin;
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
  browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,
    args:['--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--disable-background-networking','--disable-extensions']});
  report.chromium=browser.version();
  for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
    let state={revision:1,settings:{workspace:'/fixture'},runtime:{available:true},
      view:{mode:'chat',workSurface:'chat',setupJourney:'done',navPinned:false,panel:null,draft},
      sessions:[chat('chat-a'),chat('chat-b')],selectedSessionId:'chat-a',selectedWorkspaceId:'fixture',
      workspaces:[{id:'fixture',name:'Synthetic workspace',path:'/fixture',available:true}],
      setup:{providers:[{id:'inert',module:'provider-fixture',config:{default_model:'inert'}}],
        providersLoadedAt:1,providersWorkspace:'/fixture'},canvas:{open:false}};
    const shell=createShellHttpFixture(()=>state),scopes=[],panels=[];
    const context=await browser.newContext({viewport,serviceWorkers:'block',acceptDownloads:false});
    const page=await context.newPage();
    page.on('pageerror',error=>report.errors.push(error.message));
    const refuse=(route,reason)=>{report.unexpected.push(reason);return route.abort()};
    await context.routeWebSocket('**/*',socket=>{
      const url=new URL(socket.url());
      if(url.origin===origin.replace('http:','ws:')&&url.pathname===devSocket){
        socket.connectToServer();return;
      }
      report.unexpected.push(`unexpected websocket: ${url.pathname}`);
      socket.close();
    });
    await context.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url()),path=url.pathname,method=req.method();
      if(url.origin!==origin)return refuse(route,'off-loopback request');
      if(!path.startsWith('/api/'))return method==='GET'?route.continue():refuse(route,`${method} ${path}`);
      const json=value=>route.fulfill({json:value});
      const adapted=shell.response(req);
      if(adapted!==undefined)return json(adapted);
      if(method==='GET'&&path==='/api/state')return json(shell.state());
      if(method==='GET'&&path==='/api/actions')return json([]);
      if(method==='GET'&&path==='/api/outputs/media')return json({items:[],overflow:false,mediaRevision:0});
      if(method==='POST'&&path==='/api/view')return json({accepted:true});
      if(method==='GET'&&path==='/api/ui-use/v1/state'){
        const sessionId=url.searchParams.get('sessionId');scopes.push(sessionId);
        return json({sessionId,preferences:{target:'managed',selection:'standard'},target:'managed',
          targets:[{id:'managed',label:'Amplifier browser',ready:false}],computer:{detail:'Inert fixture.'}});
      }
      if(method==='POST'&&path==='/api/actions'){
        const body=req.postDataJSON(),command=body.action==='shell.command'?body.args:body;
        if(noopActions.has(command.action))return json({accepted:true,result:{items:[]}});
        const patch=command.args?.patch;
        if(command.action==='view.update'&&[null,'chat-advanced','chat-computer'].includes(patch?.panel)&&
            Object.keys(patch).every(key=>key==='panel'||key==='toolbarMenuOpen'&&patch[key]===false)){
          panels.push(patch.panel);
          state={...state,revision:state.revision+1,view:{...state.view,...patch}};
          return json({accepted:true,state:shell.state(),effects:[]});
        }
        return refuse(route,command.action);
      }
      return refuse(route,`${method} ${path}`);
    });
    await page.addInitScript(installFixtureEvents);
    const button=(name,owner=page)=>owner.getByRole('button',{name,exact:true});
    const shortcut=button('Browser & computer'),chatMenu=button('Chat');
    const composer=page.getByRole('textbox',{name:'Message Amplifier'});
    const dialog=page.getByRole('dialog',{name:'Computer access',exact:true});
    const close=button('Close panel',dialog);
    const settle=()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    const focus=()=>page.evaluate(()=>{
      const e=document.activeElement,r=e.getBoundingClientRect(),style=getComputedStyle(e);
      return {tag:e.tagName,label:e.getAttribute('aria-label'),visible:e.matches(':focus-visible'),
        outline:style.outlineStyle,width:style.outlineWidth,
        hit:e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};
    });
    const tabTo=async target=>{
      for(let i=0;i<70;i++){
        if(await target.evaluate(e=>e===document.activeElement))return;
        await page.keyboard.press('Tab');
      }
      assert.fail('Native Tab did not reach '+target);
    };
    const open=async()=>{
      await tabTo(shortcut);
      await page.keyboard.press('Enter');
      await expect(dialog).toBeVisible();
      await expect(close).toBeFocused();
      await expect(dialog.getByText(/Browser unavailable/)).toBeVisible();
      assert.equal(scopes.at(-1),state.selectedSessionId);
    };
    const dismissed=async()=>{
      await expect(dialog).toHaveCount(0);
      await settle();
    };
    const assertDraft=async()=>{
      assert.equal((await page.evaluate(()=>window.amplifier.getState().selectedSessionId)),'chat-a');
      assert.equal(await readComposerDraft(composer),draft);
      assert.equal(state.view.draft,draft);
    };
    const emit=async changes=>{
      state={...state,...changes,revision:state.revision+1};
      await page.evaluate(frame=>window.emitFixtureState(frame),shell.state());
      await page.waitForFunction(revision=>window.amplifier.getState().revision>=revision,state.revision);
    };
    async function check(name,test){
      const row={viewport,name};report.cases.push(row);
      try{await test(row);row.passed=true}catch(error){row.passed=false;row.error=error.message}
    }
    try{
      await page.goto(origin);
      await expect(shortcut).toBeVisible();
      await assertDraft();
      for(const key of ['Enter','Escape']){
        await check(`direct close by ${key}`,async row=>{
          await tabTo(shortcut);
          const opener=await shortcut.elementHandle();
          const prior=panels.length;
          await open();
          await page.keyboard.press(key);
          await dismissed();
          row.afterClose=await focus();
          row.exactOpener=await opener.evaluate(e=>e===document.activeElement);
          await page.keyboard.press('Tab');
          row.afterTab=await focus();
          await expect.poll(()=>panels.slice(prior)).toEqual(['chat-computer',null]);
          await assertDraft();
          assert.ok(row.exactOpener,'Close did not restore the original shortcut');
          assert.ok(row.afterClose.visible&&row.afterClose.hit&&row.afterClose.outline!=='none'&&parseFloat(row.afterClose.width)>0,
            'Restored shortcut did not have a visible keyboard focus outline');
          assert.equal(row.afterTab.label,'Chat');
        });
      }
      await check('canonical Advanced and Back',async row=>{
        const prior=panels.length;
        await tabTo(chatMenu);
        await page.keyboard.press('Enter');
        await tabTo(button('Advanced'));
        await page.keyboard.press('Enter');
        const advanced=page.getByRole('dialog',{name:'Advanced',exact:true});
        await tabTo(advanced.getByRole('button',{name:/^Computer access/}));
        await page.keyboard.press('Enter');
        await expect(dialog).toBeVisible();
        await tabTo(button('Back to Advanced',dialog));
        await page.keyboard.press('Enter');
        await expect(button('Close panel',advanced)).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(advanced).toHaveCount(0);
        await expect.poll(()=>panels.slice(prior)).toEqual(['chat-advanced','chat-computer','chat-advanced',null]);
        row.panels=panels.slice(prior);
        await assertDraft();
      });
      await check('missing opener falls back to Chat',async row=>{
        await open();
        await emit({sessions:[{...chat('chat-a'),externalAgent:{id:'inert'}},chat('chat-b')]});
        await expect(dialog.getByText('manages its model, tools and execution.')).toBeVisible();
        await page.keyboard.press('Escape');
        await dismissed();
        row.afterClose=await focus();
        await expect(shortcut).toHaveCount(0);
        await expect(chatMenu).toBeFocused();
        assert.ok(row.afterClose.visible&&row.afterClose.hit);
      });
      await emit({sessions:[chat('chat-a'),chat('chat-b')]});
      await expect(shortcut).toBeVisible();
      await check('do not steal newer focus',async row=>{
        await open();
        // Model another client surface taking focus, without issuing a host action.
        await page.evaluate(()=>{
          const button=document.createElement('button');button.id='fixture-new-focus';
          button.textContent='Fixture newer focus';document.body.append(button);button.focus();
        });
        await emit({view:{...state.view,panel:null}});
        await dismissed();
        row.afterClose=await focus();
        await expect(page.locator('#fixture-new-focus')).toBeFocused();
        await page.locator('#fixture-new-focus').evaluate(e=>e.remove());
        await assertDraft();
      });
      assert.deepEqual([...new Set(scopes)],['chat-a']);
      await check('do not return focus across chats',async row=>{
        await open();
        await emit({selectedSessionId:'chat-b',view:{...state.view,panel:null,draft:'Synthetic other chat draft'}});
        await dismissed();
        await expect(page.getByRole('heading',{name:'Fixture chat-b'})).toBeVisible();
        row.afterClose=await focus();
        await expect(shortcut).not.toBeFocused();
        await expect(chatMenu).not.toBeFocused();
        assert.equal(state.view.draft,'Synthetic other chat draft');
      });
    }finally{
      await context.close();
      report.contextsClosed=(report.contextsClosed||0)+1;
    }
  }
}catch(error){
  report.errors.push(error.message);
}finally{
  if(browser){await browser.close();report.browserClosed=!browser.isConnected()}
  if(vite){const listener=vite.httpServer;await vite.close();report.listenerClosed=!listener.listening}
  await writeFile(resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n');
}
for(const row of report.cases)console.log(row.viewport.width,row.name,row.passed?'PASS':`FAIL: ${row.error}`);
if(report.errors.length||report.unexpected.length)console.error({errors:report.errors,unexpected:report.unexpected});
assert.ok(report.cases.length===12&&report.cases.every(row=>row.passed)&&
  report.errors.length===0&&report.unexpected.length===0&&report.listenerClosed&&report.browserClosed);