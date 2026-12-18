// Inert real-component fixture. Node22 + prepared locked inputs + installed
// dependencies/browser required. Not actual-host, physical AT/OS keyboard/IME
// or installed client/server pairing acceptance.
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const root=fileURLToPath(new URL('../',import.meta.url));
const output=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/reading-space-composer';
const report={scope:'real MarkdownComposer/AttachmentStrip; synthetic props/panel/visualViewport only',cases:[],errors:[],blockedRequests:0};
let vite,browser;
const settle=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
const snapshot=page=>page.evaluate(()=>window.readingSpaceFixture.snapshot());
const editor=page=>page.getByRole('textbox',{name:'Message Amplifier',exact:true});
async function appearance(page,scheme){
 const rendered=await page.locator('[data-fixture-appearance]').textContent();
 const sha256=createHash('sha256').update(rendered).digest('hex');
 assert.equal(sha256,'ca9f63e68e01a13dde8688a3dc39007bf6c171f7b7505e5af509325d2204addf');
 const computed=await page.locator('#amp-one').evaluate(node=>({scheme:getComputedStyle(node).colorScheme,background:getComputedStyle(node).backgroundColor}));
 assert.equal(computed.scheme,scheme);
 assert.equal(computed.background,scheme==='light'?'rgb(238, 241, 255)':'rgb(21, 26, 45)');
 return {name:'Default',sha256,canonicalRevision:'b9e30ef8c77620eec26c0b546fbd041e71abf149',canonicalPath:'amplifier_web/appearances/default.amplifier.css',fonts:'platform fallback',...computed};
}
async function reachableEditingLines(page,lines){
 // A tall editor box alone is not usable space: attachments/control rows can
 // leave it clipped by the form. Exercise native scroll reachability, then
 // intersect the editor's padded content area with EVERY clipping ancestor.
 await editor(page).evaluate(node=>node.scrollIntoView({block:'nearest',inline:'nearest'}));
 await settle(page);
 const visible=await editor(page).evaluate(node=>{
  const n=value=>parseFloat(value)||0,style=getComputedStyle(node),rect=node.getBoundingClientRect();
  const content={left:rect.left+n(style.borderLeftWidth)+n(style.paddingLeft),right:rect.right-n(style.borderRightWidth)-n(style.paddingRight),
   top:rect.top+n(style.borderTopWidth)+n(style.paddingTop),bottom:rect.bottom-n(style.borderBottomWidth)-n(style.paddingBottom)};
  const clip={left:visualViewport.offsetLeft||0,top:visualViewport.offsetTop,right:(visualViewport.offsetLeft||0)+(visualViewport.width||innerWidth),bottom:visualViewport.offsetTop+visualViewport.height};
  for(let ancestor=node.parentElement;ancestor;ancestor=ancestor.parentElement){
   const s=getComputedStyle(ancestor),box=ancestor.getBoundingClientRect();
   if(/auto|scroll|hidden|clip/.test(s.overflowX)){clip.left=Math.max(clip.left,box.left+ancestor.clientLeft);clip.right=Math.min(clip.right,box.left+ancestor.clientLeft+ancestor.clientWidth);}
   if(/auto|scroll|hidden|clip/.test(s.overflowY)){clip.top=Math.max(clip.top,box.top+ancestor.clientTop);clip.bottom=Math.min(clip.bottom,box.top+ancestor.clientTop+ancestor.clientHeight);}
  }
  return {height:Math.max(0,Math.min(content.bottom,clip.bottom)-Math.max(content.top,clip.top)),
   width:Math.max(0,Math.min(content.right,clip.right)-Math.max(content.left,clip.left)),line:n(style.lineHeight)};
 });
 assert.ok(visible.height>=lines*visible.line-1,`${lines} editing lines reachable through ancestor scrollports: ${JSON.stringify(visible)}`);
 assert.ok(visible.width>=24,'A usable editing width is visible through ancestor scrollports');
 return visible;
}
const geometry=page=>page.evaluate(()=>{
 const panel=document.querySelector('.a-conversation'),form=panel.querySelector('form'),messages=panel.querySelector('.a-messages'),field=form.querySelector('[role=textbox]');
 const style=getComputedStyle(field),box=field.getBoundingClientRect(),formBox=form.getBoundingClientRect(),panelBox=panel.getBoundingClientRect();
 const host=field.closest('.a-markdown-composer-host'),ps=getComputedStyle(panel),n=value=>parseFloat(value)||0;
 const inner=panelBox.height-n(ps.borderTopWidth)-n(ps.borderBottomWidth)-n(ps.paddingTop)-n(ps.paddingBottom);
 const layout=panel.parentElement,ls=getComputedStyle(layout),layoutOuter=layout.getBoundingClientRect().height;
 const layoutInner=layoutOuter-n(ls.paddingTop)-n(ls.paddingBottom)-n(ls.borderTopWidth)-n(ls.borderBottomWidth);
 return {panel:inner,panelOuter:panelBox.height,panelInsets:panelBox.height-inner,layoutOuter,layoutInner,messages:messages.getBoundingClientRect().height,form:formBox.height,formBottom:formBox.bottom,panelBottom:panelBox.bottom,
  editor:box.height,line:n(style.lineHeight),insets:n(style.paddingTop)+n(style.paddingBottom)+n(style.borderTopWidth)+n(style.borderBottomWidth),
  minimumLines:Number(form.dataset.minimumLines),chromeScroll:form.dataset.chromeScroll==='true',overflow:field.scrollHeight-field.clientHeight>1,
  above:host.dataset.overflowAbove==='true',below:host.dataset.overflowBelow==='true',mask:getComputedStyle(field).maskImage,
  cueTop:getComputedStyle(host,'::before').opacity,cueBottom:getComputedStyle(host,'::after').opacity,
  formScroll:form.scrollHeight>form.clientHeight+1,viewportBottom:visualViewport.offsetTop+visualViewport.height};
});

