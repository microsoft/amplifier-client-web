import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {UpdateAction,UpdateActionContext,useUpdateAction}=await server.ssrLoadModule('/src/update-restart.jsx');
function SettingsAction({updates,act,visible=true}){
 const operation=useUpdateAction({updates,act});
 return React.createElement(UpdateActionContext.Provider,{value:operation},visible?React.createElement(UpdateAction):null);
}
test.after(()=>server.close());
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const target={hostInstanceId:'host-one',revision:'a'.repeat(40),generation:'b'.repeat(32),attemptId:'attempt-one'};
const ready={target,phase:'ready',impact:'host-restart',canApply:true,canWait:false,canSuspend:false,canCancelWait:false,blockingWorkCount:0};
const busy={...ready,canApply:false,canWait:true,blockingWorkCount:2};
const waiting={...busy,phase:'waiting',requestId:'wait-one',cancelTarget:{...target,requestId:'wait-one'},canWait:false,canCancelWait:true};
const text=node=>typeof node==='string'?node:(node.children||[]).map(text).join('');
const button=(root,label)=>root.root.findAllByType('button').find(row=>row.props['aria-label']===label||text(row)===label);

test('observing ready updates and rerendering never starts maintenance',async()=>{
 const calls=[],dispatch=(...args)=>calls.push(args);let root;
 await act(async()=>{root=create(React.createElement(SettingsAction,{updates:{updateAction:ready},act:dispatch}))});
 await act(async()=>root.update(React.createElement(SettingsAction,{updates:{updateAction:{...ready}},act:dispatch})));
 assert.deepEqual(calls,[]);assert.equal(root.root.findAllByType('dialog').length,0);
 await act(async()=>root.unmount());
});

test('an unavailable prepared target does not advertise an update-ready action',async()=>{
 const calls=[];let root;
 await act(async()=>{root=create(React.createElement(SettingsAction,{updates:{updateAction:{...ready,phase:'unavailable',canApply:false}},act:(...args)=>calls.push(args)}))});
 assert.equal(root.toJSON(),null);assert.deepEqual(calls,[]);
 await act(async()=>root.unmount());
});

test('Settings update action is one click with exact target and no confirmation or repeated effect',async()=>{
 const calls=[];let root,finish;
 const dispatch=(...args)=>{calls.push(args);return new Promise(resolve=>finish=resolve)};
 await act(async()=>{root=create(React.createElement(SettingsAction,{updates:{updateAction:ready},act:dispatch}))});
 const click=button(root,'Update Amplifier').props.onClick;
 await act(async()=>{click();click()});
 assert.deepEqual(calls,[['updates.waitForIdle',target,{propagateError:true}]]);
 await act(async()=>finish({accepted:true,requestId:'wait-one'}));
 await act(async()=>click());assert.equal(calls.length,1);
 await act(async()=>root.unmount());
});

test('busy gesture presents supported choices; Cancel is not chat cancellation or a maintenance effect',async()=>{
 const calls=[];let root;
 await act(async()=>{root=create(React.createElement(SettingsAction,{updates:{updateAction:busy},act:(...args)=>calls.push(args)}))});
 await act(async()=>button(root,'Update Amplifier').props.onClick());
 assert.ok(button(root,'Update when idle'));assert.equal(button(root,'Suspend and update'),undefined);
 assert.equal(button(root,'Update when idle').props.autoFocus,true);
 assert.deepEqual(calls,[]);
 await act(async()=>button(root,'Cancel').props.onClick());
 assert.equal(root.root.findAllByType('dialog').length,0);assert.deepEqual(calls,[]);
 await act(async()=>root.unmount());
});

for(const [label,actionName] of [['Update when idle','updates.waitForIdle'],['Suspend and update','updates.safeResume']])test(`${label} submits once and never invokes force restart`,async()=>{
 const calls=[];let root;
 await act(async()=>{root=create(React.createElement(SettingsAction,{updates:{updateAction:{...busy,canSuspend:true}},act:async(...args)=>{calls.push(args);return{accepted:true,requestId:'wait-one'}}}))});
 await act(async()=>button(root,'Update Amplifier').props.onClick());
 const click=button(root,label).props.onClick;
 await act(async()=>{await Promise.all([click(),click()])});
 assert.deepEqual(calls,[[actionName,target,{propagateError:true}]]);
 assert.equal(root.root.findAllByType('dialog').length,0);
 await act(async()=>root.unmount());
});

