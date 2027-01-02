import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act as renderAct} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

const server=await createServer({server:{host:'127.0.0.1',middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {UpdateSettings,desktopUpdateNotice}=await server.ssrLoadModule('/src/updates.jsx');
const {AppReloadContext}=await server.ssrLoadModule('/src/app-reload.jsx');
const {UpdateActionContext,useUpdateAction}=await server.ssrLoadModule('/src/update-restart.jsx');
const {diagnosticReceipt,UpdateDiagnostics}=await server.ssrLoadModule('/src/update-diagnostics.jsx');
test.after(()=>server.close());
globalThis.IS_REACT_ACT_ENVIRONMENT=true;

const application={id:'application',kind:'app',label:'Amplifier Unified',current:'0.6.3',latest:'v0.6.3',status:'current',channel:'github-releases'};
const hostStatus=(status,title,detail=title,action=null)=>({status,title,detail,action,actionRequired:['action-required','protected','unverified'].includes(status)});
const component={id:'bundle',label:'Community bundle',status:'update',current:'aaaaaaa',latest:'bbbbbbb'};
function state(updates={}){return {view:{},settings:{updates:{}},updates:{application,items:[],...updates}};}
function render(updates={},view={}){return renderToStaticMarkup(React.createElement(UpdateSettings,{state:{...state(updates),view},act:()=>{}}));}
const diagnosticToggle=root=>root.root.findByProps({className:'a-link a-update-diagnostics-toggle'});
async function renderOpenLog(updates){
 let root;
 try{
  await renderAct(async()=>{root=create(React.createElement(UpdateDiagnostics,{state:state(updates)}))});
  assert.equal(diagnosticToggle(root).props['aria-expanded'],false);
  await renderAct(async()=>diagnosticToggle(root).props.onClick());
  const element=node=>typeof node==='string'?node:React.createElement(node.type,node.props,...(node.children||[]).map(element));
  return renderToStaticMarkup(element(root.toJSON()));
 }finally{await renderAct(async()=>root?.unmount())}
}

test('integrated native maintenance uses one unified status hero with synced auto-update and desktop callout',async()=>{
 const calls=[],nativeCalls=[];
 const native={available:true,pending:'',state:{deviceName:'Brian’s MacBook Pro',appVersion:'0.1.27',connectedHost:{id:'local',name:'Brian’s MacBook Pro',isLocal:true,available:true},localService:{state:'running',summary:'Running',canRepair:true},updates:{summary:'Service status is unavailable.',canCheck:true,canUpdate:false,canFinish:true,automatic:true}},perform:async(action,args)=>{nativeCalls.push({action,args})}};
 let root;
 await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:state(),act:(name,args)=>calls.push({name,args}),native,nativeSettings:true}))});
 const html=renderToStaticMarkup(React.createElement(UpdateSettings,{state:state(),act:()=>{},native,nativeSettings:true}));
 assert.match(html,/Amplifier on Brian’s MacBook Pro/);
 assert.match(html,/Desktop app 0\.1\.27/);
 assert.doesNotMatch(html,/Service status is unavailable/);
 assert.match(html,/Reopen to finish/);
 assert.match(html,/data-action="updates.check"/);
 assert.match(html,/Keep Amplifier up to date/);
 assert.match(html,/id="update-channel"/);
 assert.doesNotMatch(html,/Repair Amplifier<\/a>/);
 const toggle=root.root.findAllByType('input').find(input=>input.props.type==='checkbox'&&input.props['data-action']==='settings.update');
 await renderAct(async()=>{toggle.props.onChange({target:{checked:false}})});
 assert.deepEqual(calls,[{name:'settings.update',args:{patch:{updates:{autoInstall:false}}}}]);
 assert.deepEqual(nativeCalls,[{action:'update-automatic',args:{value:false}}]);
 await renderAct(async()=>root.unmount());
});

test('confirmed app receipt is not duplicated while the current component failure is primary',()=>{
 const result={attemptId:'a'.repeat(32),phase:'restart-ack',version:application.current,revision:'b'.repeat(40),verifiedAt:10};
 const updates={application:{...application,runningRevision:result.revision},applicationResult:result,
  phase:'error',error:'Component sources changed.',sequence:{stage:'other'},
  currentStatus:hostStatus('action-required','Some components were not updated','Affected batch: foundation. Check for updates again before retrying.'),
  diagnostics:{attemptId:'component',batch:{attemptId:'component',kind:'ecosystem',components:['foundation']},
   lastFailure:{attemptId:'component',kind:'ecosystem',phase:'ecosystem-validation',status:'failed',reason:'runtime-source-changed',at:12}}};
 const html=render(updates);
 assert.doesNotMatch(html,/Application updated successfully|confirmed-application-result/);
 assert.match(html,/Some components were not updated/);
 assert.match(html,/Affected batch: foundation/);
 assert.match(html,/Check for updates again before retrying/);
 assert.doesNotMatch(render({...updates,pendingRestart:{requestStatus:'uncertain'}}),/Application updated successfully/);
 assert.doesNotMatch(render({...updates,applicationResult:{...result,phase:'restart-reconcile'}}),/Application updated successfully/);
 assert.doesNotMatch(render({...updates,applicationResult:{...result,phase:'restart-reconcile'}}),/Current application verified/);
});

test('batch internals are omitted while meaningful installation progress remains visible',()=>{
 const html=render({phase:'validating',sequence:{stage:'other',install:true},currentStatus:hostStatus('working','Finishing your update'),
  diagnostics:{attemptId:'new',batch:{attemptId:'new',kind:'ecosystem',tier:'other',components:['amplifier-hooks-approval'],componentCount:1,startedAt:1},
   completedBatches:[{attemptId:'old',kind:'ecosystem',tier:'included',components:['foundation'],completedAt:2}]},
  probeProgress:{attemptId:'new',phase:'prepare',completed:24,total:37}});
 assert.match(html,/Finishing your update/);
 assert.match(html,/aria-label="Update progress"/);
 assert.doesNotMatch(html,/24 of 37 completed|Current batch|Installation history|components installed at/);
});
test('a different attempt progresses without bringing old failures into the page',()=>{
 const html=render({phase:'validating',diagnostics:{attemptId:'new',lastFailure:{attemptId:'old',phase:'ecosystem-prepare',status:'failed'}}});
 assert.doesNotMatch(html,/This is a different update attempt|Last update did not finish:|Last recorded failure/);
});

test('automatic update preferences include Keep Amplifier up to date and Check frequency',async()=>{
 const calls=[];let root;
 await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:state(),act:(name,args)=>calls.push({name,args})}))});
 const frequency=root.root.findByProps({id:'update-frequency'});
 assert.equal(frequency.props.value,'4');
 assert.equal(frequency.props.disabled,false);
 assert.deepEqual(frequency.findAllByType('option').map(node=>node.props.value),['1','4','8','24']);
 assert.equal(root.root.findAllByType('input').filter(node=>node.props.type==='checkbox').length,1);
 assert.deepEqual(calls,[]);
 await renderAct(async()=>frequency.props.onChange({target:{value:'1'}}));
 await renderAct(async()=>frequency.props.onChange({target:{value:'24'}}));
 await renderAct(async()=>frequency.props.onChange({target:{value:'6'}}));
 await renderAct(async()=>root.root.findByType('input').props.onChange({target:{checked:false}}));
 assert.deepEqual(calls,[
  {name:'settings.update',args:{patch:{updates:{intervalHours:1}}}},
  {name:'settings.update',args:{patch:{updates:{intervalHours:24}}}},
  {name:'settings.update',args:{patch:{updates:{autoInstall:false}}}},
 ]);
 await renderAct(async()=>root.unmount());
});

test('Check frequency preserves legacy saved intervals without submitting a replacement and respects autoCheck off',async()=>{
 for(const intervalHours of [6,168]){
  const calls=[];let root;const initial={...state(),settings:{updates:{intervalHours}}};
  await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:initial,act:(name,args)=>calls.push({name,args})}))});
  const frequency=root.root.findByProps({id:'update-frequency'});
  assert.equal(frequency.props.value,String(intervalHours));
  const options=frequency.findAllByType('option');
  assert.deepEqual(options.map(node=>node.props.value),[String(intervalHours),'1','4','8','24']);
  assert.equal(options[0].props.disabled,true);
  assert.match(options[0].children.join(''),new RegExp(`Every ${intervalHours} hours \\(saved\\)`));
  assert.equal(initial.settings.updates.intervalHours,intervalHours);
  assert.deepEqual(calls,[]);
  await renderAct(async()=>frequency.props.onChange({target:{value:'1'}}));
  assert.deepEqual(calls,[{name:'settings.update',args:{patch:{updates:{intervalHours:1}}}}]);
  await renderAct(async()=>root.unmount());
 }
 const pausedState={...state(),settings:{updates:{autoCheck:false,autoInstall:false,intervalHours:8}}};
 const pausedHtml=renderToStaticMarkup(React.createElement(UpdateSettings,{state:pausedState,act:()=>{}}));
 assert.match(pausedHtml,/<select id="update-frequency"[^>]*disabled=""/);
 assert.match(pausedHtml,/Automatic checks are off\. Turn on Keep Amplifier up to date to resume\./);
});

const release={version:'0.6.4',title:'Shared settings',changes:['Workspace settings now apply.'],notices:[{id:'shared',title:'Review shared settings',detail:'A setting affects other apps.',action:'Check your workspace.'}]};
const noticeId='release-notice:0.6.4:shared';
test('initial compact state waits for note details instead of reporting them missing',()=>{
 assert.match(render(),/Loading release notes…/);
 assert.doesNotMatch(render(),/Release notes for this version are unavailable/);
 assert.match(render({application:{...application,releaseNotes:[]}}),/Release notes for this version are unavailable/);
});
test('missing notes stop claiming loading, reset by target, and accept late data',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const calls=[];let root;
 const mount=value=>React.createElement(UpdateSettings,{state:state({application:value}),act:(...args)=>calls.push(args)});
 const text=()=>JSON.stringify(root.toJSON());
 await renderAct(async()=>{root=create(mount(application))});
 assert.match(text(),/Loading release notes/);
 assert.doesNotMatch(text(),/No release notes are included/);
 await renderAct(async()=>t.mock.timers.tick(5000));
 assert.doesNotMatch(text(),/Loading release notes/);
 assert.match(text(),/Release notes have not arrived/);
 const next={...application,current:'0.6.4'};
 await renderAct(async()=>root.update(mount(next)));
 assert.match(text(),/Loading release notes/);
 await renderAct(async()=>t.mock.timers.tick(5000));
 assert.match(text(),/Release notes have not arrived/);
 await renderAct(async()=>root.update(mount({...next,releaseNotes:[release]})));
 assert.match(text(),/Workspace settings now apply/);
 assert.doesNotMatch(text(),/not arrived|Loading release notes/);
 await renderAct(async()=>root.update(mount(next)));
 assert.match(text(),/Loading release notes/);
 assert.doesNotMatch(text(),/not arrived/);
 assert.deepEqual(calls,[]);
 await renderAct(async()=>root.unmount());
});
test('malformed and warned release details are not loading or an empty history',()=>{
 const warning='Release notes could not be refreshed. Showing saved release history.';
 assert.match(render({application:{...application,releaseNotesWarning:warning}}),/Release notes could not be refreshed/);
 assert.doesNotMatch(render({application:{...application,releaseNotesWarning:warning}}),/Loading release notes|No release notes are included/);
 for(const releaseNotes of [{},'broken',[null],[{version:'0.6.3',title:'Invalid',changes:{},notices:[]}]]){
  const html=render({application:{...application,releaseNotes}});
  assert.match(html,/Release notes could not be read/);
  assert.doesNotMatch(html,/Loading release notes|No release notes are included/);
 }
});
test('release summary is before controls and outside disclosures without marking notices read',async()=>{
 const calls=[];let root;
 const initial=state({application:{...application,status:'update',latest:'v0.6.4',releaseNotes:[release]}});
 await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:initial,act:(...args)=>calls.push(args)}))});
 const card=root.root.findByProps({'data-part':'update-release-summary'});
 assert.match(card.findByType('li').children.join(''),/Workspace settings now apply/);
 for(let parent=card.parent;parent;parent=parent.parent)assert.notEqual(parent.type,'details');
 assert.deepEqual(calls,[]);
 const html=render(initial.updates);
 assert.ok(html.indexOf('data-part="update-release-summary"')<html.indexOf('data-part="update-controls"'));
 assert.ok(html.indexOf('aria-label="Changelog"')<html.indexOf('data-part="ecosystem-update-details"'));
 await renderAct(async()=>root.unmount());
});
test('changelog separates installed, upcoming and earlier versions and escapes authored text',()=>{
 const html=render({application:{...application,releaseNotes:[release,{...release,version:'0.6.3',notices:[]},{...release,version:'0.6.2',title:'<script>bad()</script>',notices:[]}]}});
 assert.match(html,/Changelog/);assert.match(html,/Upcoming/);assert.match(html,/Earlier release/);
 assert.match(html,/Check your workspace/);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>/);
 assert.match(html,/available offline/);
});

test('changelog adds noninteractive day headings without changing release disclosures or notices',async()=>{
 const calls=[];let root;
 const entries=[
  {...release,date:'2026-11-17'},
  {...release,version:'0.6.3',date:'2026-11-17',notices:[]},
  {...release,version:'0.6.2',date:'2026-11-16',notices:[]},
  {...release,version:'0.6.1',date:'invalid',notices:[]},
 ];
 try{
  await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:state({application:{...application,releaseNotes:entries}}),act:(...args)=>calls.push(args)}))});
  const history=root.root.findByProps({'aria-label':'Changelog'});
  const headings=history.findAllByProps({className:'a-release-day-heading'});
  assert.deepEqual(headings.map(node=>renderToStaticMarkup(React.createElement('div',null,node.props.children))),[
   '<div><span><time dateTime="2026-11-17">November 17, 2026</time> · 2 releases</span></div>',
   '<div><span><time dateTime="2026-11-16">November 16, 2026</time> · 1 release</span></div>',
   '<div><span>Undated · 1 release</span></div>',
  ]);
  assert.ok(headings.every(node=>node.type==='h4'));
  assert.equal(history.findByProps({className:'a-update-disclosure'}).props.open,undefined);
  assert.deepEqual(history.findAllByProps({className:'a-release-entry'}).map(node=>node.props.open),[true,true,false,false]);
  assert.equal(history.findAllByType('details').length,5,'No day disclosure or additional click');
  assert.equal(history.findAllByProps({className:'a-release-impact'}).length,1);
  assert.match(JSON.stringify(root.toJSON()),/Counts reflect listed releases/);
  assert.deepEqual(calls,[]);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('reviewing a high-impact notice uses its fingerprint and retains the changelog',async()=>{
 const calls=[];let root;
 const initial={...state({application:{...application,releaseNotes:[release],status:'update'}}),attention:{items:[{id:noticeId,read:false,fingerprint:'notice-v1'}]}};
 await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:initial,act:(name,args)=>calls.push({name,args})}))});
 assert.equal(root.root.findAll(node=>node.type==='button'&&node.props['data-action']==='attention.read').length,0);
 assert.deepEqual(calls,[]);
 const reviewed={...initial,attention:{items:[{...initial.attention.items[0],read:true}]}};
 await renderAct(async()=>root.update(React.createElement(UpdateSettings,{state:reviewed,act:()=>{}})));
 assert.equal(root.root.findAllByProps({'aria-label':'High-impact changes'}).length,1);
 assert.match(JSON.stringify(root.toJSON()),/Check your workspace/);
 assert.match(JSON.stringify(root.toJSON()),/Reviewed/);
 assert.equal(root.root.findAll(node=>node.type==='button'&&node.props['data-action']==='updates.install')[0].props.disabled,false);
 await renderAct(async()=>root.unmount());
});

