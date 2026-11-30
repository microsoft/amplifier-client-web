import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ComputersProvider,ComputerPicker,ComputerDialogs,ComputerActivity,ComputersSettings,handoffURL,previewImage}=await server.ssrLoadModule('/src/computers.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>server.close());
const target={kind:'browser',id:'profile-a:tab-42',document_id:'doc-8',profile:'profile-a',title:'Draft form',opaque:{generation:3}};
const device={id:'mac',name:'Office Mac',state:'ready',accessMode:'browser-only',canManage:true};
const report=(sid='a',extra={})=>({sessionId:sid,devices:[device],selected:null,activity:{state:'idle'},...extra});
const content=node=>node.children.map(c=>typeof c==='string'?c:content(c)).join('');
const button=(root,label)=>root.root.findAllByType('button').find(n=>content(n)===label);
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no});return {promise,resolve,reject}};
async function fixture(t,{initial=report(),handle=async()=>({}),onShare}={}){
 let root,current=initial,sid=initial.sessionId;const calls=[];
 const dispatch=async(name,args,options)=>{calls.push({name,args,options});return {accepted:true,result:name==='computers.list'?current:await handle(name,args)}};
 const render=()=>React.createElement(ComputersProvider,{state:{selectedSessionId:sid,computers:current},session:{id:sid},act:dispatch,onShare},React.createElement(React.Fragment,null,React.createElement(ComputerPicker),React.createElement(ComputerDialogs),React.createElement(ComputerActivity),React.createElement(ComputersSettings)));
 await act(async()=>{root=create(render(),{createNodeMock:()=>({showModal(){},close(){}})})});
 t.after(()=>act(()=>root.unmount()));
 return {root,calls,set:async(value,nextSid=value.sessionId)=>{current=value;sid=nextSid;await act(()=>root.update(render()))},click:async label=>act(()=>button(root,label).props.onClick())};
}

test('device selection needs no window discovery and optional target passes its complete identity',async t=>{
 const f=await fixture(t,{handle:async(name)=>name==='computers.targets'?{targets:[{target,label:'Draft form',kind:'browser'}]}:report()});
 await f.click('Computer');await f.click('Office MacReady · Browser only');
 assert.deepEqual(f.calls.find(c=>c.name==='computers.select').args,{sessionId:'a',deviceId:'mac'});
 assert.equal(f.calls.some(c=>c.name==='computers.targets'),false);
 await f.click('Computer');await f.click('Choose a window or tab');await f.click('Draft formbrowser');
 assert.deepEqual(f.calls.filter(c=>c.name==='computers.select').at(-1).args,{sessionId:'a',deviceId:'mac',target});
 assert.ok(f.calls.every(c=>!c.name.includes('preview')&&!c.name.includes('call')&&!c.name.includes('native')));
});

test('a late preview is discarded across chat changes, including a return to the same chat',async t=>{
 const pending=deferred(),selected={deviceId:'mac',target};
 const f=await fixture(t,{initial:report('a',{selected}),handle:()=>pending.promise});
 await act(()=>{button(f.root,'View').props.onClick()});
 await f.set(report('b'));await f.set(report('a',{selected}));
 await act(()=>pending.resolve({image:{mimeType:'image/png',data:'cGl4ZWxz'}}));
 assert.equal(f.root.root.findAllByType('img').length,0);
 assert.equal(button(f.root,'View').props.disabled,false);
});

test('Interrupt is dispatched independently while preview waits',async t=>{
 const pending=deferred();
 const f=await fixture(t,{initial:report('a',{selected:{deviceId:'mac',target},activity:{state:'working',canInterrupt:true}}),handle:name=>name==='computers.preview'?pending.promise:{state:'interrupted'}});
 await act(()=>{button(f.root,'View').props.onClick()});
 assert.equal(button(f.root,'Interrupt').props.disabled,false);await f.click('Interrupt');
 assert.equal(f.calls.at(-2).name,'computers.interrupt');
 assert.equal(f.calls.filter(c=>c.name==='computers.preview').length,1);
 await act(()=>pending.resolve({image:{mimeType:'image/png',data:'cGl4ZWxz'}}));
});

