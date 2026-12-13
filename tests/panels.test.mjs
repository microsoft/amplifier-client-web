import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const [{ProviderSettings,RoutingSettings},{RuntimeSettings},{TurnTimeline,WorkTimeline},{RegistrySettings},{MaintenanceSettings}]=await Promise.all(['setup.jsx','runtime-settings.jsx','timeline.jsx','registry.jsx','maintenance.jsx'].map(file=>server.ssrLoadModule('/src/'+file)));
const {UpdateSettings}=await server.ssrLoadModule('/src/updates.jsx');
const {ConversationDetails}=await server.ssrLoadModule('/src/conversation-controls.jsx');
const {DiagnosticsSettings}=await server.ssrLoadModule('/src/diagnostics.jsx');
const act=()=>{};
test.after(()=>server.close());
test('setup panels render redacted provider configuration and valid required routing roles',()=>{
 const state={view:{providerEditor:{module:'provider-openai',credentialMode:'private'},routingEditor:{matrix:{roles:{general:{description:'General',candidates:[{provider:'openai',model:'model'}]},fast:{description:'Fast',candidates:[{provider:'openai',model:'model'}]}}}}},setup:{providers:[{id:'openai',module:'provider-openai',config:{api_key:'[REDACTED]'},credentialsConfigured:true}],matrices:[]}};
 const provider=renderToStaticMarkup(React.createElement(ProviderSettings,{state,session:{id:'s',status:'ready'},act}));
 assert.match(provider,/credentials ready/);assert.match(provider,/type="password"/);assert.match(provider,/data-action="providers.save"/);
 const routing=renderToStaticMarkup(React.createElement(RoutingSettings,{state,act}));
 assert.match(routing,/general description/);assert.match(routing,/data-collection-id="fast"/);assert.match(routing,/routing.save/);
});
test('runtime controls expose only bundle-supported goal actions',()=>{
 const state={view:{runtimeDraft:{tab:'direction'}},runtimeControl:{s:{'catalog.inspect':{capabilities:{goals:false,modes:false}}}}};
 const html=renderToStaticMarkup(React.createElement(RuntimeSettings,{state,session:{id:'s',status:'ready'},act}));
 assert.match(html,/does not expose a goal controller/);assert.match(html,/disabled=""[^>]*data-action="runtime.control"/);
});
test('legacy summaries stay in explicit details, not substituted for original replies',()=>{
 const data={turns:[{id:'t',phase:'complete',aggregateUsage:{calls:1,inputTokens:100,outputTokens:20,costUsd:0,costType:'unavailable'}}],nodes:[{id:'tool',kind:'tool',turnId:'t',label:'delegate',phase:'complete'},{id:'child',parentId:'tool',kind:'worker',turnId:'t',label:'Research',summary:'**Result:** complete',phase:'complete'}]};
 const state={view:{executionExpanded:['turn:t','exchange:child:details']}};
 const html=renderToStaticMarkup(React.createElement(TurnTimeline,{data,turnId:'t',state,act}));
 assert.match(html,/Research/);assert.match(html,/<strong>Result:<\/strong>/);assert.doesNotMatch(html,/cost unavailable|usage pending/);assert.doesNotMatch(html,/\$0\.00/);
 assert.match(html,/Saved task summary/);assert.match(html,/not the original reply/);
});

for(const [phase,label] of [['stopped','Stopped'],['cancelled','Cancelled'],['interrupted','Interrupted']])test(`${phase} work headers describe their terminal outcome`,()=>{
 const data={turns:[{id:'t',phase,startedAt:1,endedAt:10},{id:'earlier',phase:'completed',startedAt:0,endedAt:1}],nodes:[
  {id:'model',kind:'llm',turnId:'t',phase:'completed',startedAt:1,endedAt:5}]};
 const state={view:{executionExpanded:['closed:turn:t','closed:work:earlier']}};
 const html=renderToStaticMarkup(React.createElement(TurnTimeline,{data,turnId:'t',state,act}));
 assert.match(html,new RegExp(label+' · 9s'));
 assert.match(html,new RegExp('data-view-label="'+label+' · 9s · expand work details"'));
 assert.doesNotMatch(html,/Completed work|Worked for|aria-label="Completed"/);
 const grouped=renderToStaticMarkup(React.createElement(WorkTimeline,{items:[{turnId:'earlier'},{turnId:'t'}],data,state,act}));
 assert.match(grouped,new RegExp(label+' · 10s'));
 assert.doesNotMatch(grouped,/Worked for|aria-label="Completed"/);
});

