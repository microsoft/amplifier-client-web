import {test} from 'node:test';
import assert from 'node:assert/strict';
import {composerSchema,composerState,composerMarkdown,parseComposer,composerNewline,composerClipboard,composerEnter,composerDocument,composerSendDocument,insertQuote,changeQuote,toggleComposerMark,emptyComposerCode,composerFormat,composerListState,indentComposerList,outdentComposerList,toggleComposerTask} from '../src/markdown-composer.js';
import {undo,redo,closeHistory} from 'prosemirror-history';
import {undoInputRule} from 'prosemirror-inputrules';
import {sinkListItem} from 'prosemirror-schema-list';
import {Node} from 'prosemirror-model';
import {MarkdownSerializer} from 'prosemirror-markdown';
test('ordinary drafts do not serialize discarded structured checkpoints',t=>{
 const docs=['', 'A **small** draft', Array.from({length:300},(_,i)=>`Paragraph ${i}: **keep** this text.`).join('\n\n')].map(parseComposer);
 const json=t.mock.method(Node.prototype,'toJSON'),markdown=t.mock.method(MarkdownSerializer.prototype,'serialize');
 for(const doc of docs){
  assert.equal(composerDocument(doc),null);
  assert.equal(composerSendDocument(doc),null);
 }
 assert.equal(json.mock.callCount(),0);
 assert.equal(markdown.mock.callCount(),0);
});
test('round-trippable commentary drops its checkpoint without serializing discarded nodes',t=>{
 const doc=parseComposer('Keep **this**\n\nAnd this paragraph.');
 const json=t.mock.method(Node.prototype,'toJSON');
 assert.equal(composerDocument(doc,true),null);
 assert.equal(json.mock.callCount(),0);
});
function editor(){const view={state:composerState(''),composing:false,endOfTextblock(dir){const {$from}=view.state.selection;return dir==='backward'?$from.parentOffset===0:$from.parentOffset===$from.parent.content.size;}};view.dispatch=tr=>{view.state=view.state.apply(tr)};return view;}
function type(view,text){for(const char of text){const {from,to}=view.state.selection;const handled=view.state.plugins.some(plugin=>plugin.props.handleTextInput?.(view,from,to,char,()=>view.state.tr.insertText(char)));if(!handled)view.dispatch(view.state.tr.insertText(char));}}
test('closing Markdown marks format immediately and stop the mark at the cursor',()=>{
 const view=editor();type(view,'**bold** _emphasis_ `code` plain');
 assert.equal(composerMarkdown(view.state.doc),'**bold** *emphasis* `code` plain');
 assert.equal(view.state.doc.textContent,'bold emphasis code plain');
 assert.deepEqual(view.state.doc.firstChild.lastChild.marks,[]);
});
test('headings and ordered/unordered lists use Markdown and continue through newline',()=>{
 for(const [prefix,node] of [['# ','heading'],['* ','bullet_list'],['1. ','ordered_list']]){
  const view=editor();type(view,prefix+'First');assert.equal(view.state.doc.firstChild.type.name,node);
  composerNewline(view.state,view.dispatch);type(view,'Second');
  if(node.endsWith('list'))assert.equal(view.state.doc.firstChild.childCount,2);
  assert.match(composerMarkdown(view.state.doc),/Second/);
 }
});
test('typing sequential ordered/bullet/task markers after list newline stays flat without doubling or nesting',()=>{
 // Exact reported sequence: "1. Live" -> Shift-Enter -> "2. Contextual" -> Shift-Enter -> "3. Third"
 const ordered=editor();
 type(ordered,'1. Live');
 composerEnter(ordered,{continueWriting:true});
 type(ordered,'2. Contextual');
 composerEnter(ordered,{continueWriting:true});
 type(ordered,'3. Third');
 assert.equal(composerMarkdown(ordered.state.doc),'1. Live\n2. Contextual\n3. Third');
 assert.equal(ordered.state.doc.firstChild.type.name,'ordered_list');
 assert.equal(ordered.state.doc.firstChild.childCount,3);
 for(let i=0;i<3;i++){
  const item=ordered.state.doc.firstChild.child(i);
  assert.equal(item.childCount,1);
  assert.equal(item.firstChild.type.name,'paragraph');
 }
 // Custom start order follows order + index.
 const custom=editor();
 type(custom,'5. Alpha');
 composerEnter(custom,{continueWriting:true});
 type(custom,'6. Beta');
 composerEnter(custom,{continueWriting:true});
 type(custom,'7. Gamma');
 assert.equal(composerMarkdown(custom.state.doc),'5. Alpha\n6. Beta\n7. Gamma');
 assert.equal(custom.state.doc.firstChild.attrs.order,5);
 assert.equal(custom.state.doc.firstChild.childCount,3);
 // Bullet lists and task lists also stay flat when retyping their markers.
 const bullet=editor();
 type(bullet,'- One');
 composerEnter(bullet,{continueWriting:true});
 type(bullet,'- Two');
 composerEnter(bullet,{continueWriting:true});
 type(bullet,'* Three');
 assert.equal(composerMarkdown(bullet.state.doc),'* One\n* Two\n* Three');
 assert.equal(bullet.state.doc.firstChild.childCount,3);
 const tasks=editor();
 type(tasks,'- [ ] One');
 composerEnter(tasks,{continueWriting:true});
 type(tasks,'- [ ] Two');
 composerEnter(tasks,{continueWriting:true});
 type(tasks,'- [x] Three');
 assert.equal(composerMarkdown(tasks.state.doc),'* [ ] One\n* [ ] Two\n* [x] Three');
 assert.equal(tasks.state.doc.firstChild.childCount,3);
});
test('non-matching list prefixes at item start remain literal, absorbed markers are undoable, and intentional nesting still works',()=>{
 // Non-matching numbers (including lazy "1. " and leading-zero "02. ") and cross-list prefixes never wrap into a nested first-child list.
 const nonMatching=editor();
 type(nonMatching,'1. Live');
 composerEnter(nonMatching,{continueWriting:true});
 type(nonMatching,'2026. Year');
 composerEnter(nonMatching,{continueWriting:true});
 type(nonMatching,'1. Lazy');
 composerEnter(nonMatching,{continueWriting:true});
 type(nonMatching,'04. Zero');
 composerEnter(nonMatching,{continueWriting:true});
 type(nonMatching,'- Literal dash');
 assert.equal(nonMatching.state.doc.firstChild.childCount,5);
 for(const [idx,expected] of [[1,'2026. Year'],[2,'1. Lazy'],[3,'04. Zero'],[4,'- Literal dash']]){
  assert.equal(nonMatching.state.doc.firstChild.child(idx).firstChild.type.name,'paragraph');
  assert.equal(nonMatching.state.doc.firstChild.child(idx).textContent,expected);
 }
 // Inserting a matching marker at the start of an item with existing text absorbs it without nesting.
 const beforeText=editor();
 type(beforeText,'1. LiveContextual');
 beforeText.dispatch(beforeText.state.tr.setSelection(TextSelection.create(beforeText.state.doc,7)));
 composerEnter(beforeText,{continueWriting:true});
 type(beforeText,'2. ');
 assert.equal(composerMarkdown(beforeText.state.doc),'1. Live\n2. Contextual');
 assert.equal(beforeText.state.doc.firstChild.child(1).firstChild.type.name,'paragraph');
 // Leading-space bullet prefix inside an item does not double-nest either.
 const spaced=editor();
 type(spaced,'- One');
 composerEnter(spaced,{continueWriting:true});
 type(spaced,'  - Indented');
 assert.equal(spaced.state.doc.firstChild.childCount,2);
 assert.equal(spaced.state.doc.firstChild.child(1).firstChild.type.name,'paragraph');
 assert.equal(spaced.state.doc.firstChild.child(1).textContent,'  - Indented');
 // Backspace (undoInputRule) immediately after an absorbed marker restores it literally,
 // and history undo/redo cleanly round-trips the absorbed marker.
 const undoable=editor();
 type(undoable,'1. Live');
 composerEnter(undoable,{continueWriting:true});
 type(undoable,'2. ');
 assert.equal(undoable.state.doc.firstChild.child(1).firstChild.type.name,'paragraph');
 assert.equal(undoable.state.doc.firstChild.child(1).textContent,'');
 assert.equal(undoInputRule(undoable.state,undoable.dispatch),true);
 assert.equal(undoable.state.doc.firstChild.child(1).textContent,'2. ');
 assert.equal(undoable.state.doc.firstChild.child(1).firstChild.type.name,'paragraph');
 // Composition-committed marker (already in text, empty handleTextInput suffix) also absorbs flat.
 const composed=editor();
 type(composed,'1. Live');
 composerEnter(composed,{continueWriting:true});
 composed.dispatch(closeHistory(composed.state.tr));
 composed.dispatch(composed.state.tr.insertText('2. '));
 composed.dispatch(closeHistory(composed.state.tr));
 const {from:compPos}=composed.state.selection;
 assert.equal(composed.state.plugins.some(plugin=>plugin.props.handleTextInput?.(composed,compPos,compPos,'')),true);
 assert.equal(composed.state.doc.firstChild.child(1).firstChild.type.name,'paragraph');
 assert.equal(composed.state.doc.firstChild.child(1).textContent,'');
 assert.equal(undo(composed.state,composed.dispatch),true);
 assert.equal(composed.state.doc.firstChild.child(1).textContent,'2. ');
 assert.equal(redo(composed.state,composed.dispatch),true);
 assert.equal(composed.state.doc.firstChild.child(1).textContent,'');
 // Tab-sunk nested list still works and absorbs a redundant nested marker ("1. ").
 const nested=editor();
 type(nested,'1. Outer');
 composerEnter(nested,{continueWriting:true});
 assert.equal(sinkListItem(composerSchema.nodes.list_item)(nested.state,nested.dispatch),true);
 type(nested,'1. Inner');
 composerEnter(nested,{continueWriting:true});
 type(nested,'2. Inner two');
 const outer=nested.state.doc.firstChild.firstChild;
 assert.equal(outer.childCount,2);
 assert.equal(outer.child(0).textContent,'Outer');
 assert.equal(outer.child(1).type.name,'ordered_list');
 assert.equal(outer.child(1).childCount,2);
 assert.equal(outer.child(1).child(0).textContent,'Inner');
 assert.equal(outer.child(1).child(1).textContent,'Inner two');
 assert.equal(composerMarkdown(nested.state.doc),'1. Outer\n   1. Inner\n\n   2. Inner two');
 // A second paragraph inside a list item can still wrap into a nested list.
 const secondPara={state:composerState('1. Outer\n\n   Second'),composing:false};
 secondPara.dispatch=tr=>{secondPara.state=secondPara.state.apply(tr);};
 const secondStart=secondPara.state.doc.firstChild.firstChild.firstChild.nodeSize+3;
 secondPara.dispatch(secondPara.state.tr.setSelection(TextSelection.create(secondPara.state.doc,secondStart)));
 type(secondPara,'- ');
 const outerItem=secondPara.state.doc.firstChild.firstChild;
 assert.equal(outerItem.childCount,2);
 assert.equal(outerItem.child(0).type.name,'paragraph');
 assert.equal(outerItem.child(1).type.name,'bullet_list');
 assert.equal(outerItem.child(1).textContent,'Second');
});
test('code remains literal and saved Markdown parses back to equivalent content',()=>{
 const value='## Header\n\n* One\n* Two\n\n```js\nconst raw = "**not bold**";\n```';
 const doc=parseComposer(value);assert.ok(parseComposer(composerMarkdown(doc)).eq(doc));
 const view=editor();type(view,'```js ');type(view,'**literal**');
 assert.equal(view.state.doc.firstChild.type.name,'code_block');assert.equal(view.state.doc.textContent,'**literal**');
});
test('image references stay textual and do not create an image element',()=>{
 const doc=parseComposer('![diagram](https://example.test/image.png)');
 const image=doc.firstChild.firstChild;assert.equal(image.type.name,'image');
 assert.equal(image.type.spec.toDOM(image)[0],'span');
 assert.equal(composerMarkdown(doc),'![diagram](https://example.test/image.png)');
});

