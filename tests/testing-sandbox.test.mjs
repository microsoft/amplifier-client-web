import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,ws:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {SandboxSetup}=await server.ssrLoadModule('/src/testing-settings.jsx');
const {TaskEnvironments}=await server.ssrLoadModule('/src/workspace-test-environments.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const originalStorage=globalThis.sessionStorage,storage=new Map();
globalThis.sessionStorage={getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)};
test.beforeEach(()=>storage.clear());
test.after(()=>{globalThis.sessionStorage=originalStorage;return server.close()});
const accepted=result=>({accepted:true,result});
const text=node=>typeof node==='string'?node:(node?.children||[]).map(text).join('');
const ordinaryText=root=>(root.toJSON()?.children||[]).filter(node=>node?.type!=='details').map(text).join('');
const button=(root,label)=>root.root.findAllByType('button').find(node=>text(node)===label);
const base={supported:true,package:{compatible:true,version:'0.21.1'},revision:'config-one',selected:null,operation:null,inspection:null,reason:'Check engines and prepared images.'};
const choice={id:'ubuntu-r2',baselineId:'ubuntu',label:'Ubuntu 24.04',baselineRevision:2,available:true,reasons:[]};
const checked={...base,operation:{id:'inspection-one',state:'completed',detail:'Choose a prepared image.'},inspection:{stateRoot:'/private/sandbox',guestReady:false,reason:'Choose an image.',engines:[{name:'qemu',installed:false,host_compatible:true}],choices:[choice]}};
async function mount(Component,props,run){let root;try{await act(async()=>{root=create(React.createElement(Component,props))});await run(root)}finally{await act(async()=>root?.unmount())}}

test('Settings reads only metadata then explicitly sets up the public default and pins selection',async()=>{
 const calls=[];let current=base,resolve;
 const dispatch=async(name,args)=>{calls.push({name,args});if(name==='testing.sandbox.read')return accepted(current);if(name==='testing.sandbox.setup')return new Promise(done=>{resolve=()=>{current=checked;done(accepted(checked))}});return accepted({...checked,operation:{id:'select-one',state:'accepted',detail:'Checking exact selection…'}})};
 await mount(SandboxSetup,{act:dispatch},async root=>{
  assert.deepEqual(calls,[{name:'testing.sandbox.read',args:{}}]);
  assert.ok(button(root,'Set up Sandbox'));assert.match(text(root.toJSON()),/Run work in an isolated computer/);
  assert.match(text(root.root.findByType('details')),/software is included/);
  assert.doesNotMatch(ordinaryText(root),/software is included|Folder:|setup records/);
  await act(async()=>{button(root,'Set up Sandbox').props.onClick();button(root,'Set up Sandbox').props.onClick()});
  assert.equal(calls.length,2);assert.equal(calls[1].name,'testing.sandbox.setup');assert.equal(calls[1].args.expectedRevision,'config-one');assert.ok(calls[1].args.requestId);assert.equal('stateRoot' in calls[1].args,false);
  assert.equal(button(root,'Set up Sandbox').props.disabled,true);
  await act(async()=>resolve());assert.match(text(root.root.findByType('details')),/qemu: Not available/);assert.match(text(root.root.findByType('details')),/readiness have not been tested/);
  assert.doesNotMatch(ordinaryText(root),/qemu|readiness have not been tested/);
  assert.match(ordinaryText(root),/ubuntu.*revision 2/);
  assert.match(ordinaryText(root),/Applies to new environments/);
  await act(async()=>button(root,'Use ubuntu · revision 2').props.onClick());
  assert.equal(calls[2].name,'testing.sandbox.select');assert.equal(calls[2].args.inspectionId,'inspection-one');assert.equal(calls[2].args.candidateId,'ubuntu-r2');assert.equal(calls[2].args.expectedRevision,'config-one');
 });
});