test('cancel waiting update echoes its exact saved request and never sends held chat input',async()=>{
 const calls=[];let root;
 await act(async()=>{root=create(React.createElement(SettingsAction,{updates:{updateAction:waiting},act:async(...args)=>{calls.push(args);return{accepted:true,requestId:'cancel-one'}}}))});
 await act(async()=>button(root,'Cancel update').props.onClick());
 assert.deepEqual(calls,[['updates.cancelWait',{...target,requestId:'wait-one'},{propagateError:true}]]);
 assert.equal(button(root,'Cancel update').props.disabled,true);
 await act(async()=>root.unmount());
});

for(const field of ['hostInstanceId','revision','generation','attemptId'])test(`changed ${field} invalidates a retained gesture`,async()=>{
 const calls=[];let root;
 const dispatch=async(...args)=>{calls.push(args);return{accepted:true,requestId:'new'}};
 await act(async()=>{root=create(React.createElement(SettingsAction,{updates:{updateAction:ready},act:dispatch}))});
 const stale=button(root,'Update Amplifier').props.onClick,next={...ready,target:{...target,[field]:'different'}};
 await act(async()=>root.update(React.createElement(SettingsAction,{updates:{updateAction:next},act:dispatch})));
 await act(async()=>stale());assert.deepEqual(calls,[]);
 await act(async()=>button(root,'Update Amplifier').props.onClick());
 assert.deepEqual(calls,[['updates.waitForIdle',next.target,{propagateError:true}]]);
 await act(async()=>root.unmount());
});

for(const outcome of ['transport','missing','malformed'])test(`${outcome} outcome stays unknown and cannot replay on rerender`,async()=>{
 const calls=[];let root;
 const dispatch=async(...args)=>{calls.push(args);if(outcome==='transport')throw Error('lost response');return outcome==='malformed'?{accepted:true}:undefined};
 const view=()=>React.createElement(SettingsAction,{updates:{updateAction:{...ready}},act:dispatch});
 await act(async()=>{root=create(view())});const click=button(root,'Update Amplifier').props.onClick;
 await act(async()=>click());assert.match(JSON.stringify(root.toJSON()),/outcome is unknown/);
 await act(async()=>root.update(view()));await act(async()=>click());assert.equal(calls.length,1);
 await act(async()=>root.unmount());
});

test('new blocking work invalidates an old one-click gesture without losing the current busy choice',async()=>{
 const calls=[];let root;
 const dispatch=async(...args)=>{calls.push(args);return{accepted:true,requestId:'wait-one'}};
 await act(async()=>{root=create(React.createElement(SettingsAction,{updates:{updateAction:ready},act:dispatch}))});
 const stale=button(root,'Update Amplifier').props.onClick;
 await act(async()=>root.update(React.createElement(SettingsAction,{updates:{updateAction:busy},act:dispatch})));
 await act(async()=>stale());assert.deepEqual(calls,[]);
 await act(async()=>button(root,'Update Amplifier').props.onClick());
 assert.ok(button(root,'Update when idle'));assert.deepEqual(calls,[]);
 await act(async()=>root.unmount());
});

test('capability changes do not unlock an uncertain request for the same candidate',async()=>{
 const calls=[];let root;
 const dispatch=async(...args)=>{calls.push(args);throw Error('lost reply')};
 await act(async()=>{root=create(React.createElement(SettingsAction,{updates:{updateAction:ready},act:dispatch}))});
 const stale=button(root,'Update Amplifier').props.onClick;
 await act(async()=>stale());
 await act(async()=>root.update(React.createElement(SettingsAction,{updates:{updateAction:busy},act:dispatch})));
 assert.match(JSON.stringify(root.toJSON()),/Update status needs checking/);
 assert.equal(button(root,'Update Amplifier'),undefined);assert.equal(button(root,'Update when idle'),undefined);
 await act(async()=>stale());assert.equal(calls.length,1);
 await act(async()=>root.unmount());
});

