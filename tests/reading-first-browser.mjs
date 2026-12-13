// Actual client, synthetic credential-free peer. No provider/send/approval action.
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createShellHttpFixture,installFixtureEvents} from './shell-http-fixture.mjs';

const history=Array.from({length:20},(_,i)=>({id:'m'+i,role:i%2?'assistant':'user',inputId:'input-'+Math.floor(i/2),text:('Synthetic reading fixture '+i+'\n\n').repeat(12)}));
let state={revision:1,settings:{workspace:'/fixture'},runtime:{available:true},view:{setupJourney:'done'},selectedWorkspaceId:'project',selectedSessionId:'chat',canvas:{open:false},
 workspaces:[{id:'project',name:'Fixture',path:'/fixture',available:true}],
 sessions:[{id:'chat',sessionKind:'root',title:'Reading fixture',workspace:'/fixture',workspaceId:'project',status:'working',historyLoaded:true,messages:history,
  execution:{nodes:[],turns:[],plan:{items:[{content:'Synthetic plan',status:'in_progress'}]}},
  approvals:[{id:'synthetic-approval',status:'pending',prompt:'Synthetic approval'}],
  contextDegradation:{turnId:'unknown-turn'},
  questions:[{id:'q',revision:1,contentRevision:1,status:'pending',prompt:'Synthetic question. '+('Background for the pending decision. '.repeat(130)),required:true,options:[],allowFreeText:true}],
 }]};