async function fixturePage(){
 await mkdir(output,{recursive:true});
 vite=await createServer({root,configFile:false,appType:'custom',server:{host:'127.0.0.1',port:0,hmr:false}});
 vite.middlewares.use((request,response,next)=>{
  if(request.url?.split('?')[0]!=='/reading-space-composer')return next();
  response.setHeader('Content-Type','text/html');
  response.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Reading-space fixture</title><style>html,body{margin:0}#amp-one{padding:0!important;min-height:0!important;height:auto!important}</style></head><body><div id="root"></div><script type="module" src="/tests/reading-space-composer-fixture.jsx"></script></body></html>');
 });
 await vite.listen();
 browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),args:['--disable-dev-shm-usage']});
 const page=await browser.newPage({viewport:{width:1440,height:1200}});
 page.on('pageerror',error=>report.errors.push(error.message));
 await page.route('**/*',route=>{
  const url=new URL(route.request().url());
  if(['127.0.0.1','localhost'].includes(url.hostname)&&/^\/api\/attachments\/0{31}[0-7]$/.test(url.pathname)&&route.request().method()==='GET')
   return route.fulfill({contentType:'image/gif',body:Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64')});
  if(url.pathname.startsWith('/api/')||!['127.0.0.1','localhost'].includes(url.hostname)&&!['data:','blob:'].includes(url.protocol)){report.blockedRequests++;return route.abort('blockedbyclient');}
  return route.continue();
 });
 await page.goto(vite.resolvedUrls.local[0]+'reading-space-composer');
 await expect(editor(page)).toBeVisible();
 await page.waitForFunction(()=>!!window.readingSpaceFixture);
 return page;
}

async function checkAttachmentCards(page){
 // Distinct report: natural wrapping of the OUTER draft cards, not thumbnail
 // scaling. Real AttachmentStrip/preview, inert synthetic image bytes only.
 const failures=[];
 report.attachmentSourceHashes={};
 for(const path of ['src/chat-controls.jsx','src/compact-composer.css','src/reference.css','tests/reading-space-composer-fixture.jsx']){
  report.attachmentSourceHashes[path]=createHash('sha256').update(await readFile(root+path)).digest('hex');
  const served=await page.request.get(new URL(path,page.url()).href);
  assert.equal(served.status(),200);
  report.attachmentSourceHashes[path+':served']=createHash('sha256').update(await served.body()).digest('hex');
 }
 const identities=()=>page.evaluate(()=>window.readingSpaceFixture.attachments());
 const submitted=page.locator('[data-fixture-submitted]');
 const submittedSnapshot=()=>submitted.locator('.a-attachment').evaluateAll(cards=>cards.map(node=>{
  const strip=node.parentElement,box=node.getBoundingClientRect(),parent=strip.getBoundingClientRect();
  const image=node.querySelector('img'),download=node.querySelector('a[download]');
  return {id:node.dataset.attachmentId,name:node.querySelector('.a-attachment-label').textContent,
   imageUrl:image.getAttribute('src'),downloadUrl:download.getAttribute('href'),downloadName:download.getAttribute('download'),
   width:box.width,height:box.height,left:box.left-parent.left,top:box.top-parent.top,
   remove:!!node.querySelector('[data-action="attachment.remove"]')};
 }));
 for(const scheme of ['light','dark'])for(const names of ['short','long']){
  await page.evaluate(({scheme,names})=>{
   window.readingSpaceFixture.configure({height:1000,width:1440,font:16,attachments:2,attachmentNames:names,scheme,whitespace:false,suggestion:'hidden',submittedControl:true});
   window.readingSpaceFixture.setDraft('Synthetic preserved draft');
  },{scheme,names});
  await settle(page);
  const look=await appearance(page,scheme);
  const original=await identities(),draft=await snapshot(page);
  assert.deepEqual(original.map(row=>row.id),['file-0','file-1']);
  for(const width of [1440,390,320]){
   const beforeReflow=await snapshot(page);
   await page.evaluate(width=>window.readingSpaceFixture.configure({width}),width);await settle(page);
   assert.deepEqual(await identities(),original,'Reflow preserves exact attachment IDs/order/metadata/URLs/byte hashes');
   assert.deepEqual(await snapshot(page),beforeReflow,'Attachment reflow does not edit the draft or selection');
   const sentBefore=await submittedSnapshot();
   assert.deepEqual(sentBefore.map(({id,name,imageUrl,downloadUrl,downloadName,remove})=>({id,name,imageUrl,downloadUrl,downloadName,remove})),
    original.map(file=>({id:file.id,name:file.name,imageUrl:file.url,downloadUrl:file.url,downloadName:file.name,remove:false})),
    'Submitted positive control retains both complete image/download identities and no draft removal control');
   if(width===1440&&names==='short'){
    assert.ok(sentBefore.every(row=>row.width<=262),'Submitted control already has compact card widths');
    assert.ok(Math.abs(sentBefore[0].top-sentBefore[1].top)<=1,'Submitted short cards already sit side by side');
   }
   const samples=[];
   for(const file of original){
    const card=page.locator(`.a-composer [data-attachment-id="${file.id}"]`);
    await expect(card.getByRole('button',{name:`Preview ${file.name}`,exact:true})).toHaveCount(2);
    await expect(card.getByRole('button',{name:`Remove ${file.name}`,exact:true})).toHaveCount(1);
    await card.scrollIntoViewIfNeeded();
    const sample=await card.evaluate(node=>{
     const box=el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
     const label=node.querySelector('.a-attachment-label'),metadata=node.querySelector('small'),remove=node.querySelector('[data-action="attachment.remove"]');
     const r=box(remove),strip=node.parentElement,range=document.createRange();range.selectNodeContents(label);
     return {id:node.dataset.attachmentId,card:box(node),strip:box(strip),image:box(node.querySelector('img')),label:box(label),metadata:box(metadata),remove:r,
      stripClient:strip.clientWidth,stripScroll:strip.scrollWidth,labelClient:label.clientWidth,labelScroll:label.scrollWidth,
      lines:[...range.getClientRects()].map(r=>({left:r.left,right:r.right,top:r.top,bottom:r.bottom})),
      removeHit:remove.contains(document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2))};
    });
    samples.push(sample);
    assert.ok(sample.image.width<=36&&sample.image.height<=36,'Thumbnail size is independent of card width');
    assert.ok(sample.stripScroll<=sample.stripClient+1,'Narrow reflow has no horizontal strip overflow');
    for(const child of [sample.label,sample.metadata,sample.remove])assert.ok(child.left>=sample.card.left-1&&child.right<=sample.card.right+1&&child.top>=sample.card.top-1&&child.bottom<=sample.card.bottom+1,'Name, size and Remove fit within their own card');
    assert.ok(sample.labelScroll<=sample.labelClient+1&&sample.lines.every(line=>line.right<=sample.label.right+1),'A long filename wraps inside its label, never past its side');
    assert.ok(sample.remove.width>=44&&sample.remove.height>=44&&sample.removeHit,'Remove retains a reachable 44px hit area');
    const opener=card.locator('.a-attachment-preview-name');
    await opener.focus();await page.keyboard.press('Enter');
    const dialog=page.getByRole('dialog',{name:'Image preview',exact:true});
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button',{name:'Close image preview'})).toBeFocused();
    await expect(dialog.getByRole('img',{name:file.name,exact:true})).toBeVisible();
    await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);await expect(opener).toBeFocused();
    assert.deepEqual(await identities(),original,'Preview and close preserve original bytes and order');
   }
   assert.deepEqual(await submittedSnapshot(),sentBefore,'Draft previews leave submitted layout/content unchanged');
   // Both measurements use document layout coordinates; scroll-to-reveal may
   // move the form, so compare card offsets within their strip instead of top.
   const row=await page.locator('.a-composer .a-attachments').evaluate(strip=>[...strip.querySelectorAll('.a-attachment')].map(node=>({top:node.offsetTop,width:node.getBoundingClientRect().width,strip:strip.getBoundingClientRect().width})));
   if(width===1440&&names==='short'&&(Math.abs(row[0].top-row[1].top)>1||row.some(item=>item.width>item.strip*.6)))failures.push(`Short image cards stretch into separate full-width rows: ${scheme} ${JSON.stringify(row)}`);
   report.cases.push({scenario:'attachment-card-wrap-and-preview',scheme,width,names,look,identities:original.map(({url,...file})=>file),samples,submittedControl:sentBefore});
   await page.screenshot({path:`${output}/attachment-cards-${scheme}-${names}-${width}.png`});
  }
  const sentBeforeRemoval=await submittedSnapshot();
  const remove=page.locator('.a-composer [data-attachment-id="file-0"]').getByRole('button',{name:`Remove ${original[0].name}`,exact:true});
  await remove.focus();await page.keyboard.press('Enter');await settle(page);
  assert.deepEqual(await identities(),original.slice(1),'Only the exact requested attachment is removed');
  assert.deepEqual(await submittedSnapshot(),sentBeforeRemoval,'Draft removal never removes or relays out the submitted positive control');
  assert.equal((await snapshot(page)).hash,draft.hash,'Removing an attachment preserves draft bytes');
  const focused=await page.evaluate(()=>document.activeElement?.isConnected&&!!document.activeElement.closest('.a-composer'));
  if(!focused)failures.push(`Removal leaves focus outside composer: ${scheme}/${names}`);
  if(focused){
   await expect(page.locator('.a-composer [data-attachment-id="file-1"] [data-action="attachment.remove"]')).toBeFocused();
   const reachable=await page.evaluate(()=>{
    const node=document.activeElement,box=node.getBoundingClientRect(),form=node.closest('form').getBoundingClientRect();
    return box.top>=form.top-1&&box.bottom<=form.bottom+1&&node.contains(document.elementFromPoint((box.left+box.right)/2,(box.top+box.bottom)/2));
   });
   assert.equal(reachable,true,'Removal destination is visible and hit-testable in the actual form scrollport');
   await page.keyboard.press('Tab');await expect(editor(page)).toBeFocused();
   await page.locator('.a-composer [data-attachment-id="file-1"] [data-action="attachment.remove"]').focus();
   await page.keyboard.press('Enter');await expect(editor(page)).toBeFocused();
   assert.deepEqual(await identities(),[],'Removing the last draft attachment returns focus to the editor');
   assert.equal((await snapshot(page)).hash,draft.hash);
   assert.deepEqual(await submittedSnapshot(),sentBeforeRemoval,'Submitted cards survive removal of the last draft card');
  }
  report.cases.push({scenario:'attachment-card-exact-removal-focus-next-tab-and-last-card',scheme,names,focused});
 }
 // One very long name or pasted excerpt must not make a card taller than the
 // form and scroll Remove and the editor out of it. A draft card shows three
 // lines; the text stays complete in the document, the name is the tooltip and
 // the accessible name of Remove, and the card's action still opens the whole.
 for(const width of [1440,390,320]){
  await page.evaluate(width=>{
   window.readingSpaceFixture.configure({height:1000,width,font:16,attachments:2,attachmentNames:'excerpt',scheme:'light',whitespace:false,suggestion:'hidden',submittedControl:false});
   window.readingSpaceFixture.setDraft('Synthetic preserved draft');
  },width);
  await settle(page);
  const files=await identities();
  assert.deepEqual(files.map(file=>[file.id,file.name.length]),[['file-0',300],['file-1',300]]);
  const bounded=await page.locator('.a-composer').evaluate(form=>{
   const box=el=>{const r=el.getBoundingClientRect();return {top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
   const hit=el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2));};
   const frame=form.getBoundingClientRect(),shown=el=>{const r=el.getBoundingClientRect();return r.top>=frame.top-1&&r.bottom<=frame.bottom+1&&hit(el);};
   return {form:box(form),scrollTop:form.scrollTop,editorShown:shown(form.querySelector('[role="textbox"]')),
    cards:[...form.querySelectorAll('.a-attachments>.a-attachment')].map(card=>{
     const label=card.querySelector('.a-attachment-label'),remove=card.querySelector('[data-action="attachment.remove"]');
     return {id:card.dataset.attachmentId,card:box(card),label:box(label),lineHeight:parseFloat(getComputedStyle(label).lineHeight),
      text:label.textContent,title:label.parentElement.getAttribute('title'),removeName:remove.getAttribute('aria-label'),
      cut:label.scrollHeight>label.clientHeight+1,removeShown:shown(remove)};
    })};
  });
  const text=file=>file.id==='file-0'?'A long synthetic pasted excerpt with original text. '.repeat(15):file.name;
  for(const [index,file] of files.entries()){
   const card=bounded.cards[index];
   assert.equal(card.id,file.id);
   assert.equal(card.text,text(file),'The complete name or excerpt stays in the document');
   assert.equal(card.title,file.name,'The complete name is the tooltip');
   assert.equal(card.removeName,'Remove '+file.name,'Remove names the complete file');
   if(card.label.height>card.lineHeight*3+1||card.card.height>card.lineHeight*3+60)
    failures.push(`Long label makes an unbounded draft card: ${width} ${file.id} label ${Math.round(card.label.height)} card ${Math.round(card.card.height)}`);
   else if(bounded.scrollTop!==0||!card.removeShown||!bounded.editorShown)
    failures.push(`Long label scrolls Remove or the editor out of the form: ${width} ${file.id} ${JSON.stringify({scrollTop:bounded.scrollTop,remove:card.removeShown,editor:bounded.editorShown})}`);
  }
  report.cases.push({scenario:'attachment-card-long-label-bound',width,bounded});
  await page.screenshot({path:`${output}/attachment-cards-long-label-${width}.png`});
  if(width!==320)continue;
  // Keyboard: the card's own action, then Remove, then the next card.
  const first=page.locator('.a-composer [data-attachment-id="file-0"]'),opener=first.locator('a[title]');
  await opener.focus();await page.keyboard.press('Tab');
  await expect(first.getByRole('button',{name:'Remove '+files[0].name,exact:true})).toBeFocused();
  await page.keyboard.press('Enter');await settle(page);
  assert.deepEqual((await identities()).map(file=>file.id),['file-1'],'Only the long pasted text is removed');
  const landed=await page.evaluate(()=>{
   const node=document.activeElement,form=node.closest?.('form.a-composer');if(!form)return null;
   const r=node.getBoundingClientRect(),frame=form.getBoundingClientRect();
   return {action:node.dataset.action||node.getAttribute('role'),shown:r.top>=frame.top-1&&r.bottom<=frame.bottom+1&&node.contains(document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2))};
  });
  if(!landed)failures.push('Removal leaves focus outside composer: long label');
  else if(!landed.shown)failures.push(`Long label scrolls Remove or the editor out of the form: 320 after removal ${JSON.stringify(landed)}`);
 }
 // Enlarged text on a 320 px surface. Scrolling between several cards and the
 // editor is legitimate there, so nothing here requires the cards, the editor
 // and Send at once. Each step requires what a person needs at that step, by
 // keyboard and through the form's own scrollport: no scripted scroll or click.
 const enlarged=await page.addStyleTag({content:'#amp-one{--a-text-base:22px;--a-text-sm:20px;--a-text-xs:18px}'});
 try{
  for(const height of [1000,650]){
   await page.evaluate(height=>{
    window.readingSpaceFixture.configure({height,width:320,font:24,attachments:2,attachmentNames:'excerpt',scheme:'light',whitespace:false,suggestion:'hidden',submittedControl:false});
    window.readingSpaceFixture.setDraft('Synthetic preserved draft');
   },height);
   await settle(page);
   // Setup only: the case starts where a person starts, at the form's start,
   // whatever the steps before it left. Every later position is the form's own.
   await page.locator('.a-composer').evaluate(form=>{form.scrollTop=0;});
   await settle(page);
   const files=await identities(),draft=await snapshot(page);
   assert.deepEqual(files.map(file=>file.id),['file-0','file-1']);
   // Where the focused control is, in the form as a person sees it.
   const focused=()=>page.evaluate(()=>{
    const node=document.activeElement,form=node?.closest?.('form.a-composer');if(!form)return null;
    const r=node.getBoundingClientRect(),frame=form.getBoundingClientRect();
    return {label:node.getAttribute('aria-label')||node.getAttribute('title')||node.textContent.slice(0,40),
     shown:r.top>=frame.top-1&&r.bottom<=frame.bottom+1&&node.contains(document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2))};
   });
   const press=async(key,wanted,limit)=>{
    for(let count=0;count<limit;count++){
     await page.keyboard.press(key);await settle(page);
     if((await focused())?.label===wanted)return;
    }
    assert.fail(`${key} did not reach ${wanted.slice(0,40)} within ${limit} presses`);
   };
   const start=await page.locator('.a-composer').evaluate(form=>{
    const frame=form.getBoundingClientRect();
    return {scrollTop:form.scrollTop,cards:[...form.querySelectorAll('.a-attachments>.a-attachment')].map(card=>{
     const label=card.querySelector('.a-attachment-label'),remove=card.querySelector('[data-action="attachment.remove"]');
     const box=label.getBoundingClientRect(),r=remove.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(label);
     const lines=[...range.getClientRects()],tops=list=>new Set(list.map(line=>Math.round(line.top))).size;
     return {id:card.dataset.attachmentId,label:box.height,card:card.getBoundingClientRect().height,lineHeight:parseFloat(getComputedStyle(label).lineHeight),
      sides:lines.every(line=>line.left>=box.left-1&&line.right<=box.right+1)&&label.scrollWidth<=label.clientWidth+1,
      whole:tops(lines.filter(line=>line.top>=box.top-1&&line.bottom<=box.bottom+1)),all:tops(lines),
      removeShown:r.top>=frame.top-1&&r.bottom<=frame.bottom+1&&remove.contains(document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2))};
    })};
   });
   for(const card of start.cards){
    assert.ok(card.sides,'Enlarged label lines stay within the sides of their label');
    if(card.label>card.lineHeight*3+1||card.whole!==Math.min(3,card.all))
     failures.push(`Long label makes an unbounded draft card: enlarged ${height} ${card.id} label ${Math.round(card.label)} card ${Math.round(card.card)} whole lines ${card.whole}`);
   }
   if(!start.cards[0].removeShown)failures.push(`Long label scrolls Remove or the editor out of the form: enlarged ${height} first Remove at the start`);
   // Tab from the first card through the cards into the editor.
   await page.locator('.a-composer [data-attachment-id="file-0"] a[title]').focus();
   await press('Tab','Message Amplifier',8);
   const caret=await editor(page).evaluate(node=>{
    const selection=getSelection(),range=selection.rangeCount?selection.getRangeAt(0):null;
    const inside=!!range&&node.contains(range.startContainer),frame=node.closest('form').getBoundingClientRect();
    let r=inside?(range.getClientRects()[0]||range.getBoundingClientRect()):null;
    if(inside&&!r.height){const parent=range.startContainer.nodeType===1?range.startContainer:range.startContainer.parentElement,box=parent.getBoundingClientRect();r={left:box.left,top:box.top,bottom:box.top+parseFloat(getComputedStyle(parent).lineHeight)};}
    return {inside,shown:inside&&r.top>=frame.top-1&&r.bottom<=frame.bottom+1&&node.contains(document.elementFromPoint(r.left+2,(r.top+r.bottom)/2))};
   });
   assert.equal(caret.inside,true,'Keyboard focus puts the caret in the editor');
   if(!caret.shown)failures.push(`Long label scrolls Remove or the editor out of the form: enlarged ${height} caret after Tab into the editor`);
   await press('Tab','Synthetic primary',4);
   if(!(await focused()).shown)failures.push(`Long label scrolls Remove or the editor out of the form: enlarged ${height} Send after Tab`);
   await press('Shift+Tab','Remove '+files[0].name,10);
   if(!(await focused()).shown)failures.push(`Long label scrolls Remove or the editor out of the form: enlarged ${height} Remove after Shift+Tab`);
   await page.keyboard.press('Enter');await settle(page);
   assert.deepEqual((await identities()).map(file=>file.id),['file-1'],'Only the long pasted text is removed');
   assert.equal((await snapshot(page)).hash,draft.hash,'Keyboard removal preserves the draft');
   const landed=await focused();
   if(!landed)failures.push(`Removal leaves focus outside composer: enlarged ${height}`);
   else if(!landed.shown)failures.push(`Long label scrolls Remove or the editor out of the form: enlarged ${height} focus after removal`);
   report.cases.push({scenario:'attachment-card-long-label-enlarged-keyboard',height,start,caret,landed});
   await page.screenshot({path:`${output}/attachment-cards-long-label-enlarged-${height}.png`});
  }
 }finally{await enlarged.evaluate(node=>node.remove());}
 report.attachmentCardFailures=failures;
 assert.deepEqual(failures,[],'Natural compact cards, bounded long labels and retained removal focus');
}