test('missing remote notes are honest without hiding installed history or disabling installation',()=>{
 const html=render({application:{...application,status:'update',latest:'v0.6.4',releaseNotes:[release],releaseNotesWarning:'Release notes for the available update could not be loaded.'}});
 assert.match(html,/could not be loaded/);assert.match(html,/View published release/);
 assert.match(html,/<button class="a-primary" data-action="updates.install"/);
});

test('installed app and published release remain visible with source inventory closed',()=>{
 const html=render({items:Array.from({length:87},(_,id)=>({id:String(id),label:'Hidden source '+id,status:'current'}))});
 assert.match(html,/Overall update status/);
 assert.match(html,/Amplifier 0\.6\.3/);
 assert.doesNotMatch(html,/Latest v0\.6\.3/);
 assert.match(html,/Advanced details/);
 assert.doesNotMatch(html,/Show all 87 sources|App release/);
 assert.doesNotMatch(html,/Hidden source 0/);
});

test('app ahead of the published release is honest about release-channel lag',()=>{
 const html=render({application:{...application,latest:'v0.5.6',releaseBehind:true,detail:'The installed version is newer than the latest published release.'},
  currentStatus:hostStatus('current','Ahead of published release','The installed version is newer than the latest published release.')});
 assert.match(html,/Ahead of published release/);
 assert.match(html,/v0\.5\.6/);
 assert.doesNotMatch(html,/Latest release installed|Install app update/);
});

test('app version is visible before checking, and failed checks retain a clear result',()=>{
 const before=render({application:{...application,status:'not_checked',latest:null},currentStatus:hostStatus('unchecked','Not checked')});
 assert.match(before,/0\.6\.3/);
 assert.match(before,/Not checked/);
 const failed=render({application:{...application,status:'check_failed',detail:'Sign in with GitHub CLI to check releases.'},
  currentStatus:hostStatus('action-required','Check needs attention','Sign in with GitHub CLI to check releases.')});
 assert.match(failed,/data-tone="error"/);
 assert.match(failed,/Sign in with GitHub CLI/);
 assert.match(failed,/0\.6\.3/);
 assert.doesNotMatch(failed,/Latest release installed/);
});

const failedApplicationCheck={...application,status:'check_failed',latest:null,checkStage:'release_metadata',checkReason:'unavailable',
 detail:'Could not read published-release metadata. No update was installed by this check.'};
const independentComponentUpdate={currentStatus:hostStatus('available','Updates available'),phase:'available',application:failedApplicationCheck,items:[failedApplicationCheck,component],
 sequence:{stage:'included',included:{available:1,issues:0},other:{status:'waiting'}}};
test('app-check summary warning survives collapsed details during available and progressing component work',async()=>{
 for(const patch of [
  {},
  {phase:'validating'},
  {phase:'staged',pendingRelease:'candidate',plan:{activation:'per-worker'}},
 ]){
  const updates={...independentComponentUpdate,...patch},before=JSON.stringify(updates),calls=[];
  let root;
  try{
   await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:state(updates),act:(...args)=>calls.push(args)}))});
   const details=root.root.findByProps({'data-part':'ecosystem-update-details'});
   await renderAct(async()=>details.props.onToggle({currentTarget:{open:false}}));
   assert.equal(details.props.open,false);
   const overall=root.root.findByProps({'data-part':'application-update'});
   const warnings=overall.findAllByProps({'data-part':'application-check-attention'});
   assert.equal(warnings.length,1);
   assert.equal(warnings[0].children.join(''),'Application check needs attention. '+failedApplicationCheck.detail+' Component results are separate.');
   assert.equal(details.findAllByProps({'data-part':'application-check-attention'}).length,0);
   assert.deepEqual(calls,[]);assert.equal(JSON.stringify(updates),before);
  }finally{await renderAct(async()=>root?.unmount())}
 }
});
test('app-check summary warning is absent for current application and terminal app attention',()=>{
 for(const phase of ['available','validating']){
  const html=render({...independentComponentUpdate,phase,application,items:[application,component]});
  assert.doesNotMatch(html,/data-part="application-check-attention"/);
 }
 const html=render({phase:'installed',application:failedApplicationCheck,sequence:{stage:'complete'},
  currentStatus:{status:'action-required',title:'Application check needs attention',detail:failedApplicationCheck.detail,
   actionRequired:true,action:'check',component:failedApplicationCheck.label}});
 assert.doesNotMatch(html,/data-part="application-check-attention"/);
 assert.match(html,/<h4>Application check needs attention<\/h4>/);
 assert.match(html,/Could not read published-release metadata/);
});
test('component validation stays visibly in progress beside the failed app check',()=>{
 const html=render({...independentComponentUpdate,phase:'validating',
  diagnostics:{attemptId:'components',batch:{attemptId:'components',kind:'ecosystem',tier:'included',components:['foundation'],startedAt:1}},
  probeProgress:{attemptId:'components',phase:'prepare',completed:2,total:3},
  currentStatus:{status:'working',title:'Updating Amplifier',detail:'Preparing components.',actionRequired:false}});
 assert.match(html,/Updating Amplifier/);
 assert.doesNotMatch(html,/2 of 3 completed|Current batch|data-part="ecosystem-update-details" open=""/);
 assert.match(html,/Could not read published-release metadata/);
 assert.doesNotMatch(html,/Latest release installed|Application updated successfully|Current application verified|data-action="updates.install"/);
});
test('failed app check permits eligible installation but pending and unknown effects keep duplicate actions locked',async()=>{
 const calls=[];let root;
 const act=(name,args)=>calls.push({name,args});
 try{
  await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:state(independentComponentUpdate),act}))});
  const install=root.root.findByProps({'data-action':'updates.install'});
  assert.equal(install.props.disabled,false);
  await renderAct(async()=>install.props.onClick());
  assert.deepEqual(calls,[{name:'updates.install',args:undefined}]);
  for(const patch of [
   {phase:'validating'},
   {phase:'staged',pendingRelease:'candidate',plan:{activation:'per-worker'}},
   {phase:'staged',pendingRelease:'candidate'},
   {pendingReplacement:{}},
   {pendingRestart:{requestStatus:'uncertain'}},
   {pendingRestart:{requestStatus:'rejected'},phase:'error',error:'Restart failed'},
  ]){
   await renderAct(async()=>root.update(React.createElement(UpdateSettings,{state:state({...independentComponentUpdate,...patch}),act})));
   const installs=root.root.findAllByProps({'data-action':'updates.install'});
   assert.ok(installs.length===0||installs.every(button=>button.props.disabled));
   assert.equal(root.root.findByProps({'data-action':'updates.check'}).props.disabled,true);
  }
  assert.equal(calls.length,1);
 }finally{await renderAct(async()=>root?.unmount())}
});
test('component adoption and completion retain current application-check attention without duplicate rows',()=>{
 for(const activation of ['per-worker',undefined]){
  const html=render({...independentComponentUpdate,phase:'staged',pendingRelease:'candidate',plan:{activation},
   currentStatus:hostStatus(activation==='per-worker'?'working':'waiting',activation==='per-worker'?'Finishing your update':'Waiting for work to finish'),
   componentResults:[{id:component.id,status:'awaiting-adoption'}]});
  assert.match(html,activation==='per-worker'?/Finishing your update/:/Waiting for work to finish/);
  assert.match(html,/Community bundle<\/strong> · Awaiting adoption/);
  assert.match(html,/Could not read published-release metadata/);
  assert.doesNotMatch(html,/You’re up to date|Latest release installed|data-action="updates.install"/);
 }
 const complete={phase:'installed',application:failedApplicationCheck,
  items:[failedApplicationCheck,{...component,status:'current'}],componentResults:[{id:component.id,status:'updated'}],
  sequence:{stage:'complete',included:{status:'current'},other:{status:'current'}},
  currentStatus:{status:'action-required',title:'Application check needs attention',detail:failedApplicationCheck.detail,
   actionRequired:true,action:'check',component:failedApplicationCheck.label}};
 const html=render(complete);
 assert.match(html,/Community bundle<\/strong> · Updated/);
 assert.match(html,/Application check needs attention/);assert.doesNotMatch(html,/a-app-update-status/);
 assert.match(html,/Could not read published-release metadata/);
 assert.doesNotMatch(html,/You’re up to date|Latest release installed|Application updated successfully|Current application verified|Check current components/);
 const unconfigured=render({...complete,application:{...failedApplicationCheck,status:'release_channel_needed'},items:[],currentStatus:hostStatus('action-required','Automatic app updates aren’t configured')});
 assert.match(unconfigured,/Automatic app updates aren’t configured/);
 assert.doesNotMatch(unconfigured,/You’re up to date|Latest release installed/);
});
test('application-check recovery uses the shared check action with an accurate label',async()=>{
 const currentStatus={status:'action-required',title:'Application check needs attention',detail:failedApplicationCheck.detail,
  actionRequired:true,action:'check',component:failedApplicationCheck.label};
 const calls=[];let root;
 try{
  await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:state({
   application:failedApplicationCheck,phase:'checked',sequence:{stage:'complete'},currentStatus}),act:(name,args)=>calls.push({name,args})}))});
  const button=root.root.findAllByProps({'data-action':'updates.check'}).find(button=>button.findAllByType('span').some(span=>span.children.join('')==='Check for updates'));
  assert.ok(button);
  await renderAct(async()=>button.props.onClick());
  assert.deepEqual(calls,[{name:'updates.check',args:undefined}]);
 }finally{await renderAct(async()=>root?.unmount())}
 const components=render({currentStatus:{...currentStatus,title:'Component verification is incomplete',component:null}});
 assert.match(components,/Check current components/);
});
test('canonical component failure stays primary and preserves its receipt beside app-check attention',()=>{
 const failure={id:'failed-source',attemptId:'components',kind:'ecosystem',phase:'ecosystem-validation',
  status:'failed',reason:'runtime-source-changed',at:12};
 const updates={...independentComponentUpdate,phase:'error',error:'Component qualification failed',
  diagnostics:{attemptId:'components',batch:{attemptId:'components',kind:'ecosystem'},lastFailure:failure,events:[failure]},
  currentStatus:{status:'protected',title:'Component source needs review',detail:'Component sources changed after checking.',
   actionRequired:true,action:'sources',component:'foundation'}};
 const before=JSON.stringify(updates),html=render(updates);
 const banner=html.slice(html.indexOf('data-part="application-update"'),html.indexOf('data-part="update-controls"'));
 assert.match(banner,/Component source needs review/);assert.match(banner,/View details/);
 assert.doesNotMatch(banner,/Application check needs attention/);
 assert.doesNotMatch(html,/a-app-update-status|App release/);
 assert.equal(JSON.parse(diagnosticReceipt(updates.diagnostics)).lastFailure.reason,failure.reason);
 assert.equal(JSON.stringify(updates),before);
});

test('application and component updates have separate effects and no duplicate app row',()=>{
 const app={...application,status:'update',latest:'v0.6.4'};
 const html=render({application:app,items:[app,component],appAvailable:true});
 assert.equal((html.match(/data-part="application-update"/g)||[]).length,1);
 assert.match(html,/Update Amplifier/);
 assert.doesNotMatch(html,/Ecosystem updates|Community bundle/);
 assert.match(html,/Restarts wait until your work is finished/);
 assert.doesNotMatch(html,/Show all 1 source/);
});

test('ordinary available application updates keep their label and install only on click',async()=>{
 const updates={phase:'available',application:{...application,status:'update',latest:'v0.6.4',canInstall:true},
  currentStatus:{status:'available',title:'Updates available',detail:'A new app version is ready.',actionRequired:false,action:'install'}};
 const before=structuredClone(updates),calls=[];let root;
 try{
  await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:state(updates),act:(...args)=>calls.push(args)}))});
  const install=root.root.findByProps({'data-action':'updates.install'});
  assert.equal(install.props.disabled,false);
  assert.equal(install.findByType('span').children.join(''),'Update Amplifier');
  assert.equal(root.root.findAllByProps({className:'a-update-current-action'}).length,0);
  assert.doesNotMatch(JSON.stringify(root.toJSON()),/Retry installation|retry the retained components/);
  assert.deepEqual(calls,[]);
  await renderAct(async()=>install.props.onClick());
  assert.deepEqual(calls,[['updates.install']]);
  assert.deepEqual(updates,before);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('staged app, restart, interrupted install and successful restart report their real states',()=>{
 const pendingApp={...application,status:'update',latest:'v0.6.4'};
 const staged=render({pendingApp,phase:'app-staged',detail:'Waiting for active work to finish.',currentStatus:hostStatus('waiting','Waiting for work to finish')});
 assert.match(staged,/Waiting for work to finish/);
 assert.doesNotMatch(staged,/a-check-result success/);
 const restarting=render({phase:'activating',pendingRestart:{version:'0.6.4'},detail:'Application installed. Restarting the local host…',currentStatus:hostStatus('waiting','Restarting Amplifier','Waiting for a healthy restarted app')});
 assert.match(restarting,/Restarting Amplifier/);
 assert.doesNotMatch(restarting,/Application installed. Restarting the local host/,'Do not duplicate legacy detail beside the current host outcome');
 assert.match(restarting,/a-progress-spinner/);
 assert.match(restarting,/id="update-action-status"[^>]*>Waiting for a healthy restarted app/);
 const interrupted=render({phase:'interrupted',currentStatus:{status:'action-required',actionRequired:true,action:'check',title:'Update could not finish',detail:'Application installation was interrupted.'}});
 assert.match(interrupted,/<h4>Update could not finish<\/h4>/);
 assert.match(interrupted,/Application installation was interrupted/);
 const installed=render({phase:'installed',currentStatus:{status:'current',actionRequired:false,title:'You’re up to date',detail:'Application update installed and restarted successfully.'}});
 assert.match(installed,/<h4>You’re up to date<\/h4>/);
 assert.match(installed,/installed and restarted successfully/);
});