test('copying rich text keeps Markdown marks for plain-text paste',()=>{
 const doc=parseComposer('Keep **this** and *that*.');
 assert.equal(composerClipboard(doc.slice(6,10)),'**this**');
});

import {EditorState,TextSelection,AllSelection} from 'prosemirror-state';
import {formatComposerBlock,setComposerLink} from '../src/markdown-composer.js';
test('raw and labeled links survive paste, typing and Markdown round trips',()=>{
 for(const text of ['https://example.com/path?q=1','[Example](https://example.com/path)']){
  const doc=parseComposer(text);assert.equal(doc.firstChild.firstChild.marks[0].type.name,'link');
  assert.ok(parseComposer(composerMarkdown(doc)).eq(doc));
  const view=editor();type(view,text+' ');assert.ok(view.state.doc.firstChild.firstChild.marks.some(m=>m.type.name==='link'));
 }
 for(const text of ['[bad](javascript:alert)','[bad](data:text/html,bad)'])assert.equal(parseComposer(text).firstChild.firstChild.marks.length,0);
});
test('block formatting converts only selected list items and preserves inline marks',()=>{
 const view={state:composerState('- **one**\n- two\n- three'),focus(){}};view.dispatch=tr=>{view.state=view.state.apply(tr)};
 let pos;view.state.doc.descendants((node,p)=>{if(node.isText&&node.text==='two')pos=p});
 view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc,pos,pos+3)));
 formatComposerBlock(view,'h2');
 assert.match(composerMarkdown(view.state.doc),/## two/);assert.match(composerMarkdown(view.state.doc),/\*\*one\*\*/);
 assert.equal(view.state.doc.lastChild.type.name,'bullet_list');
 formatComposerBlock(view,'ordered_list');assert.match(composerMarkdown(view.state.doc),/1\. two/);
 formatComposerBlock(view,'text');assert.equal(view.state.selection.$from.parent.type.name,'paragraph');
});
test('link edits are undoable, preserve labels and reject unsafe schemes',()=>{
 const view={state:composerState('label'),focus(){}};view.dispatch=tr=>{view.state=view.state.apply(tr)};
 view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc,1,6)));
 assert.equal(setComposerLink(view,'javascript:alert(1)'),false);
 assert.equal(setComposerLink(view,'https://example.com'),true);assert.equal(composerMarkdown(view.state.doc),'[label](https://example.com)');
 assert.equal(setComposerLink(view,''),true);assert.equal(composerMarkdown(view.state.doc),'label');
});

