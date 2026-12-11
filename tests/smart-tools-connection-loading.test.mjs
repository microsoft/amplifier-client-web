import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {SmartToolsSettings}=await vite.ssrLoadModule('/src/smart-tools.jsx');
test.after(()=>vite.close());
const legacy={id:'legacy',name:'Legacy connection',status:'disconnected',capabilities:{},transport:'streamable-http',url:'https://legacy.example/mcp',auth:'oauth',headers:{},tools:[]};
// Exact fields retained by the host's browser_demand.project outside Settings.
const summary=({id,name,status,capabilities})=>({id,name,status,capabilities});
const editButton=view=>view.root.findByProps({'aria-label':'Edit Legacy connection'});
const field=(view,id)=>view.root.findAllByProps({id})[0]?.props.value;

test('a delayed full connection projection cannot freeze a legacy OAuth editor as stdio',async()=>{
  let view,s={selectedSessionId:'chat',view:{panel:'settings',settingsExpanded:['tool-connections'],smartToolsEditor:{page:'server',serverId:'legacy'}},smartTools:{servers:[summary(legacy)],operations:[]}};
  const calls=[];
  const dispatch=async(action,args)=>{
    calls.push({action,args});
    if(action==='view.update')s={...s,view:{...s.view,...args.patch}};
    return {accepted:true};
  };
  const render=()=>React.createElement(SmartToolsSettings,{state:s,act:dispatch});
  await act(async()=>{view=create(render())});
  try{
    // The original baseline crashed during this click before recording any form.
    // Preserve that red; the repaired schedule waits before initializing a draft.
    const edit=editButton(view),initiallyDisabled=!!edit.props.disabled;
    if(!initiallyDisabled)await act(async()=>edit.props.onClick());
    const before={transport:field(view,'smart-tool-transport'),auth:field(view,'smart-tool-auth')};
    s={...s,smartTools:{...s.smartTools,servers:[legacy]}};
    await act(async()=>view.update(render()));
    if(!view.root.findAllByProps({id:'smart-connection-form'}).length)await act(async()=>editButton(view).props.onClick());
    const after={transport:field(view,'smart-tool-transport'),auth:field(view,'smart-tool-auth'),setup:field(view,'smart-tool-sign-in-setup')};
    console.log(JSON.stringify({schedule:'abbreviated-row/Edit/full-row',initiallyDisabled,before,after}));
    assert.deepEqual(after,{transport:'streamable-http',auth:'oauth',setup:'keep'});
    assert.equal(calls.some(call=>call.action==='smartTools.configure'),false,'Opening/arrival must not save configuration');
  }finally{await act(async()=>view.unmount())}
});

async function fixture(row=legacy){
  let view,s={selectedSessionId:'chat',view:{smartToolsEditor:{page:'server',serverId:row.id}},smartTools:{servers:[row],operations:[]}};
  const calls=[];
  const dispatch=async(action,args)=>{
    calls.push({action,args});
    if(action==='view.update')s={...s,view:{...s.view,...args.patch}};
    return {accepted:true};
  };
  const render=()=>React.createElement(SmartToolsSettings,{state:s,act:dispatch});
  await act(async()=>{view=create(render())});
  return {
    view,calls,
    rows:async rows=>act(async()=>{s={...s,smartTools:{...s.smartTools,servers:rows}};view.update(render())}),
    editor:async editor=>act(async()=>{s={...s,view:{...s.view,smartToolsEditor:editor}};view.update(render())}),
    click:async button=>act(async()=>button.props.onClick()),
    change:async(id,value)=>act(async()=>view.root.findByProps({id}).props.onChange({target:{value}})),
    close:async()=>act(async()=>view.unmount()),
  };
}

