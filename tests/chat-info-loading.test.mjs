import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ChatPages}=await server.ssrLoadModule('/src/chat-pages.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>server.close());
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return{promise,resolve,reject}};
const text=node=>typeof node==='string'?node:(node?.children||[]).map(text).join('');
const locations=root=>root.root.findAllByType('details').find(node=>text(node).startsWith('Locations & identifiers'));
const render=(id,dispatch)=>React.createElement(ChatPages,{page:'session-details',state:{view:{}},session:{id,status:'idle',workspace:'/synthetic/'+id},act:dispatch,open:()=>{}});

test('expanded locations has a named pending status, clears it when exact locations arrive',async()=>{
 const request=deferred();let root;
 await act(async()=>{root=create(render('one',action=>action==='session.inspect'?request.promise:Promise.resolve({accepted:true})))});
 assert.match(text(locations(root)),/Reading saved locations/);
 assert.equal(locations(root).props['aria-busy'],true);
 assert.equal(locations(root).findAllByProps({role:'status'}).length,1);
 await act(async()=>request.resolve({accepted:true,result:{historyDirectory:'/synthetic/history/one',executionDirectory:'/synthetic/execute/one'}}));
 assert.doesNotMatch(text(locations(root)),/Reading saved locations/);
 assert.equal(locations(root).props['aria-busy'],undefined);
 assert.match(text(locations(root)),/\/synthetic\/history\/one/);
 await act(async()=>root.unmount());
});
for(const refusal of [false,true])test(`locations ${refusal?'refusal':'failure'} ends pending state with an alert`,async()=>{
 const request=deferred();let root;
 await act(async()=>{root=create(render('one',action=>action==='session.inspect'?request.promise:Promise.resolve({accepted:true})))});
 await act(async()=>{if(refusal)request.resolve({accepted:false,error:'Synthetic locations refused'});else request.reject(Error('Synthetic locations unavailable'))});
 assert.equal(locations(root).props['aria-busy'],undefined);
 assert.doesNotMatch(text(locations(root)),/Reading saved locations/);
 assert.equal(locations(root).findAllByProps({role:'alert'}).length,1);
 assert.match(text(locations(root)),/Synthetic locations/);
 await act(async()=>root.unmount());
});
test('a new chat gets its own pending state and no departed locations/error',async()=>{
 const requests=new Map();let root;
 const dispatch=(action,args)=>action==='session.inspect'?new Promise((resolve,reject)=>requests.set(args.id,{resolve,reject})):Promise.resolve({accepted:true});
 await act(async()=>{root=create(render('one',dispatch))});
 await act(async()=>root.update(render('two',dispatch)));
 assert.match(text(locations(root)),/Reading saved locations/);
 await act(async()=>requests.get('one').resolve({accepted:true,result:{historyDirectory:'/private-old-one'}}));
 assert.doesNotMatch(text(root.toJSON()),/private-old-one/);assert.equal(locations(root).props['aria-busy'],true);
 await act(async()=>requests.get('two').resolve({accepted:true,result:{historyDirectory:'/synthetic/history/two'}}));
 assert.match(text(locations(root)),/\/synthetic\/history\/two/);
 assert.equal(locations(root).props['aria-busy'],undefined);
 await act(async()=>root.unmount());
});