test('missing prerequisite prevents choosing, and lost acknowledgment only reads saved status',async()=>{
 const calls=[];const unavailable={...checked,inspection:{...checked.inspection,choices:[{...choice,available:false,reasons:['A compatible engine is missing.']}]}};
 const dispatch=async(name,args)=>{calls.push(name);if(name==='testing.sandbox.read')return accepted(unavailable);throw Error('Lost result')};
 await mount(SandboxSetup,{act:dispatch},async root=>{
  assert.equal(button(root,'Use ubuntu · revision 2').props.disabled,true);
  assert.match(text(root.toJSON()),/compatible engine is missing/);
  await act(async()=>button(root,'Check availability only').props.onClick());
  assert.deepEqual(calls,['testing.sandbox.read','testing.sandbox.check','testing.sandbox.read']);
  assert.match(text(root.toJSON()),/Couldn’t confirm setup\. Refresh status to check its result\./);
 });
});

test('a late passive read cannot replace a newer setup request or rewrite the advanced folder',async()=>{
 let reads=0,late;const calls=[];
 const running={...base,operation:{id:'new-check',state:'running',detail:'The new availability check is running.'}};
 const dispatch=async(name,args)=>{
  calls.push({name,args});
  if(name==='testing.sandbox.read')return ++reads===1?accepted(base):new Promise(resolve=>{late=()=>resolve(accepted(checked))});
  return accepted(running);
 };
 await mount(SandboxSetup,{act:dispatch},async root=>{
  await act(async()=>{button(root,'Refresh Sandbox status').props.onClick()});
  const folder='/private/existing folder ';
  await act(async()=>root.root.findByType('input').props.onChange({target:{value:folder}}));
  await act(async()=>button(root,'Set up Sandbox').props.onClick());
  assert.equal(calls.at(-1).args.stateRoot,folder);
  await act(async()=>late());
  assert.match(text(root.toJSON()),/The new availability check is running/);
  assert.equal(button(root,'Use ubuntu · revision 2'),undefined);
  assert.equal(button(root,'Set up Sandbox').props.disabled,true);
 });
});

test('interrupted setup continues the original request after reload without adopting edited folder or new revision',async()=>{
 const request={requestId:'original-setup',expectedRevision:'original-config',stateRoot:'/original/private'};
 let current={...base,revision:'new-config',operation:{id:'original-id',state:'outcome_unknown',canContinue:true,request,detail:'Interrupted'}};
 const calls=[];let finish;
 const dispatch=async(name,args)=>{
  calls.push({name,args});
  if(name==='testing.sandbox.read')return accepted(current);
  return new Promise(resolve=>{finish=()=>{current={...checked,operation:{id:'original-id',state:'completed'},inspection:{...checked.inspection,prepared:{preset:'ubuntu-command',stage:'imported-unobserved'}}};resolve(accepted(current))}});
 };
 await mount(SandboxSetup,{act:dispatch},async root=>{
  assert.match(ordinaryText(root),/check or finish the original preparation/);
  assert.equal(button(root,'Check availability only').props.disabled,true);
  await act(async()=>root.root.findByType('input').props.onChange({target:{value:'/different/private'}}));
  await act(async()=>{button(root,'Continue setup').props.onClick();button(root,'Continue setup').props.onClick()});
  assert.deepEqual(calls,[{name:'testing.sandbox.read',args:{}},{name:'testing.sandbox.setup',args:request}]);
  assert.equal(button(root,'Continue setup').props.disabled,true);
  await act(async()=>finish());
  assert.match(ordinaryText(root),/Ubuntu is prepared\. Choose it for future work/);
  assert.doesNotMatch(ordinaryText(root),/Interrupted|needs its original result|ready to run/);
  assert.ok(button(root,'Use ubuntu · revision 2'));
  assert.equal(calls.filter(call=>call.name==='testing.sandbox.select').length,0);
 });
});

test('availability-only remains an explicit download-free action when no image exists',async()=>{
 const calls=[];
 await mount(SandboxSetup,{act:async(name,args)=>{calls.push({name,args});return accepted(base)}},async root=>{
  assert.match(ordinaryText(root),/setup may download Ubuntu/);
  await act(async()=>button(root,'Check availability only').props.onClick());
  assert.deepEqual(calls.map(call=>call.name),['testing.sandbox.read','testing.sandbox.check']);
  assert.equal(button(root,'Set up Sandbox').props.disabled,false);
 });
});

