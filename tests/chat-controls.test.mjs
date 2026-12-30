import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act as renderAct} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {AttachmentStrip,ModelControl,readAttachment,useNextMessageConfiguration}=await server.ssrLoadModule('/src/chat-controls.jsx');
const {ComposerOptions}=await server.ssrLoadModule('/src/composer-options.jsx');
const record=calls=>async(name,args)=>{calls.push({name,args});return {accepted:true,...(name==='conversation.configure'?{result:{revision:args.expectedRevision+1}}:{})}};
// Match the actual form control, not ModelSelect's component props. A user
// change must exercise both onChange and onCommit on the rendered element.
const field=(root,id)=>root.root.find(node=>typeof node.type==='string'&&node.props.id===id);
const optionValues=(root,id)=>field(root,id).findAllByType('option').map(node=>node.props.value);
const renderedText=node=>typeof node==='string'?node:Array.isArray(node)?node.map(renderedText).join(''):renderedText(node?.children||[]);
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>server.close());
test('attachment labels retain complete text with separate metadata and unchanged actions',async()=>{
 for(const kind of ['image','text-preview','link']){
  const calls=[],removed=[],name='long-filename-'.repeat(30)+(kind==='image'?'.png':'.txt');
  const file={id:'a'.repeat(32),name,size:4096,mime:kind==='image'?'image/png':'text/plain',
   source:'clipboard-text',preview:'Long pasted excerpt. '.repeat(40),url:'/api/attachments/'+'a'.repeat(32)};
  let root;
  try{
   await renderAct(async()=>root=create(React.createElement(AttachmentStrip,{items:[file],privateDraft:true,remove:id=>removed.push(id),
    ...(kind==='text-preview'?{act:record(calls),sessionId:'chat'}:{})})));
   assert.equal(root.root.findByProps({className:'a-attachments'}).props['data-private'],true);
   const label=root.root.findByProps({className:'a-attachment-label'}),control=label.parent;
   assert.equal(renderedText(label),kind==='image'?name:file.preview);
   assert.equal(control.props.title,name);
   assert.equal(renderedText(control.findByType('small')),kind==='link'?'Pasted text · 4 KB':'4 KB');
   assert.deepEqual(calls,[],'Rendering does not fetch/open the attachment');
   if(kind==='text-preview'){
    await renderAct(async()=>control.props.onClick());
    assert.deepEqual(calls,[{name:'canvas.openAttachment',args:{sessionId:'chat',id:file.id}}]);
    assert.equal(root.root.findByProps({'aria-label':'Download '+name}).props.download,name);
   }else if(kind==='image'){
    assert.equal(root.root.findAllByProps({'aria-label':'Preview '+name}).length,1,'Image thumbnail and label share one focusable preview button');
    assert.equal(control.props['aria-haspopup'],'dialog');assert.equal(control.props['aria-label'],'Preview '+name);
   }
   else{assert.equal(control.props.href,file.url);assert.equal(control.props.rel,'noopener noreferrer')}
   // No mounted DOM/focus in react-test-renderer. The browser journey covers
   // native focused removal; this unit still verifies exact remove identity.
   await renderAct(async()=>root.root.findByProps({'aria-label':'Remove '+name}).props.onClick({currentTarget:{ownerDocument:{activeElement:null}}}));
   assert.deepEqual(removed,[file.id]);
  }finally{await renderAct(async()=>root?.unmount())}
 }
});
test('an external agent without settings does not discover or configure local models and bundles',async()=>{
 const calls=[],session={id:'external-chat',externalAgent:{id:'remote',label:'Project assistant'}};
 let root;
 try{
  await renderAct(async()=>root=create(React.createElement(ComposerOptions,{state:{view:{}},session,act:record(calls)})));
  assert.equal(root.toJSON(),null);
  assert.equal(root.root.findAllByProps({'aria-label':'Model and reasoning settings'}).length,0);
  assert.equal(root.root.findAllByProps({role:'dialog'}).length,0);
  assert.deepEqual(calls,[],'External presentation must not load the local runtime');
 }finally{await renderAct(async()=>root?.unmount())}
});
test('one compact model panel embeds bundle choices under Advanced and shares its revision chain',async()=>{
 const calls=[],session={id:'chat',status:'idle',bundle:'work',nextMessageRevision:4};
 const selection={instance:'one',model:'model',effort:'high'};
 const state={view:{composerModel:{open:true,sessionId:'chat',...selection}},
  modelCatalogs:{'account-one':{phase:'ready',models:['model','other']}},
  registeredBundles:[{value:'work',label:'Work'},{value:'research',label:'Research'}],
  runtimeControl:{chat:{'configuration.catalog':{configurationRevision:0,nextMessageRevision:4,
   providers:[{id:'one',displayName:'Personal',sharedCatalogKey:'account-one',info:{defaults:{model:'model'},config_fields:[{id:'reasoning_effort',choices:['low','high']}]}}],
   effective:selection}}}};
 let root;
 try{
  await renderAct(async()=>root=create(React.createElement(ComposerOptions,{state,session,act:record(calls)})));
  const dialog=root.root.findByProps({role:'dialog','aria-label':'Model for this chat'});
  assert.equal(root.root.findAllByProps({role:'dialog'}).length,1);
  for(const name of ['model','provider'])assert.notEqual(dialog.findByProps({'data-composer-page':name}).props.hidden,true);
  assert.equal(dialog.findAllByProps({'data-composer-page':'overview'}).length,0);
  assert.equal(dialog.findAllByProps({'aria-label':'Back to chat options'}).length,0);
  const advanced=dialog.findByProps({className:'a-picker-advanced'});
  assert.equal(advanced.findAllByProps({id:'chat-effort'}).length,0);
  assert.equal(dialog.findByProps({id:'chat-effort'}).type,'input');
  assert.ok(advanced.findByProps({'data-part':'model-pricing-announcement'}));
  assert.ok(advanced.findAllByType('button').some(b=>b.children.includes('Enter an exact model ID')));
  assert.deepEqual(advanced.findAllByType('summary')[0].children,['Advanced']);
  assert.notEqual(advanced.props.open,true);
  assert.equal(advanced.findByProps({id:'composer-options-bundle'}).props.value,'work');
  assert.equal(root.root.findAllByProps({'aria-label':'Conversation bundle'}).length,0,'Bundle has no second trigger/dialog');
  assert.equal(calls.some(c=>c.name==='conversation.configure'),false,'Opening the panel does not save choices');
  await renderAct(async()=>field(root,'chat-model').props.onChange({target:{value:'other'}}));
  await renderAct(async()=>field(root,'composer-options-bundle').props.onChange({target:{value:'research'}}));
  assert.equal(root.root.findByProps({role:'dialog','aria-label':'Model for this chat'}),dialog);
  assert.deepEqual(calls.filter(c=>c.name==='conversation.configure').map(c=>c.args.expectedRevision),[4,5]);
  assert.equal(calls.some(c=>['conversation.send','session.create','bundle.switch'].includes(c.name)),false);
 }finally{await renderAct(async()=>root?.unmount())}
});
test('a failed or empty connection roster keeps the registered bundle choice under Advanced',async()=>{
 // Choosing a registered bundle needs no connection and no model list. Without
 // provider rows the model controls are honestly unavailable; Advanced and the
 // bundles inside it stay usable.
 for(const [label,catalog,notice] of [
  ['a roster read that failed',{phase:'error',error:'Connection denied'},/Connection denied/],
  ['a saved connection that is gone',{providers:[]},/Saved connection gone is not available/]]){
  const calls=[],selection={instance:'gone',model:'saved'},session={id:'chat',status:'idle',bundle:'work',nextMessageRevision:4,selection};
  const state={view:{draft:'Keep my unsent draft',composerModel:{open:true,sessionId:'chat',...selection}},
   registeredBundles:[{value:'work',label:'Work'},{value:'research',label:'Research'}],
   runtimeControl:{chat:{'configuration.catalog':{configurationRevision:0,nextMessageRevision:4,...catalog,effective:selection}}}};
  let root;
  try{
   await renderAct(async()=>root=create(React.createElement(ComposerOptions,{state,session,act:record(calls)})));
   const dialog=root.root.findByProps({role:'dialog','aria-label':'Model for this chat'});
   assert.match(renderedText(root.toJSON()),notice,label);
   assert.equal(field(root,'chat-model').props.disabled,true,label+': the model stays unavailable');
   assert.equal(dialog.findAllByProps({id:'chat-effort'}).length,0,label+': no effort without a model list');
   const advanced=dialog.findByProps({className:'a-picker-advanced'});
   assert.deepEqual(advanced.findAllByType('summary')[0].children,['Advanced']);
   const bundle=advanced.findByProps({id:'composer-options-bundle'});
   assert.equal(bundle.props.value,'work',label);assert.notEqual(bundle.props.disabled,true,label+': the bundle can be chosen');
   assert.deepEqual(bundle.findAllByType('option').map(node=>node.props.value),['work','research']);
   await renderAct(async()=>bundle.props.onChange({target:{value:'research'}}));
   const saves=calls.filter(c=>c.name==='conversation.configure');
   assert.equal(saves.length,1,label+': one save');
   assert.equal(saves[0].args.bundle,'research');assert.equal(saves[0].args.expectedRevision,4);
   assert.equal(calls.some(c=>c.name==='view.update'&&Object.hasOwn(c.args.patch||{},'draft')),false,label+': the unsent draft is not written');
   assert.equal(calls.some(c=>['providers.list','providers.models','conversation.send','session.create','bundle.switch'].includes(c.name)),false,label+': no provider call or other work');
  }finally{await renderAct(async()=>root?.unmount())}
 }
});
for(const commit of ['onPointerUp','onKeyUp','onBlur'])test('reasoning effort survives a background view refresh until '+commit,async()=>{
 const calls=[],session={id:'chat',status:'idle'},selection={instance:'one',model:'model',effort:'high'};
 let state={view:{composerModel:{open:true,sessionId:'chat',...selection}},modelCatalogs:{'account-one':{phase:'ready',models:['model'],metadata:{configSchema:{fields:[{id:'reasoning_effort',choices:['low','medium','high']}]}}}},runtimeControl:{chat:{'configuration.catalog':{configurationRevision:0,providers:[{id:'one',sharedCatalogKey:'account-one',info:{defaults:{model:'model'}}}],effective:selection}}}},root;
 const render=()=>React.createElement(ModelControl,{state,session,act:record(calls),working:false});
 try{
  await renderAct(async()=>root=create(render()));
  const slider=()=>root.root.findByProps({id:'chat-effort'});
  await renderAct(async()=>slider().props.onChange({currentTarget:{value:'1'}}));
  // Streaming/view polling can replace an equal server object before release.
  state={...state,view:{...state.view,composerModel:{...state.view.composerModel}}};
  await renderAct(async()=>root.update(render()));
  assert.equal(slider().props['aria-valuetext'],'medium');
  await renderAct(async()=>slider().props[commit]({currentTarget:{value:String(slider().props.value)}}));
  assert.deepEqual(calls.filter(c=>c.name==='conversation.configure').map(c=>c.args),[{sessionId:'chat',expectedRevision:0,selection:{...selection,effort:'medium'}}]);
  await renderAct(async()=>slider().props.onBlur({currentTarget:{value:'1'}}));
  assert.equal(calls.filter(c=>c.name==='conversation.configure').length,1);
 }finally{await renderAct(async()=>root?.unmount())}
});
test('attachment intake accepts 32 MiB and rejects oversized files before reading',async()=>{
 const previous=globalThis.FileReader;let reads=0;
 globalThis.FileReader=class{readAsDataURL(){reads++;this.result='data:image/png;base64,fixture';this.onload()}};
 try{
  for(const size of [8*1024*1024+1,22*1024*1024,32*1024*1024])assert.equal(await readAttachment({size,name:'camera.png'}),'fixture');
  for(const size of [0,32*1024*1024+1])await assert.rejects(readAttachment({size,name:'bad.png'}),/32 MB/);
  assert.equal(reads,3);
 }finally{globalThis.FileReader=previous}
});
test('provider configuration changes refresh draft choices without retaining stale defaults',async()=>{
 const calls=[];let state={configurationRevision:0,view:{newSessionDraft:{workspace:'/trial',selection:{}}},setup:{providersRequestedWorkspace:'/trial'},draftDefaults:{'["/trial",""]':{phase:'ready',effective:{instance:'old',model:'old-model'},providers:[{id:'old',info:{defaults:{model:'old-model'}}}]}}},root;
 const act=async(name,args)=>{calls.push({name,args});return {accepted:true}};
 const render=()=>React.createElement(ModelControl,{state,act,working:false});
 await renderAct(async()=>{root=create(render());});
 await renderAct(async()=>{await new Promise(r=>setTimeout(r,300))});
 assert.match(root.root.findByProps({'aria-label':'Model and reasoning settings'}).props.title,/old-model/);
 state={...state,configurationRevision:1,draftDefaults:{},setup:{}};
 await renderAct(async()=>root.update(render()));
 assert.match(root.root.findByProps({'aria-label':'Model and reasoning settings'}).props.title,/Loading model/);
 await renderAct(async()=>{await new Promise(r=>setTimeout(r,300))});
 assert.equal(calls.filter(row=>row.name==='configuration.defaults').length,1);
 assert.equal(calls.filter(row=>row.name==='providers.list').length,1);
 // An explicit draft choice survives discovery and a preference change.
 state={...state,view:{newSessionDraft:{workspace:'/trial',selection:{instance:'chosen',model:'chosen-model'}}}};
 await renderAct(async()=>root.update(render()));
 assert.match(root.root.findByProps({'aria-label':'Model and reasoning settings'}).props.title,/chosen-model/);
 await renderAct(async()=>root.unmount());
});
test('a draft asks for its connection roster again after another surface replaced it',async()=>{
 // Settings reads the roster for its own owner. The host then publishes that
 // read, and the draft's picker stays mounted underneath.
 const providers=[{id:'one',module:'provider-openai',enabled:true,config:{},sharedCatalogKey:'account-one'}];
 const own={providersRequestedWorkspace:'',providersLocation:{kind:'managed'},providers};
 const settings={providersRequestedWorkspace:'/host/app',providersLocation:{kind:'managed'},providers,configurationTarget:{kind:'global'}};
 const calls=[];let root,state={configurationRevision:0,
  view:{newSessionDraft:{workspace:'',location:{kind:'managed'},bundle:'',selection:{instance:'one',model:'first'}},composerModel:{open:true,sessionId:null,instance:'one',model:'first'}},
  setup:own,modelCatalogs:{'account-one':{phase:'ready',models:['first']}},
  draftDefaults:{'["","","managed"]':{phase:'ready',effective:{instance:'one',model:'first'}}}};
 const act=async(name,args)=>{calls.push({name,args});return {accepted:true}};
 const render=()=>React.createElement(ModelControl,{state,act,working:false});
 const settle=()=>renderAct(async()=>{await new Promise(r=>setTimeout(r,300))});
 const lists=()=>calls.filter(row=>row.name==='providers.list');
 const text=()=>renderedText(root.toJSON());
 await renderAct(async()=>{root=create(render())});
 await settle();
 assert.equal(lists().length,0,'A draft that has its roster asks for nothing');
 assert.deepEqual(optionValues(root,'chat-provider'),['','one']);
 state={...state,setup:settings};
 await renderAct(async()=>root.update(render()));
 assert.match(text(),/Saved connection one is not available\./,'Another owner’s roster is not shown as the draft’s');
 await settle();
 assert.deepEqual(lists().map(row=>row.args),[{workspace:'',location:{kind:'managed'}}],'The draft asks once for its own roster');
 await settle();
 assert.equal(lists().length,1,'An unanswered request is not repeated');
 state={...state,setup:own};
 await renderAct(async()=>root.update(render()));
 await settle();
 assert.deepEqual(optionValues(root,'chat-provider'),['','one']);
 assert.doesNotMatch(text(),/is not available|No connections configured/);
 assert.equal(lists().length,1,'The answer ends the request');
 state={...state,setup:settings};
 await renderAct(async()=>root.update(render()));
 await settle();
 assert.equal(lists().length,2,'A later replacement is asked for again');
 assert.equal(calls.filter(row=>row.name==='configuration.defaults').length,0,'Ready defaults are not read again');
 await renderAct(async()=>root.unmount());
});
test('a new workspace stays idle until its model controls are explicitly opened',async()=>{
 const calls=[],session={id:'new-workspace-chat',status:'idle',deferRuntimeUntilInteraction:true};
 const act=async(name,args)=>{calls.push({name,args});return {accepted:true}},state={view:{}};
 let root;await renderAct(async()=>{root=create(React.createElement(ModelControl,{state,session,act,ensureSession:async()=>session,working:false}))});
 assert.ok(!calls.some(call=>call.name==='runtime.control'));
 await renderAct(async()=>root.root.findByProps({'aria-label':'Model and reasoning settings'}).props.onClick());
 assert.ok(calls.some(call=>call.name==='runtime.control'&&call.args.operation==='configuration.catalog'));
 await renderAct(async()=>root.unmount());
});
test('late catalogs preserve selector choices and shared provider actions',async()=>{
 const calls=[],act=record(calls),session={id:'chat',status:'idle'};
 let state={view:{composerModel:{open:true,sessionId:'chat',instance:'openai',model:'first'}},runtimeControl:{chat:{}}},root;
 const render=()=>React.createElement(ModelControl,{state,session,act,ensureSession:async()=>session,working:false});
 await renderAct(async()=>{root=create(render())});
 assert.equal(root.root.findAllByProps({id:'chat-model'}).filter(n=>typeof n.type==='string').length,1);
 state={...state,modelCatalogs:{'account-openai':{phase:'ready',models:[{id:'first'},{id:'second'}]}},runtimeControl:{chat:{'configuration.catalog':{configurationRevision:0,providers:[{id:'openai',sharedCatalogKey:'account-openai',info:{defaults:{model:'first'}}}],effective:{instance:'openai',model:'first'}}}}};
 await renderAct(async()=>root.update(render()));
 const picker=()=>root.root.findAllByProps({id:'chat-model'}).find(n=>typeof n.type==='string');
 await renderAct(async()=>picker().props.onChange({target:{value:'second'}}));
 assert.deepEqual(calls.filter(c=>c.name==='conversation.configure').map(c=>c.args),[{sessionId:'chat',expectedRevision:0,selection:{instance:'openai',model:'second'}}]);
 state={...state,modelCatalogs:{'account-openai':{phase:'ready',models:['first']}}};
 await renderAct(async()=>root.update(render()));
 assert.equal(picker().type,'select');
 assert.equal(picker().props.value,'');
 assert.deepEqual(optionValues(root,'chat-model'),['','first']);
 assert.match(renderedText(root.toJSON()),/Saved selection: .*second.*not in the discovered list/);
 state={...state,modelCatalogs:{'account-openai':{phase:'ready',models:[]}}};
 await renderAct(async()=>root.update(render()));
 assert.equal(picker().type,'input');
 assert.equal(picker().props.value,'second','An empty catalog does not overwrite the saved choice');
 // An agent uses this same action; its returned catalog must update the trigger.
 state={...state,runtimeControl:{chat:{...state.runtimeControl.chat,'configuration.catalog':{...state.runtimeControl.chat['configuration.catalog'],pinned:true,effective:{instance:'openai',model:'agent-choice'}}}}};
 await renderAct(async()=>root.update(render()));
 assert.match(root.root.findByProps({'aria-label':'Model and reasoning settings'}).props.title,/openai · agent-choice/);
 assert.ok(root.root.findAllByType('span').some(n=>n.children.includes('openai · agent-choice')));
 await renderAct(async()=>root.unmount());
});

