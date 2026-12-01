import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {chromium,expect} from '@playwright/test';
import {createServer} from 'vite';

const root=fileURLToPath(new URL('../',import.meta.url));
const html='<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Synthetic reaction removal</title></head><body><div id="root"></div><script type="module" src="/tests/fixtures/reaction-removal-focus.jsx"></script></body></html>';
const exactDraft='  Unsent **synthetic** draft\nSecond line  ';
const heart='Remove Heart reaction',like='Remove Thumbs up reaction',trigger='React to message';
const focusState=page=>page.evaluate(()=>{
 const node=document.activeElement,rect=node.getBoundingClientRect();
 return {tag:node.tagName,label:node.getAttribute('aria-label')??(node.matches('button')?node.textContent.trim():null),message:node.closest('[data-message-id]')?.dataset.messageId??null,
  focusVisible:node.matches(':focus-visible'),outline:getComputedStyle(node).outlineStyle,
  hit:rect.width>0&&rect.height>0&&node.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2))};
});

let vite,browser;
const results=[];
try{
 vite=await createServer({configFile:false,root,server:{host:'127.0.0.1',port:0,hmr:false}});
 await vite.listen();
 const origin=new URL(vite.resolvedUrls.local[0]).origin;
 browser=await chromium.launch({headless:true,executablePath:chromium.executablePath(),args:['--disable-dev-shm-usage']});
 console.log(JSON.stringify({synthetic:true,browser:browser.version(),executable:chromium.executablePath()}));
 for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
  for(const scenario of ['Enter','Space refusal','newer draft focus','chat switch','message removed','pointer']){
   const page=await browser.newPage({viewport});
   const pageErrors=[],unexpectedRequests=[];
   const evidence={viewport,scenario};
   results.push(evidence);
   page.on('pageerror',error=>pageErrors.push(error.message));
   try{
    await page.route('**/*',route=>{
     const url=new URL(route.request().url());
     if(url.origin!==origin||url.pathname.startsWith('/api/')){
      unexpectedRequests.push(url.pathname);return route.abort();
     }
     return url.pathname==='/reaction-focus'?route.fulfill({contentType:'text/html',body:html}):route.continue();
    });
    await page.goto(`${origin}/reaction-focus`);
    const first=page.locator('[data-message-id="first"]'),second=page.locator('[data-message-id="second"]');
    const remove=first.getByRole('button',{name:heart,exact:true}),draft=page.getByRole('textbox',{name:'Unsent draft'});
    await draft.fill(exactDraft);
    if(scenario==='pointer')await remove.click();
    else{
     await page.getByRole('button',{name:'Switch chat'}).focus();
     for(let step=0;step<4;step++)await page.keyboard.press('Tab');
     await expect(remove).toBeFocused();
     assert.equal((await focusState(page)).focusVisible,true,'start with native keyboard focus on the chip');
     await page.keyboard.press(scenario==='Space refusal'?'Space':'Enter');
    }

    await expect(remove).toHaveCount(0);
    await expect(first.getByRole('status')).toHaveText('Saving reaction');
    evidence.pendingFocus=await focusState(page);
    const [call,...extra]=await page.evaluate(()=>window.reactionFixture.calls);
    assert.deepEqual(extra,[]);
    assert.equal(call.action,'message.reaction');
    assert.deepEqual(call.args,{sessionId:'chat-a',messageId:'first',emoji:'❤️',present:false});
    assert.deepEqual(call.options,{id:call.options.id,feedback:false,presentation:true});
    assert.match(call.options.id,/^[\da-f-]{36}$/);

    if(scenario==='newer draft focus')await draft.focus();
    if(scenario==='chat switch'||scenario==='message removed'){
     const switching=scenario==='chat switch';
     const button=page.getByRole('button',{name:switching?'Switch chat':'Hide first message'});
     await button.press('Enter');
     if(switching)await expect(page.getByRole('region',{name:'chat-b'})).toBeVisible();
     else await expect(first).toHaveCount(0);
    }
    const beforeReceipt=await focusState(page);
    const beforeFocusEvents=await page.evaluate(()=>window.reactionFixture.focus.length);
    await page.evaluate(outcome=>window.reactionFixture.finish(outcome),scenario==='Space refusal'?'refused':'accepted');
    if(scenario==='Space refusal'){
     await expect(first.getByRole('alert')).toHaveText('Synthetic removal refused');
     await expect(remove).toHaveAttribute('aria-pressed','true');
    }else if(scenario==='chat switch')await expect(remove).toHaveAttribute('aria-pressed','true');
    else await expect(remove).toHaveCount(0);
    // The journal entry belongs to the old row even when that row is unmounted.
    await expect.poll(()=>page.evaluate(()=>sessionStorage.getItem('amplifier.reactions.v1:'+JSON.stringify(['chat-a','first'])))).toBeNull();
    await expect(second.getByRole('button',{name:heart,exact:true})).toHaveAttribute('aria-pressed','true');
    await expect(second.getByRole('button',{name:like,exact:true})).toHaveAttribute('aria-pressed','true');
    if(scenario!=='message removed')await expect(first.getByRole('button',{name:like,exact:true})).toHaveAttribute('aria-pressed','true');
    await expect(draft).toHaveValue(exactDraft);
    evidence.settledFocus=await focusState(page);
    assert.deepEqual(evidence.settledFocus,beforeReceipt,'receipt did not move focus');
    assert.equal(await page.evaluate(()=>window.reactionFixture.focus.length),beforeFocusEvents,'no transient receipt-driven focus');
    if(scenario==='pointer'){
     const events=await page.evaluate(()=>window.reactionFixture.focus);
     assert.ok(!events.some(event=>event.label===trigger),'pointer did not move focus to a reaction trigger');
    }else if(scenario==='newer draft focus')await expect(draft).toBeFocused();
    else if(scenario==='chat switch'||scenario==='message removed')await expect(page.getByRole('button',{name:beforeReceipt.label,exact:true})).toBeFocused();
    assert.equal(await page.evaluate(()=>window.reactionFixture.calls.length),1,'no retries or unrelated actions');
    assert.deepEqual(pageErrors,[]);
    assert.deepEqual(unexpectedRequests,[]);
    if(scenario!=='pointer'){
     const {outline,...focus}=evidence.pendingFocus;
     assert.deepEqual(focus,{tag:'BUTTON',label:trigger,message:'first',focusVisible:true,hit:true},'keyboard removal keeps focus on the same message');
     assert.notEqual(outline,'none','the focused trigger has a visible outline');
    }
    evidence.pass=true;
   }catch(error){evidence.pass=false;evidence.failure=error.message}
   finally{await page.close();console.log(JSON.stringify(evidence))}
  }
 }
}finally{
 try{await browser?.close()}finally{await vite?.close()}
 console.log(JSON.stringify({browserClosed:!!browser&&!browser.isConnected(),viteClosed:!!vite&&!vite.httpServer?.listening}));
}
assert.equal(results.filter(result=>!result.pass).length,0,'all reaction removal focus cases pass');