test('same-label images remain distinguishable and select only the exact displayed candidate',async()=>{
 const second={...choice,id:'project-r3',baselineId:'project-work',baselineRevision:3};
 const calls=[];let current={...checked,inspection:{...checked.inspection,choices:[choice,second]}};
 const dispatch=async(name,args)=>{
  calls.push({name,args});
  if(name==='testing.sandbox.select')current={...current,selected:{baselineId:second.baselineId,baselineRevision:second.baselineRevision,name:second.label,location:'This computer'},operation:{id:'selected-two',state:'completed'}};
  return accepted(current);
 };
 await mount(SandboxSetup,{act:dispatch},async root=>{
  assert.ok(button(root,'Use ubuntu · revision 2'));
  assert.ok(button(root,'Use project-work · revision 3'));
  assert.deepEqual(calls.map(call=>call.name),['testing.sandbox.read']);
  await act(async()=>{button(root,'Use project-work · revision 3').props.onClick();button(root,'Use project-work · revision 3').props.onClick()});
  assert.equal(calls.length,2);
  const {requestId,...selected}=calls[1].args;assert.ok(requestId);
  assert.deepEqual({name:calls[1].name,args:selected},{name:'testing.sandbox.select',args:{expectedRevision:'config-one',inspectionId:'inspection-one',candidateId:'project-r3'}});
  assert.match(ordinaryText(root),/Selected: project-work · revision 3 · Ubuntu 24.04 · This computer/);
  assert.match(ordinaryText(root),/Applies to new environments/);
  assert.doesNotMatch(ordinaryText(root),/ready to run/i);
 });
});

for(const unavailable of [{supported:false,package:{compatible:true},reason:'Sandbox is unavailable on this host.'},{supported:true,package:{compatible:false},reason:'The included Sandbox software needs repair.'}])test('unsupported or incompatible Sandbox preserves its refusal: '+unavailable.reason,async()=>{
 const calls=[];
 await mount(SandboxSetup,{act:async(name,args)=>{calls.push({name,args});return accepted({...base,...unavailable})}},async root=>{
  assert.equal(button(root,'Set up Sandbox'),undefined);
  assert.equal(root.root.findAllByType('input').length,0);
  assert.match(ordinaryText(root),new RegExp(unavailable.reason.replaceAll('.','\\.')));
  assert.doesNotMatch(ordinaryText(root),/ready to run|Availability checked/i);
  assert.deepEqual(calls,[{name:'testing.sandbox.read',args:{}}]);
 });
});

const sandboxPage=row=>({items:row?[row]:[],capability:{status:'configured',profiles:[{id:'sandbox',label:'Ubuntu'}]},setup:{backend:'sandbox',status:'configured',guestReady:false}});
const row={id:'sandbox-one',revision:3,provider:'sandbox',name:'Ubuntu',location:'This computer',status:'running'};
test('configured Sandbox starts without a queue or source-copy promise',async()=>{
 const calls=[];await mount(TaskEnvironments,{workspaceId:'w',sessionId:'a',active:true,act:async(name,args)=>{calls.push({name,args});return accepted(name==='workspace.environments.read'?sandboxPage():{request:{state:'completed'}})}},async root=>{
  assert.equal(button(root,'Start test environment').props.disabled,false);
  assert.equal(button(root,'Queue check'),undefined);assert.doesNotMatch(text(root.toJSON()),/Starting uses a snapshot|Setup downloads/);
  await act(async()=>root.root.findByProps({'aria-label':'Start test environment'}).props.onSubmit({preventDefault(){}}));
  assert.equal(calls[1].name,'workspace.environments.start');assert.equal(calls[1].args.profileId,'sandbox');
 });
});