test('prepared app failure is visibly an error and allows the existing install action to retry',async()=>{
 const calls=[];
 let root;
 const app={...application,status:'update',latest:'v0.6.4'};
 await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:state({pendingApp:app,phase:'error',error:'App activation failed. Retry when idle.',currentStatus:hostStatus('action-required','Update needs attention','App activation failed. Retry when idle.')}),act:(name,args)=>calls.push({name,args})}))});
 const button=root.root.findAll(node=>node.type==='button'&&node.props['data-action']==='updates.install')[0];
 assert.equal(button.props.disabled,false);
 assert.match(JSON.stringify(root.toJSON()),/App activation failed/);
 await renderAct(async()=>button.props.onClick());
 assert.equal(calls[0].name,'updates.install');
 await renderAct(async()=>root.unmount());
});

test('queued release refresh is read-only and stays available alongside pending components or tools before handoff',async()=>{
 const queued={pendingApp:{...application,status:'update',latest:'v0.6.4'},phase:'app-staged',currentStatus:hostStatus('waiting','Waiting for work to finish')};
 for(const [patch,expectDisabled] of [
  [{},false],
  [{pendingRelease:'components'},false],
  [{pendingSmartTools:[{id:'tool'}]},false],
  [{applicationCheckPending:true},true],
  [{pendingApp:{...queued.pendingApp,featureSelection:{requestId:'chosen'}}},true],
  [{pendingRestart:{version:'0.6.4'}},true],
  [{pendingReplacement:{attemptId:'unknown'}},true],
  [{phase:'staging'},true],
 ]){
  const calls=[];let root;
  try{
   await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:state({...queued,...patch}),act:(action,args)=>calls.push({action,args})}))});
   const check=root.root.findByProps({'data-action':'updates.check'});
   assert.equal(check.props.disabled,expectDisabled,JSON.stringify(patch));
   assert.deepEqual(calls,[]);
   if(!check.props.disabled){assert.match(JSON.stringify(root.toJSON()),/Check for newer release/);await renderAct(async()=>check.props.onClick());assert.deepEqual(calls,[{action:'updates.check',args:undefined}])}
  }finally{await renderAct(async()=>root.unmount())}
 }
 const offline=render({...queued,applicationCheckWarning:'Could not check for a newer release. The prepared update is still available.'});
 assert.match(offline,/prepared update is still available/);assert.match(offline,/Waiting for work to finish/);
 assert.doesNotMatch(offline,/Updates need attention/);
});

test('a rejected restart keeps its work gate but displays actionable failure instead of restarting',()=>{
 const html=render({phase:'activating',pendingRestart:{version:'0.6.4',requestStatus:'rejected'},currentStatus:hostStatus('action-required','Restart needs attention','The app needs help finishing its restart.'),
  error:'The app installed, but the managed restart request was rejected. Run amplifier-unified service restart.',
  detail:'Waiting for a healthy restarted host. New work remains paused.'});
 assert.match(html,/needs help finishing its restart/);
 assert.match(html,/data-tone="error"/);
 assert.doesNotMatch(html,/amplifier-unified service restart/,'Current host recovery guidance replaces duplicate legacy error text');
 assert.doesNotMatch(html,/<button class="a-primary" data-action="updates.install"/);
 assert.doesNotMatch(html,/Restarting|this page will reconnect/);
});

test('unconfirmed restart request waits for readiness without promising completion',()=>{
 const html=render({phase:'activating',pendingRestart:{version:'0.6.4',requestStatus:'uncertain'},currentStatus:hostStatus('waiting','Waiting for restart confirmation'),
  detail:'Restart request confirmation was interrupted. Waiting for a healthy restarted host.'});
 assert.match(html,/Waiting for restart confirmation/);
 assert.match(html,/This page updates automatically as the restart completes/);
 assert.doesNotMatch(html,/this page will reconnect|installed and restarted successfully|Latest release installed/);
});

test('visible update controls only request forward updates despite an old rollback flag',async()=>{
 const calls=[];let root;
 await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:state({items:[component],canRollback:true}),act:(name,args)=>calls.push({name,args})}))});
 for(const action of ['updates.check','updates.install']){
  const button=root.root.findAll(node=>node.type==='button'&&node.props['data-action']===action)[0];
  assert.equal(button.props.disabled,false);
  await renderAct(async()=>button.props.onClick());
 }
 assert.deepEqual(calls.map(call=>call.name),['updates.check','updates.install']);
 assert.doesNotMatch(JSON.stringify(root.toJSON()),/Restore previous components|updates.rollback/);
 await renderAct(async()=>root.unmount());
});

const failure={id:'failure',at:100,attemptId:'a'.repeat(32),commandId:'b'.repeat(32),kind:'application',phase:'replacement-probe',status:'failed',exitCode:1,durationMs:250,probe:{ok:false,stage:'imports',errorType:'ModuleNotFoundError'}};
test('historical phases and correlation IDs appear only after opening the log',async()=>{
 const updates={diagnostics:{attemptId:failure.attemptId,lastFailure:failure,events:[failure]}};
 const closed=render(updates);
 assert.match(closed,/View update log/);
 assert.doesNotMatch(closed,/Check installed package|ModuleNotFoundError|Exit 1|update-diagnostic-receipt/);
 assert.doesNotMatch(closed,new RegExp(failure.attemptId));
 const opened=await renderOpenLog(updates);
 assert.match(opened,/Check installed package/);
 assert.match(opened,/ModuleNotFoundError/);
 assert.match(opened,/Exit 1/);
 assert.match(opened,new RegExp(failure.attemptId));
});

test('diagnostic disclosure is local, collapsed on mount, and has no raw receipt textarea',async()=>{
 const calls=[];let root;
 const diagnostics={attemptId:failure.attemptId,lastFailure:{...failure,stdout:'raw secret'},events:[{...failure,stdout:'raw secret',env:{secret:'hidden'}}]};
 const initial=state({diagnostics});
 await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:initial,act:(name,args)=>calls.push({name,args})}))});
 const toggle=root.root.findAll(node=>node.type==='button'&&node.props.className?.includes('a-update-diagnostics-toggle'))[0];
 await renderAct(async()=>toggle.props.onClick());
 assert.deepEqual(calls,[]);
 const expanded={...initial,view:{maintenanceDraft:{updateDiagnosticsExpanded:true}}};
 await renderAct(async()=>root.update(React.createElement(UpdateSettings,{state:expanded,act:()=>{}})));
 assert.equal(root.root.findAllByType('textarea').length,0);
 assert.match(JSON.stringify(root.toJSON()),/Check installed package/);
 assert.doesNotMatch(JSON.stringify(root.toJSON()),/raw secret|stdout"|env"/);
 const parsed=JSON.parse(diagnosticReceipt(diagnostics));
 assert.equal(parsed.lastFailure.commandId,failure.commandId);
 await renderAct(async()=>root.unmount());
});