async function checkAsyncRemoval(page){
 const failures=[];
 const remove=index=>page.locator(`.a-composer [data-attachment-id="file-${index}"] [data-action="attachment.remove"]`);
 const settleReceipt=async(index,accepted=true)=>{await page.evaluate(({index,accepted})=>window.readingSpaceFixture.settleRemoval(index,accepted),{index,accepted});await settle(page);};
 let offset=0;
 for(const scheme of ['light','dark'])for(const scenario of ['rapid','newer-focus','session-switch','rejected']){
  await page.evaluate(({scheme,scenario})=>window.readingSpaceFixture.configure({scheme,width:390,height:650,attachments:2,attachmentNames:'short',deferRemoval:true,sessionId:scheme+scenario}),{scheme,scenario});
  await settle(page);await appearance(page,scheme);
  const before=await snapshot(page);
  await remove(0).focus();await page.keyboard.press('Enter');await expect(remove(1)).toBeFocused();
  assert.equal(await page.locator('.a-composer .a-attachment').count(),2,'Both original cards remain mounted before their receipts');
  if(scenario==='rejected'){
   await settleReceipt(offset,false);
   await remove(1).focus();await page.keyboard.press('Enter');
   await expect(remove(0)).toBeFocused();
   await settleReceipt(offset+1);await remove(0).focus();await page.keyboard.press('Enter');
   if(!await editor(page).evaluate(node=>document.activeElement===node))failures.push(`Pending removal destination reused: ${scheme}/${scenario}`);
   await settleReceipt(offset+2);
   offset+=3;
  }else{
   await page.keyboard.press('Enter');
   const editorFocused=await editor(page).evaluate(node=>document.activeElement===node);
   if(!editorFocused)failures.push(`Pending removal destination reused: ${scheme}/${scenario}`);
   if(scenario==='newer-focus'){
    await page.getByRole('button',{name:'Synthetic options'}).focus();
   }else if(scenario==='session-switch'){
    await page.evaluate(scheme=>window.readingSpaceFixture.configure({sessionId:scheme+'replacement'}),scheme);
    await settle(page);await editor(page).focus();
   }
   await settleReceipt(offset);await settleReceipt(offset+1);offset+=2;
   if(scenario==='newer-focus')await expect(page.getByRole('button',{name:'Synthetic options'})).toBeFocused();
   else if(scenario==='session-switch'){
    await expect(editor(page)).toBeFocused();
    assert.equal(await page.locator('.a-composer .a-attachment').count(),2,'Old receipts never remove replacement-session cards');
    // New same-ID cards must not inherit the old pending-removal fence.
    await remove(0).focus();await page.keyboard.press('Enter');await expect(remove(1)).toBeFocused();
    await settleReceipt(offset,false);offset++;
   }else if(editorFocused){
    await expect(editor(page)).toBeFocused();
    await page.keyboard.press('Tab');await expect(page.getByRole('button',{name:'Synthetic add'})).toBeFocused();
   }
  }
  assert.equal((await snapshot(page)).hash,before.hash,'Deferred removals do not change draft bytes');
  report.cases.push({scenario:'deferred-removal-'+scenario,scheme,pendingRequests:offset});
 }
 report.asyncRemovalFailures=failures;
 assert.deepEqual(failures,[],'Pending draft removals never become focus destinations');
}

