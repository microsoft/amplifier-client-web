// Production ChatRow markup and styles in isolated Chromium. No app server,
// saved conversations, settings writes, provider calls or host qualification.
import assert from 'node:assert/strict';
import {readFile,mkdtemp,mkdir,rm} from 'node:fs/promises';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
import {chromium} from '@playwright/test';

const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ChatRow}=await vite.ssrLoadModule('/src/shell/navigation-components.jsx');
const {ThreadHierarchyContext}=await vite.ssrLoadModule('/src/thread-hierarchy.jsx');
const css=await Promise.all(['reference.css','unified.css','navigation-details.css','work-shell.css','adaptive-work.css','thread-hierarchy.css','sidebar-navigation.css']
 .map(async name=>[name,await readFile(new URL('../src/'+name,import.meta.url),'utf8')]));
const evidenceRoot=new URL('../.test-evidence/',import.meta.url);
await mkdir(evidenceRoot,{recursive:true});
const owned=await mkdtemp(new URL('focused-navigation-layout-',evidenceRoot)),previousTmp=process.env.TMPDIR;
process.env.TMPDIR=owned;
let browser;
const results=[];
try{
 browser=await chromium.launch({headless:true});
 for(const width of [280,220])for(const detail of ['minimal','detailed'])for(const density of ['compact','comfortable'])for(const early of [false,true]){
  const styles=(early?[css.at(-1),...css.slice(0,-1)]:css).map(([,value])=>value).join('\n');
  const state={settings:{focusOnMyChats:true,workspaces:{showPaths:detail==='detailed'}}};
  const base={title:'Primary chat',workspace:'/workspace/long/path',workspaceId:'w',workspaceName:'Workspace',recentActivityAt:1};
  const row=(id,extra={})=>React.createElement(ChatRow,{key:id,chat:{...base,id,...extra},model:{state,choose(){}},now:1,lineage:true});
  const rows=React.createElement(ThreadHierarchyContext.Provider,{value:{open(){}}},[
   row('plain'),row('thread',{thread:{role:'subordinate',parentId:'parent-'+ 'id'.repeat(48),rootId:'root-id',counts:{total:24,working:12,attention:3}}}),row('next'),
  ]);
  const markup=renderToStaticMarkup(rows);
  const page=await browser.newPage({viewport:{width:500,height:760},reducedMotion:'reduce'});
  try{
   await page.route('**/*',route=>route.abort());
   await page.setContent(`<style>${styles}</style><main id="amp-one" class="a-approachable-shell" data-interface-detail="${detail}" data-density="${density}" style="--a-accent:rgb(0,80,200);height:740px">
    <nav class="a-nav-slot" style="position:static;display:block;width:${width}px;min-width:${width}px;max-width:${width}px;height:700px">
     <div class="a-nav-content" style="height:650px;overflow:auto"><div class="a-quiet-sidebar"><div class="a-pinned-chats">${markup}</div></div></div>
    </nav></main>`);
   const plain=page.locator('[data-session-id="plain"]'),thread=page.locator('[data-session-id="thread"]');
   const plainHeight=(await plain.boundingBox()).height;
   const before=await thread.boundingBox(),summary=thread.locator('.a-thread-summary');
   const details=thread.locator('.a-navigation-more'),select=thread.locator('.a-nav-chat-select'),attention=thread.locator('.a-thread-attention');
   assert.ok(before.height>plainHeight+44,'Thread row expands beyond legacy height');
   await select.focus();await page.keyboard.press('Tab');
   assert.equal(await summary.evaluate(node=>node===document.activeElement),true,'Next Tab reaches hierarchy disclosure');
   for(const control of [summary,attention]){
   assert.equal(await control.evaluate(node=>node===document.activeElement),true,'Tab follows the rendered hierarchy controls');
   const measurements=await control.evaluate(node=>{
    const row=node.closest('.a-nav-chat'),pane=node.closest('.a-nav-content'),lineage=row.querySelector('.a-thread-lineage');
    const box=element=>{const r=element.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height}};
    const style=getComputedStyle(node),border=Number.parseFloat(style.outlineWidth)+Number.parseFloat(style.outlineOffset);
    const bounds=box(node),clipping=[];
    for(let parent=node.parentElement;parent;parent=parent.parentElement){
     const s=getComputedStyle(parent),r=box(parent);
     if(['auto','scroll','hidden','clip'].includes(s.overflowX)&&(bounds.left-border<r.left-1||bounds.right+border>r.right+1))clipping.push(parent.className+':x');
     if(['auto','scroll','hidden','clip'].includes(s.overflowY)&&(bounds.top-border<r.top-1||bounds.bottom+border>r.bottom+1))clipping.push(parent.className+':y');
    }
    const hit=document.elementFromPoint(bounds.left+bounds.width/2,bounds.top+bounds.height/2);
    return {row:box(row),summary:bounds,lineage:box(lineage),pane:box(pane),clipping,
     outline:style.outlineStyle,outlineWidth:style.outlineWidth,hit:hit===node||node.contains(hit),scrollWidth:pane.scrollWidth,clientWidth:pane.clientWidth};
   });
   assert.equal(measurements.hit,true);
   assert.equal(measurements.outline,'solid');assert.equal(measurements.outlineWidth,'2px');
   assert.deepEqual(measurements.clipping,[],'No ancestor clips the keyboard focus outline');
   assert.ok(measurements.summary.top>=measurements.lineage.bottom,'Lineage and disclosure occupy separate lines');
   assert.ok(measurements.summary.bottom<=measurements.row.bottom-4,'Row includes the full disclosure and focus padding');
   assert.ok(measurements.scrollWidth<=measurements.clientWidth+1,'Long lineage never widens the scroll container');
   await page.keyboard.press('Tab');
   }
   const nextFocus=await details.evaluate(node=>({matched:node===document.activeElement,active:document.activeElement?.outerHTML,visibility:getComputedStyle(node).visibility,display:getComputedStyle(node).display}));
   assert.equal(nextFocus.matched,true,'Following Tab reaches row details: '+JSON.stringify(nextFocus));
   assert.equal((await plain.boundingBox()).height,plainHeight,'Nearby legacy row keeps its height');
   assert.ok(Math.abs((await thread.boundingBox()).height-before.height)<1,'Focus does not change thread-row height');
   results.push({width,detail,density,stylesFirst:early,plainHeight,threadHeight:before.height});
  }finally{await page.close()}
 }
 console.log(JSON.stringify({scope:'Isolated production ChatRow markup/styles; Chromium geometry, tab order, hit target and focus-outline clipping checks only.',cases:results.length,results},null,2));
}finally{
 await browser?.close();await vite.close();
 if(previousTmp===undefined)delete process.env.TMPDIR;else process.env.TMPDIR=previousTmp;
 await rm(owned,{recursive:true,force:true});
}