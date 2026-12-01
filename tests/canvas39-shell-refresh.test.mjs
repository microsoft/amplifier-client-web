import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
test.after(()=>vite.close());
const {CanvasVersionLoadProvider,CanvasDocumentRefresh,useCanvasVersionLoad}=await vite.ssrLoadModule('/src/canvas-controls.jsx');
const initial={viewId:'primary',resourceId:'document-a',resourceRevision:'r2',generation:7,selectedVersion:null,latestVersion:2,runningVersion:1,previewRetained:true};
async function controlled(run){
 const before=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 let root,model={...initial},state,setState,pending,calls=[],requests=[],epoch=0;
 function State(){({state:[state,setState]}=useCanvasVersionLoad());return null;}
 const dispatch=(name,args)=>{calls.push({name,args});return new Promise(resolve=>{pending=resolve;requests.push({name,resolve})})};
 const render=()=>React.createElement(CanvasVersionLoadProvider,{view:model},React.createElement(State),React.createElement(CanvasDocumentRefresh,{key:epoch,view:model,dispatch}));
 try{
  await act(async()=>{root=create(render())});
  await act(async()=>setState({selection:JSON.stringify(['document-a',null]),binding:JSON.stringify(['document-a','r2',7]),needsCheck:true,error:'Original Load unknown'}));
  await run({get state(){return state},get model(){return model},calls,
   async refresh(){await act(async()=>{root.root.findByProps({'aria-label':'Refresh document'}).props.onClick()})},
   async patch(patch){await act(async()=>{model={...model,...patch};root.update(render())})},
   async remount(){await act(async()=>{epoch++;root.update(render())})},
   async load(){await act(async()=>{setState(null)});await act(async()=>{root.root.findByProps({className:'a-soft a-canvas-load-version'}).props.onClick()})},
   async set(value){await act(async()=>setState(value))},
   async settle(receipt){await act(async()=>pending(receipt))},
   async settleRequest(index,receipt){await act(async()=>requests[index].resolve(receipt))},
   get refreshBusy(){return root.root.findByProps({'aria-label':'Refresh document'}).props['aria-disabled']},
   get text(){return JSON.stringify(root.toJSON())},
   get alerts(){return root.root.findAllByProps({role:'alert'}).map(n=>n.children.filter(v=>typeof v==='string').join(''))}
  });
 }finally{if(root)await act(async()=>root.unmount());if(before===undefined)delete globalThis.IS_REACT_ACT_ENVIRONMENT;else globalThis.IS_REACT_ACT_ENVIRONMENT=before}
}
for(const [label,extra]of [['refused',{accepted:false}],['unconfirmed',{accepted:true,stateConfirmation:{status:'unconfirmed'}}]])test('Refresh preserves an unknown Load after '+label+' readback',()=>controlled(async h=>{
 await h.refresh();await h.settle({...extra,result:{views:[{...initial}]}});
 assert.equal(h.state?.needsCheck,true,'An unconfirmed/refused read must not unlock Load');
 assert.ok(h.alerts.some(t=>/could not|Could not/.test(t)),'Failed confirmation must be visible');
}));
test('held Refresh cannot clear a newer-generation unknown Load',()=>controlled(async h=>{
 await h.refresh();await h.patch({generation:8,resourceRevision:'r3'});await h.settle({accepted:true,result:{views:[{...initial}]}});
 assert.equal(h.state?.needsCheck,true,'Old generation cannot settle a current unknown Load');
}));
test('Refresh A-to-B-to-A must not revive the first lifetime',()=>controlled(async h=>{
 await h.refresh();await h.patch({resourceId:'document-b'});await h.patch({resourceId:'document-a'});await h.settle({accepted:true,result:{views:[{...initial}]}});
 assert.equal(h.state?.needsCheck,true,'Roundtrip identity must not revive a departed read');
}));
test('confirmed current Refresh is a single passive read and unlocks Load',()=>controlled(async h=>{
 await h.refresh();await h.settle({accepted:true,result:{views:[{...initial}]}});
 assert.equal(h.state,null);assert.deepEqual(h.calls,[{name:'canvas.views.inspect',args:{}}]);
}));
test('Refresh accepts its exact confirmed state published before dispatch returns',()=>controlled(async h=>{
 await h.refresh();await h.patch({generation:8,resourceRevision:'r3',latestVersion:3});await h.settle({accepted:true,result:{views:[{...h.model}]}});
 assert.equal(h.state,null,'The current confirmed successor settles the captured fence');
}));
test('confirmed Load state-before-return clears only its own pending operation',()=>controlled(async h=>{
 await h.load();assert.equal(h.state.pending,true);await h.patch({generation:8,resourceRevision:'r3',previewRetained:false,runningVersion:2});
 await h.settle({accepted:true,result:{...h.model}});assert.equal(h.state,null);
}));
test('unmounted Refresh cannot clear its replacement shared fence',()=>controlled(async h=>{
 await h.refresh();await h.remount();await h.settle({accepted:true,result:{views:[{...initial}]}});
 assert.equal(h.state?.needsCheck,true);
}));
for(const matches of [false,true])test('accepted unconfirmed Load '+(matches?'clears at exact':'retains at nonmatching')+' authoritative state',()=>controlled(async h=>{
 const result={...initial,generation:8,resourceRevision:'loaded-r2',runningVersion:2};
 await h.load();await h.settle({accepted:true,result,stateConfirmation:{status:'unconfirmed'}});
 assert.equal(h.state?.needsCheck,true);
 await h.patch(matches?{generation:8,resourceRevision:'loaded-r2'}:{generation:9,resourceRevision:'unrelated-r4'});
 if(matches)assert.equal(h.state,null);else assert.equal(h.state?.needsCheck,true);
}));
test('held Refresh does not clear a newer unknown operation at the same selection',()=>controlled(async h=>{
 await h.refresh();await h.set({selection:JSON.stringify(['document-a',null]),binding:JSON.stringify(['document-a','r2',7]),needsCheck:true,error:'Newer unknown Load'});
 await h.settle({accepted:true,result:{views:[{...initial}]}});assert.equal(h.state?.error,'Newer unknown Load');
}));
test('a failed Refresh message does not survive a newer view binding',()=>controlled(async h=>{
 await h.refresh();await h.settle({accepted:false});assert.ok(h.alerts.length);
 await h.patch({generation:8,resourceRevision:'r3'});assert.ok(h.alerts.every(text=>!text.includes('Could not refresh')));assert.equal(h.state.needsCheck,true,'Unresolved Load warning must remain');
}));
test('confirmed Load cannot clear a newer shared operation',()=>controlled(async h=>{
 await h.load();await h.set({selection:'newer',needsCheck:true,error:'Newer Load'});
 await h.settle({accepted:true,result:{...initial}});assert.equal(h.state.error,'Newer Load');
}));
for(const oldAccepted of [false,true])test('current binding Refresh starts before departed read settles; old '+(oldAccepted?'success':'refusal')+' cannot release it',()=>controlled(async h=>{
 await h.refresh();
 await h.patch({generation:8,resourceRevision:'r3'});
 assert.equal(h.refreshBusy,false,'Departed pending read is not presented as current');
 const newerLoad={selection:JSON.stringify(['document-a',null]),binding:JSON.stringify(['document-a','r3',8]),needsCheck:true,error:'Current Load unknown'};
 await h.set(newerLoad);
 await h.refresh();
 assert.deepEqual(h.calls,[{name:'canvas.views.inspect',args:{}},{name:'canvas.views.inspect',args:{}}],'Current Refresh must be operative while departed read is held');
 assert.equal(h.refreshBusy,true);assert.match(h.text,/Checking saved content/);
 // Returning the exact successor is intentionally the strongest old success:
 // it must not overwrite B's pending feedback or clear B's captured Load fence.
 await h.settleRequest(0,{accepted:oldAccepted,result:{views:[{...h.model}]}});
 assert.equal(h.refreshBusy,true,'Old finally must not release current pending read');
 assert.match(h.text,/Checking saved content/);assert.equal(h.state,newerLoad,'Old read must not settle the newer Load');
 await h.refresh();assert.equal(h.calls.length,2,'Current pending read prevents duplicate inspect');
 await h.settleRequest(1,{accepted:true,result:{views:[{...h.model}]}});
 assert.equal(h.refreshBusy,false);assert.doesNotMatch(h.text,/Checking saved content|Could not refresh/);
 assert.equal(h.state,null,'Current confirmed read settles its own captured fence');
}));