test('select all converts list types without nesting',()=>{
 const view={state:composerState('1. **one**'),focus(){}};view.dispatch=tr=>{view.state=view.state.apply(tr)};view.dispatch(view.state.tr.setSelection(new AllSelection(view.state.doc)));
 formatComposerBlock(view,'bullet_list');assert.equal(view.state.doc.firstChild.firstChild.firstChild.type.name,'paragraph');assert.equal(view.state.doc.textContent,'one');
});

test('Enter opens bare/language/tilde fences and preserves indentation without sending',()=>{
 for(const opener of ['```','```js','```c++','~~~python']){
  const view=editor();type(view,opener);
  assert.equal(view.state.doc.firstChild.type.name,'paragraph');
  assert.equal(composerEnter(view),true);
  assert.equal(view.state.doc.firstChild.type.name,'code_block');
  assert.equal(view.state.doc.firstChild.attrs.params,opener.slice(3));
  type(view,'  **literal**');assert.equal(composerEnter(view),true);type(view,'next');
  assert.equal(view.state.doc.textContent,'  **literal**\n  next');
  assert.equal(view.state.doc.firstChild.firstChild.marks.length,0);
  assert.equal(composerEnter(view,{exit:true}),true);
  assert.equal(view.state.selection.$from.parent.type.name,'paragraph');
  type(view,'outside');assert.equal(composerEnter(view),false,'normal Enter remains Send outside code');
 }
});
test('fence conversion is undoable, literal backticks and IME do not trigger it',()=>{
 const view=editor();type(view,'```js');
 composerEnter(view);assert.ok(undo(view.state,view.dispatch));
 assert.equal(view.state.doc.firstChild.type.name,'paragraph');assert.equal(view.state.doc.textContent,'```js');
 assert.ok(redo(view.state,view.dispatch));assert.equal(view.state.doc.firstChild.type.name,'code_block');
 assert.ok(emptyComposerCode(view.state,view.dispatch));assert.equal(view.state.doc.firstChild.type.name,'paragraph');
 assert.ok(undo(view.state,view.dispatch));assert.equal(view.state.doc.firstChild.type.name,'code_block');
 for(const value of ['literal ```','\\```','`inline`','```bad`info']){
  const literal=editor();type(literal,value);assert.equal(composerEnter(literal),false,value);
 }
 const ime=editor();type(ime,'```');ime.composing=true;assert.equal(composerEnter(ime),false);
});

const gfmCases=[
 ['paragraphs and soft/hard breaks','First\nsecond  \nthird\n\nlast','paragraph'],
 ['ATX headings','# One\n\n###### Six','heading'],
 ['setext headings','Title\n=====','heading'],
 ['emphasis and strong','*one* **two** _three_ __four__','paragraph'],
 ['strikethrough','~~removed~~','paragraph'],
 ['multi-backtick inline code','`` a ` b ``','paragraph'],
 ['fenced language and indented code','~~~js extra\n  const x = 1;\n~~~\n\n    indented','code_block'],
 ['nested blockquote','> Outer\n>\n> > Inner','blockquote'],
 ['nested lists','1. One\n   - nested\n     - deep\n2. Two','ordered_list'],
 ['nested task lists','- [x] Done\n  - [ ] Nested\n- [ ] Next','bullet_list'],
 ['table alignment and inline formatting','| Left | Right |\n| :--- | ---: |\n| **bold** | `code` |','table'],
 ['escaped pipes in tables','| A | B |\n| --- | --- |\n| a\\|b | `c\\|d` |','table'],
 ['autolinks','www.example.com and person@example.com and <https://example.com/a>','paragraph'],
 ['links with title','[label](https://example.com "title")','paragraph'],
 ['images with literal formatted alt','![**alt**](https://example.com/image.png "image")','paragraph'],
 ['entities and escapes','&copy; &amp; \\*literal\\* \\[text\\]','paragraph'],
 ['thematic breaks','---\n\n***','horizontal_rule'],
];
for(const [name,input,kind] of gfmCases)test('GFM coverage: '+name,()=>{
 const doc=parseComposer(input);assert.equal(doc.firstChild.type.name,kind,'must be rich, not an unobserved fallback');
 assert.ok(parseComposer(composerMarkdown(doc)).eq(doc),'semantic roundtrip');
});
test('GFM structures retain task state, strike marks, alignment and table text',()=>{
 const tasks=parseComposer('- [x] Done\n- [ ] Next').firstChild;
 assert.equal(tasks.child(0).attrs.checked,true);assert.equal(tasks.child(1).attrs.checked,false);
 assert.equal(parseComposer('~~removed~~').firstChild.firstChild.marks[0].type.name,'strike');
 const table=parseComposer('| a | b |\n| :--- | ---: |\n| 1 | 2 |').firstChild;
 assert.equal(table.firstChild.child(0).attrs.align,'left');assert.equal(table.firstChild.child(1).attrs.align,'right');
 assert.equal(table.child(1).textContent,'12');
 assert.equal(parseComposer('- \\[x] literal').firstChild.firstChild.attrs.checked,null);
});
test('table continuation exits without splitting cells or losing later columns',()=>{
 const view={state:composerState('| A | B |\n| --- | --- |\n| left | right |')};view.dispatch=tr=>view.state=view.state.apply(tr);
 let pos;view.state.doc.descendants((node,p)=>{if(node.isText&&node.text==='left')pos=p+2;});
 view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc,pos)));
 const table=view.state.doc.firstChild;
 composerEnter(view,{continueWriting:true});
 assert.ok(view.state.doc.firstChild.eq(table));assert.equal(view.state.selection.$from.parent.type.name,'paragraph');
 assert.ok(parseComposer(composerMarkdown(view.state.doc)).firstChild.eq(table));
});
test('fences inside tasks retain a leading task paragraph and valid Markdown',()=>{
 for(const boundary of ['enter','space']){
  const view=editor();type(view,'- [ ] ```js');
  if(boundary==='space')type(view,' ');else composerEnter(view);
  type(view,'code');
  const item=view.state.doc.firstChild.firstChild;
  assert.equal(item.attrs.checked,false);assert.equal(item.child(0).type.name,'paragraph');
  assert.equal(item.child(1).type.name,'code_block');
  assert.ok(parseComposer(composerMarkdown(view.state.doc)).eq(view.state.doc));
 }
 assert.equal(parseComposer('Use `<div>` and `$x$` here').firstChild.type.name,'paragraph');
});
test('typed tasks continue unchecked; strike and selected commands are undoable',()=>{
 const view=editor();view.focus=()=>{};type(view,'- [x] Done');
 assert.equal(view.state.doc.firstChild.firstChild.attrs.checked,true);
 composerNewline(view.state,view.dispatch);type(view,'Next');
 assert.equal(view.state.doc.firstChild.child(1).attrs.checked,false);
 const strike=editor();type(strike,'~~gone~~');assert.equal(strike.state.doc.firstChild.firstChild.marks[0].type.name,'strike');
 const selected={state:composerState('selected'),focus(){}};selected.dispatch=tr=>selected.state=selected.state.apply(tr);
 selected.dispatch(selected.state.tr.setSelection(TextSelection.create(selected.state.doc,1,9)));
 toggleComposerMark(selected,'code');assert.equal(composerMarkdown(selected.state.doc),'`selected`');
 assert.ok(undo(selected.state,selected.dispatch));assert.equal(composerMarkdown(selected.state.doc),'selected');
 for(const kind of ['code_block','blockquote','task_list']){
  const before=selected.state.doc;formatComposerBlock(selected,kind);
  assert.notDeepEqual(selected.state.doc.toJSON(),before.toJSON());
  assert.ok(undo(selected.state,selected.dispatch));assert.ok(selected.state.doc.eq(before),'one Undo reverses '+kind);
 }
});

