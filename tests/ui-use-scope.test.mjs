// Former UI-use preference tests now exercise current Computers conversation binding.
// Per-chat/workspace/global browser preferences were retired, not renamed to device grants.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ComputersProvider,ComputersSettings,ComputerPicker,ComputerDialogs}=await vite.ssrLoadModule('/src/computers.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;test.after(()=>vite.close());
const text=n=>typeof n==='string'?n:Array.isArray(n)?n.map(text).join(''):(n?.children||[]).map(text).join('');
const button=(root,name)=>root.root.findAllByType('button').find(n=>text(n)===name);
const report=(sid,name='Current computer')=>({sessionId:sid,devices:[{id:'device',name,state:'ready',accessMode:'browser-only',canManage:true}],selected:null,activity:{state:'idle'}});
const children=React.createElement(React.Fragment,null,React.createElement(ComputersSettings),React.createElement(ComputerPicker),React.createElement(ComputerDialogs));
for(const explicit of [true,false])test(`Computers ${explicit?'explicit':'selected fallback'} identity is used for list and management`,async()=>{
 const calls=[],sid=explicit?'explicit-chat':'selected-chat';let root;
 const send=async(name,args)=>{calls.push({name,args});return {accepted:true,result:name==='computers.list'?report(args.sessionId):{url:'https://reach.invalid/settings',kind:'reach-manage'}}};
 try{
  await act(async()=>{root=create(React.createElement(ComputersProvider,{state:{selectedSessionId:'selected-chat'},session:explicit?{id:sid}:undefined,act:send},children))});
  assert.deepEqual(calls,[{name:'computers.list',args:{sessionId:sid}}]);
  assert.equal(root.root.findAllByType('select').length,0,'Retired preference scopes are not a Computers permission editor');
  assert.equal(root.root.findAllByType('input').length,0);
  await act(async()=>button(root,'Manage in Amplifier Reach ').props.onClick());
  assert.deepEqual(calls.find(c=>c.name==='computers.manage'),{name:'computers.manage',args:{sessionId:sid,deviceId:'device',section:'settings'}});
  assert.ok(calls.every(c=>['computers.list','computers.manage'].includes(c.name)));
 }finally{await act(async()=>root?.unmount())}
});
test('Computers settings without a chat reads no session and exposes no chat picker or screen grant',async()=>{
 const calls=[];let root;
 try{
  await act(async()=>{root=create(React.createElement(ComputersSettings,{state:{},act:async(name,args)=>{calls.push({name,args});return {accepted:true,result:report(null)}}}))});
  assert.deepEqual(calls,[{name:'computers.list',args:{}}]);
  await act(async()=>button(root,'Connect a computer').props.onClick());
  assert.ok(button(root,'Connect with Amplifier Reach'));
  assert.equal(button(root,'Share screen — view only'),undefined);
  assert.equal(root.root.findAllByProps({className:'a-computer-picker'}).length,0);
  assert.ok(!/Capture desktop|Save preference|Action selection|Install native/.test(text(root.toJSON())));
  assert.equal(calls.length,1,'Opening setup alone changes no access');
 }finally{await act(async()=>root?.unmount())}
});
test('late old list cannot replace a new conversation computer projection',async()=>{
 let release,root,sid='old';const calls=[];
 const send=async(name,args)=>{calls.push({name,args});return {accepted:true,result:args.sessionId==='old'?await new Promise(r=>release=r):report(args.sessionId,'New computer')}};
 const render=()=>React.createElement(ComputersProvider,{state:{selectedSessionId:sid},act:send},children);
 try{
  await act(async()=>{root=create(render())});sid='new';await act(async()=>root.update(render()));
  await act(async()=>release(report('old','Stale computer')));
  assert.match(text(root.toJSON()),/New computer/);assert.doesNotMatch(text(root.toJSON()),/Stale computer/);
  assert.deepEqual(calls.map(c=>c.args.sessionId),['old','new']);
 }finally{await act(async()=>root?.unmount())}
});
for(const destination of ['new',null])test(`pending management does not publish handoff or refresh after leaving for ${destination||'no chat'}`,async()=>{
 let release,root,sid='old';const calls=[];
 const send=async(name,args)=>{calls.push({name,args});return {accepted:true,result:name==='computers.list'?report(args.sessionId||null):await new Promise(r=>release=r)}};
 const render=()=>React.createElement(ComputersProvider,{state:{selectedSessionId:sid},act:send},children);
 try{
  await act(async()=>{root=create(render())});let pending;
  await act(async()=>{pending=button(root,'Manage in Amplifier Reach ').props.onClick()});
  sid=destination;await act(async()=>root.update(render()));const count=calls.length;
  await act(async()=>{release({url:'https://stale.invalid/',kind:'reach-manage'});await pending});
  assert.equal(calls.length,count,'Departed completion sends no refresh');
  assert.equal(root.root.findAllByType('a').length,0,'Old handoff is not presented under a new binding');
 }finally{await act(async()=>root?.unmount())}
});