const shell=createShellHttpFixture(()=>state),calls=[],errors=[];
let browser,vite;
const whitespace=process.argv.includes('--whitespace'),output=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/reading-first';
const removalErrors=process.argv.includes('--removal-errors');
const whitespaceReport={scope:'actual client with credential-free synthetic HTTP/SSE peer; no installed host/provider/physical device',cases:[]};
const removalFailures=[];
const frames=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
const defaultCss=await readFile(new URL('fixtures/storage-audit-default.css',import.meta.url),'utf8');
assert.equal(createHash('sha256').update(defaultCss).digest('hex'),'ca9f63e68e01a13dde8688a3dc39007bf6c171f7b7505e5af509325d2204addf');
try{
 vite=await createServer({configFile:false,cacheDir:fileURLToPath(new URL('../output/reading-first-vite',import.meta.url)),root:fileURLToPath(new URL('../',import.meta.url)),server:{host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{include:['react','react-dom/client','react/jsx-dev-runtime']}});
 await vite.listen();browser=await chromium.launch({headless:true});
 const initialState=structuredClone(state);
 for(const size of [{width:1440,height:900},{width:390,height:700}])for(const scheme of whitespace||removalErrors?['light','dark']:['light'])for(const detail of whitespace||removalErrors?['standard']:['minimal','standard','detailed'])for(const failureKind of removalErrors?['rejected','transport']:['none']){
  state=structuredClone(initialState);
  state.appearance={namespace:'amplifier.appearance.v2:'+'0'.repeat(32),generation:'fixture-tail-guidance',availability:'disconnected',
   theme:{id:'builtin:default',name:'Default',css:defaultCss},renderedPreferences:{scheme,interfaceDetail:detail,executionDetail:detail}};
  const attachments=[0,1].map(index=>({id:String(index).repeat(32),name:`Synthetic image ${index}.gif`,mime:'image/gif',size:1024,url:`/api/attachments/${String(index).repeat(32)}`}));
  if(removalErrors){
   state.view.draft='Synthetic preserved draft';
   state.sessions=state.sessions.map(row=>({...row,status:'idle',execution:{nodes:[],turns:[]},approvals:[],questions:[],contextDegradation:null,draftAttachments:attachments}));
  }
  const removalPosts=[],held=[];
  const page=await browser.newPage({viewport:size});page.on('pageerror',error=>errors.push(error.stack||error.message));
  await page.addInitScript(installFixtureEvents);
  await page.route('**/api/**',async route=>{
   const response=shell.response(route.request());if(response!==undefined)return route.fulfill({json:response});
   const url=new URL(route.request().url());
   if(removalErrors&&/^\/api\/attachments\/[01]{32}$/.test(url.pathname))
    return route.fulfill({contentType:'image/gif',body:Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64')});
   if(url.pathname==='/api/state')return route.fulfill({json:shell.state()});
   if(url.pathname==='/api/actions'&&route.request().method()==='GET')return route.fulfill({json:[]});
   if(url.pathname==='/api/actions'){
    const envelope=route.request().postDataJSON(),body=envelope.action==='shell.command'?envelope.args:envelope;calls.push(body.action);
    assert.ok(!['conversation.send','conversation.stop','approval.respond','capability.respond','call.start','call.end'].includes(body.action)&&!body.action.startsWith('question.'),'No execution or decision effect is authorized by this fixture');
    if(removalErrors&&body.action==='attachment.remove'){
     removalPosts.push(body.args);
     assert.equal(body.args.sessionId,'chat');
     if(removalPosts.length===1){
      if(failureKind==='transport')return route.abort('failed');
      return route.fulfill({status:422,json:{accepted:false,error:'Synthetic attachment removal refused.'}});
     }
     // Actual production action queue/receipt application, not a synchronous
     // remove prop or an invented failed-receipt component contract.
     await new Promise(resolve=>held.push(resolve));
     state={...state,revision:state.revision+1,sessions:state.sessions.map(row=>({...row,draftAttachments:row.draftAttachments.filter(file=>file.id!==body.args.id)}))};
     return route.fulfill({json:{accepted:true,state:shell.state()}});
    }
    return route.fulfill({json:{accepted:true,state:shell.state()}});
   }
   return route.fulfill({json:{items:[],ok:true}});
  });
  await page.goto(vite.resolvedUrls.local[0]);
  const pane=page.locator('.a-messages'),jump=page.locator('.a-chat-jump button');
  await expect(pane).toBeVisible();
  await expect(page.locator('#amp-one')).toHaveAttribute('data-interface-detail',detail);
  if(removalErrors){
   const field=page.getByRole('textbox',{name:'Message Amplifier',exact:true}),form=page.getByRole('form',{name:'Message composer',exact:true});
   const remove=index=>form.locator(`[data-attachment-id="${attachments[index].id}"] [data-action="attachment.remove"]`);
   await expect(remove(0)).toBeVisible();
   const draftBefore=await field.innerText(),mainHash=createHash('sha256').update(await readFile(new URL('../src/main.jsx',import.meta.url))).digest('hex');
   const served=await page.request.get(new URL('/src/main.jsx',page.url()).href);
   assert.equal(served.status(),200);
   const servedHash=createHash('sha256').update(await served.body()).digest('hex');
   await remove(0).focus();await page.keyboard.press('Enter');
   await expect.poll(()=>removalPosts.length).toBe(1);
   if(failureKind==='rejected')await expect(page.getByRole('alert').filter({hasText:'Synthetic attachment removal refused.'}).first()).toBeVisible();
   else await expect(page.getByText('An action could not be confirmed',{exact:true})).toBeVisible();
   await expect(remove(0)).toBeAttached();await expect(remove(1)).toBeFocused();
   // Current snapshots and normal idle frames do not replay the failed or
   // unconfirmed mutation. Only the next explicit activation may issue it.
   for(let refresh=0;refresh<3;refresh++){
    state={...state,revision:state.revision+1};await page.evaluate(value=>window.emitState(value),shell.state());await frames(page);
   }
   assert.equal(removalPosts.length,1,'No automatic replay after error or state refresh');
   await remove(0).focus();await page.keyboard.press('Enter');
   let retried=true;
   try{await expect.poll(()=>removalPosts.length,{timeout:1500}).toBe(2);}catch{retried=false;}
   if(!retried)removalFailures.push(`Explicit retry fenced after act reported error: ${scheme}/${size.width}/${failureKind}`);
   else{
    assert.deepEqual(removalPosts.map(row=>row.id),[attachments[0].id,attachments[0].id],'Second POST requires explicit same-card activation');
    await expect(remove(1)).toBeFocused();
    await page.keyboard.press('Enter');await expect(field).toBeFocused();
    // A second removal never chooses A while its explicit retry is pending.
    await expect.poll(()=>held.length).toBe(1);held[0]();
    await expect.poll(()=>removalPosts.length).toBe(3);
    await expect.poll(()=>held.length).toBe(2);
    if(failureKind==='transport')await form.focus(); // Newer focus wins over a delayed receipt.
    held[1]();await expect(form.locator('.a-attachment')).toHaveCount(0);
    if(failureKind==='transport'){
     await expect(form).toBeFocused();
     await expect(page.getByText('An action could not be confirmed',{exact:true})).toBeVisible();
     await expect(page.getByText(/nothing was automatically repeated/)).toBeVisible();
    }else{
     await expect(field).toBeFocused();await page.keyboard.press('Tab');
     assert.equal(await form.evaluate(node=>node.contains(document.activeElement)),true,'Next Tab remains a reachable composer control');
    }
    assert.deepEqual(removalPosts.map(row=>row.id),[attachments[0].id,attachments[0].id,attachments[1].id]);
   }
   assert.equal(await field.innerText(),draftBefore,'Real error/report/retry path preserves exact draft text');
   whitespaceReport.cases.push({...size,scheme,failureKind,retried,posts:removalPosts.map(row=>row.id),mainHash,servedHash,errorRetained:true});
   await mkdir(output,{recursive:true});await page.screenshot({path:`${output}/remove-error-${scheme}-${size.width}-${failureKind}.png`});
   await page.close();continue;
  }
  if(whitespace){
   await mkdir(output,{recursive:true});
   state={...state,revision:state.revision+1,sessions:state.sessions.map(row=>({...row,status:'idle',execution:{nodes:[],turns:[]},approvals:[],questions:[],contextDegradation:null}))};
   await page.evaluate(value=>window.emitState(value),shell.state());
   await expect(page.locator('[data-part="questions"]')).toHaveCount(0);
   await pane.evaluate(el=>{el.scrollTop=el.scrollHeight;el.dispatchEvent(new Event('scroll'))});
   await expect.poll(()=>pane.evaluate(el=>el.scrollHeight-el.clientHeight-el.scrollTop)).toBeLessThan(2);
   const measure=()=>pane.evaluate(el=>{
    const row=el.querySelector('[data-message-id="m19"]'),box=el.getBoundingClientRect();
    return {gap:box.bottom-row.getBoundingClientRect().bottom,padding:parseFloat(getComputedStyle(el).paddingBottom),remaining:el.scrollHeight-el.clientHeight-el.scrollTop};
   });
   const sample={...size,scheme,...await measure()};whitespaceReport.cases.push(sample);
   await page.screenshot({path:`${output}/actual-tail-${scheme}-${size.width}.png`});
   // Freeze the before-edit baseline, then exercise real controller follow/manual
   // reading after the same tail measurement. Do not infer behavior from a mock.
   await pane.hover();await page.mouse.wheel(0,-300);
   await expect(jump).toBeVisible();
   const before=await pane.evaluate(el=>el.scrollTop);
   state={...state,revision:state.revision+1,sessions:state.sessions.map(row=>({...row,messages:[...row.messages,{id:'tail-append',role:'assistant',text:'Synthetic new response'}]}))};
   await page.evaluate(value=>window.emitState(value),shell.state());
   await expect(pane.locator('[data-message-id="tail-append"]')).toBeAttached();
   assert.ok(Math.abs(await pane.evaluate(el=>el.scrollTop)-before)<=1,'Manual scrollback survives append');
   await jump.click();
   await expect.poll(()=>pane.evaluate(el=>el.scrollHeight-el.clientHeight-el.scrollTop)).toBeLessThan(2);
   await page.close();continue;
  }
  for(const selector of ['[data-part="approvals"]','[data-part="questions"]','[data-part="chat-plan"]','[data-part="context-degradation"]']){
   await expect(page.locator(selector)).toHaveCount(1);
   assert.equal(await page.locator(selector).evaluate(el=>!!el.closest('.a-messages')),true);
  }
  assert.equal(await page.locator('.a-composer').evaluate(el=>!!el.closest('.a-transcript-viewport')),false);
  await pane.evaluate(el=>{el.scrollTop=200;el.dispatchEvent(new Event('scroll'))});
  await expect(jump).toBeVisible();
  await expect(jump).toHaveAccessibleName('1 question waiting');
  await expect(jump).toHaveText('1 question waiting');
  await expect(jump).toHaveAccessibleDescription('Go to the first question waiting for your answer.');
  await expect(page.getByText('Question context',{exact:true})).toHaveCount(0);
  const geometry=await jump.evaluate(el=>{
   const button=el.getBoundingClientRect(),conversation=el.closest('.a-conversation'),viewport=conversation.querySelector('.a-messages').getBoundingClientRect(),composer=conversation.querySelector('.a-composer').getBoundingClientRect();
   return {width:button.width,height:button.height,insideViewport:button.top>=viewport.top&&button.bottom<=viewport.bottom+1&&button.bottom<=composer.top,
    hit:el.contains(document.elementFromPoint(button.x+button.width/2,button.y+button.height/2)),position:getComputedStyle(el.parentElement).position,wrapperEvents:getComputedStyle(el.parentElement).pointerEvents};
  });
  assert.ok(geometry.width>=44&&geometry.height>=44&&geometry.insideViewport&&geometry.hit);assert.equal(geometry.position,'absolute');assert.equal(geometry.wrapperEvents,'none');
  const paneHeightWithJump=await pane.evaluate(el=>el.getBoundingClientRect().height);
  await jump.focus();await expect(jump).toBeFocused();
  assert.notEqual(await jump.evaluate(el=>getComputedStyle(el).outlineStyle),'none');
  await expect(page.getByRole('tooltip')).toContainText('1 question waiting');
  if(size.width<=640)await page.keyboard.press('Enter');else await jump.click();
  const question=pane.locator('[data-part="questions"]');
  await expect(question).toBeInViewport();await expect(question).toBeFocused();
  assert.ok(!calls.some(action=>action.startsWith('question.')),'Question navigation never submits an answer');
  // The existing button returns to its ordinary active/idle role when the host
  // confirms the question ended. No second banner or local dismissal is needed.
  state={...state,revision:state.revision+1,sessions:state.sessions.map(row=>({...row,questions:[]}))};
  await page.evaluate(value=>window.emitState(value),shell.state());
  await expect(question).toHaveCount(0);
  await pane.evaluate(el=>{el.scrollTop=200;el.dispatchEvent(new Event('scroll'))});
  await expect(jump).toHaveAccessibleName('End & follow');
  await expect(jump.locator('.lucide-ellipsis')).toHaveCount(1);
  await jump.click();
  const remaining=()=>pane.evaluate(el=>el.scrollHeight-el.clientHeight-el.scrollTop);
  await expect.poll(remaining).toBeLessThan(2);
  await expect(jump).toHaveCount(0);
  const paneHeightWithoutJump=await pane.evaluate(el=>el.getBoundingClientRect().height);
  assert.ok(Math.abs(paneHeightWithoutJump-paneHeightWithJump)<=1,'Floating jump control must not change transcript viewport height');
  const reply=pane.locator('[data-message-id="m19"]');
  // Wheel outside the footer must not move the entire chat. Before this fix the
  // conversation had >13,000 px of outer overflow and a single 700px wheel
  // moved the composer upward by the same amount, leaving a blank panel.
  const outer=page.locator('.a-conversation'),form=page.getByRole('form',{name:'Message composer',exact:true});
  const footerBefore=await form.boundingBox(),outerBox=await outer.boundingBox();
  await page.mouse.move(outerBox.x+outerBox.width-4,outerBox.y+outerBox.height-10);
  await page.mouse.wheel(0,700);await frames(page);
  const footerAfter=await form.boundingBox();
  assert.equal(await outer.evaluate(el=>el.scrollTop),0,'The frame is not another scroll owner');
  assert.ok(Math.abs(footerAfter.y-footerBefore.y)<=1,'Wheel beside the composer keeps the footer fixed');
  await outer.evaluate(el=>el.scrollTop=1000000);
  assert.equal(await outer.evaluate(el=>el.scrollTop),0,'Focus/scrollIntoView cannot move the fixed frame either');
  await pane.hover();await page.mouse.wheel(0,-300);
  await expect(jump).toBeVisible();await expect.poll(remaining).toBeGreaterThan(2);
  await jump.click();await expect.poll(remaining).toBeLessThan(2);
  console.log('QUESTION-AND-FOOTER',JSON.stringify({...size,detail,questionNavigation:true,outerScrollTop:0,footerBefore,footerAfter}));
  if(detail!=='standard'){await page.close();continue}
  const append=async(id,text)=>{state={...state,revision:state.revision+1,sessions:state.sessions.map(row=>({...row,messages:[...row.messages,{id,role:'assistant',inputId:id,text}]}))};await page.evaluate(value=>window.emitState(value),shell.state())};
  const readEnd=async id=>{
   const answer=pane.locator(`[data-message-id="${id}"]`);
   await expect(answer).toBeAttached();
   await answer.evaluate(node=>{
    const el=node.closest('.a-messages'),bounds=el.getBoundingClientRect();
    el.scrollTop+=node.getBoundingClientRect().bottom-(bounds.top+bounds.height/2);
    el.dispatchEvent(new Event('scroll'));
   });
   await expect.poll(()=>page.evaluate(id=>!!JSON.parse(sessionStorage.getItem('amplifier.chat-reading.v1')||'{}').chat?.responses?.[id],id)).toBe(true);
  };
  await append('follow-growth','Synthetic appended response\n\n'.repeat(35));
  await expect(pane.locator('[data-message-id="follow-growth"]')).toBeAttached();
  await expect.poll(()=>pane.evaluate(el=>el.scrollHeight-el.clientHeight-el.scrollTop)).toBeLessThan(2);
  // Decisions can occupy the visible tail. Read this response's actual end
  // before exercising return to the first unread response.
  await readEnd('follow-growth');
  await jump.click();
  // Hidden DOM does not count as reading. Simulated document visibility is
  // synthetic browser evidence, not physical OS visibility/AT acceptance.
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))});
  const before=await pane.evaluate(el=>el.scrollTop);
  await append('first-unseen','First unseen synthetic response\n\n'.repeat(50));
  await append('second-unseen','Second unseen synthetic response\n\n'.repeat(50));
  assert.equal(await pane.evaluate(el=>el.scrollTop),before);
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'))});
  await expect.poll(()=>pane.evaluate(el=>el.querySelector('[data-message-id="first-unseen"]').getBoundingClientRect().top-el.getBoundingClientRect().top)).toBeCloseTo(16,0);
  await expect(jump).toBeVisible();await readEnd('first-unseen');await readEnd('second-unseen');await jump.click();
  await expect.poll(()=>pane.evaluate(el=>el.scrollHeight-el.clientHeight-el.scrollTop)).toBeLessThan(2);
  for(const kind of ['modal','native-modal',...(size.width<=640?['canvas','navigation']:[])]){
   const cover=kind==='modal'?{panel:'chat-help'}:kind==='navigation'?{navExpanded:true}:{};
   state={...state,revision:state.revision+1,view:{...state.view,...cover},canvas:{...state.canvas,open:kind==='canvas',placeholder:true}};
   await page.evaluate(value=>window.emitState(value),shell.state());
   if(kind==='native-modal')await page.evaluate(()=>{const dialog=document.createElement('dialog');dialog.id='synthetic-modal';dialog.innerHTML='<p>Synthetic preview</p><button>Close</button>';document.body.append(dialog);dialog.showModal()});
   const top=await pane.evaluate(el=>el.scrollTop),id='occluded-'+kind;
   await append(id,'Occluded synthetic response\n\n'.repeat(35));
   assert.equal(await pane.evaluate(el=>el.scrollTop),top,'no follow behind '+kind);
   state={...state,revision:state.revision+1,view:{...state.view,panel:null,navExpanded:false},canvas:{...state.canvas,open:false}};
   if(kind==='native-modal')await page.evaluate(()=>{const dialog=document.querySelector('#synthetic-modal');dialog.close();dialog.remove()});
   await page.evaluate(value=>window.emitState(value),shell.state());
   await expect(pane.locator(`[data-message-id="${id}"]`)).toBeAttached();
   await expect.poll(()=>pane.evaluate((el,id)=>el.querySelector(`[data-message-id="${id}"]`).getBoundingClientRect().top-el.getBoundingClientRect().top,id)).toBeCloseTo(16,0);
   await readEnd(id);await jump.click();
  }
  await page.close();
 }
 assert.deepEqual(errors,[]);
 if(removalErrors){whitespaceReport.removalFailures=removalFailures;assert.deepEqual(removalFailures,[],'Actual App removal remains explicitly retryable after reported errors');}
 if(whitespace){
  whitespaceReport.hashes={};
  for(const path of ['src/main.jsx','src/work-shell.css','src/main-refresh.css'])whitespaceReport.hashes[path]=createHash('sha256').update(await readFile(new URL('../'+path,import.meta.url))).digest('hex');
  whitespaceReport.spacingFailures=whitespaceReport.cases.filter(row=>row.gap>36);
  assert.ok(whitespaceReport.spacingFailures.length===0,`One transcript tail inset: ${JSON.stringify(whitespaceReport.cases)}`);
 }
 console.log('PASS synthetic client: pending-question priority/navigation and fixed footer in six cases; inline controls, 44px hit/focus, follow append and hidden/unseen head. Not actual-host/provider/OS/AT acceptance.');
 whitespaceReport.status='passed';
}catch(error){whitespaceReport.status='failed';whitespaceReport.failure=error.message;console.error('Fixture page errors:',errors);throw error}
finally{
 if(whitespace||removalErrors){await mkdir(output,{recursive:true});whitespaceReport.errors=errors;await writeFile(`${output}/${removalErrors?'removal-errors':'actual-tail'}.json`,JSON.stringify(whitespaceReport,null,2));}
 await browser?.close();await vite?.close();
}