const rawCases=[
 ['reference links and image definitions','Before [label][id] ![alt][id]\n\n[id]: https://example.com "Title"\n\nAfter'],
 ['footnotes','Before[^note]\n\n[^note]: footnote\n    continued\n\nAfter'],
 ['alerts','> [!NOTE]\n> Keep this **alert**\n\nAfter'],
 ['math','Before $x_1$ and $$y$$\n\nAfter'],
 ['raw HTML','<details>\n<summary>Literal</summary>\n<script>alert(1)</script>\n</details>'],
 ['CRLF and Unicode','Before\r\n\r\n[^n]: café e\u0301 東京\t\r\n\r\nAfter\r\n'],
];
for(const [name,input] of rawCases)test('lossless source: '+name,()=>{
 const view={state:composerState(input)};view.dispatch=tr=>view.state=view.state.apply(tr);
 assert.equal(view.state.doc.firstChild.type.name,'markdown_source');
 assert.equal(composerMarkdown(view.state.doc),input);
 view.dispatch(view.state.tr.insertText('Changed ',1));
 const expected='Changed '+input;
 for(let cycle=0;cycle<2;cycle++){
  view.state=composerState(composerMarkdown(view.state.doc),composerDocument(view.state.doc));
  assert.equal(composerMarkdown(view.state.doc),expected);
 }
 assert.equal(view.state.doc.firstChild.type.spec.toDOM(view.state.doc.firstChild)[0],'pre');
});
// Custom schemes are outside the rich-link checkpoint policy. Preserve the
// whole reference plus excerpt as source; do not look only for a blockquote node.
const canvasQuoteLabel='Résumé 東京';
const canvasQuoteUri='amplifier-canvas://artifact/canvas-copy-source?session=synthetic-canvas-source&version=17';
const canvasQuoteExcerpt='Café e\u0301 — 東京\nSecond line: 𐐷 remains verbatim.';
const canvasQuoteBlock=canvasQuoteExcerpt.split('\n').map(line=>'> '+line).join('\n');
const canvasQuoteSource=`[${canvasQuoteLabel}](${canvasQuoteUri})\n\n${canvasQuoteBlock}`;
function assertExactCanvasQuoteSource(doc){
 assert.deepEqual(doc.toJSON(),{type:'doc',content:[{type:'markdown_source',content:[{type:'text',text:canvasQuoteSource}]}]});
 assert.equal(composerMarkdown(doc),canvasQuoteSource);
}
test('versioned canvas reference and Unicode excerpt remain exact source through two checkpoint reloads',()=>{
 assertExactCanvasQuoteSource(parseComposer(canvasQuoteSource));
 let state=composerState(canvasQuoteSource);
 assertExactCanvasQuoteSource(state.doc);
 for(let cycle=0;cycle<2;cycle++){
  const checkpoint=JSON.parse(JSON.stringify(composerDocument(state.doc)));
  assert.deepEqual(checkpoint,{version:1,segments:[{type:'text',text:canvasQuoteSource,content:state.doc.firstChild.toJSON()}]});
  state=composerState(composerMarkdown(state.doc),checkpoint);
  assertExactCanvasQuoteSource(state.doc);
  assertExactCanvasQuoteSource(parseComposer(composerMarkdown(state.doc)));
 }
});
const httpsQuoteUri='https://example.test/artifact/canvas-copy-source?session=synthetic-canvas-source&version=17';
for(const [name,source,href] of [
 ['HTTPS reference and Unicode excerpt remain rich through two checkpoint reloads',`[${canvasQuoteLabel}](${httpsQuoteUri})\n\n${canvasQuoteBlock}`,httpsQuoteUri],
 ['plain Unicode blockquote remains rich through two checkpoint reloads',canvasQuoteBlock,null],
])test(name,()=>{
 const initial=parseComposer(source);
 let state=composerState(source);
 for(let cycle=0;cycle<=2;cycle++){
  const doc=state.doc;
  assert.ok(doc.eq(initial),'reload preserves the complete rich document');
  assert.equal(doc.childCount,href?2:1);
  if(href){
   const paragraph=doc.firstChild;
   assert.equal(paragraph.type.name,'paragraph');
   assert.equal(paragraph.childCount,1);
   assert.equal(paragraph.textContent,canvasQuoteLabel);
   assert.deepEqual(JSON.parse(JSON.stringify(paragraph.firstChild.marks.map(mark=>mark.toJSON()))),[{type:'link',attrs:{href,title:null}}]);
  }
  const quote=doc.lastChild;
  assert.equal(quote.type.name,'blockquote');
  assert.equal(quote.childCount,1);
  assert.equal(quote.firstChild.type.name,'paragraph');
  assert.equal(quote.textContent,canvasQuoteExcerpt);
  assert.equal(composerMarkdown(doc),source);
  if(cycle<2){
   const checkpoint=composerDocument(doc);
   assert.equal(checkpoint,null,'lossless rich Markdown needs no source checkpoint');
   state=composerState(composerMarkdown(doc),checkpoint);
  }
 }
});
test('exact canvas source oracle rejects missing URI, changed session/version and truncated or normalized excerpt',()=>{
 assertExactCanvasQuoteSource(parseComposer(canvasQuoteSource));
 for(const corrupted of [
  canvasQuoteBlock,
  canvasQuoteSource.replace('session=synthetic-canvas-source','session=another-session'),
  canvasQuoteSource.replace('version=17','version=1'),
  canvasQuoteSource.slice(0,-1),
  canvasQuoteSource.normalize('NFC'),
 ]){
  assert.notEqual(corrupted,canvasQuoteSource,'negative control must change the fixture');
  assert.throws(()=>assertExactCanvasQuoteSource(parseComposer(corrupted)),{code:'ERR_ASSERTION'});
 }
});
test('website notation remains source, with no account lookup or executable image',()=>{
 const source='@someone #123 :smile: https://example.com/issues/1';
 assert.equal(parseComposer(source).textContent,source);
 for(const text of ['[bad](javascript:alert)','[bad](data:text/html,bad)','[bad](vbscript:bad)']){
  const doc=parseComposer(text);let links=0;doc.descendants(node=>{links+=node.marks.filter(m=>m.type.name==='link').length});assert.equal(links,0);
 }
});
test('GFM commentary uses existing text-only wire segments around immutable quotes',()=>{
 const view={state:composerState('~~Before~~\n\n- [x] Task'),composing:false};view.dispatch=tr=>view.state=view.state.apply(tr);
 const quote={id:'source',sessionId:'synthetic',messageId:'source',speaker:'Amplifier',origin:'assistant',role:'assistant',excerpt:'verbatim',spans:[{start:0,end:8}],sourceDigest:'a'.repeat(64)};
 insertQuote(view,quote,{doc:view.state.doc,pos:view.state.doc.content.size});
 const document=composerSendDocument(view.state.doc),quoted=document.segments.find(part=>part.type==='quote');
 assert.deepEqual(quoted.quote,quote);
 assert.equal(document.segments[0].content,undefined);assert.equal(document.segments[1].content,undefined);
 for(let cycle=0;cycle<2;cycle++){
  view.state=composerState(composerMarkdown(view.state.doc),composerDocument(view.state.doc));
  assert.deepEqual(composerSendDocument(view.state.doc),document);
 }
 changeQuote(view,quoted.instanceId,0);assert.equal(composerMarkdown(view.state.doc).includes('verbatim'),false);
 assert.match(composerMarkdown(view.state.doc),/~~Before~~/);assert.match(composerMarkdown(view.state.doc),/\[x\] Task/);
});

