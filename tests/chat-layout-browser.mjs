// Synthetic peer and source-backed styles. No provider, paid Send or live state.
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';
import {CHAT_LAYOUT_STORAGE,DEFAULT_CHAT_LAYOUT} from '../src/chat-layout.js';

const message={id:'answer',inputId:'input',role:'assistant',text:('Synthetic wide-panel reading text. ').repeat(80)};
let state={revision:1,settings:{workspace:'/fixture'},runtime:{available:true},view:{setupJourney:'done',navPinned:false},selectedWorkspaceId:'project',selectedSessionId:'existing',canvas:{id:'empty',placeholder:true,open:false,sessionId:'existing',workspaceId:'project'},canvasArtifacts:[],canvasWorkspace:{views:[]},
 workspaces:[{id:'project',name:'Fixture',path:'/fixture',available:true}],sessions:[{id:'existing',sessionKind:'root',title:'Width fixture',workspace:'/fixture',workspaceId:'project',status:'idle',historyLoaded:true,messages:[message],execution:{nodes:[],turns:[]}}]};
const initial=structuredClone(state),calls=[],shell=createShellHttpFixture(()=>state);
const frame=()=>{const value=shell.state();return {...value,client:{...value.client,historyScope:'synthetic-layout-history'}}};
let draftNumber=0;
let browser,vite;
try{
 vite=await createServer({configFile:false,cacheDir:fileURLToPath(new URL('../.vite-chat-layout',import.meta.url)),root:fileURLToPath(new URL('../',import.meta.url)),server:{host:'127.0.0.1',port:0,hmr:false}});await vite.listen();
 browser=await chromium.launch({headless:true});
 for(const setting of [{widthMode:'fixed',width:820},{widthMode:'fixed',width:1200},{widthMode:'percentage',percentage:50},{widthMode:'percentage',percentage:100},{widthMode:'full'}]){
  state=structuredClone(initial);const page=await browser.newPage({viewport:{width:3840,height:1200}});
  await page.addInitScript(installFixtureEvents);
  await page.addInitScript(({key,value})=>localStorage.setItem(key,JSON.stringify(value)),{key:CHAT_LAYOUT_STORAGE,value:{...DEFAULT_CHAT_LAYOUT,...setting,navigation:'open',canvas:'open'}});
  await page.route('**/api/**',async route=>{
   const url=new URL(route.request().url());
   const response=shell.response(route.request());
   if(url.pathname==='/api/clients/attach'){
    // Exact synthetic attach disposition required by the paired API getter;
    // this is not evidence of actual host resume/account qualification.
    const requested=route.request().postDataJSON();
    return route.fulfill({json:{...response,historyScope:'synthetic-layout-history',resumedClientId:requested.resumeClientId||null}});
   }
   if(response!==undefined)return route.fulfill({json:response});
   if(url.pathname==='/api/state')return route.fulfill({json:frame()});
   if(url.pathname==='/api/actions'&&route.request().method()==='GET')return route.fulfill({json:[]});
   if(url.pathname==='/api/actions'){
    const envelope=route.request().postDataJSON(),body=envelope.action==='shell.command'?envelope.args:envelope;calls.push(body.action);
    assert.ok(!['conversation.send','conversation.stop','call.start','call.end'].includes(body.action));
    if(body.action==='view.update')state={...state,revision:state.revision+1,view:{...state.view,...body.args.patch}};
    if(body.action==='session.draft')state={...state,revision:state.revision+1,selectedSessionId:null,attachmentDraftId:'draft-'+(++draftNumber),view:{...state.view,workSurface:'chat'},canvas:{id:'draft-empty',placeholder:true,open:false,sessionId:null,workspaceId:'project'}};
    if(body.action==='session.select')state={...state,revision:state.revision+1,selectedSessionId:body.args.id,view:{...state.view,workSurface:'chat'},canvas:{...state.canvas,open:false,placeholder:true,sessionId:body.args.id}};
    return route.fulfill({json:{accepted:true,state:frame()}});
   }
   return route.fulfill({json:{items:[],ok:true}});
  });
  await page.goto(vite.resolvedUrls.local[0]);
  const pane=page.locator('.a-conversation'),body=page.locator('[data-message-id="answer"]'),composer=page.locator('.a-composer');
  await expect(body).toBeVisible();
  for(const width of [3840,1280,900,390,320]){
   await page.setViewportSize({width,height:900});
   await expect.poll(async()=>{
    const geometry=await pane.evaluate(el=>{
     const article=el.querySelector('[data-message-id="answer"]').getBoundingClientRect(),compose=el.querySelector('.a-composer').getBoundingClientRect(),panel=el.getBoundingClientRect();
     return {message:article.width,composer:compose.width,panel:panel.width,source:Math.min(el.clientWidth,el.querySelector('.a-messages').clientWidth),overflow:el.scrollWidth>el.clientWidth+1};
    });
    const edge=geometry.source<=520?14:24,available=geometry.source-edge*2;
    const requested=setting.widthMode==='full'?available:setting.widthMode==='percentage'?available*(setting.percentage||100)/100:setting.width;
    const expected=Math.min(available,requested<480?available:requested);
    return Math.abs(geometry.message-expected)<12&&Math.abs(geometry.composer-expected)<4&&!geometry.overflow;
   }).toBe(true);
  }
  assert.equal(await page.locator('.a-layout').getAttribute('data-canvas-open'),'false','existing chat false is not an unset starting value');
  assert.equal(calls.includes('canvas.visibility'),false,'starting defaults never open an existing selected chat');
  if(setting.widthMode==='full'){
   await page.setViewportSize({width:1920,height:1000});
   // Actual bundled sidebar selection traverses shell.command, not a direct
   // test-only session.select path. Its original envelope reaches the fixture.
   const other={...initial.sessions[0],id:'other',title:'Other width fixture'};
   state={...state,revision:state.revision+1,sessions:[...state.sessions,other]};
   await page.evaluate(value=>window.emitState(value),frame());
   await page.locator('#navigation-toggle').click();
   await page.getByRole('button',{name:'Close navigation',exact:true}).click();
   // A projected switch to B models its already-open host view without a
   // synthetic click overwriting A's accepted manual false.
   state={...state,revision:state.revision+1,selectedSessionId:'other',view:{...state.view,navPinned:true}};
   await page.evaluate(value=>window.emitState(value),frame());
   await page.reload();
   await expect(page.locator('#navigation-toggle')).toHaveAttribute('aria-expanded','true');
   await page.locator('[data-action="session.select"]').filter({hasText:'Width fixture'}).first().click();
   await expect(page.locator('#navigation-toggle')).toHaveAttribute('aria-expanded','false');
   await page.locator('#navigation-toggle').click();
   await page.locator('.a-sidebar-new').click();
   await expect(page.locator('#navigation-toggle')).toHaveAttribute('aria-expanded','true');
   await page.evaluate(({key,value})=>{
    localStorage.setItem(key,JSON.stringify(value));window.dispatchEvent(new StorageEvent('storage',{key}));
   },{key:CHAT_LAYOUT_STORAGE,value:{...DEFAULT_CHAT_LAYOUT,widthMode:'full',navigation:'closed',canvas:'open'}});
   // Changing a starting preference does not close the current draft.
   await expect(page.locator('#navigation-toggle')).toHaveAttribute('aria-expanded','true');
   await page.locator('.a-sidebar-new').click();
   await expect(page.locator('#navigation-toggle')).toHaveAttribute('aria-expanded','false');
   assert.equal(await page.locator('.a-layout').getAttribute('data-canvas-open'),'false','drafts cannot auto-open Canvas');
   await page.reload();
   await expect(page.locator('#navigation-toggle')).toHaveAttribute('aria-expanded','false');
  }
  await page.close();
 }
 console.log('PASS synthetic chat width: fixed820/1200,50/100percent/full at3840/1280/900/390/320; composer alignment and no existing-chat default reopen. Not native host/AT acceptance.');
}finally{await browser?.close();await vite?.close()}