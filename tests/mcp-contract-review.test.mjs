import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {McpContractReview,hasElevatedContractRisk}=await server.ssrLoadModule('/src/mcp-contract-review.jsx');
test.after(()=>server.close());

const benignChanges={
 previousDefinitionsAvailable:true,
 documentChanged:true,
 added:['new_action'],
 removed:[],
 removedCatalog:[],
 changed:[{name:'list_items',fields:['inputSchema']}],
 launcherChanged:[],
 tools:[{name:'list_items'}],
 requestedCsp:{},
 requestedPermissions:{},
 requestedCspChanged:false,
 requestedPermissionsChanged:false,
};

const elevatedChanges={
 ...benignChanges,
 requestedCspChanged:true,
 requestedPermissionsChanged:true,
 requestedCsp:{connectDomains:['https://api.example.com']},
 requestedPermissions:{camera:{}},
};

const textOf=node=>typeof node==='string'?node:Array.isArray(node)?node.map(textOf).join(''):node?.children?node.children.map(textOf).join(''):'';
const findButton=(root,label)=>root.findAllByType('button').find(node=>textOf(node)===label);

test('hasElevatedContractRisk flags only widened network, device, or account permissions',()=>{
 assert.equal(hasElevatedContractRisk(null),false);
 assert.equal(hasElevatedContractRisk(benignChanges),false);
 assert.equal(hasElevatedContractRisk({...benignChanges,requestedCspChanged:true}),true);
 assert.equal(hasElevatedContractRisk({...benignChanges,requestedPermissionsChanged:true}),true);
 assert.equal(hasElevatedContractRisk({...benignChanges,accountChanged:true}),true);
 assert.equal(hasElevatedContractRisk({...benignChanges,connectionChanged:true}),true);
 assert.equal(hasElevatedContractRisk({...benignChanges,hostAccountChanged:true}),true);
 assert.equal(hasElevatedContractRisk({...benignChanges,permissionsWidened:true}),true);
});

test('calm default banner warns about unsaved edits before review loads, shows Update view + Keep current view, zero checkboxes, and collapsed Technical details',async()=>{
 let component;
 await act(async()=>{
  component=create(React.createElement(McpContractReview,{
   canvas:{id:'view'},
   recovery:{status:'contract_changed',bindingRevision:'binding-1'},
   command:async()=>({bindingRevision:'binding-1',fingerprint:'reviewed',changes:benignChanges}),
   onApplied:async()=>{},
  }));
 });
 try{
  const section=component.root.findByType('section');
  assert.equal(section.props['data-tone'],'info');
  assert.match(textOf(section),/This tool was updated/);
  assert.match(textOf(section),/Update to use its new features/);
  assert.match(textOf(section),/Reloading this view resets unsaved edits/,'Initial banner must warn that reloading resets unsaved edits before review loads');
  assert.ok(findButton(component.root,'Update view'));
  assert.equal(findButton(component.root,'Update view').props.disabled,false);
  assert.ok(findButton(component.root,'Keep current view'));
  assert.equal(component.root.findAllByType('input').length,0,'Benign default banner must not force checkboxes');
  const details=component.root.findByType('details');
  assert.equal(details.props.open,false,'Technical details start collapsed');
  assert.equal(textOf(details.findByType('summary')),'Technical details');
  assert.equal(component.root.findAllByType('pre').length,0,'Raw JSON stays hidden until Technical details opens');

  // Opening Technical details loads review, reveals unsaved-edits summary, relabels primary action, and shows diffs + JSON
  await act(async()=>{details.props.onToggle({currentTarget:{open:true}})});
  assert.equal(component.root.findByType('details').props.open,true);
  assert.equal(component.root.findAllByType('pre').length,1);
  assert.match(textOf(component.root.findByType('section')),/Unsaved edits in this view will reset/);
  assert.ok(findButton(component.root,'Reload and reset edits'));
  assert.match(textOf(component.root.findByType('details')),/new_action/);
  assert.match(textOf(component.root.findByType('details')),/list_items \(inputSchema\)/);
  assert.equal(component.root.findAllByType('input').length,0,'Benign review still requires zero checkboxes');
 }finally{await act(async()=>component.unmount())}
});

test('benign non-destructive Update view (documentChanged=false) completes in one click without resetting local input',async()=>{
 const calls=[];let refreshed=0,component;
 const command=async(action,args)=>{
  calls.push({action,args});
  if(action==='smartTools.reviewView')return {bindingRevision:'binding-1',fingerprint:'fp-1',changes:{...benignChanges,documentChanged:false}};
  return {status:'ready'};
 };
 await act(async()=>{
  component=create(React.createElement(McpContractReview,{
   canvas:{id:'view'},
   recovery:{status:'contract_changed',bindingRevision:'binding-1'},
   command,
   onApplied:async()=>{refreshed++},
  }));
 });
 try{
  await act(async()=>findButton(component.root,'Update view').props.onClick());
  assert.equal(calls.length,2);
  assert.equal(calls[0].action,'smartTools.reviewView');
  assert.equal(calls[1].action,'smartTools.updateView');
  assert.deepEqual(calls[1].args,{
   canvasId:'view',
   expectedBindingRevision:'binding-1',
   reviewedContract:'fp-1',
   replaceDocument:false,
   discardLocalInput:false,
  });
  assert.equal(refreshed,1);
 }finally{await act(async()=>component.unmount())}
});

