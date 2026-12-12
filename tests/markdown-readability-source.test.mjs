// Cheap source guards, NOT rendered acceptance. Optional baseline uses the same
// assertions against committed production bytes; it never changes the checkout.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tableSources} from './markdown-readability-fixtures.mjs';
const root=new URL('../',import.meta.url),ref=process.env.MARKDOWN_READABILITY_SOURCE_REF;
if(ref&&!/^[a-f0-9]{40}$/.test(ref))throw Error('Use an exact committed source revision');
const read=name=>ref?execFileSync('git',['show',`${ref}:${name}`],{cwd:root,encoding:'utf8'}):readFileSync(new URL(name,root),'utf8');
const content=read('src/markdown-content.css'),copy=read('src/chat-presentation.css'),renderer=read('src/markdown.js');
test('table word boundaries and automatic natural columns are explicit, scoped source contracts',()=>{
 assert.match(content,/\.a-markdown \.a-table-scroll table\{[^}]*width:auto;min-width:0;[^}]*table-layout:auto;overflow-wrap:normal;word-break:normal/);
 assert.match(content,/\.a-markdown \.a-table-scroll :is\(th,td\)\{[^}]*white-space:normal;overflow-wrap:normal;word-break:normal;vertical-align:top/);
 assert.doesNotMatch(content,/table-layout:fixed|word-break:break-all|white-space:nowrap|(?:th|td):first-child/);
});
test('table controls sit in a top toolbar outside table intrinsic sizing, with touch geometry',()=>{
 assert.doesNotMatch(copy,/\.a-table-scroll th:last-child/);
 assert.match(copy,/\.a-copy-frame\.a-table-frame\{display:flex;flex-direction:column;width:fit-content;max-width:100%/);
 assert.match(copy,/\.a-table-toolbar \.a-icon\{width:36px;height:36px/);
 assert.match(copy,/@media\(pointer:coarse\)\{[^}]*\.a-table-toolbar \.a-icon\{width:44px;height:44px;min-width:44px;min-height:44px\}/);
 assert.match(copy,/\.a-table-toolbar \.a-block-copy-control\.is-compact \.a-block-copy-notice\{position:static/);
});
test('overflow-only focus, name, native table, popout dialog and observer cleanup are retained',()=>{
 assert.match(renderer,/tabIndex:metrics\.overflow\?0:-1/);
 assert.match(renderer,/'aria-label':metrics\.overflow\?'Scrollable table':undefined/);
 assert.match(renderer,/'aria-label':'Expand table'/);
 assert.match(renderer,/observer\?\.observe\(element\.firstElementChild\)/);
 assert.match(renderer,/observer\?\.disconnect\(\)/);
 assert.match(renderer,/scope:'col'/);
 assert.match(content,/\.a-table-scroll:focus-visible\{outline:2px solid var\(--a-accent\)/);
});
test('benign fixtures cover prose, short, word, token, code, URLs, CJK, RTL and wide tables',()=>{
 for(const name of ['prose','short','word','token','code','url','cjk','rtl','ten','twenty','aligned','empty'])assert.ok(tableSources[name]);
 assert.match(tableSources.prose,/1\. Two-instance proof/);
 assert.equal(tableSources.ten.split('\n')[0].split('|').length-2,10);
 assert.equal(tableSources.twenty.split('\n')[0].split('|').length-2,20);
 assert.match(tableSources.aligned,/\r\n/);
 assert.match(content,/\.a-markdown h5\{font-size:1em\}/);
 assert.match(content,/\.a-markdown h6\{font-size:1em\}/);
});
test('browser fixture places appearance after module content, like the production runtime',()=>{
 const fixture=readFileSync(new URL('tests/markdown-readability-fixture.jsx',root),'utf8');
 assert.ok(fixture.indexOf("<style>{content+'\\n'+base+'\\n'+reference}</style>")<fixture.indexOf('<style>{scene.delta}</style>'));
 assert.ok(fixture.indexOf('<style>{scene.delta}</style>')<fixture.indexOf('<style>{chat}</style>'));
});