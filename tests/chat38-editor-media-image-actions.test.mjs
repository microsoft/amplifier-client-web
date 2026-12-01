// Helper regression complement to actual ArtifactLinks browser generation oracle.
// No primary-view prop swap or direct accepted:false caller is product evidence.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,cacheDir:process.env.AMPLIFIER_TEST_ARTIFACTS+'/image-actions-cache',server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ImageActions}=await vite.ssrLoadModule('/src/image-actions.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;test.after(()=>vite.close());
// Preference starts at zero internally; first resolved allocation is generation1.
const original={viewId:'inline-2966c179-3abf-4f0e-8155-66a927504655',resourceId:'1'.repeat(32),resourceRevision:'a'.repeat(64),generation:1};
const replacement={...original,generation:2};
const accepted={accepted:true,result:{status:'attached',attachmentId:'3'.repeat(32),sent:false}};
const notice=root=>root.root.findAllByProps({role:'status'}).map(node=>node.children.join('')).join(' ');
const draft=root=>root.root.findAllByType('button')[1];
test('C25 normal dispatcher rejection retains current image refusal without false success',async()=>{
 let root;const calls=[];
 try{await act(async()=>root=create(React.createElement(ImageActions,{canvas:original,dispatch:async(action,args)=>{calls.push({action,args});throw Object.assign(Error('Owned fixture rejected'),{status:409,accepted:false})}})));
 await act(async()=>draft(root).props.onClick());assert.match(notice(root),/Owned fixture rejected/);assert.doesNotMatch(notice(root),/Image added/);assert.deepEqual(calls,[{action:'canvas.views.imageDraft',args:original}]);}
 finally{await act(async()=>root?.unmount())}
});
for(const disposition of ['success','error'])test('C25 old '+disposition+' cannot decorate or lock a new generation of the same inline image lease',async()=>{
 let root,release,reject,request,settled=false;const calls=[];const dispatch=(action,args)=>{calls.push({action,args});return new Promise((resolve,fail)=>{release=resolve;reject=fail})};
 const render=canvas=>React.createElement(ImageActions,{canvas,dispatch});
 try{await act(async()=>root=create(render(original)));await act(async()=>{request=draft(root).props.onClick()});assert.equal(draft(root).props.disabled,true);
 await act(async()=>root.update(render(replacement)));assert.equal(draft(root).props.disabled,false,'New generation cannot inherit old busy state');
 await act(async()=>{if(disposition==='success')release(accepted);else reject(Object.assign(Error('Old generation refused'),{status:409}));await request;settled=true});
 assert.equal(notice(root),'');assert.equal(calls.length,1);assert.deepEqual(calls[0].args,original);
 }finally{if(request&&!settled)await act(async()=>{release(accepted);await request});await act(async()=>root?.unmount())}
});
test('C25 current success survives same-generation refresh but clears on an inline generation change',async()=>{
 let root;const render=canvas=>React.createElement(ImageActions,{canvas,dispatch:async()=>accepted});
 try{await act(async()=>root=create(render(original)));await act(async()=>draft(root).props.onClick());assert.match(notice(root),/Image added/);
 await act(async()=>root.update(render({...original})));assert.match(notice(root),/Image added/,'Ordinary refresh must not discard useful current feedback');
 await act(async()=>root.update(render(replacement)));assert.equal(notice(root),'');assert.equal(draft(root).props.disabled,false);
 }finally{await act(async()=>root?.unmount())}
});
