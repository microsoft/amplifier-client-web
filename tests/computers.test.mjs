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
const client={historyScope:'installation-owner',hostInstanceId:'host-one',id:'browser-one'};
const connection=(id,value={},state='completed')=>({...value,request:{id,state}});
let storage;
test.beforeEach(()=>{storage=new Map();globalThis.sessionStorage={getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)}});
async function fixture(t,{initial=report(),handle=async()=>({}),onShare,menu=false,onChoose}={}){
 let root,current=initial,sid=initial.sessionId,auth=client;const calls=[];
 const dispatch=async(name,args,options)=>{calls.push({name,args,options});return {accepted:true,result:name==='computers.list'?current:await handle(name,args,options)}};
 const render=()=>React.createElement(ComputersProvider,{state:{client:auth,selectedSessionId:sid,computers:current},session:sid?{id:sid}:undefined,act:dispatch,onShare},React.createElement(React.Fragment,null,React.createElement(ComputerPicker,{menu,onChoose}),React.createElement(ComputerDialogs),React.createElement(ComputerActivity),React.createElement(ComputersSettings)));
 await act(async()=>{root=create(render(),{createNodeMock:()=>({showModal(){},close(){}})})});
 t.after(()=>act(()=>root.unmount()));
 return {get root(){return root},calls,set:async(value,nextSid=value.sessionId)=>{current=value;sid=nextSid;await act(()=>root.update(render()))},setClient:async value=>{auth=value;await act(()=>root.update(render()))},remount:async()=>{await act(()=>root.unmount());await act(()=>{root=create(render(),{createNodeMock:()=>({showModal(){},close(){}})})})},click:async label=>act(()=>button(root,label).props.onClick())};
}

test('composer Add disables Choose computer before a chat starts, enables Connect when no device exists, and enables Choose in active chats',async t=>{
 let closed=0;
 const render=(initial,onChoose)=>fixture(t,{initial,menu:true,onChoose});
 const draftWithDevice=await render(report(null));
 const chooseDraft=button(draftWithDevice.root,'Choose computer…');
 assert.equal(chooseDraft.type,'button');
 assert.equal(chooseDraft.props.disabled,true);
 assert.equal(chooseDraft.props.title,'Available after this chat starts');
 assert.equal(draftWithDevice.root.root.findAllByProps({'aria-label':'Computer'}).length,0,'The menu entry is not a persistent composer selector');
 const active=await render(report('a'),()=>{closed+=1});
 const chooseActive=button(active.root,'Choose computer…');
 assert.equal(chooseActive.props.disabled,undefined);
 await active.click('Choose computer…');
 assert.equal(closed,1);
 assert.equal(active.root.root.findByProps({id:'computer-dialog-title'}).children.join(''),'Where should I work?');
 const empty=await render({...report(null),devices:[]},()=>{closed+=1});
 assert.equal(button(empty.root,'Choose computer…'),undefined);
 assert.equal(button(empty.root,'Connect a computer…').type,'button');
 await empty.click('Connect a computer…');
 assert.equal(closed,2);
 assert.equal(empty.root.root.findByProps({id:'computer-dialog-title'}).children.join(''),'Connect a computer');
 assert.equal(draftWithDevice.calls.some(call=>call.name==='computers.select'),false);
});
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
 const id=f.calls.find(c=>c.name==='computers.connect').options.id;
 assert.equal(JSON.parse([...storage.values()][0]).id,id);
 await act(()=>pending.resolve(connection(id,{ready:true,status:'ready'})));
 assert.equal(f.root.root.findAllByType('dialog').length,0);
 assert.equal(storage.size,0);
});

