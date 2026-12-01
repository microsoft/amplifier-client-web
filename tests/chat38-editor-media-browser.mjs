// Finite package C: production components, literal synthetic producers, no real effects.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {serveChat38} from './chat38-editor-media-static.mjs';
import {chromium,expect} from '@playwright/test';
const root=fileURLToPath(new URL('../',import.meta.url)),out=process.env.AMPLIFIER_TEST_ARTIFACTS;
if(!out)throw Error('Set private AMPLIFIER_TEST_ARTIFACTS');
await mkdir(out,{recursive:true});
const gif=Buffer.from('R0lGODlhBAAEAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQADAAAACwAAAAABAAEAAAICQABCBxIsCCAgAAh+QQBDAABACwAAAAABAAEAIEAAP8AAAAAAAAAAAAICQABCBxIsCCAgAA7','base64');
const item={id:'gif-c',sessionId:'chat38-synthetic-c',version:1,sha256:createHash('sha256').update(gif).digest('hex'),title:'Red blue moving control',filename:'benign-moving.gif',media:{mimeType:'image/gif',loopCount:0}};
const selectedCases=process.env.CHAT38_CASES?.split('|');
const cases=[],errors=[],blockedOutbound=[];let vite,browser,context,page,seq=0,readback='unknown',metadata='empty',mediaRequests=[],previewFail=false;
const record=async(id,input,expected,run)=>{if(selectedCases&&!selectedCases.some(value=>id.startsWith(value)))return;const row={id,input,expected,tier:'production component Chromium with inert peers',status:'RUNNING'};cases.push(row);try{row.observed=await run();row.status='PASS'}catch(error){row.status='FAIL';row.error=error.stack;row.dom=await page.locator('main').innerText().catch(()=>null)}finally{await writeFile(out+'/browser-result.json',JSON.stringify({cases,errors,closed:false},null,2));console.log(JSON.stringify(row))}};
try{
 vite=await serveChat38({port:43905});
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process','--disable-gpu']});
 context=await browser.newContext({viewport:{width:1280,height:900},hasTouch:true});page=await context.newPage();page.setDefaultTimeout(5000);page.on('pageerror',error=>errors.push(error.message));
 const ownedOrigin=vite.origin;
 await context.route('**/*',route=>{const url=new URL(route.request().url());if(url.origin===ownedOrigin||['data:','blob:'].includes(url.protocol))return route.continue();blockedOutbound.push({url:url.href,method:route.request().method()});return route.abort('blockedbyclient')});
 await page.addInitScript(()=>{
  window.clipboardWrites=[];window.clipboardMode='formatted';
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{write:async items=>{if(window.clipboardMode==='denied')throw new DOMException('Synthetic clipboard denied','NotAllowedError');const values={};for(const type of items[0].types)values[type]=await (await items[0].getType(type)).text();window.clipboardWrites.push(values)},writeText:async text=>{if(window.clipboardMode==='denied')throw new DOMException('Synthetic clipboard denied','NotAllowedError');window.clipboardWrites.push({'text/plain':text})}}});
 });
 await page.route('**/api/**',route=>{blockedOutbound.push({url:route.request().url(),method:route.request().method(),reason:'unimplemented synthetic API'});return route.fulfill({status:403,json:{error:'Unimplemented synthetic API refused before wire'}})});
 await page.route('**/api/actions',route=>{const body=route.request().postDataJSON();if(body.action==='outputs.mediaReport')return route.fulfill({json:{accepted:true,result:{recorded:true,synthetic:true}}});blockedOutbound.push({action:body.action,reason:'Unimplemented synthetic action'});return route.fulfill({status:403,json:{accepted:false,error:'Unimplemented synthetic action'}})});
 await page.route('**/api/canvas/views/*/resource?*',async route=>{
  const url=new URL(route.request().url());assert.equal(url.searchParams.get('resourceId'),'1'.repeat(32));assert.ok(['a'.repeat(64),'b'.repeat(64)].includes(url.searchParams.get('resourceRevision')));
  const content=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=4;canvas.height=4;canvas.getContext('2d').fillRect(0,0,4,4);return canvas.toDataURL('image/png')});
  return route.fulfill({json:{id:'1'.repeat(32),kind:'image',title:'Exact retained inline image',content}});
 });
 await page.route('**/api/outputs/**',async route=>{
  const url=new URL(route.request().url());
  if(url.pathname.endsWith('/media')&&url.pathname!=='/api/outputs/media')return route.fulfill({contentType:'image/gif',body:metadata==='corrupt'?Buffer.from('corrupt'):gif});
  mediaRequests.push(url.searchParams.toString());
  if(metadata==='refused')return route.fulfill({status:403,json:{error:'Synthetic metadata denied'}});
  if(metadata==='held')return new Promise(resolve=>{globalThis.releaseMetadata=async()=>{await route.fulfill({json:{items:[item],overflow:false,mediaRevision:1}}).catch(()=>{});resolve()}});
  return route.fulfill({json:{items:metadata==='empty'?[]:[{...item,sessionId:url.searchParams.get('sessionId'),version:metadata==='v2'?2:1,...(metadata==='corrupt'?{id:'corrupt-c',sha256:createHash('sha256').update('corrupt').digest('hex')}:{} )}],overflow:metadata==='overflow',mediaRevision:1}});
 });
 await page.route('**/api/conversation/reaction-status',async route=>{const args=route.request().postDataJSON();const receipt={accepted:true,result:{sessionId:args.sessionId,messageId:args.messageId,reactionActor:'user',reactions:[args.emoji],annotationRevision:1}};await route.fulfill({json:{sessionId:args.sessionId,messageId:args.messageId,status:readback,receipt,revision:1,current:receipt.result}})});
 await page.route('**/complete-copy',route=>route.fulfill({status:403,body:'synthetic denied'}));
 await page.route('**/api/attachments/*',async route=>{
  if(previewFail)return route.fulfill({status:404,body:''});
  const image=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=1600;canvas.height=1000;canvas.getContext('2d').fillRect(0,0,1600,1000);return canvas.toDataURL('image/png')});
  return route.fulfill({contentType:'image/png',body:Buffer.from(image.split(',')[1],'base64')});
 });
 await page.goto(vite.origin+'/chat38-fixture');await page.waitForFunction(()=>!!window.chat38);
 const set=async data=>{await page.evaluate(data=>window.chat38.set(data),{...data,key:String(++seq)});await page.waitForTimeout(60)};
 const editor=()=>page.getByRole('textbox',{name:'Message Amplifier',exact:true});
 const state=()=>page.evaluate(()=>window.chat38.state());
 const calls=()=>page.evaluate(()=>window.chat38.calls());
 const select=async()=>{await editor().focus();await editor().press('Control+a');await editor().press('Alt+F10');await expect(page.getByRole('toolbar',{name:'Format selected text'})).toBeVisible()};
 const noSend=async()=>assert.equal((await calls()).filter(row=>row.action==='inert.Send').length,0);
 for(const [label,tag] of [['Italic','em'],['Strikethrough','s'],['Inline code','code']])await record('C17-marks:'+label,{text:'ordinary café 東京'},'Exact mark + undo/redo; zero Send',async()=>{
  await set({scene:'editor'});await select();await page.getByRole('button',{name:label,exact:true}).click();await expect(editor().locator(tag)).toHaveText('ordinary café 東京');
  await editor().press('Control+z');await expect(editor().locator(tag)).toHaveCount(0);await editor().press('Control+Shift+z');await expect(editor().locator(tag)).toHaveCount(1);await noSend();return (await state()).value;
 });
 for(const [kind,selector] of [['h1','h1'],['h2','h2'],['h3','h3'],['h4','h4'],['h5','h5'],['h6','h6'],['ordered_list','ol'],['bullet_list','ul'],['task_list','li[data-task="false"]'],['blockquote','blockquote'],['code_block','pre code'],['markdown_source','pre.a-composer-markdown-source'],['text','p']])await record('C17-blocks:'+kind,{text:'first line\n\nsecond line',kind},'Exact block conversion; complete undo; no Send',async()=>{
  await set({scene:'editor',value:'first line\n\nsecond line'});const before=(await state()).value;await select();await page.getByRole('combobox',{name:'Text style'}).selectOption(kind);await expect(editor().locator(selector).first()).toBeVisible();
  if(kind!=='text'){await editor().press('Control+z');assert.equal((await state()).value,before)}await noSend();return {selector,restored:(await state()).value};
 });
 for(const href of ['https://example.test/a','mailto:test@example.test','/relative','javascript:alert(1)','https://bad link'])await record('C17-links:'+href,{href},'Valid explicit link or actionable rejection, remove retains text',async()=>{
  await set({scene:'editor'});await select();await page.getByRole('button',{name:'Link',exact:true}).click();await page.getByRole('textbox',{name:'Link address'}).fill(href);await page.getByRole('button',{name:'Apply',exact:true}).click();
  if(href.startsWith('javascript:')||href.includes(' ')){await expect(page.getByRole('alert')).toContainText('Use an http');assert.equal((await state()).value,'ordinary café 東京')}
  else{await expect(editor().locator('a')).toHaveAttribute('href',href);await select();await page.getByRole('button',{name:'Link',exact:true}).click();await page.getByRole('button',{name:'Remove link',exact:true}).click();await expect(editor().locator('a')).toHaveCount(0)}await noSend();return (await state()).value;
 });
 await record('C17-ranges',{directions:['forward','backward'],empty:'',multiline:'alpha\n\nbeta'},'Exact partial Unicode selections and outside text preserved',async()=>{
  await set({scene:'editor',value:''});await expect(page.getByRole('toolbar')).toHaveCount(0);
  for(const backwards of [false,true]){await set({scene:'editor',value:'abcde café 東京'});await editor().focus();await editor().press('Control+Home');for(let n=0;n<(backwards?4:1);n++)await editor().press('ArrowRight');for(let n=0;n<3;n++)await editor().press(backwards?'Shift+ArrowLeft':'Shift+ArrowRight');await editor().press('Alt+F10');await page.getByRole('button',{name:'Italic',exact:true}).click();await expect(editor().locator('em')).toHaveText('bcd');await expect(editor()).toHaveText('abcde café 東京')}
  await noSend();return {directions:'both',outside:'preserved'};
 });
 await record('C17-table',{},'Cell formatting, multiline paste outside rectangular table, undo/redo',async()=>{
  await set({scene:'editor',value:'| A | B |\n| --- | --- |\n| café | 東京 |'});await expect(editor().locator('table')).toHaveCount(1);await editor().locator('td').first().click();await page.keyboard.press('Home');await page.keyboard.press('Shift+End');await editor().press('Control+i');await expect(editor().locator('td em')).toHaveText('café');
  await editor().evaluate(node=>{const event=new Event('paste',{bubbles:true,cancelable:true});Object.defineProperty(event,'clipboardData',{value:{items:[],files:[],getData:type=>type==='text/plain'?'outside\n\nsecond':''}});node.dispatchEvent(event)});await expect(editor().locator('table tr')).toHaveCount(2);await expect(editor()).toContainText('outside');await noSend();return (await state()).value;
 });
 for(const mode of ['automatic','newline'])await record('C17-return:'+mode,{mode},'Return preference visible; Shift+Enter edits only',async()=>{
  await set({scene:'editor',value:'draft'});await page.getByLabel('Return key',{exact:true}).selectOption(mode);await editor().focus();await editor().press('Control+End');await editor().press('Shift+Enter');await noSend();await expect(editor()).toContainText('draft');if(mode==='newline'){await editor().press('Enter');await noSend()}return {mode,help:await page.locator('[data-part="composer-return-help"]').textContent()};
 });
 for(const choice of ['Attach files','Add an image','Chat access','cancel'])await record('C18-chooser:'+choice,{choice},'Actual named choice callback + focus return without Send',async()=>{
  await set({scene:'attachments'});await page.getByRole('button',{name:'Add attachments',exact:true}).press('Enter');await expect(page.getByRole('dialog',{name:'Add to your message'})).toBeVisible();
  if(choice==='cancel')await page.keyboard.press('Escape');else await page.getByRole('button',{name:choice,exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);const rows=await calls();assert.equal(rows.length,choice==='cancel'?0:1);await expect(page.getByRole('button',{name:'Add attachments',exact:true})).toBeFocused();return rows;
 });
 await record('C18-access-no-session',{},'Unavailable access truthfully disabled',async()=>{await set({scene:'attachments',noSession:true});await page.getByRole('button',{name:'Add attachments',exact:true}).click();await expect(page.getByRole('button',{name:'Chat access',exact:true})).toBeDisabled();await page.keyboard.press('Escape');return 'disabled with explanation'});
 for(const size of [0,1,33554431,33554432,33554433])await record('C18-boundary:'+size,{size,name:'café 東京.txt'},'Nonempty <=32MiB inclusive, exact bytes; reject0/overlimit',async()=>{
  const result=await page.evaluate(size=>window.chat38.readAttachment(size),size);if(size===0||size>33554432)assert.match(result.error,/nonempty.*32 MB/);else assert.equal(result.value.length,Math.ceil(size/3)*4);return {size,base64Length:result.value?.length,error:result.error};
 });
 const file={id:'1'.repeat(32),name:'café 東京.png',mime:'image/png',size:100,url:'/api/attachments/'+'1'.repeat(32)};
 await record('C18-preview',{file},'Fit/100%/limits/return preserve original URL/name and draft attachment',async()=>{
  await set({scene:'attachments',files:[file]});await page.getByRole('button',{name:'Preview '+file.name,exact:true}).last().click();await expect(page.getByRole('button',{name:'100%',exact:true})).toBeEnabled();await page.getByRole('button',{name:'100%',exact:true}).click();await expect(page.getByRole('status').last()).toContainText('100%');
  for(let i=0;i<12;i++){const button=page.getByRole('button',{name:'Zoom in',exact:true});if(await button.isEnabled())await button.click()}
  await expect(page.getByRole('button',{name:'Zoom in',exact:true})).toBeDisabled();await expect(page.getByRole('link',{name:'Download original',exact:true})).toHaveAttribute('href',file.url);await page.getByRole('button',{name:'Fit',exact:true}).click();await expect(page.getByRole('button',{name:'Zoom out',exact:true})).toBeDisabled();await page.keyboard.press('Escape');await expect(page.getByRole('button',{name:'Preview '+file.name,exact:true}).last()).toBeFocused();assert.deepEqual((await state()).files,[file]);return 'fit/minimum/8x maximum/exact original/focus';
 });
 await record('C18-preview-retry',{},'Decode failure retry returns ready without replacing attachment',async()=>{
  const retryFile={...file,id:'2'.repeat(32),url:'/api/attachments/'+'2'.repeat(32)};previewFail=true;await set({scene:'attachments',files:[retryFile]});await page.getByRole('button',{name:'Preview '+file.name,exact:true}).last().click();await expect(page.getByRole('alert')).toContainText('original is unavailable');previewFail=false;await page.getByRole('button',{name:'Retry preview'}).click();await expect(page.getByRole('button',{name:'100%',exact:true})).toBeEnabled();await page.keyboard.press('Escape');return 'same original ready';
 });
 await record('C19-multi-caret',{},'Multi quotes reorder/remove/undo preserve all commentary',async()=>{
  await set({scene:'editor',value:'Before and after'});await editor().focus();await editor().press('Control+Home');for(let n=0;n<6;n++)await editor().press('ArrowRight');await page.evaluate(()=>window.chat38.insert('first'));await page.evaluate(()=>window.chat38.insert('second'));await expect(editor().locator('[data-quote-instance]')).toHaveCount(2);assert.equal((await state()).document.segments.filter(row=>row.type==='text').map(row=>row.text).join(''),'Before and after','Quotes may split commentary at the actual remembered caret, never delete it');
  await editor().getByRole('button',{name:'Move quote earlier',exact:true}).last().click();const before=(await state()).document;await editor().getByRole('button',{name:'Remove quote',exact:true}).first().click();await expect(editor().locator('[data-quote-instance]')).toHaveCount(1);await editor().focus();await editor().press('Control+z');assert.deepEqual((await state()).document,before);await noSend();return before;
 });
 await record('C19-append-stale-full',{},'Append insertion, full excerpt disclosure, stale doc refusal leaves text',async()=>{
  await set({scene:'editor',value:'retained draft'});await page.evaluate(()=>window.chat38.insert('first'));await page.getByRole('combobox',{name:'Quote insertion'}).selectOption('append');await page.evaluate(()=>window.chat38.insert('long','long café 東京 '.repeat(30)));await expect(editor().getByRole('button',{name:/Show all/})).toBeVisible();await editor().getByRole('button',{name:/Show all/}).click();await expect(editor().getByRole('button',{name:'Collapse quote'})).toHaveAttribute('aria-expanded','true');await page.evaluate(()=>window.chat38.capture());await editor().focus();await editor().press('Control+Home');await editor().press('n');assert.match(await page.evaluate(()=>window.chat38.insertCaptured()),/draft changed/);await expect(editor()).toContainText('nretained draft');await noSend();return 'full excerpt retained, stale refused';
 });
 for(const reveal of ['','Original message is missing. Draft kept.','Original changed; immutable quote retained.'])await record('C19-reveal:'+reveal,{reveal},'Exact source identity, immutable text retained on reveal/error',async()=>{
  await set({scene:'editor',value:'reading draft',reveal});await page.evaluate(()=>window.chat38.insert('source-c'));await editor().getByRole('button',{name:'Go to original quoted message'}).click();await expect(editor()).toContainText(reveal||'Original located');assert.equal((await calls())[0].args.messageId,'source-c');await expect(editor()).toContainText('reading draft');await noSend();return await calls();
 });
 const react=async()=>{await page.getByRole('button',{name:'React to message',exact:true}).click();await page.getByRole('button',{name:'Thumbs up',exact:true}).click()};
 await record('C25-reaction-rapid',{},'One flight then serialized latest false with saved receipt',async()=>{
  await set({scene:'reaction',reaction:'held'});await react();await page.getByRole('button',{name:'Remove Thumbs up reaction'}).click();assert.equal((await calls()).length,1);await page.evaluate(()=>window.chat38.settle());await expect.poll(async()=>(await calls()).length).toBe(2);assert.equal((await calls())[1].args.present,false);await page.evaluate(()=>window.chat38.settle());await expect(page.getByRole('button',{name:'Remove Thumbs up reaction'})).toHaveCount(0);return await calls();
 });
 await record('C25-reaction-unknown',{},'Passive Check uses original command, never repeats unknown write',async()=>{
  readback='unknown';await set({scene:'reaction',reaction:'unknown'});await react();await expect(page.getByRole('button',{name:'Check saved reaction'})).toBeVisible();await page.getByRole('button',{name:'Check saved reaction'}).click();await expect(page.getByRole('alert')).toContainText('still unknown');assert.equal((await calls()).length,1);readback='accepted';await page.getByRole('button',{name:'Check saved reaction'}).click();await expect(page.getByRole('button',{name:'Check saved reaction'})).toHaveCount(0);assert.equal((await calls()).length,1);return await calls();
 });
 await record('C25-reaction-refused',{},'Known refusal visible, Escape returns picker trigger',async()=>{
  await set({scene:'reaction',reaction:'refused'});await react();await expect(page.getByRole('alert')).toContainText('Synthetic reaction refused');await page.getByRole('button',{name:'React to message',exact:true}).click();await page.keyboard.press('Escape');await expect(page.getByRole('button',{name:'React to message',exact:true})).toBeFocused();return await calls();
 });
 await record('C25-reaction-touch',{},'Emulated touch opens named reaction picker, one saved intent and focus return; not physical touch proof',async()=>{
  await set({scene:'reaction'});const trigger=page.getByRole('button',{name:'React to message',exact:true});await trigger.tap();await page.getByRole('button',{name:'Heart',exact:true}).tap();await expect(page.getByRole('button',{name:'Remove Heart reaction'})).toBeVisible();await expect(trigger).toBeFocused();assert.equal((await calls()).filter(row=>row.action==='message.reaction').length,1);await trigger.press('Enter');await page.keyboard.press('Escape');await expect(trigger).toBeFocused();assert.equal((await calls()).filter(row=>row.action==='message.reaction').length,1);return {emulatedTouch:true,oneSavedReaction:true,focusReturn:true,physicalTouch:'BLOCKED'};
 });
 for(const mode of ['formatted','denied','fallback'])await record('C25-copy:'+mode,{mode},'Frozen exact source or explicit copy error, no source loss',async()=>{
  await page.evaluate(mode=>{window.clipboardMode=mode;if(mode==='fallback')navigator.clipboard.write=undefined;else navigator.clipboard.write=async items=>{if(window.clipboardMode==='denied')throw new DOMException('Synthetic denied','NotAllowedError');const values={};for(const type of items[0].types)values[type]=await(await items[0].getType(type)).text();window.clipboardWrites.push(values)}} ,mode);
  await set({scene:'copy'});await page.getByRole('button',{name:'Copy formatted'}).click();await expect(page.getByRole('status')).toContainText(mode==='denied'?'Clipboard access was denied':mode==='fallback'?'copied Markdown':'Copied formatted');await expect(page.locator('[data-source]')).toHaveText('**ordinary café** 東京');const writes=await page.evaluate(()=>window.clipboardWrites);if(mode!=='denied')assert.equal(writes.at(-1)['text/plain'],'**ordinary café** 東京');return {notice:await page.getByRole('status').textContent(),lastWrite:writes.at(-1)};
 });
 await record('C25-copy-load-error',{},'Unavailable complete source disables copy with truthful error',async()=>{await set({scene:'copy',sourceUrl:'/complete-copy'});await expect(page.getByRole('status')).toContainText('could not be loaded');await expect(page.getByRole('button',{name:'Copy formatted'})).toBeDisabled();return 'source retained; copy disabled'});
 for(const action of ['accepted','refused','unknown'])await record('C25-image:'+action,{action},'Exact target, no Send; no false draft-added success on refusal/unknown',async()=>{
  await set({scene:'image',action});await page.getByRole('button',{name:'Use in a follow-up'}).click();const rows=await calls();assert.equal(rows[0].action,'canvas.views.imageDraft');assert.deepEqual(rows[0].args,{viewId:'primary',resourceId:'1'.repeat(32),resourceRevision:'a'.repeat(64),generation:1});
  if(action==='accepted')await expect(page.getByRole('status')).toContainText('Image added');else await expect(page.getByRole('status')).not.toContainText('Image added');return {calls:rows,notice:await page.getByRole('status').textContent()};
 });
 await record('C25-image-download',{},'Download intent exact current image identity only',async()=>{await set({scene:'image'});await page.getByRole('button',{name:'Download image',exact:true}).click();const rows=await calls();assert.equal(rows[0].args.action,'canvas.download');assert.equal(rows.length,1);return rows});
 for(const failure of [false,true])await record('C25-inline-generation-pending:'+failure,{failure,generation:[1,2]},'Actual ArtifactLinks unkeyed image controls discard old busy/feedback when valid inline renderer generation advances',async()=>{
  await set({scene:'imageCaller',action:'held',value:'private Ω image draft'});await expect(page.getByRole('button',{name:'Use in a follow-up'})).toBeVisible();await page.getByRole('button',{name:'Use in a follow-up'}).press('Enter');await expect(page.getByRole('button',{name:'Working…',exact:true})).toBeDisabled();
  await page.locator('[data-outside]').focus();await page.evaluate(()=>window.chat38.advanceInline());await expect(page.locator('[data-inline-generation]')).toHaveAttribute('data-inline-generation','2');await expect(page.getByRole('button',{name:'Use in a follow-up'})).toBeEnabled();await expect(page.locator('[data-outside]')).toBeFocused();
  await page.evaluate(failure=>window.chat38.settleImage(failure),failure);await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));await expect(page.locator('.a-image-actions [role="status"]')).toHaveCount(0);await expect(page.locator('[data-outside]')).toBeFocused();await expect(page.getByRole('textbox',{name:'Private image follow-up'})).toHaveValue('private Ω image draft');
  const rows=(await calls()).filter(row=>row.action==='canvas.views.imageDraft');assert.equal(rows.length,1);assert.equal(rows[0].args.generation,1);await page.locator('[data-outside]').press('Shift+Tab');await expect(page.getByRole('button',{name:'Use in a follow-up'})).toBeFocused();await noSend();return {rows,outsideFocus:'preserved',freshKeyboardRoute:'Shift+Tab',draft:'preserved'};
 });
 await record('C25-inline-generation-notice',{},'Actual ArtifactLinks current successful draft notice clears for a new valid inline view generation',async()=>{
  await set({scene:'imageCaller',value:'private Ω image draft'});const followUp=page.getByRole('button',{name:'Use in a follow-up'});await followUp.press('Enter');await expect(page.locator('.a-image-actions [role="status"]')).toContainText('Image added');
  await followUp.focus();await followUp.evaluate(node=>{window.chat38FocusedImageButton=node});await page.evaluate(()=>window.chat38.refreshInline());await expect(followUp).toBeFocused();assert.equal(await followUp.evaluate(node=>node===window.chat38FocusedImageButton),true);await expect(page.locator('.a-image-actions [role="status"]')).toContainText('Image added');
  await page.evaluate(()=>window.chat38.advanceInline());await expect(page.locator('[data-inline-generation]')).toHaveAttribute('data-inline-generation','2');await expect(page.locator('.a-image-actions [role="status"]')).toHaveCount(0);assert.equal(await page.evaluate(()=>window.chat38FocusedImageButton.isConnected),false);
  // Exact-target replacement remounts controls; no automatic focus restoration is claimed.
  const focusAfterReplacement=await page.evaluate(()=>document.activeElement?.getAttribute('aria-label')||document.activeElement?.tagName);await page.locator('[data-outside]').focus();await page.locator('[data-outside]').press('Shift+Tab');await expect(followUp).toBeFocused();await expect(page.getByRole('textbox',{name:'Private image follow-up'})).toHaveValue('private Ω image draft');
  const drafts=(await calls()).filter(row=>row.action==='canvas.views.imageDraft');assert.equal(drafts.length,1);await page.getByRole('button',{name:'Download image',exact:true}).press('Enter');const downloads=(await calls()).filter(row=>row.action==='canvas.views.command');assert.equal(downloads.length,1);assert.deepEqual(downloads[0].args,{viewId:drafts[0].args.viewId,resourceId:drafts[0].args.resourceId,resourceRevision:drafts[0].args.resourceRevision,generation:2,action:'canvas.download',args:{}});await noSend();return {drafts,downloads,focusAfterReplacement,sameIdentityFocus:'preserved',newKeyboardRoute:'reachable',draft:'preserved'};
 });
 for(const value of ['empty','refused','v2','corrupt','overflow'])await record('C26-metadata:'+value,{value},'Empty/error/retry/current version/source only; no auto effects',async()=>{
  metadata=value;await set({scene:'media',revision:seq+1});
  if(value==='empty'){await page.waitForTimeout(150);await expect(page.locator('figure')).toHaveCount(0)}
  else if(value==='refused'){await expect(page.getByRole('alert')).toContainText('Synthetic metadata denied');metadata='v2';await page.getByRole('button',{name:'Retry media metadata'}).click();await expect(page.locator('figure')).toHaveCount(1)}
  else{await expect(page.locator('figure')).toHaveCount(1);if(value==='corrupt')await expect(page.locator('figure')).toHaveAttribute('data-media-state','error');if(value==='overflow')await expect(page.getByText('Only the first 20 media attachments are displayed.')).toBeVisible()}
  return {requests:mediaRequests.slice(-2),figures:await page.locator('figure').count()};
 });
 await record('C26-late-source',{},'Old metadata response cannot replace new source',async()=>{
  metadata='held';await set({scene:'media',sessionId:'old-c',revision:seq+1});await expect.poll(()=>!!globalThis.releaseMetadata).toBe(true);const release=globalThis.releaseMetadata;globalThis.releaseMetadata=null;metadata='empty';await set({scene:'media',sessionId:'new-c',revision:seq+1});await release();await page.waitForTimeout(100);await expect(page.locator('figure')).toHaveCount(0);return mediaRequests.slice(-2);
 });
 const pixels=async()=>page.locator('figure canvas').evaluate(async canvas=>{const values=[];for(let i=0;i<10;i++){await new Promise(resolve=>setTimeout(resolve,60));values.push([...canvas.getContext('2d').getImageData(0,0,1,1).data])}return values});
 await record('C26-GIF-positive',{sha256:item.sha256,frames:2,colors:['red','blue']},'Real GIF canvas changes red/blue after Play; pause and reduced-motion stop actual frame changes',async()=>{
  metadata='ready';await page.emulateMedia({reducedMotion:'no-preference'});await set({scene:'figure',item});await expect(page.getByRole('button',{name:'Play GIF',exact:true})).toBeVisible();const initial=await pixels();assert.equal(new Set(initial.map(JSON.stringify)).size,1);
  await page.getByRole('button',{name:'Play GIF',exact:true}).click();const moving=await pixels();assert.ok(new Set(moving.map(JSON.stringify)).size>=2,'positive motion must visibly change decoded canvas pixels');assert.ok(moving.some(p=>p[0]===255&&p[2]===0));assert.ok(moving.some(p=>p[2]===255&&p[0]===0));await page.getByRole('button',{name:'Pause GIF',exact:true}).click();const paused=await pixels();assert.equal(new Set(paused.map(JSON.stringify)).size,1);
  await page.getByRole('button',{name:'Play GIF',exact:true}).click();await expect(page.getByRole('button',{name:'Pause GIF',exact:true})).toBeVisible();await page.emulateMedia({reducedMotion:'reduce'});await expect(page.getByRole('button',{name:'Play GIF',exact:true})).toBeVisible();const reduced=await pixels();assert.equal(new Set(reduced.map(JSON.stringify)).size,1);
  await page.getByRole('button',{name:'Play GIF',exact:true}).click();const explicit=await pixels();assert.ok(new Set(explicit.map(JSON.stringify)).size>=2,'explicit Play remains available in reduced motion');await page.getByRole('button',{name:'Pause GIF',exact:true}).click();return {initial,moving,paused,reduced,explicit};
 });
 await record('C26-image-jobs',{},'Finite actual gallery job states use exact source message, no generation action',async()=>{
  const jobs=['running','error','completed'].map((phase,index)=>({id:'job'+index,requestId:'request'+index,messageId:'job-message',phase,operation:'generate'}));
  await set({scene:'artifacts',props:{message:{id:'job-message'},state:{selectedSessionId:'job-session',sessions:[{id:'job-session',execution:{imageGeneration:jobs}}],canvasArtifacts:[]}}});
  await expect(page.getByRole('status')).toHaveText('Creating image…');await page.getByRole('button',{name:'Image 2: Image generation did not finish',exact:true}).click();await expect(page.getByRole('status')).toHaveText('Image generation did not finish');await page.getByRole('button',{name:'Image 3: Image generated',exact:true}).click();await expect(page.getByRole('status')).toHaveText('Image generated');assert.equal((await calls()).length,0);return jobs;
 });
 await record('C26-gallery-versions',{},'Gallery exposes exact immutable image versions; failed preview stays actionable',async()=>{
  const row={id:'image-c',sessionId:'gallery-session',workspaceId:'gallery-workspace',kind:'image',title:'Saved image',revision:2,versions:[{version:1,title:'Original image'},{version:2,title:'Revised image'}],publications:[{version:1,messageId:'gallery-message'},{version:2,messageId:'gallery-message'}]};
  await set({scene:'artifacts',action:'refused',props:{message:{id:'gallery-message'},state:{selectedSessionId:'gallery-session',selectedWorkspaceId:'gallery-workspace',sessions:[{id:'gallery-session'}],canvasArtifacts:[row],canvas:{open:false}}}});
  await expect(page.getByRole('button',{name:'Image 1: Original image',exact:true})).toBeVisible();await page.getByRole('button',{name:'Image 2: Revised image',exact:true}).click();await expect(page.locator('[data-artifact-id="image-c"]')).toHaveAttribute('data-artifact-version','2');await expect(page.getByRole('button',{name:'Try preview again',exact:true})).toBeVisible();return {version:2,calls:await calls()};
 });
 await record('C26-gallery-success',{versions:[1,2]},'Two exact retained image versions render and current-image draft intent does not send',async()=>{
  await set({scene:'imageCaller',galleryVersions:true,value:'private gallery draft'});await expect(page.locator('.a-inline-image img')).toHaveAttribute('alt','Original retained image');await page.getByRole('button',{name:'Image 2: Revised retained image',exact:true}).press('Enter');await expect(page.locator('.a-inline-image img')).toHaveAttribute('alt','Revised retained image');await expect(page.locator('[data-artifact-version="2"]').first()).toBeVisible();await page.getByRole('button',{name:'Use in a follow-up'}).press('Enter');const drafts=(await calls()).filter(row=>row.action==='canvas.views.imageDraft');assert.equal(drafts.length,1);assert.equal(drafts[0].args.resourceRevision,'b'.repeat(64));assert.equal(drafts[0].args.generation,1);await expect(page.getByRole('textbox',{name:'Private image follow-up'})).toHaveValue('private gallery draft');await noSend();return {drafts,calls:await calls()};
 });
 await record('C26-decoder-unsupported',{},'Missing ImageDecoder is a specific unsupported capability with original download retained',async()=>{
  await page.evaluate(()=>{window.savedImageDecoder=window.ImageDecoder;window.ImageDecoder=undefined});try{metadata='ready';await set({scene:'figure',item});await expect(page.locator('figure [role="status"]')).toContainText('GIF playback is unsupported here');await expect(page.getByRole('link',{name:'Download original'})).toHaveAttribute('download','benign-moving.gif');await expect(page.getByRole('button',{name:'Play GIF',exact:true})).toHaveCount(0);return 'unsupported decoder; download preserved'}finally{await page.evaluate(()=>{window.ImageDecoder=window.savedImageDecoder})}
 });
 await record('C19-stale-selection',{},'Changed mapped source invalidates selected quote gesture without adding stale passage',async()=>{
  await set({scene:'reaction',text:'ordinary café 東京 source'});
  await page.locator('[data-message-quote-leaf]').first().evaluate(node=>{const range=document.createRange();range.selectNodeContents(node);const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);document.dispatchEvent(new Event('selectionchange'))});
  await expect(page.getByRole('button',{name:'Quote selection',exact:true})).toBeVisible();await page.evaluate(()=>window.chat38.replaceSource('new current source'));await page.waitForTimeout(60);await page.locator('[data-outside]').click();assert.equal((await calls()).filter(row=>row.action==='message.reply').length,0);return 'old selection not submitted';
 });
 await record('C26-initial-reduced',{},'Actually animated same GIF starts paused under reduced motion, explicit Play still available',async()=>{
  await page.emulateMedia({reducedMotion:'reduce'});metadata='ready';await set({scene:'figure',item});await expect(page.getByRole('button',{name:'Play GIF',exact:true})).toBeVisible();const samples=await pixels();assert.equal(new Set(samples.map(JSON.stringify)).size,1);return samples;
 });
 for(const width of [320,390,1280])await record('C-UX:'+width,{width,appearance:'Reference',detail:'component default/least same'},'Keyboard toolbar discoverable; Escape logical return; private draft preserved',async()=>{
  await page.emulateMedia({reducedMotion:'no-preference'});await page.setViewportSize({width,height:900});await set({scene:'editor',value:'ordinary private draft'});await page.addStyleTag({content:'.a-markdown-composer{font-size:200%;line-height:1.5;letter-spacing:.12em;word-spacing:.16em}'});await select();await page.keyboard.press('Escape');await expect(editor()).toBeFocused();assert.equal((await state()).value,'ordinary private draft');await noSend();return {width,focus:'editor',draft:'preserved',limit:'DOM geometry; no native AT/human claim'};
 });
}finally{
 await context?.close();await browser?.close();await vite?.close();
 await writeFile(out+'/browser-result.json',JSON.stringify({cases,errors,blockedOutbound,closed:true,limits:['No actual backend, provider, paid model, clipboard OS prompt, physical IME/touch, AT or human review.','Source component proof is not queue/persistence/remount integration.']},null,2));
}
if(cases.some(row=>row.status!=='PASS')||errors.length||blockedOutbound.length)process.exitCode=1;