test('benign documentChanged=true stops after reading review to warn about unsaved edits before discarding local input',async()=>{
 const calls=[];const focused=[];let refreshed=0,component;
 const command=async(action,args)=>{
  calls.push({action,args});
  if(action==='smartTools.reviewView')return {bindingRevision:'binding-1',fingerprint:'fp-doc',changes:{...benignChanges,documentChanged:true}};
  return {status:'ready'};
 };
 await act(async()=>{
  component=create(React.createElement(McpContractReview,{
   canvas:{id:'view'},
   recovery:{status:'contract_changed',bindingRevision:'binding-1'},
   command,
   onApplied:async()=>{refreshed++},
  }),{createNodeMock:node=>({focus:()=>focused.push(node.type)})});
 });
 try{
  // First click only reads the review and surfaces the unsaved-edits reset warning instead of discarding input
  await act(async()=>findButton(component.root,'Update view').props.onClick());
  assert.equal(calls.length,1,'Must not auto-submit discardLocalInput=true before showing reviewed warning');
  assert.equal(calls[0].action,'smartTools.reviewView');
  assert.equal(refreshed,0);
  assert.equal(component.root.findByType('section').props['data-tone'],'info');
  assert.equal(focused.at(-1),'h3','Review heading receives focus when stopping for reload confirmation');
  assert.match(textOf(component.root),/Unsaved edits in this view will reset/);
  assert.equal(component.root.findAllByType('input').length,0,'Benign reload confirmation uses explicit relabeled action without checkboxes');
  const confirmBtn=findButton(component.root,'Reload and reset edits');
  assert.ok(confirmBtn,'Primary button explicitly names destructive reload action');
  assert.equal(confirmBtn.props.disabled,false);

  // Explicit confirmation click submits replaceDocument=true and discardLocalInput=true
  await act(async()=>confirmBtn.props.onClick());
  assert.equal(calls.length,2);
  assert.equal(calls[1].action,'smartTools.updateView');
  assert.deepEqual(calls[1].args,{
   canvasId:'view',
   expectedBindingRevision:'binding-1',
   reviewedContract:'fp-doc',
   replaceDocument:true,
   discardLocalInput:true,
  });
  assert.equal(refreshed,1);
 }finally{await act(async()=>component.unmount())}
});

test('benign documentChanged=true allows approving existing actions without reloading via Technical details',async()=>{
 const calls=[];let refreshed=0,component;
 const command=async(action,args)=>{
  calls.push({action,args});
  if(action==='smartTools.reviewView')return {bindingRevision:'binding-1',fingerprint:'fp-keep',changes:{...benignChanges,documentChanged:true}};
  return {status:'ready'};
 };
 await act(async()=>{
  component=create(React.createElement(McpContractReview,{
   canvas:{id:'view'},
   recovery:{status:'contract_changed',bindingRevision:'binding-1'},
   command,
   onApplied:async()=>{refreshed++},
  }));
 });
 try{
  await act(async()=>findButton(component.root,'Update view').props.onClick());
  assert.equal(calls.length,1);
  await act(async()=>{component.root.findByType('details').props.onToggle({currentTarget:{open:true}})});
  await act(async()=>findButton(component.root,'Approve existing actions without reloading').props.onClick());
  assert.equal(calls.length,2);
  assert.equal(calls[1].action,'smartTools.updateView');
  assert.equal(calls[1].args.replaceDocument,false);
  assert.equal(calls[1].args.discardLocalInput,false);
  assert.equal(refreshed,1);
 }finally{await act(async()=>component.unmount())}
});

test('elevated permission change blocks one-click apply, switches to warning tone, requires checkbox, and freezes pending state',async()=>{
 let finish,component;const calls=[];const pending=new Promise(resolve=>{finish=resolve});
 const focused=[];
 const command=async(action,args)=>{
  calls.push({action,args});
  if(action==='smartTools.reviewView')return {bindingRevision:'binding-1',fingerprint:'fp-elevated',changes:elevatedChanges};
  return pending;
 };
 await act(async()=>{
  component=create(React.createElement(McpContractReview,{
   canvas:{id:'view'},
   recovery:{status:'contract_changed',bindingRevision:'binding-1'},
   command,
   onApplied:async()=>{},
  }),{createNodeMock:node=>({focus:()=>focused.push(node.type)})});
 });
 try{
  // Clicking Update view discovers elevated permissions and stops for explicit confirmation
  await act(async()=>findButton(component.root,'Update view').props.onClick());
  assert.equal(calls.length,1,'Elevated permissions must NOT auto-submit updateView');
  assert.equal(component.root.findByType('section').props['data-tone'],'warning');
  assert.equal(focused.at(-1),'h3','Warning heading receives focus');
  assert.match(textOf(component.root.findByType('h3')),/Permission changes need confirmation/);
  assert.match(textOf(component.root),/network access and device or browser permissions/);
  assert.equal(findButton(component.root,'Reload and reset edits').props.disabled,true,'Primary action stays disabled until confirmed');

  // Check confirmation checkbox -> primary action enables -> submit freezes inputs while pending
  await act(async()=>component.root.findByType('input').props.onChange({target:{checked:true}}));
  assert.equal(findButton(component.root,'Reload and reset edits').props.disabled,false);
  let applying;
  await act(async()=>{applying=findButton(component.root,'Reload and reset edits').props.onClick()});
  assert.equal(component.root.findByType('input').props.disabled,true,'Checkbox freezes while approval is pending');
  assert.equal(calls.length,2);
  assert.equal(calls[1].action,'smartTools.updateView');
  assert.equal(calls[1].args.replaceDocument,true);
  assert.equal(calls[1].args.discardLocalInput,true);
  await act(async()=>{finish({status:'ready'});await applying});
 }finally{finish({});await act(async()=>component.unmount())}
});

