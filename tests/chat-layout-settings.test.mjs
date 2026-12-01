import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {LayoutSettings}=await server.ssrLoadModule('/src/chat-layout-preference.jsx');
test.after(()=>server.close());
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test('one mode reveals only its value controls; invalid editing preserves last valid setting',async()=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),values=new Map();let root;
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)}});
 try{
  await act(async()=>{root=create(React.createElement(LayoutSettings))});
  const mode=()=>root.root.findByProps({'aria-label':'Chat width'});
  assert.equal(mode().props.value,'fixed');
  const number=()=>root.root.findAllByType('input').find(row=>row.props.type==='number');
  assert.equal(number().props.value,'820');assert.equal(root.root.findAllByProps({type:'range'}).length,0);
  await act(async()=>number().props.onChange({target:{value:'1200'}}));
  assert.equal(JSON.parse(values.get('amplifier.chat.layout.v1')).width,1200);
  await act(async()=>number().props.onChange({target:{value:'12'}}));
  assert.equal(number().props.value,'12');assert.equal(number().props['aria-invalid'],true);
  assert.equal(JSON.parse(values.get('amplifier.chat.layout.v1')).width,1200);
  await act(async()=>mode().props.onChange({target:{value:'percentage'}}));
  const slider=root.root.findByProps({type:'range'});
  assert.deepEqual([slider.props.min,slider.props.max],['50','100']);
  await act(async()=>slider.props.onChange({target:{value:'75'}}));
  assert.equal(number().props.value,'75');
  await act(async()=>mode().props.onChange({target:{value:'full'}}));
  assert.equal(root.root.findAllByType('input').length,0);
  for(const label of ['Navigation starts','Canvas starts']){
   const select=root.root.findByProps({'aria-label':label});
   assert.deepEqual(select.findAllByType('option').map(row=>row.props.value),['layout','open','closed']);
   await act(async()=>select.props.onChange({target:{value:'open'}}));
  }
  assert.deepEqual([...values.keys()],['amplifier.chat.layout.v1'],'no shared appearance/global fallback writes');
 }finally{await act(async()=>root?.unmount());if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage}
});