for(const isDraft of [false,true])test('authoritative empty refresh replaces cached options, not the saved selection: '+(isDraft?'draft':'chat'),async()=>{
 const calls=[],providers=[{id:'one',sharedCatalogKey:'account-one',info:{defaults:{model:'default-only'}}}];
 let entry={phase:'ready',models:['saved','retired']},root;
 const render=()=>{
  const state={configurationRevision:1,view:{composerModel:{open:true,sessionId:isDraft?null:'chat',instance:'one',model:'saved'},newSessionDraft:{workspace:'/trial',selection:{instance:'one',model:'saved'}}},
   modelCatalogs:{'account-one':entry},runtimeControl:{chat:{'configuration.catalog':{configurationRevision:1,providers,effective:{instance:'one',model:'saved'}}}},
   setup:{providersRequestedWorkspace:'/trial',providers},
   draftDefaults:{'["/trial",""]':{phase:'ready',providers,effective:{instance:'one',model:'saved'}}}};
  return React.createElement(ModelControl,{state,session:isDraft?null:{id:'chat'},act:async(name,args)=>calls.push({name,args})});
 };
 const values=()=>root.root.findByProps({'data-activity-region':'models'}).findAllByType('option').map(n=>n.props.value).filter(Boolean);
 try{
  await renderAct(async()=>root=create(render()));assert.deepEqual(values(),['saved','retired']);
  for(const transient of [{phase:'working'},{phase:'error'},{phase:'ready',refreshing:true}]){
   // Retention belongs to the host's shared entry, never a client-side union.
   entry={...transient,models:['saved','retired']};await renderAct(async()=>root.update(render()));
   assert.deepEqual(values(),['saved','retired']);
  }
  assert.equal(root.root.findAllByType('button').some(n=>n.children.includes('Refresh this connection')),false);
  assert.equal(calls.some(row=>row.name==='providers.models'||row.args?.args?.refresh),false);
  entry={phase:'ready',models:[]};await renderAct(async()=>root.update(render()));
  assert.deepEqual(values(),[]);assert.equal(field(root,'chat-model').type,'input');assert.equal(field(root,'chat-model').props.value,'saved');
  assert.match(renderedText(root.toJSON()),/Saved selection: .*saved.*not in the discovered list/);
  entry={phase:'ready',refreshing:true};await renderAct(async()=>root.update(render()));assert.deepEqual(values(),[]);
  entry={phase:'ready',models:['fresh']};await renderAct(async()=>root.update(render()));
  assert.deepEqual(values(),['fresh']);assert.equal(field(root,'chat-model').props.value,'');
  assert.equal(values().includes('default-only'),false,'Defaults are not discovery');
  assert.equal(calls.some(c=>c.name==='conversation.configure'),false);
  assert.equal(calls.some(c=>c.name==='view.update'&&c.args?.patch?.newSessionDraft),false);
 }finally{await renderAct(async()=>root?.unmount())}
});


test('draft model controls discover without creating a session and save choices through shared view actions',async()=>{
 const calls=[];let state={settings:{workspace:'/future'},view:{newSessionDraft:{workspace:'/future',bundle:'work',selection:{}}}},root;
 const act=async(name,args)=>{calls.push({name,args});if(name==='view.update')state={...state,view:{...state.view,...args.patch}};return {accepted:true}};
 const render=()=>React.createElement(ModelControl,{state,session:null,act,ensureSession:async()=>{throw Error('Must not create a chat')},working:false});
 await renderAct(async()=>{root=create(render())});
 await renderAct(async()=>root.root.findByProps({'aria-label':'Model and reasoning settings'}).props.onClick());
 await renderAct(async()=>{await new Promise(r=>setTimeout(r,300))});
 assert.deepEqual(calls.find(c=>c.name==='providers.list').args,{workspace:'/future'});
 state={...state,draftDefaults:{'["/future","work"]':{phase:'ready',effective:{instance:'one',model:'first'}}},modelCatalogs:{'account-one':{phase:'ready',models:['first','chosen']}},setup:{providersRequestedWorkspace:'/future',providers:[{id:'one',module:'provider-test',displayName:'Test connection',sharedCatalogKey:'account-one',config:{model:'first'}}]}};
 await renderAct(async()=>root.update(render()));
 const picker=()=>root.root.findAllByProps({id:'chat-model'}).find(n=>typeof n.type==='string');
 await renderAct(async()=>picker().props.onChange({target:{value:'chosen'}}));
 assert.deepEqual(state.view.newSessionDraft.selection,{instance:'one',model:'chosen'});
 await renderAct(async()=>root.update(render()));
 assert.ok(root.root.findAllByType('span').some(n=>n.children.includes('Test connection · chosen')));
 assert.equal(root.root.findByProps({id:'chat-provider'}).findAllByType('option').some(n=>n.children.includes('Use bundle default')),false);
 assert.equal(calls.some(c=>['session.create','runtime.control'].includes(c.name)),false);
 assert.equal(state.view.newSessionDraft.bundle,'work');await renderAct(async()=>root.unmount());
});

test('inherited choices are displayed without pinning and the popup opens before requests finish',async()=>{
 const calls=[];let state={settings:{workspace:'/new'},workspaces:[{id:'new',path:'/new'}],selectedWorkspaceId:'new',view:{},setup:{providersRequestedWorkspace:'/new'},draftDefaults:{'["/new",""]':{phase:'ready',bundle:'work',effective:{instance:'one',model:'actual-model',effort:'high'},providers:[{id:'one',info:{defaults:{model:'actual-model'}}}]}}};
 const act=(name,args)=>{calls.push({name,args});return new Promise(()=>{})};let root;
 await renderAct(async()=>{root=create(React.createElement(ModelControl,{state,act,working:false}))});
 assert.ok(root.root.findByProps({'aria-label':'Model and reasoning settings'}).findByType('span').children.includes('one · actual-model (high)'));
 await renderAct(async()=>root.root.findByProps({'aria-label':'Model and reasoning settings'}).props.onClick());
 assert.equal(root.root.findAllByType('section').length,1);
 assert.equal(calls.some(c=>c.name==='session.create'||c.args?.patch?.newSessionDraft),false);
 assert.equal(field(root,'chat-model').type,'input');
 assert.equal(field(root,'chat-model').props.value,'actual-model');
 assert.equal(field(root,'chat-model').props.disabled,true,'Defaults do not invent a configured connection');
 assert.deepEqual(optionValues(root,'chat-provider'),['']);
 state={...state,view:{newSessionDraft:{workspace:'/new',bundle:'another',selection:{}}}};
 await renderAct(async()=>root.update(React.createElement(ModelControl,{state,act,working:false})));
 assert.ok(root.root.findByProps({'aria-label':'Model and reasoning settings'}).findByType('span').children.includes('Loading model…'));
 await renderAct(async()=>{await new Promise(r=>setTimeout(r,300))});
 assert.equal(calls.some(c=>c.name==='providers.list'),false);
 await renderAct(async()=>root.unmount());
});

