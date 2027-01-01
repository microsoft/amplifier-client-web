import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';

const chatCss=readFileSync(new URL('../src/chat-presentation.css',import.meta.url),'utf8');

const vite=await createServer({
 configFile:false,
 server:{middlewareMode:true,hmr:false,watch:null},
 appType:'custom',
 optimizeDeps:{noDiscovery:true,include:[]},
});
const {MessageEntry}=await vite.ssrLoadModule('/src/message-actions.jsx');
const {PeerPresentation}=await vite.ssrLoadModule('/src/peer-message.jsx');
test.after(()=>vite.close());

const session={id:'spacing-chat',workspace:'/tmp/workspace'};
const baseState={view:{},client:{id:'client-1',hostInstanceId:'host-1'},selectedSessionId:'spacing-chat'};

function renderMessage(message,newest=false){
 return renderToStaticMarkup(
  React.createElement(PeerPresentation.Provider,{value:{open:{},setOpen:()=>{},preview:async()=>{}}},
   React.createElement(MessageEntry,{message,session,state:baseState,act:()=>{},dispatch:async()=>({accepted:true}),working:false,newest})
  )
 );
}

test('Markdown first/last-child margin resets apply to all .a-message-body .a-markdown, not only .a-user',()=>{
 assert.doesNotMatch(chatCss,/#amp-one \.a-user \.a-markdown>:first-child\b/);
 assert.doesNotMatch(chatCss,/#amp-one \.a-user \.a-markdown>:last-child\b/);
 assert.match(chatCss,/#amp-one \.a-message-body \.a-markdown>:first-child\{margin-top:0\}/);
 assert.match(chatCss,/#amp-one \.a-message-body \.a-markdown>:last-child[,{][^}]*margin-bottom:0/);
 assert.match(chatCss,/#amp-one \.a-message-body \.a-markdown>:last-child:is\(ul,ol\)>li:last-child>:last-child\{margin-bottom:0\}/);
 assert.match(chatCss,/#amp-one \.a-message-body>\.a-detail-text>p:first-child\{margin-top:0\}/);
 assert.match(chatCss,/#amp-one \.a-message-body>\.a-detail-text>p:last-child\{margin-bottom:0\}/);
});

test('borderless assistant message body removes vertical padding and aligns its action row',()=>{
 assert.match(chatCss,/#amp-one \.a-assistant>\.a-message-body\{padding-block:0\}/);
 assert.match(chatCss,/#amp-one \.a-assistant>\.a-message-actions\{padding-inline:6px\}/);
 assert.match(chatCss,/#amp-one \.a-message-actions\{[^}]*margin-top:4px[^}]*box-sizing:border-box/);
});

test('assistant and user messages render .a-message-body .a-markdown before .a-message-actions for paragraph and list content',()=>{
 for(const [label,message,expectedTag] of [
  ['user paragraph',{id:'u1',role:'user',text:'Short prompt',createdAt:100},'<p>'],
  ['assistant paragraph',{id:'a1',role:'assistant',text:'First paragraph.\n\nSecond paragraph.',createdAt:101},'<p>'],
  ['assistant unordered list',{id:'a2',role:'assistant',text:'Items:\n\n- Alpha\n- Beta',createdAt:102},'<ul>'],
  ['assistant ordered list',{id:'a3',role:'assistant',text:'Steps:\n\n1. One\n2. Two',createdAt:103},'<ol>'],
 ]){
  const html=renderMessage(message);
  const bodyIdx=html.indexOf('class="a-message-body"');
  const detailIdx=html.indexOf('class="a-detail-text"');
  const markdownIdx=html.indexOf('class="a-markdown');
  const tagIdx=html.indexOf(expectedTag,markdownIdx);
  const actionsIdx=html.indexOf('class="a-message-actions"');
  assert.ok(bodyIdx>=0&&detailIdx>bodyIdx&&markdownIdx>detailIdx&&tagIdx>markdownIdx&&actionsIdx>tagIdx,
   `${label}: expected .a-message-body > .a-detail-text > .a-markdown (${expectedTag}) before .a-message-actions`);
 }
});
