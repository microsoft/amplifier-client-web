// Real PdfPreview and PDF.js; synthetic PDFs over private loopback, no Unified host.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,expect} from '@playwright/test';
import {createServer} from 'vite';
import {validPdf} from './canvas39-media-fixtures.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const out=process.env.AMPLIFIER_TEST_ARTIFACTS||join(root,'output/browser-checks/pdf-page-focus');
const pdfs={
 original:validPdf(3,{label:'Original'}),
 damaged:Buffer.from('%PDF-1.4 broken'),
 replacement:validPdf(3,{label:'Replacement'}),
};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const html=`<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>PDF focus fixture</title></head>
<body><div id="amp-one" data-theme-scheme="light"></div><script type="module">
import React from 'react';
import {createRoot} from 'react-dom/client';
import '/src/reference.css';
import '/src/canvas-workspace.css';
import PdfPreview from '/src/pdf-preview.jsx';
const h=React.createElement;
function Fixture(){
 const [source,setSource]=React.useState({id:'original',version:1}),[shown,setShown]=React.useState(true);
 const report=React.useCallback((status,message)=>{window.pdfStatus={...source,status,message}},[source]);
 window.setPdf=(id,version)=>setSource({id,version});
 window.showReader=setShown;
 return h(React.Fragment,null,
  h('textarea',{'aria-label':'Private draft',defaultValue:'Private draft fixture'}),
  h('div',{'aria-label':'Reading position',tabIndex:-1,style:{height:40,overflow:'auto'}},h('p',{style:{height:300}},'Reading fixture')),
  h('section',{className:'a-canvas-preview','aria-label':'Fixture reader',style:{height:'72vh'}},
   shown&&h(PdfPreview,{canvas:{id:source.id,selectedVersion:source.version},report,act:()=>{throw Error('Unexpected action')}})));
}
createRoot(document.getElementById('amp-one')).render(h(Fixture));
</script></body></html>`;

const result={node:process.version,inputs:{},pdfs:Object.fromEntries(Object.entries(pdfs).map(([id,bytes])=>[id,sha(bytes)])),
 viewports:[],requests:[],unexpected:[],pageErrors:[],cleanup:{}};