test('same-type connections stay separate and changing models never changes the connection',async()=>{
 const calls=[],providers=[{id:'opus',module:'provider-anthropic',displayName:'Anthropic',sharedCatalogKey:'account-opus',info:{defaults:{model:'opus-model'}}},{id:'fable',module:'provider-anthropic',displayName:'Anthropic',sharedCatalogKey:'account-fable',info:{defaults:{model:'fable-model'}}},{id:'openai',module:'provider-openai',displayName:'OpenAI',sharedCatalogKey:'account-openai',info:{defaults:{model:'openai-model'}}}];
 const state={view:{composerModel:{open:true,sessionId:'chat',instance:'fable',model:'fable-model'}},modelCatalogs:{'account-fable':{phase:'ready',models:['fable-model','opus-model']},'account-opus':{phase:'ready',models:['opus-only']},'account-openai':{phase:'ready',models:[]}},runtimeControl:{chat:{'configuration.catalog':{configurationRevision:0,providers,effective:{instance:'fable',model:'fable-model'}}}}};
 let root;await renderAct(async()=>{root=create(React.createElement(ModelControl,{state,session:{id:'chat'},act:record(calls),working:false}))});
 const choices=root.root.findByProps({id:'chat-provider'}).findAllByType('option');
 assert.deepEqual(choices.map(n=>[n.props.value,n.children.join('')]),[['','Choose a connection'],['opus','Anthropic (opus)'],['fable','Anthropic (fable)'],['openai','OpenAI']]);
 assert.equal(root.root.findByProps({id:'chat-provider'}).props.value,'fable');
 assert.match(root.root.findByProps({'aria-label':'Model and reasoning settings'}).props.title,/Anthropic \(fable\)/);
 assert.deepEqual(optionValues(root,'chat-model'),['','fable-model','opus-model']);
 await renderAct(async()=>field(root,'chat-model').props.onChange({target:{value:'opus-model'}}));
 assert.deepEqual(calls.find(c=>c.name==='conversation.configure').args,{sessionId:'chat',expectedRevision:0,selection:{instance:'fable',model:'opus-model'}});
 await renderAct(async()=>root.root.findByProps({id:'chat-provider'}).props.onChange({target:{value:'opus'}}));
 assert.equal(calls.filter(c=>c.name==='conversation.configure').length,1,'Changing a connection does not copy the old model or pin its default');
 assert.equal(field(root,'chat-model').props.value,'');
 assert.deepEqual(optionValues(root,'chat-model'),['','opus-only']);
 await renderAct(async()=>field(root,'chat-model').props.onChange({target:{value:'opus-only'}}));
 assert.deepEqual(calls.filter(c=>c.name==='conversation.configure').at(-1).args,{sessionId:'chat',expectedRevision:1,selection:{instance:'opus',model:'opus-only'}});
 assert.equal(calls.some(row=>row.name==='providers.models'||row.args?.args?.refresh),false,'Changing a connection only observes the shared catalog');
 await renderAct(async()=>root.unmount());
});

test('deleted connection remains unavailable until an explicit replacement is selected',async()=>{
 const calls=[],wanted={instance:'removed',model:'saved-model',effort:'high'},providers=[{id:'remaining',module:'provider-anthropic',displayName:'Anthropic',sharedCatalogKey:'remaining-account',info:{defaults:{model:'different-model'}}}];
 const state={view:{composerModel:{open:true,sessionId:'chat'}},modelCatalogs:{'remaining-account':{phase:'ready',models:['replacement-model']}},runtimeControl:{chat:{'configuration.catalog':{configurationRevision:0,providers,effective:wanted,selection:wanted,selectionIssue:'Choose a replacement.'}}}};
 let root;await renderAct(async()=>{root=create(React.createElement(ModelControl,{state,session:{id:'chat'},act:record(calls)}))});
 assert.equal(field(root,'chat-provider').props.value,'');
 assert.equal(field(root,'chat-model').props.value,'saved-model');
 assert.equal(field(root,'chat-model').props.disabled,true);
 assert.deepEqual(optionValues(root,'chat-provider'),['','remaining']);
 assert.match(JSON.stringify(root.toJSON()),/Saved connection .*removed.*not available/);
 assert.match(JSON.stringify(root.toJSON()),/Choose a replacement/);
 assert.equal(root.root.findAllByType('button').some(n=>n.children.includes('Refresh this connection')),false);
 assert.equal(calls.some(c=>c.name==='conversation.configure'),false);
 await renderAct(async()=>root.root.findByProps({id:'chat-provider'}).props.onChange({target:{value:'remaining'}}));
 assert.equal(calls.some(c=>c.name==='conversation.configure'),false);
 assert.equal(field(root,'chat-model').props.value,'');
 assert.deepEqual(optionValues(root,'chat-model'),['','replacement-model']);
 await renderAct(async()=>field(root,'chat-model').props.onChange({target:{value:'replacement-model'}}));
 assert.deepEqual(calls.find(c=>c.name==='conversation.configure').args,{sessionId:'chat',expectedRevision:0,selection:{instance:'remaining',model:'replacement-model'}});
 assert.equal(calls.some(c=>c.name==='conversation.send'),false);
 await renderAct(async()=>root.unmount());
});

test('a picker asks once more for a catalog that the host dropped at unchanged revisions',async()=>{
 const calls=[],reads=()=>calls.filter(call=>call.name==='runtime.control'&&call.args?.operation==='configuration.catalog').length;
 const providers=[{id:'one',displayName:'Personal',sharedCatalogKey:'account-one',info:{defaults:{model:'model'}}}];
 const selection={instance:'one',model:'model'},session={id:'chat',status:'idle',bundle:'work',nextMessageRevision:4};
 const present={chat:{'configuration.catalog':{configurationRevision:0,nextMessageRevision:4,providers,effective:selection}}};
 // A bundle switch replaces the chat's control record. No revision moves.
 const dropped={chat:{'configuration.providers':{providers:[]}}};
 const view=open=>({composerModel:{open,sessionId:'chat',...selection}});
 let state={view:view(true),modelCatalogs:{'account-one':{phase:'ready',models:['model']}},runtimeControl:present},root;
 const render=()=>React.createElement(ModelControl,{state,session,act:record(calls)});
 const show=async next=>{state={...state,...next};await renderAct(async()=>root.update(render()))};
 try{
  await renderAct(async()=>root=create(render()));
  assert.equal(reads(),0,'A current catalog needs no read');
  await show({runtimeControl:dropped});
  assert.equal(reads(),1,'The lost catalog is asked for once');
  assert.match(renderedText(root.toJSON()),/Loading model settings/);
  // Renders and accepted receipts while that read is outstanding do not repeat it.
  for(let repeat=0;repeat<4;repeat++)await show({revision:repeat,actionStatus:{'bundle.switch':{phase:'ready',commandId:'command-'+repeat}}});
  assert.equal(reads(),1);
  await show({runtimeControl:present});
  assert.equal(reads(),1);assert.deepEqual(optionValues(root,'chat-provider'),['','one']);
  assert.doesNotMatch(renderedText(root.toJSON()),/Loading model settings/);
  await show({runtimeControl:dropped});
  assert.equal(reads(),2,'A second loss is read once more');
  for(let repeat=0;repeat<3;repeat++)await show({revision:10+repeat});
  assert.equal(reads(),2);
  await show({runtimeControl:present});
  // Lost while the picker is closed: reopening reads it, without a reload.
  await show({view:view(false)});
  await show({runtimeControl:dropped});
  assert.equal(reads(),2,'A closed picker does not read');
  await show({view:view(true)});
  assert.equal(reads(),3,'Reopening reads the lost catalog');
  await show({view:view(false)});await show({view:view(true)});
  assert.equal(reads(),3,'Closing and reopening while that read is outstanding does not repeat it');
 }finally{await renderAct(async()=>root?.unmount())}
});

