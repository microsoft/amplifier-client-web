import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {createServer} from 'vite';

const out=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/amplifier-inline-mermaid';
mkdirSync(out,{recursive:true});

const server=await createServer({
 root:process.cwd(),
 configFile:false,
 esbuild:{jsx:'automatic'},
 server:{host:'127.0.0.1',port:0},
 logLevel:'error',
});
await server.listen();
const {port}=server.httpServer.address();
const origin=`http://127.0.0.1:${port}`;
const url=`${origin}/tests/inline-mermaid-fixture.html`;

const executablePath=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined;
const launchOptions={headless:true,...(executablePath?{executablePath}:{})};
const browser=await chromium.launch(launchOptions);

const FLOWCHART_MESSAGE=`Here is the request lifecycle:

\`\`\`mermaid
flowchart LR
  accTitle: Request Lifecycle Flow
  User([User]) --> Web[Web Client]
  Web --> API[Amplifier API]
  API --> Worker{Agent Loop}
  Worker --> Web
\`\`\`

And a regular JavaScript snippet stays a code block:

\`\`\`javascript
export const ok = true;
\`\`\`
`;

const SEQUENCE_MESSAGE=`Sequence overview:

\`\`\`mermaid
sequenceDiagram
  participant U as User
  participant C as Client
  participant S as Server
  U->>C: Send message
  C->>S: POST /api/chat
  S-->>C: SSE delta stream
  C-->>U: Render Mermaid SVG
\`\`\`
`;

const MALFORMED_MESSAGE=`Broken diagram should stay readable as code:

\`\`\`mermaid
flowchart LR
  A --> [unclosed bracket
  --> ???
\`\`\`

Following paragraph must remain intact.
`;

const USER_MESSAGE=`User message with mermaid stays code:

\`\`\`mermaid
flowchart LR
  UserNode --> OtherNode
\`\`\`
`;

const TOOL_OUTPUT_MESSAGE=`\`\`\`mermaid
flowchart LR
  ToolOutput --> RawCode
\`\`\`
`;

const HOSTILE_THEME_CSS_MESSAGE=`Hostile directive test:

\`\`\`mermaid
%%{init: {"themeCSS": "} body { display: none !important; } .x {"}}%%
flowchart LR
  SafeA[Host Safe] --> SafeB[Isolated Img]
\`\`\`
`;

const CANVAS_MERMAID_SOURCE=`flowchart LR
  CanvasA[Canvas Node] --> CanvasB[Light Surface]
`;

const STREAMING_MESSAGE=`Streaming response in progress:

\`\`\`mermaid
flowchart TD
  Start --> Step1
  Step1 -->`;

const results={
 browserVersion:browser.version(),
 launchOptions:{headless:launchOptions.headless,executablePath:launchOptions.executablePath||null},
 checks:[],
};

function record(name,detail){
 results.checks.push({name,status:'PASS',detail});
}

