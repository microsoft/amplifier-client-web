// Real Questions + shared MarkdownComposer, native Playwright keys/file chooser
// and browser clipboard events, against a literal synthetic HTTP peer.
// Not actual-host/runtime/provider/OS-clipboard/physical-IME qualification.
import {createServer} from 'node:http';
import {spawnSync} from 'node:child_process';
import {chromium,expect} from '@playwright/test';
import {readFile,mkdir,mkdtemp,readdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,extname} from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {runQuestionReturnParity} from './question-compose-return-parity.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),output=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/question-compose-browser';
const report={tier:'real production components + synthetic literal HTTP question peer',checks:[],failures:[],privacy:'only booleans/counts/source hashes; no drafts, base64, bodies, filenames or error excerpts retained'};
const sets=new Map(),receipts=new Map(),custodians=new Map(),counts={uploads:0,answers:0,ordinary:0},lost={answer:false,upload:false};
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==','base64');
const key=(source,args)=>JSON.stringify([source.host,custodians.get(source.client)||source.client,args.sessionId,args.questionId||args.id,args.contentRevision||1]);
const bind=args=>({sessionId:args.sessionId,questionId:args.questionId,contentRevision:args.contentRevision});
let peerHistory='fixture-history';
// Same maintained Vite library build, but isolated in an exited compiler owner.
// This is a component fixture, never a product artifact or a replacement editor.
if(process.argv[2]==='--compile'){
 const {build}=await import('vite');
 try{
  await build({root,configFile:false,publicDir:false,logLevel:'warn',define:{'process.env.NODE_ENV':JSON.stringify('production')},
   build:{outDir:process.argv[3],emptyOutDir:false,minify:false,target:'esnext',
    lib:{entry:resolve(root,'tests/fixtures/question-compose.jsx'),formats:['es'],fileName:()=> 'fixture.js',cssFileName:'fixture'},
    rollupOptions:{output:{inlineDynamicImports:true}}}});
 }finally{const compiler=await import('esbuild');compiler.stop();}
 process.exit(0);
}
let browser,server,context;
try{
 await mkdir(output,{recursive:true});
 const destination=await mkdtemp(resolve(output,'compiled-'));
 const compiled=spawnSync(process.execPath,['--v8-pool-size=1',fileURLToPath(import.meta.url),'--compile',destination],{encoding:'utf8',maxBuffer:1024*1024});
 if(compiled.status!==0)throw Error('Fixture compilation failed before browser launch; compiler output hash '+createHash('sha256').update(compiled.stdout+compiled.stderr).digest('hex'));
 report.compilation={kind:'static component fixture, not product build',compilerOwnerExitedBeforeBrowser:true,assets:{}};
 async function hashOutputs(directory,prefix=''){
  for(const entry of await readdir(directory,{withFileTypes:true})){
   const name=prefix+entry.name,path=resolve(directory,entry.name);
   if(entry.isDirectory())await hashOutputs(path,name+'/');
   else if(entry.isFile())report.compilation.assets[name]=createHash('sha256').update(await readFile(path)).digest('hex');
   else throw Error('Unexpected non-file in finite compiled fixture');
  }
 }
 await hashOutputs(destination);
 const types={'.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.woff':'font/woff','.svg':'image/svg+xml','.png':'image/png'};
 server=createServer((req,res)=>{void (async()=>{
   if(req.url==='/question-compose-fixture'){
    res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="fixture-root"></div><script type="module" src="/fixture.js"></script>');return;
   }
   if(req.url==='/api/clients/attach'){
    let raw='';for await(const chunk of req)raw+=chunk;
    const {clientId,resumeClientId}=JSON.parse(raw);
    const resumed=custodians.has(resumeClientId)?resumeClientId:null;
    custodians.set(clientId,custodians.get(resumeClientId)||clientId);
    res.setHeader('Content-Type','application/json');res.setHeader('X-Amplifier-History-Scope','fixture-history');
    res.end(JSON.stringify({clientId,resumedClientId:resumed,hostInstanceId:'fixture-host',historyScope:'fixture-history'}));return;
   }
   if(req.url==='/question-peer/auth'){peerHistory=peerHistory==='fixture-history'?'replacement-history':'fixture-history';res.setHeader('Content-Type','application/json');res.end(JSON.stringify({accepted:true,historyScope:peerHistory}));return;}
   if(req.url==='/api/state'){res.setHeader('Content-Type','application/json');res.setHeader('X-Amplifier-History-Scope',peerHistory);res.end('{}');return;}
   if(req.url?.startsWith('/api/attachments/')){
    if(!new URL(req.url,'http://fixture').searchParams.get('clientId')){res.statusCode=404;res.end();return;}
    res.setHeader('Content-Type','image/png');res.end(png);return;
   }
   if(req.url!=='/api/actions'){
    const path=new URL(req.url,'http://fixture').pathname,file=resolve(destination,'.'+decodeURIComponent(path));
    if(!['GET','HEAD'].includes(req.method)||!file.startsWith(destination+'/')){res.writeHead(404);res.end();return;}
    try{const bytes=await readFile(file);res.setHeader('Content-Type',types[extname(file)]||'application/octet-stream');res.end(req.method==='HEAD'?undefined:bytes);}
    catch{res.writeHead(404);res.end();}
    return;
   }
   let raw='';for await(const chunk of req)raw+=chunk;
   const {action,args,id,source}=JSON.parse(raw),meta={id},identity=key(source,args),rows=sets.get(identity)||[];
   const reply=value=>{res.setHeader('Content-Type','application/json');res.setHeader('X-Amplifier-History-Scope',peerHistory);res.end(JSON.stringify(value));};
   if(!action.startsWith('question.')){counts.ordinary++;reply({accepted:false});return;}
   if(action==='question.attachment.list'){reply({accepted:true,result:{...bind(args),attachments:rows}});return;}
   if(action==='question.attachment.add'){
    const command=identity+meta.id;
    if(receipts.has(command)){reply(receipts.get(command));return;}
    counts.uploads++;
    const attachmentId=createHash('sha256').update(args.uploadId).digest('hex').slice(0,32);
    const item={id:attachmentId,name:args.name,size:png.length,mime:'image/png',url:'/api/attachments/'+attachmentId};
    const next=[...rows,item];sets.set(identity,next);
    const receipt={accepted:true,result:{...bind(args),uploadId:args.uploadId,attachment:item,attachments:next}};
    receipts.set(command,receipt);
    if(lost.upload){lost.upload=false;res.statusCode=503;reply({unconfirmed:true});return;}
    reply(receipt);return;
   }
   if(action==='question.attachment.status'){
    const receipt=receipts.get(identity+args.uploadId);
    reply({accepted:true,result:{...bind(args),status:receipt?'attached':'not_found',attachment:receipt?.result.attachment}});return;
   }
   if(action==='question.attachment.remove'){
    const next=rows.filter(row=>row.id!==args.id);sets.set(identity,next);
    reply({accepted:true,result:{...bind(args),attachments:next}});return;
   }
   if(action==='question.answer'){
    const command=identity+meta.id;
    if(receipts.has(command)){reply(receipts.get(command));return;}
    counts.answers++;
    const attachments=(args.attachmentIds||[]).map(id=>rows.find(item=>item.id===id));
    assert.ok(attachments.every(Boolean),'all IDs belong to the question/client');
    const question={id:args.id,prompt:'Synthetic question '+args.id,required:true,status:'answered',revision:2,contentRevision:1,allowFreeText:true,options:[],answer:{text:args.optionId?'Keep option':args.text,questionRevision:1,attachments},delivery:{status:'accepted'}};
    const receipt={accepted:true,result:{question}};receipts.set(command,receipt);
    if(lost.answer){lost.answer=false;res.statusCode=503;reply({unconfirmed:true});return;}
    reply(receipt);return;
   }
   reply({accepted:false});
  })().catch(()=>{if(!res.headersSent)res.writeHead(500);res.end();});});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 const origin=`http://127.0.0.1:${server.address().port}`;
 browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),args:['--disable-dev-shm-usage']});
 context=await browser.newContext({viewport:{width:1000,height:1000}});
 const page=await context.newPage();
 // No real host route is available to this scene.
 await page.route('**/api/**',route=>/\/api\/(?:attachments\/|clients\/attach|actions$|state$)/.test(route.request().url())?route.continue():route.abort());
 await page.goto(origin+'/question-compose-fixture');
 const card=id=>page.locator(`[data-question-id="${id}"]`),editor=id=>card(id).getByRole('textbox',{name:new RegExp(`Your answer:.*\\(${id}\\)`)}),submit=id=>card(id).getByRole('button',{name:'Submit answer',exact:true});
 if(process.env.QUESTION_RETURN_PARITY_ONLY==='1'){
  report.returnParity=await runQuestionReturnParity(page);
  report.checks.push(...report.returnParity.checks);
 }else{
 await expect(editor('one')).toBeVisible();await expect(submit('one')).toBeDisabled();
 await editor('one').pressSequentially('Synthetic **bold**');
 await editor('one').press('Shift+Enter');await editor('one').pressSequentially('second line');
 await expect.poll(()=>Promise.resolve(counts.answers)).toBe(0);
 await page.getByLabel('Return key',{exact:true}).selectOption('newline');
 await editor('one').press('Enter');await expect.poll(()=>Promise.resolve(counts.answers)).toBe(0);
 await page.getByLabel('Return key',{exact:true}).selectOption('automatic');
 report.checks.push({name:'same Return preference/Shift+Enter without sending ordinary or question content',pass:true});
 // Use real input/file chooser and then a separate clipboard paste. The editor
 // itself interprets the event; no callback to its onFiles is invoked by tests.
 const chooser=page.waitForEvent('filechooser');await card('one').getByRole('button',{name:'Attach files',exact:true}).click();
 await (await chooser).setFiles([{name:'Synthetic chooser.png',mimeType:'image/png',buffer:png}]);
 await expect.poll(()=>Promise.resolve(counts.uploads)).toBe(1);
 lost.upload=true;
 await editor('one').evaluate((node,base64)=>{
  const transfer=new DataTransfer();
  transfer.items.add(new File([Uint8Array.from(atob(base64),value=>value.charCodeAt(0))],'Synthetic paste.png',{type:'image/png'}));
  node.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:transfer}));
 },png.toString('base64'));
 await expect(card('one').getByRole('button',{name:'Check upload',exact:true})).toBeVisible();
 await expect(submit('one')).toBeDisabled();
 await card('one').getByRole('button',{name:'Check upload',exact:true}).click();
 await expect(card('one').locator('.a-attachment')).toHaveCount(2);
 await expect(submit('one')).toBeEnabled();assert.equal(counts.uploads,2);
  await editor('one').evaluate((node,base64)=>{
   const transfer=new DataTransfer();
   for(let index=0;index<2;index++)transfer.items.add(new File([Uint8Array.from(atob(base64),value=>value.charCodeAt(0))],`Synthetic repeat ${index}.png`,{type:'image/png'}));
   node.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:transfer}));
  },png.toString('base64'));
  await expect(card('one').locator('.a-attachment')).toHaveCount(4);
  await expect(submit('one')).toBeEnabled();assert.equal(counts.uploads,4);
  report.phase='image-preview';
  const original=card('one').locator('.a-attachment').filter({has:page.getByRole('button',{name:'Preview Synthetic chooser.png',exact:true})});
  await expect(original).toHaveCount(1);
  await expect.poll(async()=>(await original.locator('img').boundingBox())?.width||0).toBeGreaterThanOrEqual(40);
  await original.locator('.a-attachment-preview-name').click();
  await expect(page.getByRole('dialog',{name:'Image preview',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'100%',exact:true})).toBeEnabled();
  await page.getByRole('button',{name:'Close image preview',exact:true}).click();
  await card('one').locator('[data-question-compose]').evaluate((node,base64)=>{
   const transfer=new DataTransfer();transfer.items.add(new File([Uint8Array.from(atob(base64),value=>value.charCodeAt(0))],'Synthetic dropped.png',{type:'image/png'}));
   for(const type of ['dragenter','dragover','drop'])node.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:transfer}));
  },png.toString('base64'));
  await expect(card('one').locator('.a-attachment')).toHaveCount(5);
  assert.equal((await page.evaluate(()=>window.questionFixture.snapshot())).normalFiles,0);
 report.checks.push({name:'file chooser + repeated paste queue + lost ACK passive status; no duplicate upload',pass:true});
 lost.answer=true;await submit('one').click();
 await expect(editor('one')).toHaveAttribute('aria-readonly','true');
 await editor('one').evaluate((node,base64)=>{
  const transfer=new DataTransfer();transfer.items.add(new File([Uint8Array.from(atob(base64),value=>value.charCodeAt(0))],'Locked synthetic.png',{type:'image/png'}));
  node.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer}));
 },png.toString('base64'));
 assert.equal(counts.uploads,5);assert.equal((await page.evaluate(()=>window.questionFixture.snapshot())).normalFiles,0);
 await card('one').getByRole('button',{name:'Confirm saved answer',exact:true}).click();
 await expect(card('one').locator('.a-question-result .a-attachment')).toHaveCount(5);
 assert.equal(counts.answers,1);
 assert.equal(await page.getByRole('textbox',{name:'Message Amplifier',exact:true}).innerText(),'Ordinary chat draft');
 report.checks.push({name:'exact question answer lost ACK stable command + Markdown/media history; ordinary draft untouched',pass:true});
 await card('two').getByText('Write a different answer',{exact:true}).click();
 await editor('two').pressSequentially('Alternative synthetic draft');
 await card('two').getByRole('button',{name:'Keep option',exact:true}).click();
 assert.equal(counts.answers,1);
 await card('two').getByRole('button',{name:'Keep writing',exact:true}).click();
 await page.reload();
 await card('two').getByText('Write a different answer',{exact:true}).waitFor();
 await expect(editor('two')).toHaveText('Alternative synthetic draft');
 report.checks.push({name:'actual page client rotation + successful attach observation retains private question text',pass:true});
 await editor('two').press('ControlOrMeta+A');await editor('two').press('Backspace');
 const chooserTwo=page.waitForEvent('filechooser');await card('two').getByRole('button',{name:'Attach files',exact:true}).click();
 await (await chooserTwo).setFiles([{name:'Only image.png',mimeType:'image/png',buffer:png}]);
 await expect(submit('two')).toBeEnabled();await submit('two').click();
 await expect(card('two').locator('.a-question-result .a-attachment')).toHaveCount(1);
 report.checks.push({name:'choice does not silently consume alternate draft + attachments-only answer',pass:true});
 for(const patch of [{client:'second-client'},{session:'other-chat'},{host:'other-host'}]){
  await page.evaluate(patch=>window.questionFixture.source(patch),patch);
  await expect(editor('one')).toBeVisible();await expect(editor('one')).toHaveText('');
  await expect(card('one').locator('.a-attachment')).toHaveCount(0);
 }
 // Only code consumes unmodified desktop Enter. Lists/quotes follow ordinary
 // Send semantics; the direct two-editor sentinel below owns that comparison.
 for(const text of ['```js\nconst test = 1;\n```']){
  await editor('one').press('ControlOrMeta+A');await editor('one').press('Backspace');
  await editor('one').evaluate((node,text)=>{
   const transfer=new DataTransfer();transfer.setData('text/plain',text);
   node.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:transfer}));
  },text);
  await editor('one').press('Enter');
  assert.equal(counts.answers,2);
 }
 await editor('one').press('ControlOrMeta+A');await editor('one').press('Backspace');
 await editor('one').pressSequentially('Plain desktop answer');
 await editor('one').press('Enter');
 await expect.poll(()=>Promise.resolve(counts.answers)).toBe(3);
 report.checks.push({name:'native plain desktop Enter answers question; code Enter edits only',pass:true});
 // Hold the actual shared FileReader, change authentication through the real
 // request observer, then release it. Neither the old hook nor the parent drop
 // handler may turn those bytes into an ordinary/new-account upload.
 await page.evaluate(()=>{
  window.questionFixture.source({session:'auth-reader-chat'});
  const read=FileReader.prototype.readAsDataURL;window.heldQuestionReads=[];
  FileReader.prototype.readAsDataURL=function(file){
   const reader=this,loaded=reader.onload;
   let settle;const settled=new Promise(resolve=>settle=resolve);
   reader.onload=function(event){
    loaded.call(this,event); // resolves the actual shared readAttachment promise
    // Its awaiting upload continuation is queued by loaded() before this
    // marker. With the invalidated owner it must settle without a POST.
    queueMicrotask(()=>settle());
   };
   reader.addEventListener('error',()=>settle(),{once:true});
   window.heldQuestionReads.push({run:()=>read.call(reader,file),settled});
  };
  window.releaseQuestionReads=async()=>{
   FileReader.prototype.readAsDataURL=read;
   const held=window.heldQuestionReads.splice(0);held.forEach(item=>item.run());
   await Promise.all(held.map(item=>item.settled));
  };
 });
 await expect(editor('one')).toBeVisible();
 const beforeAuthUploads=counts.uploads;
 const heldChooser=page.waitForEvent('filechooser');await card('one').getByRole('button',{name:'Attach files',exact:true}).click();
 await (await heldChooser).setFiles([{name:'Held synthetic.png',mimeType:'image/png',buffer:png}]);
 await page.waitForFunction(()=>window.heldQuestionReads.length===1);
 await page.evaluate(()=>window.questionFixture.changeAccount());
 await page.evaluate(async()=>{window.questionFixture.ready();await window.releaseQuestionReads();});
 assert.equal(counts.uploads,beforeAuthUploads);
 await page.evaluate(()=>window.questionFixture.source({session:'auth-queued-chat'}));
 await expect(editor('one')).toBeVisible();
 await editor('one').pressSequentially('Queued synthetic answer');
 await page.evaluate(()=>window.questionFixture.holdPost());
 await submit('one').click();
 await page.evaluate(()=>window.questionFixture.changeAccount());
 const heldOutcomes=await page.evaluate(async()=>{window.questionFixture.ready();return await window.questionFixture.releasePost();});
 assert.deepEqual(heldOutcomes,[false],'the exact held dispatch settled as refused');
 assert.equal(counts.answers,3);
 report.checks.push({name:'actual held FileReader and queued question POST remain fenced after observed auth replacement and late baseline',pass:true});
 const snapshot=await page.evaluate(()=>window.questionFixture.snapshot());
 assert.equal(snapshot.normalSends,0);assert.equal(snapshot.normalFiles,0);assert.equal(counts.ordinary,0);
 report.checks.push({name:'two questions + client/chat/host isolation; no ordinary Send or attachment effects',pass:true});
 report.returnParity=await runQuestionReturnParity(page);
 report.checks.push(...report.returnParity.checks);
 }
 report.sourceHashes={};
 for(const path of ['src/questions.jsx','src/question-compose.js','src/question-compose.jsx','src/markdown-composer.jsx'])report.sourceHashes[path]=createHash('sha256').update(await readFile(root+path)).digest('hex');
}catch(error){
 report.failures.push({name:error?.name||'Error',phase:report.phase||'question-journey',counters:{...counts},messageHash:createHash('sha256').update(String(error?.message||error)).digest('hex')});
 process.exitCode=1;
}finally{
 await context?.close();await browser?.close();
 if(server){server.closeIdleConnections();await new Promise(resolve=>server.close(resolve));}
 await writeFile(output+'/result.json',JSON.stringify(report,null,2)+'\n');
 console.log(JSON.stringify({checks:report.checks.length,failures:report.failures.length,report:output+'/result.json'}));
}