// These two are required acceptance controls, not optional skips. They expose
// the remaining draft-checkpoint contract dependency until it is resolved.
test('source-mode checkpoint retains Enter semantics after two reloads',()=>{
 const view={state:composerState('hello'),focus(){}};view.dispatch=tr=>view.state=view.state.apply(tr);
 view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc,1,6)));
 formatComposerBlock(view,'markdown_source');
 for(let cycle=0;cycle<2;cycle++){
  view.state=composerState(composerMarkdown(view.state.doc),composerDocument(view.state.doc));
  assert.equal(view.state.doc.firstChild.type.name,'markdown_source','explicit source mode must survive reload');
  assert.equal(composerEnter(view),true,'Enter must still not send');
 }
});
test('quoted struck commentary retains exact split whitespace through reload',()=>{
 const view={state:composerState('~~Before~~ after'),composing:false};view.dispatch=tr=>view.state=view.state.apply(tr);
 const quote={id:'source',sessionId:'synthetic',messageId:'source',speaker:'Amplifier',origin:'assistant',role:'assistant',excerpt:'verbatim',spans:[{start:0,end:8}],sourceDigest:'a'.repeat(64)};
 insertQuote(view,quote,{doc:view.state.doc,pos:8});
 const before=view.state.doc,document=composerDocument(before);
 view.state=composerState(composerMarkdown(before),document);
 assert.ok(view.state.doc.eq(before),'split commentary whitespace and marks must not be discarded');
});

test('1) ordered-list input rule creates flat lists, bounds digits, escapes literal markers, and supports undo',()=>{
 const ordered=editor();
 type(ordered,'1) Live');
 composerEnter(ordered,{continueWriting:true});
 type(ordered,'2) Contextual');
 composerEnter(ordered,{continueWriting:true});
 type(ordered,'3) Third');
 assert.equal(composerMarkdown(ordered.state.doc),'1. Live\n2. Contextual\n3. Third');
 assert.equal(ordered.state.doc.firstChild.type.name,'ordered_list');
 assert.equal(ordered.state.doc.firstChild.childCount,3);
 for(let i=0;i<3;i++)assert.equal(ordered.state.doc.firstChild.child(i).firstChild.type.name,'paragraph');

 const custom=editor();
 type(custom,'5) Alpha');
 composerEnter(custom,{continueWriting:true});
 type(custom,'6) Beta');
 assert.equal(composerMarkdown(custom.state.doc),'5. Alpha\n6. Beta');
 assert.equal(custom.state.doc.firstChild.attrs.order,5);

 // Non-matching prefix stays literal AND round-trips without turning into a nested list.
 const nonMatching=editor();
 type(nonMatching,'1) Live');
 composerEnter(nonMatching,{continueWriting:true});
 type(nonMatching,'2026) Year');
 assert.equal(nonMatching.state.doc.firstChild.child(1).textContent,'2026) Year');
 assert.equal(nonMatching.state.doc.firstChild.child(1).firstChild.type.name,'paragraph');
 const nonMatchingMd=composerMarkdown(nonMatching.state.doc);
 assert.equal(nonMatchingMd,'1. Live\n2. 2026\\) Year');
 assert.ok(parseComposer(nonMatchingMd).eq(nonMatching.state.doc),'non-matching ) prefix must round-trip literally');

 // Undoing an absorbed 2) marker restores literal text AND round-trips without nesting.
 const undoable=editor();
 type(undoable,'1) Live');
 composerEnter(undoable,{continueWriting:true});
 type(undoable,'2) ');
 assert.equal(undoable.state.doc.firstChild.child(1).textContent,'');
 assert.equal(undoInputRule(undoable.state,undoable.dispatch),true);
 type(undoable,'Hello');
 assert.equal(undoable.state.doc.firstChild.child(1).textContent,'2) Hello');
 const undoableMd=composerMarkdown(undoable.state.doc);
 assert.equal(undoableMd,'1. Live\n2. 2\\) Hello');
 assert.ok(parseComposer(undoableMd).eq(undoable.state.doc),'restored ) marker inside list item must round-trip literally');

 // Undoing top-level 1) restores literal text AND round-trips as a paragraph, not a list.
 const topUndo=editor();
 type(topUndo,'1) ');
 assert.equal(undoInputRule(topUndo.state,topUndo.dispatch),true);
 type(topUndo,'literal');
 const topMd=composerMarkdown(topUndo.state.doc);
 assert.equal(topMd,'1\\) literal');
 const topReparsed=parseComposer(topMd);
 assert.equal(topReparsed.firstChild.type.name,'paragraph');
 assert.ok(topReparsed.eq(topUndo.state.doc));

 // CommonMark bounds ordered-list markers to 1-9 digits; longer numbers remain literal without float corruption.
 const nine=editor();
 type(nine,'123456789) Nine');
 assert.equal(nine.state.doc.firstChild.type.name,'ordered_list');
 assert.equal(nine.state.doc.firstChild.attrs.order,123456789);
 const ten=editor();
 type(ten,'1234567890) Ten');
 assert.equal(ten.state.doc.firstChild.type.name,'paragraph');
 assert.equal(composerMarkdown(ten.state.doc),'1234567890) Ten');
 const huge=editor();
 type(huge,'9007199254740993) Big');
 assert.equal(huge.state.doc.firstChild.type.name,'paragraph');
 assert.equal(composerMarkdown(huge.state.doc),'9007199254740993) Big');
 assert.ok(parseComposer(composerMarkdown(huge.state.doc)).eq(huge.state.doc));

 const parsed=parseComposer('1) First\n2) Second');
 assert.equal(parsed.firstChild.type.name,'ordered_list');
 assert.equal(parsed.firstChild.childCount,2);
});