try{
 const context=await browser.newContext({viewport:{width:1100,height:900}});
 const page=await context.newPage();
 const pageErrors=[];
 const blockedExternal=[];
 page.on('pageerror',err=>pageErrors.push(err.message));
 await page.route('**/*',route=>{
  const reqUrl=route.request().url();
  if(reqUrl.startsWith(origin)||reqUrl.startsWith('data:')||reqUrl.startsWith('blob:'))return route.continue();
  blockedExternal.push(reqUrl);
  return route.abort();
 });

 await page.goto(url,{waitUntil:'networkidle'});
 await page.waitForFunction(()=>Boolean(window.mermaidFixture));

 // 1. Valid flowchart + sequence diagram + malformed block + regular code + user message + tool output in LIGHT theme
 await page.evaluate(({flowchart,sequence,malformed,userMsg,toolOutput})=>{
  window.mermaidFixture.setState({
   scheme:'light',
   messages:[
    {id:'m1',role:'assistant',text:flowchart},
    {id:'m2',role:'assistant',text:sequence},
    {id:'m3',role:'assistant',text:malformed},
    {id:'m-user',role:'user',text:userMsg},
   ],
   toolOutput,
  });
 },{
  flowchart:FLOWCHART_MESSAGE,
  sequence:SEQUENCE_MESSAGE,
  malformed:MALFORMED_MESSAGE,
  userMsg:USER_MESSAGE,
  toolOutput:TOOL_OUTPUT_MESSAGE,
 });

 await page.waitForFunction(()=>{
  const i1=document.querySelector('[data-message-id="m1"] .a-mermaid-stage img');
  const i2=document.querySelector('[data-message-id="m2"] .a-mermaid-stage img');
  const m3=document.querySelector('[data-message-id="m3"] [data-mermaid-state="fallback"] pre code');
  return Boolean(i1?.complete&&i1.naturalWidth>0&&i2?.complete&&i2.naturalWidth>0&&m3);
 },{timeout:15000});

 const lightStats=await page.evaluate(()=>{
  const inspectDiagram=msgId=>{
   const root=document.querySelector(`[data-message-id="${msgId}"]`);
   const frame=root.querySelector('.a-mermaid-frame');
   const stage=root.querySelector('.a-mermaid-stage');
   const img=stage?.querySelector('img');
   const inlineSvg=stage?.querySelector('svg');
   const rect=img?.getBoundingClientRect();
   const frameRect=frame?.getBoundingClientRect();
   const src=img?.getAttribute('src')||'';
   const decoded=src.startsWith('data:image/svg+xml;charset=utf-8,')
    ?decodeURIComponent(src.slice('data:image/svg+xml;charset=utf-8,'.length)):'';
   return {
    state:frame?.getAttribute('data-mermaid-state'),
    scheme:frame?.getAttribute('data-mermaid-scheme'),
    label:frame?.querySelector('.a-mermaid-label')?.textContent||'',
    alt:img?.getAttribute('alt')||'',
    isDataUri:src.startsWith('data:image/svg+xml;charset=utf-8,'),
    hasInlineSvgInHostDom:Boolean(inlineSvg),
    naturalWidth:img?.naturalWidth||0,
    naturalHeight:img?.naturalHeight||0,
    renderedWidth:rect?.width||0,
    renderedHeight:rect?.height||0,
    frameWidth:frameRect?.width||0,
    fitsContainer:(rect?.width||0)<=(frameRect?.width||0)+2,
    decodedHasSvg:/<svg[\s>]/i.test(decoded),
    decodedHasScript:/<script|<foreignObject/i.test(decoded),
    decodedHasLightText:decoded.includes('#1d2528'),
    decodedHasLightNode:decoded.includes('#f3f2ff'),
   };
  };
  const m1Code=document.querySelector('[data-message-id="m1"] pre code.language-javascript')?.textContent||'';
  const m3Fallback=document.querySelector('[data-message-id="m3"] [data-mermaid-state="fallback"]');
  const m3Code=m3Fallback?.querySelector('pre code')?.textContent||'';
  const m3Img=document.querySelector('[data-message-id="m3"] .a-mermaid-stage img');
  const m3Paragraphs=[...document.querySelectorAll('[data-message-id="m3"] p')].map(p=>p.textContent);
  const userHasDiagram=Boolean(document.querySelector('[data-message-id="m-user"] .a-mermaid-frame'));
  const userHasPre=Boolean(document.querySelector('[data-message-id="m-user"] pre code.language-mermaid'));
  const toolHasDiagram=Boolean(document.querySelector('[data-tool-output] .a-mermaid-frame'));
  const toolHasPre=Boolean(document.querySelector('[data-tool-output] pre code.language-mermaid'));
  return {
   m1:inspectDiagram('m1'),
   m2:inspectDiagram('m2'),
   m1JsCode:m1Code.trim(),
   m3HasFallback:Boolean(m3Fallback),
   m3HasImg:Boolean(m3Img),
   m3Code:m3Code.trim(),
   m3Paragraphs,
   userHasDiagram,
   userHasPre,
   toolHasDiagram,
   toolHasPre,
  };
 });

 assert.equal(lightStats.m1.state,'diagram');
 assert.equal(lightStats.m1.scheme,'light');
 assert.equal(lightStats.m1.label,'Diagram','Toolbar must use consumer-friendly Diagram label');
 assert.equal(lightStats.m1.alt,'Request Lifecycle Flow','Diagram img must use extracted accessible title');
 assert.equal(lightStats.m1.isDataUri,true,'Diagram must render via isolated data:image/svg+xml img');
 assert.equal(lightStats.m1.hasInlineSvgInHostDom,false,'Must never inject inline <svg> into host DOM');
 assert.ok(lightStats.m1.renderedWidth>100&&lightStats.m1.renderedHeight>30,`Flowchart img must have non-zero geometry: ${JSON.stringify(lightStats.m1)}`);
 assert.equal(lightStats.m1.fitsContainer,true,'Flowchart img must fit within its message container');
 assert.equal(lightStats.m1.decodedHasSvg,true);
 assert.equal(lightStats.m1.decodedHasScript,false,'Sanitized SVG must not contain script or foreignObject');
 assert.equal(lightStats.m1.decodedHasLightText,true,'Light diagram must use dark legible text');
 assert.equal(lightStats.m1JsCode,'export const ok = true;','Non-mermaid code block must remain intact');

 assert.equal(lightStats.m2.state,'diagram');
 assert.equal(lightStats.m2.scheme,'light');
 assert.equal(lightStats.m2.alt,'Mermaid diagram','Untitled diagram must fall back to Mermaid diagram alt');
 assert.equal(lightStats.m2.isDataUri,true);
 assert.equal(lightStats.m2.hasInlineSvgInHostDom,false);
 assert.ok(lightStats.m2.renderedWidth>100&&lightStats.m2.renderedHeight>60,'Sequence diagram img must have non-zero geometry');

 assert.equal(lightStats.m3HasFallback,true,'Malformed mermaid must enter graceful fallback');
 assert.equal(lightStats.m3HasImg,false,'Malformed mermaid must not render broken image');
 assert.ok(lightStats.m3Code.includes('[unclosed bracket'),'Malformed mermaid source must remain readable');
 assert.ok(lightStats.m3Paragraphs.some(p=>p.includes('Following paragraph must remain intact.')));

 assert.equal(lightStats.userHasDiagram,false,'User message mermaid must stay a code block');
 assert.equal(lightStats.userHasPre,true);
 assert.equal(lightStats.toolHasDiagram,false,'Raw tool output mermaid must stay a code block');
 assert.equal(lightStats.toolHasPre,true);

 const lightShot=join(out,'inline-mermaid-light.png');
 await page.screenshot({path:lightShot,fullPage:true});
 record('light-theme-render-scoping-and-fallback',{lightStats,screenshot:lightShot});

 // 2. Toggle Diagram <-> Source and verify raw source + accessibility attributes
 const sourceBtn=page.locator('[data-message-id="m1"] .a-mermaid-view-switch button',{hasText:'Source'});
 const diagramBtn=page.locator('[data-message-id="m1"] .a-mermaid-view-switch button',{hasText:'Diagram'});
 assert.equal(await diagramBtn.getAttribute('aria-pressed'),'true');
 assert.equal(await sourceBtn.getAttribute('aria-pressed'),'false');
 await sourceBtn.click();
 await page.waitForSelector('[data-message-id="m1"] .a-mermaid-frame pre code');
 assert.equal(await sourceBtn.getAttribute('aria-pressed'),'true');
 const rawSourceText=await page.locator('[data-message-id="m1"] .a-mermaid-frame pre code').textContent();
 assert.ok(rawSourceText.includes('User([User]) --> Web[Web Client]'));
 await diagramBtn.click();
 await page.waitForSelector('[data-message-id="m1"] .a-mermaid-stage img');
 assert.equal(await diagramBtn.getAttribute('aria-pressed'),'true');
 record('diagram-source-toggle',{toggledToSource:true,restoredToDiagram:true});

 // 3. Switch to DARK theme while focused on Diagram button:
 //    - Keyboard focus MUST stay on the exact same button (never lost/unmounted)
 //    - Stage MUST NOT flash back to <pre> during rerender
 //    - Inline chat diagram MUST update to dark palette
 //    - Canvas Diagram mounted in dark mode MUST keep light palette on its light stage!
 await diagramBtn.focus();
 await page.evaluate(({canvasDiagram})=>{
  const frame=document.querySelector('[data-message-id="m1"] .a-mermaid-frame');
  const btn=frame.querySelector('.a-mermaid-view-switch button');
  window.__themeToggleProbe={
   buttonRef:btn,
   blurCount:0,
   flashedPre:false,
   controlsRemoved:false,
  };
  btn.addEventListener('blur',()=>{window.__themeToggleProbe.blurCount++});
  const obs=new MutationObserver(()=>{
   if(frame.querySelector('pre'))window.__themeToggleProbe.flashedPre=true;
   if(!frame.querySelector('.a-mermaid-view-switch'))window.__themeToggleProbe.controlsRemoved=true;
  });
  obs.observe(frame,{childList:true,subtree:true});
  window.__themeToggleObserver=obs;
  window.mermaidFixture.setState({scheme:'dark',canvasDiagram});
 },{canvasDiagram:CANVAS_MERMAID_SOURCE});

 await page.waitForFunction(()=>{
  const m1=document.querySelector('[data-message-id="m1"] .a-mermaid-frame');
  const m2=document.querySelector('[data-message-id="m2"] .a-mermaid-frame');
  const canvasImg=document.querySelector('[data-canvas-diagram] .a-diagram-stage img');
  return m1?.getAttribute('data-mermaid-scheme')==='dark'
   && m1?.getAttribute('data-mermaid-state')==='diagram'
   && m2?.getAttribute('data-mermaid-scheme')==='dark'
   && m2?.getAttribute('data-mermaid-state')==='diagram'
   && Boolean(canvasImg?.complete&&canvasImg.naturalWidth>0);
 },{timeout:15000});

 const darkStats=await page.evaluate(()=>{
  window.__themeToggleObserver?.disconnect();
  const parseRgb=value=>{
   const match=/rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(String(value||''));
   return match?[Number(match[1]),Number(match[2]),Number(match[3])]:null;
  };
  const luma=rgb=>rgb?0.2126*rgb[0]+0.7152*rgb[1]+0.0722*rgb[2]:null;
  const stage=document.querySelector('[data-message-id="m1"] .a-mermaid-stage');
  const img=stage.querySelector('img');
  const src=img.getAttribute('src')||'';
  const decoded=decodeURIComponent(src.slice('data:image/svg+xml;charset=utf-8,'.length));
  const stageBg=getComputedStyle(stage).backgroundColor;

  const canvasStage=document.querySelector('[data-canvas-diagram] .a-diagram-stage');
  const canvasImg=canvasStage.querySelector('img');
  const canvasSrc=canvasImg.getAttribute('src')||'';
  const canvasDecoded=decodeURIComponent(canvasSrc.slice('data:image/svg+xml;charset=utf-8,'.length));
  const canvasStageBg=getComputedStyle(canvasStage).backgroundColor;

  return {
   focusPreserved:document.activeElement===window.__themeToggleProbe.buttonRef,
   blurCount:window.__themeToggleProbe.blurCount,
   flashedPre:window.__themeToggleProbe.flashedPre,
   controlsRemoved:window.__themeToggleProbe.controlsRemoved,
   stageBg,
   stageLuma:luma(parseRgb(stageBg)),
   decodedHasDarkText:decoded.includes('#eef2f7'),
   decodedHasDarkNode:decoded.includes('#2a3245'),
   decodedHasLightText:decoded.includes('#1d2528'),
   canvasStageBg,
   canvasStageLuma:luma(parseRgb(canvasStageBg)),
   canvasDecodedHasLightText:canvasDecoded.includes('#1d2528'),
   canvasDecodedHasDarkText:canvasDecoded.includes('#eef2f7'),
  };
 });

 assert.equal(darkStats.focusPreserved,true,'Keyboard focus on Diagram button must survive theme toggle');
 assert.equal(darkStats.blurCount,0,'Focused view toggle button must never blur during theme toggle');
 assert.equal(darkStats.flashedPre,false,'Diagram must not flash back to <pre> during theme toggle');
 assert.equal(darkStats.controlsRemoved,false,'Diagram/Source controls must stay mounted during theme toggle');
 assert.ok(darkStats.stageLuma!==null&&darkStats.stageLuma<80,`Dark stage background must be dark: ${JSON.stringify(darkStats)}`);
 assert.equal(darkStats.decodedHasDarkText,true,'Dark inline diagram SVG must use light legible text (#eef2f7)');
 assert.equal(darkStats.decodedHasDarkNode,true,'Dark inline diagram SVG must use dark node surface (#2a3245)');
 assert.equal(darkStats.decodedHasLightText,false,'Dark inline diagram SVG must not retain light-mode text');
 assert.ok(darkStats.canvasStageLuma!==null&&darkStats.canvasStageLuma>200,`Canvas diagram stage must remain light in dark mode: ${JSON.stringify(darkStats)}`);
 assert.equal(darkStats.canvasDecodedHasLightText,true,'Canvas diagram in dark mode must keep dark text (#1d2528) for legibility on light stage');
 assert.equal(darkStats.canvasDecodedHasDarkText,false,'Canvas diagram in dark mode must NOT render pale dark-mode text onto light stage');

 const darkShot=join(out,'inline-mermaid-dark.png');
 await page.screenshot({path:darkShot,fullPage:true});
 record('dark-theme-focus-isolation-and-canvas-light-stage',{darkStats,screenshot:darkShot});

 // 4. Hostile %%{init: {"themeCSS": "} body { display: none !important; } .x {"}}%% isolation test
 //    Plus synthetic hostile SVG <style> injection proof
 await page.evaluate(({hostile})=>{
  window.mermaidFixture.setState({
   scheme:'light',
   canvasDiagram:'',
   messages:[{id:'m-hostile',role:'assistant',text:hostile}],
   syntheticHostileSvg:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 40"><style>} body { display: none !important; background: url(https://evil.example/leak.png) !important; } .x {</style><rect width="120" height="40" fill="#eef"/><text x="8" y="24" fill="#111">Isolated</text></svg>',
  });
 },{hostile:HOSTILE_THEME_CSS_MESSAGE});

 await page.waitForFunction(()=>{
  const img1=document.querySelector('[data-message-id="m-hostile"] .a-mermaid-stage img');
  const img2=document.querySelector('[data-synthetic-hostile] .a-mermaid-stage img');
  return Boolean(img1?.complete&&img1.naturalWidth>0&&img2?.complete&&img2.naturalWidth>0);
 },{timeout:15000});

 const hostileStats=await page.evaluate(()=>{
  const bodyStyle=getComputedStyle(document.body);
  const hostileStage=document.querySelector('[data-message-id="m-hostile"] .a-mermaid-stage');
  const syntheticStage=document.querySelector('[data-synthetic-hostile] .a-mermaid-stage');
  const hostileImg=hostileStage.querySelector('img');
  const syntheticImg=syntheticStage.querySelector('img');
  const decodedHostile=decodeURIComponent(hostileImg.src.slice('data:image/svg+xml;charset=utf-8,'.length));
  return {
   bodyDisplay:bodyStyle.display,
   bodyVisible:document.body.getBoundingClientRect().height>100,
   hostileInlineSvgCount:hostileStage.querySelectorAll('svg, style').length,
   syntheticInlineSvgCount:syntheticStage.querySelectorAll('svg, style').length,
   hostileImgWidth:hostileImg.getBoundingClientRect().width,
   syntheticImgWidth:syntheticImg.getBoundingClientRect().width,
   hostileDecodedStrippedThemeCss:!decodedHostile.includes('display: none'),
  };
 });

 assert.notEqual(hostileStats.bodyDisplay,'none','Host document body display must be unaffected by hostile themeCSS');
 assert.equal(hostileStats.bodyVisible,true,'Host document body must remain visible');
 assert.equal(hostileStats.hostileInlineSvgCount,0,'Hostile Mermaid must not inject <svg> or <style> into host DOM');
 assert.equal(hostileStats.syntheticInlineSvgCount,0,'Synthetic hostile SVG must not inject <svg> or <style> into host DOM');
 assert.ok(hostileStats.hostileImgWidth>80,'Hostile diagram must still render safely inside isolated <img>');
 assert.ok(hostileStats.syntheticImgWidth>40,'Synthetic hostile SVG must render safely inside isolated <img>');
 assert.equal(hostileStats.hostileDecodedStrippedThemeCss,true,'Mermaid secure config must block themeCSS directive');
 assert.deepEqual(blockedExternal,[],'No external network requests may occur from SVG CSS/url()');
 record('hostile-themecss-isolation',{hostileStats,blockedExternalCount:blockedExternal.length});

 // 5. Streaming unclosed mermaid fence stays a plain code block across multiple deltas until closing fence arrives
 await page.evaluate(({streaming})=>{
  window.mermaidFixture.setState({
   syntheticHostileSvg:'',
   messages:[{id:'m-stream',role:'assistant',text:streaming}],
  });
 },{streaming:STREAMING_MESSAGE});
 await page.waitForSelector('[data-message-id="m-stream"] [data-mermaid-state="streaming"] pre code');
 // Append another streaming delta while still unclosed
 await page.evaluate(({streaming})=>{
  window.mermaidFixture.setState({
   messages:[{id:'m-stream',role:'assistant',text:streaming+' Step2\n  Step2 -->'}],
  });
 },{streaming:STREAMING_MESSAGE});
 const whileStreaming=await page.evaluate(()=>({
  hasImg:Boolean(document.querySelector('[data-message-id="m-stream"] .a-mermaid-stage img')),
  hasPre:Boolean(document.querySelector('[data-message-id="m-stream"] [data-mermaid-state="streaming"] pre code')),
 }));
 assert.equal(whileStreaming.hasImg,false,'Unclosed streaming mermaid block must not render image prematurely');
 assert.equal(whileStreaming.hasPre,true);

 // Complete the fence -> renders isolated <img> smoothly
 await page.evaluate(({streaming})=>{
  window.mermaidFixture.setState({
   messages:[{id:'m-stream',role:'assistant',text:streaming+' Step2\n  Step2 --> Done\n```\n'}],
  });
 },{streaming:STREAMING_MESSAGE});
 await page.waitForFunction(()=>{
  const img=document.querySelector('[data-message-id="m-stream"] .a-mermaid-stage img');
  return Boolean(img?.complete&&img.naturalWidth>0);
 },{timeout:15000});
 record('streaming-fence-transition',{whileStreaming,renderedAfterClose:true});

 // 6. Coarse-pointer touch target check (44px copy button and view-switch buttons)
 const touchContext=await browser.newContext({viewport:{width:430,height:900},hasTouch:true});
 const touchPage=await touchContext.newPage();
 await touchPage.goto(url,{waitUntil:'networkidle'});
 await touchPage.waitForFunction(()=>Boolean(window.mermaidFixture));
 await touchPage.evaluate(({flowchart})=>{
  window.mermaidFixture.setState({
   scheme:'light',
   messages:[{id:'m-touch',role:'assistant',text:flowchart}],
  });
 },{flowchart:FLOWCHART_MESSAGE});
 await touchPage.waitForFunction(()=>{
  const img=document.querySelector('[data-message-id="m-touch"] .a-mermaid-stage img');
  return Boolean(img?.complete&&img.naturalWidth>0);
 },{timeout:15000});
 const touchMetrics=await touchPage.evaluate(()=>{
  const copyBtn=document.querySelector('[data-message-id="m-touch"] .a-mermaid-toolbar .a-block-copy-control .a-icon');
  const viewBtn=document.querySelector('[data-message-id="m-touch"] .a-mermaid-view-switch button');
  const copyRect=copyBtn?.getBoundingClientRect();
  const viewRect=viewBtn?.getBoundingClientRect();
  return {
   coarseMatches:window.matchMedia('(pointer: coarse)').matches,
   copyWidth:copyRect?.width||0,
   copyHeight:copyRect?.height||0,
   viewHeight:viewRect?.height||0,
  };
 });
 assert.equal(touchMetrics.coarseMatches,true,'Touch browser context should match (pointer: coarse)');
 assert.ok(touchMetrics.copyWidth>=44&&touchMetrics.copyHeight>=44,`Coarse-pointer copy button must be >=44x44: ${JSON.stringify(touchMetrics)}`);
 assert.ok(touchMetrics.viewHeight>=44,`Coarse-pointer view-switch button must be >=44px tall: ${JSON.stringify(touchMetrics)}`);
 record('coarse-pointer-touch-targets',touchMetrics);
 await touchContext.close();

 assert.deepEqual(pageErrors,[],'No uncaught page errors during inline Mermaid rendering');
 results.pageErrors=pageErrors;

 writeFileSync(join(out,'inline-mermaid-report.json'),JSON.stringify(results,null,2));
 console.log(JSON.stringify(results,null,2));
 await context.close();
}finally{
 await browser.close();
 await server.close();
}
