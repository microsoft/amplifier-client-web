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

test('reading settings have exactly one local choice with three options and no server action',async()=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),values=new Map();let root;
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)}});
 try{
  await act(async()=>{root=create(React.createElement(ReadingSettings))});
  const select=root.root.findByType('select');
  assert.equal(select.props.value,'unseen');
  assert.deepEqual(root.root.findAllByType('option').map(row=>row.props.value),['unseen','latest','follow']);
  await act(async()=>select.props.onChange({target:{value:'follow'}}));
  assert.equal(root.root.findByType('select').props.value,'follow');
  assert.deepEqual([...values],[['amplifier.chat.return.v1','follow']]);
 }finally{await act(async()=>root?.unmount());if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage}
});
test('floating control is conditional, labelled, and its invariant action is explicit',async()=>{
 let root,calls=0;
 try{
  const render=props=>React.createElement(TranscriptViewport,{onEnd:()=>calls++,...props},React.createElement('div',{className:'a-messages'}));
  await act(async()=>{root=create(render({away:false,focused:false,active:true}))});
  assert.equal(root.root.findAllByType('button').length,0);
  await act(async()=>root.update(render({away:true,active:true})));
  const button=root.root.findByType('button');
  assert.equal(button.props['aria-label'],'End & follow');
  assert.match(button.props['aria-description'],/^Agent activity or attention\./);
  assert.match(button.props['aria-description'],/Pending cards may appear below the latest message\./);
  assert.equal(button.props['data-tooltip'],`End & follow. ${button.props['aria-description']}`);
  assert.equal(button.props['aria-live'],undefined);
  await act(async()=>button.props.onClick());assert.equal(calls,1);
  await act(async()=>root.update(render({away:false,focused:true,active:false})));
  assert.equal(button.props['aria-label'],'End & follow');
  assert.doesNotMatch(button.props['aria-description'],/Agent activity or attention/);
  assert.match(button.props['aria-description'],/Pending cards may appear below the latest message\./);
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