test('completed retry retains history without showing an active failure notice',()=>{
 const done={...failure,id:'done',phase:'restart-ack',status:'succeeded',exitCode:0,probe:undefined};
 const html=render({diagnostics:{attemptId:done.attemptId,events:[failure,done],latest:done}});
 assert.match(html,/View update log/);
 assert.doesNotMatch(html,/a-update-failure"/);
});

test('restart request acceptance is distinct from readiness and acknowledgement',async()=>{
 const events=[['service-restart-request','accepted'],['restart-readiness','uncertain'],['restart-ack','succeeded'],['restart-reconcile','succeeded'],['service-restart-request','rejected']].map(([phase,status],index)=>({id:String(index),attemptId:'request',phase,status}));
 const html=await renderOpenLog({diagnostics:{attemptId:'request',events}});
 assert.match(html,/Request service restart/);
 assert.match(html,/Check restarted host readiness/);
 assert.match(html,/Confirm restarted version/);
 assert.match(html,/Verify current installation/);
 for(const [status,title] of [['accepted','Accepted'],['uncertain','Unconfirmed'],['rejected','Rejected']]){
  const row=html.match(new RegExp('<li class="'+status+'">(.*?)</li>'))?.[1]||'';
  assert.match(row,new RegExp(title));
  assert.doesNotMatch(row,/lucide-check/);
 }
});

const reconciliation={attemptId:failure.attemptId,version:application.current,revision:'c'.repeat(40),verifiedAt:101};
test('diagnostics preserve original failed and successful events without classifying current health',async()=>{
 const diagnostics={attemptId:failure.attemptId,lastFailure:failure,events:[failure,
  {id:'reconciled',attemptId:failure.attemptId,phase:'restart-reconcile',status:'succeeded'}]};
 const html=await renderOpenLog({reconciliation,diagnostics});
 assert.match(html,/<li class="failed">/);assert.match(html,/<li class="succeeded">/);
 assert.doesNotMatch(html,/a-update-failure|Previous update issue resolved|Mark as reviewed/);
 const receipt=JSON.parse(diagnosticReceipt(diagnostics,reconciliation));
 assert.deepEqual(receipt.lastFailure,failure);assert.deepEqual(receipt.reconciliation,reconciliation);
});

test('uncertain replacement never appears current or offers another installation',()=>{
 for(const phase of ['error','interrupted','activating']){
  const html=render({phase,pendingReplacement:{},canRollback:true,currentStatus:hostStatus('unverified','The installation needs verification')});
  assert.match(html,/installation needs verification/);
  assert.doesNotMatch(html,/Latest release installed/);
  for(const action of ['updates.check','updates.install']){
   const button=html.match(new RegExp('<button[^>]*data-action="'+action+'"[^>]*>'))?.[0]||'';
   assert.ok(!button||/disabled=""/.test(button));
  }
 }
});


test('copied receipts include version revisions but exclude raw output and extra reconciliation fields',()=>{
 const event={...failure,expectedRevision:'c'.repeat(40),observedRevision:'d'.repeat(40),stdout:'secret output',path:'/private/folder'};
 const receipt=JSON.parse(diagnosticReceipt({attemptId:failure.attemptId,lastFailure:event,events:[event]},{...reconciliation,stdout:'secret output',path:'/private/folder'}));
 assert.equal(receipt.lastFailure.expectedRevision,event.expectedRevision);
 assert.equal(receipt.events[0].observedRevision,event.observedRevision);
 assert.equal(receipt.lastFailure.status,'failed');
 assert.doesNotMatch(JSON.stringify(receipt),/secret output|private\/folder|stdout"|path"/);
});

test('raw cached source inventory is omitted without modifying retained source conditions',()=>{
 const initial=state({items:[
   {id:'old',kind:'bundle / module',label:'Historical source',ref:'master',usage:'unknown',status:'check_failed'},
   {id:'dirty',kind:'bundle / module',label:'Edited source',ref:'main',usage:'unknown',status:'local_changes',detail:'Tracked source changes preserved.'},
   {id:'active',kind:'bundle / module',label:'Configured source',usage:'configured',status:'check_failed'},
 ],lastCheck:100});
 const html=renderToStaticMarkup(React.createElement(UpdateSettings,{state:initial,act:()=>{}}));
 assert.doesNotMatch(html,/Other cached sources|Historical source|Tracked source changes preserved|Configured source/);
 assert.deepEqual(initial.updates.items.map(row=>row.status),['check_failed','local_changes','check_failed']);
});

test('unknown update remains installable while unknown pins and current status stay distinct',()=>{
 const html=render({items:[
   {...component,usage:'unknown'},
   {id:'pin',label:'Pinned dependency',usage:'unknown',status:'pinned'},
   {id:'current',label:'Current dependency',usage:'unknown',status:'current'},
 ]});
 assert.doesNotMatch(html,/3 sources|Pinned dependency|Current dependency/);
 assert.match(html,/data-action="updates.install"/);
 assert.doesNotMatch(html,/disabled="" data-action="updates.install"/);
 assert.doesNotMatch(html,/Needs attention/);
});

test('runtime preflight identifies the module and recovery action and completes parent progress',async()=>{
 const attemptId='e'.repeat(32),commandId='f'.repeat(32);
 const parent={id:'start',attemptId,commandId,phase:'ecosystem-stage',status:'started'};
 const preflight={id:'blocked',attemptId,phase:'ecosystem-runtime-preflight',status:'failed',errorType:'ValueError',package:'amplifier-legacy-hooks',reason:'protected-runtime-source'};
 const events=[parent,{id:'checkout',attemptId,phase:'ecosystem-checkout',status:'succeeded'},preflight,{...parent,id:'end',status:'failed'}];
 const diagnostics={attemptId,lastFailure:preflight,events};
 const html=await renderOpenLog({phase:'error',diagnostics});
 assert.match(html,/Last recorded failure: Check installed worker sources/);
 assert.match(html,/amplifier-legacy-hooks/);
 assert.match(html,/Local source changes or an explicit dependency override were preserved/);
 assert.match(html,/Bundles &amp; modules/);
 assert.doesNotMatch(html,/Running/);
 assert.match(html,/Switch staged source/);
 assert.equal(JSON.parse(diagnosticReceipt(diagnostics)).lastFailure.reason,'protected-runtime-source');
});


test('main update box summarizes ordered component phases without the source inventory',()=>{
 const html=render({lastCheck:100,currentStatus:hostStatus('available','Updates available','3 component updates are ready. Component updates prepare automatically.'),sequence:{stage:'included',included:{status:'available',available:3,missing:1},other:{status:'waiting',available:0}}});
 const banner=html.slice(html.indexOf('data-part="application-update"'),html.indexOf('data-part="update-controls"'));
 assert.doesNotMatch(banner,/Included components/);
 assert.match(banner,/3 component updates are ready/);
 assert.doesNotMatch(banner,/Other components/);
 assert.match(banner,/Component updates prepare automatically/);
 assert.doesNotMatch(banner,/a-source-list/);
 assert.match(html,/Update Amplifier/);
});

test('app updates no longer repeat tier summaries',()=>{
 const html=render({sequence:{stage:'application',included:{status:'waiting'},other:{status:'waiting'}},application:{...application,status:'update'}});
 assert.doesNotMatch(html,/After app update|Component update summary/);
 assert.doesNotMatch(html,/Up to date/);
});

test('current source attention uses the host outcome instead of duplicate tier counts',()=>{
 const html=render({sequence:{stage:'included',included:{status:'attention',issues:2},other:{status:'current',protected:1}},
  currentStatus:hostStatus('protected','Component source needs review','Your working components are unchanged.','sources')});
 assert.match(html,/Component source needs review/);
 assert.match(html,/Your working components are unchanged/);
 assert.doesNotMatch(html,/2 need attention|1 kept as configured|Component update summary/);
});

const prebuiltDetail='No packaged update covers your configured components yet. Your existing setup is unchanged.';
const unavailableComponent={id:'work-profile',label:'Work profile',kind:'bundle',status:'unavailable',
 prebuiltUnavailable:true,detail:prebuiltDetail,updateTier:'included',usage:'configured',
 ref:'main',current:'a'.repeat(40)};
test('unavailable components show the host explanation and keep details closed',()=>{
 const currentStatus={status:'protected',title:'Component update unavailable',detail:prebuiltDetail,actionRequired:true,action:'sources'};
 const updates={phase:'checked',lastCheck:100,items:[unavailableComponent],currentStatus,
  sequence:{stage:'complete',included:{status:'attention'},other:{status:'waiting'}}};
 const before=structuredClone(updates),html=render(updates);
 assert.match(html,/Component update unavailable/);
 assert.ok(html.includes(prebuiltDetail));
 assert.doesNotMatch(html,/data-part="ecosystem-update-details" open=""|update-issues-list|aaaaaaa/);
 assert.match(html,/View details/);
 assert.doesNotMatch(html,/id="update-sources-list"|You’re up to date|Up to date|data-action="updates.install"/);
 assert.deepEqual(updates,before);
});
test('source inventory simplification never changes pinned or failed source data',()=>{
 for(const [status,label,icon] of [['pinned','Fixed version (kept as configured)','pin'],['check_failed','Check failed','circle-alert'],['local_changes','Local changes','circle-alert']]){
  const detail=status==='pinned'?'This source is fixed to the configured revision.':'The source check did not finish.';
  const row={...unavailableComponent,status,detail,prebuiltDetail};
  const before=structuredClone(row),html=render({items:[row]});
  assert.doesNotMatch(html,/update-issues-list|a-source-ref|Component update summary/);
  assert.deepEqual(row,before);
 }
});
test('saved source filters do not reopen a removed cached-source list',()=>{
 const row={...unavailableComponent,status:'pinned',detail:undefined,prebuiltDetail,usage:'unknown'};
 const html=render({items:[row]},{settingsFilters:{'unknown-source-issues':'packaged update'}});
 assert.doesNotMatch(html,/unknown-source-issues-list|Work profile|1 of 1/);
 const unavailable=render({items:[{...unavailableComponent,usage:'unknown'}]});
 assert.doesNotMatch(unavailable,/Other cached sources|unknown-source-issues-list/);
});
test('removed component summaries cannot contradict current host health',()=>{
 for(const summary of [undefined,{status:'current'},{status:'attention'},{status:'waiting',protected:1}]){
  const html=render({lastCheck:100,items:[{...unavailableComponent,status:'pinned',detail:undefined,prebuiltDetail}],
   sequence:{stage:'complete',included:summary}});
  assert.doesNotMatch(html,/Component update summary|Included components<\/span><strong>/);
 }
 for(const [patch,text] of [
  [{phase:'checking',sequence:{stage:'included'}},'Checking…'],
  [{componentResults:[{id:unavailableComponent.id,status:'awaiting-adoption'}]},'1 awaiting adoption'],
  [{sequence:{stage:'included',included:{status:'available',available:1}}},'1 available'],
  [{componentResults:[{id:unavailableComponent.id,status:'failed'}]},'1 need attention'],
  [{sequence:{stage:'included',included:{status:'failed'}}},'Needs attention'],
 ]){
  const html=render({lastCheck:100,items:[unavailableComponent],...patch});
  assert.doesNotMatch(html,/Component update summary/);
 }
});

const partialItems=[
 {id:'a',label:'Source A',status:'check_failed',sourceUpdate:'failed',current:'a'.repeat(40),updateTier:'included',
  detail:'The working version was retained because its source download failed.'},
 {id:'c',label:'Source C',status:'check_failed',sourceUpdate:'dependency-held',current:'c'.repeat(40),updateTier:'included',
  detail:'The working version was retained because a required source could not update.'},
 {id:'b',label:'Source B',status:'current',sourceUpdate:'updated',current:'b'.repeat(40),updateTier:'included'},
];
const partialResults=partialItems.map(row=>({id:row.id,status:row.sourceUpdate,revision:row.current}));
const retainedOnly={phase:'checked',available:0,items:[partialItems[0]],
 componentResults:[partialResults[0]],
 currentStatus:{status:'action-required',action:'install',actionRequired:true,
  title:'Some components kept their working versions',
  detail:'The working components are kept. Retry installation to try the failed sources again.'}};
test('retained-only Check never installs; the projected Retry installation dispatches once only on click',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const calls=[],act=(name,args)=>calls.push({name,args}),before=structuredClone(retainedOnly);
 const mount=updates=>React.createElement(UpdateSettings,{state:state(updates),act});
 let root;
 try{
  await renderAct(async()=>{root=create(mount({...retainedOnly,currentStatus:{...retainedOnly.currentStatus,action:'sources'}}))});
  assert.deepEqual(calls,[]);
  assert.equal(root.root.findAllByProps({'data-action':'updates.install'}).length,0);
  const check=root.root.findByProps({'data-action':'updates.check'});
  assert.equal(check.props.disabled,false);
  await renderAct(async()=>check.props.onClick());
  assert.deepEqual(calls,[{name:'updates.check',args:undefined}]);
  await renderAct(async()=>root.update(mount(retainedOnly)));
  await renderAct(async()=>t.mock.timers.tick(30000));
  assert.deepEqual(calls,[{name:'updates.check',args:undefined}]);
  const install=root.root.findByProps({'data-action':'updates.install'});
  assert.equal(install.props.disabled,false);
  assert.equal(install.findByType('span').children.join(''),'Retry installation');
  assert.equal(root.root.findAllByProps({'data-recovery-action':'install'}).length,0);
  const html=render(retainedOnly);
  assert.equal((html.match(/data-action="updates.install"/g)||[]).length,1);
  assert.doesNotMatch(html,/View update diagnostics|a-update-count|[1-9] available/);
  assert.match(html,/Checking for updates does not install them/);
  assert.match(html,/Failed — working version retained/);
  assert.doesNotMatch(html,/You’re up to date/);
  await renderAct(async()=>root.root.findByProps({'data-action':'updates.check'}).props.onClick());
  assert.deepEqual(calls,[{name:'updates.check',args:undefined},{name:'updates.check',args:undefined}]);
  await renderAct(async()=>install.props.onClick());
  assert.deepEqual(calls,[{name:'updates.check',args:undefined},{name:'updates.check',args:undefined},{name:'updates.install',args:undefined}]);
  await renderAct(async()=>root.update(mount(retainedOnly)));
  await renderAct(async()=>t.mock.timers.tick(30000));
  assert.equal(calls.length,3);
  assert.deepEqual(retainedOnly,before);
 }finally{await renderAct(async()=>root?.unmount())}
});
test('non-install projections revoke retained-only Retry without interpreting unknown, stale or missing targets',async()=>{
 const calls=[],act=(name,args)=>calls.push({name,args});
 const mount=updates=>React.createElement(UpdateSettings,{state:state(updates),act});
 let root;
 try{
  await renderAct(async()=>{root=create(mount(retainedOnly))});
  assert.equal(root.root.findByProps({'data-action':'updates.install'}).props.disabled,false);
  for(const [reason,action] of [
   ['unknown outcome','diagnostics'],['stale receipt','sources'],['missing target','sources'],
   ['check required','check'],['no supported action',null],['missing action',undefined],['unrecognized action','retry'],
  ]){
   const updates={...retainedOnly,currentStatus:{...retainedOnly.currentStatus,action,detail:reason},
    diagnostics:{lastFailure:{attemptId:'old',phase:'ecosystem-prepare',status:'failed'}}};
   await renderAct(async()=>root.update(mount(updates)));
   assert.equal(root.root.findAllByProps({'data-action':'updates.install'}).length,0,reason);
   assert.doesNotMatch(JSON.stringify(root.toJSON()),/Retry installation|a-update-count/);
  }
  for(const currentStatus of [null,undefined]){
   await renderAct(async()=>root.update(mount({...retainedOnly,currentStatus})));
   assert.equal(root.root.findAllByProps({'data-action':'updates.install'}).length,0);
  }
  assert.deepEqual(calls,[]);
 }finally{await renderAct(async()=>root?.unmount())}
});
test('retained-only Retry respects existing active, queued and replacement guards',async()=>{
 const calls=[],act=(name,args)=>calls.push({name,args});
 let root;
 try{
  await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:state(retainedOnly),act}))});
  for(const patch of [
   {phase:'checking'},{phase:'staging'},{phase:'validating'},{phase:'activating'},
   {pendingApp:{}},{pendingRelease:'candidate'},{pendingSmartTools:[{previous:'tool'}]},
   {pendingReplacement:{}},{pendingRestart:{requestStatus:'uncertain'}},
   {pendingRestart:{requestStatus:'rejected'},phase:'error',error:'Restart failed'},
   {sequence:{stage:'other',nextStage:'other'},currentStatus:{...retainedOnly.currentStatus,actionRequired:false}},
   {sequence:{stage:'included',included:{issues:1}},includedCanProceed:false},
   {application:{...application,status:'update',canInstall:false}},
  ]){
   await renderAct(async()=>root.update(React.createElement(UpdateSettings,{state:state({...retainedOnly,...patch}),act})));
   const installs=root.root.findAllByProps({'data-action':'updates.install'});
   assert.ok(installs.length===0||installs.every(button=>button.props.disabled),JSON.stringify(patch));
  }
  // actionRequired is not a second eligibility classifier: the explicit action
  // alone also supports minimal canonical snapshots that omit that display flag.
  await renderAct(async()=>root.update(React.createElement(UpdateSettings,{state:state({...retainedOnly,
   currentStatus:{...retainedOnly.currentStatus,actionRequired:undefined}}),act})));
  const install=root.root.findByProps({'data-action':'updates.install'});
  assert.equal(install.props.disabled,false);
  assert.equal(install.findByType('span').children.join(''),'Retry installation');
  assert.deepEqual(calls,[]);
 }finally{await renderAct(async()=>root?.unmount())}
});
test('partial results name failed, dependency-held and promoted sources with the inventory closed',()=>{
 const html=render({phase:'installed',lastCheck:100,items:partialItems,componentResults:partialResults,currentStatus:hostStatus('action-required','Some components kept their working versions'),
  sequence:{stage:'complete',included:{status:'failed',issues:2},other:{status:'waiting'}}});
 const results=html.slice(html.indexOf('data-part="component-update-results"'),html.indexOf('data-part="update-controls"'));
 assert.match(results,/Source A<\/strong> · Failed — working version retained/);
 assert.match(results,/Source C<\/strong> · Dependency-held — working version retained/);
 assert.match(results,/Source B<\/strong> · Updated/);
 assert.match(results,/a{7}/);assert.match(results,/b{7}/);assert.match(results,/c{7}/);
 assert.match(results,/not that every running conversation has switched/);
 assert.match(html,/Some components kept their working versions/);
 assert.doesNotMatch(html,/You’re up to date|Up to date/);
 assert.doesNotMatch(html,/App release|a-app-update-status/);
});
test('component result names resolve grouped members without exposing private receipt fields',()=>{
 const privateUrl='https://credential@private.example/repo';
 const html=render({items:[{id:'group',label:'Safe grouped source',status:'check_failed',updateTier:'included',
  members:[{id:'member',package:'amplifier-provider-a',status:'check_failed',sourceUpdate:'failed'}]}],
  componentResults:[{id:'member',status:'failed',revision:'a'.repeat(40),url:privateUrl,detail:privateUrl},
   {id:privateUrl,status:'dependency-held',revision:privateUrl}]});
 assert.match(html,/amplifier-provider-a<\/strong> · Failed/);
 assert.match(html,/Component no longer listed<\/strong> · Dependency-held/);
 assert.doesNotMatch(html,/credential@|private\.example/);
});
test('staged partial results say awaiting adoption and keep duplicate installation hidden',()=>{
 const html=render({phase:'staged',includedCanProceed:true,pendingRelease:'candidate',plan:{activation:'per-worker'},currentStatus:hostStatus('working','Finishing your update'),
  items:partialItems.map(row=>row.id==='b'?{...row,status:'update',sourceUpdate:undefined}:row),
  componentResults:partialResults.map(row=>row.id==='b'?{...row,status:'awaiting-adoption'}:row),
  sequence:{stage:'included',included:{status:'available',issues:2,available:1},other:{status:'waiting'}}});
 assert.match(html,/Finishing your update/);
 assert.match(html,/Source B<\/strong> · Awaiting adoption/);
 assert.doesNotMatch(html,/Component update summary/);
 assert.doesNotMatch(html,/Source B<\/strong> · Updated|Up to date|data-action="updates.install"/);
});
test('failed tier and retained rows do not produce a competing tier summary',()=>{
 for(const included of [{status:'failed'},{status:'attention',issues:0},{status:'check_failed'}]){
  const html=render({sequence:{stage:'included',included,other:{status:'waiting'}}});
  const summary=html.slice(html.indexOf('aria-label="Component update summary"'),html.indexOf('class="a-app-update-heading"'));
  assert.equal(summary,'');
 }
 const html=render({items:partialItems,sequence:{stage:'complete',included:{status:'current',issues:0},other:{status:'waiting'}}});
 assert.doesNotMatch(html,/Component update summary|Up to date/);
});
test('host proceed decision enables independent install but never bypasses unknown app markers',async()=>{
 const base={phase:'available',includedCanProceed:true,items:[partialItems[0],{...partialItems[2],status:'update',sourceUpdate:undefined}],
  sequence:{stage:'included',included:{status:'available',issues:1,available:1}}};
 const calls=[];let root;
 try{
  await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:state(base),act:(name,args)=>calls.push({name,args})}))});
  assert.deepEqual(calls,[]);
  const install=root.root.findByProps({'data-action':'updates.install'});
  assert.equal(install.props.disabled,false);
  await renderAct(async()=>install.props.onClick());
  assert.deepEqual(calls,[{name:'updates.install',args:undefined}]);
  await renderAct(async()=>root.update(React.createElement(UpdateSettings,{state:state({...base,includedCanProceed:false}),act:()=>{}})));
  assert.equal(root.root.findByProps({'data-action':'updates.install'}).props.disabled,true);
  for(const marker of [{pendingReplacement:{}},{pendingRestart:{requestStatus:'uncertain'}}]){
   await renderAct(async()=>root.update(React.createElement(UpdateSettings,{state:state({...base,...marker,componentResults:partialResults}),act:()=>{}})));
   const buttons=root.root.findAllByProps({'data-action':'updates.install'});
   assert.ok(buttons.length===0||buttons.every(button=>button.props.disabled));
   assert.equal(root.root.findByProps({'data-action':'updates.check'}).props.disabled,true);
   assert.doesNotMatch(root.root.findByProps({'data-part':'application-update'}).findByType('h4').children.join(''),/up to date/);
  }
 }finally{await renderAct(async()=>root?.unmount())}
});


test('disabled update controls explain active component work without expanding details',()=>{
 const html=render({phase:'checking',detail:'Checking included components…',currentStatus:hostStatus('working','Checking included components'),sequence:{stage:'included',nextStage:'included',install:true}});
 const top=html.slice(0,html.indexOf('data-part="ecosystem-update-details"'));
 assert.match(top,/Checking included components/);
 assert.match(top,/id="update-action-status"/);
 assert.match(top,/aria-describedby="update-action-status"/);
 assert.doesNotMatch(top,/this page will update automatically|Return to chat|Update progress/);
 assert.match(top,/Checking…/);
});


