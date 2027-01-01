// Production MessageEntry + production CSS stack with synthetic messages (no host).
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createServer,transformWithEsbuild} from 'vite';
import {chromium,expect} from '@playwright/test';

const artifacts=process.env.AMPLIFIER_TEST_ARTIFACTS||'';
const fixture=`
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MessageEntry} from '/src/message-actions.jsx';
import {PeerPresentation} from '/src/peer-message.jsx';
import baseCss from '/src/base.css?raw';
import referenceCss from '/src/reference.css?raw';
import markdownContentCss from '/src/markdown-content.css?raw';
import conversationRailCss from '/src/conversation-rail.css?raw';
import messageInteractionsCss from '/src/message-interactions.css?raw';
import workShellCss from '/src/work-shell.css?raw';
import chatPresentationCss from '/src/chat-presentation.css?raw';
import mainRefreshCss from '/src/main-refresh.css?raw';

const session={id:'spacing-session',workspace:'/synthetic',status:'idle',messages:[]};
const state={view:{},client:{id:'client-1',hostInstanceId:'host-1'},selectedSessionId:'spacing-session'};
const messages=[
 {id:'u-1',role:'user',text:'Compare the spacing between user and assistant messages.',createdAt:1700000000},
 {id:'a-p',role:'assistant',text:'First paragraph explaining the issue.\\n\\nSecond paragraph at the end of the response.',createdAt:1700000010},
 {id:'a-ul',role:'assistant',text:'Key points:\\n\\n- First bullet item\\n- Last bullet item',createdAt:1700000020},
 {id:'a-ol',role:'assistant',text:'Ordered steps:\\n\\n1. First step\\n2. Final step',createdAt:1700000030},
 {id:'a-loose',role:'assistant',text:'Loose list:\\n\\n- First loose item\\n\\n- Last loose item',createdAt:1700000040},
 {id:'a-code',role:'assistant',text:'## Heading first\\n\\n\`\`\`js\\nconst gap = 4;\\n\`\`\`',createdAt:1700000050},
];

function Fixture(){
 const [scene,setScene]=useState({scheme:'light',deltaCss:''});
 window.spacingFixture={setScene:patch=>setScene(cur=>({...cur,...patch}))};
 return <>
  <style>{[baseCss,referenceCss,markdownContentCss,conversationRailCss,messageInteractionsCss].join('\\n')}</style>
  {scene.deltaCss&&<style>{scene.deltaCss}</style>}
  <style>{[workShellCss,chatPresentationCss,mainRefreshCss].join('\\n')}</style>
  <div id="amp-one" className="a-chat-shell a-approachable-shell" data-work-surface="chat" data-theme-scheme={scene.scheme} data-interface-detail="standard" style={{colorScheme:scene.scheme}}>
   <div className="a-layout" data-pane-layout="">
    <main className="a-conversation" data-chat-width="standard">
     <div className="a-transcript-viewport">
      <div className="a-messages" role="log" aria-label="Messages">
       <PeerPresentation.Provider value={{open:{},setOpen:()=>{},preview:async()=>{}}}>
        {messages.map((message,index)=><MessageEntry
         key={message.id}
         message={message}
         session={session}
         state={state}
         act={async()=>({accepted:true})}
         dispatch={async()=>({accepted:true})}
         working={false}
         newest={index===messages.length-1}
        />)}
       </PeerPresentation.Provider>
      </div>
     </div>
    </main>
   </div>
  </div>
 </>;
}

createRoot(document.getElementById('root')).render(<Fixture/>);
`;

let vite,browser,page;
const errors=[];
const report={cases:[]};

