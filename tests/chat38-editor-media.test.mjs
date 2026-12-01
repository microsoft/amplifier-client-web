import test from 'node:test';
import assert from 'node:assert/strict';
import {TextSelection} from 'prosemirror-state';
import {composerState,composerDocument,insertQuote,composerMarkdown} from '../src/markdown-composer.js';
import {createHash} from 'node:crypto';
const quote=(id,excerpt)=>({id,sessionId:'chat38-synthetic-c',messageId:id,speaker:'Amplifier',role:'assistant',origin:'assistant',kind:'whole',excerpt,sourceDigest:createHash('sha256').update(excerpt).digest('hex'),spans:[{start:0,end:[...excerpt].length}]});
const editor=text=>{const view={state:composerState(text),composing:false};view.dispatch=tr=>{view.state=view.state.apply(tr)};return view};
test('C19 boundary 12 quotes allowed, 13th refused without changing commentary',()=>{
 const view=editor('commentary café 東京');for(let n=0;n<12;n++)insertQuote(view,quote('q'+n,'benign'),{doc:view.state.doc,pos:view.state.doc.content.size});
 assert.equal(composerDocument(view.state.doc).segments.filter(row=>row.type==='quote').length,12);const before=view.state.doc;
 assert.throws(()=>insertQuote(view,quote('q13','benign'),{doc:view.state.doc,pos:view.state.doc.content.size}),/at most 12/);assert.equal(view.state.doc,before);assert.match(composerMarkdown(view.state.doc),/commentary café 東京/);
});
test('C19 inclusive24000 Unicode characters, 24001 rejected without mutation',()=>{
 const view=editor('commentary');for(const id of ['limit-a','limit-b'])insertQuote(view,quote(id,'東'.repeat(12000)),{doc:view.state.doc,pos:view.state.doc.content.size});const before=view.state.doc;
 assert.equal(composerDocument(view.state.doc).segments.filter(row=>row.type==='quote').reduce((total,row)=>total+[...row.quote.excerpt].length,0),24000);
 assert.throws(()=>insertQuote(view,quote('over','x'),{doc:view.state.doc,pos:view.state.doc.content.size}),/24,000/);assert.equal(view.state.doc,before);
});
test('C19 nested caret has supported append escape, stale doc cannot be inserted',()=>{
 const view=editor('- nested');view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc,3)));const before=view.state.doc;
 assert.throws(()=>insertQuote(view,quote('nested','text'),{doc:view.state.doc,pos:3}),/between paragraphs/);assert.equal(view.state.doc,before);
 insertQuote(view,quote('append','text'),{doc:view.state.doc,pos:view.state.doc.content.size});assert.equal(composerDocument(view.state.doc).segments.filter(row=>row.type==='quote').length,1);
 const target={doc:view.state.doc,pos:view.state.doc.content.size};view.dispatch(view.state.tr.insertText('new',view.state.doc.content.size-1));const edited=view.state.doc;
 assert.throws(()=>insertQuote(view,quote('stale','text'),target),/draft changed/);assert.equal(view.state.doc,edited);
});