test('older conversation source settings retain their existing inspection path',()=>{
 const items=[{id:'z',label:'org/amplifier-bundle-zebra',status:'current'}, {id:'a',label:'org/amplifier-foundation',status:'current'}, {id:'c',label:'org/amplifier-bundle-context-managed',status:'update',ref:'main',current:'aaaa',latest:'bbbb',kind:'source group',packageCount:2,cacheCopies:1,members:[{id:'cache',kind:'bundle / module'},{id:'one',package:'amplifier-context-managed',subdirectory:'modules/context',kind:'runtime dependency'},{id:'two',package:'amplifier-hooks-context',subdirectory:'modules/hooks',kind:'runtime dependency'}]}];
 const html=render({items:items.map(item=>({...item,kind:'history'}))},{maintenanceDraft:{updatesExpanded:true}});
 const full=html.slice(html.indexOf('id="historical-source-settings-list"'));
 assert.ok(full.indexOf('amplifier-foundation') < full.indexOf('context-managed'));
 assert.ok(full.indexOf('context-managed') < full.indexOf('zebra'));
 assert.match(full,/2 packages/);
 assert.match(full,/modules\/context/);
 assert.match(full,/modules\/hooks/);
 assert.match(full,/runtime dependency/);
});

test('eligible Smart Tool update keeps its action after a prior install sequence',()=>{
 const html=render({phase:'available',sequence:{stage:'other',install:true},items:[{...component,kind:'smart-tool',usage:'installed',eligible:true}]});
 assert.match(html,/data-action="updates.install"/);
 assert.doesNotMatch(html,/Ecosystem updates|Show all/);
 assert.doesNotMatch(html,/Usage unknown/);
});

test('prepared components keep duplicate install hidden and reveal retry on failure',async()=>{
 let root;
 await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:state({phase:'staged',pendingRelease:'candidate',plan:{activation:'per-worker'}}),act:()=>{}}))});
 assert.equal(root.root.findAllByProps({'data-action':'updates.install'}).length,0);
 assert.equal(root.root.findByProps({'data-action':'updates.check'}).props.disabled,true);
 await renderAct(async()=>root.update(React.createElement(UpdateSettings,{state:state({phase:'error',pendingRelease:'candidate',error:'Activation failed'}),act:()=>{}})));
 assert.equal(root.root.findByProps({'data-action':'updates.install'}).props.disabled,false);
 await renderAct(async()=>root.unmount());
});

test('an error arriving during validation is never hidden by a progress summary',()=>{
 const html=render({phase:'validating',error:'Validation stopped',currentStatus:hostStatus('action-required','Updates need attention'),diagnostics:{attemptId:'new',batch:{attemptId:'new'}},probeProgress:{attemptId:'new',completed:1,total:2}});
 const banner=html.slice(0,html.indexOf('data-part="update-controls"'));
 assert.match(banner,/Updates need attention/);assert.doesNotMatch(banner,/Finishing your update/);
});

test('runner-only wait keeps availability refresh usable without exposing unrelated work as a blocker',async()=>{
 const runner={previous:'old',runnerSource:{runnerKind:'managed-dtu-core'},runnerUpdate:'check'};
 const base={phase:'staged',pendingSmartTools:[runner],blockers:[{kind:'conversation',sessionId:'one',label:'Unrelated chat'}]};
 const calls=[];let root;
 await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:state(base),act:(name,args)=>calls.push({name,args})}))});
 const check=root.root.findByProps({'data-action':'updates.check'});
 assert.equal(check.props.disabled,false);assert.equal(check.findByType('span').children.join(''),'Check for updates');
 assert.equal(root.root.findAllByProps({'data-part':'update-blockers'}).length,0);
 await renderAct(async()=>check.props.onClick());assert.deepEqual(calls,[{name:'updates.check',args:undefined}]);
 for(const change of [{pendingRelease:'candidate'},{pendingSmartTools:[runner,{previous:'ordinary-tool'}]},{phase:'validating'}]){
  await renderAct(async()=>root.update(React.createElement(UpdateSettings,{state:state({...base,...change}),act:()=>{}})));
  assert.equal(root.root.findByProps({'data-action':'updates.check'}).props.disabled,true);
 }
 await renderAct(async()=>root.unmount());
});

test('runner wait leaves Update Amplifier actionable and retains its separate result',async()=>{
 const runner={previous:'old',runnerSource:{runnerKind:'managed-dtu-core'},runnerUpdate:'check',runnerWaiting:'unknown'};
 const updates={phase:'available',application:{status:'update',current:'0.20.205',latest:'v0.20.207'},pendingSmartTools:[runner]};
 const calls=[];let root;
 await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:state(updates),act:name=>calls.push(name)}))});
 const install=root.root.findByProps({'data-action':'updates.install'});
 assert.equal(install.props.disabled,false);
 assert.equal(root.root.findByProps({'data-action':'updates.check'}).props.disabled,false);
 assert.equal(root.root.findAllByProps({'aria-label':'Smart Tool update results'}).length,1);
 await renderAct(async()=>install.props.onClick());assert.deepEqual(calls,['updates.install']);
 await renderAct(async()=>root.unmount());
});


test('prepared source mismatch explains preservation and exports only mismatch field names',async()=>{
 const failure={id:'mismatch',attemptId:'candidate',phase:'ecosystem-validation',status:'failed',
  errorType:'ValueError',reason:'runtime-installed-source-mismatch',package:'amplifier-foundation',
  resolutionMismatches:['revision','private/source', {path:'/private/cache'},'revision'],
  expectedRevision:'a'.repeat(40),observedRevision:'b'.repeat(40),
  path:'/private/cache',message:'credential-bearing failure'};
 const diagnostics={attemptId:'candidate',lastFailure:failure,events:[failure]};
 const html=await renderOpenLog({phase:'error',diagnostics});
 assert.match(html,/amplifier-foundation/);
 assert.match(html,/component changed to a different source during update preparation/);
 assert.match(html,/kept the current components active/);
 assert.match(html,/share the update details/);
 assert.match(html,/Expected revision a{12}/);
 assert.match(html,/Found revision b{12}/);
 const exported=JSON.parse(diagnosticReceipt(diagnostics));
 assert.deepEqual(exported.lastFailure.resolutionMismatches,['revision']);
 assert.deepEqual(exported.events[0].resolutionMismatches,['revision']);
 assert.equal(exported.lastFailure.expectedRevision,'a'.repeat(40));
 assert.equal(exported.lastFailure.observedRevision,'b'.repeat(40));
 assert.doesNotMatch(JSON.stringify(exported),/private|credential/);
});

test('authored constraint names the source check without claiming local edits',async()=>{
 const failure={id:'constraint',attemptId:'candidate',phase:'ecosystem-source-preflight',status:'failed',
  reason:'runtime-source-constraint',package:'amplifier-foundation'};
 const diagnostics={attemptId:'candidate',lastFailure:failure,events:[failure]};
 const html=await renderOpenLog({phase:'error',diagnostics});
 assert.match(html,/amplifier-foundation/);
 assert.match(html,/protected package source declaration conflicts with the checked update/);
 assert.match(html,/Unchanged automatic attempts are paused/);
 assert.match(html,/does not establish local edits/);
 assert.doesNotMatch(html,/Local source changes or an explicit dependency override were preserved/);
 const receipt=JSON.parse(diagnosticReceipt(diagnostics));
 assert.equal(receipt.lastFailure.reason,'runtime-source-constraint');
});


test('current component status offers explicit details without opening them',()=>{
 const initial=state({phase:'checked',sequence:{stage:'complete'},currentStatus:{
  status:'protected',title:'Component source needs review',detail:'Current source conflict.',actionRequired:true,action:'sources'}});
 initial.attention={items:[{id:'updates:current',page:'updates',actionRequired:true,read:true,
  title:'Component source needs review',detail:'Current source conflict.'}]};
 const html=renderToStaticMarkup(React.createElement(UpdateSettings,{state:initial,act:()=>{}}));
 assert.doesNotMatch(html,/data-part="ecosystem-update-details" open=""/);
 assert.match(html,/Advanced details · update issue/);
 assert.match(html,/Component source needs review/);
 assert.match(html,/View details/);
 assert.doesNotMatch(html,/You’re up to date|Ready for new work/);
});
test('batch internals stay in diagnostics without altering the canonical receipt',()=>{
 const components=Array.from({length:8},(_,i)=>`component-${i+1}`);
 const batch={attemptId:'batch',kind:'ecosystem',tier:'other',components,componentCount:8,startedAt:1};
 const updates={phase:'validating',sequence:{stage:'other'},diagnostics:{attemptId:'batch',batch,
  completedBatches:[{...batch,attemptId:'complete',completedAt:2}]}};
 const before=JSON.stringify(updates),html=render(updates);
 assert.doesNotMatch(html,/Current batch|Installation history|component-[1-8]/);
 assert.equal(JSON.stringify(updates),before);
});

test('failed optional tool preserves retry and skip while app check and installation remain usable',async()=>{
 const failed={previous:'stories-old',resultId:'stories-attempt',failure:{reason:'smart-tool-update-failed'}};
 const calls=[];let root;
 const act=(name,args)=>calls.push([name,args]);
 await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:state({phase:'error',error:'Tool update failed',pendingSmartTools:[failed]}),act}))});
 assert.equal(root.root.findByProps({'data-action':'updates.check'}).props.disabled,false);
 const available={phase:'available',application:{status:'update',current:'0.20.205',latest:'v0.20.207'},pendingSmartTools:[failed]};
 await renderAct(async()=>root.update(React.createElement(UpdateSettings,{state:state(available),act})));
 for(const name of ['updates.install','updates.check','updates.smartToolRetry','updates.smartToolSkip']){
  const button=root.root.findByProps({'data-action':name});assert.equal(button.props.disabled,false);
  await renderAct(async()=>button.props.onClick());
 }
 assert.deepEqual(calls,[['updates.install',undefined],['updates.check',undefined],['updates.smartToolRetry',{id:'stories-attempt'}],['updates.smartToolSkip',{id:'stories-attempt'}]]);
 await renderAct(async()=>root.update(React.createElement(UpdateSettings,{state:state({...available,phase:'app-staged',pendingApp:{latest:'v0.20.207'}}),act})));
 assert.equal(root.root.findByProps({'data-action':'updates.check'}).props.disabled,false);
 assert.equal(root.root.findAllByProps({'data-action':'updates.install'}).length,0);
 await renderAct(async()=>root.unmount());
});


const interruptedPreparation={phase:'checked',initialPreparation:true,
 sequence:{stage:'included',nextStage:'other',install:true},
 currentStatus:{status:'action-required',actionRequired:true,action:'install',
  title:'Preparation needs attention',detail:'Preparation was interrupted. Try installation again.'}};
test('interrupted preparation with stale next stage offers usable recovery after reload',async()=>{
 for(const action of ['install','check','diagnostics','sources']){
  const updates=JSON.parse(JSON.stringify({...interruptedPreparation,
   currentStatus:{...interruptedPreparation.currentStatus,action}}));
  const before=structuredClone(updates),calls=[];let root;
  try{
   await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:state(updates),act:(...args)=>calls.push(args)}))});
   assert.deepEqual(calls,[]);
   assert.doesNotMatch(JSON.stringify(root.toJSON()),/Finishing update|Finishing your update/);
   const checks=root.root.findAllByProps({'data-action':'updates.check'});
   assert.ok(checks.length>0);
   for(const button of checks)assert.ok(!button.props.disabled);
   await renderAct(async()=>checks[0].props.onClick());
   assert.equal(calls[0][0],'updates.check');
   if(action==='install'){
    const retry=root.root.findByProps({'data-action':'updates.install'});
    assert.equal(retry.props.disabled,false);
    assert.equal(retry.findByType('span').children.join(''),'Retry installation');
    await renderAct(async()=>retry.props.onClick());
    assert.equal(calls[1][0],'updates.install');
   }else if(['diagnostics','sources'].includes(action)){
    const recovery=root.root.findByProps({'data-recovery-action':action});
    assert.ok(!recovery.props.disabled);
    await renderAct(async()=>recovery.props.onClick());
    assert.equal(root.root.findByProps({'data-part':'ecosystem-update-details'}).props.open,true);
    assert.equal(calls.length,1,'Opening details is local, not a persisted view preference');
   }
   assert.deepEqual(updates,before);
  }finally{await renderAct(async()=>root?.unmount())}
 }
});
test('action-required recovery does not bypass genuine live work, queued effects or replacement',async()=>{
 for(const patch of [
  {phase:'checking'},{phase:'staging'},{phase:'validating'},{phase:'activating'},
  {pendingRelease:'candidate'},{pendingSmartTools:[{previous:'tool'}]},
  {pendingApp:{featureSelection:{requestId:'chosen'}}},
  {pendingRestart:{requestStatus:'uncertain'}},{pendingReplacement:{}},
 ]){
  for(const action of ['check','install']){
   const updates={...interruptedPreparation,...patch,
    currentStatus:{...interruptedPreparation.currentStatus,action}};
   let root;
   try{
    await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:state(updates),act:()=>{}}))});
    for(const button of root.root.findAllByProps({'data-action':'updates.check'})){
     assert.equal(button.props.disabled,true,JSON.stringify({patch,action}));
    }
    const installs=root.root.findAllByProps({'data-action':'updates.install'});
    assert.ok(installs.length===0||installs.every(button=>button.props.disabled));
   }finally{await renderAct(async()=>root?.unmount())}
  }
 }
});