test('summary Edit is disabled and its handler cannot initialize an incomplete draft',async()=>{
  const f=await fixture(summary(legacy));
  try{
    const button=editButton(f.view);
    assert.equal(button.props.disabled,true);
    assert.equal(button.props['aria-describedby'],'smart-tool-details-loading');
    assert.equal(f.view.root.findByProps({id:'smart-tool-details-loading'}).props.role,'status');
    f.calls.length=0;
    await f.click(button); // Even a stale programmatic callback must be harmless.
    assert.deepEqual(f.calls,[]);
    assert.equal(f.view.root.findAllByProps({id:'smart-connection-form'}).length,0);
    await f.rows([legacy]);
    assert.equal(editButton(f.view).props.disabled,false);
    assert.equal(f.view.root.findAllByProps({id:'smart-tool-details-loading'}).length,0);
    assert.equal(f.view.root.findAllByProps({id:'smart-connection-form'}).length,0,'Arrival must not open an editor');
  }finally{await f.close()}
});

test('full remote legacy row without an executable remains editable and preserves saved OAuth',async()=>{
  const f=await fixture();
  try{
    await f.click(editButton(f.view));
    assert.equal(field(f.view,'smart-tool-transport'),'streamable-http');
    assert.equal(field(f.view,'smart-tool-auth'),'oauth');
    assert.equal(field(f.view,'smart-tool-sign-in-setup'),'keep');
    await f.change('smart-tool-connection-name','Renamed legacy');
    await act(async()=>f.view.root.findByProps({id:'smart-connection-form'}).props.onSubmit({preventDefault(){}}));
    const sent=f.calls.find(call=>call.action==='smartTools.configure').args;
    assert.equal(sent.name,'Renamed legacy');assert.equal(sent.auth,'oauth');
    assert.equal(sent.url,legacy.url);assert.equal(Object.hasOwn(sent,'oauth'),false);
    await f.change('smart-tool-transport','stdio');
    assert.equal(field(f.view,'smart-tool-command'),'','No missing-string render exception when changing type');
  }finally{await f.close()}
});

test('an empty tools list permits legacy local defaults and new connections still open',async()=>{
  const f=await fixture({id:'legacy',name:'Legacy connection',command:'legacy-mcp',tools:[]});
  try{
    await f.click(editButton(f.view));
    assert.equal(field(f.view,'smart-tool-transport'),'stdio');
    assert.equal(field(f.view,'smart-tool-command'),'legacy-mcp');
    const add=f.view.root.findAllByType('button').find(button=>button.children.some(child=>child==='Add MCP connection'));
    await f.click(add);
    assert.equal(field(f.view,'smart-tool-connection-name'),'');
    assert.equal(field(f.view,'smart-tool-command'),'');
  }finally{await f.close()}
});

test('later summary/full rows cannot overwrite a user-edited connection draft',async()=>{
  const f=await fixture();
  try{
    await f.click(editButton(f.view));
    await f.change('smart-tool-connection-name','My unsaved name');
    await f.change('smart-tool-url','https://draft.example/mcp');
    await f.change('smart-tool-sign-in-setup','registered');
    await f.change('smart-tool-sign-in-issuer','https://draft.example');
    await f.change('smart-tool-client-id','draft-client');
    f.calls.length=0;
    for(const row of [summary(legacy),{...legacy,name:'Changed elsewhere',url:'https://changed.example/mcp'}]){
      await f.rows([row]);
      assert.equal(field(f.view,'smart-tool-connection-name'),'My unsaved name');
      assert.equal(field(f.view,'smart-tool-url'),'https://draft.example/mcp');
      assert.equal(field(f.view,'smart-tool-sign-in-setup'),'registered');
      assert.equal(field(f.view,'smart-tool-client-id'),'draft-client');
    }
    assert.deepEqual(f.calls,[],'Data arrival does not save or rewrite editor state');
  }finally{await f.close()}
});

test('late full-row arrival cannot navigate away from a newer selected editor',async()=>{
  const f=await fixture(summary(legacy));
  try{
    await f.editor({page:'source',repository:'https://example.invalid/keep',ref:'draft',path:'',extras:''});
    f.calls.length=0;
    await f.rows([legacy]);
    assert.equal(field(f.view,'smart-tool-repository'),'https://example.invalid/keep');
    assert.equal(f.view.root.findAllByProps({id:'smart-connection-form'}).length,0);
    assert.deepEqual(f.calls,[]);
  }finally{await f.close()}
});