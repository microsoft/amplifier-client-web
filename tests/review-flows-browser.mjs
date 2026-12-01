// Production client components, synthetic loopback HTTP peer. No external effects.
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../',import.meta.url)),out=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/ux-review-browser';
await mkdir(out,{recursive:true});
const calls=[],cases=[],errors=[],links=[],notes=[];let server,browser,page;
const run=async(id,fn)=>{await fn();cases.push({id,status:'PASS',proof:'synthetic visible client + loopback HTTP sink'})};
const receipt=(result,patch)=>({accepted:true,...(result===undefined?{}:{result}),...(patch?{patch}:{})});
const snapshot={id:'snapshot-1',title:'Synthetic snapshot',contentHash:'a'.repeat(64),text:'Synthetic picnic plan\nBring sandwiches.',nextOffset:null};
const previews=new Map();let previewNumber=0;
const outputs=[{id:'diff',title:'Writing',kind:'git_review',version:1,revision:1,linked:true},{id:'file',title:'Writing',kind:'file',version:2,revision:1,linked:true}];
const release={id:'release-1',siteId:'site',manifestDigest:'d'.repeat(64),createdAt:'Synthetic time',files:[{path:'index.html',size:7,sha256:'f'.repeat(64)}],totalBytes:7};
const registry={targets:[{id:'loopback',kind:'loopback',label:'Synthetic loopback'}],selectedTargetId:'loopback'};
const inertSite={id:'site',status:'stopped',revision:1,releaseId:'release-1',previousReleaseId:'release-previous',accessPolicy:'loopback-only'};
const report={feedbackId:'report-1',requestId:'read-1',editableTitle:'Original report',editableBody:'Original details',title:'Original report',body:'Original details',state:'open',revision:'r1',url:'/synthetic-issue/1',comments:[],page:1,hasMore:false};
function action({action,args,mode}){
 if(mode==='failure'&&action!=='view.update')return {accepted:false,error:'Synthetic service unavailable. Your draft is kept.'};
 if(action==='view.update')return receipt();
 if(action==='attention.read')return receipt();
 if(action==='updates.failureDisposition')return receipt({status:'acknowledged-uncertainty',recoveryVerified:false});
 if(action==='feedback.report')return receipt({submitted:false,content:'# '+args.title+'\n'+args.body});
 if(action==='feedback.diagnostics')return receipt({diagnostics:{source:'Synthetic sanitized diagnostics',credentials:'not collected'}});
 if(action==='session.export')return receipt({snapshotId:'excerpt-source',url:'/synthetic-export-bytes',capturedAt:'2026-11-21T12:00:00Z',summary:{messageCount:2,bytes:47,attachmentCount:0,artifactCount:0,omissions:['Synthetic tool payloads omitted']}});
 if(action==='session.exportDeliver')return receipt();
 if(action==='feedback.excerpt.review')return receipt({reviewId:'review-1',snapshotId:'excerpt-source',text:args.text||'Synthetic picnic excerpt',visibility:'public',repository:'synthetic/local-sink',summary:{messageCount:1},bytes:25,filename:'excerpt.md',redactions:[],warnings:[],requiresExtraReview:false});
 if(action==='feedback.excerpt.stage')return {...receipt({id:'a'.repeat(32)}),state:{view:{feedbackDraft:{attachments:[{id:'a'.repeat(32),name:'excerpt.md',mime:'text/markdown',size:25,excerpt:{visibility:'public',sha256:'a'.repeat(64)}}]}}}};
 if(action==='feedback.submit')return receipt();
 if(action==='feedback.get')return receipt(undefined,{feedback:{report:{...report,requestId:args.requestId,state:mode==='closed-report'?'closed':'open',page:args.page||1,hasMore:args.page===1,comments:[{id:'page-'+args.page,body:'Synthetic comment page '+args.page,author:{login:'fixture'}}]},followups:[{requestId:args.requestId,feedbackId:args.feedbackId,status:'completed',message:'Synthetic report loaded.'}],readRequestId:args.requestId}});
 if(action==='feedback.close'||action==='feedback.reopen')return receipt(undefined,{feedback:{followups:[{...args,status:mode==='unknown'?'unknown':'submitted',message:'Synthetic '+action+' retained'}]}});
 if(action==='feedback.comment'||action==='feedback.update')return receipt(undefined,{feedback:{followups:[{...args,status:mode==='unknown'?'unknown':'submitted',message:mode==='unknown'?'Synthetic delivery unknown. Nothing replayed.':'Synthetic comment saved.',commentUrl:'/synthetic-issue/1#comment'}]}});
 if(action==='feedback.edits.review')return receipt(undefined,{feedback:{editReview:{...args,status:'completed',message:'Synthetic correction reviewed.',review:{original:{title:'Original report',body:'Original details'},previous:{title:'Original report',body:'Original details'},latest:{title:'Maintainer title',body:'Maintainer details',revision:'new-revision'},proposed:{title:args.title,body:args.body},changedSinceRead:true}}}});
 if(action==='session.sharePreview'){const row={...snapshot,id:'snapshot-'+(++previewNumber)};previews.set(row.id,row);return receipt(row)}
 if(action==='session.shareList')return receipt({items:links,nextOffset:null});
 if(action==='session.shareCreate'){const existing=links.find(row=>row.id===args.id);if(existing)return receipt(existing);const row={...previews.get(args.id),status:'shared',path:'/synthetic-snapshot/'+args.id};links.unshift(row);return receipt(row)}
 if(action==='session.shareRevoke'){const index=links.findIndex(row=>row.id===args.id);links[index]={...links[index],status:'revoked',path:undefined};return receipt(links[index])}
 if(action==='publishing.target.list')return receipt(registry);
 if(action==='publishing.list')return receipt({sites:[inertSite],releases:[release,{...release,id:'release-previous',review:undefined}],receipts:[],target:{accessPolicy:'loopback-only'}});
 if(action==='publishing.preview'||action==='publishing.review'){
  if(action==='publishing.preview')Object.assign(release,{previewStatus:'running',previewUrl:'http://127.0.0.1/synthetic-preview'});
  else release.review={note:args.note};
  return receipt({state:mode==='unknown'?'unknown':'succeeded',requestId:args.requestId,error:mode==='unknown'?'Synthetic outcome unknown':undefined});
 }
 if(['publishing.deploy','publishing.rollback','publishing.stop','publishing.remove'].includes(action)){
  if(action==='publishing.deploy'||action==='publishing.rollback')inertSite.releaseId=args.releaseId;
  inertSite.status=action==='publishing.stop'?'stopped':action==='publishing.remove'?'removed':'running';inertSite.revision++;
  return receipt({state:'succeeded',requestId:args.requestId});
 }
 if(action==='publishing.status'||action==='publishing.logs')return receipt({siteId:args.siteId,status:inertSite.status,lines:['Synthetic inert site log']});
 if(action==='outputs.list')return receipt({items:outputs,nextOffset:null});
 if(action==='outputs.read'){const row=outputs.find(row=>row.id===args.id);return receipt({...row,origin:{source:'synthetic'},text:args.offset?'second page':'first page',nextOffset:args.offset?null:10,comments:args.commentOffset?[{id:'n2',body:'Older retained note'}]:notes.length?notes:[{id:'n1',body:'Initial note'}],nextCommentOffset:args.commentOffset?null:1})}
 if(action==='outputs.comment'){if(args.id==='file'&&args.line)return {accepted:false,error:'Synthetic host refuses hidden diff coordinates'};notes.push({id:'new-note',body:args.body});return receipt({id:'new-note'})}
 throw Error('Unimplemented synthetic action: '+action);
}
try{
 server=await createServer({configFile:false,root,cacheDir:'/tmp/ux-review-vite-cache',server:{host:'127.0.0.1',port:0,hmr:false},plugins:[{name:'synthetic-review-sink',configureServer(vite){vite.middlewares.use(async(req,res,next)=>{
  if(req.url==='/review-fixture'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html lang="en"><title>Synthetic review</title><div id="root"></div><script type="module" src="/tests/review-flows-fixture.jsx"></script></html>');return}
  if(req.url==='/synthetic-export-bytes'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({content:'# Synthetic reviewed Markdown\nExact local fixture bytes.'}));return}
  if(req.url!=='/review-action')return next();
  let text='';for await(const chunk of req)text+=chunk;
  try{const command=JSON.parse(text);calls.push(structuredClone(command));const result=action(command);res.statusCode=result.accepted?200:400;res.setHeader('Content-Type','application/json');if(command.action==='session.shareCreate'&&command.mode==='lost-create'){res.end('{"accepted":');return}res.end(JSON.stringify(result))}catch(error){res.statusCode=500;res.end(JSON.stringify({accepted:false,error:error.message}))}
 })}}]});await server.listen();
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||'/usr/bin/chromium',args:['--disable-dev-shm-usage','--no-zygote','--single-process','--disable-gpu']});
 page=await browser.newPage({viewport:{width:1000,height:900}});page.on('pageerror',error=>errors.push(error.message));
 page.on('request',request=>{assert.equal(new URL(request.url()).hostname,'127.0.0.1','synthetic browser never contacts external services')});
 await page.goto(server.resolvedUrls.local[0]+'review-fixture');await page.getByRole('heading',{name:'Synthetic feedback and sharing review'}).waitFor();
 await run('feedback.report.local',async()=>{await page.getByRole('button',{name:'Prepare local report',exact:true}).click();await expect(page.getByRole('textbox',{name:'Local feedback report preview'})).toHaveValue(/Only deliberately entered/);assert.equal(calls.some(row=>row.action==='feedback.submit'),false)});
 await run('feedback.report.validation',async()=>{await page.getByLabel('Title',{exact:true}).fill('');await expect(page.getByRole('button',{name:'Send feedback',exact:true})).toBeDisabled();await page.getByLabel('Title',{exact:true}).fill('Synthetic report')});
 await run('feedback.report.diagnostics',async()=>{await page.getByRole('checkbox',{name:'Include reproduction diagnostics'}).check();await page.getByText('Preview reproduction diagnostics',{exact:true}).click();await expect(page.locator('[data-part="feedback-diagnostics"] pre')).toContainText('Synthetic sanitized diagnostics');assert.equal(calls.filter(row=>row.action==='feedback.submit').length,0)});
 await run('feedback.excerpt.review',async()=>{await page.getByRole('button',{name:'Attach transcript excerpt'}).click();await page.getByRole('button',{name:'Preview selected excerpt'}).click();await expect(page.getByRole('button',{name:'Attach reviewed excerpt'})).toBeDisabled();await page.getByRole('textbox',{name:'Edit feedback excerpt'}).fill('Edited synthetic excerpt');await page.getByRole('button',{name:'Review edited excerpt'}).click();await page.getByRole('checkbox',{name:/I reviewed this exact text/}).check();await page.getByRole('button',{name:'Attach reviewed excerpt'}).click();await expect(page.getByRole('button',{name:'Excerpt attached locally'})).toBeDisabled();assert.equal(calls.some(row=>row.action==='feedback.submit'),false)});
 await run('feedback.report.unknown',async()=>{await page.getByRole('checkbox',{name:'Include the reviewed conversation excerpts listed above when I send this feedback.'}).check();await page.evaluate(()=>window.reviewFixture.mode('unknown'));await page.getByRole('button',{name:'Send feedback',exact:true}).click();await expect(page.getByText('Delivery remains unknown. Nothing was resent.',{exact:true}).first()).toBeVisible();assert.equal(calls.filter(row=>row.action==='feedback.submit').length,1)});
 await page.evaluate(()=>{window.reviewFixture.reset();window.reviewFixture.seedFollowup()});
 await run('feedback.followup.read',async()=>{await page.getByRole('button',{name:'Refresh report',exact:true}).click();await expect(page.getByText('Original details',{exact:true})).toBeVisible()});
 await run('feedback.followup.invalid-files',async()=>{await page.getByLabel('Follow-up files',{exact:true}).setInputFiles({name:'empty.txt',mimeType:'text/plain',buffer:Buffer.alloc(0)});await expect(page.getByRole('alert')).toContainText('Choose up to 8 nonempty files');assert.equal(calls.some(row=>row.action==='feedback.attachment.add'),false)});
 await run('feedback.followup.correction',async()=>{await page.getByRole('button',{name:'Draft a correction'}).click();await page.getByLabel('Corrected description',{exact:true}).fill('Synthetic correction');await page.getByRole('button',{name:'Review changes',exact:true}).click();await expect(page.getByRole('region',{name:'Change comparison'})).toBeVisible();await expect(page.getByRole('button',{name:'Publish correction comment'})).toBeDisabled();assert.equal(calls.some(row=>row.action==='feedback.update'),false);await page.getByRole('button',{name:'Close correction draft'}).click()});
 await run('feedback.followup.comment',async()=>{await page.getByLabel('Add a comment',{exact:true}).fill('Synthetic follow-up');await page.getByRole('button',{name:'Send comment',exact:true}).click();await expect(page.getByText('Synthetic comment saved.',{exact:true})).toBeVisible();assert.equal(calls.filter(row=>row.action==='feedback.comment').length,1)});
 await run('feedback.followup.pages',async()=>{
  await page.getByRole('button',{name:'More comments',exact:true}).click();await expect(page.getByText('Synthetic comment page 2',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'More comments',exact:true})).toHaveCount(0);await page.getByRole('button',{name:'Previous comments',exact:true}).click();await expect(page.getByText('Synthetic comment page 1',{exact:true})).toBeVisible();
  assert.equal(calls.filter(row=>row.action==='feedback.comment').length,1);
 });
 await run('feedback.followup.lifecycle-inert',async()=>{
  await page.getByRole('button',{name:'Close my report',exact:true}).click();await expect(page.getByRole('button',{name:'Close my report',exact:true})).toBeDisabled();
  await page.evaluate(()=>window.reviewFixture.mode('closed-report'));await page.getByRole('button',{name:'Refresh report',exact:true}).click();
  await expect(page.getByRole('button',{name:'Reopen my report',exact:true})).toBeEnabled();await page.getByRole('button',{name:'Reopen my report',exact:true}).click();
  await expect(page.getByRole('region',{name:'Feedback report state'})).toContainText('Synthetic feedback.reopen retained');
  const close=calls.find(row=>row.action==='feedback.close'),open=calls.find(row=>row.action==='feedback.reopen');
  assert.equal(close.args.feedbackId,'report-1');assert.equal(open.args.expectedRevision,'r1');assert.notEqual(close.args.requestId,open.args.requestId);
  await page.evaluate(()=>window.reviewFixture.mode('success'));
 });
 await page.getByRole('button',{name:'sharing',exact:true}).click();
 await run('chat.panel.chat-share.cancel',async()=>{await page.getByRole('button',{name:'Preview snapshot',exact:true}).click();await page.getByRole('button',{name:'Cancel snapshot review',exact:true}).click();await expect(page.getByRole('button',{name:'Preview snapshot',exact:true})).toBeFocused();assert.equal(calls.some(row=>row.action==='session.shareCreate'),false)});
 await run('chat.panel.chat-share.create',async()=>{await page.getByRole('button',{name:'Preview snapshot',exact:true}).click();await page.getByLabel('Link expires after').selectOption('86400');await page.getByRole('button',{name:'Create share link',exact:true}).click();await expect(page.getByRole('status')).toContainText('Share link created');assert.equal(calls.find(row=>row.action==='session.shareCreate').args.expiresInSeconds,86400)});
 await run('chat.panel.chat-share.clipboard',async()=>{await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:undefined,configurable:true}));await page.getByRole('button',{name:'Copy link',exact:true}).click();await expect(page.getByRole('alert')).toContainText('Select the link and copy it');await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{}},configurable:true}));await page.getByRole('button',{name:'Copy link',exact:true}).click();await expect(page.getByRole('status')).toHaveText('Link copied.');await expect(page.getByRole('alert')).toHaveCount(0)});
 await run('chat.panel.chat-share.revoke',async()=>{await page.getByRole('button',{name:'Revoke link',exact:true}).click();await expect(page.getByRole('status')).toContainText('Share link revoked');await expect(page.getByRole('button',{name:'Copy link',exact:true})).toHaveCount(0)});
 await run('chat.panel.chat-share.lost-then-fresh-explicit',async()=>{
  await page.evaluate(()=>window.reviewFixture.mode('lost-create'));
  await page.getByRole('button',{name:'Preview snapshot',exact:true}).click();
  await page.getByRole('button',{name:'Create share link',exact:true}).click();
  await expect(page.getByRole('alert').filter({hasText:'A share request is'})).toBeVisible();
  const lost=calls.filter(row=>row.action==='session.shareCreate').at(-1),count=calls.filter(row=>row.action==='session.shareCreate').length;
  await page.getByRole('button',{name:'feedback',exact:true}).click();await page.getByRole('button',{name:'sharing',exact:true}).click();
  assert.equal(calls.filter(row=>row.action==='session.shareCreate').length,count);
  await expect(page.getByRole('alert')).toContainText('fresh preview creates a separate snapshot');
  await page.evaluate(()=>window.reviewFixture.mode('success'));
  await page.getByRole('button',{name:'Preview snapshot',exact:true}).click();
  assert.equal(calls.filter(row=>row.action==='session.shareCreate').length,count);
  await page.getByRole('button',{name:'Create share link',exact:true}).click();
  const fresh=calls.filter(row=>row.action==='session.shareCreate').at(-1);
  assert.notEqual(fresh.args.id,lost.args.id);assert.equal(links.filter(row=>row.status==='shared').length,2);
  await expect(page.getByRole('alert')).toContainText(lost.args.id);
  await page.getByRole('button',{name:'Show shared snapshots',exact:true}).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
 });
 await page.getByRole('button',{name:'publishing',exact:true}).click();
 await run('canvas.publishing.review',async()=>{await page.getByRole('button',{name:/site/ ,exact:false}).filter({has:page.locator('strong')}).first().click();await page.getByLabel('Release to preview, review, or deploy').selectOption('release-1');await expect(page.getByRole('button',{name:'Deploy reviewed release'})).toBeDisabled();await page.getByLabel('Review note for this exact release').fill('Reviewed synthetic release only');await page.getByRole('button',{name:'Record review'}).click();await expect(page.getByRole('button',{name:'Deploy reviewed release'})).toBeEnabled();assert.equal(calls.some(row=>row.action==='publishing.deploy'),false)});
 await run('canvas.publishing.unknown',async()=>{await page.evaluate(()=>window.reviewFixture.mode('unknown'));await page.getByRole('button',{name:'Start preview',exact:true}).click();await expect(page.getByRole('button',{name:'Acknowledge unknown outcome'})).toBeVisible();await expect(page.getByRole('button',{name:'Deploy reviewed release'})).toBeDisabled();const count=calls.length;await page.getByRole('button',{name:'Acknowledge unknown outcome'}).click();assert.equal(calls.length,count)});
 await run('canvas.publishing.inert-lifecycle',async()=>{
  await page.evaluate(()=>window.reviewFixture.mode('success'));
  await page.getByRole('button',{name:'Deploy reviewed release',exact:true}).click();await expect(page.getByLabel('Site status',{exact:true})).toContainText('running');
  await page.getByRole('button',{name:'Check site status',exact:true}).click();await expect(page.getByLabel('Publishing inspection')).toContainText('running');
  await page.getByRole('button',{name:'Read site logs',exact:true}).click();await expect(page.getByLabel('Publishing inspection')).toContainText('Synthetic inert site log');
  await page.getByRole('button',{name:'Roll back to previous release',exact:true}).click();await expect(page.getByLabel('Site status',{exact:true})).toContainText('release-previous');
  await page.getByRole('button',{name:'Stop site',exact:true}).click();await expect(page.getByRole('button',{name:'Stop site',exact:true})).toBeDisabled();
  await page.getByRole('button',{name:'Remove site',exact:true}).click();await expect(page.getByRole('button',{name:'Remove site',exact:true})).toBeDisabled();
  const names=['publishing.deploy','publishing.rollback','publishing.stop','publishing.remove'];
  for(const name of names){const sent=calls.find(row=>row.action===name);assert.equal(sent.args.targetId,'loopback');assert.equal(sent.args.siteId,'site');assert.ok(sent.args.requestId)}
 });
 await page.evaluate(()=>window.reviewFixture.mode('success'));await page.getByRole('button',{name:'outputs',exact:true}).click();
 await run('canvas.outputs.context',async()=>{await page.getByRole('button',{name:'Inspect outputs',exact:true}).click();await expect(page.getByRole('button',{name:'Read saved output: Writing, version 1',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Read saved output: Writing, version 2',exact:true})).toBeVisible()});
 await run('canvas.outputs.draft-target',async()=>{await page.getByRole('button',{name:'Read saved output: Writing, version 1',exact:true}).click();await page.getByLabel('Review note',{exact:true}).fill('Unfinished diff note');await page.getByLabel('Diff file (optional)').fill('file.txt');await page.getByLabel('Displayed line (optional)').fill('2');await page.getByRole('button',{name:'Read saved output: Writing, version 2',exact:true}).click();await expect(page.getByLabel('Review note',{exact:true})).toHaveValue('');await page.getByLabel('Review note',{exact:true}).fill('Synthetic local note');await page.getByRole('button',{name:'Save local review note',exact:true}).click();assert.equal(calls.find(row=>row.action==='outputs.comment').args.line,undefined);await page.getByRole('button',{name:'Read saved output: Writing, version 1',exact:true}).click();await expect(page.getByLabel('Review note',{exact:true})).toHaveValue('Unfinished diff note')});
 await run('canvas.outputs.pagination',async()=>{await page.getByRole('button',{name:'More review notes',exact:true}).click();await expect(page.getByText('Older retained note',{exact:true})).toBeVisible();await page.getByRole('button',{name:'Read more',exact:true}).click();await expect(page.getByText('Older retained note',{exact:true})).toBeVisible()});
 await run('canvas.outputs.failure-keeps-draft',async()=>{await page.evaluate(()=>window.reviewFixture.mode('failure'));await page.getByRole('button',{name:'Save local review note',exact:true}).click();await expect(page.getByRole('alert')).toContainText('Synthetic service unavailable');await expect(page.getByLabel('Review note',{exact:true})).toHaveValue('Unfinished diff note');await page.evaluate(()=>window.reviewFixture.mode('success'))});
 await page.evaluate(()=>{window.reviewFixture.seedActivity();window.reviewFixture.show('activity')});
 await run('feedback.activity.pagination',async()=>{await expect(page.getByRole('region',{name:'Finished responses'}).getByRole('button',{name:/^Finished /})).toHaveCount(10);await page.getByRole('button',{name:'Show more responses (2 remaining)',exact:true}).click();await expect(page.getByRole('region',{name:'Finished responses'}).getByRole('button',{name:/^Finished /})).toHaveCount(12)});
 await run('feedback.activity.cancel',async()=>{await page.getByRole('button',{name:'Close unresolved notice',exact:true}).click();await expect(page.getByRole('button',{name:'Close with recovery unverified',exact:true})).toBeFocused();const count=calls.filter(row=>row.action==='updates.failureDisposition').length;await page.keyboard.press('Escape');await expect(page.getByRole('button',{name:'Close unresolved notice',exact:true})).toBeFocused();assert.equal(calls.filter(row=>row.action==='updates.failureDisposition').length,count)});
 await run('feedback.activity.review-not-recovery',async()=>{await page.getByRole('button',{name:'Mark reviewed: Synthetic update failed',exact:true}).click();await expect(page.getByRole('region',{name:'Needs action'})).toContainText('Reviewed · still unresolved');assert.equal(calls.filter(row=>row.action==='updates.failureDisposition').length,0)});
 await run('feedback.activity.error',async()=>{await page.evaluate(()=>window.reviewFixture.mode('failure'));await page.getByRole('button',{name:'Mark reviewed: Review synthetic feedback',exact:true}).click();await expect(page.getByRole('alert')).toContainText('Synthetic service unavailable');await page.getByRole('button',{name:'Mark reviewed: Review synthetic feedback',exact:true}).waitFor();await page.evaluate(()=>window.reviewFixture.mode('success'))});
 await page.getByRole('button',{name:'sharing',exact:true}).click();
 await run('chat.panel.chat-share.failure',async()=>{await page.evaluate(()=>window.reviewFixture.mode('failure'));await page.getByRole('button',{name:'Preview snapshot',exact:true}).click();await expect(page.getByRole('alert')).toContainText('Synthetic service unavailable');await page.evaluate(()=>window.reviewFixture.mode('success'));await page.getByRole('button',{name:'Preview snapshot',exact:true}).click();await expect(page.getByRole('status')).toContainText('Snapshot ready');await expect(page.getByRole('alert')).toHaveCount(0)});
 await page.getByRole('button',{name:'feedback',exact:true}).click();
 await run('feedback.report.failure-keeps-draft',async()=>{await page.evaluate(()=>{window.reviewFixture.reset();window.reviewFixture.mode('failure')});await page.getByRole('button',{name:'Prepare local report',exact:true}).click();await expect(page.getByRole('region',{name:'Local feedback report'}).getByRole('alert')).toContainText('Synthetic service unavailable');await expect(page.getByLabel('Details',{exact:true})).toHaveValue('Only deliberately entered fixture text.');await page.evaluate(()=>window.reviewFixture.mode('success'))});
 await run('feedback.report.success',async()=>{await page.getByRole('button',{name:'Send feedback',exact:true}).click();await expect(page.getByText('Feedback sent to synthetic local sink.',{exact:true})).toBeVisible();await expect(page.getByLabel('Title',{exact:true})).toHaveValue('');assert.equal(calls.filter(row=>row.action==='feedback.submit').length,2)});
 await page.getByRole('button',{name:'export',exact:true}).click();
 for(const scope of ['all','from','range'])await run('chat.panel.chat-share.export-scope-'+scope,async()=>{
  await page.getByLabel('Export scope',{exact:true}).selectOption(scope);
  if(scope!=='all')await page.getByLabel('Starting message',{exact:true}).selectOption('m1');
  if(scope==='range')await page.getByLabel('Ending message',{exact:true}).selectOption('m2');
  await page.getByRole('button',{name:/^(Preview Markdown|Refresh preview)$/}).click();
  await expect(page.getByRole('textbox',{name:'Reviewed Markdown',exact:true})).toHaveValue('# Synthetic reviewed Markdown\nExact local fixture bytes.');
  const args=calls.filter(row=>row.action==='session.export').at(-1).args;assert.equal(args.scope,scope);assert.equal(args.destination,'none');
 });
 await run('chat.panel.chat-share.export-delivery-and-json',async()=>{
  await page.getByRole('button',{name:'Copy Markdown',exact:true}).click();await page.getByRole('button',{name:'Download Markdown',exact:true}).click();
  await expect.poll(()=>calls.filter(row=>row.action==='session.exportDeliver').length).toBe(2);
  assert.deepEqual(calls.filter(row=>row.action==='session.exportDeliver').map(row=>[row.args.snapshotId,row.args.destination]),[['excerpt-source','clipboard'],['excerpt-source','download']]);
  await page.getByText('More formats',{exact:true}).click();await page.getByRole('button',{name:'Export JSON',exact:true}).click();
  await expect.poll(()=>calls.filter(row=>row.action==='session.export').at(-1)?.args.format).toBe(undefined);
  assert.deepEqual(calls.filter(row=>row.action==='session.export').at(-1).args,{id:'review-chat'});
 });
 for(const surface of ['feedback','sharing','publishing','outputs','activity']){
  await page.evaluate(surface=>{window.reviewFixture.mode('success');window.reviewFixture.show(surface)},surface);
  if(surface==='sharing')await page.getByRole('button',{name:'Preview snapshot',exact:true}).click();
  if(surface==='outputs'){await page.getByRole('button',{name:'Inspect outputs',exact:true}).click();await page.getByRole('button',{name:'Read saved output: Writing, version 1',exact:true}).click()}
  if(surface==='publishing'){await page.getByRole('button',{name:/site/,exact:false}).filter({has:page.locator('strong')}).first().click();await page.getByLabel('Release to preview, review, or deploy').selectOption('release-1')}
  for(const width of [1000,390,320])await run(`${surface}.reflow.${width}`,async()=>{await page.setViewportSize({width,height:900});const size=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,width:innerWidth}));assert.ok(size.scroll<=size.width+1,JSON.stringify({surface,...size}));await page.screenshot({path:`${out}/${surface}-${width}.png`,fullPage:true})});
 }
 assert.deepEqual(errors,[]);await writeFile(`${out}/result.json`,JSON.stringify({synthetic:true,cases,pageErrors:errors,calls:calls.map(row=>({action:row.action,args:row.args})),externalEffects:0},null,2));console.log(JSON.stringify({synthetic:true,passed:cases.length,cases:cases.map(row=>row.id),pageErrors:errors,externalEffects:0}));
}catch(error){await page?.screenshot({path:`${out}/failure.png`,fullPage:true}).catch(()=>{});await writeFile(`${out}/failure.json`,JSON.stringify({error:error.stack,cases,errors,lastCalls:calls.slice(-6)},null,2));throw error}
finally{await browser?.close();await server?.close()}
