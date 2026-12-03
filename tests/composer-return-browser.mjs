// Rendered client with synthetic HTTP/SSE. This is not native mobile/IME or
// actual-host admission acceptance; the integration owner runs the paired check.
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';
import './composer-test-helpers.mjs';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const artifact=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/composer-return';
const cases=[
 {name:'desktop',viewport:{width:1280,height:900},safe:false},
 {name:'narrow-desktop',viewport:{width:390,height:844},safe:false},
 {name:'phone',viewport:{width:390,height:844},hasTouch:true,isMobile:true,safe:true},
 {name:'android',viewport:{width:390,height:844},hasTouch:true,isMobile:true,userAgent:'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',safe:true,deferred:true},
 {name:'tablet',viewport:{width:1024,height:900},hasTouch:true,safe:true},
 {name:'hybrid',viewport:{width:1280,height:900},hybrid:true,safe:true},
 {name:'ipad-desktop',viewport:{width:1280,height:900},hybrid:true,userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15',safe:true,deferred:true,safari:true},
 {name:'unknown-touch-capability',viewport:{width:1280,height:900},unknown:true,safe:true},
];
const results=[],compactGeometry=[];let browser,vite,activeScenario,activePage;
async function resizeForComposer(page,viewport){
 await page.setViewportSize(viewport);
 // Resizing the browser precedes React's matchMedia and ResizeObserver commits.
 // Measure the settled app, not a transient desktop sidebar squeezed beside a
 // phone-width composer. Do not mutate the saved navigation preference to fit.
 const layout=page.locator('[data-part="workspace"][data-pane-layout]');
 const expected=await page.evaluate(()=>({
  navigation:matchMedia('(max-width: 640px)').matches,
  canvas:matchMedia('(max-width: 900px)').matches,
 }));
 await expect(layout).toHaveAttribute('data-navigation-narrow',String(expected.navigation));
 await expect(layout).toHaveAttribute('data-narrow',String(expected.canvas));
 if(expected.navigation){
  const navigation=page.locator('#workspace-navigation');
  await expect(navigation).toHaveAttribute('data-docked','false');
  await expect(navigation).toBeHidden();
 }
}
async function compactHelpLayout(page,composer,expectedHelp,scenario){
 const help=page.locator('[data-part="composer-return-help"]'),surface=page.locator('[data-part="composer-surface"]');
 await expect(help).toHaveCount(1);await expect(help).toHaveText(expectedHelp);
 await expect(composer).toHaveAccessibleDescription(expectedHelp);
 assert.equal(await composer.getAttribute('aria-describedby'),await help.getAttribute('id'),'Actual editor retains its effective accessible editing description');
 await expect(surface.locator('[data-part="composer-return-help"]')).toHaveCount(0);
 const measure=()=>surface.evaluate(el=>{
  const rect=node=>{const {x,y,width,height}=node.getBoundingClientRect();return {x,y,width,height};};
  const field=el.querySelector('[role="textbox"]'),form=el.closest('form'),help=form.querySelector('[data-part="composer-return-help"]');
  const layout=el.closest('[data-part="workspace"]'),navigation=layout.querySelector('#workspace-navigation');
  const model=el.querySelector('.a-model-trigger'),modelBox=rect(model);
  const hit=node=>{const box=rect(node);return node.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2));};
  const fieldStyle=getComputedStyle(field),px=name=>Number.parseFloat(fieldStyle[name])||0;
  const configuration=form.querySelector('.a-compose-configuration');
  return {surface:rect(el),editor:rect(field),help:rect(help),configuration:rect(configuration),
   editorLine:px('lineHeight'),editorInsets:px('paddingTop')+px('paddingBottom')+px('borderTopWidth')+px('borderBottomWidth'),
   controls:[...configuration.querySelectorAll('button')].filter(button=>button.getClientRects().length).map(button=>({...rect(button),hit:hit(button)})),
   form:rect(form),panel:rect(el.closest('.a-conversation')),
   model:{...modelBox,hit:model.contains(document.elementFromPoint(modelBox.x+modelBox.width/2,modelBox.y+modelBox.height/2))},
   finePointer:matchMedia('(pointer:fine)').matches,
   narrowConversation:el.closest('.a-conversation').clientWidth<=360,
   actionButtons:[...el.querySelectorAll('.a-compose-add>button,.a-compose-end>button,.a-dictation>button')].filter(button=>button.getClientRects().length).map(button=>({...rect(button),hit:hit(button)})),
   responsive:{navigationNarrow:layout.dataset.navigationNarrow,narrow:layout.dataset.narrow,
    navigationHidden:navigation.hidden,navigationDocked:navigation.dataset.docked,navigation:rect(navigation),
    navigationQuery:matchMedia('(max-width: 640px)').matches,canvasQuery:matchMedia('(max-width: 900px)').matches},
   widths:{surfaceScroll:el.scrollWidth,surfaceClient:el.clientWidth,pageScroll:document.documentElement.scrollWidth,viewport:innerWidth},
   helpStyle:{position:getComputedStyle(help).position,visibility:getComputedStyle(help).visibility,display:getComputedStyle(help).display,
    clip:getComputedStyle(help).clip,clipPath:getComputedStyle(help).clipPath,margin:getComputedStyle(help).margin,
    hidden:!!help.closest('[hidden],[aria-hidden="true"]')},
   overflow:el.scrollWidth>el.clientWidth+1,pageOverflow:document.documentElement.scrollWidth>innerWidth+1,
   buttons:[...el.querySelectorAll('button')].filter(button=>button.getClientRects().length).map(rect)};
 });
 const check=geometry=>{
  // Writing sits above the controls at every width. An empty editor is one
  // natural line plus its insets (PR145), not a reserved 44px. The controls
  // take one row, or two when their labels and pointer targets do not fit in
  // one; there is no promise of a single row and no blank row.
  const actionHeight=geometry.finePointer?32:44;
  const emptyEditor=Math.ceil(geometry.editorLine+geometry.editorInsets);
  assert.ok(geometry.editorLine>0&&Math.abs(geometry.editor.height-emptyEditor)<=1,'An empty editor is one natural line plus its insets, with no reserved blank lines');
  const frame=geometry.narrowConversation?14:8; // Narrow: 10px padding + 2px gap + 2px border.
  // Controls of one row share a centre line; their own heights may differ.
  const centres=geometry.controls.map(box=>box.y+box.height/2).sort((a,b)=>a-b);
  const rows=centres.filter((centre,index)=>index===0||centre-centres[index-1]>actionHeight/2).length;
  assert.ok(rows>=1&&Math.abs(geometry.configuration.height-rows*actionHeight)<=1,'The configuration cell is exactly its rows of controls; no blank row');
  const oneRowWidth=geometry.controls.reduce((sum,box)=>sum+box.width,0);
  assert.equal(rows>1,oneRowWidth>geometry.configuration.width+1,'Controls wrap to another row only when they do not fit in one');
  assert.ok(Math.abs(geometry.surface.height-(emptyEditor+geometry.configuration.height+frame))<=1,'Exactly the writing row, the rows of controls and their declared frame; no blank spacer');
  assert.ok(geometry.form.y>=geometry.panel.y-1&&geometry.form.y+geometry.form.height<=geometry.panel.y+geometry.panel.height+1&&geometry.form.height<=geometry.panel.height/2,
   'The whole composer stays inside its panel and within half of it');
  assert.ok([...geometry.controls,...geometry.actionButtons].every(box=>box.hit),'Every composer control is visible and an actual hit target');
  assert.equal(geometry.responsive.navigationNarrow,String(geometry.responsive.navigationQuery),'Measure only after the rendered navigation breakpoint matches this viewport');
  assert.equal(geometry.responsive.narrow,String(geometry.responsive.canvasQuery),'Measure only after the rendered workspace breakpoint matches this viewport');
  if(geometry.responsive.navigationQuery){
   assert.equal(geometry.responsive.navigationHidden,true,'Saved desktop pin must not leave mobile navigation in the chat layout');
   assert.equal(geometry.responsive.navigationDocked,'false');
  }
  assert.equal(geometry.overflow,false,`Composer surface overflows at ${geometry.widths.viewport}px: scroll=${geometry.widths.surfaceScroll}, client=${geometry.widths.surfaceClient}`);
  assert.equal(geometry.pageOverflow,false,`Page overflows: scroll=${geometry.widths.pageScroll}, viewport=${geometry.widths.viewport}`);
  // User follow-up removes the persistent visible instruction. Retain the same
  // effective aria-describedby text, but no painted hint or blank spacer row.
  assert.equal(geometry.helpStyle.position,'absolute');
  assert.equal(geometry.helpStyle.clip,'rect(0px, 0px, 0px, 0px)');assert.equal(geometry.helpStyle.clipPath,'inset(50%)');
  assert.ok(geometry.help.width<=1&&geometry.help.height<=1,'Return description is not a painted caption');
  assert.equal(geometry.helpStyle.hidden,false);assert.notEqual(geometry.helpStyle.display,'none');assert.notEqual(geometry.helpStyle.visibility,'hidden');
  assert.ok(geometry.configuration.y>=geometry.editor.y+geometry.editor.height-1,'Model/configuration controls occupy the row below writing');
  assert.ok(geometry.configuration.y+geometry.configuration.height<=geometry.surface.y+geometry.surface.height,'Configuration is inside the shared surface');
  assert.ok(geometry.model.width>=actionHeight&&geometry.model.height>=actionHeight,'Model settings minimum target follows the primary pointer');
  assert.ok(Math.abs(geometry.model.width-actionHeight)<=1,'The short model label keeps the precise pointer minimum, not a wider fixed control');
  assert.equal(geometry.model.hit,true,'Model settings remains an actual hit target');
  const horizontalFrame=geometry.narrowConversation?12:14;
  assert.ok(Math.abs(geometry.editor.width-(geometry.surface.width-horizontalFrame))<=1,'The writing row retains its full width');
  assert.ok(geometry.model.x>=geometry.configuration.x&&geometry.model.x+geometry.model.width<=geometry.configuration.x+geometry.configuration.width,'Model stays inside its configuration cell');
  assert.ok(geometry.actionButtons.length>=2,'Frequent add/primary actions remain present');
  for(const box of geometry.actionButtons){
   assert.ok(box.width>=actionHeight&&box.height>=actionHeight,'Frequent actions retain 44px coarse-pointer or 32px fine-pointer targets');
   assert.ok(Math.abs(box.y+box.height/2-(geometry.configuration.y+geometry.configuration.height/2))<=1,'Action buttons are centred on the rows of model controls');
   assert.ok(box.x>=geometry.surface.x&&box.x+box.width<=geometry.surface.x+geometry.surface.width+1);
   assert.ok(box.x+box.width<=geometry.model.x||box.x>=geometry.model.x+geometry.model.width,'Model never overlaps an adjacent action');
  }
 };
 const originalViewport=page.viewportSize();
 for(const width of [900,390,320]){
  await resizeForComposer(page,{width,height:900});
  await expect(surface).toHaveAttribute('data-expanded','false');
  const geometry=await measure();compactGeometry.push({scenario,width,...geometry});
  check(geometry);
 }
 // A short label must not be allowed to shrink below the pointer target.
 const model=surface.locator('.a-model-trigger'),modelStyle=await model.getAttribute('style');
 try{
  await model.evaluate(node=>{node.style.minWidth='0';node.style.width='30px'});
  const broken=await measure();
  assert.ok(broken.model.width<32);
  assert.throws(()=>check(broken),/Model settings minimum target/);
  compactGeometry.push({scenario,negativeControl:'undersized model target',rejected:true,...broken});
 }finally{await model.evaluate((node,value)=>value===null?node.removeAttribute('style'):node.setAttribute('style',value),modelStyle)}
 check(await measure());
 // A blank row under the controls must be rejected, whatever the row count.
 const cell=surface.locator('.a-compose-configuration'),cellStyle=await cell.getAttribute('style');
 try{
  await cell.evaluate(node=>{node.style.minHeight=`${node.getBoundingClientRect().height+44}px`});
  const padded=await measure();
  assert.throws(()=>check(padded),/no blank row/);
  compactGeometry.push({scenario,negativeControl:'blank row under the controls',rejected:true,...padded});
 }finally{await cell.evaluate((node,value)=>value===null?node.removeAttribute('style'):node.setAttribute('style',value),cellStyle)}
 check(await measure());
 // The former visible-help requirement was explicitly replaced by the user.
 // Restore that caption temporarily: the same no-visible-hint/no-spacer oracle
 // must reject it without changing the accepted two-row geometry checks.
 const originalClass=await help.getAttribute('class');await help.evaluate(node=>{node.className='a-caption';});
 let broken;
 try{
  broken=await measure();
  assert.ok(broken.help.width>1&&broken.help.height>1,'Negative control paints the persistent instruction again');
  assert.throws(()=>check(broken),'Visible hint must fail the updated user-requirement oracle');
 }
 finally{await help.evaluate((node,value)=>node.className=value,originalClass);}
 compactGeometry.push({scenario,negativeControl:'persistent visible Return instruction restored',rejected:true,...broken});
 check(await measure());
 await resizeForComposer(page,originalViewport);
}
await mkdir(artifact,{recursive:true});
try{
 vite=await createServer({configFile:false,root:fileURLToPath(new URL('../',import.meta.url)),server:{host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{include:['react','react-dom/client','react/jsx-dev-runtime']}});await vite.listen();
 browser=await chromium.launch({headless:true});
 for(const scenario of cases){
  activeScenario=scenario.name;
  const context=await browser.newContext({viewport:scenario.viewport,hasTouch:!!scenario.hasTouch,isMobile:!!scenario.isMobile,...(scenario.userAgent?{userAgent:scenario.userAgent}:{})});
  try{
   const page=await context.newPage(),calls=[],errors=[];
   activePage=page;
   const state={revision:1,settings:{workspace:'/fixture'},runtime:{available:true},view:{navPinned:true},sessions:[{id:'chat',title:'Return fixture',sessionKind:'root',workspace:'/fixture',workspaceId:'project',status:'idle',selection:{instance:'fixture',model:'x'},historyManaged:true,historyLoaded:true,messages:[],workers:[]}],workspaces:[{id:'project',name:'Fixture',path:'/fixture',available:true}],selectedSessionId:'chat',selectedWorkspaceId:'project',setup:{providers:[{id:'fixture',module:'provider-fixture',config:{default_model:'fixture-model'}}],providersLoadedAt:1,providersWorkspace:'/fixture'},canvas:{open:false}};
   const shell=createShellHttpFixture(()=>state);
   page.on('pageerror',error=>errors.push(error.message));
   await page.addInitScript(installFixtureEvents);
   if(scenario.hybrid)await page.addInitScript(()=>Object.defineProperty(navigator,'maxTouchPoints',{get:()=>5}));
   if(scenario.safari)await page.addInitScript(()=>Object.defineProperty(navigator,'vendor',{get:()=>'Apple Computer, Inc.'}));
   if(scenario.unknown)await page.addInitScript(()=>Object.defineProperty(navigator,'maxTouchPoints',{get:()=>undefined}));
   await page.route('**/api/**',async route=>{
    const path=new URL(route.request().url()).pathname,response=shell.response(route.request());
    if(response!==undefined)return route.fulfill({json:response});
    if(path==='/api/state')return route.fulfill({json:shell.state()});
    if(path==='/api/actions'&&route.request().method()==='GET')return route.fulfill({json:[]});
    if(path!=='/api/actions')return route.fulfill({json:{ok:true}});
    const body=route.request().postDataJSON();calls.push(body);
    if(body.action==='view.update')state.view={...state.view,...body.args.patch};
    if(body.action==='canvas.visibility')state.canvas={...state.canvas,open:body.args.open};
    if(body.action==='conversation.send')state.sessions[0].messages.push({id:'sent-'+body.id,inputId:body.id,role:'user',text:body.args.text,delivery:{status:'accepted'}});
    state.revision++;
    return route.fulfill({json:{accepted:true,delivery:'accepted',state:shell.state()}});
   });
   await page.goto(vite.resolvedUrls.local[0]);
   const composer=page.getByRole('textbox',{name:'Message Amplifier'}),sends=()=>calls.filter(call=>call.action==='conversation.send');
   await expect(composer).toBeVisible();
   await expect(composer).toHaveAttribute('enterkeyhint','enter');
   await expect(composer).toHaveAccessibleDescription(scenario.safe?'Return adds a new line. Use Send to send.':'Enter to send. Shift+Enter or Ctrl+Enter adds a new line.');
   if(['desktop','phone'].includes(scenario.name))await compactHelpLayout(page,composer,scenario.safe?'Return adds a new line. Use Send to send.':'Enter to send. Shift+Enter or Ctrl+Enter adds a new line.',scenario.name);
   const retained=async text=>{
    await expect(composer).toHaveDraft(text);
    await expect.poll(()=>state.view.draft).toBe(text);
    assert.equal(sends().length,0);
    assert.equal(await page.locator('.a-user').count(),0,'No provisional outgoing bubble');
    const entries=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('amplifier.messageOutbox.v1')||'[]'));
    assert.equal(entries.length,0,'Editing does not create an outbox command');
   };
   for(const inputType of ['insertParagraph','insertLineBreak']){
    await composer.fill('First');await composer.press('End');
    const prevented=await composer.evaluate((node,inputType)=>!node.dispatchEvent(new InputEvent('beforeinput',{bubbles:true,cancelable:true,inputType})),inputType);
    assert.equal(prevented,true);await page.keyboard.type('Second');
    await retained('First\n\nSecond');
   }
   // A noncancelable event has no native default when dispatched synthetically.
   // Verify no custom mutation, then let a browser edit reach the DOM observer.
   await composer.fill('First');await composer.press('End');
   const noncancelable=await composer.evaluate(node=>{
    const before=node.innerHTML,input=new InputEvent('beforeinput',{bubbles:true,cancelable:false,inputType:'insertParagraph'});
    node.dispatchEvent(input);return {before,after:node.innerHTML,prevented:input.defaultPrevented};
   });
   assert.equal(noncancelable.before,noncancelable.after);assert.equal(noncancelable.prevented,false);
   await composer.evaluate(()=>document.execCommand('insertParagraph'));
   await page.keyboard.type('Second');await retained('First\n\nSecond');
   // Native keydown/default sequencing: one editing owner must not double-insert.
   await composer.fill('First');await composer.press('End');
   await composer.evaluate(node=>{
    window.returnEvents=[];
    for(const type of ['keydown','beforeinput'])node.addEventListener(type,event=>window.returnEvents.push({type:event.type,key:event.key,keyCode:event.keyCode,trusted:event.isTrusted,inputType:event.inputType,prevented:event.defaultPrevented}));
   });
   await composer.press(scenario.safe?'Enter':'Shift+Enter');await page.keyboard.type('Second');
   await retained('First\n\nSecond');
   const events=await page.evaluate(()=>window.returnEvents);
   if(scenario.deferred)await page.waitForTimeout(300); // Beyond PM's iOS fallback, not application dedup.
   await retained('First\n\nSecond');
   if(scenario.safe){
    assert.ok(events.some(event=>event.type==='keydown'&&event.key==='Enter'&&event.trusted&&!event.prevented),'Safe Return keeps the native keydown default');
    assert.equal(events.filter(event=>event.type==='beforeinput'&&['insertParagraph','insertLineBreak'].includes(event.inputType)).length,1);
    assert.ok(events.some(event=>event.type==='beforeinput'&&event.prevented),'Rich beforeinput transaction is the one editing owner');
   }else{
    assert.ok(events.some(event=>event.type==='keydown'&&event.key==='Enter'&&event.trusted&&event.prevented));
    assert.equal(events.filter(event=>event.type==='beforeinput'&&['insertParagraph','insertLineBreak'].includes(event.inputType)).length,0,'Desktop chord handles the command on keydown');
   }
   await composer.press('Control+Enter');await page.keyboard.type('Third');await retained('First\n\nSecond\n\nThird');
   // Candidate confirmation is left native; these flags are synthetic guards,
   // not proof of compositionend ordering on physical iOS/Android keyboards.
   await composer.evaluate(node=>{
    node.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,cancelable:true,key:'Enter',isComposing:true}));
    node.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,cancelable:true,key:'Enter',keyCode:229}));
    node.dispatchEvent(new InputEvent('beforeinput',{bubbles:true,cancelable:true,inputType:'insertParagraph',isComposing:true}));
   });
   await retained('First\n\nSecond\n\nThird');
   if(scenario.safari){
    await composer.evaluate(node=>{
     node.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
     node.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true}));
     // Safari's candidate-confirmation ordering has already cleared the
     // composing flag. The event itself has no synthetic browser default.
     node.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,cancelable:true,key:'Enter',keyCode:13}));
    });
    await retained('First\n\nSecond\n\nThird');
    await composer.press('Enter');await page.keyboard.type('Fourth');
    await page.waitForTimeout(300);
    await retained('First\n\nSecond\n\nThird\n\nFourth');
    await composer.fill('First\n\nSecond\n\nThird');
   }
   if(scenario.name==='hybrid'){
    await composer.fill('Native deletion pending');await composer.press('End');
    await composer.evaluate(async node=>{
     const text=node.querySelector('p').firstChild;
     text.nodeValue='Kept';
     const range=document.createRange();range.setStart(text,4);range.collapse(true);
     const selection=getSelection();selection.removeAllRanges();selection.addRange(range);
     // Let the MutationObserver observe the edit before the next input. A
     // same-task script mutation+keydown is not a native browser input stream.
     await new Promise(resolve=>queueMicrotask(resolve));
    });
    await composer.press('Enter');
    await page.keyboard.type('Second');await retained('Kept\n\nSecond');
    await composer.fill('First\n\nSecond\n\nThird');
   }
   await resizeForComposer(page,{width:scenario.viewport.width===390?1280:390,height:844});
   await expect(composer).toHaveAccessibleDescription(scenario.safe?/Return adds/:/Enter to send/);
   if(!scenario.safe){
    await composer.press('Enter');
    await expect.poll(()=>sends().length).toBe(1);
    assert.equal(sends()[0].args.text,'First\n\nSecond\n\nThird');
    await expect(composer).toHaveDraft('');
    await composer.fill('New draft');
    await composer.evaluate(node=>node.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,cancelable:true,key:'Enter',repeat:true})));
    await expect(composer).toHaveDraft('New draft');assert.equal(sends().length,1);
   }
   if(scenario.name==='desktop'){
    state.sessions[0].status='working';state.revision++;await page.evaluate(next=>window.emitFixtureState(next),shell.state());
    await composer.fill('Next message during an active reply');await composer.press('Enter');await expect.poll(()=>sends().length).toBe(2);
    assert.equal(sends().at(-1).args.text,'Next message during an active reply');
    assert.equal(sends().at(-1).args.expectedGenerationId,undefined);assert.equal(sends().at(-1).args.allowNextTurn,undefined);
    await expect(composer).toHaveDraft('');state.sessions[0].status='idle';state.revision++;await page.evaluate(next=>window.emitFixtureState(next),shell.state());
   }
   const beforePreference=sends().length;
   await composer.fill('Preference retains this draft');
   await expect.poll(()=>state.view.draft).toBe('Preference retains this draft');
   await page.evaluate(()=>window.amplifier.dispatch('view.update',{patch:{panel:'settings',settingsExpanded:['chat-input']}}));
   const choice=page.getByLabel('Enter / Return key',{exact:true});
   await expect(choice.locator('option[value="automatic"]')).toHaveText(scenario.safe?'Automatic — start a new line':'Automatic — send message');
   await expect(choice).toHaveValue('automatic');await choice.selectOption('newline');
   await expect(choice).toHaveValue('newline');
   const writingHelp=page.locator('[data-composer-return-preference] p').first();
   await expect(writingHelp).toBeVisible();await expect(writingHelp).toContainText('Use Send to send your message.');
   await expect(choice).toHaveAccessibleDescription('Use Send to send your message.');
   assert.equal(await page.evaluate(()=>localStorage.getItem('amplifier.composer.returnKey.v1')),'newline');
   assert.equal(sends().length,beforePreference);
   await expect(composer).toHaveDraft('Preference retains this draft');
   await page.reload();
   await expect(choice).toHaveValue('newline');await expect(composer).toHaveDraft('Preference retains this draft');
   await page.getByRole('button',{name:/^Close (settings|panel)$/}).last().click();
   // The composer is inert behind modal Settings and cannot take focus there.
   // Wait until Settings is gone, not for a time: the key below needs that focus.
   await expect(page.locator('[data-part="settings-experience"]')).toHaveCount(0);
   await expect(composer).toHaveAccessibleDescription('Return adds a new line. Use Send to send.');
   // End stops at a visual line after the narrow-width reflow. This journey
   // appends to the entire draft, not to whichever wrapped line kept the caret.
   await composer.press('Control+End');
   assert.equal(await composer.evaluate(node=>{
    const selection=getSelection();
    if(!selection?.isCollapsed||!node.contains(selection.focusNode))return false;
    const tail=document.createRange();tail.selectNodeContents(node);
    tail.setStart(selection.focusNode,selection.focusOffset);
    return tail.toString()==='';
   }),true,'Document-end navigation leaves no draft text after the caret');
   await composer.press('Enter');await page.keyboard.type('Still writing');
   await expect(composer).toHaveDraft('Preference retains this draft\n\nStill writing');
   assert.equal(sends().length,beforePreference);
   // Explicit keyboard activation of Send still uses the existing guarded
   // send path and retains the complete semantic multiline payload.
   const send=page.getByRole('button',{name:'Send message',exact:true});
   await expect(send).toBeEnabled();await send.focus();await send.press('Enter');
   await expect.poll(()=>sends().length).toBe(beforePreference+1);
   assert.equal(sends().at(-1).args.text,'Preference retains this draft\n\nStill writing');
   await expect(composer).toHaveDraft('');
   if(scenario.name==='hybrid'){
    await page.evaluate(()=>window.amplifier.dispatch('view.update',{patch:{panel:'settings',settingsExpanded:['chat-input']}}));
    await choice.selectOption('send');await expect(choice).toHaveValue('send');
    await page.getByRole('button',{name:/^Close (settings|panel)$/}).last().click();
    state.sessions[0].status='working';state.revision++;await page.evaluate(next=>window.emitFixtureState(next),shell.state());
    const beforeExplicit=sends().length;await composer.fill('Explicit send on touch laptop during reply');
    await composer.evaluate(node=>node.dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,cancelable:true,key:'Enter',isComposing:true})));assert.equal(sends().length,beforeExplicit);
    await composer.press('Enter');await expect.poll(()=>sends().length).toBe(beforeExplicit+1);assert.equal(sends().at(-1).args.text,'Explicit send on touch laptop during reply');
    assert.equal(sends().at(-1).args.allowNextTurn,undefined);assert.equal(sends().at(-1).args.expectedGenerationId,undefined);
   }
   assert.deepEqual(errors,[]);
   results.push({scenario:scenario.name,passed:true,nativeEvents:events,submissions:sends().length});
  }catch(error){
   const live=activePage&&!activePage.isClosed()?await activePage.evaluate(()=>{
    const layout=document.querySelector('[data-part="workspace"][data-pane-layout]'),navigation=document.querySelector('#workspace-navigation');
    return {events:window.returnEvents,draft:window.amplifier?.getState?.().view?.draft,
     viewport:{width:innerWidth,height:innerHeight},
     responsive:layout?{narrow:layout.dataset.narrow,navigationNarrow:layout.dataset.navigationNarrow,
      navigationHidden:navigation?.hidden,navigationDocked:navigation?.dataset.docked}:null};
   }).catch(()=>null):null;
   await writeFile(artifact+'/failure.json',JSON.stringify({scope:'synthetic client Chromium',scenario:activeScenario,results,compactGeometry,live,failure:error.stack||String(error)},null,2)+'\n');
   throw error;
  }finally{await context.close();activePage=null;}
 }
 await writeFile(artifact+'/result.json',JSON.stringify({scope:'synthetic client Chromium',results,compactGeometry},null,2)+'\n');
 console.log(JSON.stringify({scope:'synthetic client Chromium',results,compactGeometry}));
}finally{await browser?.close();await vite?.close();}