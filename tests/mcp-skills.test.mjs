import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {McpSkills}=await vite.ssrLoadModule('/src/mcp-skills.jsx');
test.after(()=>vite.close());
const source={revision:7,enabled:true,supported:true,status:'ready',origin:'https://tool.example',entries:[{uri:'skill://one/SKILL.md',name:'Same name',manifestBinding:'one',resources:[],loaded:false,executionGranted:false},{uri:'skill://two/SKILL.md',name:'Same name',manifestBinding:'two',resources:[],loaded:true,executionGranted:true}],nextCursor:''};
const props={server:{id:'server',name:'Tool'},sessionId:'chat',source};
const mount=async actCommand=>{let component;await act(async()=>{component=create(React.createElement(McpSkills,{...props,act:actCommand}))});return component;};
const button=(component,name)=>component.root.findAllByType('button').find(node=>node.children.join('')===name);
test('skills render and discovery are metadata-only; identity remains server plus full URI',async()=>{
 const calls=[],command=async(action,args)=>{calls.push({action,args});return {accepted:true}};
 const component=await mount(command);
 try{
  assert.equal(calls.length,0);
  assert.equal(component.root.findAllByType('article').length,2);
  await act(async()=>button(component,'More skills').props.onClick());
  assert.deepEqual(calls,[{action:'smartTools.skillsDiscover',args:{id:'server',sessionId:'chat',cursor:''}}]);
  await act(async()=>button(component,'Allow code execution for this skill').props.onClick());
  assert.deepEqual(calls.at(-1),{action:'smartTools.skillsGrant',args:{id:'server',sessionId:'chat',uri:'skill://one/SKILL.md',manifestBinding:'one',expectedRevision:7,allowed:true}});
  assert.equal(component.root.findByType('input').props.disabled,true);
 }finally{await act(async()=>component.unmount());}
});
test('source acceptance does not invent enabled state; unrelated sources are not submitted',async()=>{
 const calls=[],command=async(action,args)=>{calls.push({action,args});return {accepted:true}};
 const component=await mount(command);
 try{
  await act(async()=>component.root.findByType('input').props.onChange({target:{checked:false}}));
  assert.equal(component.root.findByType('input').props.checked,true);
  assert.deepEqual(calls,[{action:'smartTools.skillsSource',args:{id:'server',sessionId:'chat',enabled:false,expectedRevision:7}}]);
  await act(async()=>component.update(React.createElement(McpSkills,{...props,source:{...source,revision:8,enabled:false},act:command})));
  assert.equal(component.root.findByType('input').props.checked,false);
 }finally{await act(async()=>component.unmount());}
});
test('no current source revision or session cannot invent a source grant',async()=>{
 const calls=[],command=async(...args)=>calls.push(args);let component;
 await act(async()=>{component=create(React.createElement(McpSkills,{...props,source:undefined,act:command}))});
 try{
  assert.equal(component.root.findAllByType('input').length,0);
  assert.equal(calls.length,0);
  await act(async()=>component.update(React.createElement(McpSkills,{...props,sessionId:null,act:command})));
  assert.equal(component.root.findAllByType('button').length,0);
 }finally{await act(async()=>component.unmount());}
});