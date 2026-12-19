import test from 'node:test';
import assert from 'node:assert/strict';
import {htmlToMarkdown,MAX_CLIPBOARD_HTML_CHARS,MAX_CLIPBOARD_HTML_NODES} from '../src/html-to-markdown.js';
import {parseComposer} from '../src/markdown-composer.js';

test('converts Teams paragraphs, headings, inline emphasis, strikethrough, and styled spans',()=>{
 const html=`<html><body><!--StartFragment-->
  <h2>Release Notes</h2>
  <p>Status: <span style="font-weight: 700 !important;">Ready</span>, <span style="font-style: italic !important;">verified</span>, <span style="text-decoration: line-through;">draft</span>, and <span style="font-family: Consolas, monospace;">npm test</span>.</p>
  <p>Thanks <span itemscope itemtype="http://schema.skype.com/Mention" itemid="0">Alex Rivera</span> <img src="https://example.invalid/smile.png" alt="🙂"></p>
 <!--EndFragment--></body></html>`;
 const md=htmlToMarkdown(html);
 assert.equal(md,[
  '## Release Notes',
  '',
  'Status: **Ready**, *verified*, ~~draft~~, and `npm test`.',
  '',
  'Thanks Alex Rivera 🙂',
 ].join('\n'));
 const doc=parseComposer(md);
 assert.deepEqual(doc.content.content.map(n=>n.type.name),['heading','paragraph','paragraph']);
});

test('converts deeply nested bulleted and numbered lists with mixed levels',()=>{
 const html=`<ol>
  <li>First step
   <ul>
    <li>Sub bullet A
     <ol>
      <li>Deep 1</li>
      <li>Deep 2</li>
     </ol>
    </li>
    <li>Sub bullet B</li>
   </ul>
  </li>
  <li>Second step</li>
 </ol>`;
 const md=htmlToMarkdown(html);
 assert.equal(md,[
  '1. First step',
  '   - Sub bullet A',
  '     1. Deep 1',
  '     2. Deep 2',
  '   - Sub bullet B',
  '2. Second step',
 ].join('\n'));
 const doc=parseComposer(md);
 assert.deepEqual(doc.content.content.map(n=>n.type.name),['ordered_list']);
});

test('converts links, formatted links, parenthesized URLs, and inline/fenced code safely',()=>{
 const html=`<p>Open <a href="https://teams.microsoft.com/l/message/123"><strong>Teams thread</strong></a>, <a href="https://en.wikipedia.org/wiki/Markdown_(software)">Wiki</a>, or <a href="mailto:eng@example.com">email</a>.</p>
  <p>Run <code>echo \`hello\`</code> first.</p>
  <pre><code class="language-javascript">if (a &lt; b &amp;&amp; c &gt; d) {\n  return "ok";\n}</code></pre>`;
 const md=htmlToMarkdown(html);
 assert.equal(md,[
  'Open **[Teams thread](https://teams.microsoft.com/l/message/123)**, [Wiki](<https://en.wikipedia.org/wiki/Markdown_(software)>), or [email](mailto:eng@example.com).',
  '',
  'Run `` echo `hello` `` first.',
  '',
  '```javascript',
  'if (a < b && c > d) {',
  '  return "ok";',
  '}',
  '```',
 ].join('\n'));
 const doc=parseComposer(md);
 assert.deepEqual(doc.content.content.map(n=>n.type.name),['paragraph','paragraph','code_block']);
});

