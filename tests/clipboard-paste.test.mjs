import test from 'node:test';
import assert from 'node:assert/strict';
import {TextSelection} from 'prosemirror-state';
import {clipboardPaste,isPasteKeyV,isPlainPasteShortcut,PASTED_TEXT_THRESHOLD} from '../src/clipboard-paste.js';
import {MAX_CLIPBOARD_HTML_NODES} from '../src/html-to-markdown.js';
import {parseComposer,composerState,pasteMarkdown,pastePlainText,isPlainPasteSelection,composerMarkdown} from '../src/markdown-composer.js';

const clipboard=(text,files=[],html='')=>({
 getData:type=>type==='text/html'?html:type==='text/plain'?text:'',
 items:files.map(file=>({kind:'file',getAsFile:()=>file})),
});
const legacyClipboard=(text,files=[])=>({
 getData:()=>text,
 items:files.map(file=>({kind:'file',getAsFile:()=>file})),
});

test('ordinary pastes remain native, including exactly the threshold',()=>{
 for(const text of ['Hi','x'.repeat(PASTED_TEXT_THRESHOLD)]){
  assert.equal(clipboardPaste(legacyClipboard(text)).handled,false);
  assert.equal(clipboardPaste(clipboard(text)).handled,false);
 }
});

test('large Unicode pastes become exact text files and coexist with images',async()=>{
 const text='A report 📋\r\n'.repeat(1000),image=new File(['image'],'image.png',{type:'image/png'});
 const result=clipboardPaste(legacyClipboard(text,[image]));
 assert.equal(result.handled,true);assert.equal(result.text,'');assert.equal(result.files[0],image);
 assert.equal(result.files[1].name,'Pasted text.txt');assert.equal(result.files[1].attachmentSource,'clipboard-text');
 assert.equal(await result.files[1].text(),text);
 const mixed=clipboardPaste(legacyClipboard('Image caption',[image]));assert.equal(mixed.text,'Image caption');assert.equal(mixed.files.length,1);
});

test('Teams rich HTML converts paragraphs, nested lists, emphasis, links, and code into clean Markdown',()=>{
 const html=`<html><body><!--StartFragment--><div>
  <p>Intro paragraph with <strong>bold</strong>, <em>italic</em>, and <code>inline()</code>.</p>
  <ul>
   <li>First bullet<ul><li>Nested bullet</li></ul></li>
   <li>Second bullet with <a href="https://example.com/docs">link</a></li>
  </ul>
  <ol>
   <li>Step one</li>
   <li>Step two</li>
  </ol>
 </div><!--EndFragment--></body></html>`;
 const plain='Intro paragraph with bold, italic, and inline().\nFirst bullet\nNested bullet\nSecond bullet with link\nStep one\nStep two';
 const result=clipboardPaste(clipboard(plain,[],html));
 assert.equal(result.handled,true);
 assert.equal(result.plainText,false);
 assert.equal(result.text,[
  'Intro paragraph with **bold**, *italic*, and `inline()`.',
  '',
  '- First bullet',
  '  - Nested bullet',
  '- Second bullet with [link](https://example.com/docs)',
  '',
  '1. Step one',
  '2. Step two',
 ].join('\n'));

 const doc=parseComposer(result.text);
 assert.deepEqual(doc.content.content.map(n=>n.type.name),['paragraph','bullet_list','ordered_list']);
});

test('Shift+Paste (plainText option) bypasses HTML conversion and preserves raw plain text',()=>{
 const html='<p><strong>Formatted</strong> and <a href="https://example.com">linked</a></p>';
 const plain='**Literal** *plain* - text';
 const result=clipboardPaste(clipboard(plain,[],html),{plainText:true});
 assert.equal(result.handled,false);
 assert.equal(result.plainText,true);
 assert.equal(result.text,plain);

 let state=composerState('');
 const view={get state(){return state;},dispatch(tr){state=state.apply(tr);}};
 pastePlainText(view,result.text);
 assert.equal(state.doc.firstChild.type.name,'paragraph');
 assert.equal(state.doc.textContent,plain);
 assert.equal(composerMarkdown(state.doc),'\\*\\*Literal\\*\\* \\*plain\\* - text');
});

test('unformatted HTML wrapper falls back to text/plain so IDE Markdown copies stay intact',()=>{
 const plain='Use **bold** and `code` directly';
 const html='<div style="color:#222"><span>Use **bold** and `code` directly</span></div>';
 const result=clipboardPaste(clipboard(plain,[],html));
 assert.equal(result.handled,false);
 assert.equal(result.text,plain);
});

