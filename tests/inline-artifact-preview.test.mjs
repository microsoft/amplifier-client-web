import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act as renderAct} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {DocumentOutput}=await server.ssrLoadModule('/src/inline-artifacts.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>server.close());

// A margin widens only the observer's root. Inside the transcript pane the
// pane itself clips the preview, so with the viewport as root a preview just
// below the pane's edge never counted as near and stayed "Saved artifact".
test('an inline preview measures its nearness against the transcript pane it scrolls in',async()=>{
 const original={observer:globalThis.IntersectionObserver,document:globalThis.document};
 const observers=[];
 globalThis.IntersectionObserver=class{
  constructor(callback,options){this.callback=callback;this.options=options;observers.push(this)}
  observe(){}disconnect(){}
 };
 globalThis.document={addEventListener(){},removeEventListener(){},activeElement:null,body:null};
 const pane={name:'transcript pane'};
 const item={row:{id:'doc',kind:'markdown',sessionId:'chat',title:'Notes',publications:[]},version:1};
 const state={sessions:[{id:'chat'}],canvas:null,canvasWorkspace:{views:[],presentations:[{id:'doc',version:1,presentation:'inline',messageId:'message'}]}};
 try{
  for(const inside of [true,false]){
   observers.length=0;let root;
   await renderAct(async()=>{root=create(React.createElement(DocumentOutput,{item,state,dispatch:async()=>({accepted:false}),messageId:'message'}),
    {createNodeMock:()=>({closest:selector=>inside&&selector==='.a-messages'?pane:null,contains:()=>false,focus(){}})})});
   assert.equal(root.root.findAll(node=>node.props['data-full-artifact-preview']==='doc').length,1,'The inline choice mounts the preview');
   const preview=observers.find(observer=>observer.options?.rootMargin==='160px');
   assert.ok(preview,'The preview observes its own nearness with its 160px margin');
   assert.equal(preview.options.root,inside?pane:null,inside?'In the transcript the pane is the root, so the margin reaches past its edge':'Elsewhere the viewport stays the root');
   await renderAct(async()=>root.unmount());
  }
 }finally{globalThis.IntersectionObserver=original.observer;globalThis.document=original.document}
});