test('list state, indent/outdent/task commands, and Mod-]/Mod-[ keymap behave accurately',()=>{
 const isMac=typeof navigator!=='undefined'&&/Mac|iP(hone|[oa]d)/.test(navigator.platform);
 const pressMod=(target,key)=>target.state.plugins.some(plugin=>plugin.props.handleKeyDown?.(target,{key,ctrlKey:!isMac,metaKey:isMac,shiftKey:false,altKey:false,preventDefault(){}}));

 const view={state:composerState('plain paragraph'),composing:false,focus(){}};
 view.dispatch=tr=>{view.state=view.state.apply(tr)};
 assert.deepEqual(composerListState(view.state),{inList:false,canIndent:false,canOutdent:false,isTask:false,checked:false});
 assert.deepEqual(composerFormat(view.state).list,{inList:false,canIndent:false,canOutdent:false,isTask:false,checked:false});
 assert.equal(indentComposerList(view),false);
 assert.equal(outdentComposerList(view),false);
 assert.equal(toggleComposerTask(view),false);

 // Mod-] and Mod-[ outside a list return false so browser navigation is not consumed.
 assert.equal(pressMod(view,']'),false);
 assert.equal(pressMod(view,'['),false);

 // List with two items: item 1 can outdent only; item 2 can indent and outdent.
 view.state=composerState('1. First\n2. Second');
 view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc,3)));
 assert.deepEqual(composerListState(view.state),{inList:true,canIndent:false,canOutdent:true,isTask:false,checked:false});
 assert.equal(indentComposerList(view),false);
 const beforeItem1=view.state.doc;
 assert.equal(pressMod(view,']'),true);
 assert.ok(view.state.doc.eq(beforeItem1));

 // AllSelection on a list-only draft still recognizes inList and consumes Mod-[ / Mod-].
 view.dispatch(view.state.tr.setSelection(new AllSelection(view.state.doc)));
 assert.equal(composerListState(view.state).inList,true);
 assert.equal(pressMod(view,'['),true);
 assert.equal(pressMod(view,']'),true);

 // Place caret in item 2 ("Second")
 view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc,view.state.doc.content.size-3)));
 assert.deepEqual(composerListState(view.state),{inList:true,canIndent:true,canOutdent:true,isTask:false,checked:false});
 assert.equal(indentComposerList(view),true);
 assert.equal(view.state.doc.firstChild.childCount,1,'item 2 should now be nested inside item 1');
 assert.equal(view.state.doc.firstChild.firstChild.lastChild.type.name,'ordered_list');
 assert.equal(undo(view.state,view.dispatch),true);
 assert.equal(view.state.doc.firstChild.childCount,2,'single undo restores flat list');

 // Rapid Mod-] followed immediately by Mod-[ produce two independent undoable history steps.
 view.state=composerState('1. First\n2. Second');
 view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc,view.state.doc.content.size-3)));
 assert.equal(pressMod(view,']'),true);
 assert.equal(view.state.doc.firstChild.childCount,1);
 assert.equal(pressMod(view,'['),true);
 assert.equal(view.state.doc.firstChild.childCount,2);
 assert.equal(undo(view.state,view.dispatch),true);
 assert.equal(view.state.doc.firstChild.childCount,1,'first undo reverses outdent only');
 assert.equal(undo(view.state,view.dispatch),true);
 assert.equal(view.state.doc.firstChild.childCount,2,'second undo reverses indent');
 assert.equal(redo(view.state,view.dispatch),true);
 assert.equal(view.state.doc.firstChild.childCount,1,'first redo reapplies indent');
 assert.equal(redo(view.state,view.dispatch),true);
 assert.equal(view.state.doc.firstChild.childCount,2,'second redo reapplies outdent');

 // Outdenting item 1 lifts it into a plain paragraph and is single-step undoable.
 view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc,3)));
 assert.equal(outdentComposerList(view),true);
 assert.equal(view.state.doc.firstChild.type.name,'paragraph');
 assert.equal(undo(view.state,view.dispatch),true);
 assert.equal(view.state.doc.firstChild.type.name,'ordered_list');

 // Task list toggle flips checked state cleanly for single-item selections, refuses mixed/multi-item ranges.
 view.state=composerState('- [ ] Ship it\n- [x] Done\n\nOutside prose');
 view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc,3)));
 assert.deepEqual(composerListState(view.state),{inList:true,canIndent:false,canOutdent:true,isTask:true,checked:false});
 assert.equal(toggleComposerTask(view),true);
 assert.equal(composerListState(view.state).checked,true);
 assert.match(composerMarkdown(view.state.doc),/\[x\] Ship it/);
 assert.equal(undo(view.state,view.dispatch),true);
 assert.equal(composerListState(view.state).checked,false);

 // Multi-item task selection disagrees with single-item toggle: isTask must be false and toggle refused.
 view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc,3,16)));
 const beforeMulti=view.state.doc;
 assert.equal(composerListState(view.state).isTask,false);
 assert.equal(toggleComposerTask(view),false);
 assert.ok(view.state.doc.eq(beforeMulti));

 // Mixed task-into-prose selection: inList and isTask both false, toggle refused.
 view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc,3,view.state.doc.content.size-2)));
 const beforeMixed=view.state.doc;
 assert.equal(composerListState(view.state).inList,false);
 assert.equal(composerListState(view.state).isTask,false);
 assert.equal(toggleComposerTask(view),false);
 assert.ok(view.state.doc.eq(beforeMixed));
});

function pressKey(view,key){
 const event={key,ctrlKey:false,metaKey:false,altKey:false,shiftKey:false,preventDefault(){}};
 return view.state.plugins.some(plugin=>plugin.props.handleKeyDown?.(view,event));
}

test('Backspace after lifting out of a list joins back into the previous item instead of recreating a list marker',()=>{
 // Bullet list: Enter creates empty item -> Backspace deletes bullet -> Backspace joins back to line above.
 const bullet=editor();
 type(bullet,'- First');
 composerEnter(bullet,{continueWriting:true});
 assert.equal(bullet.state.doc.firstChild.childCount,2);
 assert.equal(pressKey(bullet,'Backspace'),true);
 assert.equal(bullet.state.doc.childCount,2,'first Backspace lifts empty item to paragraph after list');
 assert.equal(bullet.state.doc.lastChild.type.name,'paragraph');
 bullet.dispatch(closeHistory(bullet.state.tr));
 assert.equal(pressKey(bullet,'Backspace'),true);
 assert.equal(bullet.state.doc.childCount,1,'second Backspace deletes line break without recreating bullet');
 assert.equal(bullet.state.doc.firstChild.type.name,'bullet_list');
 assert.equal(bullet.state.doc.firstChild.childCount,1);
 assert.equal(composerMarkdown(bullet.state.doc),'* First');

 // Undo / Redo cleanly reverses join and lift.
 assert.equal(undo(bullet.state,bullet.dispatch),true);
 assert.equal(bullet.state.doc.childCount,2);
 assert.equal(redo(bullet.state,bullet.dispatch),true);
 assert.equal(bullet.state.doc.childCount,1);
 assert.equal(bullet.state.doc.firstChild.childCount,1);

 // Ordered list with "1." and "1)" markers: lift then Backspace joins text cleanly without recreating number.
 for(const prefix of ['1. ','1) ']){
  const ordered=editor();
  type(ordered,prefix+'Alpha');
  composerEnter(ordered,{continueWriting:true});
  type(ordered,'Beta');
  ordered.dispatch(ordered.state.tr.setSelection(TextSelection.create(ordered.state.doc,ordered.state.selection.from-4)));
  assert.equal(pressKey(ordered,'Backspace'),true);
  assert.equal(ordered.state.doc.childCount,2);
  assert.equal(pressKey(ordered,'Backspace'),true);
  assert.equal(ordered.state.doc.childCount,1);
  assert.equal(ordered.state.doc.firstChild.type.name,'ordered_list');
  assert.equal(ordered.state.doc.firstChild.childCount,1);
  assert.equal(composerMarkdown(ordered.state.doc),'1. AlphaBeta');
 }

 // Middle item lift+join re-merges split ordered and bullet lists back into a single list.
 for(const [src,expected] of [
  ['1. One\n2. Two\n3. Three','1. OneTwo\n2. Three'],
  ['- One\n- Two\n- Three','* OneTwo\n* Three'],
 ]){
  const split=editor();
  split.state=composerState(src);
  // Place caret at start of "Two".
  const twoPos=split.state.doc.textBetween(0,split.state.doc.content.size,'\0').indexOf('Two');
  let pos=0;
  split.state.doc.descendants((node,p)=>{if(node.isText&&node.text==='Two')pos=p;});
  assert.ok(pos>0&&twoPos>=0);
  split.dispatch(split.state.tr.setSelection(TextSelection.create(split.state.doc,pos)));
  assert.equal(pressKey(split,'Backspace'),true);
  assert.equal(split.state.doc.childCount,3,'lifting middle item splits into list + paragraph + list');
  assert.equal(pressKey(split,'Backspace'),true);
  assert.equal(split.state.doc.childCount,1,'joining middle paragraph merges split lists back into one');
  assert.equal(split.state.doc.firstChild.childCount,2);
  assert.equal(composerMarkdown(split.state.doc),expected);
 }

 // Task list: lifting second task item and pressing Backspace joins into first task item.
 const task=editor();
 task.state=composerState('- [ ] Alpha\n- [ ] Beta');
 let betaPos=0;
 task.state.doc.descendants((node,p)=>{if(node.isText&&node.text==='Beta')betaPos=p;});
 task.dispatch(task.state.tr.setSelection(TextSelection.create(task.state.doc,betaPos)));
 assert.equal(pressKey(task,'Backspace'),true);
 assert.equal(task.state.doc.childCount,2);
 assert.equal(pressKey(task,'Backspace'),true);
 assert.equal(task.state.doc.childCount,1);
 assert.equal(composerMarkdown(task.state.doc),'* [ ] AlphaBeta');
});

