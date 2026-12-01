import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {expect} from '@playwright/test';

export const sentImageHtml=`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body><div id="amp-one" class="a-chat-shell a-approachable-shell"></div><script type="module" src="/tests/sent-image-fixture.jsx"></script></body></html>`;

const dimensions=[[1280,800],[800,1280]];
const ids=['a'.repeat(32),'b'.repeat(32)];
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');

function geometry(button){
 const box=node=>{const r=node.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height};};
 const strip=button.closest('.a-attachments'),pane=strip.closest('.a-messages');
 const control=box(button),outline=getComputedStyle(button),hits=[];
 for(const x of [.2,.5,.8].map(fraction=>control.left+control.width*fraction)){
  for(const y of [.2,.5,.8].map(fraction=>control.top+control.height*fraction)){
   hits.push(button.contains(document.elementFromPoint(x,y)));
  }
 }
 const card=button.closest('.a-attachment');
 return {control,card:box(card),thumbnail:box(card.querySelector('img')),strip:box(strip),pane:box(pane),viewport:[innerWidth,innerHeight],
  inlineScroll:[strip.clientWidth,strip.scrollWidth,strip.scrollLeft,pane.clientWidth,pane.scrollWidth,pane.scrollLeft],
  hits,focused:document.activeElement===button,focusVisible:button.matches(':focus-visible'),outline:[outline.outlineStyle,outline.outlineWidth,outline.outlineOffset]};
}

