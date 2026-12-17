import {createServer} from 'vite';
import {composerOptionsPanel,showComposerOption} from './composer-options-helpers.mjs';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,mkdtemp} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';
const full=Array.from({length:791},(_,i)=>({id:'m'+i,role:i%5===0?'user':'assistant',text:'Message '+i,createdAt:1000+i}));
const messageWindow={mode:'cursor',offset:null,total:null,before:'older-731',hasEarlier:true,windowKey:'latest-731',coverage:{kind:'saved-web',historyComplete:false}};
// Navigation must exercise a usable model selector, not an unavailable exact-ID
// field. This deterministic catalog is synthetic; no provider is contacted.
const configurationCatalog={configurationRevision:0,nextMessageRevision:0,pinned:true,
 effective:{instance:'fixture',model:'fixture-model'},
 providers:[{id:'fixture',sharedCatalogKey:'fixture-models',info:{display_name:'Fixture',defaults:{model:'fixture-model'}}}]};
let state={revision:1,settings:{workspace:'/fixture'},runtime:{available:true},view:{setupJourney:'done',navPinned:true},sessions:[{id:'chat',sessionKind:'root',title:'Long chat',workspace:'/fixture',workspaceId:'project',status:'idle',historyManaged:false,historyLoaded:false,historyLoading:false,messages:full.slice(-60),messageWindow,execution:{nodes:[],turns:[]}}],workspaces:[{id:'project',name:'Fixture',path:'/fixture',available:true}],selectedSessionId:'chat',selectedWorkspaceId:'project',canvas:{open:false}};
state={...state,runtimeControl:{chat:{'configuration.catalog':configurationCatalog}},
 modelCatalogs:{'fixture-models':{phase:'ready',modelsSupported:true,models:[{id:'fixture-model',name:'Fixture model'}]}}};