test('Sandbox task sends exact argv and permits its existing stop/remove owner without Docker recovery fields',async()=>{
 let current=row;const calls=[];
 await mount(TaskEnvironments,{workspaceId:'w',sessionId:'a',active:true,act:async(name,args)=>{calls.push({name,args});return accepted(name==='workspace.environments.read'?sandboxPage(current):{request:{state:'completed'}})}},async root=>{
  assert.match(text(root.toJSON()),/Ubuntu.*This computer/);assert.equal(button(root,'Shut down Sandbox').props.disabled,false);
  assert.equal(button(root,'Save artifact evidence'),undefined);assert.equal(button(root,'Inspect original removal'),undefined);
  const program=root.root.findAllByType('input').find(node=>node.props.placeholder==='/usr/bin/python3');
  const args=root.root.findAllByType('textarea')[0];
  await act(async()=>program.props.onChange({target:{value:'/usr/bin/printf'}}));
  await act(async()=>args.props.onChange({target:{value:'%s\nvalue with spaces'}}));
  await act(async()=>root.root.findByProps({'aria-label':'Run Sandbox program'}).props.onSubmit({preventDefault(){}}));
  assert.deepEqual(calls[1].args.argv,['/usr/bin/printf','%s','value with spaces']);assert.equal('command' in calls[1].args,false);
  current={...row,status:'stopped',revision:4};await act(async()=>button(root,'Refresh test environments').props.onClick());
  await act(async()=>button(root,'Remove environment…').props.onClick());
  assert.match(text(root.toJSON()),/deletes the stopped Sandbox disk.*Guest files are not exported/);
  assert.doesNotMatch(text(root.toJSON()),/removed only after those files are saved/);
  await act(async()=>button(root,'Delete Sandbox disk').props.onClick());
  const remove=calls.find(call=>call.name==='workspace.environments.remove');assert.equal(remove.args.expectedRevision,4);
 });
});

test('an unknown Sandbox program keeps the normal shutdown and observation controls',async()=>{
 const unknown={...row,status:'unknown',lastOperation:{action:'workspace.environments.execute',state:'outcome_unknown',updatedAt:1,result:{}}};
 const calls=[];
 await mount(TaskEnvironments,{workspaceId:'w',sessionId:'a',active:true,act:async(name,args)=>{
  calls.push({name,args});return accepted(name==='workspace.environments.read'?sandboxPage(unknown):{request:{state:'completed'}});
 }},async root=>{
  const program=root.root.findAllByType('input').find(node=>node.props.placeholder==='/usr/bin/python3');
  await act(async()=>program.props.onChange({target:{value:'/usr/bin/true'}}));
  assert.equal(button(root,'Run program').props.disabled,true);
  assert.equal(button(root,'Shut down Sandbox').props.disabled,false);
  assert.equal(button(root,'Check and recover').props.disabled,false);
  await act(async()=>button(root,'Shut down Sandbox').props.onClick());
  assert.equal(calls[1].name,'workspace.environments.stop');
  assert.equal(calls[1].args.expectedRevision,3);
 });
});

const desktopSettings={kind:'windows-desktop',memoryMb:4096,name:'Windows desktop',location:'This computer',network:'none',retention:'destroy',profile:'installer'};
const desktopChoice={id:'windows-desktop',label:'Windows desktop',available:true,reasons:[],settings:desktopSettings};
const desktopInspection={...checked,inspection:{...checked.inspection,choices:[desktopChoice],engines:[]}};
const desktopProfile={id:'sandbox',label:'Windows desktop',kind:'windows-desktop',lifetime:'disposable',operations:['start','open','reconcile','remove']};
const desktopRow={...row,kind:'windows-desktop',name:'Windows desktop',lifetime:'disposable',operations:['open','reconcile','remove']};
const desktopPage=(resource=null,profile=desktopProfile)=>({...sandboxPage(resource),capability:{status:'configured',profiles:[profile]}});