try{
 vite=await createServer({
  configFile:false,
  root:fileURLToPath(new URL('../',import.meta.url)),
  server:{host:'127.0.0.1',port:0,hmr:false},
  logLevel:'error',
  optimizeDeps:{include:['react','react-dom/client','react/jsx-runtime']},
  plugins:[{
   name:'message-spacing-fixture',
   resolveId(id){if(id==='/message-spacing.jsx')return id;},
   async load(id){
    if(id==='/message-spacing.jsx'){
     return (await transformWithEsbuild(fixture,'message-spacing.jsx',{loader:'jsx',jsx:'automatic'})).code;
    }
   },
   configureServer(server){
    server.middlewares.use((req,res,next)=>{
     if(req.url!=='/message-spacing')return next();
     res.setHeader('Content-Type','text/html');
     res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><div id="root"></div><script type="module" src="/message-spacing.jsx"></script>');
    });
   },
  }],
 });
 await vite.listen();
 const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined;
 browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{})});

 for(const viewport of [{width:1280,height:900,hasTouch:false,isMobile:false},{width:390,height:844,hasTouch:true,isMobile:true}]){
  page=await browser.newPage({viewport:{width:viewport.width,height:viewport.height},hasTouch:viewport.hasTouch,isMobile:viewport.isMobile});
  page.on('pageerror',err=>errors.push(err.message));
  await page.goto(vite.resolvedUrls.local[0]+'message-spacing');
  await expect(page.locator('[data-message-id="a-code"] .a-message-actions')).toBeVisible();

  for(const [label,patch] of [
   [`${viewport.width}-light`,{scheme:'light',deltaCss:''}],
   [`${viewport.width}-dark`,{scheme:'dark',deltaCss:''}],
   ...(viewport.width===1280?[[`${viewport.width}-appearance-delta`,{scheme:'light',deltaCss:'#amp-one .a-markdown p{margin-bottom:1.2em}'}]]:[]),
  ]){
   await page.emulateMedia({colorScheme:patch.scheme});
   await page.evaluate(next=>window.spacingFixture.setScene(next),patch);
   await page.waitForTimeout(40);
   // Keep pointer away from messages so non-hovered state is real.
   await page.mouse.move(1,1);

   const metrics=await page.evaluate(()=>{
    const px=v=>parseFloat(v)||0;
    const measure=id=>{
     const article=document.querySelector(`[data-message-id="${id}"]`);
     const body=article.querySelector(':scope > .a-message-body');
     const md=body.querySelector('.a-markdown');
     const actions=article.querySelector(':scope > .a-message-actions');
     const first=md.firstElementChild;
     const last=md.lastElementChild;
     const bodyStyle=getComputedStyle(body);
     const firstStyle=getComputedStyle(first);
     const lastStyle=getComputedStyle(last);
     const actionsStyle=getComputedStyle(actions);
     const bodyRect=body.getBoundingClientRect();
     const actionsRect=actions.getBoundingClientRect();
     const lastRect=last.getBoundingClientRect();
     const firstRect=first.getBoundingClientRect();
     const firstP=md.querySelector('p');
     const lastItem=last.matches('ul,ol')?last.lastElementChild:null;
     const lastBlockChild=lastItem?.lastElementChild?.matches?.('p,ul,ol,div,blockquote,pre')?lastItem.lastElementChild:null;
     const lastLeaf=lastBlockChild||lastItem||last;
     const lastLeafRect=lastLeaf.getBoundingClientRect();
     const lastLeafStyle=getComputedStyle(lastLeaf);
     const firstIconSvg=actions.querySelector('.a-icon svg');
     const firstIconRect=firstIconSvg?.getBoundingClientRect()||null;
     return {
      paddingTop:px(bodyStyle.paddingTop),
      paddingBottom:px(bodyStyle.paddingBottom),
      paddingLeft:px(bodyStyle.paddingLeft),
      firstMarginTop:px(firstStyle.marginTop),
      lastMarginBottom:px(lastStyle.marginBottom),
      lastLeafMarginBottom:px(lastLeafStyle.marginBottom),
      firstPMarginBottom:firstP?px(getComputedStyle(firstP).marginBottom):null,
      bodyToActionsGap:Math.round((actionsRect.top-bodyRect.bottom)*10)/10,
      lastContentToActionsGap:Math.round((actionsRect.top-lastLeafRect.bottom)*10)/10,
      actionsHeight:Math.round(actionsRect.height*10)/10,
      actionsMarginTop:px(actionsStyle.marginTop),
      actionsOpacity:px(actionsStyle.opacity),
      proseLeft:Math.round(firstRect.left*10)/10,
      iconLeft:firstIconRect?Math.round(firstIconRect.left*10)/10:null,
      lastLeafBottom:lastLeafRect.bottom,
      firstTop:firstRect.top,
     };
    };
    const u1=measure('u-1'),ap=measure('a-p'),aul=measure('a-ul'),aol=measure('a-ol'),aloose=measure('a-loose'),acode=measure('a-code');
    const messagesEl=document.querySelector('.a-messages');
    const rowGap=px(getComputedStyle(messagesEl).rowGap);
    const consecutiveBlankGap=Math.round((aul.firstTop-ap.lastLeafBottom)*10)/10;
    const horizontalOverflow=document.documentElement.scrollWidth>window.innerWidth;
    return {u1,ap,aul,aol,aloose,acode,rowGap,consecutiveBlankGap,horizontalOverflow};
   });

   report.cases.push({label,metrics});

   // 1. User message retains its tinted bubble padding and 4px bubble-to-actions gap.
   assert.ok(metrics.u1.paddingBottom>=7,`${label}: user bubble paddingBottom should remain >=7px, got ${metrics.u1.paddingBottom}`);
   assert.equal(metrics.u1.firstMarginTop,0,`${label}: user markdown :first-child margin-top`);
   assert.equal(metrics.u1.lastMarginBottom,0,`${label}: user markdown :last-child margin-bottom`);
   assert.ok(Math.abs(metrics.u1.bodyToActionsGap-4)<=1,`${label}: user bubble-to-actions gap expected ~4px, got ${metrics.u1.bodyToActionsGap}`);

   // 2. Every assistant message resets :first-child / :last-child margins, removes borderless body vertical padding,
   //    and places .a-message-actions ~4px below the last line/item (matching user action bar spacing).
   for(const [name,m] of [['a-p',metrics.ap],['a-ul',metrics.aul],['a-ol',metrics.aol],['a-loose',metrics.aloose],['a-code',metrics.acode]]){
    assert.equal(m.paddingTop,0,`${label} ${name}: assistant body paddingTop should be 0, got ${m.paddingTop}`);
    assert.equal(m.paddingBottom,0,`${label} ${name}: assistant body paddingBottom should be 0, got ${m.paddingBottom}`);
    assert.equal(m.firstMarginTop,0,`${label} ${name}: assistant markdown :first-child marginTop should be 0, got ${m.firstMarginTop}`);
    assert.equal(m.lastMarginBottom,0,`${label} ${name}: assistant markdown :last-child marginBottom should be 0, got ${m.lastMarginBottom}`);
    assert.equal(m.lastLeafMarginBottom,0,`${label} ${name}: assistant trailing leaf marginBottom should be 0, got ${m.lastLeafMarginBottom}`);
    assert.ok(Math.abs(m.bodyToActionsGap-4)<=1,`${label} ${name}: body-to-actions gap expected ~4px, got ${m.bodyToActionsGap}`);
    assert.ok(Math.abs(m.lastContentToActionsGap-4)<=1,`${label} ${name}: last-content-to-actions gap expected ~4px (matching user ${metrics.u1.bodyToActionsGap}px), got ${m.lastContentToActionsGap}`);
    assert.ok(Math.abs(m.lastContentToActionsGap-metrics.u1.bodyToActionsGap)<=1,`${label} ${name}: assistant content-to-actions (${m.lastContentToActionsGap}px) should match user bubble-to-actions (${metrics.u1.bodyToActionsGap}px)`);
   }

   // 3. Intermediate paragraphs in multi-paragraph assistant messages keep their paragraph spacing.
   assert.ok(metrics.ap.firstPMarginBottom>=12,`${label}: intermediate paragraph margin-bottom should remain >=12px, got ${metrics.ap.firstPMarginBottom}`);

   // 4. Consecutive non-hovered assistant messages (a-p -> a-ul) no longer accumulate ~86-91px blank whitespace;
   //    the total gap is exactly actionsMarginTop + actionsHeight + rowGap (no extra markdown margin or body vertical padding).
   if(!viewport.hasTouch){
    assert.equal(metrics.ap.actionsOpacity,0,`${label}: non-hovered older assistant actions should be hidden (opacity 0)`);
   }
   const expectedConsecutiveGap=metrics.ap.actionsMarginTop+metrics.ap.actionsHeight+metrics.rowGap;
   assert.ok(Math.abs(metrics.consecutiveBlankGap-expectedConsecutiveGap)<=1.5,
    `${label}: consecutive assistant gap expected ${expectedConsecutiveGap}px (4 + ${metrics.ap.actionsHeight} + ${metrics.rowGap}), got ${metrics.consecutiveBlankGap}px`);

   // 5. Desktop optical alignment of assistant Copy icon with prose column, unclipped focus outline, and zero horizontal overflow.
   if(!viewport.hasTouch){
    assert.ok(Math.abs(metrics.ap.iconLeft-metrics.ap.proseLeft)<=2,
     `${label}: assistant action icon left (${metrics.ap.iconLeft}) should align with prose left (${metrics.ap.proseLeft})`);
    const copyBtn=page.locator('[data-message-id="a-p"] .a-message-actions .a-icon').first();
    await copyBtn.focus();
    const focusGeom=await copyBtn.evaluate(node=>{
     const pane=node.closest('.a-messages').getBoundingClientRect();
     const rect=node.getBoundingClientRect();
     const style=getComputedStyle(node);
     const spread=(parseFloat(style.outlineWidth)||0)+(parseFloat(style.outlineOffset)||0);
     return {outlineStyle:style.outlineStyle,spread,leftClearance:rect.left-spread-pane.left};
    });
    assert.notEqual(focusGeom.outlineStyle,'none',`${label}: assistant action button retains visible focus outline`);
    assert.ok(focusGeom.leftClearance>=0,`${label}: assistant action focus outline must not clip left pane edge (${focusGeom.leftClearance}px)`);
    await copyBtn.evaluate(node=>node.blur());
   }
   assert.equal(metrics.horizontalOverflow,false,`${label}: no horizontal overflow`);
   if(artifacts&&label==='1280-light'){
    await mkdir(artifacts,{recursive:true});
    await page.screenshot({path:`${artifacts}/${label}.png`});
   }
  }
  await page.close();
 }

 assert.deepEqual(errors,[],'zero page errors');
 console.log('PASS: assistant vs user message-to-actions spacing verified across paragraph, ul, ol, loose list, heading+code, light/dark, appearance delta, desktop/mobile.');
 console.log(JSON.stringify(report.cases.map(({label,metrics:{u1,ap,aul,aol,aloose,acode,consecutiveBlankGap}})=>({
  label,
  userBubbleToActions:u1.bodyToActionsGap,
  assistantP:ap.lastContentToActionsGap,
  assistantUL:aul.lastContentToActionsGap,
  assistantOL:aol.lastContentToActionsGap,
  assistantLooseList:aloose.lastContentToActionsGap,
  assistantCode:acode.lastContentToActionsGap,
  consecutiveAssistantGap:consecutiveBlankGap,
 })),null,2));
}finally{
 if(artifacts){
  await mkdir(artifacts,{recursive:true});
  await writeFile(`${artifacts}/result.json`,JSON.stringify({report,errors},null,2)+'\n');
 }
 if(browser)await browser.close();
 if(vite)await vite.close();
}