test('late connection handoff cannot overwrite another chat',async t=>{
 const pending=deferred();const f=await fixture(t,{handle:()=>pending.promise});
 await f.click('Connect a computer');await act(()=>{button(f.root,'Connect with Amplifier Reach').props.onClick()});
 const id=f.calls.find(c=>c.name==='computers.connect').options.id;
 await f.set(report('b'));await act(()=>pending.resolve(connection(id,{url:'https://fixture.example/setup',reason:'Old request'})));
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
 const f=await fixture(t,{initial:report('a',{devices:[{...device,accessMode:null,state:'needs_setup'}]}),handle:async(name,args,options)=>connection(options.id,{ready:false,error:{message:'Enable Screen Recording on this Mac.'}})});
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

test('lost Connect reply survives reload and host restart; only original status is read',async t=>{
 let id;
 const f=await fixture(t,{handle:async(name,args,options)=>{
  if(name==='computers.connect'){id=options.id;assert.equal(JSON.parse([...storage.values()][0]).id,id);throw Error('Lost reply')}
  assert.equal(name,'computers.status');assert.deepEqual(args,{requestId:id,sessionId:'a'});
  return {connectionRequest:connection(id,{ready:false},'unknown'),connectionObservation:{ready:true}};
 }});
 await f.click('Connect a computer');await f.click('Connect with Amplifier Reach');
 assert.equal(storage.size,1);await f.set(report('b'));
 await f.setClient({...client,hostInstanceId:'host-two',id:'browser-two'});await f.remount();
 await f.click('Connect a computer');await f.click('Check connection');
 assert.equal(f.calls.filter(c=>c.name==='computers.connect').length,1);
 assert.equal(f.root.root.findAllByType('dialog').length,0);
 assert.equal(storage.size,1,'ready observation does not fabricate original completion');
 assert.equal(f.root.root.findAllByProps({role:'alert'}).length,0);
});

test('authoritative completion clears reference; explicit later setup uses a new ID',async t=>{
 const ids=[];let settled=false;
 const f=await fixture(t,{handle:async(name,args,options)=>{
  if(name==='computers.connect'){ids.push(options.id);return connection(options.id,{ready:false,error:{message:'Computer access was declined.'}},settled?'completed':'unknown')}
  return {connectionRequest:connection(args.requestId,{ready:false,error:{message:'Computer access was declined.'}}),connectionObservation:{ready:false}};
 }});
 await f.click('Connect a computer');await f.click('Connect with Amplifier Reach');
 assert.ok(button(f.root,'Check connection'));await f.click('Check connection');assert.equal(storage.size,0);
 settled=true;await f.click('Connect with Amplifier Reach');assert.equal(ids.length,2);assert.notEqual(ids[0],ids[1]);
});

test('changed, missing, deleted and malformed original results never reopen Connect',async t=>{
 let status;
 const f=await fixture(t,{handle:async(name,args,options)=>{
  if(name==='computers.connect')return connection(options.id,{},'unknown');
  if(status instanceof Error)throw status;
  return status;
 }});
 await f.click('Connect a computer');await f.click('Connect with Amplifier Reach');
 for(const value of [null,{},new Error('404 missing'),new Error('409 deleted'),{connectionRequest:connection(crypto.randomUUID(),{ready:true})}]){
  status=value;await f.click('Check connection');assert.equal(storage.size,1);assert.ok(button(f.root,'Check connection'));
 }
 assert.equal(f.calls.filter(c=>c.name==='computers.connect').length,1);
});

test('another account cannot read a saved connection request; original account can recover',async t=>{
 const f=await fixture(t,{handle:async(name,args,options)=>connection(options.id,{},'unknown')});
 await f.click('Connect a computer');await f.click('Connect with Amplifier Reach');
 await f.setClient({...client,historyScope:'other-owner'});await f.click('Connect a computer');
 assert.ok(button(f.root,'Connect with Amplifier Reach'));assert.equal(f.calls.some(c=>c.name==='computers.status'),false);
 await f.setClient(client);await f.click('Connect a computer');assert.ok(button(f.root,'Check connection'));
});

test('unreadable saved reference and unavailable storage refuse setup without changing data',async t=>{
 const key='amplifier.computers.pending.v1:'+client.historyScope;
 storage.set(key,'broken');const f=await fixture(t);await f.click('Connect a computer');
 assert.equal(button(f.root,'Check connection').props.disabled,true);assert.equal(storage.get(key),'broken');
 assert.equal(f.calls.some(c=>c.name==='computers.connect'),false);
 storage.delete(key);await f.remount();globalThis.sessionStorage.setItem=()=>{throw Error('Unavailable')};
 await f.click('Connect a computer');await f.click('Connect with Amplifier Reach');
 assert.equal(f.calls.some(c=>c.name==='computers.connect'),false);
});

test('delayed old result cannot clear a different saved request',async t=>{
 const pending=deferred(),f=await fixture(t,{handle:()=>pending.promise});
 await f.click('Connect a computer');await act(()=>{button(f.root,'Connect with Amplifier Reach').props.onClick()});
 const key=[...storage.keys()][0],reference=JSON.parse(storage.get(key)),replacement={...reference,id:crypto.randomUUID()};
 storage.set(key,JSON.stringify(replacement));await act(()=>pending.resolve(connection(reference.id,{ready:true})));
 assert.deepEqual(JSON.parse(storage.get(key)),replacement);
 assert.equal(f.calls.filter(c=>c.name==='computers.connect').length,1);
});


test('same ID with a changed saved target cannot be cleared by a late result',async t=>{
 const pending=deferred(),f=await fixture(t,{handle:()=>pending.promise});
 await f.click('Connect a computer');await act(()=>{button(f.root,'Connect with Amplifier Reach').props.onClick()});
 const key=[...storage.keys()][0],reference=JSON.parse(storage.get(key)),replacement={...reference,deviceId:'another-device'};
 storage.set(key,JSON.stringify(replacement));await act(()=>pending.resolve(connection(reference.id,{ready:true})));
 assert.deepEqual(JSON.parse(storage.get(key)),replacement);
 assert.equal(f.root.root.findAllByType('dialog').length,1);
});

test('a retained no-effect refusal permits a new explicit choice without replaying setup',async t=>{
 const ids=[];
 const f=await fixture(t,{handle:async(name,args,options)=>{
  ids.push(options.id);
  return connection(options.id,{ready:false,status:'not_started',effect:'none',
   error:{code:'computer_not_configured',message:'Choose a configured computer before connecting.'}});
 }});
 await f.click('Connect a computer');await f.click('Connect with Amplifier Reach');
 assert.equal(storage.size,0);assert.equal(ids.length,1);
 assert.ok(f.root.root.findAllByType('p').some(n=>content(n)==='Choose a configured computer before connecting.'));
 await f.click('Connect with Amplifier Reach');assert.equal(ids.length,2);assert.notEqual(ids[0],ids[1]);
});

test('unrelated computer failures keep their own recovery while Connect is uncertain',async t=>{
 const f=await fixture(t,{initial:report('a',{selected:{deviceId:'mac',target},activity:{state:'working',canInterrupt:true}}),handle:async(name,args,options)=>{
  if(name==='computers.connect')return connection(options.id,{},'unknown');
  throw Error('Interrupt could not be confirmed.');
 }});
 await f.click('Connect a computer');await f.click('Connect with Amplifier Reach');
 await act(()=>f.root.root.findByProps({'aria-label':'Close computer chooser'}).props.onClick());
 await f.click('Interrupt');assert.ok(button(f.root,'Refresh computer status'));
 assert.equal(button(f.root,'Check connection'),undefined);assert.equal(storage.size,1);
});

test('integrated Amplifier host uses seamless computer access copy without Reach plumbing',async t=>{
 const calls=[];
 let root;
 await act(async()=>{
  root=create(React.createElement(ComputersSettings,{
   state:{selectedSessionId:'a',client},session:{id:'a'},integrated:true,
   act:async(name,args,options)=>{
    calls.push({name,args,options});
    if(name==='computers.list')return {accepted:true,result:report('a',{devices:[]})};
    return {accepted:true,result:connection(options.id,{ready:false,url:'https://reach.invalid/setup'})};
   }
  }),{createNodeMock:()=>({showModal(){},close(){}})});
 });
 t.after(()=>act(()=>root.unmount()));
 await act(async()=>{button(root,'Set up computer access…').props.onClick()});
 assert.ok(button(root,'Connect this computer'));
 assert.equal(button(root,'Connect with Amplifier Reach'),undefined);
 await act(async()=>{await button(root,'Connect this computer').props.onClick()});
 const text=content(root.root.findByType('dialog'));
 assert.match(text,/Open computer setup/);
 assert.doesNotMatch(text,/Amplifier Reach/);
});

test('Settings browser default toggle dispatches computers.setClientDefault distinctly from composer selection',async t=>{
 let currentDefault=null;
 const offline={id:'desk',name:'Desk PC',state:'offline',accessMode:'full-computer',canManage:false};
 const f=await fixture(t,{
  initial:report('a',{devices:[device,offline],clientDefaultDeviceId:null}),
  handle:async(name,args)=>{
   if(name==='computers.setClientDefault'){
    currentDefault=args.deviceId;
    const next=report('a',{devices:[device,offline],clientDefaultDeviceId:currentDefault});
    await f.set(next);
    return next;
   }
   return report('a',{devices:[device,offline],clientDefaultDeviceId:currentDefault});
  }
 });
 const defaultButtons=f.root.root.findAllByType('button').filter(n=>content(n)==='Use as default for this browser');
 assert.equal(defaultButtons.length,2);
 assert.equal(defaultButtons[0].props['aria-pressed'],false);
 assert.equal(defaultButtons[0].props.disabled,false);
 assert.equal(defaultButtons[1].props.disabled,true,'offline non-default device disables setting default');

 await act(async()=>{await defaultButtons[0].props.onClick()});
 const setCall=f.calls.find(c=>c.name==='computers.setClientDefault');
 assert.deepEqual(setCall.args,{sessionId:'a',deviceId:'mac'});
 assert.equal(f.calls.some(c=>c.name==='computers.select'),false,'browser default is distinct from conversation pick');
 assert.ok(f.root.root.findAllByType('p').some(n=>content(n)==='Default for this browser'));
 const clearBtn=button(f.root,'Clear browser default');
 assert.equal(clearBtn.props['aria-pressed'],true);
 assert.equal(clearBtn.props.disabled,false);

 // Even if the default computer goes offline, the owner can still clear the browser default.
 await f.set(report('a',{devices:[{...device,state:'offline',canManage:false},offline],clientDefaultDeviceId:'mac'}));
 const clearOffline=button(f.root,'Clear browser default');
 assert.equal(clearOffline.props.disabled,false);
 await act(async()=>{await clearOffline.props.onClick()});
 assert.deepEqual(f.calls.filter(c=>c.name==='computers.setClientDefault').at(-1).args,{sessionId:'a',deviceId:null});
 assert.equal(button(f.root,'Clear browser default'),undefined);
});

test('Settings browser default toggle works without an active chat and surfaces server errors truthfully',async t=>{
 const f=await fixture(t,{
  initial:report(null,{devices:[device],clientDefaultDeviceId:null}),
  handle:async(name)=>{
   if(name==='computers.setClientDefault')throw Error('Connect and verify this computer first.');
   return report(null,{devices:[device],clientDefaultDeviceId:null});
  }
 });
 await act(async()=>{await button(f.root,'Use as default for this browser').props.onClick()});
 const setCall=f.calls.find(c=>c.name==='computers.setClientDefault');
 assert.deepEqual(setCall.args,{deviceId:'mac'});
 assert.ok(f.root.root.findAllByProps({role:'alert'}).some(n=>content(n).includes('Connect and verify this computer first.')));
 assert.equal(button(f.root,'Clear browser default'),undefined);
});