test('list boundary Backspace and forward Delete preserve nested structures, marks, tables, and quotes',()=>{
 // Nested list: lifting inner item out and pressing Backspace joins back into parent item.
 const nested=editor();
 nested.state=composerState('- Outer\n  - Inner');
 let innerPos=0;
 nested.state.doc.descendants((node,p)=>{if(node.isText&&node.text==='Inner')innerPos=p;});
 nested.dispatch(nested.state.tr.setSelection(TextSelection.create(nested.state.doc,innerPos)));
 assert.equal(pressKey(nested,'Backspace'),true);
 assert.equal(pressKey(nested,'Backspace'),true);
 assert.equal(pressKey(nested,'Backspace'),true);
 assert.equal(nested.state.doc.childCount,1);
 assert.equal(nested.state.doc.firstChild.childCount,1);
 assert.equal(composerMarkdown(nested.state.doc),'* OuterInner');

 // List inside blockquote: lift + Backspace joins inside blockquote without recreating bullet.
 const quoted=editor();
 quoted.state=composerState('> - One\n> - Two');
 let qTwoPos=0;
 quoted.state.doc.descendants((node,p)=>{if(node.isText&&node.text==='Two')qTwoPos=p;});
 quoted.dispatch(quoted.state.tr.setSelection(TextSelection.create(quoted.state.doc,qTwoPos)));
 assert.equal(pressKey(quoted,'Backspace'),true);
 assert.equal(quoted.state.doc.firstChild.childCount,2,'blockquote contains list + paragraph');
 assert.equal(pressKey(quoted,'Backspace'),true);
 assert.equal(quoted.state.doc.firstChild.childCount,1,'paragraph joined into list inside blockquote');
 assert.equal(quoted.state.doc.firstChild.firstChild.childCount,1);
 assert.equal(composerMarkdown(quoted.state.doc),'> * OneTwo');

 // Heading after list: Backspace at start joins heading text into preceding list item without recreating bullet.
 const headingAfter=editor();
 headingAfter.state=composerState('- Item\n\n## Title');
 let titlePos=0;
 headingAfter.state.doc.descendants((node,p)=>{if(node.isText&&node.text==='Title')titlePos=p;});
 headingAfter.dispatch(headingAfter.state.tr.setSelection(TextSelection.create(headingAfter.state.doc,titlePos)));
 assert.equal(pressKey(headingAfter,'Backspace'),true);
 assert.equal(headingAfter.state.doc.childCount,1);
 assert.equal(headingAfter.state.doc.firstChild.childCount,1);
 assert.equal(composerMarkdown(headingAfter.state.doc),'* ItemTitle');

 // Marked text preservation on join.
 const marked=editor();
 marked.state=composerState('- **Bold**\n\n*Italic*');
 let italicPos=0;
 marked.state.doc.descendants((node,p)=>{if(node.isText&&node.text==='Italic')italicPos=p;});
 marked.dispatch(marked.state.tr.setSelection(TextSelection.create(marked.state.doc,italicPos)));
 assert.equal(pressKey(marked,'Backspace'),true);
 assert.equal(composerMarkdown(marked.state.doc),'* **Bold***Italic*');

 // Isolating table at end of list: Backspace is consumed without recreating a list item.
 const {nodes}=composerSchema;
 const cell=t=>nodes.table_cell.create(null,composerSchema.text(t));
 const table=nodes.table.create(null,[nodes.table_row.create(null,[cell('A'),cell('B')])]);
 const listWithTable=nodes.bullet_list.create({tight:true},[nodes.list_item.create(null,[nodes.paragraph.create(null,composerSchema.text('Top')),table])]);
 const docWithTable=nodes.doc.create(null,[listWithTable,nodes.paragraph.create(null,composerSchema.text('After'))]);
 const tableView=editor();
 tableView.state=EditorState.create({schema:composerSchema,doc:docWithTable,plugins:tableView.state.plugins});
 let afterPos=0;
 tableView.state.doc.descendants((node,p)=>{if(node.isText&&node.text==='After')afterPos=p;});
 tableView.dispatch(tableView.state.tr.setSelection(TextSelection.create(tableView.state.doc,afterPos)));
 const beforeTableDoc=tableView.state.doc;
 assert.equal(pressKey(tableView,'Backspace'),true,'consumed so baseKeymap cannot wrap After into a new bullet');
 assert.ok(tableView.state.doc.eq(beforeTableDoc),'isolating table boundary remains intact');

 // Forward Delete at end of list item joins following paragraph instead of creating a new bullet.
 const fwd=editor();
 fwd.state=composerState('- One\n\nTwo');
 let oneEnd=0;
 fwd.state.doc.descendants((node,p)=>{if(node.isText&&node.text==='One')oneEnd=p+node.text.length;});
 fwd.dispatch(fwd.state.tr.setSelection(TextSelection.create(fwd.state.doc,oneEnd)));
 assert.equal(pressKey(fwd,'Delete'),true);
 assert.equal(fwd.state.doc.childCount,1);
 assert.equal(composerMarkdown(fwd.state.doc),'* OneTwo');

 // Forward Delete across a nested list boundary joins following paragraph into innermost last item (no extra outer bullet).
 const nestedFwd=editor();
 nestedFwd.state=composerState('- One\n  - Inner\n\nTwo');
 let innerEnd=0;
 nestedFwd.state.doc.descendants((node,p)=>{if(node.isText&&node.text==='Inner')innerEnd=p+node.text.length;});
 nestedFwd.dispatch(nestedFwd.state.tr.setSelection(TextSelection.create(nestedFwd.state.doc,innerEnd)));
 assert.equal(pressKey(nestedFwd,'Delete'),true);
 assert.equal(nestedFwd.state.doc.childCount,1);
 assert.equal(nestedFwd.state.doc.firstChild.childCount,1);
 assert.equal(composerMarkdown(nestedFwd.state.doc),'* One\n  * InnerTwo');

 // Isolating markdown_source after a list is preserved (never dissolved/escaped into list) on both Delete and Backspace.
 const rawSource='---\nx: 1\n---\n';
 const srcAfterList=nodes.doc.create(null,[
  nodes.bullet_list.create({tight:true},[nodes.list_item.create(null,[nodes.paragraph.create(null,composerSchema.text('Item'))])]),
  nodes.markdown_source.create(null,composerSchema.text(rawSource)),
 ]);
 const fwdSrc=editor();
 fwdSrc.state=EditorState.create({schema:composerSchema,doc:srcAfterList,plugins:fwdSrc.state.plugins});
 let itemEnd=0;
 fwdSrc.state.doc.descendants((node,p)=>{if(node.isText&&node.text==='Item')itemEnd=p+node.text.length;});
 fwdSrc.dispatch(fwdSrc.state.tr.setSelection(TextSelection.create(fwdSrc.state.doc,itemEnd)));
 pressKey(fwdSrc,'Delete');
 assert.equal(fwdSrc.state.doc.childCount,2,'forward Delete must not dissolve isolating markdown_source into list');
 assert.equal(fwdSrc.state.doc.lastChild.type.name,'markdown_source');
 assert.equal(fwdSrc.state.doc.lastChild.textContent,rawSource);

 const bwdSrc=editor();
 bwdSrc.state=EditorState.create({schema:composerSchema,doc:srcAfterList,plugins:bwdSrc.state.plugins});
 let srcStart=0;
 bwdSrc.state.doc.descendants((node,p)=>{if(node.isText&&node.text===rawSource)srcStart=p;});
 bwdSrc.dispatch(bwdSrc.state.tr.setSelection(TextSelection.create(bwdSrc.state.doc,srcStart)));
 pressKey(bwdSrc,'Backspace');
 assert.equal(bwdSrc.state.doc.childCount,2,'Backspace at start of markdown_source after list must keep it intact');
 assert.equal(bwdSrc.state.doc.lastChild.type.name,'markdown_source');
 assert.equal(bwdSrc.state.doc.lastChild.textContent,rawSource);

 // Isolating markdown_source at end of list is preserved when Backspacing from following paragraph.
 const srcInsideList=nodes.doc.create(null,[
  nodes.bullet_list.create({tight:true},[nodes.list_item.create(null,[nodes.paragraph.create(null,composerSchema.text('Top')),nodes.markdown_source.create(null,composerSchema.text(rawSource))])]),
  nodes.paragraph.create(null,composerSchema.text('After')),
 ]);
 const bwdSrcInList=editor();
 bwdSrcInList.state=EditorState.create({schema:composerSchema,doc:srcInsideList,plugins:bwdSrcInList.state.plugins});
 let afterSrcPos=0;
 bwdSrcInList.state.doc.descendants((node,p)=>{if(node.isText&&node.text==='After')afterSrcPos=p;});
 bwdSrcInList.dispatch(bwdSrcInList.state.tr.setSelection(TextSelection.create(bwdSrcInList.state.doc,afterSrcPos)));
 assert.equal(pressKey(bwdSrcInList,'Backspace'),true);
 assert.ok(bwdSrcInList.state.doc.eq(srcInsideList),'isolating markdown_source inside list remains intact');

 // Forward Delete before a table after a list leaves the table intact (falls through to baseKeymap selection).
 const tableAfterList=nodes.doc.create(null,[
  nodes.bullet_list.create({tight:true},[nodes.list_item.create(null,[nodes.paragraph.create(null,composerSchema.text('Item'))])]),
  table,
 ]);
 const fwdTable=editor();
 fwdTable.state=EditorState.create({schema:composerSchema,doc:tableAfterList,plugins:fwdTable.state.plugins});
 let itemBeforeTable=0;
 fwdTable.state.doc.descendants((node,p)=>{if(node.isText&&node.text==='Item')itemBeforeTable=p+node.text.length;});
 fwdTable.dispatch(fwdTable.state.tr.setSelection(TextSelection.create(fwdTable.state.doc,itemBeforeTable)));
 pressKey(fwdTable,'Delete');
 assert.equal(fwdTable.state.doc.childCount,2);
 assert.equal(fwdTable.state.doc.lastChild.type.name,'table');

 // Independently numbered ordered lists are NOT merged on Backspace or Delete (preserving custom start order).
 for(const [src,expectedBefore,expectedOrder] of [
  ['1. One\n\nTwo\n\n5. Three',1,5],
  ['5. One\n\nTwo\n\n1. Three',5,1],
 ]){
  const bwdNum=editor();
  bwdNum.state=composerState(src);
  let twoPos=0;
  bwdNum.state.doc.descendants((node,p)=>{if(node.isText&&node.text==='Two')twoPos=p;});
  bwdNum.dispatch(bwdNum.state.tr.setSelection(TextSelection.create(bwdNum.state.doc,twoPos)));
  assert.equal(pressKey(bwdNum,'Backspace'),true);
  assert.equal(bwdNum.state.doc.childCount,2,'distinctly numbered ordered lists stay separate on Backspace');
  assert.equal(bwdNum.state.doc.firstChild.attrs.order,expectedBefore);
  assert.equal(bwdNum.state.doc.lastChild.attrs.order,expectedOrder);
  assert.equal(bwdNum.state.doc.firstChild.textContent,'OneTwo');
  const restoredBwd=composerState(composerMarkdown(bwdNum.state.doc),composerDocument(bwdNum.state.doc));
  assert.equal(restoredBwd.doc.childCount,2,'draft restoration preserves separate numbered lists after Backspace');
  assert.equal(restoredBwd.doc.firstChild.attrs.order,expectedBefore);
  assert.equal(restoredBwd.doc.lastChild.attrs.order,expectedOrder);

  const fwdNum=editor();
  fwdNum.state=composerState(src);
  let onePosEnd=0;
  fwdNum.state.doc.descendants((node,p)=>{if(node.isText&&node.text==='One')onePosEnd=p+node.text.length;});
  fwdNum.dispatch(fwdNum.state.tr.setSelection(TextSelection.create(fwdNum.state.doc,onePosEnd)));
  assert.equal(pressKey(fwdNum,'Delete'),true);
  assert.equal(fwdNum.state.doc.childCount,2,'distinctly numbered ordered lists stay separate on Delete');
  assert.equal(fwdNum.state.doc.firstChild.attrs.order,expectedBefore);
  assert.equal(fwdNum.state.doc.lastChild.attrs.order,expectedOrder);
  assert.equal(fwdNum.state.doc.firstChild.textContent,'OneTwo');
  const restoredFwd=composerState(composerMarkdown(fwdNum.state.doc),composerDocument(fwdNum.state.doc));
  assert.equal(restoredFwd.doc.childCount,2,'draft restoration preserves separate numbered lists after Delete');
  assert.equal(restoredFwd.doc.firstChild.attrs.order,expectedBefore);
  assert.equal(restoredFwd.doc.lastChild.attrs.order,expectedOrder);
 }
});