for(const outcome of ['pending','unknown','accepted'])test(`closing Settings retains the ${outcome} request until the host changes its observation`,async()=>{
 const calls=[];let root,finish;
 const dispatch=(...args)=>{calls.push(args);return new Promise(resolve=>{finish=resolve})};
 const view=(visible,action=ready)=>React.createElement(SettingsAction,{updates:{updateAction:action},act:dispatch,visible});
 await act(async()=>{root=create(view(true))});
 const stale=button(root,'Update Amplifier').props.onClick;
 await act(async()=>stale());await act(async()=>root.update(view(false)));
 assert.equal(root.toJSON(),null);assert.equal(calls.length,1);
 if(outcome!=='pending')await act(async()=>finish(outcome==='accepted'?{accepted:true,requestId:'wait-one'}:undefined));
 await act(async()=>root.update(view(true)));
 assert.equal(button(root,'Update Amplifier'),undefined);
 assert.match(JSON.stringify(root.toJSON()),outcome==='unknown'?/Update status needs checking/:/Update requested/);
 await act(async()=>stale());assert.equal(calls.length,1);
 await act(async()=>root.update(view(false,waiting)));await act(async()=>root.update(view(true,waiting)));
 assert.ok(button(root,'Cancel update'));assert.equal(button(root,'Update Amplifier'),undefined);
 assert.doesNotMatch(JSON.stringify(root.toJSON()),/outcome is unknown/);
 if(outcome==='pending')await act(async()=>finish(undefined));
 assert.doesNotMatch(JSON.stringify(root.toJSON()),/outcome is unknown/,'late reply cannot replace the host observation');
 await act(async()=>root.unmount());
});

test('authoritative waiting observation resolves uncertainty and offers only cancellation of that wait',async()=>{
 const calls=[];let root;
 const dispatch=async(...args)=>{calls.push(args);if(calls.length===1)throw Error('lost reply');return{accepted:true,requestId:'cancel-one'}};
 await act(async()=>{root=create(React.createElement(SettingsAction,{updates:{updateAction:ready},act:dispatch}))});
 await act(async()=>button(root,'Update Amplifier').props.onClick());
 await act(async()=>root.update(React.createElement(SettingsAction,{updates:{updateAction:waiting},act:dispatch})));
 assert.doesNotMatch(JSON.stringify(root.toJSON()),/outcome is unknown/);
 await act(async()=>button(root,'Cancel update').props.onClick());
 assert.deepEqual(calls.map(row=>row[0]),['updates.waitForIdle','updates.cancelWait']);
 await act(async()=>root.unmount());
});

test('an obsolete asynchronous refusal cannot label or unlock another selected update',async()=>{
 const calls=[],complete=[];let root;
 const dispatch=(...args)=>{calls.push(args);return new Promise(resolve=>complete.push(resolve))};
 await act(async()=>{root=create(React.createElement(SettingsAction,{updates:{updateAction:ready},act:dispatch}))});
 await act(async()=>button(root,'Update Amplifier').props.onClick());
 const next={...ready,target:{...target,attemptId:'new'}};
 await act(async()=>root.update(React.createElement(SettingsAction,{updates:{updateAction:next},act:dispatch})));
 await act(async()=>button(root,'Update Amplifier').props.onClick());
 await act(async()=>complete[0]({accepted:false,error:'Obsolete refusal'}));
 assert.doesNotMatch(JSON.stringify(root.toJSON()),/Obsolete refusal/);
 await act(async()=>complete[1]({accepted:true,requestId:'new'}));
 assert.equal(calls.length,2);await act(async()=>root.unmount());
});

test('Escape closes only the chooser and repeated Return does not approve a new choice',async()=>{
 const calls=[];let root;
 await act(async()=>{root=create(React.createElement(SettingsAction,{updates:{updateAction:busy},act:(...args)=>calls.push(args)}))});
 await act(async()=>button(root,'Update Amplifier').props.onClick());
 const dialog=root.root.findByType('dialog');let prevented=0,stopped=0;
 dialog.props.onKeyDown({key:'Enter',repeat:true,preventDefault(){prevented++},stopPropagation(){stopped++}});
 assert.equal(prevented,1);assert.equal(stopped,1);
 await act(async()=>dialog.props.onCancel({preventDefault(){prevented++}}));
 assert.equal(root.root.findAllByType('dialog').length,0);assert.deepEqual(calls,[]);
 await act(async()=>root.unmount());
});