test('Windows desktop selection uses the exact choice without a prepared-image or revision claim',async()=>{
 const calls=[];let current=desktopInspection;
 await mount(SandboxSetup,{act:async(name,args)=>{
  calls.push({name,args});
  if(name==='testing.sandbox.select')current={...current,selected:desktopSettings};
  return accepted(current);
 }},async root=>{
  assert.deepEqual(calls,[{name:'testing.sandbox.read',args:{}}]);
  assert.ok(button(root,'Use Windows desktop'));assert.match(ordinaryText(root),/4 GiB memory · No network access/);
  assert.match(ordinaryText(root),/Closing a desktop discards its contents/);
  assert.doesNotMatch(ordinaryText(root),/revision|undefined|prepared.*image|ready to run/i);
  await act(async()=>button(root,'Use Windows desktop').props.onClick());
  const {requestId,...args}=calls[1].args;assert.ok(requestId);
  assert.deepEqual({name:calls[1].name,args},{name:'testing.sandbox.select',args:{expectedRevision:'config-one',inspectionId:'inspection-one',candidateId:'windows-desktop'}});
  assert.match(ordinaryText(root),/Selected: Windows desktop · This computer/);
  assert.doesNotMatch(text(root.toJSON()),/undefined|revision undefined/);
 });
});

test('Windows desktop setup keeps unmet prerequisites visible and refuses selection',async()=>{
 const calls=[];
 const current={...desktopInspection,inspection:{...desktopInspection.inspection,choices:[{...desktopChoice,available:false,reasons:['Enable Windows Sandbox in Windows settings, then restart this computer.']} ]}};
 await mount(SandboxSetup,{act:async(name,args)=>{calls.push({name,args});return accepted(current)}},async root=>{
  assert.equal(button(root,'Use Windows desktop').props.disabled,true);
  assert.match(ordinaryText(root),/Enable Windows Sandbox in Windows settings/);
  assert.deepEqual(calls,[{name:'testing.sandbox.read',args:{}}]);
 });
});

test('Windows desktop creation uses the existing task request without queue or guest-command controls',async()=>{
 const calls=[];
 await mount(TaskEnvironments,{workspaceId:'w',sessionId:'a',active:true,act:async(name,args)=>{
  calls.push({name,args});return accepted(name==='workspace.environments.read'?{...desktopPage(),capability:{...desktopPage().capability,status:'ready'}}:{request:{state:'completed'}});
 }},async root=>{
  assert.equal(button(root,'Create Windows desktop').props.disabled,false);
  assert.equal(root.root.findAllByType('textarea').length,0);
  assert.equal(button(root,'Queue check'),undefined);assert.equal(button(root,'Start test environment'),undefined);
  assert.match(text(root.toJSON()),/Network access is off/);
  assert.doesNotMatch(text(root.toJSON()),/starting image|Stop keeps|snapshot of its working folder/);
  await act(async()=>root.root.findByProps({'aria-label':'Create Windows desktop'}).props.onSubmit({preventDefault(){}}));
  const {requestId,...args}=calls[1].args;assert.ok(requestId);
  assert.deepEqual({name:calls[1].name,args},{name:'workspace.environments.start',args:{workspaceId:'w',sessionId:'a',profileId:'sandbox'}});
 });
});

test('Windows desktop opens and inspects the exact resource, then explicitly closes and discards it',async()=>{
 const calls=[];
 await mount(TaskEnvironments,{workspaceId:'w',sessionId:'a',active:true,act:async(name,args)=>{
  calls.push({name,args});return accepted(name==='workspace.environments.read'?desktopPage(desktopRow):{request:{state:'completed'}});
 }},async root=>{
  for(const label of ['Run program','Run check','Shut down Sandbox','Stop and keep data','Save artifact evidence','Remove environment…'])assert.equal(button(root,label),undefined,label);
  assert.equal(root.root.findAllByType('textarea').length,0);
  await act(async()=>button(root,'Open desktop').props.onClick());
  await act(async()=>button(root,'Inspect desktop').props.onClick());
  await act(async()=>button(root,'Close and discard…').props.onClick());
  assert.equal(calls.filter(call=>call.name==='workspace.environments.remove').length,0,'opening confirmation has no removal effect');
  assert.match(text(root.toJSON()),/discards everything inside it\. Files are not exported/);
  await act(async()=>button(root,'Keep environment').props.onClick());
  assert.equal(button(root,'Close and discard desktop'),undefined);
  await act(async()=>button(root,'Close and discard…').props.onClick());
  await act(async()=>button(root,'Close and discard desktop').props.onClick());
  const mutations=calls.filter(call=>call.name!=='workspace.environments.read');
  assert.deepEqual(mutations.map(call=>call.name),['workspace.environments.open','workspace.environments.reconcile','workspace.environments.remove']);
  for(const mutation of mutations){const {requestId,...args}=mutation.args;assert.ok(requestId);assert.deepEqual(args,{workspaceId:'w',sessionId:'a',id:'sandbox-one',expectedRevision:3})}
 });
});

