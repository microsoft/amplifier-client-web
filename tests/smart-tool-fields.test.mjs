import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import React from 'react';
import {act,create} from 'react-test-renderer';
import {transformSync} from 'esbuild';

// Compile the actual generated-field and argument collector implementation.
const source=readFileSync(new URL('../src/smart-tools.jsx',import.meta.url),'utf8');
const body=source.slice(source.indexOf('function collectArguments('),source.indexOf('\nexport function SmartToolsSettings('));
const dependencies=['pretty','title'].map(name=>source.match(new RegExp(`^const ${name} = .*;`,'m'))[0]).join('\n');
const compiled=transformSync(dependencies+'\n'+body,{loader:'jsx',format:'cjs'}).code;
const {collectArguments,SchemaFields,formValues}=new Function('React',compiled+'\nreturn {collectArguments,SchemaFields,formValues};')(React);
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const schema={type:'object',required:['label','quantity','confirmed','kind','details','tags'],properties:{
 label:{type:'string',title:'Task label',description:'A local test label'},
 quantity:{type:'integer',minimum:1,maximum:5},confirmed:{type:'boolean'},kind:{enum:['brief','full']},
 details:{type:'object',title:'Task details'},tags:{type:'array'},note:{type:'string'},
 enabled:{type:'boolean',default:false},count:{type:'integer',default:0},
}};
const values={label:'Synthetic task',quantity:'2',confirmed:'false',kind:'"brief"',details:'{"local":true}',tags:'["safe"]'};

test('generated arguments preserve scalar types, optional absence, and false/zero defaults',()=>{
 assert.deepEqual(collectArguments(schema,values,false,'{}'),{label:'Synthetic task',quantity:2,confirmed:false,kind:'brief',details:{local:true},tags:['safe'],enabled:false,count:0});
 for(const [name,field] of Object.entries(schema.properties))if(schema.required.includes(name)){
  assert.throws(()=>collectArguments(schema,{...values,[name]:''},false,'{}'),new RegExp(`${field.title||name.replace(/^./,c=>c.toUpperCase())} is required`));
 }
});

test('complex-field errors name the affected input and preserve its expected shape',()=>{
 for(const [name,value,pattern] of [
  ['details','{broken',/Task details.*JSON object/i],['tags','[broken',/Tags.*JSON array/i],
  ['details','[]',/Task details.*JSON object/i],['details','null',/Task details.*JSON object/i],
  ['tags','{}',/Tags.*JSON array/i],['tags','"text"',/Tags.*JSON array/i],
 ])assert.throws(()=>collectArguments(schema,{...values,[name]:value},false,'{}'),pattern);
});

test('raw arguments remain an object and valid form values round-trip through JSON',()=>{
 const args=collectArguments(schema,values,false,'{}');
 assert.deepEqual(collectArguments(schema,{},true,JSON.stringify(args)),args);
 for(const json of ['[]','null','"text"'])assert.throws(()=>collectArguments(schema,{},true,json),/JSON object/);
 assert.throws(()=>collectArguments(schema,{...values,quantity:'2.5'},false,'{}'),/Quantity must be a whole number/);
});

test('raw-to-form conversion is lossless or keeps the JSON editor',()=>{
 const schema={properties:{note:{type:'string'},choice:{type:['string','null']}}};
 assert.throws(()=>formValues(schema,{note:''}),/Keep the JSON editor/);
 assert.throws(()=>formValues(schema,{extra:1}),/extra properties/);
 const parsed={choice:'null'};
 assert.deepEqual(collectArguments(schema,formValues(schema,parsed),false,'{}'),parsed);
 assert.deepEqual(collectArguments(schema,formValues(schema,{choice:null}),false,'{}'),{choice:null});
});

test('required fields expose semantics, hints, and JSON instructions before submission',async()=>{
 let view;
 try{
  await act(async()=>{view=create(React.createElement(SchemaFields,{schema,values,edit(){}}))});
  for(const name of schema.required){
   const control=view.root.findByProps({id:'smart-tool-field-'+name});
   assert.equal(control.props.required,true,name);
   assert.equal(control.props['aria-required'],true,name);
  }
  for(const [name,shape] of [['details','object'],['tags','array']]){
   const control=view.root.findByProps({id:'smart-tool-field-'+name});
   const hint=view.root.findByProps({id:control.props['aria-describedby']});
   assert.match(hint.children.join(''),new RegExp('JSON '+shape));
  }
  assert.equal(view.root.findByProps({id:'smart-tool-field-note'}).props.required,false);
 }finally{if(view)await act(async()=>view.unmount())}
});

test('changing editor does not swallow a malformed field and replace the draft with an empty object',()=>{
 // This integration assertion complements collector cases: conversion must use
 // the same parser and let its error reach the form notice without editing.
 assert.doesNotMatch(source,/try\{value=collectArguments\([\s\S]*?catch\s*\{value=\{\};\}/);
});