test('HTML-only clipboard payload sanitizes scripts and still yields readable Markdown',()=>{
 const html='<script>alert(1)</script><p>Only <b>HTML</b> payload</p>';
 const result=clipboardPaste(clipboard('',[],html));
 assert.equal(result.handled,true);
 assert.equal(result.text,'Only **HTML** payload');
 assert.doesNotMatch(result.text,/alert|script/i);
});

test('image attachments coexist with Teams HTML conversion',()=>{
 const image=new File(['png'],'capture.png',{type:'image/png'});
 const html='<p>See <strong>attached</strong> screenshot</p>';
 const result=clipboardPaste(clipboard('See attached screenshot',[image],html));
 assert.equal(result.handled,true);
 assert.equal(result.files.length,1);
 assert.equal(result.files[0],image);
 assert.equal(result.text,'See **attached** screenshot');
});

test('oversized converted HTML respects PASTED_TEXT_THRESHOLD attachment conversion',async()=>{
 const body=`<p><strong>Long report</strong></p><p>${'word '.repeat(2500)}</p>`;
 const result=clipboardPaste(clipboard('short plain',[],body));
 assert.equal(result.handled,true);
 assert.equal(result.text,'');
 assert.equal(result.files.length,1);
 assert.equal(result.files[0].name,'Pasted text.txt');
 assert.equal(result.files[0].attachmentSource,'clipboard-text');
 assert.ok((await result.files[0].text()).length>PASTED_TEXT_THRESHOLD);
});

test('pasteMarkdown integrates converted Teams HTML cleanly into an active composer state',()=>{
 const html='<!--StartFragment--><blockquote><p>Quoted <em>summary</em></p></blockquote><pre><code class="language-ts">const ok: boolean = true;</code></pre><!--EndFragment-->';
 const pasted=clipboardPaste(clipboard('Quoted summary\nconst ok: boolean = true;',[],html));
 let state=composerState('');
 const view={get state(){return state;},dispatch(tr){state=state.apply(tr);}};
 pasteMarkdown(view,pasted.text);
 assert.deepEqual(state.doc.content.content.map(n=>n.type.name),['blockquote','code_block']);
 assert.equal(composerMarkdown(state.doc),'> Quoted *summary*\n\n```ts\nconst ok: boolean = true;\n```');
});

test('isPlainPasteShortcut and isPasteKeyV only use KeyV fallback for non-ASCII layouts and never hijack Shift+Insert or Dvorak/Workman',()=>{
 assert.equal(isPasteKeyV({key:'v',code:'Period'}),true);
 assert.equal(isPasteKeyV({key:'м',code:'KeyV'}),true);
 assert.equal(isPasteKeyV({key:'М',code:'KeyV'}),true);
 assert.equal(isPasteKeyV({key:'c',code:'KeyV'}),false);
 assert.equal(isPasteKeyV({key:'k',code:'KeyV'}),false);
 assert.equal(isPlainPasteShortcut({ctrlKey:true,shiftKey:true,code:'KeyV',key:'V'}),true);
 assert.equal(isPlainPasteShortcut({metaKey:true,shiftKey:true,code:'KeyV',key:'v'}),true);
 assert.equal(isPlainPasteShortcut({metaKey:true,altKey:true,shiftKey:true,code:'KeyV',key:'√'}),true);
 assert.equal(isPlainPasteShortcut({ctrlKey:true,shiftKey:true,code:'KeyV',key:'М'}),true);
 assert.equal(isPlainPasteShortcut({ctrlKey:true,shiftKey:true,code:'KeyV',key:'c'}),false);
 assert.equal(isPlainPasteShortcut({ctrlKey:true,shiftKey:true,code:'KeyV',key:'k'}),false);
 assert.equal(isPlainPasteShortcut({shiftKey:true,code:'Insert',key:'Insert'}),false);
 assert.equal(isPlainPasteShortcut({ctrlKey:true,shiftKey:false,code:'KeyV',key:'v'}),false);
 assert.equal(isPlainPasteShortcut({ctrlKey:true,altKey:true,shiftKey:true,code:'KeyV',key:'V'}),false);
});

