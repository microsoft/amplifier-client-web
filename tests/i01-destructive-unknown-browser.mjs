// Negative recovery characterization, never a deletion/recovery PASS.
// The only producer is memory-only and forbids any second mutation.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {chromium,expect} from '@playwright/test';
const output=resolve(process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/i01-destructive-characterization');
await mkdir(output,{recursive:true});
const bundled=await build({stdin:{resolveDir:process.cwd(),loader:'jsx',contents:`
 import React from 'react';import {createRoot} from 'react-dom/client';
 import {ChatDelete} from './src/chat-delete';import {WorkspaceCleanup,StorageSettings} from './src/storage-settings';
 import {unknownPeer,identities} from './tests/i01-destructive-unknown-fixture.mjs';
 const root=createRoot(document.getElementById('root'));let generation=0;
 function Host({kind,peer}){
  const [visible,setVisible]=React.useState(true);
  return <main data-kind={kind}>
   <button onClick={()=>setVisible(false)} disabled={!visible}>Close fixture review</button>
   <button onClick={()=>setVisible(true)} disabled={visible}>Reopen fixture review</button>
   {visible&&<div data-mounted-review>{kind==='chat'?<ChatDelete id={identities.chat} detailedReview act={peer.dispatch} cancel={()=>setVisible(false)} onDeleted={()=>peer.state.successCallbacks++}/>:
    kind==='workspace'?<WorkspaceCleanup id={identities.workspace} act={peer.act} onDone={()=>peer.state.successCallbacks++}/>:<StorageSettings act={peer.act}/>}</div>}
  </main>;
 }
 window.show=kind=>{const peer=unknownPeer(kind);window.peer=peer;root.render(<Host key={++generation} {...{kind,peer}}/>)};
 window.fixtureReady=true;
`},bundle:true,write:false,format:'iife',platform:'browser',resolveExtensions:['.js','.jsx','.json'],loader:{'.css':'empty'}});
const denied=[];
const server=createServer((req,res)=>{
 if(req.method==='GET'&&req.url==='/fixture.js'){res.setHeader('Content-Type','application/javascript');res.end(bundled.outputFiles[0].text);return}
 if(req.method==='GET'&&req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script src="/fixture.js"></script>');return}
 if(req.url==='/favicon.ico'){res.writeHead(204);res.end();return}
 denied.push({method:req.method,path:req.url});res.writeHead(403);res.end('I01 fixture refuses real API/effect');
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const origin=`http://127.0.0.1:${server.address().port}`;
const report={kind:'I01_NEGATIVE_DOM_CHARACTERIZATION_NOT_RECOVERY_ACCEPTANCE',cases:[],pageErrors:[],limits:[
 'No actual deletion, backup, filesystem, provider or Global writes; private loopback production components with an effect-refusing memory-only producer.',
 'An observed unsafe fresh-preview emission after UNKNOWN is characterized, NOT a successful recovery or negative effect proof.',
 'Original identity and token are retained only by the external test ledger, not a new client recovery facility. No journaling or backend protocol was added.',
 'Native unstyled DOM at1440/390 is not visual/AT/paired-host acceptance.',
]};
let browser;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,args:['--disable-dev-shm-usage']});
 for(const width of [1440,390]){
  const context=await browser.newContext({viewport:{width,height:1000}});
  await context.route('**/*',route=>{
   if(new URL(route.request().url()).origin===origin)return route.continue();
   denied.push({method:route.request().method(),path:'external-origin'});return route.abort();
  });
  const page=await context.newPage();page.on('pageerror',error=>report.pageErrors.push(error.message));
  await page.goto(origin);await page.waitForFunction(()=>window.fixtureReady);
  const proof=()=>page.evaluate(()=>window.peer.proof());
  const button=name=>page.getByRole('button',{name,exact:true});
  async function review(kind,afterUnknown=false){
   if(kind==='workspace')await button('Review workspace file cleanup').click();
   if(kind==='backup'){
    await page.getByRole('button',{name:/^Private backups/}).click();
    await page.getByRole('button',{name:'Review cleanup for Inert I01 backup',exact:true}).click();
    await button('Review backup contents').click();
   }
   if(kind==='chat')await expect(afterUnknown?page.getByRole('alert'):button('Delete permanently')).toBeVisible();
  }
  try{
   for(const kind of ['chat','backup','workspace']){
    const row={id:`I01.DOM.${kind}.unknown409.remount@${width}`,options:{kind,viewport:{width,height:1000},response:{status:409,unconfirmed:true}},expected:'Record original args/token/client-ID absence, mounted behavior and fresh-preview emission after close/remount with original UNKNOWN; never issue another mutation or qualify recovery.',status:'RUNNING'};report.cases.push(row);
    try{
    await page.evaluate(kind=>window.show(kind),kind);await expect(page.locator('[data-kind]')).toHaveAttribute('data-kind',kind);await review(kind);
    if(kind==='workspace')await page.getByRole('textbox',{name:'Type workspace to confirm, or paste the full folder path',exact:true}).fill('workspace');
    await button(kind==='chat'?'Delete permanently':kind==='backup'?'Permanently delete backup':'Permanently delete workspace files').click();
    await expect(page.getByRole('alert')).toBeVisible();
    const original=(await proof()).original;
    assert.equal(original.componentSuppliedCommandId,null);assert.equal((await proof()).mutationAttempts,1);
    assert.deepEqual(original.args,{id:`inert-${kind}-I01`,confirmationToken:`inert-${kind}-preview-1`,...(kind==='workspace'?{confirmationPath:'/inert/I01/workspace'}:{})});
    const before=(await proof()).previews;
    if(kind==='workspace'){
     await expect(button('Review workspace file cleanup')).toBeDisabled();
     await expect(page.getByRole('alert')).toContainText('outcome is unknown');
     assert.equal((await proof()).previews,before);row.mountedFreshPreviewEmitted=false;
    }else{
     await button(kind==='chat'?'Review again':'Review backup contents').click();
     assert.equal((await proof()).previews,before+1);row.mountedFreshPreviewEmitted=true;
    }
    // Visible outer fixture control represents closing/unmounting the owning
    // dialog/page; reopening creates a new production component instance.
    await button('Close fixture review').click();await expect(page.locator('[data-mounted-review]')).toHaveCount(0);
    const beforeRemount=(await proof()).calls.length;
    await button('Reopen fixture review').click();await review(kind,true);
    const after=await proof();
    assert.ok(after.calls.slice(beforeRemount).some(c=>c.name===windowPreview(kind)&&c.afterUnknown));
    assert.equal(after.mutationAttempts,1);assert.deepEqual(after.original,original);assert.equal(after.originalOutcome,'UNKNOWN');assert.deepEqual(after.blocked,[]);
    assert.equal(after.successCallbacks,0);
    await expect(page.getByRole('status').filter({hasText:/Backup removed|Workspace files deleted|chat has been removed/})).toHaveCount(0);
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(button(kind==='chat'?'Delete permanently':kind==='backup'?'Permanently delete backup':'Permanently delete workspace files')).toHaveCount(0);
    row.status='CHARACTERIZED_UNSUPPORTED_RECOVERY';
    row.observed={componentSuppliedCommandId:null,wireCommandId:'not observed at this component seam; public dispatch can generate one',mountedFreshPreviewEmitted:row.mountedFreshPreviewEmitted,remountFreshPreviewEmitted:true,producerRefusedFreshPreview:true,newDestructiveConfirmation:false,mutationAttempts:1,statusLookups:0,originalOutcome:'UNKNOWN',recoveryQualification:'UNSUPPORTED_EXACT_IDENTITY_STATUS_RECOVERY'};
    row.producer=after;
    }catch(error){row.status='CHARACTERIZATION_FAILED';row.error=error.message;throw error}
    finally{row.producer=await proof()}
   }
  }finally{await context.close()}
 }
 assert.deepEqual(report.pageErrors,[]);assert.deepEqual(denied,[]);
}finally{
 if(browser)await browser.close();await new Promise(done=>server.close(done));
 report.browserAndServerClosed=true;report.forbiddenNetworkAttempts=denied;
 await writeFile(output+'/result.json',JSON.stringify(report,null,2)+'\n');
}
function windowPreview(kind){return {chat:'session.deletePreview',backup:'storage.backupDeletePreview',workspace:'workspace.deleteFilesPreview'}[kind]}
console.log(JSON.stringify({report:output+'/result.json',negativeCharacterizations:report.cases.filter(c=>c.status==='CHARACTERIZED_UNSUPPORTED_RECOVERY').length,recoveryPasses:0,realEffects:0,pageErrors:report.pageErrors.length,browserAndServerClosed:true}));