export async function checkSentImages({browser,base,out,appearanceCss,cases,sentOriginals}){
 const css=appearanceCss?await readFile(appearanceCss,'utf8'):'';
 // Start with the known broken case so the unchanged source fails at the clipping assertion.
 for(const scheme of ['dark','light'])for(const [width,height] of [[320,520],[390,844],[1440,900]]){
  const label=`sent images ${scheme} ${width}x${height}`;
  const record={label,appearance:appearanceCss?`Default sha256:${sha256(css)}`:'Reference',forward:[],reverse:[],previews:[],blockedRequests:[],pageErrors:[]};
  cases.push(record);
  const context=await browser.newContext({viewport:{width,height},acceptDownloads:true,serviceWorkers:'block'});
  try{
   const page=await context.newPage();
   page.on('pageerror',error=>record.pageErrors.push(error.message));
   const pngs=(await page.evaluate(sizes=>sizes.map(([width,height],i)=>{
    const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext('2d');ctx.fillStyle=i?'#9a3c23':'#186585';ctx.fillRect(0,0,width,height);
    return canvas.toDataURL('image/png').split(',')[1];
   }),dimensions)).map(data=>Buffer.from(data,'base64'));
   const origin=new URL(base).origin;
   const attachments=ids.map((id,i)=>({id,name:'image.png',mime:'image/png',size:pngs[i].length,url:`/api/attachments/${id}?clientId=synthetic-client`}));
   for(const [i,file] of attachments.entries())sentOriginals.set(file.url,pngs[i]);
   record.pngHashes=pngs.map(sha256);
   assert.notEqual(...record.pngHashes);
   await context.addInitScript(fixture=>{window.sentImageFixture=fixture;},{scheme,attachments,css});
   await context.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin===origin&&route.request().method()==='GET'&&
      (!url.pathname.startsWith('/api/')||sentOriginals.has(url.pathname+url.search)))return route.continue();
    record.blockedRequests.push(`${route.request().method()} ${url.pathname}`);
    return route.abort();
   });
   await page.goto(base+'sent-image-fixture');
   const cards=page.locator('.a-message .a-attachment');
   await expect(cards).toHaveCount(2);
   await expect.poll(()=>cards.locator('img').evaluateAll(images=>images.map(img=>[img.naturalWidth,img.naturalHeight]))).toEqual(dimensions);
   const describeFocus=()=>page.evaluate(()=>{
    const el=document.activeElement;
    return {tag:el.tagName,name:el.getAttribute('aria-label')||el.textContent,card:el.closest('.a-attachment')?.dataset.attachmentId};
   });
   const before=page.getByRole('button',{name:'Before transcript'});
   const after=page.getByRole('button',{name:'Copy message as Markdown'});
   await before.focus();
   record.restingSecond=await cards.nth(1).locator('button').last().evaluate(geometry);
   // Record every attachment stop. On the red control the filename is the
   // last button on each card; on green it's the sole combined opener.
   for(let step=0;step<10;step++){
    await page.keyboard.press('Tab');
    const focused=await describeFocus();
    if(focused.name==='Copy message as Markdown')break;
    record.forward.push(focused);
    if(focused.card&&focused.tag==='BUTTON'){
     const opener=cards.nth(ids.indexOf(focused.card)).locator('button').last();
     if(await opener.evaluate(el=>el===document.activeElement)){
      (record.controls??=[]).push(await opener.evaluate(geometry));
      if(focused.card===ids[1])await page.screenshot({path:join(out,`sent-${scheme}-${width}-${height}.png`)});
     }
    }
   }
   await expect(after).toBeFocused();
   for(let step=0;step<10;step++){
    await page.keyboard.press('Shift+Tab');
    const focused=await describeFocus();
    if(focused.name==='Before transcript')break;
    record.reverse.push(focused);
    if(focused.card)(record.reverseControls??=[]).push(await page.locator(':focus').evaluate(geometry));
   }
   await expect(before).toBeFocused();
   for(const g of record.controls){
    const {control,strip,pane,viewport,hits,inlineScroll:[stripWidth,stripScroll,stripLeft]}=g;
    assert.ok(control.left>=Math.max(0,strip.left,pane.left)-1&&control.right<=Math.min(viewport[0],strip.right,pane.right)+1&&hits.every(Boolean)&&stripWidth===stripScroll&&stripLeft===0,
     `${label}: focused preview leaves the visible strip: ${JSON.stringify(g)}`);
   }
   assert.equal(record.controls.length,2);
   assert.deepEqual(record.forward,ids.flatMap((card,i)=>[
    {tag:'BUTTON',name:`Preview ${i+1} of 2: image.png`,card},
    {tag:'A',name:`Download image.png, image ${i+1} of 2`,card},
   ]));
   assert.deepEqual(record.reverse,[...record.forward].reverse());
   for(const g of [...record.controls,...record.reverseControls]){
    assert.ok(g.focused&&g.focusVisible&&g.outline[0]!=='none'&&parseFloat(g.outline[1])>0&&g.hits.every(Boolean)&&
     g.control.top>=g.pane.top&&g.control.bottom<=g.pane.bottom&&g.control.left>=g.strip.left&&g.control.right<=g.strip.right,
     `${label}: focus visibility ${JSON.stringify(g)}`);
    assert.deepEqual([g.thumbnail.width,g.thumbnail.height],[46,46]);
    const [stripW,stripScroll,stripLeft,paneW,paneScroll,paneLeft]=g.inlineScroll;
    assert.deepEqual([stripScroll,stripLeft,paneScroll,paneLeft],[stripW,0,paneW,0]);
   }
   for(const [i,file] of attachments.entries()){
    await page.keyboard.press('Tab');
    const opener=cards.nth(i).getByRole('button',{name:`Preview ${i+1} of 2: image.png`,exact:true});
    await expect(opener).toBeFocused();
    await expect(opener).toContainText(`Preview ${i+1} of 2`);
    await expect(opener).toContainText(file.name);
    await page.keyboard.press(i===0?'Enter':'Space');
    const dialog=page.getByRole('dialog',{name:'Image preview',exact:true});
    const stage=dialog.getByLabel('Image viewport');
    const image=stage.locator('img');
    await expect(dialog.getByRole('button',{name:'Close image preview'})).toBeFocused();
    await expect(dialog).toContainText(`Image ${i+1} of 2`);
    await expect(image).toBeVisible();
    const fit=dialog.getByRole('button',{name:'Fit',exact:true});
    await page.keyboard.press('Tab');
    await expect(fit).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(fit).toHaveAttribute('aria-pressed','true');
    const measure=()=>image.evaluate(img=>{
     const stage=img.closest('.a-image-preview-stage'),r=img.getBoundingClientRect(),src=new URL(img.currentSrc);
     return {natural:[img.naturalWidth,img.naturalHeight],rendered:[r.width,r.height],stage:[stage.clientWidth,stage.clientHeight],
      content:[stage.scrollWidth,stage.scrollHeight],url:src.pathname+src.search};
    });
    let measured;
    await expect.poll(async()=>{
     measured=await measure();
     const [w,h]=measured.natural,[vw,vh]=measured.stage,scale=Math.min(1,(vw-32)/w,(vh-32)/h);
     // Fit can take two layouts: the first may still have a scrollbar, which
     // narrows the stage. Measure the layout that has settled without one.
     if(measured.content.some((value,axis)=>value!==measured.stage[axis]))return Infinity;
     return Math.max(...measured.rendered.map((value,axis)=>Math.abs(value-measured.natural[axis]*scale)));
    },{message:`${label}: Fit matches the decoded original within 1 CSS px`}).toBeLessThanOrEqual(1);
    assert.deepEqual(measured.natural,dimensions[i]);
    assert.deepEqual(measured.content,measured.stage);
    assert.equal(measured.url,file.url);
    const original=await page.evaluate(async url=>Array.from(new Uint8Array(await (await fetch(url)).arrayBuffer())),measured.url);
    const originalHash=sha256(Buffer.from(original));
    assert.equal(originalHash,record.pngHashes[i]);
    const originalLink=dialog.getByRole('link',{name:'Download original'});
    await expect(originalLink).toHaveAttribute('href',file.url);
    await expect(originalLink).toHaveAttribute('download',file.name);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
    await page.keyboard.press('Tab');
    const downloadLink=cards.nth(i).getByRole('link',{name:`Download image.png, image ${i+1} of 2`,exact:true});
    await expect(downloadLink).toBeFocused();
    await expect(downloadLink).toHaveAttribute('href',file.url);
    const [download]=await Promise.all([page.waitForEvent('download'),page.keyboard.press('Enter')]);
    assert.equal(download.suggestedFilename(),file.name);
    const path=join(out,`download-${scheme}-${width}-${height}-${i}.png`);
    await download.saveAs(path);
    const downloadHash=await readFile(path).then(sha256).finally(()=>unlink(path));
    assert.equal(downloadHash,originalHash);
    record.previews.push({...measured,originalHash,downloadHash,focusReturned:true});
   }
   assert.deepEqual(record.blockedRequests,[]);
   assert.deepEqual(record.pageErrors,[]);
  }finally{try{await context.close();}finally{sentOriginals.clear();}}
 }
}