test('converts simple rectangular tables to GFM and degrades merged/complex tables cleanly',()=>{
 const simple=`<table>
  <thead><tr><th>Owner</th><th>State</th></tr></thead>
  <tbody>
   <tr><td>Client</td><td><strong>Green</strong></td></tr>
   <tr><td>Server</td><td><code>ok</code></td></tr>
  </tbody>
 </table>`;
 const simpleMd=htmlToMarkdown(simple);
 assert.equal(simpleMd,[
  '| Owner | State |',
  '| --- | --- |',
  '| Client | **Green** |',
  '| Server | `ok` |',
 ].join('\n'));
 assert.deepEqual(parseComposer(simpleMd).content.content.map(n=>n.type.name),['table']);

 const merged=`<table>
  <tr><th colspan="2">Summary Banner</th></tr>
  <tr><td>Deploy</td><td><ul><li>Check logs</li><li>Verify alerts</li></ul></td></tr>
 </table>`;
 const mergedMd=htmlToMarkdown(merged);
 assert.equal(mergedMd,'Summary Banner\nDeploy | - Check logs; - Verify alerts');
 assert.deepEqual(parseComposer(mergedMd).content.content.map(n=>n.type.name),['paragraph']);
});

test('sanitizes scripts, styles, iframes, svgs, hidden spans, unsafe link schemes, and malformed tags',()=>{
 const hostile=`<!doctype html>
  <style>.secret { display: block; }</style>
  <script>window.__xss = 1; document.write("<p>bad</p>");</script>
  <iframe src="https://evil.example">fallback</iframe>
  <svg onload="alert(1)"><text>svg text</text></svg>
  <p>Visible <span style="display:none">hidden secret</span><a href="javascript:alert(1)">bad link</a> and <a href="data:text/html,<script>1</script>">data link</a> and <a href="https://safe.example/path">good link</a><img src="x" onerror="alert(2)"></p>
  <p>Unclosed one<p>Unclosed two<ul><li>Item A<li>Item B<ul><li>Nested unclosed`;
 const md=htmlToMarkdown(hostile);
 assert.ok(md);
 assert.doesNotMatch(md,/script|__xss|iframe|svg text|hidden secret|javascript:|data:text\/html|onerror|alert/i);
 assert.match(md,/Visible bad link and data link and \[good link\]\(https:\/\/safe\.example\/path\)/);
 assert.match(md,/Unclosed one\n\nUnclosed two\n\n- Item A\n- Item B\n  - Nested unclosed/);
 assert.ok(!parseComposer(md).content.content.some(n=>n.type.name==='markdown_source'));
});

test('enforces bounded input size, rejects truncated >4k-node HTML, and bounds nesting depth without throwing',()=>{
 assert.equal(htmlToMarkdown(`<p>${'a'.repeat(MAX_CLIPBOARD_HTML_CHARS)}</p>`),null);
 const manyNodes=`<ul>${'<li>x</li>'.repeat(MAX_CLIPBOARD_HTML_NODES)}</ul>`;
 assert.equal(htmlToMarkdown(manyNodes),null);
 assert.equal(htmlToMarkdown(manyNodes,{richOnly:true}),null);
 const deep=`${'<div>'.repeat(120)}<p><strong>Deep text</strong></p>${'</div>'.repeat(120)}`;
 const deepMd=htmlToMarkdown(deep);
 assert.ok(deepMd&&deepMd.includes('Deep text'));
});

test('converts full HTML documents without StartFragment markers and custom wrapper tags',()=>{
 const html='<html><head><title>Ignored</title></head><body><teams-card><p><strong>Bold HTML</strong></p><ul><li>Bullet</li></ul></teams-card></body></html>';
 const md=htmlToMarkdown(html);
 assert.equal(md,'**Bold HTML**\n\n- Bullet');
 assert.deepEqual(parseComposer(md).content.content.map(n=>n.type.name),['paragraph','bullet_list']);
});

test('returns null for plain text without HTML elements or unformatted wrappers when richOnly is true',()=>{
 assert.equal(htmlToMarkdown('plain text without tags'),null);
 assert.equal(htmlToMarkdown(''),null);
 assert.equal(htmlToMarkdown('<div><span>Just plain text</span></div>',{richOnly:true}),null);
 assert.equal(htmlToMarkdown('<div><span>Just plain text</span></div>',{richOnly:false}),'Just plain text');
});

