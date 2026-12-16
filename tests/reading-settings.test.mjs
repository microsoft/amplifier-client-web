// Actual component execution; requires the existing React/Vite test runtime.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act,useEffect,useState} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
import {interleaveNotices} from '../src/transcript-notices.js';

const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ReadingSettings}=await server.ssrLoadModule('/src/chat-reading-preference.jsx');
const {TranscriptViewport}=await server.ssrLoadModule('/src/transcript-viewport.jsx');
test.after(()=>server.close());
globalThis.IS_REACT_ACT_ENVIRONMENT=true;

test('reading settings have one browser-local send-scroll choice defaulting to pinned anchor with no server action',async()=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),values=new Map();let root;
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)}});
 try{
  await act(async()=>{root=create(React.createElement(ReadingSettings))});
  const select=root.root.findByType('select');
  assert.equal(select.props.value,'pin');
  assert.deepEqual(root.root.findAllByType('option').map(row=>row.props.value),['pin','follow']);
  await act(async()=>select.props.onChange({target:{value:'follow'}}));
  assert.equal(root.root.findByType('select').props.value,'follow');
  assert.deepEqual([...values],[['amplifier.chat.sendScroll.v1','follow']]);
 }finally{await act(async()=>root?.unmount());if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage}
});
test('follow control is conditional, labelled, and follows when no question is pending',async()=>{
 let root,calls=0;
 try{
  const render=props=>React.createElement(TranscriptViewport,{onEnd:()=>calls++,...props},React.createElement('div',{className:'a-messages'}));
  await act(async()=>{root=create(render({away:false,focused:false,active:true}))});
  assert.equal(root.root.findAllByType('button').length,0);
  await act(async()=>root.update(render({away:true,active:true})));
  const button=root.root.findByType('button');
  assert.equal(button.props['aria-label'],'End & follow');
  assert.match(button.props['aria-description'],/^Agent activity\./);
  assert.match(button.props['aria-description'],/Jump to the end and keep following new messages\./);
  assert.equal(button.props['data-tooltip'],`End & follow. ${button.props['aria-description']}`);
  assert.equal(button.props['aria-live'],undefined);
  await act(async()=>button.props.onClick());assert.equal(calls,1);
  await act(async()=>root.update(render({away:false,focused:true,active:false})));
  assert.equal(button.props['aria-label'],'End & follow');
  assert.doesNotMatch(button.props['aria-description'],/Agent activity/);
  assert.match(button.props['aria-description'],/Jump to the end and keep following new messages\./);
 }finally{await act(async()=>root?.unmount())}
});
test('the same follow control prioritizes pending questions without sending or changing them',async()=>{
 let root,ends=0;const visited=[];
 const question={scrollIntoView:options=>visited.push(['scroll',options]),focus:options=>visited.push(['focus',options])};
 const event={currentTarget:{closest:selector=>{assert.equal(selector,'.a-conversation');return {querySelector:query=>{assert.equal(query,'[data-part="questions"][data-pending]');return question;}}}}};
 try{
  for(const count of [1,2]){
   const render=React.createElement(TranscriptViewport,{away:false,active:true,pendingQuestions:count,onEnd:()=>ends++});
   await act(async()=>{if(root)root.update(render);else root=create(render)});
   const buttons=root.root.findAllByType('button');assert.equal(buttons.length,1);
   assert.equal(buttons[0].props['aria-label'],`${count} ${count===1?'question':'questions'} waiting`);
   assert.equal(buttons[0].props['aria-description'],'Go to the first question waiting for your answer.');
   await act(async()=>buttons[0].props.onClick(event));
  }
  assert.equal(ends,0);assert.deepEqual(visited,[['scroll',{block:'start'}],['focus',{preventScroll:true}],['scroll',{block:'start'}],['focus',{preventScroll:true}]]);
 }finally{await act(async()=>root?.unmount())}
});
test('a flat record-keyed notice retains local editor state and mount identity when its row changes',async()=>{
 let root,mounts=0,unmounts=0;
 function Editor(){const [text,setText]=useState('');useEffect(()=>{mounts++;return()=>unmounts++},[]);return React.createElement('textarea',{value:text,onChange:event=>setText(event.target.value)})}
 const rows=[{id:'old'},{id:'new'}],content=React.createElement(Editor);
 const render=after=>React.createElement('main',null,interleaveNotices(rows,[{kind:'notice',id:'question:stable',after,content}]).map(row=>React.createElement(React.Fragment,{key:row.id},row.content||React.createElement('article',null,row.id))));
 try{
  await act(async()=>{root=create(render('old'))});
  await act(async()=>root.root.findByType('textarea').props.onChange({target:{value:'synthetic unsent answer'}}));
  await act(async()=>root.update(render('new')));
  assert.equal(root.root.findByType('textarea').props.value,'synthetic unsent answer');
  assert.deepEqual({mounts,unmounts},{mounts:1,unmounts:0});
 }finally{await act(async()=>root?.unmount())}
});
test('TranscriptViewport with pane owns passive overflow state, rebinds on node replacement, and cleans up on unmount',async()=>{
 const makePane=(initialTop=200)=>{
  const frames=new Map();let nextFrame=0,scrollTop=initialTop;
  const view=new EventTarget(),doc=new EventTarget();
  Object.assign(doc,{defaultView:view,activeElement:null});
  Object.assign(view,{
   ResizeObserver:class{constructor(cb){this.cb=cb}observe(){}unobserve(){}disconnect(){this.disconnected=true}},
   MutationObserver:class{constructor(cb){this.cb=cb}observe(){}disconnect(){this.disconnected=true}},
   requestAnimationFrame(cb){const id=++nextFrame;frames.set(id,cb);return id},
   cancelAnimationFrame(id){frames.delete(id)},
   getComputedStyle(){return {borderLeftWidth:'0px',borderRightWidth:'0px',direction:'ltr'}},
  });
  const styleValues=new Map();
  const pane=Object.assign(new EventTarget(),{
   ownerDocument:doc,isConnected:true,scrollHeight:1000,clientHeight:300,offsetWidth:320,clientWidth:320,clientLeft:0,
   dataset:{},children:[],contains:()=>false,
   style:{getPropertyValue:k=>styleValues.get(k)||'',getPropertyPriority:()=>'',setProperty:(k,v)=>styleValues.set(k,v),removeProperty:k=>styleValues.delete(k)},
  });
  Object.defineProperty(pane,'scrollTop',{get:()=>scrollTop,set:v=>{scrollTop=v}});
  return {pane,setScrollTop:v=>{scrollTop=v}};
 };
 const first=makePane(200),second=makePane(300);
 let root;
 try{
  await act(async()=>{root=create(React.createElement(TranscriptViewport,{pane:first.pane,focused:false,active:false,onEnd:()=>{}}))});
  assert.equal(first.pane.dataset.overflowAbove,'true');
  assert.equal(first.pane.dataset.overflowBelow,'true');
  assert.equal(root.root.findAllByType('button').length,1,'shows jump-to-bottom from live pane geometry');
  await act(async()=>{first.setScrollTop(700);first.pane.dispatchEvent(new Event('scroll'))});
  assert.equal(first.pane.dataset.overflowBelow,'false');
  assert.equal(root.root.findAllByType('button').length,0,'hides jump-to-bottom at end');
  // Replacing the DOM node (e.g., ComputersProvider or appearance remount) tears down first and binds second.
  await act(async()=>{root.update(React.createElement(TranscriptViewport,{pane:second.pane,focused:false,active:false,onEnd:()=>{}}))});
  assert.equal('overflowAbove' in first.pane.dataset,false,'previous node is cleaned up on replacement');
  assert.equal(second.pane.dataset.overflowAbove,'true','replacement node immediately reports overflow');
  assert.equal(second.pane.dataset.overflowBelow,'true');
  assert.equal(root.root.findAllByType('button').length,1,'jump-to-bottom immediately reflects replacement node');
 }finally{await act(async()=>root?.unmount())}
 assert.equal('overflowAbove' in second.pane.dataset,false,'unmount cleans up dataset flags');
 assert.equal('overflowBelow' in second.pane.dataset,false);
});