async function checkOverflowCues(page){
 // Edge cues track actual overflow while editing, without masking the editor
 // or intercepting a pointer at either edge.
 await page.evaluate(()=>{
  window.readingSpaceFixture.configure({height:650,width:320,font:16,attachments:0});
  window.readingSpaceFixture.setDraft('');
 });
 await settle(page);
 const field=editor(page);
 await field.focus();
 const expectCues=async(above,below)=>{
  await settle(page);const {cueTop,cueBottom,mask,above:actualAbove,below:actualBelow}=await geometry(page);
  // Only actual hidden content beyond the editor's bottom padding triggers the
  // bottom edge fade; descenders on the last visible line must stay unfaded.
  below??=await field.evaluate(node=>{
   const padBottom=parseFloat(getComputedStyle(node).paddingBottom)||0;
   return node.scrollHeight-padBottom-node.clientHeight-node.scrollTop>1;
  });
  assert.deepEqual([actualAbove,actualBelow,cueTop,cueBottom],[above,below,above?'1':'0',below?'1':'0']);
  assert.equal(mask,'none','The focused editor is not masked');
  await expect(field).toBeFocused();
 };
 await expectCues(false,false);
 await page.keyboard.insertText('Synthetic editing '.repeat(15));
 await expectCues(true,false);
 for(const [fraction,above,below] of [[0,false,true],[.5,true,true],[1,true,false]]){
  await field.evaluate((node,fraction)=>{node.scrollTop=(node.scrollHeight-node.clientHeight)*fraction;},fraction);
  await expectCues(above,below);
  if(fraction===.5){
   assert.equal(await field.evaluate(node=>{
    const {left,top}=node.getBoundingClientRect();
    return [2,node.clientHeight-2].every(offset=>node.contains(document.elementFromPoint(left+node.clientWidth/2,top+offset)));
   }),true,'Both visible fades let pointer hits reach the editor');
   await page.emulateMedia({forcedColors:'active'});
   assert.deepEqual(await field.evaluate(node=>['::before','::after'].map(edge=>getComputedStyle(node.parentElement,edge).display)),['none','none']);
   await page.emulateMedia({forcedColors:'none'});
   await expectCues(true,true);
  }
 }
 const beforeReflow=await snapshot(page);
 await page.evaluate(()=>window.readingSpaceFixture.configure({width:1440}));
 await expectCues(false,false);
 assert.deepEqual(await snapshot(page),beforeReflow,'Fitting the same text after resize leaves draft, selection and editor identity intact');
 await page.evaluate(()=>window.readingSpaceFixture.configure({width:320}));
 await expectCues(true);
 await page.keyboard.press('ControlOrMeta+a');await page.keyboard.press('Backspace');
 await expectCues(false,false);
 report.cases.push({scenario:'editor-overflow-cues-input-scroll-resize-forced-colors',...await geometry(page)});
}

async function checkWhitespace(page){
 const failures=[];
 report.sourceHashes={};
 for(const path of ['src/composer.js','src/main-refresh.css','src/work-shell.css','tests/reading-space-composer-fixture.jsx','tests/reading-space-composer-browser.mjs']){
  const source=await readFile(root+path);
  report.sourceHashes[path]=createHash('sha256').update(source).digest('hex');
  const served=await page.request.get(new URL(path,page.url()).href);
  assert.equal(served.status(),200,`Served source: ${path}`);
  // Vite transforms JS/CSS; bind both original source and the actual served body.
  report.sourceHashes[path+':served']=createHash('sha256').update(await served.body()).digest('hex');
 }
 for(const scheme of ['light','dark'])for(const [width,height,density] of [[1440,1000,'comfortable'],[390,650,'compact']]){
  for(const [draftName,draft,suggestion,running] of [
   ['empty','','hidden',false],['short','Short synthetic draft','hidden',true],
   ['multiline','First line\n\nSecond line\n\nThird line','hidden',false],
   ['loading','','loading',false],['suggestion','','present',false],
  ]){
   await page.evaluate(value=>{window.readingSpaceFixture.configure(value);window.readingSpaceFixture.setDraft(value.draft);},{height,width,density,scheme,whitespace:true,attachments:0,font:16,draft,suggestion,running});
   await settle(page);
   const look=await appearance(page,scheme);
   await page.locator('.a-messages').evaluate(node=>{node.scrollTop=node.scrollHeight;});
   await settle(page);
   const g=await geometry(page);
   const tail=await page.locator('.a-messages').evaluate(node=>{
    const last=node.querySelector('[data-fixture-tail]'),box=node.getBoundingClientRect(),s=getComputedStyle(node);
    return {gap:box.bottom-last.getBoundingClientRect().bottom,padding:parseFloat(s.paddingBottom),after:parseFloat(getComputedStyle(node,'::after').height),atEnd:Math.abs(node.scrollHeight-node.clientHeight-node.scrollTop)<=1};
   });
   const row={scheme,width,height,density,look,draft:draftName,suggestion,running,...g,tail};report.cases.push(row);
   if(['empty','short','loading'].includes(draftName)&&g.editor>g.line+g.insets+1)failures.push(`Short editor reserves extra lines: ${scheme}/${width}/${draftName} ${g.editor}`);
   if(draftName==='multiline')assert.ok(g.editor>=g.line*3+g.insets-1,'Multiline draft grows naturally');
   if(draftName==='suggestion')await expect(page.getByRole('button',{name:'Use suggested message'})).toBeVisible();
   if(tail.gap>36)failures.push(`Duplicate tail reserve: ${scheme}/${width}/${draftName} ${tail.gap}`);
   assert.equal(tail.atEnd,true);
   await page.locator('.a-messages').evaluate(node=>{node.scrollTop-=200;});
   await settle(page);
   const anchor=await page.locator('[data-fixture-tail]').evaluate(node=>node.getBoundingClientRect().top);
   await page.evaluate(()=>window.readingSpaceFixture.configure({running:true}));
   await settle(page);
   assert.ok(Math.abs(await page.locator('[data-fixture-tail]').evaluate(node=>node.getBoundingClientRect().top)-anchor)<=1,'Status update does not pull a manual reader to the end');
   await page.getByRole('button',{name:'End & follow'}).click();await settle(page);
   assert.ok(await page.locator('.a-messages').evaluate(node=>Math.abs(node.scrollHeight-node.clientHeight-node.scrollTop)<=1));
  }
  await page.screenshot({path:`${output}/whitespace-${scheme}-${width}.png`});
 }
 report.whitespaceFailures=failures;
 assert.deepEqual(failures,[],'Compact natural editor and a single bounded transcript tail inset');
}