test('treats VS Code / IDE syntax-highlighted HTML and Google Docs normal-weight wrappers as non-rich',()=>{
 const vscodeHtml=`<meta charset='utf-8'><div style="color: #d4d4d4;background-color: #1e1e1e;font-family: 'Droid Sans Mono', 'monospace', monospace;font-weight: normal;font-size: 14px;line-height: 19px;white-space: pre;"><div><span style="color: #569cd6; font-weight: bold;">const</span><span style="color: #d4d4d4;"> value_1 = </span><span style="color: #ce9178;">"*hello*"</span><span style="color: #d4d4d4;">;</span></div><div><span style="color: #6a9955; font-style: italic;">// keep literal</span></div></div>`;
 assert.equal(htmlToMarkdown(vscodeHtml,{richOnly:true}),null);

 const monoDivLines='<div><div style="font-family: JetBrains Mono, monospace;"><span style="color:#cc7832;">export</span> const fn = () =&gt; 1;</div><div style="font-family: JetBrains Mono, monospace;">return fn();</div></div>';
 assert.equal(htmlToMarkdown(monoDivLines,{richOnly:true}),null);

 const docsWrapper='<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1"><p><span style="font-weight:400;font-style:normal;">Plain Google Docs sentence</span></p></b>';
 assert.equal(htmlToMarkdown(docsWrapper,{richOnly:true}),null);
 assert.equal(htmlToMarkdown('<b style="font-weight:normal;"><span style="font-weight:400;">Plain inline</span></b>',{richOnly:false}),'Plain inline');
 assert.equal(htmlToMarkdown('<i style="font-style:normal;">Plain italic tag</i>',{richOnly:true}),null);
 assert.equal(htmlToMarkdown('<i style="font-style:normal;">Plain italic tag</i>',{richOnly:false}),'Plain italic tag');

 // Real bold inside a Google Docs normal-weight wrapper still converts cleanly
 const docsRich='<b style="font-weight:normal;" id="docs-internal-guid-2"><p><span style="font-weight:400;">Hello </span><span style="font-weight:700;">world</span></p></b>';
 assert.equal(htmlToMarkdown(docsRich,{richOnly:true}),'Hello **world**');
});

test('escapes CommonMark entity references and ! immediately before links properly',()=>{
 const bangLink='<p>Look!<a href="https://example.com">here</a> and wow!!<a href="https://example.com/2">two</a></p>';
 const bangMd=htmlToMarkdown(bangLink);
 assert.equal(bangMd,'Look\\![here](https://example.com) and wow!\\![two](https://example.com/2)');
 const bangDoc=parseComposer(bangMd);
 const inlineKinds=[];
 bangDoc.descendants(node=>{
  if(node.isText)inlineKinds.push({type:'text',text:node.text,link:node.marks.some(m=>m.type.name==='link')});
  else if(node.type.name==='image')inlineKinds.push({type:'image'});
 });
 assert.ok(!inlineKinds.some(item=>item.type==='image'),'must not turn !<a href> into a Markdown image');
 assert.ok(inlineKinds.some(item=>item.text==='here'&&item.link));

 const entityHtml='<p>Use &amp;amp;, &amp;nbsp;, &amp;#123;, &amp;#x41;, and &amp;#X41; literally; R&amp;D stays clean</p>';
 const entityMd=htmlToMarkdown(entityHtml);
 assert.equal(entityMd,'Use \\&amp;, \\&nbsp;, \\&#123;, \\&#x41;, and \\&#X41; literally; R&D stays clean');
 assert.equal(htmlToMarkdown('<p>&#X41;&#x42;</p>'),'AB');
});

test('ignoreImageAlt suppresses <img alt> text when requested',()=>{
 assert.equal(htmlToMarkdown('<img src="https://example.com/pic.png" alt="Screenshot 1">',{ignoreImageAlt:true}),null);
 assert.equal(htmlToMarkdown('<p>Caption</p><img src="https://example.com/pic.png" alt="Screenshot 1">',{ignoreImageAlt:true}),'Caption');
});