test('same connection request is not repeated and ready result closes setup',async t=>{
 const pending=deferred();const f=await fixture(t,{handle:()=>pending.promise});
 await f.click('Connect a computer');const connect=button(f.root,'Connect with Amplifier Reach');
 await act(()=>{connect.props.onClick();connect.props.onClick()});
 assert.equal(f.calls.filter(c=>c.name==='computers.connect').length,1);
 await act(()=>pending.resolve({ready:true,status:'ready'}));
 assert.equal(f.root.root.findAllByType('dialog').length,0);
});

test('late connection handoff cannot overwrite another chat',async t=>{
 const pending=deferred();const f=await fixture(t,{handle:()=>pending.promise});
 await f.click('Connect a computer');await act(()=>{button(f.root,'Connect with Amplifier Reach').props.onClick()});
 await f.set(report('b'));await act(()=>pending.resolve({url:'https://fixture.example/setup',reason:'Old request'}));
 assert.equal(f.root.root.findAllByType('a').length,0);
});

test('view-only share callback runs in the click stack without connecting or previewing',async t=>{
 let inClick=false,shared=false;const f=await fixture(t,{onShare:()=>{assert.equal(inClick,true);shared=true}});
 await f.click('Computer');await act(()=>{inClick=true;button(f.root,'Share screen — view only').props.onClick();inClick=false});
 assert.equal(shared,true);assert.ok(f.calls.every(c=>c.name==='computers.list'));
});

test('a projection for another chat never exposes its target or activity',async t=>{
 const f=await fixture(t,{initial:report('a',{selected:{deviceId:'mac',target},activity:{state:'working',canInterrupt:true}})});
 await f.set(report('a',{selected:{deviceId:'mac',target},activity:{state:'working',canInterrupt:true}}),'b');
 assert.ok(button(f.root,'Computer'));assert.equal(button(f.root,'Interrupt'),undefined);
});

test('handoffs reject executable URLs and preview accepts only bounded image data',()=>{
 for(const url of ['javascript:alert(1)','file:///etc/passwd','https://user:secret@host/','//host/'])assert.equal(handoffURL(url),null);
 assert.equal(handoffURL('https://example.test/setup#one-use'), 'https://example.test/setup#one-use');
 assert.equal(previewImage({mimeType:'text/html',data:'YQ=='}),null);
 assert.equal(previewImage({mimeType:'image/png',data:'!invalid'}),null);
 assert.equal(previewImage({mimeType:'image/png',data:'YQ=='}),'data:image/png;base64,YQ==');
});

test('closing a pending preview discards its eventual image without interrupting work',async t=>{
 const pending=deferred();const f=await fixture(t,{initial:report('a',{selected:{deviceId:'mac',target}}),handle:()=>pending.promise});
 await act(()=>{button(f.root,'View').props.onClick()});
 assert.equal(button(f.root,'Close view').props.disabled,false);await f.click('Close view');
 await act(()=>pending.resolve({image:{mimeType:'image/png',data:'cGl4ZWxz'}}));
 assert.equal(f.root.root.findAllByType('img').length,0);assert.equal(f.calls.some(c=>c.name==='computers.interrupt'),false);
});


test('unfinished setup shows its actual next step and unknown access is not full access',async t=>{
 const f=await fixture(t,{initial:report('a',{devices:[{...device,accessMode:null,state:'needs_setup'}]}),handle:async()=>({ready:false,error:{message:'Enable Screen Recording on this Mac.'}})});
 assert.ok(f.root.root.findAllByType('p').some(n=>content(n).includes('Access not confirmed')));
 await f.click('Connect a computer');await f.click('Connect with Amplifier Reach');
 assert.ok(f.root.root.findAllByType('p').some(n=>content(n)==='Enable Screen Recording on this Mac.'));
 assert.equal(f.root.root.findAllByType('a').length,0);
});

test('native setup does not block selecting a connected computer for browser work',async t=>{
 const f=await fixture(t,{initial:report('a',{devices:[{...device,state:'needs_setup'}]}),handle:async()=>report()});
 await f.click('Computer');
 const pick=button(f.root,'Office MacSome access needs setup · Browser only');
 assert.equal(pick.props.disabled,false);
 assert.ok(button(f.root,'Choose a window or tab'));
 assert.ok(button(f.root,'Finish setup'));
 await act(()=>pick.props.onClick());
 assert.deepEqual(f.calls.find(c=>c.name==='computers.select').args,{sessionId:'a',deviceId:'mac'});
});