async function checkReadingSpace(page){
 const drafts=[['short','Synthetic short draft'],['three','First line\n\nSecond line\n\nThird line'],['long',Array.from({length:200},(_,i)=>`Synthetic line ${i}`).join('\n')]];
 for(const width of [1440,390,320]){
  for(const height of [1000,650,400,300]){
   for(const [draftName,draft] of drafts){
    for(const attachments of [0,1,8]){
     await page.evaluate(({height,width,attachments,draft})=>{window.readingSpaceFixture.configure({height,width,attachments,font:16});window.readingSpaceFixture.setDraft(draft);},{height,width,attachments,draft});
     await settle(page);
     const g=await geometry(page);
     assert.ok(Math.abs(g.layoutOuter-height)<=2,`Fixture layout resolved ${g.layoutOuter}px, expected ${height}px`);
     assert.ok(Math.abs(g.panelOuter-g.layoutInner)<=2,'Panel fills the actual layout content box, excluding appearance padding');
     assert.ok(g.messages>=g.panel*.5-2,`Half panel protected: ${width}/${height}/${draftName}/${attachments}`);
     assert.ok(g.messages>=g.panel*(2/3)-2||g.minimumLines===3&&height===300,'Usual layout leaves at least two thirds; smallest panels may need extra room for three lines');
     if(height>=650)assert.ok(g.messages>=g.panel*(2/3)-2);
     if(height===1000&&attachments===0)assert.ok(g.messages>=g.panel*.75-2,'Ordinary tall-panel writing preserves the 75% target');
     const editingLines=draftName==='short'?1:3;
     assert.ok(g.editor>=g.line*editingLines+g.insets-1,'Natural draft height retains the needed editing lines');
     if(draftName==='short')assert.ok(g.editor<=g.line+g.insets+1,'A one-line draft does not reserve two blank lines');
     assert.equal(g.minimumLines,3);
     const reachable=await reachableEditingLines(page,editingLines);
     assert.ok(g.formBottom<=g.panelBottom+1);
     assert.equal(g.mask,'none','No mask clips selected text or native caret');
     if(draftName==='long')assert.equal(g.overflow,true);
     if(draftName==='three'){
      assert.equal(await editor(page).locator(':scope > p').count(),3);
      assert.equal(g.overflow,false,'Three separate paragraphs fit without editor overflow');
     }
     report.cases.push({width,height,draft:draftName,attachments,...g,reachable});
    }
   }
  }
 }
 // Large text, very short panels and orientation/keyboard-style changes on the
 // same mounted editor. Public DOM selection + native keyboard, no PM internals.
 // Seed canonical Markdown: the editor serializes after undo. A raw trailing
 // newline in the fixture value is not part of the parsed document.
 const resizeDraft=['Selected synthetic words',...Array(200).fill('Long editing line')].join('\n\n');
 await page.evaluate(value=>{window.readingSpaceFixture.configure({height:650,width:390,attachments:0,font:16});window.readingSpaceFixture.setDraft(value);},resizeDraft);
 await settle(page);
 await editor(page).focus();
 await page.keyboard.press('Control+End');
 const beforeResizeEdit=await snapshot(page);
 // One native text input gives this fixture a single history event. A series
 // of per-character events can form multiple groups under CI scheduling.
 await page.keyboard.insertText(' preserved undo entry');await settle(page);
 const withUndoEntry=await snapshot(page);
 assert.notEqual(withUndoEntry.hash,beforeResizeEdit.hash,'The edit is recorded before the resize');
 await page.keyboard.press('Control+z');await settle(page);
 assert.equal((await snapshot(page)).hash,beforeResizeEdit.hash,'The fixture edit is a single undo event before resizing');
 await page.keyboard.press('Control+Shift+z');await settle(page);
 assert.equal((await snapshot(page)).hash,withUndoEntry.hash,'The fixture redo restores the exact edit before resizing');
 await page.keyboard.press('Control+Home');await page.keyboard.press('ArrowRight');await page.keyboard.press('Shift+ArrowRight');
 await settle(page); // Sample the editor selection after its native selectionchange is processed.
 const preserved=await snapshot(page);
 assert.notEqual(preserved.selection.anchorOffset,preserved.selection.focusOffset,'Fixture begins with an actual selected range');
 for(const dimensions of [{height:400,width:320,font:24},{height:400,width:390,font:23},{height:300,width:390,font:16},{height:180,width:320,font:16},{height:1000,width:1440,font:16}]){
  await page.evaluate(value=>window.readingSpaceFixture.configure(value),dimensions);
  await settle(page);
  const after=await snapshot(page),g=await geometry(page);
  assert.deepEqual(after,preserved,'Geometry-only changes retain hash, caret, undo source, editor identity and autosave count');
  const caretVisible=await editor(page).evaluate(node=>{
   const selection=getSelection(),range=document.createRange();range.setStart(selection.focusNode,selection.focusOffset);range.collapse(true);
   const caret=range.getBoundingClientRect(),field=node.getBoundingClientRect(),form=node.closest('form').getBoundingClientRect();
   return caret.height>0&&caret.top>=Math.max(field.top,form.top)-1&&caret.bottom<=Math.min(field.bottom,form.bottom)+1;
  });
  assert.equal(caretVisible,true,'Selected focus edge stays visible after resize');
  assert.ok(g.messages>=g.panel*.5-2);
  if(g.minimumLines>=3)assert.ok(g.editor>=g.line*3+g.insets-1);
  else assert.equal(g.minimumLines,2,'Only the extreme 180px panel needs a two-line fallback');
  const reachable=await reachableEditingLines(page,g.minimumLines);
  report.cases.push({scenario:'resize-large-type',...dimensions,...g,reachable});
 }
 await page.keyboard.press('Control+z');await settle(page);
 assert.equal((await snapshot(page)).hash,beforeResizeEdit.hash,'Undo entry created before geometry changes survives');
 await page.keyboard.press('Control+Shift+z');await settle(page);
 assert.equal((await snapshot(page)).hash,withUndoEntry.hash,'Redo of the preserved entry survives too');
 // Synthetic visualViewport-only keyboard, while the shell layout stays tall.
 await page.evaluate(()=>{
  window.readingSpaceFixture.configure({height:1000,width:390,font:16});
  window.fixtureViewport=new EventTarget();Object.assign(window.fixtureViewport,{height:300,offsetTop:0});
  Object.defineProperty(window,'visualViewport',{configurable:true,value:window.fixtureViewport});
  window.dispatchEvent(new Event('resize'));
 });
 await settle(page);
 let g=await geometry(page);
 assert.ok(g.panel<=300&&g.formBottom<=300);assert.ok(g.messages>=g.panel*.5-2);
 report.cases.push({scenario:'visual-viewport-keyboard',...g});
 await page.evaluate(()=>{window.fixtureViewport.height=1100;window.dispatchEvent(new Event('resize'));});
 await settle(page);
 g=await geometry(page);assert.ok(g.panel>=990,'Keyboard dismissal restores panel height, not a shrink ratchet');
 // Insert a quote via the public production API, expand it and retain document.
 await page.evaluate(()=>window.readingSpaceFixture.quote());await settle(page);
 await page.getByRole('button',{name:/Show all .* characters/}).click();await settle(page);
 const quoted=await snapshot(page);
 await page.evaluate(()=>window.readingSpaceFixture.configure({height:400,width:320,attachments:8,font:20}));await settle(page);
 assert.deepEqual(await snapshot(page),quoted);
 g=await geometry(page);assert.ok(g.messages>=g.panel*.5-2);
 report.cases.push({scenario:'rich-quote-many-attachments-large-type',...g});
 await checkOverflowCues(page);
 // Native Tab must reveal each control through the outer/attachment scrollers.
 await page.evaluate(()=>{window.readingSpaceFixture.configure({height:300,width:320,attachments:8,font:16});window.readingSpaceFixture.setDraft('Synthetic editing text');});
 await settle(page);
 await page.getByRole('button',{name:'Synthetic options',exact:true}).focus();
 await page.keyboard.press('Tab');
 const reached=new Set();
 for(let step=0;step<80;step++){
  const active=await page.evaluate(()=>{
   const node=document.activeElement;if(!node?.closest('.a-composer'))return null;
   const rect=node.getBoundingClientRect(),clip={left:0,top:visualViewport.offsetTop,right:innerWidth,bottom:visualViewport.offsetTop+visualViewport.height};
   for(let ancestor=node.parentElement;ancestor;ancestor=ancestor.parentElement){
    const style=getComputedStyle(ancestor),box=ancestor.getBoundingClientRect();
    if(/auto|scroll|hidden|clip/.test(style.overflowX)){clip.left=Math.max(clip.left,box.left);clip.right=Math.min(clip.right,box.right);}
    if(/auto|scroll|hidden|clip/.test(style.overflowY)){clip.top=Math.max(clip.top,box.top);clip.bottom=Math.min(clip.bottom,box.bottom);}
   }
   const width=Math.max(0,Math.min(rect.right,clip.right)-Math.max(rect.left,clip.left)),height=Math.max(0,Math.min(rect.bottom,clip.bottom)-Math.max(rect.top,clip.top));
   return {label:node.getAttribute('aria-label')||node.getAttribute('role'),visible:width>=Math.min(24,rect.width)-1&&height>=Math.min(24,rect.height)-1};
  });
  if(active){assert.equal(active.visible,true,'Native Tab reveals the active control inside the panel');if(active.label)reached.add(active.label);}
  await page.keyboard.press('Tab');
 }
 for(const label of ['Synthetic add','Synthetic primary','Synthetic options','Message Amplifier'])assert.ok(reached.has(label),`Native Tab reached ${label}`);
 assert.ok([...reached].some(name=>name.startsWith('Remove Synthetic attachment 7 ')),'Last attachment remove control is reachable');
 report.cases.push({scenario:'native-tab-scroll-reachability',controls:reached.size});
 // Editing and native undo still round-trip without replacing the editor.
 await editor(page).focus();await page.keyboard.press('Control+End');const beforeEdit=await snapshot(page);
 await page.keyboard.insertText(' appended');await settle(page);const edited=await snapshot(page);
 assert.notEqual(edited.hash,beforeEdit.hash);assert.ok(edited.changes>beforeEdit.changes);
 await page.keyboard.press('Control+z');await settle(page);const undone=await snapshot(page);
 assert.equal(undone.hash,beforeEdit.hash);assert.equal(undone.sameEditor,true);
 report.cases.push({scenario:'native-edit-undo-autosave-echo',sameEditor:undone.sameEditor});
 // Generic label API used by inline answers, not a second editor implementation.
 const beforeLabel=await snapshot(page);
 await page.evaluate(()=>window.readingSpaceFixture.configure({ariaLabel:'Your answer: Synthetic question (fixture)'}));await settle(page);
 const answer=page.getByRole('textbox',{name:'Your answer: Synthetic question (fixture)',exact:true});
 await expect(answer).toHaveAttribute('data-view-label','Your answer: Synthetic question (fixture)');
 await expect(answer).toHaveAttribute('data-private','true');await expect(answer).toHaveAttribute('data-action','view.update');
 assert.deepEqual(await snapshot(page),beforeLabel,'Changing accessible label preserves draft, selection, focus and editor identity');
 await page.evaluate(()=>window.readingSpaceFixture.configure({ariaLabel:undefined}));await settle(page);
 await expect(editor(page)).toHaveAttribute('data-view-label','Message Amplifier');
 report.cases.push({scenario:'generic-accessible-label-update-and-default',sameEditor:(await snapshot(page)).sameEditor});
 // The inline form-less editor shares this conversation but never sets/owns
 // the main form's visual-viewport cap. Unmount must not erase that cap.
 await page.evaluate(()=>window.readingSpaceFixture.configure({height:650,inline:true}));await settle(page);
 await expect(page.getByRole('textbox',{name:'Synthetic inline answer',exact:true})).toHaveCount(1);
 const beforeInlineUnmount=await page.locator('.a-conversation').evaluate(node=>node.style.getPropertyValue('--a-composer-visible-panel-height'));
 assert.notEqual(beforeInlineUnmount,'');
 await page.evaluate(()=>{
  const panel=document.querySelector('.a-conversation');
  window.inlineUnmountCapMissing=false;
  window.inlineUnmountObserver=new MutationObserver(()=>{
   if(!panel.style.getPropertyValue('--a-composer-visible-panel-height'))window.inlineUnmountCapMissing=true;
  });
  window.inlineUnmountObserver.observe(panel,{attributes:true,attributeFilter:['style']});
 });
 await page.evaluate(()=>window.readingSpaceFixture.configure({inline:false}));await settle(page);
 await expect(page.getByRole('textbox',{name:'Synthetic inline answer',exact:true})).toHaveCount(0);
 assert.equal(await page.locator('.a-conversation').evaluate(node=>node.style.getPropertyValue('--a-composer-visible-panel-height')),beforeInlineUnmount);
 assert.equal(await page.evaluate(()=>{window.inlineUnmountObserver.disconnect();return window.inlineUnmountCapMissing;}),false,'Main cap never disappears between inline cleanup and a later main-editor layout frame');
 const afterInlineUnmount=await geometry(page);assert.ok(afterInlineUnmount.messages>=afterInlineUnmount.panel*.5-2);
 report.cases.push({scenario:'inline-unmount-retains-main-cap',...afterInlineUnmount});
}