for(const file of ['src/pdf-preview.jsx','src/pdf-preview.css','tests/pdf-page-focus-browser.mjs','package-lock.json']){
 result.inputs[file]=sha(await readFile(join(root,file)));
}
const names={page:'PDF page',download:'Download original PDF',next:'Next PDF page',prev:'Previous PDF page',out:'Zoom PDF out',in:'Zoom PDF in',fit:'Fit width',draft:'Private draft'};
const fontPath=/^\/vendor\/pdfjs\/(standard_fonts|cmaps|wasm)\/[a-zA-Z0-9_.-]+$/;
const downloadPath=/^\/api\/canvas\/(original|damaged|replacement)\/download$/;
let server,browser,origin;
await mkdir(out,{recursive:true});
try{
 server=await createServer({root,configFile:false,publicDir:false,server:{host:'127.0.0.1',port:0,hmr:false},
  plugins:[{name:'pdf-focus-fixture',configureServer(vite){
   vite.middlewares.use(async(req,res,next)=>{
    const url=new URL(req.url,'http://127.0.0.1'),{pathname}=url;
    if(pathname==='/pdf-fixture'){
     res.setHeader('Content-Type','text/html');res.end(await vite.transformIndexHtml(pathname,html));return;
    }
    const match=pathname.match(downloadPath);
    if(req.method==='GET'&&match){
     result.requests.push({id:match[1],version:url.searchParams.get('version')});
     res.setHeader('Content-Type','application/pdf');res.end(pdfs[match[1]]);return;
    }
    if(req.method==='GET'&&fontPath.test(pathname)){
     res.setHeader('Content-Type','application/octet-stream');
     res.end(await readFile(join(root,'node_modules/pdfjs-dist',pathname.slice('/vendor/pdfjs/'.length))));return;
    }
    next();
   });
  }}]});
 await server.listen();
 origin=new URL(server.resolvedUrls.local[0]).origin;
 browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{})});
 result.browser=browser.version();
 for(const width of [1440,390]){
  const evidence={width,height:900,bounds:{},failures:[]};
  result.viewports.push(evidence);
  const context=await browser.newContext({viewport:{width,height:evidence.height},acceptDownloads:false,serviceWorkers:'block'});
  try{
   await context.route('**/*',route=>{
    const {origin:target,pathname}=new URL(route.request().url());
    if(target===origin&&route.request().method()==='GET'&&(!pathname.startsWith('/api/')||downloadPath.test(pathname)))return route.continue();
    result.unexpected.push({target,pathname});return route.abort();
   });
   const page=await context.newPage();page.setDefaultTimeout(8000);
   page.on('pageerror',error=>result.pageErrors.push(error.message));
   await page.goto(origin+'/pdf-fixture');
   const button=key=>page.getByRole('button',{name:names[key],exact:true});
   const input=page.getByRole('spinbutton',{name:names.page,exact:true});
   const draft=page.getByRole('textbox',{name:names.draft,exact:true});
   const stage=page.getByLabel('PDF document',{exact:true});
   const ready=async(id,version,number)=>{
    await expect.poll(()=>page.evaluate(()=>window.pdfStatus)).toEqual({id,version,status:'ready',message:`PDF page ${number} of 3`});
    await expect(stage).toHaveAttribute('aria-busy','false');
    await expect(input).toHaveValue(String(number));
    await expect(page.locator('.a-pdf-text')).toContainText(`${id==='original'?'Original':'Replacement'} page ${number} of 3`);
   };
   const snapshot=()=>page.evaluate(()=>{
    const node=document.activeElement,box=node.getBoundingClientRect();
    return {tag:node.tagName,name:node.getAttribute('aria-label')||node.textContent?.trim().slice(0,64)||'',
     visible:node!==document.body&&node.checkVisibility()&&node.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2))};
   });
   await ready('original',1,1);
   const reader=page.getByLabel('Reading position',{exact:true});
   await reader.evaluate(node=>{node.scrollTop=79});
   await expect(button('prev')).toBeDisabled();
   // Start in the real tab sequence, not by focusing either navigation button.
   await page.keyboard.press('Tab');await expect(draft).toBeFocused();
   await page.keyboard.press('End');await page.keyboard.type(' kept');
   await page.keyboard.press('Tab');await expect(button('download')).toBeFocused();
   await page.keyboard.press('Tab');await expect(input).toBeFocused();
   await page.keyboard.press('Tab');await expect(button('next')).toBeFocused();
   await page.keyboard.press('Enter');await ready('original',1,2);await expect(button('next')).toBeFocused();
   const bound=async(key,destination,activation,forward,reverse)=>{
    await expect(button(key)).toBeFocused();
    const trace=evidence.bounds[key]={before:await snapshot()};
    await page.keyboard.press(activation);await ready('original',1,destination);
    await expect(button(key)).toBeDisabled();
    trace.handoff=await snapshot();
    await page.keyboard.press('Tab');trace.tab=await snapshot();
    // Reestablish only the test starting point if the regression has already lost focus.
    if(trace.handoff.name!==names.page)await input.focus();
    else{await page.keyboard.press('Shift+Tab');await expect(input).toBeFocused();}
    await page.keyboard.press('Shift+Tab');trace.reverseTab=await snapshot();
    for(const [step,name] of [['handoff',names.page],['tab',names[forward]],['reverseTab',names[reverse]]]){
     if(trace[step].name!==name||!trace[step].visible)evidence.failures.push(`${key} ${step}: expected visible ${name}, observed ${JSON.stringify(trace[step])}`);
    }
   };
   await bound('next',3,'Space','out','prev');
   // Continue from the preceding logical control on green, or reestablish the start on red.
   if(evidence.bounds.next.reverseTab.name!==names.prev)await button('prev').focus();
   await page.keyboard.press('Space');await ready('original',1,2);await expect(button('prev')).toBeFocused();
   await bound('prev',1,'Enter','next','download');

   // Page field navigation must not kick focus to any other control at a bound.
   await input.focus();
   await page.keyboard.press('ArrowUp');await ready('original',1,2);await expect(input).toBeFocused();
   await page.keyboard.press('ArrowUp');await ready('original',1,3);await expect(input).toBeFocused();
   await expect(button('next')).toBeDisabled();

   await button('in').focus();await page.keyboard.press('Enter');
   await expect(page.getByRole('group',{name:'PDF controls'})).toContainText('125%');
   await expect(button('in')).toBeFocused();
   await button('fit').focus();await page.keyboard.press('Space');
   await expect(page.getByRole('group',{name:'PDF controls'}).getByText('Fit width',{exact:true})).toHaveCount(2);
   await expect(button('fit')).toBeFocused();

   // Programmatic/background activation must not reclaim a user's newer focus.
   await draft.focus();await button('prev').evaluate(node=>node.click());await ready('original',1,2);await expect(draft).toBeFocused();
   await button('prev').evaluate(node=>node.click());await ready('original',1,1);await expect(draft).toBeFocused();

   // Hold Space on the old viewer, then move focus and replace its source before keyup.
   await button('next').focus();await page.keyboard.press('Enter');await ready('original',1,2);
   await page.keyboard.down('Space');await draft.focus();
   await page.evaluate(()=>window.setPdf('damaged',1));
   await expect(page.getByRole('alert')).toContainText('This PDF could not be opened');
   await page.keyboard.up('Space');await expect(draft).toBeFocused();
   await page.evaluate(()=>window.setPdf('replacement',2));await ready('replacement',2,1);
   await expect(page.getByRole('alert')).toHaveCount(0);await expect(draft).toBeFocused();
   await expect(button('prev')).toBeDisabled();await expect(button('next')).toBeEnabled();
   await page.evaluate(()=>window.showReader(false));await expect(stage).toHaveCount(0);
   await page.evaluate(()=>window.showReader(true));await ready('replacement',2,1);await expect(draft).toBeFocused();
   await expect(draft).toHaveValue('Private draft fixture kept');
   assert.equal(await reader.evaluate(node=>node.scrollTop),79);
   evidence.preserved=['native middle-page focus','page field focus at bound','Zoom and Fit','nonfocused activation',
    'malformed-to-valid replacement','hide/remount without focus theft','draft text','reading scroll'];
  }catch(error){evidence.failures.push(error.message)}
  finally{await context.close()}
 }
 assert.deepEqual(result.unexpected,[]);
 assert.deepEqual(result.pageErrors,[]);
 assert.deepEqual(result.requests,[0,1].flatMap(()=>[
  {id:'original',version:'1'},{id:'damaged',version:'1'},{id:'replacement',version:'2'},{id:'replacement',version:'2'},
 ]));
 assert.deepEqual(result.viewports.flatMap(row=>row.failures),[]);
}catch(error){
 result.failure=error.message;throw error;
}finally{
 try{
  await browser?.close();result.cleanup.browser=browser?!browser.isConnected():'not started';
 }finally{
  await server?.close();result.cleanup.server=server?!server.httpServer?.listening:'not started';
  if(origin){
   try{await fetch(`${origin}/pdf-fixture`);result.cleanup.loopback='still reachable'}
   catch(error){result.cleanup.loopback=error.cause?.code||error.message}
  }
  await writeFile(join(out,'evidence.json'),JSON.stringify(result,null,2)+'\n');
 }
}
assert.deepEqual(result.cleanup,{browser:true,server:true,loopback:'ECONNREFUSED'});
console.log('PASS: PDF page boundary focus, native traversal and recovery at 1440px and 390px.');