test('ProseMirror internal data-pm-slice clipboard payloads skip HTML conversion and round-trip Markdown text/plain',()=>{
 const plain=[
  '* [x] Checked task',
  '',
  '```ts',
  'const ok = true;',
  '```',
  '',
  '| Metric | Value |',
  '| :---: | ---: |',
  '| Score | 99 |',
 ].join('\n')+'\n';
 const html='<ul data-pm-slice="1 1 []"><li data-task="true"><p>Checked task</p></li></ul><pre><code>const ok = true;</code></pre><table class="a-composer-table"><tbody><tr><th style="text-align:center">Metric</th><th style="text-align:right">Value</th></tr><tr><td style="text-align:center">Score</td><td style="text-align:right">99</td></tr></tbody></table>';
 const result=clipboardPaste(clipboard(plain,[],html));
 assert.equal(result.handled,false);
 assert.equal(result.text,plain);

 let state=composerState('');
 const view={get state(){return state;},dispatch(tr){state=state.apply(tr);}};
 pasteMarkdown(view,result.text);
 assert.equal(composerMarkdown(state.doc),plain);
});

test('truncated >4k-node HTML falls back cleanly to complete text/plain with zero data loss',()=>{
 const items=Array.from({length:MAX_CLIPBOARD_HTML_NODES},(_,i)=>`item-${i}`);
 const html=`<ul>${items.map(item=>`<li>${item}</li>`).join('')}</ul>`;
 const plain=items.join('\n').slice(0,9_000)+'__TAIL_MARKER__';
 const result=clipboardPaste(clipboard(plain,[],html));
 assert.equal(result.handled,false);
 assert.equal(result.text,plain);
 assert.ok(result.text.endsWith('__TAIL_MARKER__'));
});

test('VS Code / IDE syntax-highlighted HTML falls back to plain text without escaping or bolding',()=>{
 const plain='const a_b = "*hello*";\n// comment';
 const html=`<meta charset='utf-8'><div style="color:#d4d4d4;background-color:#1e1e1e;font-family:'Droid Sans Mono','monospace',monospace;font-weight:normal;white-space:pre;"><div><span style="color:#569cd6;font-weight:bold;">const</span> a_b = <span style="color:#ce9178;">"*hello*"</span>;</div><div><span style="color:#6a9955;font-style:italic;">// comment</span></div></div>`;
 const result=clipboardPaste(clipboard(plain,[],html));
 assert.equal(result.handled,false);
 assert.equal(result.text,plain);
});

test('attached image file with empty text/plain does not insert <img alt> text',()=>{
 const image=new File(['png'],'screenshot.png',{type:'image/png'});
 const html='<meta charset="utf-8"><img src="https://example.invalid/screenshot.png" alt="Quarterly chart">';
 const result=clipboardPaste(clipboard('',[image],html));
 assert.equal(result.handled,true);
 assert.equal(result.files.length,1);
 assert.equal(result.files[0],image);
 assert.equal(result.text,'');
});

test('pastePlainText preserves intentional blank lines without collapsing multiple newlines',()=>{
 const plain='Paragraph one\n\n\nParagraph two\n\n\n\nParagraph three';
 let state=composerState('');
 const view={get state(){return state;},dispatch(tr){state=state.apply(tr);}};
 pastePlainText(view,plain);
 assert.equal(state.doc.textContent,plain);
 assert.equal(composerMarkdown(state.doc),plain);
});

test('isPlainPasteSelection detects code blocks and table cells so rich HTML stays plain text',()=>{
 let codeState=composerState('```js\nconst x = 1;\n```');
 codeState=codeState.apply(codeState.tr.setSelection(TextSelection.create(codeState.doc,10)));
 assert.equal(isPlainPasteSelection(codeState),true);

 const html='<p><strong>bold_var</strong> = <code>foo</code></p>';
 const plain='bold_var = foo';
 const pasted=clipboardPaste(clipboard(plain,[],html),{plainText:isPlainPasteSelection(codeState)});
 const codeView={get state(){return codeState;},dispatch(tr){codeState=codeState.apply(tr);}};
 pastePlainText(codeView,pasted.text);
 assert.ok(!composerMarkdown(codeState.doc).includes('**'));
 assert.ok(!composerMarkdown(codeState.doc).includes('\\_'));
 assert.ok(composerMarkdown(codeState.doc).includes('bold_var = foo'));

 let tableState=composerState('| A | B |\n| --- | --- |\n| one | two |');
 let cellPos=null;
 tableState.doc.descendants((node,pos)=>{if(cellPos===null&&node.type.name==='table_cell'&&!node.attrs.header)cellPos=pos+1;});
 assert.notEqual(cellPos,null);
 tableState=tableState.apply(tableState.tr.setSelection(TextSelection.create(tableState.doc,cellPos)));
 assert.equal(isPlainPasteSelection(tableState),true);

 let paraState=composerState('Normal paragraph');
 paraState=paraState.apply(paraState.tr.setSelection(TextSelection.create(paraState.doc,5)));
 assert.equal(isPlainPasteSelection(paraState),false);
});