async function checkQuoteCapacity(page){
 // A collapsed quote card is read as one block. The form may take the room to
 // show it whole, up to the same half-panel limit as before. Everything here is
 // measured against what the editor actually shows through the form's clip.
 const measure=()=>page.locator('.a-composer').evaluate(form=>{
  const n=value=>parseFloat(value)||0,field=form.querySelector('[role="textbox"]'),style=getComputedStyle(field);
  const eb=field.getBoundingClientRect(),fb=form.getBoundingClientRect(),panel=form.closest('.a-conversation');
  const top=Math.max(eb.top+n(style.borderTopWidth)+n(style.paddingTop),fb.top,visualViewport.offsetTop);
  const bottom=Math.min(eb.bottom-n(style.borderBottomWidth)-n(style.paddingBottom),fb.bottom,visualViewport.offsetTop+visualViewport.height);
  return {panel:panel.getBoundingClientRect().height,messages:panel.querySelector('.a-messages').getBoundingClientRect().height,
   form:fb.height,formMax:n(form.style.maxHeight),formScrolls:form.scrollHeight>form.clientHeight+1,chromeScroll:form.dataset.chromeScroll,
   editor:eb.height,editorMax:n(field.style.maxHeight),chrome:fb.height-eb.height,visible:Math.max(0,bottom-top),
   cards:[...field.querySelectorAll('.a-composer-quote')].map(card=>{
    const box=card.getBoundingClientRect();
    return {height:box.height,expanded:!!card.querySelector('[aria-expanded="true"]'),whole:box.top>=top-1&&box.bottom<=bottom+1,above:box.top-top,below:box.bottom-bottom};
   })};
 });
 // Real wheel over the editor, until that card's top (or bottom) is at the edge of what the editor shows.
 const wheel=async(index,edge='above')=>{
  const box=await editor(page).boundingBox();await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  for(let attempt=0;attempt<5;attempt++){
   const offset=(await measure()).cards[index][edge];
   if(Math.abs(offset)<=1)break;
   await page.mouse.wheel(0,Math.round(offset));await settle(page);
  }
  return measure();
 };
 const roomy={height:1000,width:1440,font:16,attachments:1,attachmentNames:'short',scheme:'light',whitespace:false,suggestion:'hidden',submittedControl:false};
 await page.evaluate(config=>{window.readingSpaceFixture.configure(config);window.readingSpaceFixture.setDraft('Synthetic commentary');},roomy);
 await settle(page);
 const plainDraft=await snapshot(page),plain=await measure();
 await page.evaluate(()=>window.readingSpaceFixture.quote());await settle(page);
 const one=await measure();
 assert.equal(one.cards.length,1);assert.equal(one.cards[0].expanded,false);
 assert.ok(plain.editorMax<one.cards[0].height,'Without the rule this card is taller than the editor may be: '+JSON.stringify({plain:plain.editorMax,card:one.cards[0].height}));
 assert.ok(one.visible>=one.cards[0].height-1,'With room, what the editor shows through the form is at least one whole card: '+JSON.stringify(one));
 assert.equal(one.formScrolls,false,'The form holds its chrome and that editor without scrolling');
 assert.ok(Math.abs(one.editor+one.chrome-one.form)<=1&&one.form<=one.formMax+1);
 assert.ok(one.form<=one.panel/2&&one.messages>=one.panel/2-2,'The half-panel limit and the transcript minimum hold');
 assert.equal((await wheel(0)).cards[0].whole,true,'Scrolled to it by wheel, the whole card is in view');
 // Two cards of different height: the taller one sets the capacity, wherever it is.
 await page.evaluate(()=>window.readingSpaceFixture.quote('Short synthetic reference.'));await settle(page);
 const two=await measure();
 assert.equal(two.cards.length,2);
 const tall=cards=>cards.findIndex(card=>card.height===Math.max(...cards.map(row=>row.height)));
 assert.ok(Math.abs(two.editorMax-one.editorMax)<=1,'A further, shorter card does not change the capacity');
 const first=page.locator('.a-composer .a-composer-quote').first();
 await first.getByRole('button',{name:'Move quote later',exact:true}).click();await settle(page);
 const moved=await measure();
 assert.notEqual(tall(moved.cards),tall(two.cards),'The cards changed places');
 assert.ok(Math.abs(moved.editorMax-two.editorMax)<=1&&Math.abs(moved.formMax-two.formMax)<=1,'Moving a card does not change the capacity: '+JSON.stringify({plain,one,two,moved}));
 assert.equal((await wheel(tall(moved.cards))).cards[tall(moved.cards)].whole,true);
 // An expanded card has no bound and does not count: the composer does not grow with it.
 await page.locator('.a-composer').getByRole('button',{name:/^Show all \d+ characters$/}).click();await settle(page);
 const expanded=await measure();
 assert.equal(expanded.cards.filter(card=>card.expanded).length,1);
 assert.ok(expanded.editorMax<one.editorMax-1&&expanded.form<one.form-1,'Only the remaining collapsed card asks for room: '+JSON.stringify({expanded:expanded.editorMax,one:one.editorMax}));
 assert.ok(expanded.form<=expanded.panel/2&&expanded.messages>=expanded.panel/2-2);
 await page.locator('.a-composer').getByRole('button',{name:'Collapse quote',exact:true}).click();await settle(page);
 assert.ok(Math.abs((await measure()).editorMax-one.editorMax)<=1,'Collapsed again, the card asks for its room again');
 report.cases.push({scenario:'quote-card-capacity-room-reorder-expand',plain,one,two,moved,expanded});
 // A short panel with enlarged text: the limit is the old half, the card is
 // taller than the editor shows, and it is reached by ordinary scrolling.
 await page.evaluate(()=>window.readingSpaceFixture.configure({height:400,width:320,font:24}));await settle(page);
 const tight=await measure(),index=tall(tight.cards);
 assert.ok(tight.form<=tight.panel/2+1&&tight.messages>=tight.panel/2-2,'A constrained panel keeps its half for the transcript: '+JSON.stringify(tight));
 assert.ok(tight.visible<tight.cards[index].height,'This panel cannot show the card whole');
 assert.ok(Math.abs((await wheel(index,'above')).cards[index].above)<=1,'Its top is reached by wheel');
 assert.ok(Math.abs((await wheel(index,'below')).cards[index].below)<=1,'Its end is reached by wheel');
 await editor(page).click();await settle(page);
 const lines=await reachableEditingLines(page,1);
 report.cases.push({scenario:'quote-card-capacity-short-enlarged',tight,lines});
 // Removing the cards keeps the commentary and returns the plain capacity.
 await page.evaluate(config=>window.readingSpaceFixture.configure(config),roomy);await settle(page);
 for(let left=2;left>0;left--){
  await page.locator('.a-composer .a-composer-quote').first().getByRole('button',{name:'Remove quote',exact:true}).click();await settle(page);
  assert.equal(await page.locator('.a-composer .a-composer-quote').count(),left-1);
  assert.equal(await page.evaluate(()=>!!document.activeElement?.closest('.a-composer')),true,'Focus stays in the composer after removing a quote');
 }
 const after=await measure(),afterDraft=await snapshot(page);
 assert.equal(afterDraft.length,plainDraft.length,'The commentary is unchanged');
 assert.equal(await editor(page).evaluate(node=>node.textContent),'Synthetic commentary');
 assert.ok(Math.abs(after.editorMax-plain.editorMax)<=1&&Math.abs(after.formMax-plain.formMax)<=1,'Without cards the capacity is the plain one again: '+JSON.stringify({after:[after.editorMax,after.formMax],plain:[plain.editorMax,plain.formMax]}));
 report.cases.push({scenario:'quote-card-capacity-removal',after});
}

