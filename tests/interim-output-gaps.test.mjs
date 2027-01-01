import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ConversationWork}=await server.ssrLoadModule('/src/interim-replies.jsx');
const {InlineMedia}=await server.ssrLoadModule('/src/inline-media.jsx');
const {ArtifactLinks}=await server.ssrLoadModule('/src/inline-artifacts.jsx');
const {ShellContext}=await server.ssrLoadModule('/src/shell/runtime.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const originalFetch=globalThis.fetch,originalObserver=globalThis.IntersectionObserver,originalDocument=globalThis.document;
let root;
test.afterEach(async()=>{await act(async()=>root?.unmount());root=null;globalThis.fetch=originalFetch;globalThis.IntersectionObserver=originalObserver;globalThis.document=originalDocument});
test.after(()=>server.close());

function buildFixture({count=20,linkedMediaAvailable=false,externalAgent=false,artifacts=[],displayOnlyIds=new Set()}={}){
 const sessionId='chat-interim';
 const messages=Array.from({length:count},(_,i)=>{
  const id='interim-'+i;
  return {id,role:'assistant',source:'amplifier',generationId:'gen-1',text:'Update '+i,
   ...(displayOnlyIds.has(id)?{displayOnly:true}:{}),
   response:{version:1,status:'completed',phase:'interim',generationId:'gen-1',finalMessageIds:['final-1']}};
 });
 const data={sessionId,turns:[{id:'turn-1',status:'completed',startedAt:1,endedAt:2}],nodes:[]};
 const row={id:'interim:gen-1',interim:true,items:[{turnId:'turn-1'},...messages.map(message=>({message}))]};
 const session={id:sessionId,mediaRevision:1,linkedMediaAvailable,externalAgent:externalAgent?{id:'ext'}:null};
 const state={view:{executionExpanded:[]},sessions:[session],selectedSessionId:sessionId,canvasArtifacts:artifacts,canvasWorkspace:{views:[]}};
 return React.createElement(ShellContext.Provider,{value:{composition:{presentation:{interfaceDetail:'standard'}}}},
  React.createElement(ConversationWork,{row,data,state,act:async()=>({accepted:true}),dispatch:async()=>({accepted:true}),session,working:false}));
}

test('text-only collapsed interim updates omit [data-interim-output] and create no observers or media lookups',async()=>{
 let observers=0,fetches=0;
 globalThis.IntersectionObserver=class{constructor(){observers++}observe(){}disconnect(){}};
 globalThis.fetch=()=>{fetches++;return new Promise(()=>{})};
 await act(async()=>{root=create(buildFixture({count:30,linkedMediaAvailable:false}),{createNodeMock:()=>({})})});
 const wrappers=root.root.findAll(node=>node.type==='div'&&'data-interim-output' in node.props);
 assert.equal(wrappers.length,0,'no empty [data-interim-output] flex children emitted');
 assert.equal(root.root.findAllByType(InlineMedia).length,0,'no InlineMedia mounted for text-only updates');
 assert.equal(observers,0,'no IntersectionObservers created');
 assert.equal(fetches,0,'no /api/outputs/media requests issued');
});

test('folded update with a saved artifact still mounts its output wrapper when linkedMediaAvailable is false',async()=>{
 let observers=0;
 globalThis.IntersectionObserver=class{constructor(){observers++}observe(){}disconnect(){}};
 globalThis.document={addEventListener(){},removeEventListener(){}};
 const artifacts=[{id:'doc-1',sessionId:'chat-interim',messageId:'interim-7',kind:'markdown',title:'Decision doc',revision:1}];
 await act(async()=>{root=create(buildFixture({count:20,linkedMediaAvailable:false,artifacts}),{createNodeMock:()=>({})})});
 const wrappers=root.root.findAll(node=>node.type==='div'&&'data-interim-output' in node.props);
 assert.deepEqual(wrappers.map(node=>node.props['data-interim-output']),['interim-7']);
 assert.equal(root.root.findAllByType(ArtifactLinks).length,1);
 assert.equal(root.root.findAllByType(InlineMedia).length,0);
 assert.equal(observers,0);
});

test('linkedMediaAvailable true mounts InlineMedia except for externalAgent or displayOnly updates',async()=>{
 globalThis.IntersectionObserver=class{observe(){}disconnect(){}};
 globalThis.fetch=()=>new Promise(()=>{});
 await act(async()=>{root=create(buildFixture({count:5,linkedMediaAvailable:true,displayOnlyIds:new Set(['interim-2'])}),{createNodeMock:()=>({})})});
 const wrappers=root.root.findAll(node=>node.type==='div'&&'data-interim-output' in node.props);
 assert.deepEqual(wrappers.map(node=>node.props['data-interim-output']),['interim-0','interim-1','interim-3','interim-4']);
 assert.equal(root.root.findAllByType(InlineMedia).length,4);
 await act(async()=>{root.update(buildFixture({count:5,linkedMediaAvailable:true,externalAgent:true}))});
 const externalWrappers=root.root.findAll(node=>node.type==='div'&&'data-interim-output' in node.props);
 assert.equal(externalWrappers.length,0,'externalAgent never mounts native InlineMedia wrappers');
});

test('CSS rules collapse empty [data-interim-output] and empty .a-session-history in .a-messages',async()=>{
 const [chatCss,shellCss]=await Promise.all([
  readFile(new URL('../src/chat-presentation.css',import.meta.url),'utf8'),
  readFile(new URL('../src/work-shell.css',import.meta.url),'utf8'),
 ]);
 assert.match(chatCss,/#amp-one \.a-messages>\[data-interim-output\]:not\(:has\(\.a-inline-media>\*,\.a-chat-artifacts>\*\)\)\{height:0;margin-top:calc\(-1 \* var\(--_a-message-gap,18px\)\)\}/);
 assert.match(shellCss,/#amp-one \.a-messages>\.a-session-history:empty\{display:none\}/);
});
