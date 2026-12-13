// Production components/CSS with inert synthetic state; no actual host or native effects.
import {createServer,transformWithEsbuild} from 'vite';
import {chromium,webkit,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const output=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/amplifier-updates-ux';
const fixture=`
import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ConnectionNotice} from '/src/connection-notice.jsx';
import {UpdateSettings} from '/src/updates.jsx';
import {observeComposerLayout} from '/src/composer.js';
import '/src/reference.css';
import '/src/unified.css';
import '/src/work-shell.css';
import '/src/responsive-navigation.css';
import '/src/main-refresh.css';
import '/src/canvas-experience.css';
import '/src/compact-composer.css';
import '/src/settings-everyday.css';
const application={current:'0.143.11',latest:'v0.143.11',status:'current',releaseNotes:[]};
const ready={phase:'checked',lastCheck:100,application,currentStatus:{status:'current',title:'You’re up to date',detail:'Amplifier is ready.'}};
function App(){
 const [failure,setFailure]=useState({unconfirmed:true}),[archiveBanner,setArchiveBanner]=useState(false),[updates,setUpdates]=useState(ready),[focused,setFocused]=useState(false),[canvas,setCanvas]=useState(true);
 const editorRef=useRef(null);
 useEffect(()=>observeComposerLayout(editorRef.current),[]);
 window.calls??=[];window.nativeCalls??=[];
 window.fixture={banner:()=>setFailure({unconfirmed:true}),archive:setArchiveBanner,update:patch=>setUpdates({...ready,...patch}),focus:setFocused,canvas:setCanvas,
  finish:()=>window.finish?.({accepted:true})};
 const act=action=>{
  window.calls.push(action);
  if(action==='updates.check')return new Promise(resolve=>window.finish=resolve);
  return Promise.resolve({accepted:false});
 };
 const native={pending:'',state:{deviceName:'This Mac',appVersion:'0.1.28',connectedHost:{isLocal:true},
  updates:{canCheck:true,canCheckSilently:true}},perform:async action=>{window.nativeCalls.push(action)}};
 return <div id="amp-one" className="a-chat-shell a-approachable-shell" data-work-surface="chat" style={{'--canvas-width':'280px','--a-panel-gap':'9px','--a-navigation-top':'52px'}}>
  {archiveBanner&&<div className="a-alert" data-archive-notice role="status"><span>Archived · Previous chat</span></div>}
  <ConnectionNotice connected updates={updates} failure={failure} onDismiss={()=>setFailure(null)}/>
  <main className="a-layout" data-pane-layout="split" data-canvas-open={canvas} data-canvas-overlay="false">
   <section className="a-conversation"><header className="a-work-header">Updates fixture</header>
    <div className="a-messages"><UpdateSettings state={{view:{maintenanceDraft:{updatesExpanded:true,updateDiagnosticsExpanded:true}},updates,settings:{updates:{}}}} act={act} native={native}/></div>
    <form className="a-composer a-compact-composer"><div className="a-markdown-composer-host"><div ref={editorRef} contentEditable="true" className="a-markdown-composer" suppressContentEditableWarning>Ask Amplifier…</div></div><button type="button">Message</button></form>
   </section>
   <aside className="a-canvas-panel" data-focused={focused} hidden={!canvas}><div className="a-canvas-chrome">Canvas fixture</div></aside>
  </main>
 </div>;
}
createRoot(document.getElementById('root')).render(<App/>);
`;
const report={scope:'production components/CSS, synthetic state; not installed WKWebView/host/Sparkle acceptance',cases:[],errors:[]};
let vite,browser;
const settle=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
const geometry=page=>page.evaluate(()=>{
 const rect=selector=>{const r=document.querySelector(selector).getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:r.height}};
 return {layout:rect('.a-layout'),conversation:rect('.a-conversation'),canvas:rect('.a-canvas-panel')};
});
try{
 await mkdir(output,{recursive:true});
 vite=await createServer({configFile:false,root:fileURLToPath(new URL('../',import.meta.url)),
  server:{host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{include:['react','react-dom/client','react/jsx-runtime']},
  plugins:[{name:'updates-ux-fixture',
   resolveId:id=>id==='/updates-ux-fixture.jsx'?id:undefined,
   async load(id){if(id==='/updates-ux-fixture.jsx')return (await transformWithEsbuild(fixture,'updates-ux-fixture.jsx',{loader:'jsx',jsx:'automatic'})).code},
   configureServer(server){server.middlewares.use((req,res,next)=>{
    if(req.url!=='/updates-ux')return next();
    res.setHeader('Content-Type','text/html');
    res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}</style><div id="root"></div><script type="module" src="/updates-ux-fixture.jsx"></script>');
   })},
  }]});
 await vite.listen();
 for(const engine of [chromium,webkit]){
  browser=await engine.launch({headless:true});
  const page=await browser.newPage({viewport:{width:1280,height:900},colorScheme:'dark'});
  page.on('pageerror',error=>report.errors.push(error.message));
  await page.route('**/api/**',route=>route.abort('blockedbyclient'));
  await page.goto(vite.resolvedUrls.local[0]+'updates-ux');
  await expect(page.locator('[data-part="connection-notice"]')).toBeVisible();
  for(const width of [1280,700,390]){
   await page.setViewportSize({width,height:900});
   for(let cycle=0;cycle<3;cycle++){
    await page.evaluate(()=>window.fixture.banner());
    await expect(page.locator('[data-part="connection-notice"]')).toBeVisible();
    await settle(page);
    const before=await geometry(page);
    await page.getByRole('button',{name:'Dismiss connection notice'}).click();
    await expect(page.locator('[data-part="connection-notice"]')).toHaveCount(0);
    await settle(page);
    const after=await geometry(page);
    for(const value of [before,after]){
     assert.ok(Math.abs(value.conversation.bottom-value.layout.bottom)<1,JSON.stringify({width,value}));
     assert.ok(Math.abs(value.canvas.bottom-value.layout.bottom)<1,JSON.stringify({width,value}));
    }
    assert.ok(after.conversation.height>before.conversation.height,'Dismissal expands panes without a window resize');
    report.cases.push({engine:engine.name(),width,cycle,before,after});
   }
   await page.evaluate(()=>window.fixture.archive(true));
   await expect(page.locator('[data-archive-notice]')).toBeVisible();
   await settle(page);
   const withArchive=await geometry(page);
   await page.evaluate(()=>window.fixture.archive(false));
   await expect(page.locator('[data-archive-notice]')).toHaveCount(0);
   await settle(page);
   const afterArchive=await geometry(page);
   assert.ok(Math.abs(afterArchive.conversation.bottom-afterArchive.layout.bottom)<1,JSON.stringify({width,withArchive,afterArchive}));
   assert.ok(afterArchive.conversation.height>withArchive.conversation.height,'Self-closing archive banner lifts --a-composer-visible-panel-height');
  }
  await page.setViewportSize({width:1280,height:900});
  await page.evaluate(()=>window.fixture.focus(true));
  await settle(page);
  assert.equal(Math.round((await geometry(page)).canvas.height),848,'Focused Canvas keeps its viewport inset below the header');
  await page.evaluate(()=>{window.fixture.focus(false);window.fixture.canvas(false)});
  for(const width of [1280,390]){
   await page.setViewportSize({width,height:900});
   await page.evaluate(()=>window.fixture.update({}));
   const hero=page.locator('[data-part="application-update"]'),details=page.locator('[data-part="ecosystem-update-details"]');
   await expect(details).toHaveJSProperty('open',false);
   const height=await hero.evaluate(node=>node.getBoundingClientRect().height);
   const check=page.locator('button[data-action="updates.check"]');
   await check.click();
   await expect(check).toBeDisabled();
   await expect(page.locator('.a-update-steps')).toHaveCount(0);
   await expect(page.getByRole('button',{name:'Return to chat'})).toHaveCount(0);
   assert.equal(await hero.evaluate(node=>node.getBoundingClientRect().height),height,'Local checking preserves hero height');
   await page.evaluate(()=>window.fixture.finish());
   await expect(check).toBeDisabled();
   await page.evaluate(()=>window.fixture.update({phase:'checking',currentStatus:{status:'working',title:'Checking for updates',detail:'Checking the latest release.'}}));
   await expect(page.locator('.a-update-steps')).toHaveCount(0);
   assert.equal(await hero.evaluate(node=>node.getBoundingClientRect().height),height,'Server checking preserves hero height');
   await page.evaluate(()=>window.fixture.update({lastCheck:101}));
   await expect(check).toBeEnabled();
   await page.evaluate(()=>window.fixture.update({phase:'validating',currentStatus:{status:'working',title:'Updating Amplifier',detail:'Verifying the release.'}}));
   await expect(page.locator('.a-update-steps')).toBeVisible();
   await expect(page.getByRole('button',{name:'Return to chat'})).toBeVisible();
   await expect(details).toHaveJSProperty('open',false);
   await page.screenshot({path:output+'/'+engine.name()+'-'+width+'.png'});
  }
  assert.deepEqual(await page.evaluate(()=>window.calls),['updates.check','updates.check']);
  assert.deepEqual(await page.evaluate(()=>window.nativeCalls),['update-check-silent','update-check-silent']);
  await browser.close();browser=null;
 }
 assert.deepEqual(report.errors,[]);
 report.passed=true;
 console.log('Updates UX browser checks passed in Chromium and WebKit: pane resize, focused/narrow Canvas, stable check height, progress, collapsed details, opt-in silent check.');
}finally{
 await writeFile(output+'/result.json',JSON.stringify(report,null,2));
 await browser?.close();await vite?.close();
}