async function checkQuoteHeader(page){
 // 320 x 768 with enlarged text and a long source name. The composer is at
 // its half of the panel, and the editor shows less than the head of a quote
 // card is high. The head scrolls with its card, so the quoted text is read
 // by ordinary scrolling and every control is reached by wheel and by Tab.
 const enlarged=await page.addStyleTag({content:'#amp-one{--a-text-lg:24px;--a-text-sm:20px} #amp-one .a-composer-quote small{font-size:1rem}'});
 const source='Sent by Amplifier from another chat',short='Short synthetic reference.';
 try{
  await page.evaluate(()=>{
   window.readingSpaceFixture.configure({height:768,width:320,font:24,attachments:2,attachmentNames:'short',scheme:'light',whitespace:false,suggestion:'hidden',submittedControl:false});
   window.readingSpaceFixture.setDraft('Synthetic commentary');
  });
  await settle(page);
  for(const excerpt of [short,undefined]){await page.evaluate(([excerpt,source])=>window.readingSpaceFixture.quote(excerpt,source),[excerpt,source]);await settle(page);}
  const cards=page.locator('.a-composer .a-composer-quote');
  await expect(cards).toHaveCount(2);
  // One card, measured against what the editor shows through the form.
  const read=index=>cards.nth(index).evaluate(card=>{
   const n=value=>parseFloat(value)||0,field=card.closest('[role="textbox"]'),form=field.closest('form'),style=getComputedStyle(field);
   const eb=field.getBoundingClientRect(),fb=form.getBoundingClientRect();
   const top=Math.max(eb.top+n(style.borderTopWidth)+n(style.paddingTop),fb.top),bottom=Math.min(eb.bottom-n(style.borderBottomWidth)-n(style.paddingBottom),fb.bottom);
   const shown=el=>{const r=el.getBoundingClientRect();return r.top>=top-1&&r.bottom<=bottom+1&&el.contains(document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2));};
   const head=card.querySelector('.a-composer-quote-head'),pre=card.querySelector('pre');
   let readable=false;
   for(let i=0;i<Math.min(pre.firstChild?.length||0,400)&&!readable;i++){
    if(/\s/.test(pre.firstChild.textContent[i]))continue;
    const range=document.createRange();range.setStart(pre.firstChild,i);range.setEnd(pre.firstChild,i+1);
    const r=range.getBoundingClientRect();
    readable=r.top>=top-1&&r.bottom<=bottom+1&&pre.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
   }
   return {shown:bottom-top,head:head.getBoundingClientRect().height,position:getComputedStyle(head).position,readable,text:pre.textContent,
    scroll:{top:field.scrollTop,rest:field.scrollHeight-field.clientHeight-field.scrollTop},
    offsets:{head:head.getBoundingClientRect().top-top,text:pre.getBoundingClientRect().top-top,tools:card.querySelector('.a-composer-quote-tools').getBoundingClientRect().top-top},
    controls:[...head.querySelectorAll('button')].map(button=>({label:button.getAttribute('aria-label'),name:button.textContent,width:button.getBoundingClientRect().width,height:button.getBoundingClientRect().height,shown:shown(button)}))};
  });
  // Real wheel over the editor until that part of the card is at the top of what the editor shows.
  const wheel=async(index,part)=>{
   const box=await editor(page).boundingBox();await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
   for(let attempt=0;attempt<6;attempt++){
    const now=await read(index),offset=now.offsets[part];
    if(Math.abs(offset)<=1||(offset<0?now.scroll.top<1:now.scroll.rest<1))break;
    await page.mouse.wheel(0,Math.round(offset));await settle(page);
   }
   return read(index);
  };
  const draft=await snapshot(page),observed=[];
  for(const index of [0,1]){
   const text=await wheel(index,'text');
   assert.ok(text.readable,`Quote ${index+1}: its text is readable when scrolled to, not covered by its head: `+JSON.stringify({shown:text.shown,head:text.head,position:text.position}));
   const head=await wheel(index,'head');
   assert.equal(head.controls.length,4);
   assert.equal(head.controls[0].name,source,'The whole source name is on its control');
   assert.equal(head.controls[0].shown,true,`Quote ${index+1}: the source control is reached by wheel`);
   const tools=await wheel(index,'tools');
   for(const control of tools.controls.slice(1)){
    assert.equal(control.shown,true,`Quote ${index+1}: ${control.label} is reached by wheel`);
    assert.ok(control.width>=36&&control.height>=36,`Quote ${index+1}: ${control.label} keeps its target`);
   }
   observed.push({index,shown:text.shown,head:text.head,position:text.position});
  }
  assert.ok(observed.some(row=>row.head>row.shown),'This case is the stress it claims: a head taller than the editor shows: '+JSON.stringify(observed));
  assert.equal((await snapshot(page)).hash,draft.hash,'Reading the quotes by wheel changes nothing');
  // By keyboard: Tab from the editor goes through each card's controls, and each is brought into view.
  await editor(page).focus();
  const reached=[];
  for(let step=0;step<8;step++){
   await page.keyboard.press('Tab');await settle(page);
   const now=await page.evaluate(()=>{
    const node=document.activeElement,card=node?.closest?.('.a-composer-quote');if(!card)return null;
    const field=card.closest('[role="textbox"]'),form=field.closest('form'),n=value=>parseFloat(value)||0,style=getComputedStyle(field),eb=field.getBoundingClientRect(),fb=form.getBoundingClientRect();
    const top=Math.max(eb.top+n(style.borderTopWidth)+n(style.paddingTop),fb.top),bottom=Math.min(eb.bottom-n(style.borderBottomWidth)-n(style.paddingBottom),fb.bottom),r=node.getBoundingClientRect();
    return {label:node.getAttribute('aria-label')||node.textContent,card:[...field.querySelectorAll('.a-composer-quote')].indexOf(card),disabled:node.disabled,
     shown:r.bottom>top&&r.top<bottom&&node.contains(document.elementFromPoint((r.left+r.right)/2,Math.min(bottom-1,Math.max(top+1,(r.top+r.bottom)/2))))};
   });
   if(!now)break;
   reached.push(now);
  }
  assert.deepEqual(reached.map(row=>row.card+':'+row.label),['0:Go to original quoted message','0:Move quote later','0:Remove quote','1:Go to original quoted message','1:Move quote earlier','1:Remove quote','1:Show all 930 characters'],'Tab reaches every enabled control of both cards in order');
  assert.deepEqual(reached.filter(row=>!row.shown),[],'Each control is brought into view when it is focused');
  // Reorder and removal by keyboard keep the quoted text, the commentary and a place for focus.
  const texts=await cards.evaluateAll(list=>list.map(card=>card.querySelector('pre').textContent));
  await cards.nth(0).getByRole('button',{name:'Move quote later',exact:true}).focus();await page.keyboard.press('Enter');await settle(page);
  assert.deepEqual(await cards.evaluateAll(list=>list.map(card=>card.querySelector('pre').textContent)),[texts[1],texts[0]],'The cards changed places and kept their text');
  assert.equal(await page.evaluate(()=>!!document.activeElement?.closest('.a-composer-quote')),true,'Focus stays on a control of the moved card');
  await cards.nth(1).getByRole('button',{name:'Remove quote',exact:true}).focus();await page.keyboard.press('Enter');await settle(page);
  await expect(cards).toHaveCount(1);
  assert.equal(await cards.nth(0).evaluate(card=>card.querySelector('pre').textContent),texts[1],'The other quote is unchanged');
  assert.equal(await page.evaluate(()=>!!document.activeElement?.closest('.a-composer')),true,'Focus stays in the composer after removal');
  assert.match(await editor(page).evaluate(node=>node.textContent),/Synthetic commentary/);
  report.cases.push({scenario:'quote-head-scrolls-with-card-enlarged-320x768',observed,reached});
  await page.screenshot({path:`${output}/quote-head-enlarged-320x768.png`});
 }finally{await enlarged.evaluate(node=>node.remove());}
}