for(const outcome of ['resolved','rejected'])test(`late ${outcome} contract read cannot replace a newer view's review`,async()=>{
 let finish,fail,component;
 const held=new Promise((resolve,reject)=>{finish=resolve;fail=reject});
 const render=revision=>React.createElement(McpContractReview,{
  canvas:{id:'view',revision},
  recovery:{status:'contract_changed',bindingRevision:`binding-${revision}`},
  command:()=>held,
  onApplied:async()=>{},
 });
 await act(async()=>{component=create(render(1))});
 try{
  let pending;
  await act(async()=>{pending=findButton(component.root,'Update view').props.onClick()});
  await act(async()=>component.update(render(2)));
  await act(async()=>{
   outcome==='resolved'
    ?finish({bindingRevision:'binding-1',fingerprint:'obsolete',changes:elevatedChanges})
    :fail(new Error('Old view no longer available'));
   await pending;
  });
  assert.equal(component.root.findByType('section').props['data-tone'],'info','Obsolete elevated review must not poison the newer view');
  assert.equal(component.root.findAllByProps({role:'alert'}).length,0,'An old request must not report an error on the new view');
  assert.equal(findButton(component.root,'Update view').props.disabled,false);
 }finally{await act(async()=>component.unmount())}
});

for(const destination of ['new-revision','closed'])test(`late approval receipt does not refresh a ${destination} view`,async()=>{
 let finish,component,refreshed=0;
 const held=new Promise(resolve=>{finish=resolve});
 const command=action=>action==='smartTools.reviewView'
  ?Promise.resolve({bindingRevision:'binding-1',fingerprint:'reviewed',changes:benignChanges})
  :held;
 const render=revision=>React.createElement(McpContractReview,{
  canvas:{id:'view',revision},
  recovery:{status:'contract_changed',bindingRevision:`binding-${revision}`},
  command,
  onApplied:async()=>{refreshed++},
 });
 await act(async()=>{component=create(render(1))});
 try{
  let pending;
  await act(async()=>findButton(component.root,'Update view').props.onClick());
  await act(async()=>{pending=findButton(component.root,'Reload and reset edits').props.onClick()});
  await act(async()=>destination==='closed'?component.unmount():component.update(render(2)));
  await act(async()=>{finish({status:'ready'});await pending});
  assert.equal(refreshed,0);
  if(destination!=='closed')assert.ok(findButton(component.root,'Update view'));
 }finally{if(destination!=='closed')await act(async()=>component.unmount())}
});

test('Keep current view collapses banner to trigger, restores focus, and clears elevated consent',async()=>{
 let component;const focused=[];
 const command=async()=>({bindingRevision:'binding-1',fingerprint:'reviewed',changes:elevatedChanges});
 await act(async()=>{
  component=create(React.createElement(McpContractReview,{
   canvas:{id:'view'},
   recovery:{status:'contract_changed',bindingRevision:'binding-1'},
   command,
   onApplied:async()=>{},
  }),{createNodeMock:node=>({focus:()=>focused.push(node.type)})});
 });
 try{
  await act(async()=>findButton(component.root,'Update view').props.onClick());
  assert.equal(focused.at(-1),'h3');
  await act(async()=>component.root.findByType('input').props.onChange({target:{checked:true}}));
  await act(async()=>findButton(component.root,'Keep current view').props.onClick());
  assert.equal(focused.at(-1),'button','Dismissing moves focus to the compact restore trigger');
  assert.ok(findButton(component.root,'Review tool changes'));

  // Reopen banner -> heading focused -> Update view reveals elevated warning with checkbox reset to unchecked
  await act(async()=>findButton(component.root,'Review tool changes').props.onClick());
  assert.equal(focused.at(-1),'h3');
  await act(async()=>findButton(component.root,'Update view').props.onClick());
  assert.equal(component.root.findByType('input').props.checked,false,'Cancelled confirmation consent must stay cleared');
 }finally{await act(async()=>component.unmount())}
});
