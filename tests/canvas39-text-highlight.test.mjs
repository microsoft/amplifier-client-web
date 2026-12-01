// Regression discriminator for optional highlighting admission, not library proof.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
globalThis.location={origin:'http://fixture.invalid'};
globalThis.__canvas39Highlights=[];
globalThis.__canvas39HighlightFailure=false;
const server=await createServer({configFile:false,cacheDir:process.env.AMPLIFIER_TEST_CACHE,
 ssr:{noExternal:['highlight.js']},
 server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]},
 plugins:[{name:'highlight-admission-spy',enforce:'pre',
  resolveId:id=>id==='highlight.js'?'\0finite-highlight':null,
  load:id=>id==='\0finite-highlight'?`export default {highlightAuto(text){globalThis.__canvas39Highlights.push(text);if(globalThis.__canvas39HighlightFailure)throw Error('Synthetic unavailable highlighter');return {value:'<span class="hljs-keyword">finite</span>'}}}`:null,
 }]});
const {CanvasViewer}=await server.ssrLoadModule('/src/canvas-viewer.jsx');
const spy=await server.ssrLoadModule('highlight.js');
assert.equal(spy.default.highlightAuto('spy-preflight').value,'<span class="hljs-keyword">finite</span>');
assert.deepEqual(globalThis.__canvas39Highlights,['spy-preflight'],'Refuse to run without the inert admission spy');
globalThis.__canvas39Highlights=[];
test.after(()=>server.close());
async function fixture(text){
 let component;const canvas={id:'finite-code',kind:'code',content:text,view:{},revision:1};
 await act(async()=>{component=create(React.createElement(CanvasViewer,{canvas,act:async()=>({accepted:true})}))});
 await act(async()=>{await new Promise(resolve=>setTimeout(resolve,30))});
 return{component,update:async content=>{await act(async()=>{component.update(React.createElement(CanvasViewer,{canvas:{...canvas,content},act:async()=>({accepted:true})}))});await act(async()=>{await new Promise(resolve=>setTimeout(resolve,30))})},close:()=>act(async()=>component.unmount())};
}
test('C39H01 long single-line input remains literal without entering auto-detection',async()=>{
 globalThis.__canvas39Highlights=[];const text='a'.repeat(99999),f=await fixture(text);
 try{assert.equal(globalThis.__canvas39Highlights.length,0);assert.ok(JSON.stringify(f.component.toJSON()).includes(text))}finally{await f.close()}
});
test('C39H02 ordinary short code still requests optional highlighting',async()=>{
 globalThis.__canvas39Highlights=[];const text='function finite() { return 42; }',f=await fixture(text);
 try{assert.deepEqual(globalThis.__canvas39Highlights,[text])}finally{await f.close()}
});
test('C39H03 oversized total input and a 1001-character line bypass optional grammars',async()=>{
 for(const text of ['x'.repeat(1001),('x\n').repeat(10001)]){
  globalThis.__canvas39Highlights=[];const f=await fixture(text);
  try{assert.deepEqual(globalThis.__canvas39Highlights,[]);assert.ok(JSON.stringify(f.component.toJSON()).includes(JSON.stringify(text).slice(1,-1)))}finally{await f.close()}
 }
});
test('C39H04 replacement text cannot display the prior highlight',async()=>{
 const f=await fixture('function finite() { return 42; }');
 try{const text='b'.repeat(1001);await f.update(text);const json=JSON.stringify(f.component.toJSON());assert.ok(json.includes(text));assert.ok(!json.includes('hljs-keyword'))}finally{await f.close()}
});
test('C39H05 unavailable highlighting retains exact literal text',async()=>{
 globalThis.__canvas39HighlightFailure=true;
 const text='const source = "東京 🙂";',f=await fixture(text);
 try{const json=JSON.stringify(f.component.toJSON());assert.ok(json.includes(text.replaceAll('"','\\"')));assert.ok(!json.includes('hljs-keyword'))}finally{await f.close();globalThis.__canvas39HighlightFailure=false}
});
test('C39H06 exact modest input and line admission boundaries remain eligible',async()=>{
 for(const text of ['x'.repeat(1000),('x'.repeat(999)+'\n').repeat(20)]){
  assert.ok(text.length<=20000);globalThis.__canvas39Highlights=[];const f=await fixture(text);
  try{assert.deepEqual(globalThis.__canvas39Highlights,[text])}finally{await f.close()}
 }
});