// Finite U07 production-component checks. Every action terminates in an inert,
// explicit producer; no candidate code, configuration, device or provider runs.
import test from 'node:test';
import {settingsSections} from '../src/settings-navigation.js';
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

const server=await createServer({configFile:false,cacheDir:'.vite-u07-unit',server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {RoutingSettings}=await server.ssrLoadModule('/src/routing-settings.jsx');
const {BundleSettings,ModuleSettings}=await server.ssrLoadModule('/src/bundles.jsx');
const {BundleDefaults,BundleControl}=await server.ssrLoadModule('/src/bundle-controls.jsx');
const {RegistrySettings,ConfigurationDiagnostics}=await server.ssrLoadModule('/src/registry.jsx');
const {ConfigurationBoundary}=await server.ssrLoadModule('/src/configuration-scope.jsx');
const {ModelCapacitySettings}=await server.ssrLoadModule('/src/model-capacity-settings.jsx');
const {WorkerRetentionSettings}=await server.ssrLoadModule('/src/worker-retention.jsx');
const {AdvancedSettings}=await server.ssrLoadModule('/src/settings-everyday.jsx');
const {MaintenanceSettings}=await server.ssrLoadModule('/src/maintenance.jsx');
const {SettingsPageContext}=await server.ssrLoadModule('/src/settings-ui.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const storage=new Map();
globalThis.sessionStorage={getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
const cases=[];let currentCase;
function finite(id,options,expected,run){test(id,async()=>{storage.clear();const row={id,options,expected,tier:'production component / inert producer',calls:[],refused:[]};currentCase=row;try{row.observed=await run();if(id!=='U07.fixture.refusal')assert.deepEqual(row.refused,[],'No unlisted effects');row.result='PASS'}catch(error){row.result='FAIL';row.observed=error.stack;throw error}finally{cases.push(row);currentCase=null}})}
test.after(async()=>{await server.close();if(process.env.U07_REPORT)await writeFile(process.env.U07_REPORT,JSON.stringify({kind:'FINITE_INERT_NOT_ACTUAL_HOST',cases},null,2))});
const text=root=>JSON.stringify(root.toJSON());
const button=(root,label)=>root.root.findAllByType('button').find(n=>n.children.filter(c=>typeof c==='string').join('')===label);
const field=(root,id)=>root.root.findAll(n=>typeof n.type==='string'&&n.props.id===id)[0];
const action=(root,name)=>root.root.findAll(n=>n.type==='button'&&n.props['data-action']===name)[0];
const click=node=>{assert.ok(node,'control exists');assert.ok(!node.props.disabled,'control enabled');return act(async()=>node.props.onClick())};
const change=(node,value)=>act(async()=>node.props.onChange({target:{value}}));
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no});return {promise,resolve,reject}};
function producer(handlers={}){
 const calls=currentCase?.calls||[],refused=currentCase?.refused||[];
 const route=(name,args={},meta={})=>{
  const call=structuredClone({name,args,meta});calls.push(call);
  if(name==='view.update')return Promise.resolve({accepted:true});
  if(!Object.hasOwn(handlers,name)){refused.push(call);throw Error('U07 refuses unlisted effect: '+name)}
  return Promise.resolve(typeof handlers[name]==='function'?handlers[name](args,meta):handlers[name]);
 };
 return {calls,refused,route};
}
const ok={accepted:true};
async function mount(Component,props,run){
 let root;try{await act(async()=>{root=create(React.createElement(Component,props))});return await run(root,async next=>act(async()=>root.update(React.createElement(Component,next))))}finally{if(root)await act(async()=>root.unmount())}
}
const matrix={name:'captured',roles:{general:{description:'Everyday work',candidates:[{provider:'account-a',model:'exact-model',config:{temperature:0.2}},{provider:'provider-family',model:'fast-*'}]},fast:{candidates:[{provider:'account-a',model:'fast-model'}]}}};
const routing=(patch={})=>({view:{routingEditor:{name:'captured',profileKey:'captured',matrix:structuredClone(matrix),role:'general',scope:'global',...patch}},setup:{providers:[{id:'account-a',module:'provider-family'}],matrices:[{name:'captured'}],active:'captured',roles:['general','fast','coding']}});
const routeProducer=(extra={})=>producer({'providers.list':ok,'routing.list':ok,...extra});
const draftOf=p=>p.calls.filter(c=>c.name==='view.update').at(-1).args.patch.routingEditor;

finite('U07.routing.roles', ['required general/fast','custom role','duplicate','remove'], 'required roles protected; custom add/remove local only',async()=>{
 const p=routeProducer();return mount(RoutingSettings,{state:routing(),act:p.route},async root=>{
  assert.equal(root.root.findByProps({'aria-label':'Remove role general'}).props.disabled,true);
  await change(root.root.findByProps({'aria-label':'New routing role'}),' coding ');
  await click(button(root,'Add role'));assert.equal(draftOf(p).role,'coding');
  assert.deepEqual(draftOf(p).matrix.roles.coding.candidates,[{provider:'',model:''}]);
  await change(root.root.findByProps({'aria-label':'New routing role'}),'coding');
  assert.equal(button(root,'Add role').props.disabled,true);
  await click(root.root.findByProps({'aria-label':'Remove role coding'}));
  assert.equal(draftOf(p).matrix.roles.coding,undefined);
  assert.equal(p.calls.some(c=>c.name==='routing.save'),false);return 'custom role added/duplicate refused/removed; no save';
 });
});
finite('U07.routing.candidate-json',['pattern','nested config','missing model','array','malformed'], 'exact candidate object preserved; bad JSON stays editable and never saves',async()=>{
 const p=routeProducer();return mount(RoutingSettings,{state:routing({candidateRaw:true,candidateText:'{}'}),act:p.route},async root=>{
  for(const value of ['{bad','[]','{"provider":"only"}']){
   await change(field(root,'routing-choice-json'),value);await click(button(root,'Apply choice configuration'));
   assert.ok(root.root.findAllByProps({role:'alert'}).length);assert.equal(field(root,'routing-choice-json').props.value,value);
  }
  const candidate={provider:'family-*',model:'custom-*',config:{enabled:false,nested:[1,2],temperature:0}};
  await change(field(root,'routing-choice-json'),JSON.stringify(candidate));await click(button(root,'Apply choice configuration'));
  assert.deepEqual(draftOf(p).matrix.roles.general.candidates[0],candidate);
  assert.equal(p.calls.some(c=>c.name==='routing.save'),false);return {candidate,saveCalls:0};
 });
});
finite('U07.routing.order',['reverse','local apply','cancel','stale candidates'], 'order draft cannot silently reorder changed candidates',async()=>{
 const p=routeProducer();let state=routing();
 return mount(RoutingSettings,{state,act:p.route},async(root,update)=>{
  await click(button(root,'Preference order'));await change(root.root.findByProps({'aria-label':'Position of exact-model'}),'1');
  await click(button(root,'Save order'));assert.equal(draftOf(p).matrix.roles.general.candidates[0].model,'fast-*');
  assert.equal(p.calls.some(c=>c.name==='routing.save'),false);
  await click(button(root,'Preference order'));await click(button(root,'Cancel'));assert.equal(draftOf(p).order,null);
  await click(button(root,'Preference order'));
  state=routing({...draftOf(p),matrix:{...matrix,roles:{...matrix.roles,general:{candidates:[...matrix.roles.general.candidates,{provider:'new',model:'new'}]}}}});
  await update({state,act:p.route});
  assert.match(text(root),/changed|review|updated/i);
  assert.equal(root.root.findAllByProps({'aria-label':'Position of new'}).length,1);
  return 'reverse local draft, cancel, changed order refreshed; no routing.save';
 });
});
finite('U07.routing.profile-json',['missing roles','array roles','valid profile','exact save scope'], 'invalid profile JSON stays local; valid save uses exact reviewed matrix',async()=>{
 const p=routeProducer({'routing.save':ok});return mount(RoutingSettings,{state:routing({raw:true}),act:p.route},async root=>{
  for(const value of ['{}','{"roles":[]}']){
   await change(field(root,'routing-profile-json'),value);await click(button(root,'Update draft from JSON'));assert.match(text(root),/needs a roles object/);
  }
  const custom={...matrix,metadata:{retained:true}};
  await change(field(root,'routing-profile-json'),JSON.stringify(custom));await click(button(root,'Update draft from JSON'));
  await click(action(root,'routing.save'));
  assert.deepEqual(p.calls.find(c=>c.name==='routing.save').args,{name:'captured',matrix:custom,scope:'global',activate:true});return 'exact global inert save; metadata retained';
 });
});
finite('U07.routing.empty-error',['empty profiles','catalog error','show retry'], 'empty editor does not auto-save; explicit show failure offers retry',async()=>{
 const p=routeProducer({'routing.show':()=>{throw Error('Synthetic profile unavailable')}});
 return mount(RoutingSettings,{state:{view:{},setup:{matrices:[],providers:[],routingCatalogError:'Synthetic catalog failed'}},act:p.route},async(root,update)=>{
  assert.equal(action(root,'routing.save'),undefined);assert.match(text(root),/Synthetic catalog failed/);
  await update({state:{view:{routingEditor:{requested:'broken'}},setup:{}},act:p.route});
  // Shared request is restored after mount; explicit retry is driven by saved action error.
  await update({state:{view:{routingEditor:{requested:'broken'}},setup:{},actionStatus:{'routing.show':{phase:'error',error:'Synthetic profile unavailable'}}},act:p.route});
  await click(button(root,'Retry opening profile'));assert.match(text(root),/Synthetic profile unavailable/);
  assert.equal(p.calls.filter(c=>c.name==='routing.show').length,1);return 'empty/no save; one explicit retry and visible error';
 });
});
finite('U07.fixture.refusal',['unlisted install/provider/runtime'], 'unlisted actions are refused, not accepted by a wildcard',async()=>{
 const p=producer();for(const name of ['provider.probe','runtime.control','bundle.install'])assert.throws(()=>p.route(name),/refuses unlisted/);
 assert.equal(p.refused.length,3);return p.refused.map(c=>c.name);
});
const uri='git+https://example.invalid/finite@exact#subdirectory=bundle.md';
finite('U07.bundles.discovery',['behavior','standalone','review id','blank alias','pending error'], 'exact reviewed URI/role/alias submitted only to inert add',async()=>{
 const p=producer({'bundles.list':ok,'bundle.discover':ok,'bundles.add':ok});
 let state={view:{settingsExpanded:['add-bundles'],bundleManager:{source:' '+uri+' '}},bundles:[],bundleDiscovery:{candidates:[{uri,name:'finite',kind:'standalone',reviewId:'review-exact'}]}};
 return mount(BundleSettings,{state,act:p.route},async(root,update)=>{
  await click(action(root,'bundle.discover'));assert.deepEqual(p.calls.find(c=>c.name==='bundle.discover').args,{url:uri});
  await act(async()=>root.root.findByProps({type:'radio'}).props.onChange());
  assert.equal(field(root,'bundle-add-role').props.value,'standalone');
  await change(field(root,'bundle-alias'),'');assert.equal(action(root,'bundles.add').props.disabled,true);
  await change(field(root,'bundle-add-role'),'behavior');await click(action(root,'bundles.add'));
  assert.deepEqual(p.calls.find(c=>c.name==='bundles.add').args,{uri,reviewId:'review-exact',name:undefined,role:'behavior'});
  state={...state,management:{error:'Synthetic revision conflict'},actionStatus:{'bundles.add':{phase:'working'}}};
  await update({state,act:p.route});assert.equal(action(root,'bundles.add').props.disabled,true);assert.match(text(root),/Synthetic revision conflict/);
  return 'exact browse/add args; standalone blank prevented; pending blocks add';
 });
});
finite('U07.bundles.order',['enabled capabilities','disabled','standalone','conflict'], 'only composition members ordered with expectedIds; conflict remains visible',async()=>{
 const entries=[{id:'a',name:'First',role:'behavior'},{id:'b',name:'Second',role:'behavior'},{id:'off',enabled:false},{id:'alias',role:'standalone'}];
 const p=producer({'bundles.list':ok,'bundles.reorder':ok});
 let state={view:{settingsExpanded:['app-bundles']},bundles:entries};
 return mount(BundleSettings,{state,act:p.route},async(root,update)=>{
  await click(button(root,'Composition order'));assert.equal(root.root.findAllByType('select').length,2);
  await change(root.root.findByProps({'aria-label':'Position of First'}),'1');
  await click(button(root,'Save order'));assert.deepEqual(p.calls.find(c=>c.name==='bundles.reorder').args,{ids:['b','a'],expectedIds:['a','b']});
  state={...state,actionStatus:{'bundles.reorder':{phase:'error',error:'Synthetic composition changed'}}};
  await update({state,act:p.route});assert.match(text(root),/Synthetic composition changed/);
  return 'disabled and alias excluded; expectedIds preserved; conflict shown';
 });
});
for(const scope of ['app','shared'])finite('U07.defaults.'+scope,[scope,'custom URI','inherit','refusal'], 'save has explicit scope; refused inheritance does not erase custom draft',async()=>{
 const p=producer({'bundles.list':ok,'bundle.default':{accepted:false,error:'Synthetic save refused'}});
 const state={view:{bundleDefaultsDraft:{scope,bundle:uri},bundleSources:['default-bundle']},bundleDefaults:{app:'base',shared:'shared'},registeredBundles:[]};
 return mount(BundleDefaults,{state,act:p.route},async root=>{
  await click(button(root,'Save custom source'));assert.deepEqual(p.calls.at(-1).args,{scope,bundle:uri});
  await click(button(root,'Use inherited default'));assert.deepEqual(p.calls.at(-1).args,{scope,bundle:null});
  assert.equal(field(root,'default-bundle-source').props.value,uri);assert.match(text(root),/Synthetic save refused/);return {scope,customRetained:true};
 });
});
finite('U07.bundles.no-choices',['successful empty catalog'], 'no choices differs from loading/error and does not start a chat',async()=>{
 const p=producer({'bundles.list':ok});
 return mount(BundleControl,{compact:true,state:{view:{composerBundle:{open:true,sessionId:null}},registeredBundles:[],actionStatus:{'bundles.list':{phase:'ready'}}},act:p.route},async root=>{
  assert.match(text(root),/No bundle choices/);assert.match(text(root),/No registered bundle choices/);
  assert.deepEqual(p.calls.map(c=>c.name),['bundles.list']);return 'empty catalog shown; no create/configure';
 });
});
const families=['tools','hooks','providers','orchestrator','context'];
for(const section of families)finite('U07.registry.family.'+section,[section,'disabled','nested JSON','source','validate'], 'exact module family, configuration, disabled intent and validation opt-in retained',async()=>{
 const config={flag:false,number:0,text:'finite',nested:{items:[1,2]}};
 const p=producer({'modules.list':ok,'modules.diagnostics':ok,'modules.save':ok,'modules.validate':ok});
 const state={view:{settingsExpanded:['registries'],registryDraft:{section,id:'finite-id',module:'module-finite',source:uri,config:JSON.stringify(config),enabled:false}},registry:{}};
 return mount(RegistrySettings,{state,act:p.route},async root=>{
  assert.deepEqual(field(root,'registry-section').findAllByType('option').map(n=>n.props.value),families);
  await click(action(root,'modules.save'));
  assert.deepEqual(p.calls.find(c=>c.name==='modules.save').args,{section,module:'module-finite',id:'finite-id',source:uri,config,enabled:false,scope:'global'});
  await click(action(root,'modules.validate'));assert.deepEqual(p.calls.at(-1).args,{section,id:'finite-id',scope:'global',behavioral:false});
  await act(async()=>root.root.findAllByProps({type:'checkbox'}).find(n=>n.parent.children.includes('Also run module behavior tests')).props.onChange({target:{checked:true}}));
  await click(action(root,'modules.validate'));assert.equal(p.calls.at(-1).args.behavioral,true);
  assert.match(text(root),/Behavior tests run the module/);return {section,config,enabled:false,validation:'inert only; no code executed'};
 });
});
for(const kind of ['module','bundle'])finite('U07.registry.source.'+kind,[kind,'trimmed fields','validation result identity','invalid JSON'], 'source contract is explicit; unrelated result hidden; malformed module JSON prevents save',async()=>{
 const p=producer({'sources.list':ok,'modules.diagnostics':ok,'sources.validate':ok,'sources.save':ok,'modules.list':ok});
 let state={view:{settingsExpanded:['registries'],registryDraft:{tab:'sources',sourceKind:kind,sourceName:' finite ',sourceUri:' '+uri+' ',sourceSection:'hooks'}},registry:{sourceValidation:{kind,name:'finite',submittedSource:uri,scope:'global',section:'hooks',passed:false,checks:[]}}};
 return mount(RegistrySettings,{state,act:p.route},async(root,update)=>{
  if(kind==='module'){await click(action(root,'sources.validate'));assert.deepEqual(p.calls.at(-1).args,{kind,name:'finite',source:uri,scope:'global',section:'hooks'});assert.match(text(root),/saved source unchanged/)}
  else assert.equal(action(root,'sources.validate'),undefined);
  await click(action(root,'sources.save'));assert.deepEqual(p.calls.at(-1).args,{kind,name:'finite',source:uri,scope:'global',...(kind==='module'?{section:'hooks',validate:true}:{})});
  state={...state,registry:{sourceValidation:{...state.registry.sourceValidation,submittedSource:'different'}}};
  await update({state,act:p.route});assert.doesNotMatch(text(root),/saved source unchanged/);
  state={view:{settingsExpanded:['registries'],registryDraft:{tab:'modules',module:'finite',id:'finite',config:'{}'}},registry:{}};
  await update({state,act:p.route});await change(field(root,'registry-config'),'{bad');
  assert.equal(action(root,'modules.save').props.disabled,true);assert.equal(field(root,'registry-config').props.value,'{bad');return kind+' exact inert source arguments; mismatched result not attributed';
 });
});
for(const scope of ['local','project'])finite('U07.registry.scope.'+scope,[scope,'explicit workspace owner','no selected chat'], 'configuration boundary binds exact target and scope, not selected chat',async()=>{
 const target={kind:'workspace',workspaceId:'finite-workspace',path:'/finite'};
 const p=producer({'modules.list':ok,'modules.diagnostics':ok,'modules.save':ok});
 const state={selectedSessionId:'unrelated-chat',view:{settingsExpanded:['registries'],configurationDrafts:{'workspace:finite-workspace':{registryDraft:{scope,module:'finite',id:'finite'}}}},registry:{configurationTarget:target}};
 return mount(ConfigurationBoundary,{state,act:p.route,target,children:props=>React.createElement(RegistrySettings,props)},async root=>{
  await click(action(root,'modules.save'));
  assert.deepEqual(p.calls.at(-1).args,{section:'tools',module:'finite',id:'finite',config:{},enabled:true,scope,configurationTarget:target});
  assert.equal(p.calls.some(c=>'sessionId'in c.args),false);return {scope,target,selectedChatUsed:false};
 });
});
finite('U07.registry.retained-off',['current row','foreign scope','confirmation','revision'], 'only reviewed retained Off row reconciles with exact revision; other restrictions retained',async()=>{
 const row={id:'finite',module:'tool-finite',sourceScope:'global',revision:'rev1',sourceKey:'tools.finite',state:'disabled',canReconcile:true,message:'Retained Off'};
 const p=producer({'modules.diagnostics':ok,'modules.reconcile':ok});
 return mount(ConfigurationDiagnostics,{state:{registry:{diagnostics:{scope:'global',items:[row]}}},scope:'global',act:p.route},async(root,update)=>{
  assert.equal(button(root,'Use composed policy for new chats').props.disabled,true);
  await act(async()=>root.root.findByType('input').props.onChange({target:{checked:true}}));
  await click(button(root,'Use composed policy for new chats'));assert.deepEqual(p.calls.at(-1).args,{id:'finite',scope:'global',expectedRevision:'rev1',resolution:'inherit',confirm:true});
  assert.equal(button(root,'Use composed policy for new chats').props.disabled,true);
  await update({state:{registry:{diagnostics:{scope:'project',items:[row]}}},scope:'global',act:p.route});
  assert.equal(button(root,'Use composed policy for new chats'),undefined);assert.match(text(root),/Loading configuration diagnostics/);
  return 'exact one-row reconciliation only; foreign diagnostic hidden (multirow parent fix excluded)';
 });
});
finite('U07.modules.types',['5 module families','boolean','number','text','structured','secret','required'], 'typed edits retain nested config and secret; required module cannot be disabled; apply only inert whenIdle',async()=>{
 const plan={providers:[{module:'provider-finite',config:{api_key:'${ENV_ONLY}'}}],tools:[{module:'tool-finite',source:uri,config:{flag:true,count:3,label:'old',nested:{keep:1},list:[1],nil:null}}],hooks:[{module:'hook-finite'}],session:{orchestrator:'loop-finite',context:'context-finite'}};
 const p=producer({'configuration.apply':ok});const session={id:'finite-chat',title:'Finite',status:'working',configuration:{plan}};
 return mount(ModuleSettings,{state:{view:{}},session,act:p.route},async root=>{
  assert.equal(root.root.findAllByProps({'data-collection-id':'session:orchestrator'})[0].findByType('input').props.disabled,true);
  assert.equal(root.root.findAllByProps({'data-collection-id':'session:context'})[0].findByType('input').props.disabled,true);
  await click(root.root.findByProps({'data-collection-id':'tools:0'}).findByType('button'));assert.match(text(root),/Structured value/);assert.match(text(root),/2?1 items/);
  await change(field(root,'module-field-flag'),'false');await change(field(root,'module-field-count'),'0');await change(field(root,'module-field-label'),'new');
  await click(action(root,'configuration.apply'));const args=p.calls.at(-1).args;
  const expected=structuredClone(plan);expected.tools[0].config={flag:false,count:0,label:'new',nested:{keep:1},list:[1],nil:null};
  assert.deepEqual(args,{id:'finite-chat',config:expected,whenIdle:true});
  assert.equal(p.calls.some(c=>c.name==='configuration.inspect'),false);return 'five families; typed changes preserve unrelated/secret data; queued inert apply only';
 });
});
finite('U07.modules.json',['invalid full plan','revert','no selection','explicit load'], 'invalid full JSON disables apply and preserves editor; no conversation means no inspection',async()=>{
 const p=producer({'configuration.inspect':ok});let session=null;
 return mount(ModuleSettings,{state:{view:{}},session,act:p.route},async(root,update)=>{
  assert.match(text(root),/Start or select/);assert.equal(p.calls.length,0);
  session={id:'finite-chat',title:'Finite',configuration:{plan:{tools:[]}}};
  await update({state:{view:{}},session,act:p.route});await click(action(root,'configuration.inspect'));
  assert.deepEqual(p.calls.at(-1).args,{id:'finite-chat'});
  await click(button(root,'Edit full configuration JSON'));await change(field(root,'full-module-plan'),'[]');
  assert.match(text(root),/must be a JSON object/);assert.equal(action(root,'configuration.apply').props.disabled,true);
  await click(button(root,'Revert draft'));assert.equal(field(root,'full-module-plan').props.value,JSON.stringify({tools:[]},null,2));
  return 'invalid/revert explicit; no implicit inspection';
 });
});
for(const value of ['','-1','1.5','9007199254740992'])finite('U07.capacity.invalid.'+(value||'empty'),[value], 'invalid nonnegative safe-integer draft cannot save',async()=>{
 const p=producer({'modelCapacity.read':{accepted:true,result:{revision:1,maxWaitingCalls:10,waitTimeoutSeconds:30}}});
 return mount(ModelCapacitySettings,{act:p.route},async root=>{
  await change(field(root,'model-capacity-max-waiting'),value);assert.equal(button(root,'Save model-capacity settings').props.disabled,true);
  assert.equal(p.calls.length,1);return {draft:value,saves:0};
 });
});
finite('U07.capacity.zero-late',['zero count/time','late reload','private edits'], 'zero means unlimited; late read cannot overwrite newer draft',async()=>{
 const late=deferred();let reads=0;
 const p=producer({'modelCapacity.read':()=>++reads===1?{accepted:true,result:{revision:1,maxWaitingCalls:10,waitTimeoutSeconds:30}}:late.promise});
 return mount(ModelCapacitySettings,{act:p.route},async root=>{
  await click(button(root,'Use unlimited waiting'));assert.equal(field(root,'model-capacity-timeout').props.value,0);
  assert.equal(button(root,'Save model-capacity settings').props.disabled,false);
  await act(async()=>{button(root,'Reload saved settings').props.onClick()});
  // The read is deliberately unresolved; update through the existing field
  // while pending, as can happen with a queued browser input.
  await change(field(root,'model-capacity-max-waiting'),'7');
  await act(async()=>late.resolve({accepted:true,result:{revision:2,maxWaitingCalls:99,waitTimeoutSeconds:99}}));
  assert.equal(field(root,'model-capacity-max-waiting').props.value,7);
  assert.equal(button(root,'Save model-capacity settings').props.disabled,true);assert.match(text(root),/Settings changed elsewhere/);
  return 'zero draft local only; revision-2 read retained draft 7 and blocked stale save';
 });
});
finite('U07.retention.absent',['absent policy'], 'absent policy renders no controls and sends nothing',async()=>{
 const p=producer();return mount(WorkerRetentionSettings,{state:{},act:p.route},async root=>{assert.equal(root.toJSON(),null);assert.deepEqual(p.calls,[]);return 'no policy / no controls / no effects'});
});
finite('U07.retention.zero-pending',['zero count','fractional hours','queued updates','failure','help'], 'updates serialize while pending; zero semantics and protected work help remain explicit',async()=>{
 const first=deferred();let writes=0;
 const p=producer({'runtime.retention.update':()=>++writes===1?first.promise:{accepted:false,error:'Synthetic readiness refusal'}});
 return mount(WorkerRetentionSettings,{state:{runtime:{retention:{max_warm_workers:32,idle_timeout_hours:12}}},act:p.route},async root=>{
  const blur=(id,value,valid=true)=>act(async()=>field(root,id).props.onBlur({target:{value,checkValidity:()=>valid}}));
  await blur('warm-worker-count','',true);await blur('warm-worker-count','-1',false);assert.equal(p.calls.length,0);
  await blur('warm-worker-count','0');await blur('warm-worker-hours','0.5');assert.equal(p.calls.length,1);
  assert.match(text(root),/Saving readiness/);assert.match(text(root),/pending interactions stay protected/);assert.match(text(root),/without starting new work/);
  await act(async()=>{first.resolve(ok);await new Promise(resolve=>setImmediate(resolve))});
  assert.deepEqual(p.calls.map(c=>c.args),[{patch:{max_warm_workers:0}},{patch:{idle_timeout_hours:0.5}}]);
  assert.match(text(root),/Synthetic readiness refusal/);return 'exact two serialized inert patches; blank/invalid none; refusal visible';
 });
});

finite('U07.routing.choices',['missing connection','empty role','add/remove choices','custom name'], 'missing named connection remains editable; empty candidate blocks save; exact draft choice can be removed',async()=>{
 const p=routeProducer();return mount(RoutingSettings,{state:routing(),act:p.route},async root=>{
  await change(root.root.findByProps({'aria-label':'general provider 1'}),'not-in-catalog');
  assert.equal(draftOf(p).matrix.roles.general.candidates[0].provider,'not-in-catalog');
  await change(field(root,'routing-name'),' private custom ');
  await click(button(root,'Add another model choice'));assert.equal(action(root,'routing.save').props.disabled,true);
  assert.equal(draftOf(p).matrix.roles.general.candidates.length,3);
  await click(root.root.findByProps({'aria-label':'Remove general candidate 3'}));
  assert.equal(draftOf(p).matrix.roles.general.candidates.length,2);
  assert.equal(action(root,'routing.save').props.disabled,false);
  await click(root.root.findByProps({'data-collection-id':'0'}).findByType('button'));
  await click(root.root.findByProps({'aria-label':'Remove general candidate 1'}));
  await click(root.root.findByProps({'aria-label':'Remove general candidate 1'}));
  assert.equal(action(root,'routing.save').props.disabled,true);
  assert.equal(p.calls.some(c=>c.name==='routing.save'),false);
  return 'unknown connection and custom name kept locally; blank/no choices prevent save';
 });
});
finite('U07.routing.profile-late',['switch profile','stale response','new profile','use explicit scope'], 'stale shown matrix cannot replace selected profile; new profile retains cached private draft',async()=>{
 const p=routeProducer({'routing.show':ok,'routing.use':ok});let state=routing();
 state.setup.matrices.push({name:'other'});
 return mount(RoutingSettings,{state,act:p.route},async(root,update)=>{
  await change(field(root,'routing-profile'),'other');
  assert.deepEqual(p.calls.find(c=>c.name==='routing.show').args,{name:'other'});
  state={...state,setup:{...state.setup,matrix:{name:'stale',roles:{}}}};
  await update({state,act:p.route});assert.match(text(root),/Opening other/);
  state={...state,setup:{...state.setup,matrix:{...matrix,name:'other'}}};
  await update({state,act:p.route});assert.equal(field(root,'routing-name').props.value,'other');
  await click(action(root,'routing.use'));assert.deepEqual(p.calls.at(-1).args,{name:'other',scope:'global'});
  await click(button(root,'New profile'));assert.equal(draftOf(p).matrix.name,'my-routing');
  assert.ok(draftOf(p).profiles.other);return 'stale matrix ignored; selected profile opened and used inertly; new draft caches other';
 });
});
finite('U07.bundles.empty-toggle-error',['empty','discovery failure','toggle rejected','remove','refresh'], 'empty/error and failed toggle are visible without inventing composition acceptance',async()=>{
 const p=producer({'bundles.list':ok,'bundles.toggle':()=>{throw Error('Synthetic toggle refusal')},'bundles.remove':ok});
 let state={view:{settingsExpanded:['add-bundles','app-bundles']},bundles:[],management:{error:'Synthetic discovery failure'}};
 return mount(BundleSettings,{state,act:p.route},async(root,update)=>{
  assert.match(text(root),/Synthetic discovery failure/);assert.equal(action(root,'bundles.add'),undefined);
  state={...state,view:{settingsExpanded:['app-bundles']}};
  await update({state,act:p.route});assert.match(text(root),/no additional bundles/);
  state={...state,bundles:[{id:'finite',name:'Finite',enabled:true,uri,role:'behavior'}]};
  await update({state,act:p.route});
  await act(async()=>root.root.findByProps({'aria-label':'Enable Finite'}).props.onChange({target:{checked:false}}));
  assert.equal(root.root.findByProps({'aria-label':'Enable Finite'}).props.checked,true);
  assert.deepEqual(p.calls.find(c=>c.name==='bundles.toggle').args,{id:'finite',enabled:false});
  await click(action(root,'bundles.remove'));assert.deepEqual(p.calls.at(-1).args,{id:'finite'});
  await click(root.root.findByProps({'aria-label':'Refresh app bundles'}));assert.equal(p.calls.at(-1).name,'bundles.list');
  return 'empty discovery has no add; explicit toggle refusal rolls back check; exact inert remove/refresh';
 });
});
finite('U07.registry.validation-results',['core fail','behavior pass/fail/skip','fold','unrelated result'], 'synthetic failed validation stays failed and folds detailed results; other module result not attributed',async()=>{
 const p=producer({'modules.list':ok,'modules.diagnostics':ok});
 let state={view:{settingsExpanded:['registries'],registryDraft:{module:'finite',id:'finite'}},registry:{validation:{id:'finite',passed:false,checks:[{name:'core contract',passed:false,message:'Synthetic missing method'}],behavioral:{passed:false,tests:[{name:'passes',status:'passed'},{name:'fails',status:'failed'},{name:'skips',status:'skipped'}]}}},actionStatus:{'modules.validate':{phase:'ready',target:{id:'finite'}}}};
 return mount(RegistrySettings,{state,act:p.route},async(root,update)=>{
  assert.match(text(root),/Module validation failed/);assert.match(text(root),/Synthetic missing method/);
  assert.doesNotMatch(text(root),/"fails"/);
  await click(root.root.findAllByType('button').find(n=>n.props['aria-expanded']===false&&n.children.some(c=>typeof c==='string'&&c.includes('Behavior tests'))));
  assert.match(text(root),/"fails"/);assert.match(text(root),/"skips"/);
  state={...state,registry:{validation:{...state.registry.validation,id:'other'}}};
  await update({state,act:p.route});assert.doesNotMatch(text(root),/Synthetic missing method/);
  return 'scripted fail + fold includes pass/fail/skip; other-id details hidden';
 });
});
finite('U07.registry.reconcile-revision',['revision changes','unknown intent','no reconcile'], 'single-row confirmation invalidated by revision; unknown intent has no removal control',async()=>{
 const p=producer({'modules.diagnostics':ok});const row={id:'finite',module:'finite',sourceScope:'global',revision:'one',canReconcile:true,state:'disabled'};
 let state={registry:{diagnostics:{scope:'global',items:[row]}}};
 return mount(ConfigurationDiagnostics,{state,scope:'global',act:p.route},async(root,update)=>{
  await act(async()=>root.root.findByType('input').props.onChange({target:{checked:true}}));
  state={registry:{diagnostics:{scope:'global',items:[{...row,revision:'two'}]}}};
  await update({state,scope:'global',act:p.route});assert.equal(button(root,'Use composed policy for new chats').props.disabled,true);
  state={registry:{diagnostics:{scope:'global',items:[{...row,state:'unknown',canReconcile:false}]}}};
  await update({state,scope:'global',act:p.route});assert.equal(root.root.findAllByType('input').length,0);
  assert.match(text(root),/unknown intent and pins are not changed/);assert.equal(p.calls.some(c=>c.name==='modules.reconcile'),false);
  return 'new revision resets consent; unknown intent cannot reconcile; parent multirow signature fix excluded';
 });
});
finite('U07.capacity.departed-read',['pending read','unmount','late result'], 'departed read settles without writes or recreating the component',async()=>{
 const late=deferred(),p=producer({'modelCapacity.read':()=>late.promise});let root;
 await act(async()=>{root=create(React.createElement(ModelCapacitySettings,{act:p.route}))});
 assert.equal(root.root.findByType('fieldset').props.disabled,true);
 await act(async()=>root.unmount());
 await act(async()=>late.resolve({accepted:true,result:{revision:9,maxWaitingCalls:1,waitTimeoutSeconds:1}}));
 assert.deepEqual(p.calls.map(c=>c.name),['modelCapacity.read']);assert.equal(storage.size,0);
 return 'late response settled after unmount; only one read, no save or storage marker';
});
finite('U07.help.advanced-automation',['missing/present extension','groups','CLI help-only','headless limitation'], 'advanced links navigate only; CLI examples are text, not executed commands',async()=>{
 const destinations=[];let sections=settingsSections;
 await mount(AdvancedSettings,{state:{},sections,navigate:page=>destinations.push(page)},async(root,update)=>{
  assert.doesNotMatch(text(root),/Extension settings/);
  for(const name of ['routing','app-bundles','add-bundles','defaults','registries','model-capacity','ready-conversations','automation']){
   await click(root.root.findAll(n=>n.type==='button'&&n.props['data-settings-destination']===name)[0]);
  }
  sections=[...settingsSections,{pages:[['shell:finite','Finite extension']]}];
  await update({state:{},sections,navigate:page=>destinations.push(page)});
  assert.match(text(root),/Extension settings/);await click(root.root.findAll(n=>n.type==='button'&&n.props['data-settings-destination']==='shell:finite')[0]);
 });
 assert.deepEqual(destinations,['routing','app-bundles','add-bundles','defaults','registries','model-capacity','ready-conversations','automation','shell:finite']);
 const p=producer();
 await mount(SettingsPageContext.Provider,{value:'automation',children:React.createElement(MaintenanceSettings,{state:{view:{}},act:p.route})},async root=>{
  for(const phrase of ['amplifier-unified run','amplifier-unified continue','json-trace','--bundle','--provider / --model','Headless runs cannot answer an interactive approval prompt'])assert.ok(text(root).includes(phrase),phrase);
  assert.equal(root.root.findAllByType('button').length,0);assert.deepEqual(p.calls,[]);
 });
 return {destinations,CLIExecutions:0};
});
