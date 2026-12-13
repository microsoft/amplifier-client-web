import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ConversationRail}=await server.ssrLoadModule('/src/conversation-rail.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>server.close());
test('opening, previewing and switching conversations never requests a complete history index',async()=>{
 const original=globalThis.fetch;let root;const requests=[],jumps=[];
 globalThis.fetch=async(...args)=>{requests.push(args);throw Error('Unexpected history read')};
 const props={sessionId:'chat',messages:[
  {id:'older-user',role:'user',text:'Earlier question'},{id:'older-answer',role:'assistant',text:'Earlier answer'},
  {id:'recent-user',role:'user',text:'Recent question'},{id:'recent-answer',role:'assistant',text:'Recent answer'}
 ],onJump:id=>jumps.push(id)};
 try{
  await act(async()=>{root=create(React.createElement(ConversationRail,props))});
  const mark=root.root.findByProps({'data-turn-id':'recent-user'});
  await act(async()=>mark.props.onMouseEnter());
  assert.match(JSON.stringify(root.toJSON()),/Recent answer/);
  await act(async()=>mark.props.onClick());assert.deepEqual(jumps,['recent-user']);
  await act(async()=>root.update(React.createElement(ConversationRail,{...props,sessionId:'other',messages:[{id:'other-user',role:'user',text:'Another chat'}]})));
  assert.equal(root.root.findAllByProps({'data-turn-id':'recent-user'}).length,0);
  assert.equal(root.root.findAllByProps({'data-turn-id':'other-user'}).length,0);
  assert.equal(root.root.findAllByProps({className:'a-rail-marks'}).length,0,'A single navigable turn has no isolated tick mark.');
  assert.deepEqual(requests,[]);
 }finally{await act(async()=>root?.unmount());globalThis.fetch=original}
});

test('scrolling measures the viewport without rescanning a long transcript',async()=>{
 const {observeVisibleTurns}=await import('../src/conversation-rail-viewport.js');
 let scroll,mutation,frame,offset=0,visible,scans=0,reads=0;
 const view={
  requestAnimationFrame(fn){frame=fn;return 1},cancelAnimationFrame(){},
  ResizeObserver:class{observe(){}unobserve(){}disconnect(){}},
  MutationObserver:class{constructor(fn){mutation=fn}observe(){}disconnect(){}}
 };
 const ids=Array.from({length:10000},(_,i)=>String(i));
 const pane={ownerDocument:{defaultView:view},children:[],scrollHeight:400000,scrollTop:0,
  getBoundingClientRect:()=>({top:0,bottom:100}),
  querySelectorAll(){scans++;return this.children},
  addEventListener(_,fn){scroll=fn},removeEventListener(){}};
 // Only the newest 4,000 turns are loaded. Other messages are not rail stops.
 pane.children=ids.slice(-4000).map((id,i)=>({parentElement:pane,dataset:{messageId:id},
  getBoundingClientRect(){reads++;return {top:i*100-offset}}}));
 const stop=observeVisibleTurns(pane,ids,x=>visible=x);
 frame();assert.deepEqual(visible,['6000']);
 scans=reads=0;
 offset=pane.scrollTop=399850;scroll();frame();
 assert.deepEqual(visible,['9998','9999']);
 assert.ok(reads<=18&&scans===0,JSON.stringify({reads,scans}));
 pane.children.pop();mutation([{type:'childList',target:pane}]);frame();
 assert.deepEqual(visible,['9998']);stop();
});
