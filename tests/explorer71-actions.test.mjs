// Exact new workspace action rejection classes, production components/inert dispatcher.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,cacheDir:'.vite-explorer71-action-unit',server:{middlewareMode:true,hmr:false,ws:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {WorkspaceRow}=await vite.ssrLoadModule('/src/workspace-explorer.jsx');
const saved={window:globalThis.window,document:globalThis.document};
globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.window={addEventListener(){},removeEventListener(){}};globalThis.document={addEventListener(){},removeEventListener(){},getElementById(){return null}};
test.after(()=>{Object.assign(globalThis,saved);return vite.close()});
const txt=x=>typeof x==='string'?x:(x?.children||[]).map(txt).join('');
for(const action of ['workspace.archive','workspace.pin'])for(const outcome of ['refused','throw'])test(`${action} ${outcome} is a visible current-row error, not closed success`,async()=>{
 let root,closed=0;const calls=[];
 await act(async()=>root=create(React.createElement(WorkspaceRow,{row:{workspaceId:'w',name:'Project',path:'/literal',chatCount:1},state:{view:{},library:{workspaceCount:2}},now:0,act:async(name,args)=>{calls.push([name,args]);if(outcome==='throw')throw Error('Literal denied');return {accepted:false,error:'Literal denied'}},open(){},browse(){}})));
 try{
  const navigation=root.root.findAll(x=>typeof x.type==='function'&&x.type.name==='NavigationRow')[0];let details;
  await act(async()=>details=create(navigation.props.details({close:()=>closed++})));
  const b=details.root.findAllByType('button').find(x=>x.props['data-action']===action);assert.ok(b);
  let error;await act(async()=>{try{await b.props.onClick()}catch(e){error=e}});
  await act(async()=>details.update(navigation.props.details({close:()=>closed++})));
  assert.equal(error,undefined,'owned row handles rejection locally');assert.equal(closed,0,'refused command keeps its detail context');assert.equal(calls.length,1);
  assert.equal(details.root.findByProps({role:'alert'}).children.join(''),'Literal denied');
  await act(async()=>details.unmount());
 }finally{await act(async()=>root.unmount())}
});