async function checkSendFocus(){
 // Keyboard focus on the primary action is visible. Send is filled with the
 // accent, so its ring is outside the button, on the composer surface: not
 // cut, not covered, 3:1 against what it is drawn on. The composer boundary
 // and the other controls keep their ring inside.
 const ring=locator=>locator.evaluate(el=>{
  const style=getComputedStyle(el),box=el.getBoundingClientRect(),width=parseFloat(style.outlineWidth),offset=parseFloat(style.outlineOffset);
  const name=node=>node?(node.getAttribute?.('aria-label')||(typeof node.className==='string'&&node.className)||node.tagName):'nothing';
  // The painted ring: the border box grown by offset plus width on every side.
  // It must fit the viewport and, on each axis an ancestor clips, that
  // ancestor's padding box.
  const reach=offset+width,outer={left:box.left-reach,top:box.top-reach,right:box.right+reach,bottom:box.bottom+reach};
  const cut=[],clips=[];
  if(outer.left<0||outer.top<0||outer.right>innerWidth||outer.bottom>innerHeight)cut.push('viewport');
  for(let node=el.parentElement;node&&node!==document.documentElement;node=node.parentElement){
   const clip=getComputedStyle(node),across=clip.overflowX!=='visible',down=clip.overflowY!=='visible';if(!across&&!down)continue;
   const edge=node.getBoundingClientRect(),left=edge.left+parseFloat(clip.borderLeftWidth),top=edge.top+parseFloat(clip.borderTopWidth),
    right=edge.right-parseFloat(clip.borderRightWidth),bottom=edge.bottom-parseFloat(clip.borderBottomWidth);
   clips.push({node:name(node),across,down,room:{left:outer.left-left,top:outer.top-top,right:right-outer.right,bottom:bottom-outer.bottom}});
   if(across&&(outer.left<left-.5||outer.right>right+.5)||down&&(outer.top<top-.5||outer.bottom>bottom+.5))cut.push(name(node));
  }
  // The middle of the ring's band on each side: what is painted there, and on what.
  const middle=offset+width/2,x=(box.left+box.right)/2,y=(box.top+box.bottom)/2;
  const parse=color=>{const m=/rgba?\(([^)]+)\)/.exec(color);if(!m)return null;const [r,g,b,a=1]=m[1].split(/[ ,/]+/).filter(Boolean).map(Number);return {r,g,b,a}};
  const samples=[[x,box.top-middle],[x,box.bottom+middle],[box.left-middle,y],[box.right+middle,y]].map(([px,py])=>{
   const top=document.elementFromPoint(px,py);let backdrop=null;
   for(let node=top;node&&!backdrop;node=node.parentElement){const color=parse(getComputedStyle(node).backgroundColor);if(color&&color.a===1)backdrop=color}
   // An element beside the control may reach under the ring. It covers the ring
   // only if it, or something between it and the control's own ancestors, paints there.
   let covering=false;
   for(let node=top;node&&node!==el&&!node.contains(el);node=node.parentElement){
    const paint=getComputedStyle(node),fill=parse(paint.backgroundColor);
    if(fill&&fill.a>0||paint.backgroundImage!=='none')covering=true;
   }
   return {top:name(top),covering:covering||!top,backdrop};
  });
  const luminance=c=>[c.r,c.g,c.b].map(v=>{const s=v/255;return s<=.04045?s/12.92:((s+.055)/1.055)**2.4}).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
  const ink=parse(style.outlineColor);
  const ratios=samples.map(sample=>{if(!sample.backdrop||!ink)return 0;const under=sample.backdrop,mixed={r:ink.a*ink.r+(1-ink.a)*under.r,g:ink.a*ink.g+(1-ink.a)*under.g,b:ink.a*ink.b+(1-ink.a)*under.b};const a=luminance(mixed),b=luminance(under);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)});
  return {focusVisible:el.matches(':focus-visible'),style:style.outlineStyle,width,offset,color:style.outlineColor,
   box:{width:box.width,height:box.height},reach,clips,cut,covered:samples.filter(sample=>sample.covering).map(sample=>sample.top),under:samples.map(sample=>sample.top),contrast:Math.min(...ratios)};
 });
 const cases=[
  {name:'light 1280',width:1280,height:900,scheme:'light'},{name:'dark 1280',width:1280,height:900,scheme:'dark'},
  {name:'light 390 coarse',width:390,height:844,scheme:'light',touch:true},{name:'dark 320',width:320,height:700,scheme:'dark'},
  {name:'forced colors 1280',width:1280,height:900,scheme:'light',forced:true},{name:'forced colors 390',width:390,height:844,scheme:'light',forced:true},
 ];
 for(const item of cases){
  const context=await browser.newContext({viewport:{width:item.width,height:item.height},hasTouch:!!item.touch});
  const page=await context.newPage();
  try{
   page.on('pageerror',error=>report.errors.push(error.message));
   await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.pathname.startsWith('/api/')||!['127.0.0.1','localhost'].includes(url.hostname)&&!['data:','blob:'].includes(url.protocol)){report.blockedRequests++;return route.abort('blockedbyclient');}
    return route.continue();
   });
   if(item.forced)await page.emulateMedia({forcedColors:'active'});
   await page.goto(vite.resolvedUrls.local[0]+'reading-space-composer');
   await expect(editor(page)).toBeVisible();
   await page.waitForFunction(()=>!!window.readingSpaceFixture);
   await page.evaluate(item=>{window.readingSpaceFixture.configure({height:item.height,width:item.width,font:16,attachments:0,scheme:item.scheme,whitespace:false,suggestion:'hidden',submittedControl:false})},item);
   await settle(page);
   if(item.touch)assert.equal(await page.evaluate(()=>matchMedia('(pointer:coarse)').matches),true,item.name);
   const send=page.getByRole('button',{name:'Synthetic primary',exact:true}),add=page.getByRole('button',{name:'Synthetic add',exact:true});
   const keyboardFocus=async control=>{await control.focus();await page.keyboard.press('Tab');await page.keyboard.press('Shift+Tab');await expect(control).toBeFocused()};
   const resting=await send.evaluate(el=>{const box=el.getBoundingClientRect();return {width:box.width,height:box.height}});
   await keyboardFocus(send);
   const focused=await ring(send);
   assert.equal(focused.focusVisible,true,item.name+': real keyboard focus on Send');
   assert.equal(focused.style,'solid',item.name);assert.ok(focused.width>=2,item.name+': at least 2px');
   assert.deepEqual(focused.cut,[],item.name+': the ring is not cut');
   assert.deepEqual(focused.covered,[],item.name+': nothing is painted over the ring');
   assert.ok(focused.contrast>=3,`${item.name}: ring contrast ${focused.contrast.toFixed(2)} against what it is drawn on`);
   assert.deepEqual(focused.box,resting,item.name+': the target is unchanged by focus');
   // The composer boundary keeps its ring inside while Send has focus, and another control keeps its own inside.
   const surface=await send.evaluate(el=>{const style=getComputedStyle(el.closest('.a-compose-surface'));return {style:style.outlineStyle,width:parseFloat(style.outlineWidth),offset:parseFloat(style.outlineOffset)}});
   assert.deepEqual(surface,{style:'solid',width:2,offset:-2},item.name+': composer boundary');
   await keyboardFocus(add);
   const other=await ring(add);
   assert.equal(other.offset,-2,item.name+': the add control keeps its ring inside');
   assert.ok(other.contrast>=3,`${item.name}: the add control's ring contrast ${other.contrast.toFixed(2)}`);
   // Control: an ancestor that clips closer than the ring reaches is reported.
   const clipping=await page.addStyleTag({content:'#amp-one .a-compact-composer .a-compose-end{overflow:hidden}'});
   await keyboardFocus(send);
   const clipped=await ring(send);await clipping.evaluate(node=>node.remove());
   assert.ok(clipped.cut.some(by=>by.includes('a-compose-end')),item.name+': control, a ring cut by a clipping parent is reported '+JSON.stringify(clipped.cut));
   // Control: the same measurement with Send's ring forced inside its fill.
   await page.addStyleTag({content:'#amp-one .a-compact-composer .a-compose-end>.a-send:focus-visible{outline-offset:-2px!important}'});
   await keyboardFocus(send);
   const inside=await ring(send);
   if(!item.forced)assert.ok(inside.contrast<3,`${item.name}: control, a ring inside the accent fill measures ${inside.contrast.toFixed(2)}`);
   report.cases.push({scenario:'send-focus-ring',case:item.name,clippedControl:clipped.cut,send:focused,add:{offset:other.offset,contrast:other.contrast},insideControl:{offset:inside.offset,contrast:inside.contrast}});
   if(item.name==='light 1280')await page.screenshot({path:`${output}/send-focus.png`});
  }finally{await context.close()}
 }
}
async function checkQuoteSourceTarget(){
 // A coarse pointer. Every control in the head of a quote card is a 44 px
 // target in both directions, the source control with a short name included,
 // and a long source name is still whole and inside its card. Tab reaches
 // each control with at least a target's worth of it in view and in reach.
 const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
 const page=await context.newPage();
 const long='Sent by Amplifier from another chat';
 try{
  page.on('pageerror',error=>report.errors.push(error.message));
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.pathname.startsWith('/api/')||!['127.0.0.1','localhost'].includes(url.hostname)&&!['data:','blob:'].includes(url.protocol)){report.blockedRequests++;return route.abort('blockedbyclient');}
   return route.continue();
  });
  await page.goto(vite.resolvedUrls.local[0]+'reading-space-composer');
  await expect(editor(page)).toBeVisible();
  await page.waitForFunction(()=>!!window.readingSpaceFixture);
  assert.equal(await page.evaluate(()=>matchMedia('(pointer:coarse)').matches),true,'This case runs with a coarse pointer');
  await page.evaluate(()=>{
   window.readingSpaceFixture.configure({height:844,width:390,font:16,attachments:0,scheme:'light',whitespace:false,suggestion:'hidden',submittedControl:false});
   window.readingSpaceFixture.setDraft('Synthetic commentary');
  });
  await settle(page);
  for(const [excerpt,source] of [['Short synthetic reference.','You'],['Second synthetic reference.',long]]){await page.evaluate(([excerpt,source])=>window.readingSpaceFixture.quote(excerpt,source),[excerpt,source]);await settle(page);}
  const cards=page.locator('.a-composer .a-composer-quote');
  await expect(cards).toHaveCount(2);
  const heads=await cards.evaluateAll(list=>list.map(card=>{
   const frame=card.getBoundingClientRect();
   return [...card.querySelectorAll('.a-composer-quote-head button')].map(button=>{
    const r=button.getBoundingClientRect();
    return {label:button.getAttribute('aria-label'),name:button.textContent,width:r.width,height:r.height,
     insideCard:r.left>=frame.left-1&&r.right<=frame.right+1,cut:button.scrollWidth>button.clientWidth+1};
   });
  }));
  assert.deepEqual(heads.map(row=>row[0].name).sort(),['You',long].sort(),'Both source names are whole on their controls');
  for(const head of heads){
   assert.equal(head.length,4);
   for(const control of head){
    assert.ok(control.width>=44&&control.height>=44,`${control.label} (${control.name||'tool'}) is a 44 px target in both directions: `+JSON.stringify({width:control.width,height:control.height}));
    assert.ok(control.insideCard&&!control.cut,`${control.label} is inside its card and not cut`);
   }
  }
  // Tab from the editor, with the coarse pointer: each control in order, with a target's worth of it shown and in reach.
  await editor(page).focus();
  const reached=[];
  for(let step=0;step<8;step++){
   await page.keyboard.press('Tab');await settle(page);
   const now=await page.evaluate(()=>{
    const node=document.activeElement,card=node?.closest?.('.a-composer-quote');if(!card)return null;
    const field=card.closest('[role="textbox"]'),form=field.closest('form'),n=value=>parseFloat(value)||0,style=getComputedStyle(field),eb=field.getBoundingClientRect(),fb=form.getBoundingClientRect();
    // A scroller shows its content up to its padding edge, so that is where a control can be seen and reached.
    const top=Math.max(eb.top+n(style.borderTopWidth),fb.top),bottom=Math.min(eb.bottom-n(style.borderBottomWidth),fb.bottom),r=node.getBoundingClientRect();
    const shownTop=Math.max(r.top,top),shownBottom=Math.min(r.bottom,bottom);
    return {label:node.getAttribute('aria-label')||node.textContent,card:[...field.querySelectorAll('.a-composer-quote')].indexOf(card),
     shownHeight:Math.max(0,shownBottom-shownTop),width:r.width,hit:shownBottom>shownTop&&node.contains(document.elementFromPoint((r.left+r.right)/2,(shownTop+shownBottom)/2))};
   });
   if(!now)break;
   reached.push(now);
  }
  assert.deepEqual(reached.map(row=>row.card+':'+row.label).sort(),['0:Go to original quoted message','0:Move quote later','0:Remove quote','1:Go to original quoted message','1:Move quote earlier','1:Remove quote'].sort(),'Tab reaches every enabled control of both cards');
  // The browser scrolls a focused control to the editor's edge at a fractional position: 44 px less the usual 1 px.
  assert.deepEqual(reached.filter(row=>!(row.hit&&row.shownHeight>=43&&row.width>=44)),[],'Each focused control has a 44 px target of itself shown and in reach');
  report.cases.push({scenario:'quote-source-control-coarse-target',heads,reached});
  await page.screenshot({path:`${output}/quote-source-coarse.png`});
 }finally{await context.close();}
}

try{
 const page=await fixturePage();
 if(process.argv.includes('--async-removal'))await checkAsyncRemoval(page);
 else if(process.argv.includes('--draft-attachments'))await checkAttachmentCards(page);
 else if(process.argv.includes('--whitespace'))await checkWhitespace(page);
 else if(process.argv.includes('--overflow-cues'))await checkOverflowCues(page);
 else if(process.argv.includes('--quote-capacity'))await checkQuoteCapacity(page);
 else if(process.argv.includes('--quote-head'))await checkQuoteHeader(page);
 else if(process.argv.includes('--quote-source'))await checkQuoteSourceTarget();
 else if(process.argv.includes('--send-focus'))await checkSendFocus();
 else{await checkReadingSpace(page);await checkQuoteCapacity(page);await checkQuoteHeader(page);await checkQuoteSourceTarget();}
 assert.deepEqual(report.errors,[]);assert.equal(report.blockedRequests,0);
 await page.screenshot({path:`${output}/reading-space.png`,mask:[page.locator('input,textarea,[contenteditable],[data-private]')]});
 report.status='passed';console.log(JSON.stringify({status:report.status,cases:report.cases.length,scope:report.scope}));
}catch(error){report.status='failed';report.failure=error.message;throw error;}
finally{
 await writeFile(`${output}/result.json`,JSON.stringify(report,null,2));
 await browser?.close();await vite?.close();
}