test('an unknown Windows desktop can be inspected or explicitly discarded without reopening it',async()=>{
 const current={...desktopRow,status:'unknown',lastOperation:{action:'workspace.environments.open',state:'outcome_unknown',result:{}}};
 const calls=[];
 await mount(TaskEnvironments,{workspaceId:'w',sessionId:'a',active:true,act:async(name,args)=>{calls.push({name,args});return accepted(desktopPage(current))}},async root=>{
  assert.equal(button(root,'Open desktop').props.disabled,true);
  assert.equal(button(root,'Inspect desktop').props.disabled,false);
  assert.equal(button(root,'Close and discard…').props.disabled,false);
  assert.match(text(root.toJSON()),/original request result is uncertain/);
  assert.deepEqual(calls.map(call=>call.name),['workspace.environments.read']);
 });
});

for(const mode of ['missing operations','retained lifetime','read only','removed'])test('Windows desktop does not infer controls for '+mode,async()=>{
 const resource={...desktopRow,...(mode==='missing operations'?{operations:[]}:mode==='retained lifetime'?{lifetime:'persistent'}:mode==='removed'?{status:'removed'}:{})};
 const profile={...desktopProfile,...(mode==='missing operations'?{operations:[]}:mode==='retained lifetime'?{lifetime:'persistent'}:{})};
 await mount(TaskEnvironments,{workspaceId:'w',sessionId:'a',active:true,readOnly:mode==='read only',act:async()=>accepted(desktopPage(resource,profile))},async root=>{
  for(const label of ['Open desktop','Inspect desktop','Close and discard…','Run program','Run check','Shut down Sandbox','Stop and keep data','Save artifact evidence'])assert.equal(button(root,label),undefined,label);
  if(mode!=='removed')assert.equal(button(root,'Create Windows desktop'),undefined);
  assert.equal(root.root.findAllByType('textarea').length,0);
 });
});

test('a lost Windows desktop open reply retains its exact request and never replays on refresh',async()=>{
 const calls=[];
 await mount(TaskEnvironments,{workspaceId:'w',sessionId:'a',active:true,act:async(name,args,meta)=>{
  calls.push({name,args,meta});if(name==='workspace.environments.open')throw Error('Connection lost');return accepted(desktopPage(desktopRow));
 }},async root=>{
  await act(async()=>button(root,'Open desktop').props.onClick());
  assert.equal(button(root,'Open desktop').props.disabled,true);assert.equal(button(root,'Close and discard…').props.disabled,true);
  await act(async()=>button(root,'Refresh test environments').props.onClick());
  assert.equal(calls.filter(call=>call.name==='workspace.environments.open').length,1);
  await act(async()=>button(root,'Check the same environment request').props.onClick());
  const attempts=calls.filter(call=>call.name==='workspace.environments.open');
  assert.equal(attempts.length,2);assert.deepEqual(attempts[1],attempts[0],'explicit request inspection uses the same receipt and command identity');
 });
});

const presetList=['ubuntu-command','ubuntu-reach-dtu'];