test('live work timers advance without changing single or grouped interface report labels',()=>{
 const originalNow=Date.now;
 try{
  const data={turns:[{id:'t',phase:'running',startedAt:1},{id:'earlier',phase:'completed',startedAt:0,endedAt:1}],nodes:[]};
  const state={view:{executionExpanded:['closed:turn:t','closed:work:earlier']}};
  for(const [Component,props] of [[TurnTimeline,{turnId:'t'}],[WorkTimeline,{items:[{turnId:'earlier'},{turnId:'t'}]}]]){
   const render=()=>renderToStaticMarkup(React.createElement(Component,{data,state,act,...props}));
   Date.now=()=>20000;const first=render();
   Date.now=()=>25000;const later=render();
   const report=html=>{const match=html.match(/data-view-label="([^"]+)"/);assert.ok(match,"Work control must have a stable interface-report label");return match[1]};
   const visible=html=>html.match(/class="a-execution-label">([^<]+)/)[1];
   assert.equal(report(first),'Working… · expand work details');
   assert.equal(report(later),report(first));
   assert.notEqual(visible(later),visible(first));
   data.turns[0]={...data.turns[0],phase:'interrupted',endedAt:25};
   assert.match(report(render()),/^Interrupted · /);
   data.turns[0]={id:'t',phase:'running',startedAt:1};
  }
 }finally{Date.now=originalNow}
});

test('rejected follow-up is not labeled submitted and running worker is not completed',()=>{
 const worker={id:'w',kind:'worker',turnId:'t',sessionId:'child',label:'Review',phase:'running',exchange:{id:'d',phase:'running',delegateRequest:'Review'}};
 const data={turns:[{id:'t',phase:'running'}],nodes:[worker,
  {id:'read',kind:'tool',turnId:'t',sessionId:'child',parentId:'w',phase:'completed'},
  {id:'followup',kind:'tool',turnId:'t',sessionId:'root',delegate:worker,phase:'error',exchange:{id:'followup',delegateRequest:'Continue',phase:'error'}}]};
 const html=renderToStaticMarkup(React.createElement(TurnTimeline,{data,turnId:'t',state:{view:{executionExpanded:['turn:t','delegate:t:w']}},act}));
 assert.match(html,/Follow-up error; delivery was not confirmed/);
 assert.doesNotMatch(html,/Submitted/);assert.match(html,/Delegate is working/);
 assert.match(html,/Stop worker/);
});

for(const phase of ['cancelled','stopped'])test(`persistent reports remain chronological and cannot hide worker ${phase}`,()=>{
 const worker={id:'w',kind:'worker',turnId:'t',sessionId:'child',label:'Review',phase,exchange:{id:'d',phase:'running',delegateRequest:'Review',delivery:'separate'}};
 const data={turns:[{id:'t',phase:'completed'}],nodes:[worker,
  {id:'followup',kind:'tool',turnId:'t',delegate:worker,startedAt:21,exchange:{id:'followup',delegateRequest:'SECOND REQUEST',phase:'completed'}},
  {id:'report1',kind:'exchange',turnId:'t',delegate:worker,startedAt:20,exchange:{id:'report1',delegateResponse:'FIRST REPORT',report:true}},
  {id:'report2',kind:'exchange',turnId:'t',delegate:worker,startedAt:22,exchange:{id:'report2',delegateResponse:'SECOND REPORT',report:true}}]};
 const html=renderToStaticMarkup(React.createElement(TurnTimeline,{data,turnId:'t',state:{view:{executionExpanded:['turn:t','delegate:t:w']}},act}));
 assert.ok(html.indexOf('FIRST REPORT')<html.indexOf('SECOND REQUEST'));
 assert.ok(html.indexOf('SECOND REQUEST')<html.indexOf('SECOND REPORT'));
 assert.match(html,new RegExp('Worker '+phase));assert.doesNotMatch(html,/Waiting for response|delegate below/);
});

