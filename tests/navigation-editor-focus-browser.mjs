// Actual navigation components with synthetic local host receipts; no app/provider writes.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
const artifacts=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/ux-nav-focus-browser';
const results=[],errors=[];let server,browser;
const html=`<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div><script type="module">
import React from 'react';
import {createRoot} from 'react-dom/client';
import {NavigationEditor,useNavigationController} from '/src/shell/navigation-components.jsx';
import {WorkspaceRow} from '/src/workspace-explorer.jsx';
const h=React.createElement,listeners=new Set(),calls=[];
let state={view:{workSurface:'workspaces'},workspaces:[{id:'one',name:'My workspace',path:'/one'}],library:{workspaceCount:2},sharedHistory:{}};
let release,releaseClose,notify=()=>listeners.forEach(fn=>fn()),removed=false,showRow=true,changeContextOnClose=false,closeOutcome=null;
const host={instanceId:'workspaces',getSnapshot:()=>state,subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn)},dispatch:async(name,args)=>{
 calls.push([name,args]);
 if(name==='view.update'){
  const prior=state.view.workspaceDraft;
  state={...state,view:{...state.view,...args.patch,...(changeContextOnClose&&!args.patch.workspaceDraft?.mode?{workSurface:'workspace',workWorkspaceId:'other'}:{})}};notify();
  if(closeOutcome&&!args.patch.workspaceDraft?.mode){
   await new Promise(done=>{releaseClose=done});
   if(closeOutcome!=='accepted'){
    state={...state,view:{...state.view,workspaceDraft:prior}};notify();
    if(closeOutcome==='thrown')throw Error('Close transport failed');
    return {accepted:false,error:'Close refused'};
   }
  }
  return {accepted:true};
 }
 await new Promise(done=>{release=done});
 if(name==='workspace.remove'){removed=true;showRow=false}
 if(name==='workspace.rename')state={...state,workspaces:[{...state.workspaces[0],name:args.name}]};
 notify();return {accepted:true};
}};
function App(){
 const model=useNavigationController(host,'workspaces');
 const [away,setAway]=React.useState(false),[render,setRender]=React.useState(0);
 window.fixture={calls,release:()=>release?.(),releaseClose:()=>{const done=releaseClose;releaseClose=null;done?.()},closePending:()=>!!releaseClose,optimisticClose:outcome=>{closeOutcome=outcome},contextChange:()=>{state={...state,view:{...state.view,workSurface:'workspace',workWorkspaceId:'other'}};notify()},removeRow:()=>{showRow=false;setRender(n=>n+1)},removeOutside:()=>document.getElementById('outside')?.remove(),away:()=>setAway(true),back:()=>setAway(false),changeContextOnClose:()=>{changeContextOnClose=true},replaceDraft:(id='two')=>host.dispatch('view.update',{patch:{workspaceDraft:{mode:'rename',id,name:'Newer draft'}}})};
 return h('div',{'data-part':'work-browser'},h('h1',{tabIndex:-1,'data-workspace-editor-fallback':true},'Workspaces'),h('button',{id:'outside'},'Other control'),h('div',{id:'blank',style:{height:45,background:'#eee'}},'Blank page area'),
 !away&&h(NavigationEditor,{model}),
 showRow&&!removed&&h(WorkspaceRow,{row:{workspaceId:'one',path:'/one',name:state.workspaces[0].name},state,act:host.dispatch,open(){},newChat(){},browse(){},onEdit:model.setDraft,now:1}),away&&h('p',null,'Away destination'));
}
createRoot(document.getElementById('root')).render(h(App));
</script></body></html>`;
try{
 await mkdir(artifacts,{recursive:true});
 server=await createServer({configFile:false,appType:'custom',root:fileURLToPath(new URL('../',import.meta.url)),resolve:{extensions:['.mjs','.js','.mts','.ts','.jsx','.tsx','.json']},plugins:[{name:'navigation-focus-fixture',resolveId(id){if(id==='/__nav_focus.jsx')return '\0nav-focus'},load(id){if(id==='\0nav-focus')return html.split('<script type="module">')[1].split('</script>')[0]}}],server:{host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{include:['react','react-dom/client']}});
 server.middlewares.use('/__focus_fixture',(req,res)=>{res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><body><div id="amp-one"><div id="root"></div></div><script type="module" src="/__nav_focus.jsx"></script></body></html>')});await server.listen();
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||'/usr/bin/chromium',args:['--disable-dev-shm-usage']});
 const url='http://127.0.0.1:'+server.httpServer.address().port+'/__focus_fixture';
 const cases=['rename-cancel','remove-cancel','save-delayed','save-outside-focus','save-outside-blank','save-outside-removed','save-navigate','save-removed-invoker','remove-success','save-newer-draft','save-newer-outside-focus','save-newer-outside-blank','save-context-close','save-outside-before-newer-focus','save-outside-before-newer-blank','save-outside-before-newer-removed','save-outside-before-newer-batched','save-outside-before-newer-twice',...['save','cancel'].flatMap(action=>['accepted','refused','thrown'].map(outcome=>action+'-optimistic-'+outcome)),...['outside-focus','outside-blank','newer','context','unmount'].map(change=>'save-optimistic-accepted-'+change),'cancel-optimistic-accepted-outside-before-newer',...['refused','thrown'].map(outcome=>'cancel-optimistic-'+outcome+'-context-retry')].filter(name=>!process.env.FOCUS_CASE||name===process.env.FOCUS_CASE);
 for(const name of cases){
  const context=await browser.newContext({viewport:{width:name.endsWith('cancel')?390:1440,height:1000}});
  try{
   const page=await context.newPage();page.on('pageerror',error=>errors.push({name,message:error.message}));await page.goto(url);const trigger=page.getByRole('button',{name:'Details and actions for My workspace',exact:true});
   await trigger.waitFor();await trigger.press('Enter');
   await page.getByRole('button',{name:name.startsWith('remove')?'Remove workspace':'Rename',exact:true}).click();
   const form=page.locator('.a-nav-form');await expect(form).toHaveCount(1);
   await expect(name.startsWith('remove')?page.getByRole('button',{name:'Cancel navigation edit'}):form.locator('input')).toBeFocused();
   if(name.includes('-optimistic-')){
    const outcome=name.split('-')[2];
    const returnTarget=page.getByRole('button',{name:'Details and actions for '+(name.startsWith('save')?'Saved name':'My workspace')});
    await page.evaluate(outcome=>window.fixture.optimisticClose(outcome),outcome);
    if(name.startsWith('save')){
     await form.locator('input').fill('Saved name');await form.locator('button[type=submit]').click();
     await page.evaluate(()=>window.fixture.release());
    }else await page.getByRole('button',{name:'Cancel navigation edit'}).click();
    await expect.poll(()=>page.evaluate(()=>window.fixture.closePending())).toBe(true);
    await expect(form).toHaveCount(1);
    await expect(form).toHaveAttribute('aria-busy','true');
    assert.notEqual(await returnTarget.evaluate(n=>n===document.activeElement),true,'No return on optimistic empty projection before close ACK');
    if(name.endsWith('-outside-focus'))await page.getByRole('button',{name:'Other control'}).focus();
    if(name.endsWith('-outside-blank'))await page.locator('#blank').click();
    if(name.endsWith('-newer'))await page.evaluate(()=>window.fixture.replaceDraft());
    if(name.endsWith('-context'))await page.evaluate(()=>window.fixture.contextChange());
    if(name.endsWith('-unmount'))await page.evaluate(()=>window.fixture.away());
    if(name.endsWith('-outside-before-newer')){await page.getByRole('button',{name:'Other control'}).focus();await page.evaluate(()=>window.fixture.replaceDraft())}
    if(name.endsWith('-context-retry'))await page.evaluate(()=>window.fixture.contextChange());
    await page.evaluate(()=>window.fixture.releaseClose());
    if(outcome==='accepted'){
     if(name.endsWith('-newer'))await expect(form.locator('input')).toHaveValue('Newer draft');
     else await expect(form).toHaveCount(0);
     if(name.endsWith('-outside-focus'))await expect(page.getByRole('button',{name:'Other control'})).toBeFocused();
     else if(name.endsWith('-outside-before-newer'))await expect(page.getByRole('button',{name:'Other control'})).toBeFocused();
     else if(['-outside-blank','-context','-unmount'].some(suffix=>name.endsWith(suffix)))assert.equal(await page.evaluate(()=>document.activeElement===document.body),true);
     else if(!name.endsWith('-newer'))await expect(page.getByRole('button',{name:'Details and actions for '+(name.startsWith('save')?'Saved name':'My workspace')})).toBeFocused();
    }else{
     await expect(form).toHaveCount(1);
     if(!name.endsWith('-context-retry'))await expect(form.getByRole('alert')).toContainText('The editor could not close');
     assert.equal(await returnTarget.evaluate(n=>n===document.activeElement),false,'Refused/thrown close never returns to invoker');
     if(!name.endsWith('-context-retry'))await expect(page.getByRole('button',{name:'Cancel navigation edit'})).toBeFocused();
     else{
      await expect(form.getByRole('alert')).toHaveCount(0);
      await page.evaluate(()=>window.fixture.optimisticClose(null));
      await page.getByRole('button',{name:'Cancel navigation edit'}).click();
      await expect(form).toHaveCount(0);
     }
    }
    assert.equal(await page.evaluate(()=>window.fixture.calls.filter(([name,args])=>name==='view.update'&&!args.patch.workspaceDraft?.mode).length),name.endsWith('-context-retry')?2:1);
   }else if(name.endsWith('cancel')){
    await page.getByRole('button',{name:'Cancel navigation edit'}).press('Enter');await expect(form).toHaveCount(0);await expect(trigger).toBeFocused();
   }else{
    if(!name.startsWith('remove'))await form.locator('input').fill('Saved name');
    await form.locator('button[type=submit]').click();await expect(form).toHaveAttribute('aria-busy','true');
    if(name==='save-outside-focus')await page.getByRole('button',{name:'Other control'}).focus();
    if(name==='save-outside-blank')await page.locator('#blank').click();
    if(name==='save-outside-removed'){await page.getByRole('button',{name:'Other control'}).focus();await page.evaluate(()=>window.fixture.removeOutside())}
    if(name==='save-navigate')await page.evaluate(()=>window.fixture.away());
    if(name==='save-removed-invoker')await page.evaluate(()=>window.fixture.removeRow());
    if(name.startsWith('save-newer-'))await page.evaluate(()=>window.fixture.replaceDraft());
    if(name==='save-outside-before-newer-focus'){await page.getByRole('button',{name:'Other control'}).focus();await page.evaluate(()=>window.fixture.replaceDraft())}
    if(name==='save-outside-before-newer-blank'){await page.locator('#blank').click();await page.evaluate(()=>window.fixture.replaceDraft())}
    if(name==='save-outside-before-newer-removed'){await page.getByRole('button',{name:'Other control'}).focus();await page.evaluate(()=>{window.fixture.removeOutside();return window.fixture.replaceDraft()})}
    if(name==='save-outside-before-newer-batched'){await page.getByRole('button',{name:'Other control'}).focus();await page.evaluate(()=>{window.fixture.replaceDraft();window.fixture.release()})}
    if(name==='save-outside-before-newer-twice'){await page.getByRole('button',{name:'Other control'}).focus();await page.evaluate(()=>window.fixture.replaceDraft());await page.evaluate(()=>window.fixture.replaceDraft('three'))}
    if(name==='save-newer-outside-focus')await page.getByRole('button',{name:'Other control'}).focus();
    if(name==='save-newer-outside-blank')await page.locator('#blank').click();
    if(name==='save-context-close')await page.evaluate(()=>window.fixture.changeContextOnClose());
    await page.evaluate(()=>window.fixture.release());
    if(name.startsWith('save-newer-')||name.startsWith('save-outside-before-newer-')){
     await expect(form.locator('input')).toHaveValue('Newer draft');
     if(name==='save-newer-draft')await expect(form.locator('input')).toBeFocused();
     if(name==='save-newer-outside-focus')await expect(page.getByRole('button',{name:'Other control'})).toBeFocused();
     if(name==='save-newer-outside-blank')assert.equal(await page.evaluate(()=>document.activeElement===document.body),true);
     if(name==='save-outside-before-newer-focus')await expect(page.getByRole('button',{name:'Other control'})).toBeFocused();
     if(name==='save-outside-before-newer-blank')assert.equal(await page.evaluate(()=>document.activeElement===document.body),true);
     if(name==='save-outside-before-newer-removed')assert.equal(await page.evaluate(()=>document.activeElement===document.body),true);
     if(['save-outside-before-newer-batched','save-outside-before-newer-twice'].includes(name))await expect(page.getByRole('button',{name:'Other control'})).toBeFocused();
    }else{
     await expect(form).toHaveCount(0);
     if(name==='save-delayed')await expect(page.getByRole('button',{name:'Details and actions for Saved name'})).toBeFocused();
     if(['save-removed-invoker','remove-success'].includes(name))await expect(page.getByRole('heading',{name:'Workspaces',exact:true})).toBeFocused();
     if(name==='save-outside-focus')await expect(page.getByRole('button',{name:'Other control'})).toBeFocused();
     if(['save-outside-blank','save-outside-removed','save-navigate','save-context-close'].includes(name))assert.equal(await page.evaluate(()=>document.activeElement===document.body),true,'No return to any control or fallback after user movement/navigation');
    }
   }
   const actionCount=await page.evaluate(()=>window.fixture.calls.filter(([name])=>name==='workspace.rename'||name==='workspace.remove').length);
   assert.equal(actionCount,name.endsWith('cancel')||name.startsWith('cancel-')?0:1);
   await page.screenshot({path:artifacts+'/'+name+'.png',mask:[page.locator('input,textarea,[contenteditable]')]});
   results.push({name,passed:true,actionCount,focus:await page.evaluate(()=>({tag:document.activeElement.tagName,name:document.activeElement.getAttribute('aria-label')||document.activeElement.textContent.trim()}))});
  }finally{await context.close()}
 }
 assert.deepEqual(errors,[]);console.log(JSON.stringify({results,errors}));
}finally{
 if(browser)await browser.close();if(server)await server.close();await writeFile(artifacts+'/result.json',JSON.stringify({results,errors},null,2));
}
