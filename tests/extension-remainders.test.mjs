// U14 inert dynamic modules and shell recovery: no installed packages/actions.
import test from 'node:test';import assert from 'node:assert/strict';
import React,{act} from 'react';import {create} from 'react-test-renderer';import {createServer} from 'vite';
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ShellModules,ShellContext,ShellSlot}=await vite.ssrLoadModule('/src/shell/runtime.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;test.after(()=>vite.close());
const text=node=>typeof node==='string'?node:(Array.isArray(node)?node:node?.children||[]).map(text).join('');
const instance={id:'inert',slot:'navigation',package:'synthetic.module'},reports=[];
const report=(...args)=>reports.push(args),host={getSnapshot:()=>({generation:1})};
const dataURL=body=>'data:text/javascript,'+encodeURIComponent(body);
const valid=label=>dataURL(`export default ({React})=>()=>React.createElement('p',null,${JSON.stringify(label)})`);
const shell=(url,recover=async()=>{})=>({ready:true,composition:{instances:[instance]},data:{packages:{[instance.package]:{url}},instanceGenerations:{inert:1}},hostFor:()=>host,statusFor:()=>report,recover});
const element=value=>React.createElement(ShellModules,{shell:value});
const clean=root=>act(async()=>root.unmount());
const button=(root,label)=>root.root.findAllByType('button').find(row=>text(row)===label);

test('U14.module replacement presents loading, never the old URL component as current',async()=>{
 let root,finish;globalThis.__finishSyntheticModule=new Promise(resolve=>finish=resolve);
 const delayed=dataURL("await globalThis.__finishSyntheticModule; export default ({React})=>()=>React.createElement('p',null,'Current B')");
 await act(async()=>{root=create(element(shell(valid('Old A'))));await new Promise(done=>setTimeout(done,10))});
 try{await act(async()=>new Promise(done=>setTimeout(done,10)));assert.match(text(root.toJSON()),/Old A/);
 await act(async()=>root.update(element(shell(delayed))));assert.doesNotMatch(text(root.toJSON()),/Old A/);assert.match(text(root.toJSON()),/Loading component/);
 await act(async()=>{finish();await new Promise(done=>setTimeout(done,10))});assert.match(text(root.toJSON()),/Current B/);
 }finally{finish();delete globalThis.__finishSyntheticModule;await clean(root)}
});
for(const [name,url,expected] of [['missing',undefined,/Package is unavailable/],['factory',dataURL('export default ()=>null'),/Invalid module factory/],['import',dataURL('not valid javascript !'),/Component unavailable/]])test('U14.module.'+name+' remains recoverable',async()=>{
 let root;await act(async()=>{root=create(element(shell(url)));await new Promise(done=>setTimeout(done,10))});
 try{await act(async()=>new Promise(done=>setTimeout(done,10)));assert.match(text(root.toJSON()),expected);assert.ok(button(root,'Restore default shell'));assert.ok(root.root.findByProps({href:'?shell=recovery'}))}finally{await clean(root)}
});
test('U14.recovery single flight and refusal is visible without automatic retry',async()=>{
 let root,reject;const calls=[],value=shell(undefined,target=>{calls.push(target);return new Promise((resolve,fail)=>reject=fail)});
 await act(async()=>{root=create(element(value))});
 try{
 const restore=button(root,'Restore default shell');let first,second;
 await act(async()=>{first=restore.props.onClick();second=restore.props.onClick()});assert.deepEqual(calls,['default']);assert.ok(button(root,'Restore last working shell').props.disabled);
 await act(async()=>{reject(Error('Recovery refused'));await Promise.allSettled([first,second])});assert.match(text(root.toJSON()),/Recovery refused/);assert.equal(!!button(root,'Restore default shell').props.disabled,false);assert.equal(calls.length,1);
 }finally{await clean(root)}
});
test('U14.slot absence does not invent a module and missing custom package reports failure',async()=>{
 let root;const state={data:{resolvedInstances:[],slots:{}},statusFor:()=>report};
 await act(async()=>{root=create(React.createElement(ShellContext.Provider,{value:state},React.createElement(ShellSlot,{name:'settings.section'},'Fallback child')))});
 try{assert.equal(root.toJSON(),null);await act(async()=>root.update(React.createElement(ShellContext.Provider,{value:{...state,hostFor:()=>host,data:{...state.data,resolvedInstances:[{...instance,slot:'settings.section'}],packages:{}}}},React.createElement(ShellSlot,{name:'settings.section'}))));assert.match(text(root.toJSON()),/Package is unavailable/)}finally{await clean(root)}
});
test('U14.module render failure can be replaced by a corrected URL without changing package or generation',async()=>{
 let root;const prior=console.error;console.error=()=>{};
 try{
  await act(async()=>{root=create(element(shell(dataURL("export default ()=>()=>{throw Error('Synthetic render failure')}"))))});
  await act(async()=>new Promise(done=>setTimeout(done,10)));
  assert.match(text(root.toJSON()),/This component could not render/);
  await act(async()=>root.update(element(shell(valid('Corrected component')))));
  await act(async()=>new Promise(done=>setTimeout(done,10)));
  assert.match(text(root.toJSON()),/Corrected component/);assert.doesNotMatch(text(root.toJSON()),/could not render/);
 }finally{console.error=prior;if(root)await clean(root)}
});