test('advanced registries expose scoped source controls through the shared registry',()=>{
 const state={view:{settingsExpanded:['registries'],registryDraft:{open:true,tab:'sources'}},registry:{sources:[{kind:'module',name:'tool-custom',source:'/workspace/tool',scope:'project'}]}};
 const html=renderToStaticMarkup(React.createElement(RegistrySettings,{state,act}));
 assert.match(html,/tool-custom/);assert.match(html,/data-action="sources.save"/);assert.match(html,/data-action="sources.remove"/);
 assert.match(html,/configure provider keys under AI connections/);
 assert.doesNotMatch(html,/provider keys under Setup/);
});
for(const [local,label] of [
 [{records:0},'0 records'],[{records:1},'1 record'],[{records:2},'2 records'],
 [{records:null,storageError:'unavailable'},'unavailable'],
])test('diagnostic index count describes '+label,()=>{
 const state={view:{settingsExpanded:['diagnostics']},diagnostics:{
  config:{enabled:false,providerRequests:false,streams:[],destinations:[],retentionDays:30,maxRecords:1000},local,
 }};
 const html=renderToStaticMarkup(React.createElement(DiagnosticsSettings,{state,act}));
 assert.ok(html.includes('Indexed: '+label+'.'));
 if(local.records===1)assert.doesNotMatch(html,/1 records/);
 if(local.storageError)assert.match(html,/Local diagnostic storage needs attention/);
});
test('consumer Reset ignores retained broad selections and never offers a broad apply',t=>{
 const previous=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage'),storage=new Map();
 // No earlier Reset is pending in this browser; missing storage means unknown.
 Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)}});
 t.after(()=>{if(previous)Object.defineProperty(globalThis,'sessionStorage',previous);else delete globalThis.sessionStorage});
 const state={view:{settingsExpanded:['reset'],maintenanceDraft:{openSections:['reset'],resetParts:['runtime'],resetConfirmation:''}},maintenance:{resetPreview:{parts:['runtime'],paths:['/private/runtime']}}};
 const html=renderToStaticMarkup(React.createElement(MaintenanceSettings,{state,act}));
 assert.match(html,/Review reset/);assert.match(html,/Waiting for the connected app/);
 assert.doesNotMatch(html,/Type RESET|Apply selected reset|Remove saved conversations|Rebuild installed runtime/);
 const changed={...state,view:{...state.view,maintenanceDraft:{...state.view.maintenanceDraft,resetParts:['settings']}}};
 assert.doesNotMatch(renderToStaticMarkup(React.createElement(MaintenanceSettings,{state:changed,act})),/Reset these preferences\?|Apply selected reset/);
 assert.equal(storage.size,0);
});

test('module behavior validation opt-in and real results are visible through shared controls',()=>{
 const state={view:{settingsExpanded:['registries'],registryDraft:{open:true,tab:'modules',id:'tool-fixture',behavioral:true,behaviorResultsExpanded:true}},registry:{validation:{id:'tool-fixture',passed:true,checks:[],behavioral:{passed:false,exitCode:1,tests:[{name:'tool response contract',status:'failed'},{name:'optional streaming',status:'skipped'}]}}}};
 const html=renderToStaticMarkup(React.createElement(RegistrySettings,{state,act}));
 assert.match(html,/Also run module behavior tests/);assert.match(html,/data-action="modules.validate"/);assert.match(html,/Behavior tests need attention/);assert.match(html,/tool response contract/);assert.match(html,/skipped/);
});

test('provider environment selection shows default, custom availability and no key input',()=>{
 const state={view:{providerEditor:{module:'provider-openai',credentialMode:'environment',envVar:'TEAM_API_KEY'}},setup:{credentialCheck:{module:'provider-openai',defaultEnvVar:'OPENAI_API_KEY',envVar:'TEAM_API_KEY',available:true}}};
 const html=renderToStaticMarkup(React.createElement(ProviderSettings,{state,act}));
 assert.match(html,/OPENAI_API_KEY/);assert.match(html,/TEAM_API_KEY/);assert.match(html,/Found — this variable will supply the key/);
 assert.match(html,/data-action="providers.credentials"/);assert.doesNotMatch(html,/type="password"/);
 state.setup.credentialCheck.available=false;
 assert.match(renderToStaticMarkup(React.createElement(ProviderSettings,{state,act})),/Not found in the app environment/);
});