const previews=[],indexes=[],windows=[],earlier=[];let restoring=false,nativeMode=false;
let browser,vite,page;const errors=[],calls=[];
const shell=createShellHttpFixture(()=>state);
const evidence=process.env.AMPLIFIER_TEST_ARTIFACTS||await mkdtemp(join(tmpdir(),'conversation-navigation-'));
await mkdir(evidence,{recursive:true});
try{
 vite=await createServer({configFile:false,cacheDir:fileURLToPath(new URL('../.vite-legacy-mocks',import.meta.url)),root:fileURLToPath(new URL('../',import.meta.url)),server:{host:'127.0.0.1',port:0,hmr:false}});await vite.listen();
 browser=await chromium.launch({headless:true,...(process.env.UNIFIED_BROWSER_SINGLE_PROCESS?{args:['--no-zygote','--single-process','--disable-gpu']}:{})});page=await browser.newPage({viewport:{width:1440,height:900}});page.on('pageerror',e=>errors.push(e.stack||e.message));
 await page.addInitScript(installFixtureEvents);
 await page.route('**/api/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  const shellResponse=shell.response(route.request());
  if(shellResponse!==undefined)return route.fulfill({json:shellResponse});
  if(path==='/api/conversation/navigation'){
   const query=new URL(route.request().url()).searchParams,id=query.get('messageId')?.replace(/^canonical-/, '');
   if(!id){indexes.push(query.toString());return route.fulfill({json:{source:nativeMode?'native':'saved',turns:full.filter(row=>row.role==='user').map(row=>({id:(nativeMode?'canonical-':'')+row.id,position:full.indexOf(row),...(nativeMode?{byteOffset:full.indexOf(row)*100}:{})})),totalMessages:full.length}})}
   const index=full.findIndex(row=>row.id===id);
   if(query.get('window')==='true'){
    windows.push({id,restoring});const start=Math.max(0,index-5);
    return route.fulfill({json:{messages:full.slice(start,start+60),offset:start,total:full.length,before:start?'m'+Math.max(0,start-55):null,after:start+60<full.length?'m'+(start+60):null,execution:{nodes:[],turns:[]}}});
   }
   previews.push(id);return route.fulfill({json:{id,text:full[index].text,reply:full[index+1]?.text||''}});
  }
  if(path==='/api/conversation/detail'){
   const query=new URL(route.request().url()).searchParams,before=query.get('before');
   assert.equal(query.get('part'),'messages');assert.equal(query.get('sessionId'),'chat');
   assert.match(before,/^older-\d+$/);const end=Number(before.slice(6)),start=Math.max(0,end-100);
   assert.ok(end>0&&end<=731);earlier.push(before);
   return route.fulfill({json:{items:full.slice(start,end),mode:'cursor',offset:null,total:null,
    before:start?'older-'+start:null,hasEarlier:start>0,windowKey:'page-'+start,
    coverage:{kind:'saved-web',historyComplete:false}}});
  }
  if(path==='/api/conversation/annotations'){
   const {sessionId,messageIds}=route.request().postDataJSON();
   return route.fulfill({json:{sessionId,revision:0,items:Object.fromEntries(messageIds.map(id=>[id,{reactions:[],assistantReactions:[]}]))}});
  }
  if(path==='/api/state')return route.fulfill({json:shell.state()});
  if(path==='/api/outputs/media'&&route.request().method()==='GET')
   return route.fulfill({json:{items:[],overflow:false,mediaRevision:0}});
  if(path==='/api/actions'&&route.request().method()==='GET')return route.fulfill({json:[]});
  if(path==='/api/actions'){
   const envelope=route.request().postDataJSON(),body=envelope.action==='shell.command'?envelope.args:envelope;calls.push(body);
   if(body.action==='view.update')state={...state,revision:state.revision+1,view:{...state.view,...body.args.patch}};
   if(body.action==='runtime.control'){
    assert.equal(body.args.operation,'configuration.catalog');
    return route.fulfill({json:{accepted:true,operationId:body.id,result:configurationCatalog,state:shell.state()}});
   }
   return route.fulfill({json:{accepted:true,operationId:body.id,state:shell.state()}});
  }
  return route.fulfill({json:{ok:true}});
 });
 await page.goto(vite.resolvedUrls.local[0]);
 const marks=page.locator('.a-rail-mark'),pane=page.locator('.a-messages'),markScroll=page.locator('.a-rail-marks');
 await expect.poll(()=>indexes.length).toBe(1);
 await expect(page.locator('.a-rail-mark[data-turn-id="m790"]')).toBeAttached();
 assert.ok(await marks.count()<159,'only the visible rail ticks are mounted');
 assert.equal(await page.locator('[data-message-id]').count(),60,'the index never loads old bodies');
 assert.deepEqual(previews,[]);assert.deepEqual(windows,[]);assert.deepEqual(earlier,[]);
 await expect(markScroll).toHaveAttribute('data-overflow-above','true');
 await page.locator('.a-rail-mark[data-turn-id="m770"]').hover();
 await expect(page.locator('.a-rail-preview-jump')).toHaveText('Message 770');
 await expect(page.locator('.a-rail-preview p')).toHaveText('Message 771');assert.deepEqual(previews,[]);
 // The first old turn is reachable without fetching each intervening page.
 await page.mouse.move(700,60);
 await markScroll.evaluate(el=>{el.scrollTop=0;el.dispatchEvent(new Event('scroll'))});
 await expect(page.locator('.a-rail-mark[data-turn-id="m10"]')).toBeAttached();
 await expect(markScroll).toHaveAttribute('data-overflow-below','true');
 await page.locator('.a-rail-mark[data-turn-id="m10"]').hover();
 await expect(page.locator('.a-rail-preview-jump')).toHaveText('Message 10');
 assert.deepEqual(previews,['m10']);assert.equal(await page.locator('[data-message-id]').count(),60);
 const bookmark=page.getByRole('button',{name:'Bookmark message',exact:true});await bookmark.click();
 await expect(page.getByRole('button',{name:'Remove message bookmark',exact:true})).toBeVisible();
 await page.locator('.a-rail-mark[data-turn-id="m10"]').click();
 await expect(page.locator('[data-message-id="m10"]')).toBeInViewport();
 assert.deepEqual(windows,[{id:'m10',restoring:false}]);
 assert.equal(await page.getByRole('button',{name:'Return to latest',exact:true}).count(),0);
 assert.equal(await page.getByRole('button',{name:'Load earlier conversation',exact:true}).count(),0);
 // Ordinary upward scrolling near the top prepends only one message page.
 await expect(pane).toHaveAttribute('aria-busy','false');
 await pane.evaluate(async()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 await pane.evaluate(el=>{el.scrollTop=80;el.dispatchEvent(new Event('scroll'))});
 await pane.hover();await page.mouse.wheel(0,-200);
 await expect(page.locator('[data-message-id="m0"]')).toBeAttached();
 assert.deepEqual(windows.map(row=>row.id),['m10','m0']);
 assert.equal(indexes.length,1,'reading old pages does not rescan the navigator');
 // Live publication cannot take away the page being read. Let the accepted
 // prepend finish its existing two-frame anchor restoration before relocating.
 await expect(pane).toHaveAttribute('aria-busy','false');
 await pane.evaluate(async()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 await pane.evaluate(el=>{el.scrollTop=250;el.dispatchEvent(new Event('scroll'))});
 const readingTop=await pane.evaluate(el=>el.scrollTop);
 state={...state,revision:state.revision+1,sessions:state.sessions.map(s=>({...s,messages:[...s.messages,{id:'m791',role:'assistant',text:'New live reply'}]}))};
 await page.evaluate(value=>window.emitState(value),shell.state());
 await expect(page.locator('[data-message-id="m791"]')).not.toBeInViewport();
 await expect.poll(()=>pane.evaluate(el=>el.scrollTop)).toBe(readingTop);
 const reading=await pane.evaluate(el=>{const top=el.getBoundingClientRect().top,node=[...el.querySelectorAll('[data-message-id]')].find(node=>node.getBoundingClientRect().bottom>top);return {id:node.dataset.messageId,offset:node.getBoundingClientRect().top-top}});
 restoring=true;await page.reload();
 await expect(page.locator(`[data-message-id="${reading.id}"]`)).toBeVisible();
 await expect.poll(()=>pane.evaluate((el,id)=>el.querySelector(`[data-message-id="${id}"]`).getBoundingClientRect().top-el.getBoundingClientRect().top,reading.id)).toBeCloseTo(reading.offset,0);
 restoring=false;
 assert.ok(windows.some(row=>row.id===reading.id&&row.restoring));
 assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('amplifier.message-bookmarks.v1')).chat),['m10']);
 assert.ok(await page.locator('[data-message-id]').count()<=60);
 await page.getByRole('button',{name:'End & follow',exact:true}).click();
 await expect(page.locator('[data-message-id="m791"]')).toBeVisible();
 assert.ok(await page.locator('[data-message-id]').count()<=61);
 await markScroll.evaluate(el=>{el.scrollTop=el.scrollHeight;el.dispatchEvent(new Event('scroll'))});
 const penultimate=page.locator('.a-rail-mark[data-turn-id="m780"]');
 await penultimate.hover();await expect(page.locator('.a-rail-preview-jump')).toHaveText('Message 780');
 // The current/last turn must use the same fisheye width as any other turn.
 const preview=page.locator('.a-rail-preview');
 const expandedWidth=async mark=>(await mark.locator('span').boundingBox()).width;
 await expect.poll(()=>expandedWidth(penultimate)).toBeCloseTo(37.8,1);
 const ordinaryWidth=await expandedWidth(penultimate);
 const assertPreviewGap=async mark=>{
  const line=await mark.locator('span').boundingBox(),card=await preview.boundingBox();
  assert.ok(card.x-line.x-line.width>=6&&card.x-line.x-line.width<=10,'Preview should stay close to the expanded mark without overlapping it.');
 };
 await assertPreviewGap(penultimate);
 await page.screenshot({path:join(evidence,'conversation-navigation.png')});
 await marks.last().hover();await expect(preview.locator('.a-rail-preview-jump')).toHaveText('Message 790');
 await expect.poll(()=>expandedWidth(marks.last())).toBeCloseTo(ordinaryWidth,1);
 await assertPreviewGap(marks.last());
 await page.screenshot({path:join(evidence,'conversation-navigation-last.png')});
 await penultimate.hover();await expect(preview.locator('.a-rail-preview-jump')).toHaveText('Message 780');
 await page.emulateMedia({reducedMotion:'reduce'});
 assert.equal(await penultimate.locator('span').evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
 assert.equal(await page.locator('.a-messages').getAttribute('data-overflow-above'),'true');
 assert.notEqual(await page.locator('.a-messages').evaluate(el=>getComputedStyle(el).maskImage),'none');
 await page.emulateMedia({forcedColors:'active'});
 assert.equal(await page.locator('.a-messages').evaluate(el=>getComputedStyle(el).maskImage),'none');
 // Navigation responds to the available chat width, not just the window.
 await page.emulateMedia({forcedColors:'none'});
 const conversation=page.locator('.a-conversation'),rail=page.locator('.a-conversation-rail');
 await expect(rail).toBeVisible();
 await conversation.evaluate(el=>el.style.maxWidth='700px');
 await expect(rail).toBeHidden();await expect(preview).toBeHidden();
 await conversation.evaluate(el=>el.style.removeProperty('max-width'));
 await expect(rail).toBeVisible();
 await page.setViewportSize({width:1210,height:900});
 await expect.poll(()=>conversation.evaluate(el=>el.clientWidth)).toBeLessThan(1101);
 await expect(rail).toBeHidden();
 await pane.evaluate(el=>{el.scrollTop=(el.scrollHeight-el.clientHeight)/2;el.dispatchEvent(new Event('scroll'))});
 const latest=page.getByRole('button',{name:'End & follow',exact:true});await expect(latest).toBeVisible();
 // The compact composer keeps model and Advanced bundle controls in one panel.
 // Reopen for each control. The compact layout need not overlap Latest;
 // when it does, keep the original intersection hit test. Always hit-test
 // Close and separated Latest as well, so visibility alone cannot pass.
 for(const label of ['Conversation model','Registered root bundles']){
  await page.getByRole('button',{name:'Model and reasoning settings',exact:true}).click({timeout:8000});
  const popup=composerOptionsPanel(page);await expect(popup).toBeVisible();
  await showComposerOption(page,label==='Conversation model'?'model':'bundle');
  await expect(popup.getByRole('combobox',{name:label,exact:true})).toBeVisible();
  // With `blocked` the intercepting layer of the detector control below is
  // placed, the predicate read and the layer removed in this one page task.
  // The popup is laid out again shortly after an option opens (it moves up by
  // its added height), and a layer placed in an earlier task then missed Close.
  const unobscured=(blocked=false)=>popup.evaluate((el,[jump,blocked])=>{
   let block=null;
   if(blocked){
    const r=el.querySelector('[aria-label="Close chat options"]').getBoundingClientRect();block=document.createElement('div');
    block.id='navigation-obscuration-control';
    Object.assign(block.style,{position:'fixed',left:r.x+'px',top:r.y+'px',width:r.width+'px',height:r.height+'px',zIndex:'2147483647',pointerEvents:'auto'});
    document.body.append(block);
   }
   try{
    const a=el.getBoundingClientRect(),b=document.querySelector(jump).getBoundingClientRect();
    const left=Math.max(a.left,b.left),right=Math.min(a.right,b.right),top=Math.max(a.top,b.top),bottom=Math.min(a.bottom,b.bottom);
    if(right>left&&bottom>top&&!el.contains(document.elementFromPoint((left+right)/2,(top+bottom)/2)))return false;
    // When separated, keep both the popup and Latest hit-testable.
    if((right<=left||bottom<=top)&&(!el.contains(document.elementFromPoint(a.x+a.width/2,a.y+a.height/2))||!document.querySelector(jump).contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))))return false;
    const close=el.querySelector('[aria-label="Close chat options"]'),rect=close.getBoundingClientRect();
    return close.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2));
   }finally{block?.remove()}
  },['.a-chat-jump button',blocked]);
  await expect.poll(()=>unobscured()).toBe(true);
  // Deliberate detector control, not product evidence: an intercepting layer
  // must fail the same predicate even when Latest itself does not overlap.
  assert.equal(await unobscured(true),false,'An obscured control must fail the hit test');
  await expect.poll(()=>unobscured()).toBe(true);
  await popup.getByRole('button',{name:'Close chat options',exact:true}).click();
 }
 await page.screenshot({path:join(evidence,'conversation-navigation-narrow.png')});
 await page.setViewportSize({width:390,height:844});await expect(rail).toBeHidden();
 await page.getByRole('button',{name:'Model and reasoning settings',exact:true}).click();
 await expect(composerOptionsPanel(page)).toBeVisible();
 await showComposerOption(page,'model');
 await expect(page.getByRole('combobox',{name:'Conversation model',exact:true})).toBeVisible();
 await showComposerOption(page,'bundle');
 await expect(page.getByRole('combobox',{name:'Registered root bundles',exact:true})).toBeEnabled();
 await page.getByRole('button',{name:'Close chat options',exact:true}).click();
 await page.setViewportSize({width:1440,height:900});await expect(rail).toBeVisible();
 // New input leaves an older reading window; arrival alone did not.
 await markScroll.evaluate(el=>{el.scrollTop=0;el.dispatchEvent(new Event('scroll'))});
 await page.locator('.a-rail-mark[data-turn-id="m10"]').click();
 await expect(page.locator('[data-message-id="m10"]')).toBeInViewport();
 await page.locator('.ProseMirror').fill('A new question');await page.locator('.ProseMirror').press('Enter');
 await expect(page.locator('[data-message-id="m791"]')).toHaveCount(1);
 // A native saved page has different display IDs. Match the exact source
 // offsets without merging it with the app-owned history or duplicating ticks.
 nativeMode=true;
 state={...state,revision:state.revision+1,sessions:state.sessions.map(s=>({...s,messages:full.slice(-60).map((row,i)=>({...row,id:'native-window:'+row.id,source:'native',sourceReference:{kind:'transcript-window',byteOffset:(731+i)*100}}))}))};
 await page.evaluate(value=>window.emitState(value),shell.state());
 const nativeMark=page.locator('.a-rail-mark[data-turn-id="canonical-m790"]');
 await markScroll.evaluate(el=>{el.scrollTop=el.scrollHeight;el.dispatchEvent(new Event('scroll'))});
 await expect(nativeMark).toBeAttached();await expect(nativeMark).toHaveAttribute('data-visible','true');
 assert.equal(await page.locator('.a-rail-mark[data-turn-id^="native-window:"]').count(),0,'native page aliases do not add duplicate ticks');
 const readsBefore={previews:previews.length,windows:windows.length};
 await nativeMark.hover();await expect(page.locator('.a-rail-preview-jump')).toHaveText('Message 790');
 await nativeMark.click();await expect(page.locator('[data-message-id="native-window:m790"]')).toBeInViewport();
 assert.deepEqual({previews:previews.length,windows:windows.length},readsBefore,'loaded native target uses its exact current page row');
 assert.deepEqual(errors,[]);console.log('Compact whole-chat rail, lazy previews, bounded old-message jumps, automatic paging, reading restoration, and one End & follow passed.');
}catch(error){console.error(JSON.stringify({errors,calls:calls.slice(-8),indexes,previews,windows,earlier}));await page?.screenshot({path:'/tmp/conversation-navigation-failure.png'});throw error;}finally{await browser?.close();await vite?.close();}