test('current health stays quiet with historical failures and saved review receipts',async()=>{
 const original={id:'a'.repeat(32),attemptId:'b'.repeat(32),kind:'ecosystem',phase:'ecosystem-runtime-lock',status:'failed',at:1};
 const diagnostics={attemptId:'c'.repeat(32),lastFailure:original,events:[original],
  activeFailures:{old:{id:'old',latest:original,occurrences:39}},
  failureDispositions:[{id:'reviewed',target:'updates:failure:ecosystem:old',at:2,occurrences:1,
   status:'acknowledged-uncertainty',recoveryVerified:false,latestFailure:original}]};
 const before=structuredClone(diagnostics),calls=[];let root;
 try{
  const updates={phase:'checked',sequence:{stage:'complete'},diagnostics,
   currentStatus:{status:'current',title:'You’re up to date',detail:'Amplifier is ready.',actionRequired:false}};
  const initial=state(updates);
  await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:initial,act:(...args)=>calls.push(args)}))});
  const text=JSON.stringify(root.toJSON());
  assert.match(text,/You’re up to date/);
  assert.doesNotMatch(text,/Mark as reviewed|Close unresolved notice|Reviewed component notices|Closed notices|Previous failed attempts|Last recorded failure|Unresolved component/);
  assert.doesNotMatch(text,new RegExp(original.attemptId));
  assert.equal(root.root.findByProps({'data-part':'ecosystem-update-details'}).props.open,false);
  assert.deepEqual(calls,[]);
  const opened={...initial,view:{maintenanceDraft:{updateDiagnosticsExpanded:true}}};
  await renderAct(async()=>root.update(React.createElement(UpdateSettings,{state:opened,act:(...args)=>calls.push(args)})));
  assert.equal(root.root.findByProps({'data-part':'ecosystem-update-details'}).props.open,false,'Saved preferences do not open Advanced details');
  assert.equal(diagnosticToggle(root).props['aria-expanded'],false,'The log also starts collapsed');
  await renderAct(async()=>root.root.findByProps({'data-part':'ecosystem-update-details'}).props.onToggle({currentTarget:{open:true}}));
  await renderAct(async()=>diagnosticToggle(root).props.onClick());
  assert.match(JSON.stringify(root.toJSON()),/Previous failed attempts/);
  assert.equal(root.root.findAllByType('textarea').length,0);
  const receipt=JSON.parse(diagnosticReceipt(diagnostics));
  assert.deepEqual(receipt.lastFailure,original);
  assert.equal(receipt.previousAttempts[0].occurrences,39);
  assert.equal(receipt.failureDispositions[0].recoveryVerified,false);
  assert.deepEqual(diagnostics,before);assert.deepEqual(calls,[]);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('current failure stays actionable while old failure details require deliberate inspection',async()=>{
 const old={id:'old',attemptId:'a'.repeat(32),kind:'ecosystem',phase:'ecosystem-runtime-lock',status:'failed'};
 const updates={phase:'error',error:'Current download failed.',diagnostics:{attemptId:'new',lastFailure:old,events:[old]},
  currentStatus:{status:'action-required',title:'Update could not finish',detail:'Check your connection and try again.',
   actionRequired:true,action:'check',failureAttemptId:old.attemptId,failurePhase:old.phase,failureKind:'ecosystem'}};
 const calls=[];let root;
 try{
  await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:state(updates),act:(...args)=>calls.push(args)}))});
  const text=JSON.stringify(root.toJSON());
  assert.match(text,/Update could not finish|Check your connection and try again/);
  assert.doesNotMatch(text,/Mark as reviewed|Last recorded failure|ecosystem runtime lock|Current download failed/);
  assert.doesNotMatch(text,new RegExp(old.attemptId));
  assert.equal(root.root.findByProps({'data-part':'ecosystem-update-details'}).props.open,false);
  const check=root.root.findByProps({'data-action':'updates.check'});
  assert.equal(check.props.disabled,false);await renderAct(async()=>check.props.onClick());
  assert.deepEqual(calls,[['updates.check']]);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('one channel choice preserves saved preference and uses ordinary settings action',async()=>{
 const calls=[];let root;
 await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:state(),act:(...args)=>calls.push(args)}))});
 const select=root.root.findByProps({id:'update-channel'});
 assert.equal(select.props.value,'recommended');
 assert.deepEqual(select.findAllByType('option').map(o=>o.props.value),['recommended','preview','experimental']);
 assert.deepEqual(calls,[]);
 await renderAct(async()=>select.props.onChange({target:{value:'preview'}}));
 assert.deepEqual(calls,[['settings.update',{patch:{updates:{channel:'preview'}}}]]);
 await renderAct(async()=>root.update(React.createElement(UpdateSettings,{state:{...state(),settings:{updates:{channel:'experimental'}}},act:()=>{}})));
 assert.equal(root.root.findByProps({id:'update-channel'}).props.value,'experimental');
 await renderAct(async()=>root.unmount());
});

test('channel selector stays usable while an update is staged or waiting, and disables during active handoffs or in-flight update actions',async()=>{
 const target={hostInstanceId:'host-1',revision:'a'.repeat(40),generation:'b'.repeat(32),attemptId:'attempt-1'};
 const stagedHtml=render({phase:'app-staged',pendingApp:{...target,version:'1.2.3'}});
 assert.doesNotMatch(stagedHtml,/<select id="update-channel"[^>]*disabled=""/);
 const waitingHtml=render({phase:'app-staged',pendingApp:{...target,version:'1.2.3'},
  updateAction:{target,phase:'waiting',impact:'host-restart',canApply:false,canWait:false,canSuspend:false,canCancelWait:true,blockingWorkCount:1,requestId:'wait-1',cancelTarget:{...target,requestId:'wait-1'}}});
 assert.doesNotMatch(waitingHtml,/<select id="update-channel"[^>]*disabled=""/);
 for(const patch of [
  {phase:'staging'},
  {phase:'validating'},
  {phase:'activating'},
  {activation:'starting'},
  {applicationCheckPending:true},
  {pendingRestart:{version:'1.2.3'}},
  {pendingReplacement:{attemptId:'unknown'}},
  {safeUpdateStatus:{phase:'waiting',waiting:1,queued:0}},
  {phase:'app-staged',pendingApp:{...target,version:'1.2.3',featureSelection:{requestId:'f1'}}},
 ]){
  const html=render(patch);
  assert.match(html,/<select id="update-channel"[^>]*disabled=""/,JSON.stringify(patch));
 }
 // While an UpdateAction request (e.g. waitForIdle) is unresolved, channel select stays disabled.
 let resolveAction,root;
 const pendingUpdates={phase:'app-staged',pendingApp:{...target,version:'1.2.3'},
  updateAction:{target,phase:'ready',impact:'host-restart',canApply:true,canWait:false,canSuspend:false,canCancelWait:false,blockingWorkCount:0}};
 function Harness(){
  const operation=useUpdateAction({updates:pendingUpdates,act:()=>new Promise(resolve=>{resolveAction=resolve})});
  return React.createElement(UpdateActionContext.Provider,{value:operation},React.createElement(UpdateSettings,{state:state(pendingUpdates),act:()=>{}}));
 }
 try{
  await renderAct(async()=>{root=create(React.createElement(Harness))});
  assert.equal(root.root.findByProps({id:'update-channel'}).props.disabled,false);
  const updateButton=root.root.findAllByType('button').find(b=>b.children?.includes?.('Update Amplifier')||JSON.stringify(b.props.children).includes('Update Amplifier'));
  await renderAct(async()=>{updateButton.props.onClick()});
  assert.equal(root.root.findByProps({id:'update-channel'}).props.disabled,true);
  await renderAct(async()=>{resolveAction({accepted:true,requestId:'wait-in-flight'})});
 }finally{await renderAct(async()=>root?.unmount())}
});

test('current channel lag uses server detail and never pretends to downgrade',()=>{
 const detail='This installation is newer than this channel. Updates will resume when it catches up.';
 const checked={...application,channel:'recommended',releaseBehind:true,detail};
 const html=render({application:checked,sequence:{stage:'complete'}});
 assert.match(html,/data-part="update-channel-status"[^>]*>This installation is newer than this channel/);
 assert.ok(html.indexOf('data-part="update-channel-status"')<html.indexOf('data-part="ecosystem-update-details"'));
 const changed=renderToStaticMarkup(React.createElement(UpdateSettings,{state:{...state({application:checked}),settings:{updates:{channel:'preview'}}},act:()=>{}}));
 assert.doesNotMatch(changed,/data-part="update-channel-status"/);
 assert.match(changed,/<option value="preview" selected="">Preview<\/option>/);
});

test('an unavailable launcher keeps its actual installation guidance',()=>{
 const detail='This installation needs a launcher update. Run the installer again; your chats will be kept.';
 const html=render({application:{...application,status:'update',canInstall:false,detail},
  currentStatus:hostStatus('available','Updates available')});
 assert.match(html,/This installation needs a launcher update/);
 assert.doesNotMatch(html,/development preview/);
 assert.match(html,/<button class="a-primary" disabled=""[^>]*data-action="updates.install"/);
});

test('repair stays an external installer guide and never sends an update action',async()=>{
 const calls=[];let root;
 await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:state({phase:'error',error:'Update failed'}),act:(...args)=>calls.push(args)}))});
 const links=root.root.findAllByType('a').filter(link=>link.props.children==='Repair Amplifier');
 assert.equal(links.length,1);
 assert.equal(links[0].props.href,'https://github.com/microsoft/amplifier-unified/blob/main/docs/RESET.md');
 assert.equal(links[0].props.target,'_blank');
 assert.equal(links[0].props.onClick,undefined);
 assert.equal(links[0].props['data-action'],undefined);
 assert.deepEqual(calls,[]);
 await renderAct(async()=>root.unmount());
});

test('live 4-step progress strip tracks Check, Download, Verify and Restart inside the hero card',()=>{
 const stagingHtml=render({phase:'staging',currentStatus:hostStatus('working','Updating Amplifier','Downloading release…')});
 assert.match(stagingHtml,/aria-label="Update progress"/);
 assert.match(stagingHtml,/data-step="done">[^<]*<span[^>]*><\/span><span>Check<\/span>/);
 assert.match(stagingHtml,/data-step="active">[^<]*<span[^>]*><\/span><span>Download<\/span>/);
 assert.match(stagingHtml,/Downloading\u2026/);
 const validatingHtml=render({phase:'validating',currentStatus:hostStatus('working','Updating Amplifier','Verifying release…')});
 assert.match(validatingHtml,/data-step="active">[^<]*<span[^>]*><\/span><span>Verify<\/span>/);
 assert.match(validatingHtml,/Verifying\u2026/);
});

test('bundle integrity failure surfaces Repair installation and Copy diagnostics in the hero card',async()=>{
 const nativeCalls=[];
 const native={available:true,pending:'',state:{deviceName:'This Mac',appVersion:'0.1.27',connectedHost:{id:'local',name:'This Mac',isLocal:true,available:true},localService:{state:'running',summary:'Running',canRepair:true},updates:{summary:'OK',canCheck:true,canUpdate:false,canFinish:false,automatic:true}},perform:async(action,args)=>{nativeCalls.push({action,args})}};
 const failedUpdates={phase:'error',error:'Extra files were found inside the current installation.',
  application:{...application,status:'update',latest:'v0.143.8'},
  diagnostics:{attemptId:'a'.repeat(32),lastFailure:{id:'f1',attemptId:'a'.repeat(32),phase:'target-discovery',status:'failed',reason:'bundle-unlisted-file',errorType:'ValueError'}},
  currentStatus:hostStatus('action-required','Update could not finish','Extra files were found inside the current installation.')};
 let root;
 await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:state(failedUpdates),act:()=>({accepted:true,result:{}}),native,nativeSettings:true}))});
 const repairBtn=root.root.findAllByType('button').find(b=>b.findAllByType('span').some(s=>s.children.join('')==='Repair installation\u2026'));
 assert.ok(repairBtn,'Repair installation button appears in hero card');
 assert.equal(root.root.findByProps({'data-part':'ecosystem-update-details'}).props.open,false,'Advanced details stays collapsed');
 await renderAct(async()=>{await repairBtn.props.onClick()});
 assert.deepEqual(nativeCalls,[{action:'repair',args:undefined}]);
 await renderAct(async()=>root.unmount());
});

test('UpdateDiagnostics collapses started events without commandId when the same phase completes',async()=>{
 const attemptId='a'.repeat(32);
 const diagState=state({diagnostics:{attemptId,events:[
  {id:'e1',attemptId,kind:'application',phase:'stage',status:'started',at:1},
  {id:'e2',attemptId,kind:'application',phase:'candidate-artifact',status:'started',commandId:'c1',at:2},
  {id:'e3',attemptId,kind:'application',phase:'candidate-artifact',status:'succeeded',commandId:'c1',durationMs:500,at:3},
  {id:'e4',attemptId,kind:'application',phase:'stage',status:'succeeded',observedVersion:'0.143.8',at:4},
 ]}});
 diagState.view={maintenanceDraft:{updateDiagnosticsExpanded:true}};
 const html=await renderOpenLog(diagState.updates);
 assert.doesNotMatch(html,/>Running<\/span>/);
 assert.match(html,/Prepare application update/);
 assert.match(html,/Found 0\.143\.8/);
});

test('desktopUpdateNotice never shows a false desktop update banner for macOS idle canUpdate flag',()=>{
 assert.equal(desktopUpdateNotice({summary:'Application is up to date\nDesktop app is up to date.',canCheck:true,canUpdate:true,canFinish:false},true,'This Mac'),null);
 assert.equal(desktopUpdateNotice({summary:'Checking Amplifier updates\u2026\nDesktop app updates have not been checked.',canCheck:true,canUpdate:true,canFinish:false},true,'This Mac'),null);
 assert.equal(desktopUpdateNotice({summary:'The local service is stopped or unavailable. Desktop updates remain available; Start or Repair stays separate.\nDesktop app is up to date.',canCheck:true,canUpdate:true,canFinish:false},true,'This Mac'),null);
 assert.equal(desktopUpdateNotice({summary:'No desktop app update available',canCheck:true,canUpdate:true,canFinish:false},true,'This Mac'),null);
 const available=desktopUpdateNotice({summary:'Application is up to date\nAn app update is available.',canCheck:true,canUpdate:true,canFinish:false},true,'This Mac');
 assert.equal(available?.ready,false);
 assert.equal(available?.button,'Update desktop app');
 assert.equal(available?.action,'update-install');
 const finish=desktopUpdateNotice({summary:'Reopen Amplifier to finish',canFinish:true,canRefresh:true},true,'This computer');
 assert.equal(finish?.ready,true);
 assert.equal(finish?.button,'Reopen to finish');
 assert.equal(finish?.action,'update-install');
 const postponed=desktopUpdateNotice({summary:'Active chat\nChoose Amplifier \u2192 Continue Update when you\u2019re ready.',canCheck:true,canUpdate:true},true,'This Mac');
 assert.equal(postponed?.ready,true);
 assert.equal(postponed?.button,'Reopen to finish');
});

test('Check for updates does not trigger macOS Sparkle popup while Advanced details retains manual desktop check',async()=>{
 const calls=[],nativeCalls=[];
 const native={available:true,pending:'',state:{deviceName:'This Mac',appVersion:'0.1.27',connectedHost:{id:'local',name:'This Mac',isLocal:true,available:true},localService:{state:'running',summary:'Running',canRepair:true},updates:{summary:'Application is up to date\nDesktop app is up to date.',canCheck:true,canUpdate:true,canFinish:false,automatic:true}},perform:async(action,args)=>{nativeCalls.push({action,args})}};
 let root;
 await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:state({currentStatus:hostStatus('current','Application is up to date')}),act:(...args)=>{calls.push(args);return {accepted:true,result:{}}},native,nativeSettings:true}))});
 assert.equal(root.root.findAllByType('button').some(b=>b.children?.includes?.('Update desktop app')),false,'No false desktop update banner');
 await renderAct(async()=>{await root.root.findByProps({'data-action':'updates.check'}).props.onClick()});
 assert.deepEqual(calls,[['updates.check']]);
 assert.deepEqual(nativeCalls,[]);
 const desktopCheck=root.root.findByProps({'data-part':'desktop-app-update'}).findByType('button');
 await renderAct(async()=>{await desktopCheck.props.onClick()});
 assert.deepEqual(nativeCalls,[{action:'update-check',args:undefined}]);
 await renderAct(async()=>root.unmount());
});