test('available updates use the host summary without exposing raw source inventory',()=>{
 const state={view:{},settings:{},updates:{lastCheck:1,available:2,currentStatus:{status:'available',title:'Updates available',detail:'Your components have an update.'},items:[{id:'current',label:'Already current source',status:'current'},{id:'changed',label:'Updated community bundle',status:'update',current:'abc',latest:'def'},{id:'pinned',label:'Pinned library',status:'pinned'}]}};
 const html=renderToStaticMarkup(React.createElement(UpdateSettings,{state,act}));
 assert.match(html,/Updates available/);assert.match(html,/Your components have an update/);assert.match(html,/Update Amplifier/);
 assert.doesNotMatch(html,/Ecosystem updates|Updated community bundle|Already current source|Pinned library|Show all 3 sources/);
 state.view.maintenanceDraft={updatesExpanded:true};
 const all=renderToStaticMarkup(React.createElement(UpdateSettings,{state,act}));
 assert.doesNotMatch(all,/Already current source|Pinned library|ecosystem-update-details" open=""/);
});
test('no pending updates still distinguishes failed checks from current sources',()=>{
 const state={view:{},settings:{},updates:{lastCheck:1,currentStatus:{status:'action-required',actionRequired:true,title:'Some update checks need attention',detail:'Review the source that could not be checked.'},items:[{id:'failed',label:'Offline source',status:'check_failed'}]}};
 const html=renderToStaticMarkup(React.createElement(UpdateSettings,{state,act}));
 assert.match(html,/Some update checks need attention/);assert.match(html,/Review the source that could not be checked/);assert.match(html,/data-tone="error"/);
 assert.doesNotMatch(html,/Offline source|Ecosystem updates/);
});

test('provider model results and metadata choices are visible even after other management actions finish',()=>{
 const state={view:{providerEditor:{id:'openai',module:'provider-openai',model:'gpt-6-astra',config:'{"reasoning_effort":"high"}'}},management:{phase:'ready',operation:'notifications.get'},modelCatalogs:{'openai-connection':{phase:'ready',supported:true,models:[{id:'gpt-6-astra',display_name:'Astra'}]}},setup:{providers:[{id:'openai',module:'provider-openai',sharedCatalogKey:'openai-connection'}],metadata:{'provider-openai':{info:{config_fields:[{id:'reasoning_effort',display_name:'Reasoning effort',field_type:'choice',choices:['low','high'],requires_model:true},{id:'enabled',field_type:'boolean'}]}}},operations:{'providers.models:openai':{phase:'ready'}}}};
 const html=renderToStaticMarkup(React.createElement(ProviderSettings,{state,act}));
 assert.match(html,/Found 1 models/);assert.doesNotMatch(html,/Available models/);assert.match(html,/<select id="provider-model-catalog"/);
 assert.match(html,/<select id="provider-option-reasoning_effort"/);
 assert.match(html,/<option value="high" selected="">high/);
 assert.match(html,/<select id="provider-option-enabled"/);
 state.setup.operations['providers.models:openai']={phase:'error',error:'Provider check timed out. Please retry.'};
 assert.match(renderToStaticMarkup(React.createElement(ProviderSettings,{state,act})),/Provider check timed out/);
});


test('native CLI history is automatic and stale sharing settings fall back to maintenance menu',()=>{
 const state={view:{settingsSection:'maintenance',settingsExpanded:['shared-history']},sessions:[{id:'native',title:'CLI chat'}],selectedSessionId:'native'};
 const menu=renderToStaticMarkup(React.createElement(MaintenanceSettings,{state,act}));
 assert.match(menu,/Conversation history/);
 assert.doesNotMatch(menu,/Same-chat CLI and web|Browse shared conversations/);
 state.view.settingsExpanded=['history'];
 const history=renderToStaticMarkup(React.createElement(MaintenanceSettings,{state,act}));
 assert.match(history,/CLI projects and conversations appear automatically/);
 assert.doesNotMatch(history,/data-action="history.export"/);
 assert.match(history,/Chat → Share or save/);
 assert.match(history,/data-action="history.importFile"/);
 assert.doesNotMatch(history,/data-action="history.import"|Browse saved conversations/);
});

test('module mount failures expose remediation without another disclosure',()=>{
 const session={id:'fixture',status:'error',error:'Configured modules failed to mount',moduleFailures:[{module:'tool-fixture',reason_code:'invalid_entry_point',guidance:'Check the module entry point and async mount function.'}]};
 const html=renderToStaticMarkup(React.createElement(ConversationDetails,{session,act}));
 assert.match(html,/Some parts of this chat could not load/);
 assert.doesNotMatch(html,/could not identify the cause/);
 assert.match(html,/tool-fixture/);assert.match(html,/Check the module entry point and async mount function/);
 assert.doesNotMatch(html,/<summary>Runtime message/);
});


test('saved observation windows and partial live tails do not invent whole-turn counts',()=>{
 for(const flags of [{observationWindow:true},{partialWindow:true}]){
  const turn={id:'window',phase:flags.partialWindow?'running':'recorded',startedAt:1,...flags};
  const data={turns:[turn],nodes:[{id:'entry',kind:'tool',turnId:'window',label:'Recorded tool',phase:'recorded'}]};
  const html=renderToStaticMarkup(React.createElement(TurnTimeline,{data,turnId:'window',state:{view:{}},act}));
  assert.doesNotMatch(html,/a-execution-call-counts|a-execution-usage/);
  if(flags.observationWindow)assert.equal(html,'','unanchored saved activity is not a consumer history mode');
  else assert.match(html,/Working/);
 }
});

test('the history import follows its own action, not the page-wide management phase',()=>{
 const base={view:{settingsSection:'maintenance',settingsExpanded:['history']},sessions:[{id:'native',title:'CLI chat'}],selectedSessionId:'native'};
 const tags=(state,action)=>[...renderToStaticMarkup(React.createElement(MaintenanceSettings,{state,act:()=>{}})).matchAll(new RegExp('<(?:button|input)[^>]*data-action="'+action.replace('.','\\.')+'"[^>]*>','g'))].map(match=>/\sdisabled=""/.test(match[0]));
 // The visible trigger and its file input.
 assert.deepEqual(tags(base,'history.importFile'),[false,false]);
 for(const operation of ['routing.list','providers.decisionModels','providers.list','modules.diagnostics']){
  const reading={...base,management:{phase:'working',operation,error:null},actionStatus:{[operation]:{phase:'working',error:null}}};
  assert.deepEqual(tags(reading,'history.importFile'),[false,false],`${operation} is not an import in progress`);
 }
 for(const phase of ['queued','working']){
  const importing={...base,management:{phase:'working',operation:'history.importFile',error:null},actionStatus:{'history.importFile':{phase,error:null}}};
  assert.deepEqual(tags(importing,'history.importFile'),[true,true],`its own ${phase} action holds the trigger`);
 }
 for(const [phase,error] of [['ready',null],['error','The file could not be imported.']])
  assert.deepEqual(tags({...base,management:{phase,operation:'history.importFile',error},actionStatus:{'history.importFile':{phase,error}}},'history.importFile'),[false,false],phase);
});

test('the backup button follows its own action, not the page-wide management phase',()=>{
 const base={client:{hostInstanceId:'host-one'},view:{settingsSection:'maintenance',settingsExpanded:['repair']}};
 // [disabled, busy] of the one backup button.
 const tags=state=>[...renderToStaticMarkup(React.createElement(MaintenanceSettings,{state,act:()=>{}})).matchAll(/<button[^>]*data-action="maintenance\.backup"[^>]*>/g)].map(match=>[/\sdisabled=""/.test(match[0]),/\saria-busy="true"/.test(match[0])]);
 assert.deepEqual(tags(base),[[false,false]]);
 // Backup and repair sends the repair read by itself when it opens.
 for(const operation of ['maintenance.repairInfo','providers.list','permissions.get']){
  const reading={...base,management:{phase:'working',operation,error:null},actionStatus:{[operation]:{phase:'working',error:null}}};
  assert.deepEqual(tags(reading),[[false,false]],`${operation} is not a backup in progress`);
 }
 for(const phase of ['queued','working']){
  const backingUp={...base,management:{phase:'working',operation:'maintenance.backup',error:null},actionStatus:{'maintenance.backup':{phase,error:null}}};
  assert.deepEqual(tags(backingUp),[[true,true]],`its own ${phase} action holds the button`);
 }
 for(const [phase,error] of [['ready',null],['error','The backup did not finish.']])
  assert.deepEqual(tags({...base,management:{phase,operation:'maintenance.backup',error},actionStatus:{'maintenance.backup':{phase,error}}}),[[false,false]],phase);
});

