import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AllSelection,TextSelection} from 'prosemirror-state';
import {composerState,composerSchema,composerFormat,toggleComposerMark,setComposerLink} from '../src/markdown-composer.js';
import {undo} from 'prosemirror-history';

function viewFor(nodes,selection){
 const doc=composerSchema.nodes.doc.create(null,nodes);
 const view={state:composerState(''),composing:false,focus(){}};
 view.dispatch=tr=>{view.state=view.state.apply(tr)};
 view.dispatch(view.state.tr.replaceWith(0,view.state.doc.content.size,doc.content));
 view.dispatch(view.state.tr.setSelection(selection(view.state.doc)));
 return view;
}
const text=value=>composerSchema.text(value);
const code=value=>composerSchema.nodes.code_block.create(null,text(value));
const source=value=>composerSchema.nodes.markdown_source.create(null,text(value));
const prose=value=>composerSchema.nodes.paragraph.create(null,text(value));
const all=doc=>new AllSelection(doc);

for(const [name,make] of [['code block',code],['Markdown source',source]]){
 test(`Select all in a ${name} disables unavailable inline formatting`,()=>{
  const view=viewFor([make('literal **text**')],all),before=view.state.doc;
  assert.equal(composerFormat(view.state).literal,true);
  assert.equal(composerFormat(view.state).block,make===code?'code_block':'markdown_source');
  assert.deepEqual(Object.values(composerFormat(view.state).available),[false,false,false,false,false]);
  assert.equal(setComposerLink(view,'https://example.test'),false);
  for(const mark of ['strong','em','code','strike']){
   assert.equal(toggleComposerMark(view,mark),false,`${mark} must remain unavailable`);
   assert.ok(view.state.doc.eq(before),'a disabled mark cannot rewrite literal content');
  }
 });
 test(`A passage inside a ${name} still disables unavailable inline formatting`,()=>{
  const view=viewFor([make('literal text')],doc=>TextSelection.create(doc,1,8));
  assert.equal(composerFormat(view.state).literal,true);
 });
}
test('Select all across several literal blocks stays unavailable',()=>{
 const view=viewFor([code('first'),source('second')],all);
 assert.equal(composerFormat(view.state).literal,true);
});
test('Select all in prose keeps inline formatting available',()=>{
 const view=viewFor([prose('ordinary words')],all);
 assert.equal(composerFormat(view.state).literal,false);
 assert.equal(toggleComposerMark(view,'strong'),true);
 assert.ok(view.state.doc.firstChild.firstChild.marks.some(mark=>mark.type.name==='strong'));
});
for(const reverse of [false,true])for(const selection of ['all','range'])test(`A mixed ${reverse?'prose then code':'code then prose'} ${selection} selection formats only eligible prose`,()=>{
 const nodes=reverse?[prose('ordinary'),code('literal')]:[code('literal'),prose('ordinary')];
 const view=viewFor(nodes,selection==='all'?all:doc=>TextSelection.create(doc,1,doc.content.size-1)),before=view.state.doc;
 assert.equal(composerFormat(view.state).literal,false);
 assert.deepEqual(Object.values(composerFormat(view.state).available),[true,true,true,true,true]);
 assert.equal(toggleComposerMark(view,'strong'),true);
 view.state.doc.forEach(node=>{
  assert.equal(node.firstChild.marks.some(mark=>mark.type.name==='strong'),node.type.name==='paragraph');
 });
 assert.ok(undo(view.state,view.dispatch));assert.ok(view.state.doc.eq(before));
 assert.equal(setComposerLink(view,'https://example.test/first'),true);
 assert.equal(setComposerLink(view,'https://example.test/second'),true);
 view.state.doc.forEach(node=>{
  const links=node.firstChild.marks.filter(mark=>mark.type.name==='link');
  assert.deepEqual(links.map(mark=>mark.attrs.href),node.type.name==='paragraph'?['https://example.test/second']:[]);
 });
});
test('a collapsed prose cursor retains stored-mark shortcuts but cannot set a link',()=>{
 const view=viewFor([prose('ordinary')],doc=>TextSelection.create(doc,2));
 assert.equal(composerFormat(view.state).available.strong,true);
 assert.equal(toggleComposerMark(view,'strong'),true);
 assert.ok(view.state.storedMarks.some(mark=>mark.type.name==='strong'));
 assert.equal(setComposerLink(view,'https://example.test'),false);
});
test('selecting an attributed quote keeps the whole selection protected',()=>{
 const quote=composerSchema.nodes.reference.create({instanceId:'one',quote:{excerpt:'Immutable reference'}});
 const view=viewFor([prose('before'),quote,code('literal')],all),before=view.state.doc;
 assert.equal(composerFormat(view.state).protected,true);
 assert.deepEqual(Object.values(composerFormat(view.state).available),[false,false,false,false,false]);
 assert.equal(toggleComposerMark(view,'strong'),false);
 assert.equal(setComposerLink(view,'https://example.test'),false);assert.ok(view.state.doc.eq(before));
});
for(const reverse of [false,true])test(`A boundary-only prose ${reverse?'start':'end'} does not enable no-op inline actions`,()=>{
 const nodes=reverse?[prose('ordinary'),code('literal')]:[code('literal'),prose('ordinary')];
 const view=viewFor(nodes,doc=>reverse?TextSelection.create(doc,doc.firstChild.nodeSize-1,doc.content.size-1):TextSelection.create(doc,1,doc.firstChild.nodeSize+1)),before=view.state.doc;
 assert.deepEqual(Object.values(composerFormat(view.state).available),[false,false,false,false,false]);
 assert.equal(setComposerLink(view,'https://example.test'),false);assert.ok(view.state.doc.eq(before));
});