test('switching Sandbox preset to ubuntu-reach-dtu prepares browser & DTU even when Ubuntu command exists',async()=>{
 const calls=[];
 const dispatch=async(name,args)=>{calls.push({name,args});return accepted({...checked,presets:presetList})};
 await mount(SandboxSetup,{act:dispatch},async root=>{
  const select=root.root.findByProps({'aria-label':'Sandbox preset'});
  assert.equal(select.props.value,'ubuntu-command');
  assert.ok(button(root,'Check availability'));
  assert.doesNotMatch(ordinaryText(root),/one-time setup VM/);
  assert.match(text(root.root.findByType('details')),/does not install engines, change system permissions or start a guest\./);
  await act(async()=>select.props.onChange({target:{value:'ubuntu-reach-dtu'}}));
  assert.match(ordinaryText(root),/Downloads Ubuntu and runs a one-time setup VM to install browser automation and container tools\./);
  assert.doesNotMatch(text(root.root.findByType('details')),/or start a guest/);
  assert.match(text(root.root.findByType('details')),/runs a one-time setup VM to install browser automation and container tools/);
  assert.ok(button(root,'Prepare Ubuntu + browser & DTU'));
  await act(async()=>button(root,'Prepare Ubuntu + browser & DTU').props.onClick());
  assert.equal(calls.at(-1).name,'testing.sandbox.setup');
  assert.equal(calls.at(-1).args.preset,'ubuntu-reach-dtu');
  assert.equal('stateRoot' in calls.at(-1).args,false);
  await act(async()=>root.root.findByType('input').props.onChange({target:{value:'/private/custom-sandbox'}}));
  await act(async()=>button(root,'Prepare Ubuntu + browser & DTU').props.onClick());
  assert.equal(calls.at(-1).name,'testing.sandbox.setup');
  assert.equal(calls.at(-1).args.preset,'ubuntu-reach-dtu');
  assert.equal(calls.at(-1).args.stateRoot,'/private/custom-sandbox');
 });
});

test('Browser & DTU choices show capability indicator and suppress redundant prepare only when provisioned is true',async()=>{
 const seedOnlyChoice={...choice,id:'ubuntu-reach-dtu-r1',baselineId:'ubuntu-reach-dtu',baselineRevision:1,reachChannel:true,previewChannel:true,networkProxy:true};
 const provisionedChoice={...seedOnlyChoice,provisioned:true};
 const calls=[];
 let current={...checked,presets:presetList,inspection:{...checked.inspection,choices:[choice,provisionedChoice]}};
 await mount(SandboxSetup,{act:async(name,args)=>{calls.push({name,args});return accepted(current)}},async root=>{
  assert.ok(button(root,'Use ubuntu · revision 2'));
  assert.ok(button(root,'Use ubuntu-reach-dtu · revision 1 · Browser & DTU'));
  const select=root.root.findByProps({'aria-label':'Sandbox preset'});
  await act(async()=>select.props.onChange({target:{value:'ubuntu-reach-dtu'}}));
  assert.ok(!button(root,'Prepare Ubuntu + browser & DTU'));
  assert.ok(button(root,'Check availability'));
  assert.doesNotMatch(ordinaryText(root),/one-time setup VM/);
  assert.match(text(root.root.findByType('details')),/or start a guest/);
  await act(async()=>button(root,'Check availability').props.onClick());
  assert.equal(calls.at(-1).name,'testing.sandbox.check');
  assert.equal('preset' in calls.at(-1).args,false);
  for(const unprovisioned of [seedOnlyChoice,{...seedOnlyChoice,provisioned:false}]){
   current={...checked,presets:presetList,inspection:{...checked.inspection,choices:[choice,unprovisioned]}};
   await act(async()=>button(root,'Refresh Sandbox status').props.onClick());
   assert.ok(!button(root,'Use ubuntu-reach-dtu · revision 1 · Browser & DTU'));
   assert.ok(button(root,'Use ubuntu-reach-dtu · revision 1'));
   assert.ok(button(root,'Prepare Ubuntu + browser & DTU'));
   assert.match(ordinaryText(root),/one-time setup VM/);
  }
 });
});

