import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {InstallationRepair}=await server.ssrLoadModule('/src/installation-repair.jsx');
const {MaintenanceSettings}=await server.ssrLoadModule('/src/maintenance.jsx');
const {SettingsPageContext}=await server.ssrLoadModule('/src/settings-ui.jsx');
test.after(()=>server.close());
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const state=(info=null,host='host-one')=>({client:{hostInstanceId:host},maintenance:{repairInfo:info}});
const content=root=>JSON.stringify(root.toJSON());
async function mounted(handler=async()=>({accepted:true})){
 let root;const calls=[];
 const dispatch=async(...args)=>{calls.push(args);return handler(...args)};
 await act(async()=>{root=create(React.createElement(InstallationRepair,{state:state(),act:dispatch}))});
 return {root,calls,dispatch};
}
const assessment=(calls,extra={})=>({schemaVersion:1,hostInstanceId:'host-one',commandId:calls.at(-1)[2].id,
 hostLabel:'Office Ubuntu',status:'available',platform:'linux',message:'Run the installer on this computer.',...extra});

test('entry reads once and shows a real host handoff without an effect action',async()=>{
 const {root,calls,dispatch}=await mounted();
 assert.equal(calls.length,1);assert.equal(calls[0][0],'maintenance.repairInfo');assert.deepEqual(calls[0][1],{});
 await act(()=>root.update(React.createElement(InstallationRepair,{state:state(assessment(calls,{command:"'/installed/python' -I -m amplifier_web.cli --data-dir '/home/app' repair"})),act:dispatch})));
 assert.match(content(root),/Office Ubuntu/);assert.match(content(root),/For a terminal or remote server/);
 assert.match(content(root),/asks you to confirm/);
 assert.deepEqual(root.root.findAllByType('button').map(button=>button.props['data-action']),['maintenance.repairInfo']);
 assert.match(root.root.findByType('a').props.href,/github.com\/microsoft\/amplifier-unified\/blob\/main\/docs\/RESET.md$/);
 await act(()=>root.unmount());
});

test('viewer OS never selects a route and unfinished setup offers no executable command',async()=>{
 const {root,calls,dispatch}=await mounted();
 await act(()=>root.update(React.createElement(InstallationRepair,{state:state(assessment(calls,{platform:'windows',status:'unfinished',message:'Reopen the same installer.',command:'MUST NOT SHOW'})),act:dispatch})));
 assert.match(content(root),/Reopen the same installer/);assert.doesNotMatch(content(root),/MUST NOT SHOW|For a terminal/);
 const source=await readFile(new URL('../src/installation-repair.jsx',import.meta.url),'utf8');
 assert.doesNotMatch(source,/navigator\.(userAgent|platform)|installationRepairConfirm|sessionStorage/);
 await act(()=>root.unmount());
});

test('prior host and prior read results are never presented as the current assessment',async()=>{
 const {root,calls,dispatch}=await mounted();
 const old=assessment(calls,{message:'OLD PRIVATE TARGET'});
 await act(()=>root.update(React.createElement(InstallationRepair,{state:state(old,'host-two'),act:dispatch})));
 assert.equal(calls.length,2);assert.doesNotMatch(content(root),/OLD PRIVATE TARGET/);
 const fresh={...old,hostInstanceId:'host-two',commandId:calls[1][2].id,message:'Current host target'};
 await act(()=>root.update(React.createElement(InstallationRepair,{state:state(fresh,'host-two'),act:dispatch})));
 assert.match(content(root),/Current host target/);
 await act(()=>root.root.findByType('button').props.onClick());
 assert.equal(calls.length,3);assert.doesNotMatch(content(root),/Current host target/);
 await act(()=>root.unmount());
});

test('lost read response is a check failure with one explicit read retry and no mutation',async()=>{
 const {root,calls}=await mounted(async()=>{throw Error('offline')});
 assert.match(content(root),/Nothing was repaired/);assert.equal(calls.length,1);
 await act(()=>root.root.findByType('button').props.onClick());
 assert.equal(calls.length,2);assert.ok(calls.every(([action])=>action==='maintenance.repairInfo'));
 await act(()=>root.unmount());
});

test('late response after a host switch cannot show a repair completion',async()=>{
 let resolve;const pending=new Promise(done=>{resolve=done});
 const {root,calls,dispatch}=await mounted(()=>pending);
 await act(()=>root.update(React.createElement(InstallationRepair,{state:state(null,'successor'),act:dispatch})));
 assert.equal(calls.length,2);
 await act(()=>resolve({accepted:false}));
 assert.doesNotMatch(content(root),/repair completed|verified healthy/i);
 await act(()=>root.unmount());
});

test('repair page keeps private backup separate and removes the unsupported runtime button',()=>{
 const html=renderToStaticMarkup(React.createElement(SettingsPageContext.Provider,{value:'repair'},
  React.createElement(MaintenanceSettings,{state:state(),act:()=>{}})));
 assert.match(html,/Private backup/);assert.match(html,/not encrypted/);
 assert.doesNotMatch(html,/data-action="maintenance.repair"|installationRepairConfirm|Apply selected reset/);
});

test('other settings pages do not read Repair or mount its handoff',async()=>{
 for(const page of ['reset','history']){
  const calls=[];let root;
  await act(()=>{root=create(React.createElement(SettingsPageContext.Provider,{value:page},
   React.createElement(MaintenanceSettings,{state:state(),act:(...args)=>{calls.push(args)}})))});
  assert.equal(root.root.findAllByProps({'data-part':'installation-repair'}).length,0);
  assert.ok(calls.every(([name])=>name!=='maintenance.repairInfo'));
  await act(()=>root.unmount());
 }
});
