import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

const dir=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/composer-clipboard-paste-browser';
await mkdir(dir,{recursive:true});

let vite,browser;
const errors=[],cases=[],screenshots=[];

async function dispatchSyntheticPaste(editor,{html='',plain='',files=[]}){
 await editor.evaluate((el,payload)=>{
  const dt=new DataTransfer();
  if(payload.plain)dt.setData('text/plain',payload.plain);
  if(payload.html)dt.setData('text/html',payload.html);
  for(const f of payload.files){
   dt.items.add(new File([f.content],f.name,{type:f.type}));
  }
  const event=new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true});
  el.dispatchEvent(event);
 },{html,plain,files});
}

async function dispatchSyntheticDrop(editor,{html='',plain=''}){
 return editor.evaluate((el,payload)=>{
  const dt=new DataTransfer();
  if(payload.plain)dt.setData('text/plain',payload.plain);
  if(payload.html)dt.setData('text/html',payload.html);
  const event=new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true});
  el.dispatchEvent(event);
  return event.defaultPrevented;
 },{html,plain});
}

try{
 vite=await createServer({configFile:false,root:fileURLToPath(new URL('../',import.meta.url)),server:{host:'127.0.0.1',port:0,hmr:false}});
 await vite.listen();
 const launchOptions={
  headless:true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),
  args:['--disable-dev-shm-usage',...(process.env.UNIFIED_BROWSER_SINGLE_PROCESS?['--no-zygote','--single-process','--disable-gpu']:[])],
 };
 browser=await chromium.launch(launchOptions);
 const browserVersion=browser.version();

 for(const colorScheme of ['light','dark']){
  const context=await browser.newContext({viewport:{width:1000,height:800},colorScheme,permissions:['clipboard-read','clipboard-write']});
  try{
   const page=await context.newPage();
   page.on('pageerror',error=>errors.push(`${colorScheme}: ${error.message}`));
   await page.route('**/paste-fixture',route=>route.fulfill({
    contentType:'text/html',
    body:'<!doctype html><html><head><title>Clipboard paste fixture</title></head><body><div id="root"></div><script type="module" src="/tests/composer-clipboard-paste-fixture.jsx"></script></body></html>',
   }));
   await page.goto(vite.resolvedUrls.local[0]+'paste-fixture');
   const editor=page.getByRole('textbox',{name:'Message Amplifier',exact:true});
   await expect(editor).toBeVisible();

   // 1. Realistic Microsoft Teams rich HTML paste: paragraphs, nested bullets, numbered list, links, code, blockquote
   await editor.click();
   const teamsHtml=`<html><body><!--StartFragment--><div>
    <p>Summary with <strong>bold</strong>, <em>italic</em>, and <code>npm test</code>.</p>
    <ul>
     <li>First bullet<ul><li>Nested bullet</li></ul></li>
     <li>Second bullet with <a href="https://teams.microsoft.com/l/message/123">Teams link</a></li>
    </ul>
    <ol>
     <li>Step one</li>
     <li>Step two</li>
    </ol>
    <blockquote><p>Quoted <strong>decision</strong></p></blockquote>
    <pre><code class="language-js">const ready = true;</code></pre>
   </div><!--EndFragment--></body></html>`;
   const teamsPlain='Summary with bold, italic, and npm test.\nFirst bullet\nNested bullet\nSecond bullet with Teams link\nStep one\nStep two\nQuoted decision\nconst ready = true;';
   await dispatchSyntheticPaste(editor,{html:teamsHtml,plain:teamsPlain});

   await expect(editor.locator('> p strong')).toContainText('bold');
   await expect(editor.locator('> p em')).toContainText('italic');
   await expect(editor.locator('> p code')).toContainText('npm test');
   await expect(editor.locator('ul ul li')).toHaveText('Nested bullet');
   await expect(editor.locator('ol li')).toHaveCount(2);
   await expect(editor.locator('a[href="https://teams.microsoft.com/l/message/123"]')).toHaveText('Teams link');
   await expect(editor.locator('blockquote strong')).toHaveText('decision');
   await expect(editor.locator('pre code')).toHaveText('const ready = true;');
   const teamsMd=await page.evaluate(()=>window.composerPasteProbe.markdown());
   assert.equal(teamsMd,[
    'Summary with **bold**, *italic*, and `npm test`.',
    '',
    '* First bullet',
    '  * Nested bullet',
    '* Second bullet with [Teams link](https://teams.microsoft.com/l/message/123)',
    '',
    '1. Step one',
    '2. Step two',
    '',
    '> Quoted **decision**',
    '',
    '```js',
    'const ready = true;',
    '```',
   ].join('\n'));
   const shotName=`teams-paste-${colorScheme}.png`;
   await page.screenshot({path:`${dir}/${shotName}`,fullPage:true});
   screenshots.push(shotName);
   cases.push(`${colorScheme}: Teams rich HTML pastes structured lists, links, inline/fenced code, and blockquote.`);

   // 2. Simple table vs merged colspan table fallback + Teams styled spans
   await page.evaluate(()=>window.composerPasteProbe.reset());
   await expect(editor).toHaveAttribute('data-empty','true');
   await editor.click();
   await dispatchSyntheticPaste(editor,{
    html:'<p><span style="font-weight:700">Status</span>: <span style="font-style:italic">green</span></p><table><thead><tr><th>Area</th><th>Result</th></tr></thead><tbody><tr><td>Client</td><td><strong>Pass</strong></td></tr></tbody></table>',
    plain:'Status: green\nArea Result\nClient Pass',
   });
   await expect(editor.locator('table th')).toHaveCount(2);
   await expect(editor.locator('table td strong')).toHaveText('Pass');
   cases.push(`${colorScheme}: Styled spans and rectangular table paste cleanly as rich formatting and GFM table.`);

   await page.evaluate(()=>window.composerPasteProbe.reset());
   await editor.click();
   await dispatchSyntheticPaste(editor,{
    html:'<table><tr><th colspan="2">Merged Header</th></tr><tr><td>Build</td><td>Green</td></tr></table>',
    plain:'Merged Header\nBuild Green',
   });
   const mergedMd=await page.evaluate(()=>window.composerPasteProbe.markdown());
   assert.match(mergedMd,/Merged Header/);
   assert.match(mergedMd,/Build \| Green/);
   cases.push(`${colorScheme}: Merged-span table falls back cleanly to readable lines.`);

   // 3. Malformed / script / XSS HTML sanitization
   await page.evaluate(()=>window.composerPasteProbe.reset());
   await editor.click();
   await dispatchSyntheticPaste(editor,{
    html:'<script>window.__xssFired=true;</script><style>body{display:none}</style><iframe src="https://evil.invalid"></iframe><p>Safe <a href="javascript:alert(1)">bad</a> and <a href="https://safe.example">good</a><img src="x" onerror="window.__xssFired=true"></p><p>Unclosed<ul><li>One<li>Two',
    plain:'Safe bad and good Unclosed One Two',
   });
   const xssFired=await page.evaluate(()=>Boolean(window.__xssFired));
   assert.equal(xssFired,false);
   assert.equal(await editor.locator('script,iframe,style').count(),0);
   await expect(editor.locator('a[href="https://safe.example"]')).toHaveText('good');
   await expect(editor.locator('a[href^="javascript:"]')).toHaveCount(0);
   await expect(editor.locator('ul li')).toHaveCount(2);
   cases.push(`${colorScheme}: Script, iframe, style, javascript: links, and malformed HTML sanitize cleanly with zero execution.`);

   // 4. Native browser clipboard Ctrl+V, Shift+Insert (stays normal rich paste), and Ctrl+Shift+V (plain text + blank lines)
   await page.evaluate(async()=>{
    window.composerPasteProbe.reset();
    await navigator.clipboard.write([
     new ClipboardItem({
      'text/html':new Blob(['<p><strong>Bold HTML</strong></p><ul><li>Bullet</li></ul>'],{type:'text/html'}),
      'text/plain':new Blob(['**Raw** *plain* line 1\n\n\nLine 2\n\n\n\nLine 3'],{type:'text/plain'}),
     }),
    ]);
   });
   await editor.click();
   await editor.press('Control+v');
   await expect(editor.locator('p strong')).toHaveText('Bold HTML');
   await expect(editor.locator('ul li')).toHaveText('Bullet');
   cases.push(`${colorScheme}: Native browser Ctrl+V converts clipboard text/html document into structured Markdown.`);

   // Shift+Insert is standard Windows/Linux paste and must NOT be hijacked to plain text
   await page.evaluate(()=>window.composerPasteProbe.reset());
   await editor.click();
   await editor.press('Shift+Insert');
   await expect(editor.locator('p strong')).toHaveText('Bold HTML');
   await expect(editor.locator('ul li')).toHaveText('Bullet');
   cases.push(`${colorScheme}: Native browser Shift+Insert remains normal rich paste (not hijacked).`);

   // Ctrl+Shift+V preserves raw plain text AND intentional multi-blank-line spacing
   await page.evaluate(()=>window.composerPasteProbe.reset());
   await editor.click();
   await editor.press('Control+Shift+v');
   await expect(editor.locator('strong,em,ul')).toHaveCount(0);
   await expect(editor).toHaveText('**Raw** *plain* line 1\n\n\nLine 2\n\n\n\nLine 3');
   const shiftPasteMd=await page.evaluate(()=>window.composerPasteProbe.markdown());
   assert.equal(shiftPasteMd,'\\*\\*Raw\\*\\* \\*plain\\* line 1\n\n\nLine 2\n\n\n\nLine 3');
   cases.push(`${colorScheme}: Native browser Control+Shift+v preserves plain text and intentional blank lines.`);

   // Non-Latin keyboard Ctrl+Shift+KeyV (code='KeyV', key='М') triggers plain-text paste
   await page.evaluate(()=>window.composerPasteProbe.reset());
   await editor.click();
   await editor.evaluate(el=>{
    el.dispatchEvent(new KeyboardEvent('keydown',{key:'М',code:'KeyV',ctrlKey:true,shiftKey:true,bubbles:true,cancelable:true}));
   });
   await dispatchSyntheticPaste(editor,{
    html:'<p><strong>Rich</strong></p>',
    plain:'Line A\n\n\nLine B',
   });
   await expect(editor.locator('strong')).toHaveCount(0);
   assert.equal(await page.evaluate(()=>window.composerPasteProbe.markdown()),'Line A\n\n\nLine B');
   cases.push(`${colorScheme}: Non-Latin Ctrl+Shift+KeyV triggers plain-text paste via event.code.`);

   // 5. Shared controlRef.paste path (used by unfocused global paste) handles rich HTML and armed plain paste
   await page.evaluate(()=>{
    window.composerPasteProbe.reset();
    const dt=new DataTransfer();
    dt.setData('text/html','<p>Shared <strong>paste</strong> path</p>');
    dt.setData('text/plain','Shared paste path');
    assertOk(window.composerPasteProbe.controlPaste(dt));
    function assertOk(v){if(!v)throw Error('controlPaste returned false');}
   });
   await expect(editor.locator('p strong')).toHaveText('paste');
   cases.push(`${colorScheme}: Shared controlRef.paste converts rich HTML cleanly.`);

   // 6. Truncated >4k-node HTML falls back cleanly to complete text/plain with zero data loss
   await page.evaluate(()=>window.composerPasteProbe.reset());
   await editor.click();
   const hugeHtml=`<ul>${'<li>x</li>'.repeat(4_100)}</ul>`;
   const completePlain='Start of large paste\n...\nEXACT_END_MARKER_4000';
   await dispatchSyntheticPaste(editor,{html:hugeHtml,plain:completePlain});
   const hugeMd=await page.evaluate(()=>window.composerPasteProbe.markdown());
   assert.equal(hugeMd,completePlain);
   cases.push(`${colorScheme}: >4k-node truncated HTML rejects partial conversion and falls back to complete text/plain.`);

   // 7. Caret inside code block keeps pasted rich HTML as literal plain text (no ** or backslash escapes)
   await page.evaluate(()=>window.composerPasteProbe.setMarkdown('```js\nconst a = 1;\n```'));
   await expect(editor.locator('pre code')).toBeVisible();
   await editor.locator('pre code').click();
   await dispatchSyntheticPaste(editor,{
    html:'<p><strong>foo_bar</strong> = <em>1</em></p>',
    plain:'foo_bar = 1',
   });
   const codeBlockMd=await page.evaluate(()=>window.composerPasteProbe.markdown());
   assert.ok(codeBlockMd.includes('foo_bar = 1'),`expected plain text in code block, got: ${codeBlockMd}`);
   assert.ok(!codeBlockMd.includes('**')&&!codeBlockMd.includes('\\_'),`unexpected Markdown escaping in code block: ${codeBlockMd}`);
   cases.push(`${colorScheme}: Caret inside code block pastes literal plain text without Markdown formatting or escapes.`);

   // 8. VS Code / IDE syntax-highlighted HTML stays plain text (not split into bold/escaped prose paragraphs)
   await page.evaluate(()=>window.composerPasteProbe.reset());
   await editor.click();
   await dispatchSyntheticPaste(editor,{
    html:`<meta charset='utf-8'><div style="color:#d4d4d4;background-color:#1e1e1e;font-family:'Droid Sans Mono','monospace',monospace;font-weight:normal;white-space:pre;"><div><span style="color:#569cd6;font-weight:bold;">const</span> a_b = 1;</div><div><span style="color:#6a9955;font-style:italic;">// keep literal</span></div></div>`,
    plain:'const a_b = 1;\n// keep literal',
   });
   await expect(editor.locator('strong,em')).toHaveCount(0);
   assert.equal(await page.evaluate(()=>window.composerPasteProbe.markdown()),'const a_b = 1;\n// keep literal');
   cases.push(`${colorScheme}: VS Code / IDE syntax-highlighted HTML stays plain text.`);

   // 9. HTML-only drop enforces sanitizer even when conversion declines (never falls through to ProseMirror HTML parsing)
   await page.evaluate(()=>window.composerPasteProbe.reset());
   await editor.click();
   const declinedPrevented=await dispatchSyntheticDrop(editor,{
    html:'<a href="javascript:alert(1)"><img src="https://evil.invalid/x.png" onerror="window.__xssFired=true"></a>',
   });
   assert.equal(declinedPrevented,true);
   assert.equal(await editor.locator('a,img').count(),0);
   assert.equal(await page.evaluate(()=>window.composerPasteProbe.markdown()),'');
   const unsafeLinkPrevented=await dispatchSyntheticDrop(editor,{
    html:'<p><a href="javascript:alert(1)">Do not link</a></p>',
   });
   assert.equal(unsafeLinkPrevented,true);
   assert.equal(await editor.locator('a').count(),0);
   await expect(editor).toHaveText('Do not link');
   cases.push(`${colorScheme}: HTML-only drop always prevents default and enforces sanitization even when conversion declines.`);

   // 10. File / image paste coexists with Teams caption AND omits <img alt> when text/plain is empty
   await page.evaluate(()=>window.composerPasteProbe.reset());
   await editor.click();
   await dispatchSyntheticPaste(editor,{
    html:'<p>Attached <strong>chart</strong></p>',
    plain:'Attached chart',
    files:[{name:'chart.png',type:'image/png',content:'fake-png-bytes'}],
   });
   await expect(editor.locator('p strong')).toHaveText('chart');
   const attached=await page.evaluate(()=>window.composerPasteProbe.files());
   assert.equal(attached.length,1);
   assert.equal(attached[0].name,'chart.png');
   assert.equal(attached[0].type,'image/png');
   cases.push(`${colorScheme}: Image file paste coexists with Teams HTML caption.`);

   await page.evaluate(()=>window.composerPasteProbe.reset());
   await editor.click();
   await dispatchSyntheticPaste(editor,{
    html:'<meta charset="utf-8"><img src="https://example.invalid/snap.png" alt="Screenshot 2026">',
    plain:'',
    files:[{name:'snap.png',type:'image/png',content:'fake-png-bytes'}],
   });
   assert.equal(await page.evaluate(()=>window.composerPasteProbe.markdown()),'');
   const snapFiles=await page.evaluate(()=>window.composerPasteProbe.files());
   assert.equal(snapFiles.length,1);
   assert.equal(snapFiles[0].name,'snap.png');
   cases.push(`${colorScheme}: Attached image paste with empty text/plain omits <img alt> text.`);

   // 11. ProseMirror internal data-pm-slice payload round-trips Markdown text/plain (task list, fence lang, aligned table)
   await page.evaluate(()=>window.composerPasteProbe.reset());
   await editor.click();
   const pmPlain=[
    '* [x] Ship PR #284',
    '',
    '```ts',
    'export const ok = true;',
    '```',
    '',
    '| Metric | Value |',
    '| :---: | ---: |',
    '| Pass | 100 |',
   ].join('\n')+'\n';
   const pmHtml='<ul data-pm-slice="1 1 []"><li data-task="true"><p>Ship PR #284</p></li></ul><pre><code>export const ok = true;</code></pre><table class="a-composer-table"><tbody><tr><th style="text-align:center">Metric</th><th style="text-align:right">Value</th></tr><tr><td style="text-align:center">Pass</td><td style="text-align:right">100</td></tr></tbody></table>';
   await dispatchSyntheticPaste(editor,{html:pmHtml,plain:pmPlain});
   await expect(editor.locator('li[data-task="true"]')).toHaveText('Ship PR #284');
   assert.equal(await page.evaluate(()=>window.composerPasteProbe.markdown()),pmPlain);
   cases.push(`${colorScheme}: ProseMirror internal data-pm-slice round-trips task checkboxes, fence language, and table alignment via text/plain.`);
  }finally{
   await context.close();
  }
 }

 assert.deepEqual(errors,[],'Expected zero browser page errors');
 const summary={ok:true,browserVersion,launchOptions,cases,screenshots,errors};
 await writeFile(`${dir}/summary.json`,JSON.stringify(summary,null,2)+'\n');
 console.log(JSON.stringify(summary,null,2));
}finally{
 await browser?.close();
 await vite?.close();
}