test('quick checks keep the hero structure stable across acknowledgement and delayed server state',async()=>{
 let root,finish;
 const calls=[],act=action=>{calls.push(action);return new Promise(resolve=>finish=resolve)};
 const initial={phase:'checked',lastCheck:100,lastAttempt:'old',currentStatus:hostStatus('current','You’re up to date','Amplifier is ready.')};
 const mount=updates=>React.createElement(UpdateSettings,{state:state(updates),act});
 const hero=()=>root.root.findByProps({'data-part':'application-update'});
 const shape=node=>node.type==='svg'?['svg']:[typeof node.type==='string'?node.type:'component',...node.children.filter(child=>typeof child!=='string').map(shape)];
 const check=()=>root.root.findByProps({'data-action':'updates.check'});
 try{
  await renderAct(async()=>{root=create(mount(initial))});
  const before=shape(hero());
  let pending;
  await renderAct(async()=>{pending=check().props.onClick()});
  assert.equal(check().props.disabled,true);
  assert.deepEqual(shape(hero()),before,'No progress strip, Return to chat or caption mounts for a check');
  await renderAct(async()=>{finish({accepted:true});await pending});
  assert.equal(check().props.disabled,true,'HTTP acknowledgement must not collapse the pending check');
  assert.match(JSON.stringify(hero().toJSON?.()||root.toJSON()),/Checking/);
  await renderAct(async()=>root.update(mount({...initial,phase:'checking',currentStatus:hostStatus('working','Checking for updates','Checking the latest release.')})));
  assert.deepEqual(shape(hero()),before);
  await renderAct(async()=>root.update(mount({...initial,lastCheck:101})));
  assert.equal(check().props.disabled,false);
  assert.deepEqual(shape(hero()),before);
  assert.deepEqual(calls,['updates.check']);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('local check feedback settles on failure, changed attempt, or bounded fallback, never on a stale timestamp',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 for(const result of ['rejected','thrown','timestamp','attempt','phase','timeout']){
  let root;
  const initial={phase:'checked',lastCheck:100,lastAttempt:'previous'};
  const act=()=>result==='thrown'?Promise.reject(Error('Offline')):Promise.resolve({accepted:result!=='rejected'});
  const mount=updates=>React.createElement(UpdateSettings,{state:state(updates),act});
  try{
   await renderAct(async()=>{root=create(mount(initial))});
   const check=()=>root.root.findByProps({'data-action':'updates.check'});
   await renderAct(async()=>{
    if(result==='thrown')await assert.rejects(check().props.onClick(),/Offline/);
    else await check().props.onClick();
   });
   if(['rejected','thrown'].includes(result)){assert.equal(check().props.disabled,false);continue}
   assert.equal(check().props.disabled,true,'Old lastCheck/lastAttempt do not end this check');
   if(result==='timestamp')await renderAct(async()=>root.update(mount({...initial,lastCheck:101})));
   if(result==='attempt')await renderAct(async()=>root.update(mount({...initial,lastAttempt:'new'})));
   if(result==='phase')await renderAct(async()=>root.update(mount({...initial,phase:'error'})));
   if(result==='timeout')await renderAct(async()=>t.mock.timers.tick(15000));
   assert.equal(check().props.disabled,false,result);
  }finally{await renderAct(async()=>root?.unmount())}
 }
});

test('an accepted installation keeps progress mounted until server activity takes over',async()=>{
 let root;
 const initial={phase:'available',application:{...application,status:'update',latest:'v0.6.4'}};
 const mount=updates=>React.createElement(UpdateSettings,{state:state(updates),act:async()=>({accepted:true})});
 try{
  await renderAct(async()=>{root=create(mount(initial))});
  await renderAct(async()=>root.root.findByProps({'data-action':'updates.install'}).props.onClick());
  assert.equal(root.root.findAllByProps({'aria-label':'Update progress'}).length,1,'Acknowledgement does not collapse local Download progress');
  assert.equal(root.root.findByProps({'data-action':'updates.check'}).props.disabled,true);
  await renderAct(async()=>root.update(mount({...initial,phase:'staging'})));
  assert.equal(root.root.findAllByProps({'aria-label':'Update progress'}).length,1,'Server Download progress replaces local progress without unmounting');
  await renderAct(async()=>root.update(mount({phase:'installed',lastCheck:101})));
  assert.equal(root.root.findAllByProps({'aria-label':'Update progress'}).length,0);
  assert.equal(root.root.findByProps({'data-action':'updates.check'}).props.disabled,false);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('Advanced details never auto-opens on saved state, new failures, recovery or failed copy',async()=>{
 let root;
 const calls=[],act=(...args)=>{calls.push(args);return {accepted:false}};
 const mount=updates=>React.createElement(UpdateSettings,{state:{...state(updates),view:{maintenanceDraft:{updatesExpanded:true,updateDiagnosticsExpanded:true}}},act});
 try{
  await renderAct(async()=>{root=create(mount({}))});
  const details=()=>root.root.findByProps({'data-part':'ecosystem-update-details'});
  assert.equal(details().props.open,false);
  const failed={phase:'error',currentStatus:hostStatus('action-required','Update needs attention','Copy diagnostics.','diagnostics')};
  await renderAct(async()=>root.update(mount(failed)));
  assert.equal(details().props.open,false);
  const copy=root.root.findByProps({'data-part':'application-update'}).findAllByType('button').find(button=>button.findAllByType('span').some(span=>span.children.join('')==='Copy diagnostics'));
  await renderAct(async()=>copy.props.onClick());
  assert.equal(details().props.open,false);
  await renderAct(async()=>root.root.findByProps({'data-recovery-action':'diagnostics'}).props.onClick());
  assert.equal(details().props.open,true);
  await renderAct(async()=>details().props.onToggle({currentTarget:{open:false}}));
  await renderAct(async()=>root.update(mount({phase:'checked'})));
  await renderAct(async()=>root.update(mount({...failed,currentStatus:{...failed.currentStatus,action:'sources'}})));
  assert.equal(details().props.open,false,'Even a new source issue does not reopen the disclosure');
  assert.deepEqual(calls,[['updates.diagnostics']]);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('advanced content keeps support controls and drops redundant operational inventory',()=>{
 const html=render({phase:'checked',lastCheck:100,items:[component],adoption:{pendingWorkers:3},checkTiming:{elapsedMs:1234,requests:10,cached:2}});
 const details=html.slice(html.indexOf('data-part="ecosystem-update-details"'));
 assert.match(details,/Copy diagnostics|Save diagnostics/);
 assert.doesNotMatch(details,/App release|confirmed-application-result|Update order|configurations:|Current batch|Installation history|conversation workers|Fixed versions|Update preferences|Component update summary|Last check:|Ecosystem updates|Other cached sources|Show all|textarea/);
});

test('in-app check silently checks desktop updates only with explicit native capability and no pending native action',async()=>{
 for(const canCheckSilently of [undefined,false,true])for(const pending of ['', 'repair']){
  const calls=[],nativeCalls=[];
  const native={pending,state:{deviceName:'This Mac',updates:{canCheck:true,canCheckSilently}},perform:async action=>{nativeCalls.push(action)}};
  let root;
  try{
   await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:state(),native,act:action=>{calls.push(action);return {accepted:false}}}))});
   await renderAct(async()=>root.root.findByProps({'data-action':'updates.check'}).props.onClick());
   assert.deepEqual(calls,['updates.check']);
   assert.deepEqual(nativeCalls,canCheckSilently===true&&!pending?['update-check-silent']:[]);
  }finally{await renderAct(async()=>root?.unmount())}
 }
});

test('explicit native desktop check in this window shows Checking immediately in the Updates hero',async()=>{
 const native={pending:'update-check',state:{deviceName:'This Mac',connectedHost:{isLocal:true},updates:{canCheck:true,summary:'Checking app updates\u2026'}}};
 let root;
 try{
  await renderAct(async()=>{root=create(React.createElement(UpdateSettings,{state:state(),native,act:()=>{}}))});
  const html=JSON.stringify(root.toJSON());
  assert.match(html,/Checking for updates/);
  assert.match(html,/Checking\u2026/);
  assert.equal(root.root.findByProps({'data-action':'updates.check'}).props.disabled,true);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('desktopUpdateNotice keeps install/reopen progress visible without leaking cross-window checking spinners',()=>{
 const starting=desktopUpdateNotice({summary:'Starting Amplifier update\u2026\nAn app update is available.',canCheck:false,canUpdate:false,canFinish:false},true,'This Mac');
 assert.equal(starting?.working,true);
 assert.match(starting?.message||'',/Starting desktop app update/);
 // Broadcast passive checking summaries must NOT bleed a checking spinner into unrelated windows.
 assert.equal(desktopUpdateNotice({summary:'Checking app updates\u2026',canCheck:false,canUpdate:false,canFinish:false},false,'Brian\u2019s MacBook Pro'),null);
 assert.equal(desktopUpdateNotice({summary:'Application is up to date\nReading this installation\u2019s update channel\u2026',canCheck:false,canUpdate:false,canFinish:false},true,'This Mac'),null);
 // Explicit Check desktop app click in this window still shows checking progress.
 const explicitCheck=desktopUpdateNotice({summary:'Checking app updates\u2026',canCheck:false,canUpdate:false,canFinish:false},false,'Brian\u2019s MacBook Pro','update-check');
 assert.equal(explicitCheck?.working,true);
 assert.match(explicitCheck?.message||'',/Checking desktop app update on Brian\u2019s MacBook Pro/);
 const reopening=desktopUpdateNotice({summary:'Reopening Amplifier to finish the update\u2026',canCheck:false,canUpdate:false,canFinish:false},true,'This Mac');
 assert.equal(reopening?.working,true);
 assert.equal(reopening?.ready,true);
 assert.equal(reopening?.button,undefined);
 const pendingClick=desktopUpdateNotice({summary:'Application is up to date\nAn app update is available.',canCheck:true,canUpdate:true,canFinish:false},true,'This Mac','update-install');
 assert.equal(pendingClick?.working,true);
 assert.match(pendingClick?.message||'',/Starting desktop app update/);
 assert.equal(desktopUpdateNotice({summary:'Application is up to date\nDesktop app is up to date.',canCheck:true,canUpdate:true,canFinish:false},true,'This Mac'),null);
 assert.equal(desktopUpdateNotice({summary:'The app update did not finish. You can check again.',canCheck:true,canUpdate:false,canFinish:false},true,'This Mac'),null);
});

test('clicking Check desktop app keeps checking progress visible after bridge returns until Sparkle settles',async()=>{
 const calls=[];
 const makeNative=(pending,updates,isLocal=false)=>({
  available:true,pending,
  state:{deviceName:'Brian\u2019s MacBook Pro',appVersion:'0.1.39',connectedHost:{id:isLocal?'local':'remote',name:isLocal?'Brian\u2019s MacBook Pro':'Spark-2',isLocal,available:true},localService:{state:'running',summary:'Running',canRepair:true},updates},
  perform:async action=>{calls.push(action)},
 });
 let root;
 const mount=native=>React.createElement(UpdateSettings,{state:state({currentStatus:hostStatus('current','Application is up to date')}),act:()=>{},native,nativeSettings:true});
 try{
  await renderAct(async()=>{root=create(mount(makeNative('',{summary:'Desktop app is up to date.',canCheck:true,canUpdate:false,canFinish:false},false)))});
  const btn=root.root.findByProps({'data-part':'desktop-app-update'}).findByType('button');
  await renderAct(async()=>{btn.props.onClick()});
  assert.deepEqual(calls,['update-check']);
  // Real macOS flow: bridge returns immediately (pending='') while Sparkle runs asynchronously (canCheck=false, summary='Checking app updates…').
  await renderAct(async()=>{root.update(mount(makeNative('',{summary:'Checking app updates\u2026',canCheck:false,canUpdate:false,canFinish:false},false)))});
  const callout=root.root.findByProps({'data-part':'desktop-update-callout'});
  assert.equal(callout.props['data-state'],'working');
  assert.match(JSON.stringify(root.toJSON()),/Checking desktop app update on Brian\u2019s MacBook Pro/);
  // Desktop-app row stays mounted and disabled while Sparkle is running.
  assert.equal(root.root.findByProps({'data-part':'desktop-app-update'}).findByType('button').props.disabled,true);
  // Once Sparkle finishes, checking clears cleanly.
  await renderAct(async()=>{root.update(mount(makeNative('',{summary:'Desktop app is up to date.',canCheck:true,canUpdate:false,canFinish:false},false)))});
  assert.equal(root.root.findAllByProps({'data-part':'desktop-update-callout'}).length,0);
  assert.equal(root.root.findByProps({'data-part':'desktop-app-update'}).findByType('button').props.disabled,false);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('broadcast desktop check from another window does not hijack local or remote hero status',async()=>{
 const makeNative=(pending,updates,isLocal)=>({
  available:true,pending,
  state:{deviceName:'Brian\u2019s MacBook Pro',appVersion:'0.1.39',connectedHost:{id:isLocal?'local':'remote',name:isLocal?'Brian\u2019s MacBook Pro':'Spark-2',isLocal,available:true},localService:{state:'running',summary:'Running',canRepair:true},updates},
  perform:async()=>{},
 });
 let root;
 const mount=native=>React.createElement(UpdateSettings,{state:state({currentStatus:hostStatus('current','Application is up to date')}),act:()=>{},native,nativeSettings:true});
 try{
  // Local Mac window seeing broadcast "Checking app updates…" from another window stays up to date and enabled.
  await renderAct(async()=>{root=create(mount(makeNative('',{summary:'Checking app updates\u2026',canCheck:false,canUpdate:false,canFinish:false},true)))});
  assert.equal(root.root.findByProps({'data-part':'application-update'}).findByType('h4').children.join(''),'Application is up to date');
  assert.equal(root.root.findByProps({'data-action':'updates.check'}).props.disabled,false);
  assert.equal(root.root.findAllByProps({'data-part':'desktop-update-callout'}).length,0);
  // Remote Spark-2 window seeing the same broadcast also stays clean with no checking callout.
  await renderAct(async()=>{root.update(mount(makeNative('',{summary:'Checking app updates\u2026',canCheck:false,canUpdate:false,canFinish:false},false)))});
  assert.equal(root.root.findByProps({'data-part':'application-update'}).findByType('h4').children.join(''),'Application is up to date');
  assert.equal(root.root.findByProps({'data-action':'updates.check'}).props.disabled,false);
  assert.equal(root.root.findAllByProps({'data-part':'desktop-update-callout'}).length,0);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('clicking Update desktop app stays visible with progress until the native check settles',async()=>{
 const makeNative=(pending,updates,isLocal=true)=>({
  available:true,pending,
  state:{deviceName:'Brian\u2019s MacBook Pro',appVersion:'0.1.30',connectedHost:{id:isLocal?'local':'remote',name:isLocal?'Brian\u2019s MacBook Pro':'ThinkStation',isLocal,available:true},localService:{state:'running',summary:'Running',canRepair:true},updates},
  perform:async()=>{},
 });
 let root;
 const mount=native=>React.createElement(UpdateSettings,{state:state({currentStatus:hostStatus('current','Application is up to date')}),act:()=>{},native,nativeSettings:true});
 try{
  await renderAct(async()=>{root=create(mount(makeNative('',{summary:'Application is up to date\nAn app update is available.',canCheck:true,canUpdate:true,canFinish:false})))});
  let callout=root.root.findByProps({'data-part':'desktop-update-callout'});
  assert.equal(callout.props['data-state'],'available');
  assert.equal(callout.findByType('button').children.join(''),'Update desktop app');
  // Clicking Update desktop app arms window-local tracking so progress stays visible through Sparkle's checking phase.
  await renderAct(async()=>{callout.findByType('button').props.onClick()});
  // In-flight click keeps callout mounted in working state instead of disappearing.
  await renderAct(async()=>{root.update(mount(makeNative('update-install',{summary:'Application is up to date\nAn app update is available.',canCheck:true,canUpdate:true,canFinish:false})))});
  callout=root.root.findByProps({'data-part':'desktop-update-callout'});
  assert.equal(callout.props['data-state'],'working');
  assert.equal(callout.findAllByType('button').length,0);
  // Native shell switches to Starting -> Checking with pending='' and canUpdate=false; callout stays visible.
  await renderAct(async()=>{root.update(mount(makeNative('',{summary:'Starting Amplifier update\u2026\nAn app update is available.',canCheck:false,canUpdate:false,canFinish:false})))});
  callout=root.root.findByProps({'data-part':'desktop-update-callout'});
  assert.equal(callout.props['data-state'],'working');
  assert.match(JSON.stringify(root.toJSON()),/Starting desktop app update/);
  await renderAct(async()=>{root.update(mount(makeNative('',{summary:'Checking app updates\u2026',canCheck:false,canUpdate:false,canFinish:false},false)))});
  callout=root.root.findByProps({'data-part':'desktop-update-callout'});
  assert.equal(callout.props['data-state'],'working');
  assert.match(JSON.stringify(root.toJSON()),/Checking desktop app update on Brian\u2019s MacBook Pro/);
  // Once native check settles as up to date, the working callout turns off automatically.
  await renderAct(async()=>{root.update(mount(makeNative('',{summary:'Application is up to date\nDesktop app is up to date.',canCheck:true,canUpdate:true,canFinish:false})))});
  assert.equal(root.root.findAllByProps({'data-part':'desktop-update-callout'}).length,0);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('downloadProgress renders an accessible progress bar during staging and hides outside staging or on error',()=>{
 const stagingHtml=render({
  phase:'staging',
  currentStatus:hostStatus('working','Updating Amplifier','Downloading Amplifier v0.145.24\u2026'),
  downloadProgress:{stage:'downloading',version:'0.145.24',bytesDownloaded:307*1024*1024,totalBytes:730*1024*1024,percent:42},
 });
 assert.match(stagingHtml,/data-part="update-download-progress"[^>]*aria-live="off"/);
 assert.match(stagingHtml,/role="progressbar"/);
 assert.match(stagingHtml,/aria-valuenow="42"/);
 assert.match(stagingHtml,/42% · 307 MB of 730 MB/);
 assert.match(stagingHtml,/width:42%/);

 const indeterminateHtml=render({
  phase:'staging',
  currentStatus:hostStatus('working','Updating Amplifier','Downloading Amplifier v0.145.24\u2026'),
  downloadProgress:{stage:'downloading',version:'0.145.24',bytesDownloaded:120*1024*1024,totalBytes:null,percent:null},
 });
 assert.match(indeterminateHtml,/data-indeterminate="true"/);
 assert.doesNotMatch(indeterminateHtml,/aria-valuenow=/);
 assert.match(indeterminateHtml,/120 MB prepared/);

 const validatingHtml=render({
  phase:'validating',
  currentStatus:hostStatus('working','Updating Amplifier','Unpacking and verifying Amplifier v0.145.24\u2026'),
  downloadProgress:{stage:'downloading',version:'0.145.24',bytesDownloaded:730*1024*1024,totalBytes:730*1024*1024,percent:100},
 });
 assert.doesNotMatch(validatingHtml,/data-part="update-download-progress"/);

 const errorHtml=render({
  phase:'staging',
  error:'Download failed.',
  currentStatus:hostStatus('action-required','Update could not finish','Download failed.','diagnostics'),
  downloadProgress:{stage:'downloading',version:'0.145.24',bytesDownloaded:10*1024*1024,totalBytes:730*1024*1024,percent:1},
 });
 assert.doesNotMatch(errorHtml,/data-part="update-download-progress"/);
});

test('manual check shows Checked just now only after a real ready completion, and expires cleanly',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const ready=lastCheck=>({phase:'checked',lastCheck,currentStatus:hostStatus('current','You\u2019re up to date','Amplifier is ready.')});
 let root;
 const mount=(updates,act=async()=>({accepted:true}))=>React.createElement(UpdateSettings,{state:state(updates),act});
 try{
  await renderAct(async()=>{root=create(mount(ready(100)))});
  assert.equal(root.root.findAllByProps({'data-check-confirmed':'true'}).length,0);
  await renderAct(async()=>{await root.root.findByProps({'data-action':'updates.check'}).props.onClick()});
  assert.equal(root.root.findAllByProps({'data-check-confirmed':'true'}).length,0);
  await renderAct(async()=>{root.update(mount(ready(101)))});
  assert.equal(root.root.findAllByProps({'data-check-confirmed':'true'}).length,1);
  assert.match(JSON.stringify(root.toJSON()),/Checked just now/);
  // Expires after 60s back to normal timestamp.
  await renderAct(async()=>{t.mock.timers.tick(60000)});
  assert.equal(root.root.findAllByProps({'data-check-confirmed':'true'}).length,0);
  // A subsequent background check does not re-trigger confirmation.
  await renderAct(async()=>{root.update(mount(ready(102)))});
  assert.equal(root.root.findAllByProps({'data-check-confirmed':'true'}).length,0);
  // A rejected check never confirms even if a later background check advances lastCheck.
  await renderAct(async()=>{root.update(mount(ready(102),async()=>({accepted:false})))});
  await renderAct(async()=>{await root.root.findByProps({'data-action':'updates.check'}).props.onClick()});
  await renderAct(async()=>{root.update(mount(ready(103),async()=>({accepted:false})))});
  assert.equal(root.root.findAllByProps({'data-check-confirmed':'true'}).length,0);
  // A manual check that settles as available disarms and does not confirm a later ready check.
  await renderAct(async()=>{root.update(mount(ready(103)))});
  await renderAct(async()=>{await root.root.findByProps({'data-action':'updates.check'}).props.onClick()});
  await renderAct(async()=>{root.update(mount({phase:'available',lastCheck:104,currentStatus:hostStatus('available','Updates available','Update ready.','install')}))});
  assert.equal(root.root.findAllByProps({'data-check-confirmed':'true'}).length,0);
  await renderAct(async()=>{root.update(mount(ready(105)))});
  assert.equal(root.root.findAllByProps({'data-check-confirmed':'true'}).length,0);
  // A timed-out unobserved check disarms after 15s and does not confirm a later background check.
  await renderAct(async()=>{await root.root.findByProps({'data-action':'updates.check'}).props.onClick()});
  await renderAct(async()=>{t.mock.timers.tick(15000)});
  assert.equal(root.root.findAllByProps({'data-check-confirmed':'true'}).length,0);
  await renderAct(async()=>{root.update(mount(ready(106)))});
  assert.equal(root.root.findAllByProps({'data-check-confirmed':'true'}).length,0);
  // A server check that fails without advancing lastCheck disarms and does not confirm a later background check.
  await renderAct(async()=>{await root.root.findByProps({'data-action':'updates.check'}).props.onClick()});
  await renderAct(async()=>{root.update(mount({phase:'checking',lastCheck:106,currentStatus:hostStatus('working','Checking for updates','Checking\u2026')}))});
  await renderAct(async()=>{root.update(mount({phase:'error',lastCheck:106,error:'Network error.',currentStatus:hostStatus('action-required','Update could not finish','Network error.','diagnostics')}))});
  assert.equal(root.root.findAllByProps({'data-check-confirmed':'true'}).length,0);
  await renderAct(async()=>{root.update(mount(ready(107)))});
  assert.equal(root.root.findAllByProps({'data-check-confirmed':'true'}).length,0);
  // An older timestamp never confirms as a fresh result.
  await renderAct(async()=>{await root.root.findByProps({'data-action':'updates.check'}).props.onClick()});
  await renderAct(async()=>{root.update(mount(ready(105)))});
  assert.equal(root.root.findAllByProps({'data-check-confirmed':'true'}).length,0);
  // Neutral up-to-date states (e.g. custom components kept) also confirm on manual check.
  const neutral=lastCheck=>({phase:'checked',lastCheck,currentStatus:hostStatus('unchecked','Application is up to date','Custom components are kept separately.')});
  await renderAct(async()=>{root.update(mount(neutral(107)))});
  await renderAct(async()=>{await root.root.findByProps({'data-action':'updates.check'}).props.onClick()});
  await renderAct(async()=>{root.update(mount(neutral(108)))});
  assert.equal(root.root.findAllByProps({'data-check-confirmed':'true'}).length,1);
 }finally{await renderAct(async()=>root?.unmount())}
});

test('manual check confirmation waits for receipt acceptance and clears on deferred rejection or throw',async()=>{
 const ready=lastCheck=>({phase:'checked',lastCheck,currentStatus:hostStatus('current','You\u2019re up to date','Amplifier is ready.')});
 for(const outcome of ['accepted','rejected','thrown']){
  let root,resolveAct,rejectAct;
  const act=()=>new Promise((resolve,reject)=>{resolveAct=resolve;rejectAct=reject});
  const mount=updates=>React.createElement(UpdateSettings,{state:state(updates),act});
  try{
   await renderAct(async()=>{root=create(mount(ready(200)))});
   let pending;
   await renderAct(async()=>{pending=root.root.findByProps({'data-action':'updates.check'}).props.onClick()});
   // Fresh ready state arrives BEFORE the action receipt resolves.
   await renderAct(async()=>{root.update(mount(ready(201)))});
   assert.equal(root.root.findAllByProps({'data-check-confirmed':'true'}).length,0,'Must not confirm before receipt arrives');
   await renderAct(async()=>{
    if(outcome==='accepted'){resolveAct({accepted:true});await pending}
    else if(outcome==='rejected'){resolveAct({accepted:false});await pending}
    else{rejectAct(Error('Offline'));await assert.rejects(pending,/Offline/)}
   });
   assert.equal(root.root.findAllByProps({'data-check-confirmed':'true'}).length,outcome==='accepted'?1:0,outcome);
  }finally{await renderAct(async()=>root?.unmount())}
 }
});

test('AppReloadNotice renders at the top of Updates above the status hero and release summary',()=>{
 const html=renderToStaticMarkup(React.createElement(AppReloadContext.Provider,{value:{available:true,busy:false,blocked:'',error:'',reload:()=>{}}},
  React.createElement(UpdateSettings,{state:state({application:{...application,releaseNotes:[release]}}),act:()=>{}})));
 const reloadIndex=html.indexOf('data-part="app-reload"');
 const heroIndex=html.indexOf('data-part="application-update"');
 const summaryIndex=html.indexOf('data-part="update-release-summary"');
 assert.match(html,/data-part="app-reload"[^>]*>[\s\S]*?<div role="status">/);
 assert.ok(reloadIndex>=0&&heroIndex>reloadIndex&&summaryIndex>heroIndex,`expected app-reload (${reloadIndex}) before hero (${heroIndex}) and summary (${summaryIndex})`);
});

test('waiting hero shows staged version, flags newer release, avoids stuck stepper and duplicate captions, and keeps Check + forceRestart usable',()=>{
 const target={hostInstanceId:'host-1',revision:'a'.repeat(40),generation:'b'.repeat(32),attemptId:'attempt-1'};
 const updates={
  phase:'app-staged',
  application:{...application,current:'0.145.29',latest:'v0.145.33',status:'update'},
  pendingApp:{revision:target.revision,generation:target.generation,attemptId:target.attemptId,latest:'v0.145.32'},
  forceRestartTarget:target,
  updateAction:{target,phase:'waiting',impact:'host-restart',canApply:false,canWait:false,canSuspend:false,canCancelWait:true,blockingWorkCount:1,requestId:'wait-1',cancelTarget:{...target,requestId:'wait-1'}},
  currentStatus:hostStatus('waiting','Update ready; waiting for work','Current work can finish; new work is paused until Amplifier restarts.'),
 };
 function Wrapped({value=updates}){
  const operation=useUpdateAction({updates:value,act:()=>{}});
  return React.createElement(UpdateActionContext.Provider,{value:operation},React.createElement(UpdateSettings,{state:state(value),act:()=>{}}));
 }
 const html=renderToStaticMarkup(React.createElement(Wrapped));
 assert.match(html,/Ready v0\.145\.32/);
 assert.match(html,/Newer v0\.145\.33 available/);
 assert.match(html,/Check for newer release/);
 assert.doesNotMatch(html,/Update queued/);
 assert.doesNotMatch(html,/a-update-steps/);
 assert.doesNotMatch(html,/Return to chat/);
 assert.doesNotMatch(html,/You can close this view/);
 assert.match(html,/Current work can finish; new work is paused until Amplifier restarts\./);
 assert.match(html,/Cancel update/);
 assert.match(html,/Interrupt work and restart/);
 // Older published version is never mislabeled as Newer, and hosts without forceRestartTarget omit force restart.
 const olderHtml=renderToStaticMarkup(React.createElement(Wrapped,{value:{
  ...updates,
  application:{...application,current:'0.145.29',latest:'v0.145.31',status:'update'},
  pendingApp:{revision:target.revision,generation:target.generation,attemptId:target.attemptId,latest:'v0.145.33'},
  forceRestartTarget:null,
 }}));
 assert.match(olderHtml,/Ready v0\.145\.33/);
 assert.match(olderHtml,/Published v0\.145\.31/);
 assert.doesNotMatch(olderHtml,/Newer v0\.145\.31/);
 assert.doesNotMatch(olderHtml,/Interrupt work and restart/);
});