test('preset selector stays hidden when host does not advertise ubuntu-reach-dtu and default setup omits preset',async()=>{
 const calls=[];
 await mount(SandboxSetup,{act:async(name,args)=>{calls.push({name,args});return accepted(base)}},async root=>{
  assert.equal(root.root.findAllByType('select').length,0);
  assert.doesNotMatch(ordinaryText(root),/Sandbox preset|Ubuntu \+ browser & DTU/);
  await act(async()=>button(root,'Set up Sandbox').props.onClick());
  assert.equal(calls.at(-1).name,'testing.sandbox.setup');
  assert.equal('preset' in calls.at(-1).args,false);
 });
 const presetCalls=[];
 await mount(SandboxSetup,{act:async(name,args)=>{presetCalls.push({name,args});return accepted({...base,presets:presetList})}},async root=>{
  assert.equal(root.root.findByProps({'aria-label':'Sandbox preset'}).props.value,'ubuntu-command');
  await act(async()=>button(root,'Set up Sandbox').props.onClick());
  assert.equal(presetCalls.at(-1).name,'testing.sandbox.setup');
  assert.equal('preset' in presetCalls.at(-1).args,false);
 });
});

test('Continue setup displays the retained operation request preset in the disabled selector',async()=>{
 const request={requestId:'reach-setup-1',expectedRevision:'config-one',preset:'ubuntu-reach-dtu'};
 const current={...base,presets:presetList,operation:{id:'op-reach',state:'outcome_unknown',canContinue:true,request,detail:'Interrupted'}};
 const calls=[];
 await mount(SandboxSetup,{act:async(name,args)=>{calls.push({name,args});return accepted(current)}},async root=>{
  const select=root.root.findByProps({'aria-label':'Sandbox preset'});
  assert.equal(select.props.value,'ubuntu-reach-dtu');
  assert.equal(select.props.disabled,true);
  await act(async()=>button(root,'Continue setup').props.onClick());
  assert.deepEqual(calls.at(-1),{name:'testing.sandbox.setup',args:request});
 });
});

test('Windows desktop hosts do not show the Linux Sandbox preset selector',async()=>{
 await mount(SandboxSetup,{act:async()=>accepted({...desktopInspection,presets:presetList})},async root=>{
  assert.equal(root.root.findAllByType('select').length,0);
  assert.doesNotMatch(ordinaryText(root),/Sandbox preset|Ubuntu \+ browser & DTU/);
 });
});

test('Continue setup surfaces the host error detail alongside continuation guidance and falls back cleanly when absent',async()=>{
 const request={requestId:'reach-setup-fail',expectedRevision:'config-one',preset:'ubuntu-reach-dtu'};
 const detail='Sandbox setup failed (reach-dtu-bake-failed): Preparing the Ubuntu browser and container image failed during one-time setup. Check outbound internet access and free disk space, then continue setup.';
 const failed={...base,presets:presetList,operation:{id:'op-fail',state:'outcome_unknown',canContinue:true,request,detail}};
 await mount(SandboxSetup,{act:async()=>accepted(failed)},async root=>{
  const alertText=text(root.root.findByProps({role:'alert'}));
  assert.match(alertText,/Sandbox setup failed \(reach-dtu-bake-failed\): Preparing the Ubuntu browser and container image failed during one-time setup\./);
  assert.match(alertText,/Continue setup to check or finish the original preparation\./);
  assert.doesNotMatch(alertText,/\.\./);
  assert.ok(button(root,'Continue setup'));
 });
 for(const missingDetail of [undefined,'','   ','Continue setup to check or finish the original preparation.']){
  const fallback={...base,presets:presetList,operation:{id:'op-fallback',state:'outcome_unknown',canContinue:true,request,...(missingDetail===undefined?{}:{detail:missingDetail})}};
  await mount(SandboxSetup,{act:async()=>accepted(fallback)},async root=>{
   const alertText=text(root.root.findByProps({role:'alert'}));
   assert.equal(alertText,'Continue setup to check or finish the original preparation.');
   assert.ok(button(root,'Continue setup'));
  });
 }
});