test('a current catalog error stays with its Retry and is not read again by itself',async()=>{
 const calls=[],reads=()=>calls.filter(call=>call.name==='runtime.control'&&call.args?.operation==='configuration.catalog').length;
 const providers=[{id:'one',displayName:'Personal',sharedCatalogKey:'account-one',info:{defaults:{model:'model'}}}];
 const selection={instance:'one',model:'model'},session={id:'chat',status:'idle',bundle:'work',nextMessageRevision:4};
 const present={chat:{'configuration.catalog':{configurationRevision:0,nextMessageRevision:4,providers,effective:selection}}};
 const failed={chat:{'configuration.catalog':{configurationRevision:0,nextMessageRevision:4,phase:'error',error:'Model settings could not be read.'}}};
 const dropped={chat:{'configuration.providers':{providers:[]}}};
 const view=open=>({composerModel:{open,sessionId:'chat',...selection}});
 let state={view:view(true),modelCatalogs:{'account-one':{phase:'ready',models:['model']}},runtimeControl:dropped},root;
 const render=()=>React.createElement(ModelControl,{state,session,act:record(calls)});
 const show=async next=>{state={...state,...next};await renderAct(async()=>root.update(render()))};
 const retry=()=>root.root.findAll(node=>node.type==='button'&&renderedText(node)==='Retry model settings');
 try{
  await renderAct(async()=>root=create(render()));
  assert.equal(reads(),1,'An open picker without a catalog reads it');
  await show({runtimeControl:failed});
  assert.match(renderedText(root.toJSON()),/Model settings could not be read\./);
  assert.equal(retry().length,1);
  for(let repeat=0;repeat<4;repeat++)await show({revision:repeat});
  await show({view:view(false)});await show({view:view(true)});
  assert.equal(reads(),1,'The error is current: renders and reopening do not retry it');
  await renderAct(async()=>retry()[0].props.onClick());
  assert.equal(reads(),2,'Retry is the person’s own read');
  await show({runtimeControl:present});
  assert.equal(retry().length,0);assert.deepEqual(optionValues(root,'chat-provider'),['','one']);
  assert.equal(reads(),2);
  // The error was a current catalog as well: if the host drops it, that loss is read once.
  await show({runtimeControl:failed});
  assert.equal(reads(),2);
  await show({runtimeControl:dropped});
  assert.equal(reads(),3,'A dropped error is one loss and one read, so the picker is not left loading');
  for(let repeat=0;repeat<3;repeat++)await show({revision:20+repeat});
  assert.equal(reads(),3);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('catalog order does not select a connection when no effective connection is known',async()=>{
 const calls=[],state={view:{composerModel:{open:true,sessionId:'chat'}},modelCatalogs:{'account-first':{phase:'ready',models:['first-model']}},runtimeControl:{chat:{'configuration.catalog':{configurationRevision:0,providers:[{id:'first',sharedCatalogKey:'account-first',info:{defaults:{model:'first-model'}}}],effective:{}}}}};
 let root;await renderAct(async()=>{root=create(React.createElement(ModelControl,{state,session:{id:'chat'},act:async(name,args)=>calls.push({name,args})}))});
 assert.equal(root.root.findByProps({id:'chat-provider'}).props.value,'');
 assert.deepEqual(optionValues(root,'chat-provider'),['','first']);
 assert.equal(field(root,'chat-model').props.disabled,true);
 assert.equal(calls.some(c=>c.name==='conversation.configure'),false);
 await renderAct(async()=>root.unmount());
});

test('only the current configured roster and exact shared catalog key supply choices',async()=>{
 const calls=[],selection={instance:'configured',model:'saved-only'},session={id:'chat',selection,runtimeReport:{provider_choices:[{id:'mounted',display_name:'Mounted only',model:'mounted-model'}],effective_selection:{instance:'mounted',model:'mounted-model'}}};
 const providers=[{id:'configured',displayName:'Configured connection',module:'provider-test',sharedCatalogKey:'account-v1',info:{defaults:{model:'default-only'}}}];
 let state={configurationRevision:2,view:{composerModel:{open:true,sessionId:'chat',...selection}},
  setup:{providers:[{id:'setup-only'}]},modelCatalogs:{'account-v1':{phase:'ready',models:['real-model']},configured:{phase:'ready',models:['wrong-key-model']}},
  runtimeControl:{chat:{'configuration.catalog':{configurationRevision:2,providers,effective:selection},'configuration.providers':{providers:[{id:'legacy-only'}]},modelCatalogs:{configured:{phase:'ready',models:['runtime-only']}}}}},root;
 const render=()=>React.createElement(ModelControl,{state,session,act:record(calls)});
 try{
  await renderAct(async()=>root=create(render()));
  assert.deepEqual(optionValues(root,'chat-provider'),['','configured']);
  assert.deepEqual(optionValues(root,'chat-model'),['','real-model']);
  assert.equal(field(root,'chat-model').props.value,'');
  assert.match(renderedText(root.toJSON()),/Saved selection: .*saved-only.*not in the discovered list/);
  state={...state,configurationRevision:3};
  await renderAct(async()=>root.update(render()));
  assert.deepEqual(optionValues(root,'chat-provider'),[],'A previous configuration revision is not a roster fallback');
  assert.equal(field(root,'chat-provider').props.readOnly,true,'A stale roster preserves the saved label while unresolved');
  assert.equal(field(root,'chat-provider').props.value,'configured');
  assert.match(renderedText(root.toJSON()),/Loading model settings/);
  assert.doesNotMatch(renderedText(root.toJSON()),/not available|not in the discovered list|Manual ID|Loading model capabilities/);
  assert.equal(field(root,'chat-model').props.disabled,true);
  assert.equal(field(root,'chat-model').props.value,'saved-only');
  assert.equal(calls.filter(c=>c.args?.operation==='configuration.catalog').length,1);
  state={...state,runtimeControl:{chat:{...state.runtimeControl.chat,'configuration.catalog':{configurationRevision:3,providers:[{...providers[0],sharedCatalogKey:'account-v2'}],effective:selection}}}};
  await renderAct(async()=>root.update(render()));
  assert.equal(field(root,'chat-model').type,'input');
  assert.equal(root.root.findAllByType('option').some(n=>['real-model','wrong-key-model','runtime-only'].includes(n.props.value)),false,'A missing exact key cannot borrow another account or mounted catalog');
  const reads=calls.filter(c=>c.args?.operation==='configuration.catalog').length;
  await renderAct(async()=>root.update(render()));
  assert.equal(calls.filter(c=>c.args?.operation==='configuration.catalog').length,reads,'Unchanged missing entry does not re-request on every render');
  state={...state,modelCatalogs:{...state.modelCatalogs,'account-v2':{phase:'ready',models:['new-account-model']}}};
  await renderAct(async()=>root.update(render()));
  assert.deepEqual(optionValues(root,'chat-model'),['','new-account-model']);
  assert.equal(field(root,'chat-model').props.value,'');
  assert.equal(calls.some(c=>['conversation.configure','conversation.send','session.create'].includes(c.name)),false);
 }finally{await renderAct(async()=>root?.unmount())}
});

for(const [name,entry] of [
 ['unsupported',{phase:'ready',supported:false,models:[]}],
 ['empty',{phase:'ready',models:[]}],
 ['failed',{phase:'error',models:[],error:'Discovery failed'}]
])test('a '+name+' catalog accepts an explicit manual ID without sending or inventing choices',async()=>{
 const calls=[],selection={instance:'one',model:'saved-only'},session={id:'chat',nextMessageRevision:7,selection};
 const state={view:{composerModel:{open:true,sessionId:'chat',...selection}},modelCatalogs:entry?{'account-one':entry}:{},
  runtimeControl:{chat:{'configuration.catalog':{configurationRevision:0,nextMessageRevision:7,providers:[{id:'one',sharedCatalogKey:'account-one',info:{defaults:{model:'default-only'}}}],effective:selection}}}};
 let root;
 try{
  await renderAct(async()=>root=create(React.createElement(ModelControl,{state,session,act:record(calls)})));
  assert.equal(field(root,'chat-model').type,'input');
  assert.equal(field(root,'chat-model').props.disabled,false);
  assert.equal(field(root,'chat-model').props.value,'saved-only');
  assert.deepEqual(optionValues(root,'chat-provider'),['','one']);
  assert.equal(root.root.findByProps({'data-activity-region':'models'}).findAllByType('option').length,0);
  await renderAct(async()=>field(root,'chat-model').props.onChange({target:{value:' deployment-id '}}));
  assert.equal(calls.some(c=>c.name==='conversation.configure'),false);
  await renderAct(async()=>field(root,'chat-model').props.onBlur({target:{value:' deployment-id '}}));
  assert.deepEqual(calls.filter(c=>c.name==='conversation.configure').map(c=>c.args),[{sessionId:'chat',expectedRevision:7,selection:{instance:'one',model:'deployment-id'}}]);
  assert.equal(calls.some(c=>['conversation.send','session.create','bundle.switch'].includes(c.name)),false);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('first-open scope and exact shared-body hydration preserve saved labels across chats, then stay warm',async()=>{
 const calls=[],selection={instance:'one',model:'saved'},providers=[{id:'one',sharedCatalogKey:'account-one'}];
 let session={id:'first',selection,status:'idle'},state={configurationRevision:4,
  view:{composerModel:{open:true,sessionId:'first',...selection}},runtimeControl:{},
  setup:{providers:[{id:'one',sharedCatalogKey:'other-scope'}]},
  modelCatalogs:{'account-one':{phase:'ready',models:['saved','second'],metadata:{configSchema:{fields:[{id:'reasoning_effort',choices:['low','high']}]}}},'other-scope':{phase:'ready',models:['wrong-scope']}}},root;
 const render=()=>React.createElement(ModelControl,{state,session,act:record(calls)});
 const pending=(knownConnection=false)=>{
  assert.equal(field(root,'chat-provider').props.value,'one');
  assert.equal(field(root,'chat-model').props.value,'saved');assert.equal(field(root,'chat-model').props.disabled,true);
  const text=renderedText(root.toJSON());assert.equal((text.match(/Loading model settings/g)||[]).length,1);
  assert.doesNotMatch(text,/not available|not in the discovered list|Manual ID|Loading model capabilities|Effort is not configurable|wrong-scope/);
  assert.equal(root.root.findAllByProps({className:'a-picker-advanced'}).length,knownConnection?1:0);
  if(knownConnection)assert.equal(root.root.findAllByType('button').find(b=>b.children.includes('Enter an exact model ID')).props.disabled,false);
 };
 try{
  await renderAct(async()=>root=create(render()));pending();
  assert.equal(calls.filter(c=>c.args?.operation==='configuration.catalog').length,1);
  for(const id of ['first','second']){
   if(id==='second'){
    session={...session,id};state={...state,view:{composerModel:{open:true,sessionId:id,...selection}}};
    await renderAct(async()=>root.update(render()));pending();
   }
   state={...state,runtimeControl:{...state.runtimeControl,[id]:{'configuration.catalog':{configurationRevision:4,providers,effective:selection}}}};
   await renderAct(async()=>root.update(render()));
   assert.deepEqual(optionValues(root,'chat-model'),['','saved','second']);
   assert.equal(field(root,'chat-effort').props.disabled,false);
   assert.doesNotMatch(renderedText(root.toJSON()),/Loading model settings|not available|not in the discovered list/);
  }
  const reads=calls.filter(c=>c.args?.operation==='configuration.catalog').length;
  session={...session,id:'first'};state={...state,view:{composerModel:{open:true,sessionId:'first',...selection}}};
  await renderAct(async()=>root.update(render()));
  assert.equal(field(root,'chat-model').type,'select');
  assert.equal(calls.filter(c=>c.args?.operation==='configuration.catalog').length,reads,'Warm reopen does not request the roster again');
  // The next exact key may hydrate separately. Other account lists are never substituted.
  state={...state,runtimeControl:{...state.runtimeControl,first:{'configuration.catalog':{configurationRevision:4,providers:[{...providers[0],sharedCatalogKey:'new-account'}],effective:selection}}}};
  await renderAct(async()=>root.update(render()));pending(true);
  for(const phase of ['unloaded','queued','working']){
   state={...state,modelCatalogs:{...state.modelCatalogs,'new-account':{phase}}};
   await renderAct(async()=>root.update(render()));pending(true);
  }
  state={...state,modelCatalogs:{...state.modelCatalogs,'new-account':{phase:'ready',models:['saved']}}};
  await renderAct(async()=>root.update(render()));assert.deepEqual(optionValues(root,'chat-model'),['','saved']);
  assert.equal(calls.some(c=>['conversation.configure','conversation.send','providers.models'].includes(c.name)),false);
  assert.equal(calls.some(c=>c.args?.args?.refresh),false);
 }finally{await renderAct(async()=>root?.unmount())}
});

for(const phase of ['missing','unloaded','queued','working'])test('manual opt-in is usable during '+phase+' discovery and survives its late exact catalog',async()=>{
 const calls=[],selection={instance:'one',model:'saved'},session={id:'chat',selection,nextMessageRevision:7};
 let state={view:{composerModel:{open:true,sessionId:'chat',...selection}},modelCatalogs:phase==='missing'?{}:{exact:{phase}},
  runtimeControl:{chat:{'configuration.catalog':{configurationRevision:0,nextMessageRevision:7,providers:[{id:'one',sharedCatalogKey:'exact'}],connectionBindings:{one:{eligible:true}},effective:selection}}}},root;
 const render=()=>React.createElement(ModelControl,{state,session,act:record(calls)});
 try{
  await renderAct(async()=>root=create(render()));
  assert.equal(field(root,'chat-model').props.disabled,true);assert.equal(field(root,'chat-model').props.value,'saved');
  assert.doesNotMatch(renderedText(root.toJSON()),/Manual ID|not in the discovered list|not available/);
  await renderAct(async()=>root.root.findAllByType('button').find(b=>b.children.includes('Enter an exact model ID')).props.onClick());
  assert.equal(field(root,'chat-model').props.disabled,false);
  await renderAct(async()=>field(root,'chat-model').props.onChange({target:{value:'gpt-6.1-sol'}}));
  const input=field(root,'chat-model');
  state={...state,modelCatalogs:{exact:{sharedCatalogKey:'exact',phase:'ready',models:['saved','other']}}};
  await renderAct(async()=>root.update(render()));
  assert.equal(field(root,'chat-model'),input,'Late discovery preserves the same explicit input');
  assert.equal(input.props.value,'gpt-6.1-sol');
  assert.equal(calls.some(c=>c.name==='conversation.configure'),false,'Catalog arrival never saves or replaces manual text');
  await renderAct(async()=>input.props.onKeyDown({key:'Enter',preventDefault(){},currentTarget:{value:'gpt-6.1-sol'}}));
  assert.deepEqual(calls.filter(c=>c.name==='conversation.configure').map(c=>c.args),[{sessionId:'chat',expectedRevision:7,selection:{instance:'one',model:'gpt-6.1-sol'}}]);
  assert.equal(calls.some(c=>['providers.models','conversation.send','session.create'].includes(c.name)),false);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('resolved missing connection and failed discovery remain actionable without declaring a model missing',async()=>{
 const selection={instance:'gone',model:'saved'},session={id:'chat',selection};
 let state={view:{composerModel:{open:true,sessionId:'chat',...selection}},runtimeControl:{chat:{'configuration.catalog':{configurationRevision:0,providers:[],effective:selection}}}},root;
 const render=()=>React.createElement(ModelControl,{state,session,act:record([])});
 try{
  await renderAct(async()=>root=create(render()));
  assert.match(renderedText(root.toJSON()),/Saved connection gone is not available/);
  assert.doesNotMatch(renderedText(root.toJSON()),/Loading model settings|not in the discovered list|Manual ID/);
  assert.equal(field(root,'chat-model').props.value,'saved');
  assert.equal(root.root.findAllByType('button').filter(b=>b.children.includes('Manage connections')).length,1);
  state={...state,modelCatalogs:{exact:{phase:'error',models:[],error:'Connection denied'}},runtimeControl:{chat:{'configuration.catalog':{configurationRevision:0,providers:[{id:'gone',sharedCatalogKey:'exact'}],effective:selection}}}};
  await renderAct(async()=>root.update(render()));
  assert.match(renderedText(root.toJSON()),/Connection denied/);assert.equal(field(root,'chat-model').props.disabled,false);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('current roster read failure offers an explicit passive retry while stale errors stay hidden',async()=>{
 const calls=[],selection={instance:'one',model:'saved'},session={id:'chat',selection,nextMessageRevision:3};
 let state={configurationRevision:7,view:{composerModel:{open:true,sessionId:'chat',...selection}},runtimeControl:{chat:{'configuration.catalog':{phase:'error',configurationRevision:6,error:'Old scope failed',selectionIssue:'Old selection issue',connectionBindings:{one:{eligible:false,reason:'Old connection binding'}}}}}},root;
 const render=()=>React.createElement(ModelControl,{state,session,act:record(calls)});
 try{
  await renderAct(async()=>root=create(render()));
  assert.doesNotMatch(renderedText(root.toJSON()),/Old scope failed|Old selection issue|Old connection binding/);
  state={...state,runtimeControl:{chat:{'configuration.catalog':{phase:'error',configurationRevision:7,nextMessageRevision:3,error:'Could not read model settings. Your selection is preserved. Try again.'}}}};
  await renderAct(async()=>root.update(render()));
  assert.match(renderedText(root.toJSON()),/Could not read model settings. Your selection is preserved. Try again./);
  assert.doesNotMatch(renderedText(root.toJSON()),/Loading model settings|not available|not in the discovered list|Manual ID/);
  await renderAct(async()=>root.root.findAllByType('button').find(b=>b.children.includes('Retry model settings')).props.onClick());
  assert.deepEqual(calls.filter(c=>c.name==='runtime.control').at(-1),{name:'runtime.control',args:{sessionId:'chat',operation:'configuration.catalog',args:{}}});
  state={...state,modelCatalogs:{exact:{phase:'ready',models:['saved']}},runtimeControl:{chat:{'configuration.catalog':{configurationRevision:7,nextMessageRevision:3,providers:[{id:'one',sharedCatalogKey:'exact'}],effective:selection}}}};
  await renderAct(async()=>root.update(render()));
  assert.equal(field(root,'chat-model').type,'select');assert.equal(field(root,'chat-model').props.value,'saved');
  assert.equal(calls.some(c=>c.name==='providers.models'||c.args?.args?.refresh||c.name==='conversation.configure'),false);
 }finally{await renderAct(async()=>root?.unmount())}
});


test('managed drafts do not retain a prior location default while discovery loads',async()=>{
 const calls=[];let state={settings:{workspace:'/prior'},view:{newSessionDraft:{workspace:'/prior',bundle:'',selection:{}}},draftDefaults:{'["/prior",""]':{phase:'ready',bundle:'work',effective:{instance:'private',model:'workspace-model'},providers:[{id:'private',info:{defaults:{model:'workspace-model'}}}]}}};
 const act=async(name,args)=>{calls.push({name,args});return {accepted:true}};let root;
 const render=()=>React.createElement(ModelControl,{state,act,working:false});
 await renderAct(async()=>{root=create(render())});
 assert.ok(root.root.findByProps({'aria-label':'Model and reasoning settings'}).findByType('span').children.includes('private · workspace-model'));
 state={...state,view:{newSessionDraft:{workspace:'',location:{kind:'managed'},bundle:'',selection:{}}}};
 await renderAct(async()=>root.update(render()));
 assert.ok(root.root.findByProps({'aria-label':'Model and reasoning settings'}).findByType('span').children.includes('Loading model…'));
 await renderAct(async()=>{await new Promise(r=>setTimeout(r,300))});
 assert.deepEqual(calls.find(row=>row.name==='configuration.defaults').args,{workspace:'',bundle:'',location:{kind:'managed'}});
 assert.deepEqual(calls.find(row=>row.name==='providers.list').args,{workspace:'',location:{kind:'managed'}});
 assert.equal(calls.some(row=>row.name==='session.create'),false);
 await renderAct(async()=>root.unmount());
});

for(const [providerId,label] of [['openai','OpenAI'],['copilot-sdk','GitHub Copilot SDK'],['openai-chatgpt','OpenAI ChatGPT']]){
 test('closed selector identifies '+label+' even for an identical model',async()=>{
  const state={view:{},runtimeControl:{chat:{'configuration.catalog':{configurationRevision:0,providers:[{id:'alias',module:providerId,displayName:label,info:{display_name:'Not the configured label'}}],effective:{instance:'alias',model:'same-model',effort:'high'}}}}};
  let root;await renderAct(async()=>{root=create(React.createElement(ModelControl,{state,session:{id:'chat'},act:async()=>({accepted:true}),working:false}))});
  assert.deepEqual(root.root.findByProps({'aria-label':'Model and reasoning settings'}).findByType('span').children,[label+' · same-model (high)']);
  await renderAct(async()=>root.unmount());
 });
}
test('runtime report displays the saved selection but never supplies the configured roster',async()=>{
 const session={id:'chat',runtimeReport:{provider_choices:[{id:'routing-alias',provider:'copilot-sdk',display_name:'GitHub Copilot SDK',model:'same-model',effort:'high'}],effective_selection:{instance:'routing-alias',model:'same-model',effort:'high'}}};
 let root;await renderAct(async()=>{root=create(React.createElement(ModelControl,{state:{view:{}},session,act:async()=>({accepted:true}),working:false}))});
 assert.deepEqual(root.root.findByProps({'aria-label':'Model and reasoning settings'}).findByType('span').children,['routing-alias · same-model (high)']);
 await renderAct(async()=>root.root.findByProps({'aria-label':'Model and reasoning settings'}).props.onClick());
 assert.deepEqual(optionValues(root,'chat-provider'),[]);
 assert.equal(field(root,'chat-provider').props.value,'routing-alias');
 assert.equal(field(root,'chat-model').props.value,'same-model');
 assert.equal(field(root,'chat-model').props.disabled,true);
 await renderAct(async()=>root.unmount());
});
test('closed conversation and optimistic navigation never browse catalogs',async()=>{
 const calls=[],session={id:'chat',selection:{instance:'private',model:'saved-model'}},act=async(name,args)=>{calls.push({name,args});return {accepted:true}};
 let root,state={view:{},navigationPending:true};
 await renderAct(async()=>root=create(React.createElement(ModelControl,{state,session,act})));
 assert.equal(calls.length,0);
 assert.match(root.root.findByProps({'aria-label':'Model and reasoning settings'}).findByType('span').children.join(''),/saved-model/);
 state={view:{},configurationRevision:2};await renderAct(async()=>root.update(React.createElement(ModelControl,{state,session,act})));
 assert.equal(calls.length,0);
 await renderAct(async()=>root.root.findByProps({'aria-label':'Model and reasoning settings'}).props.onClick());
 assert.equal(calls.filter(c=>c.args?.operation==='configuration.catalog').length,1);
 await renderAct(async()=>root.unmount());
});
for(const shared of [{},{open:false}])test('embedded picker retains server demand after initialization: '+JSON.stringify(shared),async()=>{
 const calls=[],state={view:{composerModel:shared},runtimeControl:{chat:{'configuration.catalog':{configurationRevision:0,providers:[],effective:{}}}}};
 let root;
 await renderAct(async()=>root=create(React.createElement(ModelControl,{state,session:{id:'chat'},embedded:true,act:async(name,args)=>calls.push({name,args})})));
 const updates=calls.filter(c=>c.name==='view.update');
 assert.ok(updates.length);assert.ok(updates.every(c=>c.args.patch.composerModel.open&&c.args.patch.composerModel.sessionId==='chat'));
 await renderAct(async()=>root.unmount());
 assert.equal(calls.at(-1).args.patch.composerModel.open,false);
});
test('an empty resolved provider catalog offers setup instead of loading forever',async()=>{
 const calls=[],state={view:{newSessionDraft:{workspace:'/trial'},composerModel:{open:true,sessionId:null}},draftDefaults:{'["/trial",""]':{phase:'ready',providers:[],effective:{}}}};
 let root;await renderAct(async()=>{root=create(React.createElement(ModelControl,{state,act:async(...args)=>calls.push(args)}))});
 assert.ok(root.root.findByProps({'aria-label':'Model and reasoning settings'}).findByType('span').children.includes('Set up a model'));
 const setup=root.root.findAllByType('button').find(row=>row.children.includes('Manage connections'));
 await renderAct(async()=>setup.props.onClick());
 assert.equal(calls.at(-1)[1].patch.panel,'settings');
 assert.deepEqual(calls.at(-1)[1].patch.settingsExpanded,['ai-connections']);
 assert.equal(calls.at(-1)[1].patch.aiConnectionEditor.step,'list');
 await renderAct(async()=>root.unmount());
});

test('model picker omits runtime routing prose and refresh controls',async()=>{
 const session={id:'routing-chat',status:'idle'},state={view:{composerModel:{open:true,sessionId:'routing-chat'}},runtimeControl:{'routing-chat':{'configuration.catalog':{configurationRevision:0,providers:[],delegationRouting:{modelInheritance:'bundle',resolverActive:true,resolverName:'personal',matrixSource:'user',crossProviderRestriction:'not_enforced'}}}}};
 let root;await renderAct(async()=>{root=create(React.createElement(ModelControl,{state,session,act:async()=>{},working:false}))});
 assert.equal(root.root.findAllByProps({'data-part':'delegation-routing'}).length,0);
 assert.doesNotMatch(renderedText(root.toJSON()),/bundle and agent model settings|Refresh this connection|Last successful refresh/);
 await renderAct(async()=>root.unmount());
});

test('a healthy configured picker leaves connection management in Settings',async()=>{
 const calls=[],session={id:'chat',status:'idle'},state={view:{composerModel:{open:true,sessionId:'chat'}},modelCatalogs:{account:{phase:'ready',models:['first']}},runtimeControl:{chat:{'configuration.catalog':{configurationRevision:0,providers:[{id:'one',sharedCatalogKey:'account',info:{defaults:{model:'first'}}}],effective:{instance:'one',model:'first'}}}}};
 let root;await renderAct(async()=>root=create(React.createElement(ModelControl,{state,session,act:async(...args)=>calls.push(args)})));
 try{
  assert.deepEqual(optionValues(root,'chat-model'),['','first']);
  assert.equal(root.root.findAllByType('button').some(row=>row.children.includes('Manage connections')),false);
  assert.equal(root.root.findAllByType('button').some(row=>row.children.includes('Refresh this connection')),false);
  assert.equal(calls.some(([action,args])=>action==='view.update'&&args.patch.panel==='settings'),false);
 }finally{await renderAct(async()=>root.unmount())}
});
for(const problem of ['catalog-error','saved-binding'])test(problem+' retains an explicit Settings recovery link without changing this conversation',async()=>{
 const calls=[],session={id:'chat',status:'idle'},catalog={configurationRevision:0,providers:[{id:'one',info:{defaults:{model:'first'}}}],effective:{instance:'one',model:'first'}};
 if(problem==='catalog-error')catalog.error='Connection settings unavailable.';
 else catalog.connectionBindings={one:{eligible:false,reason:'Saved connection settings changed.'}};
 const state={view:{composerModel:{open:true,sessionId:'chat'}},runtimeControl:{chat:{'configuration.catalog':catalog}}};
 let root;await renderAct(async()=>root=create(React.createElement(ModelControl,{state,session,act:async(...args)=>calls.push(args)})));
 try{
  const button=root.root.findAllByType('button').find(row=>row.children.includes('Manage connections'));assert.ok(button);
  calls.length=0;await renderAct(async()=>button.props.onClick());
  assert.equal(calls.length,1);assert.equal(calls[0][0],'view.update');
  assert.equal(calls[0][1].patch.panel,'settings');assert.equal(calls[0][1].patch.composerModel.open,false);
  assert.equal(calls[0][1].patch.aiConnectionEditor.step,'list');assert.deepEqual(calls[0][1].patch.settingsExpanded,['ai-connections']);
 }finally{await renderAct(async()=>root.unmount())}
});

for(const lost of ['evicted','restarted'])test('draft discovery recovers '+lost+' results without remount or a message send',async()=>{
 const calls=[];let root,state={hostInstanceId:'first',view:{newSessionDraft:{workspace:'/trial'}},setup:{providersRequestedWorkspace:'/trial'},draftDefaults:{}};
 const render=()=>React.createElement(ModelControl,{state,act:async(name,args)=>{calls.push({name,args});return {accepted:true}}});
 try{
  await renderAct(async()=>root=create(render()));
  await renderAct(async()=>{await new Promise(r=>setTimeout(r,300))});
  assert.equal(calls.filter(c=>c.name==='configuration.defaults').length,1);
  if(lost==='evicted'){
   state={...state,draftDefaults:{'["/trial",""]':{phase:'ready',effective:{model:'chosen'},providers:[]}}};
   await renderAct(async()=>root.update(render()));
   state={...state,draftDefaults:{}};
  }else state={...state,hostInstanceId:'restarted'};
  await renderAct(async()=>root.update(render()));
  await renderAct(async()=>{await new Promise(r=>setTimeout(r,300))});
  assert.equal(calls.filter(c=>c.name==='configuration.defaults').length,2);
  assert.ok(calls.every(c=>!['session.create','conversation.send'].includes(c.name)));
 }finally{await renderAct(async()=>root?.unmount())}
});
test('a rejected draft read can be retried in place without replacing explicit choices',async()=>{
 const calls=[];let root,state={view:{newSessionDraft:{workspace:'/trial',selection:{instance:'picked',model:'explicit'}},composerModel:{open:true,sessionId:null}},draftDefaults:{}};
 const render=()=>React.createElement(ModelControl,{state,act:async(name,args)=>{calls.push({name,args});return name==='configuration.defaults'?undefined:{accepted:true}}});
 try{
  await renderAct(async()=>root=create(render()));
  await renderAct(async()=>{await new Promise(r=>setTimeout(r,300))});
  assert.match(JSON.stringify(root.toJSON()),/Could not load model settings/);
  await renderAct(async()=>root.root.findAllByType('button').find(n=>n.children.includes('Retry model settings')).props.onClick());
  await renderAct(async()=>{await new Promise(r=>setTimeout(r,300))});
  assert.equal(calls.filter(c=>c.name==='configuration.defaults').length,2);
  assert.ok(calls.every(c=>!c.args?.patch?.newSessionDraft));
  assert.match(root.root.findByProps({'aria-label':'Model and reasoning settings'}).props.title,/explicit/);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('authoritative unsupported reasoning shows no invented slider or selection',async()=>{
 const calls=[],session={id:'chat'},providers=[{id:'one',sharedCatalogKey:'account-one',info:{defaults:{model:'plain'}},configSchema:{fields:[]}}];
 const state={view:{composerModel:{open:true,sessionId:'chat',instance:'one',model:'plain'}},modelCatalogs:{'account-one':{phase:'ready',models:['plain'],metadata:{configSchema:{fields:[]}}}},runtimeControl:{chat:{'configuration.catalog':{configurationRevision:0,providers,effective:{instance:'one',model:'plain'}}}}};let root;
 try{
  await renderAct(async()=>root=create(React.createElement(ModelControl,{state,session,act:async(name,args)=>{calls.push({name,args});return {accepted:true}}})));
  assert.equal(root.root.findAllByProps({id:'chat-effort'}).length,0);
  assert.match(JSON.stringify(root.toJSON()),/Effort is not configurable for this model/);
  assert.equal(calls.some(row=>row.name==='conversation.configure'||row.name==='conversation.send'),false);
 }finally{await renderAct(async()=>root?.unmount())}
});

const savedModelState=()=>({
 view:{composerModel:{open:true,sessionId:'chat',instance:'one',model:'first'}},
 modelCatalogs:{'account-one':{phase:'ready',models:['first','second'],metadata:{configSchema:{fields:[{id:'reasoning_effort',choices:['low','high']}]}}}},
 runtimeControl:{chat:{
  'configuration.catalog':{configurationRevision:0,providers:[{id:'one',sharedCatalogKey:'account-one',info:{defaults:{model:'first'}}}],effective:{instance:'one',model:'first'}}
 }}
});
test('a failed refresh leaves the exact model editor visible outside Advanced alongside last-good choices',async()=>{
 const state=savedModelState(),session={id:'chat',pendingModelSelection:{instance:'one',model:'manual-deployment-id'}};
 state.modelCatalogs['account-one']={...state.modelCatalogs['account-one'],phase:'error',stale:true};
 let root;
 try{
  await renderAct(async()=>root=create(React.createElement(ModelControl,{state,session,act:record([])})));
  const advanced=root.root.findByProps({className:'a-picker-advanced'});
  assert.equal(advanced.findAllByProps({id:'chat-model'}).length,0);
  assert.equal(field(root,'chat-model').props.value,'manual-deployment-id');
  assert.deepEqual(optionValues(root,'chat-model-catalog'),['','first','second']);
 }finally{await renderAct(async()=>root?.unmount())}
});
test('a connection conflict explains withheld choices instead of claiming the model is undiscovered',async()=>{
 const calls=[],state=savedModelState(),session={id:'chat',status:'working'};
 state.runtimeControl.chat['configuration.catalog'].connectionBindings={
  one:{eligible:false,reason:'This conversation has different saved connection settings.'}
 };
 let root;
 try{
  await renderAct(async()=>root=create(React.createElement(ModelControl,{state,session,working:true,act:record(calls)})));
  assert.equal(field(root,'chat-provider').props.disabled,false,'Another connection remains selectable');
  assert.equal(field(root,'chat-model').props.disabled,true);
  assert.equal(field(root,'chat-model').props.value,'first');
  const text=renderedText(root.toJSON());
  assert.match(text,/does not mean the model is unavailable/);
  assert.doesNotMatch(text,/not in the discovered list|Manual ID/);
  assert.equal(calls.some(c=>c.name==='conversation.configure'),false);
 }finally{await renderAct(async()=>root?.unmount())}
});
test('one compact dialog bridges model, bundle and effort saves but not another client revision',async()=>{
 const calls=[],state={...savedModelState(),registeredBundles:[{value:'anchors'},{value:'work'}]};
 let session={id:'chat',bundle:'anchors',nextMessageRevision:0},actualRevision=0,root;
 const act=async(name,args)=>{
  calls.push({name,args});
  if(name!=='conversation.configure')return {accepted:true};
  if(args.expectedRevision!==actualRevision)return {accepted:false,error:'Next message settings changed. Review the current choices.'};
  session={...session,nextMessageRevision:++actualRevision,...(args.selection?{pendingModelSelection:args.selection}:{}),...(args.bundle?{pendingBundleSelection:{bundle:args.bundle}}:{})};
  return {accepted:true,result:{revision:actualRevision}};
 };
 const render=()=>React.createElement(ComposerOptions,{state,session,act});
 try{
  await renderAct(async()=>root=create(render()));
  await renderAct(async()=>field(root,'chat-model').props.onChange({target:{value:'second'}}));
  await renderAct(async()=>root.update(render()));
  await renderAct(async()=>root.root.findByProps({id:'composer-options-bundle'}).props.onChange({target:{value:'work'}}));
  await renderAct(async()=>root.update(render()));
  await renderAct(async()=>root.root.findByProps({id:'chat-effort'}).props.onChange({currentTarget:{value:'1'}}));
  await renderAct(async()=>root.root.findByProps({id:'chat-effort'}).props.onKeyUp());
  assert.deepEqual(calls.filter(c=>c.name==='conversation.configure').map(c=>c.args.expectedRevision),[0,1,2]);
  assert.equal(actualRevision,3);
  actualRevision=4;session={...session,nextMessageRevision:4,pendingModelSelection:{instance:'one',model:'first',effort:'low'}};
  await renderAct(async()=>root.update(render()));
  await renderAct(async()=>root.root.findByProps({id:'chat-effort'}).props.onChange({currentTarget:{value:'0'}}));
  await renderAct(async()=>root.root.findByProps({id:'chat-effort'}).props.onKeyUp());
  assert.equal(calls.at(-1).args.expectedRevision,3);
  assert.equal(actualRevision,4);
  assert.match(JSON.stringify(root.toJSON()),/Review the current choices/);
 }finally{await renderAct(async()=>root?.unmount())}
});
for(const saving of ['model','bundle'])test('compact menu shares the pending guard during '+saving+' save',async()=>{
 const state={...savedModelState(),registeredBundles:[{value:'anchors'},{value:'work'}]},session={id:'chat',bundle:'anchors'};
 let root,release;
 const act=async(name,args)=>name==='conversation.configure'?new Promise(resolve=>{release=()=>resolve({accepted:true,result:{revision:args.expectedRevision+1}})}):{accepted:true};
 try{
  await renderAct(async()=>root=create(React.createElement(ComposerOptions,{state,session,act})));
  await renderAct(async()=>{field(root,saving==='model'?'chat-model':'composer-options-bundle').props.onChange({target:{value:saving==='model'?'second':'work'}})});
  for(const id of ['chat-provider','chat-model','chat-effort','composer-options-bundle'])assert.equal(field(root,id).props.disabled,true,id);
  await renderAct(async()=>release());
  for(const id of ['chat-provider','chat-model','chat-effort','composer-options-bundle'])assert.equal(field(root,id).props.disabled,false,id);
 }finally{await renderAct(async()=>root?.unmount())}
});
test('starting without accepted input keeps saved choices usable without runtime mutation',async()=>{
 const calls=[],state=savedModelState(),session={id:'chat',status:'starting',nextMessageRevision:3};
 let root;
 try{
  await renderAct(async()=>root=create(React.createElement(ModelControl,{state,session,working:true,act:record(calls)})));
  assert.equal(field(root,'chat-model').props.disabled,false);
  await renderAct(async()=>field(root,'chat-model').props.onChange({target:{value:'second'}}));
  await renderAct(async()=>{
   root.root.findByProps({id:'chat-effort'}).props.onChange({currentTarget:{value:'1'}});
  });
  await renderAct(async()=>root.root.findByProps({id:'chat-effort'}).props.onKeyUp());
  assert.deepEqual(calls.filter(c=>c.name==='conversation.configure').map(c=>c.args),[
   {sessionId:'chat',expectedRevision:3,selection:{instance:'one',model:'second'}},
   {sessionId:'chat',expectedRevision:4,selection:{instance:'one',model:'second',effort:'high'}}
  ]);
  assert.match(JSON.stringify(root.toJSON()),/Changes apply to your next message/);
  assert.ok(!calls.some(c=>c.name==='conversation.send'||c.args?.operation==='provider.queueSelection'||c.name==='configuration.inspect'));
 }finally{await renderAct(async()=>root?.unmount())}
});
for(const guard of [
 {configurationBusy:true},
 {pendingConfiguration:{phase:'error'}},
 {ownership:{status:'blocked'}},
])test('Next message choices retain configuration/ownership guard '+JSON.stringify(guard),async()=>{
 const calls=[],session={id:'chat',status:'starting',...guard};let root;
 try{
  await renderAct(async()=>root=create(React.createElement(ModelControl,{state:savedModelState(),session,working:true,act:record(calls)})));
  for(const id of ['chat-provider','chat-model','chat-effort'])assert.equal(field(root,id).props.disabled,true);
  await renderAct(async()=>field(root,'chat-model').props.onChange({target:{value:'second'}}));
  assert.ok(!calls.some(c=>c.name==='conversation.configure'));
 }finally{await renderAct(async()=>root?.unmount())}
});
for(const active of [
 {status:'working',collaborationGeneration:{id:'live',terminal:false}},
 {status:'starting',messages:[{role:'user',delivery:{status:'sending'}}]},
 {status:'running',workers:[{status:'running'}]},
 {status:'stopping',workers:[{status:'stopping'}]}
])test('active chat can save model effort and bundle for its next message '+JSON.stringify(active),async()=>{
 const calls=[],selection={instance:'one',model:'first',effort:'low'};
 const session={id:'chat',bundle:'anchors',nextMessageRevision:3,
  runtimeReport:{effective_selection:selection},...active};
 const before=structuredClone(session);
 const state={...savedModelState(),registeredBundles:[{value:'anchors'},{value:'work'}]};
 let root;
 try{
  await renderAct(async()=>root=create(React.createElement(ComposerOptions,{state,session,working:true,act:record(calls)})));
  for(const id of ['chat-provider','chat-model','chat-effort','composer-options-bundle'])assert.equal(field(root,id).props.disabled,false,id);
  await renderAct(async()=>field(root,'chat-model').props.onChange({target:{value:'second'}}));
  await renderAct(async()=>field(root,'chat-effort').props.onChange({currentTarget:{value:'1'}}));
  await renderAct(async()=>field(root,'chat-effort').props.onKeyUp());
  await renderAct(async()=>field(root,'composer-options-bundle').props.onChange({target:{value:'work'}}));
  assert.deepEqual(calls.filter(c=>c.name==='conversation.configure').map(c=>c.args.expectedRevision),[3,4,5]);
  assert.deepEqual(session,before,'Saving must not change running session props');
  assert.ok(!calls.some(c=>['conversation.send','bundle.switch','configuration.apply'].includes(c.name)||['provider.select','provider.queueSelection'].includes(c.args?.operation)));
  assert.match(renderedText(root.toJSON()),/Changes apply to your next message/i);
 }finally{await renderAct(async()=>root?.unmount())}
});
test('saving locks only the choice controls and rejected receipts remain visible',async()=>{
 const calls=[];let root,release,session={id:'chat',nextMessageRevision:1};
 const act=async(name,args)=>{calls.push({name,args});return name==='conversation.configure'?new Promise(resolve=>{release=resolve}):{accepted:true}};
 const render=()=>React.createElement(ModelControl,{state:savedModelState(),session,act});
 try{
  await renderAct(async()=>root=create(render()));
  await renderAct(async()=>{field(root,'chat-model').props.onChange({target:{value:'second'}})});
  assert.equal(field(root,'chat-model').props.disabled,true);
  assert.equal(root.root.findByProps({'aria-label':'Model and reasoning settings'}).props.disabled,false);
  assert.match(JSON.stringify(root.toJSON()),/Saving next message/i);
  await renderAct(async()=>release({accepted:false,error:'Next message settings changed.'}));
  assert.equal(field(root,'chat-model').props.disabled,false);
  assert.match(JSON.stringify(root.toJSON()),/Next message settings changed/);
  assert.equal(calls.filter(c=>c.name==='conversation.configure').length,1);
 }finally{await renderAct(async()=>root?.unmount())}
});
test('pending model choice and failed application are not reported as mounted behavior',async()=>{
 const session={id:'chat',pendingModelSelection:{instance:'one',model:'second'},nextMessageError:'Could not apply the saved model.'};let root;
 try{
  await renderAct(async()=>root=create(React.createElement(ModelControl,{state:savedModelState(),session,act:record([])})));
  assert.match(root.root.findByProps({'aria-label':'Model and reasoning settings'}).props.title,/second/);
  assert.match(JSON.stringify(root.toJSON()),/Saved for your next message/);
  assert.match(JSON.stringify(root.toJSON()),/Could not apply the saved model/);
 }finally{await renderAct(async()=>root?.unmount())}
});
test('receipt revisions bridge only own saves, never an unrelated later client update',async()=>{
 const calls=[];let control,root,session={id:'chat',nextMessageRevision:4},reject=false;
 function Harness(){control=useNextMessageConfiguration(session,async(name,args)=>{
  calls.push({name,args});return reject?{accepted:false,error:'Settings changed'}:{accepted:true,result:{revision:args.expectedRevision+1}};
 });return null}
 try{
  await renderAct(async()=>root=create(React.createElement(Harness)));
  const original=control.configure;
  await renderAct(async()=>original({selection:{instance:'one',model:'first'}}));
  await renderAct(async()=>original({selection:{instance:'one',model:'second'}}));
  assert.deepEqual(calls.map(c=>c.args.expectedRevision),[4,5]);
  session={...session,nextMessageRevision:9};
  await renderAct(async()=>root.update(React.createElement(Harness)));
  reject=true;
  await renderAct(async()=>assert.rejects(original({bundle:'work'}),/Settings changed/));
  assert.equal(calls.at(-1).args.expectedRevision,6,'A stale action must not adopt the other client’s revision 9');
  assert.equal(calls.length,3,'A conflict must not retry');
  reject=false;
  await renderAct(async()=>control.configure({bundle:'work'}));
  assert.equal(calls.at(-1).args.expectedRevision,9,'A fresh user action captures the currently rendered revision');
  session={id:'another',nextMessageRevision:0};
  await renderAct(async()=>root.update(React.createElement(Harness)));
  await renderAct(async()=>original({bundle:'anchors'}));
  assert.equal(calls.length,4,'A stale action must not cross a conversation boundary');
 }finally{await renderAct(async()=>root?.unmount())}
});
test('a saved bundle default refreshes choices without presenting the old mounted model as next',async()=>{
 const calls=[];let state=savedModelState(),session={id:'chat',bundle:'anchors',nextMessageRevision:0},root;
 const render=()=>React.createElement(ModelControl,{state,session,act:record(calls)});
 try{
  await renderAct(async()=>root=create(render()));
  assert.equal(calls.filter(c=>c.args?.operation==='configuration.catalog').length,0);
  session={...session,nextMessageRevision:1,pendingBundleSelection:{bundle:'work',resetModel:true}};
  await renderAct(async()=>root.update(render()));
  assert.equal(calls.filter(c=>c.args?.operation==='configuration.catalog').length,1);
  assert.equal(root.root.findByProps({'aria-label':'Model and reasoning settings'}).props.title,'Bundle default');
  state={...state,runtimeControl:{chat:{...state.runtimeControl.chat,'configuration.catalog':{...state.runtimeControl.chat['configuration.catalog'],nextMessageRevision:1,effective:{instance:'one',model:'second'}}}}};
  await renderAct(async()=>root.update(render()));
  assert.match(root.root.findByProps({'aria-label':'Model and reasoning settings'}).props.title,/second/);
  assert.equal(calls.filter(c=>c.args?.operation==='configuration.catalog').length,1);
  assert.equal(calls.some(c=>c.name==='conversation.configure'),false);
 }finally{await renderAct(async()=>root?.unmount())}
});
test('an edited model form does not attach a peer revision to its stale model during an effort change',async()=>{
 const calls=[],state=savedModelState();let session={id:'chat',nextMessageRevision:0},actualRevision=0,root;
 const act=async(name,args)=>{
  calls.push({name,args});
  if(name!=='conversation.configure')return {accepted:true};
  if(args.expectedRevision!==actualRevision)return {accepted:false,error:'Next message settings changed. Review the current choices before saving again.'};
  return {accepted:true,result:{revision:++actualRevision}};
 };
 const render=()=>React.createElement(ModelControl,{state,session,act});
 try{
  await renderAct(async()=>root=create(render()));
  await renderAct(async()=>field(root,'chat-model').props.onChange({target:{value:'second'}}));
  actualRevision=2;
  session={...session,nextMessageRevision:2,pendingModelSelection:{instance:'one',model:'first',effort:'low'}};
  await renderAct(async()=>root.update(render()));
  await renderAct(async()=>root.root.findByProps({id:'chat-effort'}).props.onChange({currentTarget:{value:'1'}}));
  await renderAct(async()=>root.root.findByProps({id:'chat-effort'}).props.onKeyUp());
  assert.deepEqual(calls.filter(c=>c.name==='conversation.configure').map(c=>c.args.expectedRevision),[0,1]);
  assert.equal(actualRevision,2);
  assert.match(JSON.stringify(root.toJSON()),/Review the current choices/);
 }finally{await renderAct(async()=>root?.unmount())}
});

for(const [description,pinnedEffort,connectionEffort,expected] of [
 ['inherited none',undefined,'none',undefined],['inherited high',undefined,'high',undefined],
 ['explicit none','none','high','none'],['explicit high','high','none','high'],
])test('committing the same exact model preserves '+description,async()=>{
 const calls=[],model='example',selection={instance:'one',model},row={id:'one',config:{reasoning_effort:connectionEffort},sharedCatalogKey:'account'};
 const session={id:'chat',...(pinnedEffort?{selection:{...selection,effort:pinnedEffort}}:{})};
 const state={view:{composerModel:{open:true,sessionId:'chat'}},runtimeControl:{chat:{'configuration.catalog':{configurationRevision:0,
  effective:{...selection,effort:pinnedEffort||connectionEffort},pinned:!!pinnedEffort,providers:[row]}}},
  modelCatalogs:{account:{phase:'ready',models:[],metadata:{configSchema:{fields:[{id:'reasoning_effort',choices:['none','low','high']}]}}}}};
 let root;
 try{
  await renderAct(async()=>root=create(React.createElement(ModelControl,{state,session,act:record(calls)})));
  await renderAct(async()=>field(root,'chat-model').props.onKeyDown({key:'Enter',preventDefault(){},currentTarget:{value:model}}));
  assert.deepEqual(calls.filter(c=>c.name==='conversation.configure').map(c=>c.args.selection),[{...selection,...(expected?{effort:expected}:{})}]);
 }finally{await renderAct(async()=>root?.unmount())}
});
for(const catalog of ['loaded','cold'])test('the effort picker uses the exact request choices from the '+catalog+' connection',async()=>{
 const calls=[],model='exact',selection={instance:'one',model,effort:'retired'};
 const fields=[{id:'reasoning_effort',choices:['none','low','high','max']}];
 const info={request_reasoning_efforts:{exact:['low','high'],other:['none','max']}};
 const row={id:'one',sharedCatalogKey:'account',configSchema:{fields},modelListInfo:catalog==='cold'?info:{}};
 const state={view:{composerModel:{open:true,sessionId:'chat',...selection}},runtimeControl:{chat:{'configuration.catalog':{configurationRevision:0,providers:[row],effective:selection,pinned:true}}},
  modelCatalogs:catalog==='loaded'?{account:{phase:'ready',models:[],metadata:{configSchema:{fields},modelListInfo:info}}}:{}};
 let root;
 try{
  await renderAct(async()=>root=create(React.createElement(ModelControl,{state,session:{id:'chat',selection},act:record(calls)})));
  assert.equal(field(root,'chat-effort').props.max,1);
  assert.match(renderedText(root.toJSON()),/Saved effort retired is not advertised/);
  assert.equal(calls.some(call=>call.name==='conversation.configure'),false);
  await renderAct(async()=>field(root,'chat-effort').props.onChange({currentTarget:{value:'1'}}));
  await renderAct(async()=>field(root,'chat-effort').props.onKeyUp());
  assert.deepEqual(calls.filter(c=>c.name==='conversation.configure').map(c=>c.args.selection),[{...selection,effort:'high'}]);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('exact request choices can set the lowest literal and return to provider default',async()=>{
 const calls=[],model='exact',selection={instance:'one',model};
 const state={view:{composerModel:{open:true,sessionId:'chat',...selection}},runtimeControl:{chat:{'configuration.catalog':{configurationRevision:0,
  effective:{...selection,effort:'none'},providers:[{id:'one',config:{reasoning_effort:'none'},modelListInfo:{request_reasoning_efforts:{exact:['low','high']}}}]}}}};
 let root;
 try{
  await renderAct(async()=>root=create(React.createElement(ModelControl,{state,session:{id:'chat'},act:record(calls)})));
  const slider=()=>field(root,'chat-effort');
  assert.equal(slider().props.value,-1);
  assert.equal(slider().props['aria-valuetext'],'Provider default');
  for(const position of ['0','-1']){
   await renderAct(async()=>slider().props.onChange({currentTarget:{value:position}}));
   await renderAct(async()=>slider().props.onKeyUp());
  }
  assert.deepEqual(calls.filter(c=>c.name==='conversation.configure').map(c=>c.args.selection),[{...selection,effort:'low'},selection]);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('a draft inherits connection defaults and keeps generic choices for a model outside the map',async()=>{
 const calls=[],selection={instance:'one',model:'legacy'},row={id:'one',sharedCatalogKey:'account',config:{reasoning_effort:'none'},
  modelListInfo:{request_reasoning_efforts:{exact:['low','high']}},configSchema:{fields:[{id:'reasoning_effort',choices:['none','low','high']}]}};
 const state={view:{composerModel:{open:true,sessionId:null},newSessionDraft:{workspace:'/trial',selection:{}}},
  setup:{providersRequestedWorkspace:'/trial',providers:[row]},
  modelCatalogs:{account:{phase:'ready',supported:false,models:[]}},
  draftDefaults:{'["/trial",""]':{phase:'ready',effective:{...selection,effort:'none'}}}};
 let root;
 try{
  await renderAct(async()=>root=create(React.createElement(ModelControl,{state,act:record(calls)})));
  const slider=()=>field(root,'chat-effort');
  assert.equal(slider().props.max,2);
  await renderAct(async()=>field(root,'chat-model').props.onKeyDown({key:'Enter',preventDefault(){},currentTarget:{value:'legacy'}}));
  await renderAct(async()=>slider().props.onChange({currentTarget:{value:'0'}}));
  await renderAct(async()=>slider().props.onPointerUp());
  const saves=calls.flatMap(c=>c.args.patch?.newSessionDraft?[c.args.patch.newSessionDraft.selection]:[]);
  assert.deepEqual(saves,[selection,{...selection,effort:'none'}]);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('model options stay concise while the separate history-cost hint clears on a switch back',async()=>{
 const calls=[],source={instance:'one',model:'model'};
 const impact={source,inputTokens:88000,coldModels:true,coldConnections:['two']};
 let session={id:'chat',status:'idle',selection:source,nextMessageImpact:impact};
 let state={view:{composerModel:{open:true,sessionId:'chat',...source}},modelCatalogs:{a:{phase:'ready',models:['model','other']},b:{phase:'ready',models:['foreign']},c:{phase:'ready',models:['model']}},
  runtimeControl:{chat:{'configuration.catalog':{configurationRevision:0,
   providers:[{id:'one',sharedCatalogKey:'a'},{id:'two',sharedCatalogKey:'b'},{id:'alias',sharedCatalogKey:'c'}],effective:source}}}};
 const render=()=>React.createElement(ModelControl,{state,session,act:record(calls)});
 let root;
 const notice=()=>root.root.findAllByProps({'data-next-message-impact':'selection'});
 try{
  await renderAct(async()=>root=create(render()));
  const option=(id,value)=>renderedText(field(root,id).findAllByType('option').find(node=>node.props.value===value).children);
  assert.equal(option('chat-model','other'),'other');
  assert.match(renderedText(root.toJSON()),/Switching models may make the next reply slower/);
  assert.doesNotMatch(option('chat-provider','two'),/May cost more/);
  assert.doesNotMatch(option('chat-provider','alias'),/May cost more/);
  assert.doesNotMatch(option('chat-model','model'),/May cost more/);
  assert.equal(notice().length,0);
  await renderAct(async()=>field(root,'chat-model').props.onChange({target:{value:'other'}}));
  assert.match(renderedText(notice()[0].children),/reread earlier messages/);
  await renderAct(async()=>field(root,'chat-model').props.onChange({target:{value:'model'}}));
  assert.equal(notice().length,0);
  assert.deepEqual(calls.filter(c=>c.name!=='view.update').map(c=>c.name),['conversation.configure','conversation.configure']);

  state={...state,view:{composerModel:{open:false,sessionId:'chat'}}};
  session={...session,pendingModelSelection:{instance:'one',model:'other'}};
  await renderAct(async()=>root.update(render()));
  assert.equal(notice().length,0,'closing the popup returns the space to the chat');
  session={...session,pendingModelSelection:{...source,effort:'high'}};
  await renderAct(async()=>root.update(render()));
  assert.equal(notice().length,0,'effort alone has no proven impact');
  session={...session,nextMessageImpact:undefined,pendingModelSelection:{instance:'one',model:'other'}};
  await renderAct(async()=>root.update(render()));
  assert.equal(notice().length,0,'older hosts and unknown costs stay quiet');
 }finally{await renderAct(async()=>root?.unmount())}
});

test('lowering the context limit shows a passive notice before it is applied',async()=>{
 const {RuntimeSettings}=await server.ssrLoadModule('/src/runtime-settings.jsx');
 const source={instance:'one',model:'model'},session={id:'chat',nextMessageImpact:{source,inputTokens:88000}};
 const state={view:{},runtimeControl:{chat:{'budget.get':{contextTokens:150000}}}};
 let root;const calls=[];
 const notice=()=>root.root.findAllByProps({'data-next-message-impact':'budget'});
 try{
  await renderAct(async()=>root=create(React.createElement(RuntimeSettings,{state,session,act:record(calls),group:'limits'})));
  await renderAct(async()=>field(root,'runtime-context-tokens').props.onChange({target:{value:'12000'}}));
  assert.equal(notice().length,1);
  await renderAct(async()=>field(root,'runtime-context-tokens').props.onChange({target:{value:'140000'}}));
  assert.equal(notice().length,0);
  assert.ok(calls.every(({name})=>name==='view.update'));
 }finally{await renderAct(async()=>root?.unmount())}
});

test('known large native history is disclosed for a different provider even after a small foreground request',async()=>{
 const calls=[],source={instance:'one',model:'model'};
 const impact={source,inputTokens:350,portableHistoryTokens:60000,coldConnections:['two']};
 let session={id:'chat',status:'idle',selection:source,nextMessageImpact:impact};
 const state={view:{composerModel:{open:true,sessionId:'chat',...source}},modelCatalogs:{a:{phase:'ready',models:['model','other']},b:{phase:'ready',models:['foreign']}},
  runtimeControl:{chat:{'configuration.catalog':{configurationRevision:0,providers:[{id:'one',sharedCatalogKey:'a'},{id:'two',sharedCatalogKey:'b'}],effective:source}}}};
 const render=()=>React.createElement(ModelControl,{state,session,act:record(calls)});
 let root;
 try{
  await renderAct(async()=>root=create(render()));
  assert.doesNotMatch(renderedText(field(root,'chat-model').findAllByType('option').find(n=>n.props.value==='other').children),/May cost more/);
  assert.doesNotMatch(renderedText(field(root,'chat-provider').findAllByType('option').find(n=>n.props.value==='two').children),/May cost more/);
  await renderAct(async()=>field(root,'chat-provider').props.onChange({target:{value:'two'}}));
  const hint=root.root.findByProps({'data-next-message-impact':'handoff'});
  assert.match(renderedText(hint.children),/earlier messages need a summary/i);
  assert.equal(root.root.findAllByProps({'data-next-message-impact':'selection'}).length,0);
  await renderAct(async()=>field(root,'chat-provider').props.onChange({target:{value:'one'}}));
  assert.equal(root.root.findAllByProps({'data-next-message-impact':'handoff'}).length,0);
  assert.ok(calls.every(call=>call.name==='view.update'));
 }finally{await renderAct(async()=>root?.unmount())}
});

test('an unmeasured switch never offers a shortcut to save preparation',async()=>{
 const selected={instance:'one',model:'second'};
 const session={id:'chat',pendingModelSelection:selected,previousTurnSettings:{inputId:'admitted-input',generationId:'prior-generation',selection:{instance:'one',model:'first'}}};
 const state={...savedModelState(),view:{composerModel:{sessionId:'chat',open:true,...selected}}};
 let root;
 try{
  await renderAct(async()=>root=create(React.createElement(ModelControl,{state,session,act:record([])})));
  assert.doesNotMatch(renderedText(root.toJSON()),/Keep .* · /);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('a proven preparation-saving shortcut retains exact admitted identity and disappears when stale',async()=>{
 const calls=[],source={instance:'one',model:'first'},next={instance:'one',model:'second'};
 const previous={inputId:'admitted-input',generationId:'admitted-generation',selection:source,
  canAvoidHistoryPreparation:true,configurationRevision:0};
 let session={id:'chat',status:'idle',selection:source,pendingModelSelection:next,nextMessageRevision:3,
  previousTurnSettings:previous,nextMessageImpact:{source,inputTokens:88000,coldModels:true}};
 const state={...savedModelState(),view:{composerModel:{sessionId:'chat',open:true,...next}}};
 const render=()=>React.createElement(ModelControl,{state,session,act:record(calls)});
 let root;
 const shortcuts=()=>root.root.findAllByType('button').filter(node=>/^Keep .* · /.test(renderedText(node.children)));
 try{
  await renderAct(async()=>root=create(render()));
  assert.equal(shortcuts().length,1);
  await renderAct(async()=>shortcuts()[0].props.onClick());
  assert.deepEqual(calls.filter(row=>row.name==='conversation.configure'),[{name:'conversation.configure',args:{
   sessionId:'chat',expectedRevision:3,onlyIfAvoidable:true,restorePreviousInputId:'admitted-input',restorePreviousGenerationId:'admitted-generation'}}]);
  for(const patch of [
   {previousTurnSettings:{...previous,canAvoidHistoryPreparation:false}},
   {previousTurnSettings:{...previous,configurationRevision:1}},
   {previousTurnSettings:{...previous,restorePending:true}},
   {pendingBundleSelection:{bundle:'other'}},{configurationPending:true},{configurationBusy:true},
  ]){
   session={id:'chat',status:'idle',selection:source,pendingModelSelection:next,nextMessageRevision:3,
    previousTurnSettings:previous,nextMessageImpact:{source,inputTokens:88000,coldModels:true},...patch};
   await renderAct(async()=>root.update(render()));assert.equal(shortcuts().length,0);
  }
  assert.equal(calls.filter(row=>row.name==='conversation.configure').length,1);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('older chats use known prior settings for a cost-neutral hint, including before a changed provider is saved',async()=>{
 const calls=[],prior={instance:'one',model:'first'},state=savedModelState();
 state.runtimeControl.chat['configuration.catalog'].providers.push({id:'two',sharedCatalogKey:'second'});
 let session={id:'chat',runtimeReport:{effective_selection:prior},messages:[{role:'assistant',content:'earlier'}]};
 const render=()=>React.createElement(ModelControl,{state,session,act:record(calls)});
 let root;
 try{
  await renderAct(async()=>root=create(render()));
  const hint=()=>root.root.findAllByProps({'data-next-message-impact':'unknown'});
  assert.equal(hint().length,0);
  await renderAct(async()=>field(root,'chat-provider').props.onChange({target:{value:'two'}}));
  assert.equal(hint().length,1);
  assert.ok(calls.every(c=>c.name==='view.update'||c.name==='runtime.control'));
  session={...session,selection:{instance:'one',model:'planned'},pendingModelSelection:{instance:'two',model:'next'},runtimeReport:undefined};
  await renderAct(async()=>root.update(render()));
  assert.equal(hint().length,0,'While a change is pending, the saved selection alone cannot identify the applied model');
  session={...session,messages:[],runtimeReport:{effective_selection:prior}};
  await renderAct(async()=>root.update(render()));
  assert.equal(hint().length,0,'A new chat has no earlier context to prepare');
  assert.equal(root.root.findAllByType('button').filter(n=>/^Keep .* · /.test(renderedText(n.children))).length,0);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('a model marker has optional accessible secondary text only for a supported impact',async()=>{
 const {ModelChange}=await server.ssrLoadModule('/src/model-change.jsx');
 const old={instance:'one',model:'Sol'},next={instance:'one',model:'Astra'};
 let root;
 const row=(current,impact)=>React.createElement(ModelChange,{change:{previous:old,current,impact}});
 try{
  await renderAct(async()=>root=create(row(next,'cold-request')));
  assert.match(renderedText(root.root.findByType('summary').children),/Model changed from Sol to Astra/);
  assert.match(renderedText(root.root.findByType('p').children),/may need/);
  await renderAct(async()=>root.update(row({...old,instance:'two'},'portable-history')));
  assert.match(renderedText(root.root.findByType('summary').children),/Connection changed from one to two/);
  assert.match(renderedText(root.root.findByType('p').children),/summarize/);
  await renderAct(async()=>root.update(row(next)));
  assert.equal(root.root.findAllByType('details').length,0);
  assert.match(renderedText(root.toJSON()),/Sol to Astra/);
  await renderAct(async()=>root.update(row({...old,effort:'high'})));
  assert.match(renderedText(root.toJSON()),/provider default to high/);
  await renderAct(async()=>root.update(row(old)));
  assert.equal(root.toJSON(),null);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('inline model refresh icon dispatches providers.models with busy input state and no extra text lines',async()=>{
 const calls=[],session={id:'chat',status:'idle',nextMessageRevision:2};
 let resolveRefresh;
 const act=async(name,args)=>{
  calls.push({name,args});
  if(name==='providers.models')return new Promise(resolve=>{resolveRefresh=()=>resolve({accepted:true})});
  return {accepted:true};
 };
 const state={
  view:{composerModel:{open:true,sessionId:'chat',instance:'sol',model:'gpt-6.2-astra',effort:''}},
  modelCatalogs:{'openai-key':{phase:'ready',refreshing:false,models:['gpt-6.2-astra','gpt-6.2-sol']}},
  runtimeControl:{chat:{'configuration.catalog':{configurationRevision:0,nextMessageRevision:2,
   providers:[{id:'sol',displayName:'OpenAI API',sharedCatalogKey:'openai-key'}],
   effective:{instance:'sol',model:'gpt-6.2-astra'}}}},
 };
 let root;
 try{
  await renderAct(async()=>root=create(React.createElement(ModelControl,{state,session,act,working:false})));
  const beforeText=renderedText(root.toJSON());
  const headActions=root.root.findByProps({className:'a-model-head-actions'});
  const button=()=>headActions.findByProps({'aria-label':'Refresh models'});
  assert.equal(headActions.findAllByProps({'aria-label':'Close model settings'}).length,1);
  assert.equal(button().props.className,'a-icon a-model-refresh');
  assert.equal(button().props.disabled,false);
  assert.equal(button().props['aria-busy'],undefined);
  assert.equal(field(root,'chat-model').props['aria-busy'],undefined);
  await renderAct(async()=>{button().props.onClick();await Promise.resolve()});
  assert.deepEqual(calls.filter(c=>c.name==='providers.models'),[{name:'providers.models',args:{id:'sol',refresh:true,sessionId:'chat'}}]);
  assert.equal(button().props.disabled,true);
  assert.equal(button().props['aria-busy'],true);
  assert.equal(field(root,'chat-model').props['aria-busy'],true);
  assert.equal(field(root,'chat-model').props['data-action-pending'],true);
  assert.equal(renderedText(root.toJSON()),beforeText,'Refreshing adds no new text lines to the popover');
  await renderAct(async()=>{resolveRefresh();await Promise.resolve()});
  assert.equal(button().props.disabled,false);
  assert.equal(button().props['aria-busy'],undefined);
  assert.equal(field(root,'chat-model').props['aria-busy'],undefined);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('inline model refresh icon scopes draft chats and stays hidden when connection is unavailable',async()=>{
 const calls=[];
 const draftState={
  settings:{workspace:'/ws'},
  view:{newSessionDraft:{workspace:'/ws',location:{kind:'managed'}},composerModel:{open:true,sessionId:null,instance:'sol',model:'gpt-6.2-astra',effort:''}},
  setup:{providersRequestedWorkspace:'/ws',providersLocation:{kind:'managed'},providers:[{id:'sol',displayName:'OpenAI API',sharedCatalogKey:'openai-key'}]},
  draftDefaults:{'managed|/ws|':{phase:'ready',effective:{instance:'sol',model:'gpt-6.2-astra'}}},
  modelCatalogs:{'openai-key':{phase:'ready',models:['gpt-6.2-astra']}},
 };
 let root;
 try{
  await renderAct(async()=>root=create(React.createElement(ModelControl,{state:draftState,session:null,act:record(calls),working:false})));
  await renderAct(async()=>root.root.findByProps({'aria-label':'Refresh models'}).props.onClick());
  assert.deepEqual(calls.filter(c=>c.name==='providers.models'),[{name:'providers.models',args:{id:'sol',refresh:true,location:{kind:'managed'}}}]);
  const ineligibleState={
   view:{composerModel:{open:true,sessionId:'chat',instance:'sol',model:'gpt-6.2-astra',effort:''}},
   modelCatalogs:{'openai-key':{phase:'ready',models:['gpt-6.2-astra']}},
   runtimeControl:{chat:{'configuration.catalog':{configurationRevision:0,nextMessageRevision:0,
    providers:[{id:'sol',displayName:'OpenAI API',sharedCatalogKey:'openai-key'}],
    connectionBindings:{sol:{eligible:false,reason:'Saved settings differ.'}}}}},
  };
  await renderAct(async()=>root.update(React.createElement(ModelControl,{state:ineligibleState,session:{id:'chat',status:'idle'},act:record(calls),working:false})));
  assert.equal(root.root.findAllByProps({'aria-label':'Refresh models'}).length,0);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('effort picker falls back to catalog model defaults.supported_reasoning_efforts for dynamically discovered models',async()=>{
 const calls=[],model='claude-opus-6-0',selection={instance:'anth',model};
 const row={id:'anth',sharedCatalogKey:'anth-key',configSchema:{fields:[{id:'reasoning_effort',choices:['low','high']}]}};
 const state={view:{composerModel:{open:true,sessionId:'chat',...selection}},
  runtimeControl:{chat:{'configuration.catalog':{configurationRevision:0,providers:[row],effective:selection}}},
  modelCatalogs:{'anth-key':{phase:'ready',
   models:[{id:model,display_name:'Claude Opus 6.0',defaults:{supported_reasoning_efforts:['low','medium','high','xhigh','max']}}],
   metadata:{modelListInfo:{request_reasoning_efforts:{'claude-sonnet-5-6':['low','medium','high','xhigh','max']}},
    configSchema:{fields:[{id:'reasoning_effort',choices:['low','high']}]}}}}};
 let root;
 try{
  await renderAct(async()=>root=create(React.createElement(ModelControl,{state,session:{id:'chat'},act:record(calls)})));
  const slider=()=>field(root,'chat-effort');
  assert.equal(slider().props.min,-1,'supports Provider default notch');
  assert.equal(slider().props.max,4,'uses all 5 model-advertised efforts');
  assert.equal(slider().props.value,-1);
  assert.equal(slider().props['aria-valuetext'],'Provider default');
  await renderAct(async()=>slider().props.onChange({currentTarget:{value:'3'}}));
  await renderAct(async()=>slider().props.onKeyUp());
  assert.deepEqual(calls.filter(c=>c.name==='conversation.configure').map(c=>c.args.selection),[{...selection,effort:'xhigh'}]);
 }finally{await renderAct(async()=>root?.unmount())}
});
