// Six frozen Activity classes; inert exact receipt producer, no real updates.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
import {writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ActivityPanel,FailureDisposition,CompletionBadgePreference,ReadWhenVisible}=await vite.ssrLoadModule('/src/attention.jsx');
const {createNoticeExpiry}=await vite.ssrLoadModule('/src/notice-expiry.js');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const records=[];const done=(id,options,detail)=>records.push({id,status:'PASS',tier:'CURRENT_PRODUCTION_REACT_CONTROLLED_RECEIPT',options,detail});
const text=node=>typeof node==='string'?node:(node?.children||[]).map(text).join('');
const button=(root,label)=>root.root.findAllByType('button').find(n=>text(n)===label);
const item={id:'updates:failure',title:'Synthetic failure',detail:'Recovery unknown.',occurrences:1,dispositionOccurrence:'one',actionRequired:true,fingerprint:'fp'};
const mount=async(Component,props,options)=>{let root;await act(async()=>{root=create(React.createElement(Component,props),options)});return root};
const close=async root=>act(async()=>root.unmount());

test('ACT.04 stale captured close handler cannot close newer occurrence; receipt matrix is exact',async()=>{
 for(const mode of ['captured-stale','stale-current','captured-cancelled','valid','missing-result','wrong-status','recovery-true','refused']){
  const calls=[];let root;const run=async(action,args)=>{calls.push({action,args});if(mode==='refused')throw Error('Synthetic forbidden');return mode==='missing-result'?{accepted:true}:{accepted:true,result:{status:mode==='wrong-status'?'succeeded':'acknowledged-uncertainty',recoveryVerified:mode==='recovery-true'}}};
  root=await mount(FailureDisposition,{item,act:run});
  try{
   await act(async()=>button(root,'Close unresolved notice').props.onClick());
   const captured=button(root,'Close with recovery unverified').props.onClick;
   if(mode==='captured-cancelled'){
    await act(async()=>button(root,'Cancel').props.onClick());await act(async()=>captured());assert.equal(calls.length,0,'A dismissed review cannot submit from a captured event');
   }else if(mode.includes('stale')){
    await act(async()=>root.update(React.createElement(FailureDisposition,{item:{...item,dispositionOccurrence:'two',occurrences:2},act:run})));
    assert.equal(button(root,'Close with recovery unverified').props.disabled,true);
    await act(async()=>mode==='captured-stale'?captured():button(root,'Close with recovery unverified').props.onClick());
    assert.equal(calls.length,0,'No stale captured event may send a newer-occurrence disposition');
   }else{
    await act(async()=>captured());assert.deepEqual(calls,[{action:'updates.failureDisposition',args:{id:item.id,expectedOccurrence:'one',disposition:'acknowledged-uncertainty'}}]);
    assert.equal(root.root.findAllByProps({'aria-label':'Confirm uncertainty disposition'}).length,mode==='valid'?0:1);
    if(mode!=='valid')assert.equal(root.root.findAllByProps({role:'alert'}).length,1);
   }
  }finally{await close(root)}
 }
 done('ACT.04',['captured-old-handler','disabled-new-handler','captured-after-cancel','valid-unverified-receipt','missing-result','wrong-status','recoveryVerified-true','refusal'],'Only matching explicit acknowledged uncertainty may close; no automatic retry/recovery claim');
});

test('ACT.05 bulk501 captures exact IDs, arrivals excluded; refused chunk and responses-only boundaries',async()=>{
 let finish;const held=new Promise(resolve=>finish=resolve),calls=[];
 let state={attention:{items:[...Array.from({length:501},(_,i)=>({id:'n'+i,title:'Notice '+i,fingerprint:'f'+i})),{id:'excluded',title:'Needs sign-in',fingerprint:'no',reviewable:false},{id:'news',title:'News',informational:true,fingerprint:'info'}]}};
 const run=async(action,args)=>{calls.push({action,args});if(calls.length===1)await held;return {accepted:true,result:{read:args.ids}}};
 let root=await mount(ActivityPanel,{state,act:run});
 try{
  let work;await act(async()=>{work=button(root,'Mark all reviewed').props.onClick()});assert.deepEqual(calls[0].args.ids,Array.from({length:500},(_,i)=>'n'+i));
  state={attention:{items:[...state.attention.items,{id:'arrival',title:'New arrival',fingerprint:'new'}]}};await act(async()=>root.update(React.createElement(ActivityPanel,{state,act:run})));
  await act(async()=>{finish();await work});assert.deepEqual(calls.map(r=>r.args.ids.length),[500,1]);assert.deepEqual(calls[1].args,{ids:['n500'],fingerprints:{n500:'f500'}});assert.ok(calls.every(row=>row.action==='attention.read'&&!row.args.ids.some(id=>['excluded','news','arrival'].includes(id))));
 }finally{finish();await close(root)}
 const failed=[];root=await mount(ActivityPanel,{state:{attention:{items:Array.from({length:501},(_,i)=>({id:'x'+i,title:'X'+i,fingerprint:'g'}))}},act:async(name,args)=>{failed.push(args);throw Error('Synthetic review refused')}});
 try{await act(async()=>button(root,'Mark all reviewed').props.onClick());assert.equal(failed.length,1);assert.match(text(root.root.findByProps({role:'alert'})),/refused/)}finally{await close(root)}
 const responseCalls=[];root=await mount(ActivityPanel,{state:{attention:{items:[{id:'completion:a',title:'Finished',fingerprint:'c'},{id:'question:q',title:'Question',fingerprint:'q'}]}},act:async(name,args)=>{responseCalls.push(args);return {accepted:true}}});
 try{await act(async()=>button(root,'Mark responses reviewed').props.onClick());assert.deepEqual(responseCalls[0].ids,['completion:a'])}finally{await close(root)}
 done('ACT.05',['501-notices-two-chunks','midflight-arrival-excluded','reviewablefalse-info-excluded','failed-firstchunk-no-next','finished-only'],'Exact IDs/fingerprints captured before asynchronous batch, no question approval or recovery effects');
});

test('ACT.04 pending receipt settles after a newer occurrence without replay or stale closure',async()=>{
 for(const valid of [false,true]){
  let finish;const held=new Promise(resolve=>finish=resolve),calls=[],focus=[];
  const run=async(action,args)=>{calls.push({action,args});return held};
  let root=await mount(FailureDisposition,{item,act:run},{createNodeMock:element=>element.type==='button'?{focus:()=>focus.push(String(element.props.children))}:null});
  try{
   await act(async()=>button(root,'Close unresolved notice').props.onClick());
   let work;await act(async()=>{work=button(root,'Close with recovery unverified').props.onClick()});
   await act(async()=>root.update(React.createElement(FailureDisposition,{item:{...item,dispositionOccurrence:'two',occurrences:2},act:run})));
   assert.equal(button(root,'Cancel').props.disabled,true);
   await act(async()=>{finish(valid?{accepted:true,result:{status:'acknowledged-uncertainty',recoveryVerified:false}}:{accepted:true,result:{status:'unexpected',recoveryVerified:true}});await work});
   assert.equal(calls.length,1);
   if(valid){assert.equal(root.root.findAllByProps({'aria-label':'Confirm uncertainty disposition'}).length,0);assert.equal(focus.at(-1),'Close unresolved notice')}
   else{assert.equal(button(root,'Cancel').props.disabled,false);assert.equal(focus.at(-1),'Cancel');await act(async()=>button(root,'Cancel').props.onClick())}
  }finally{finish({accepted:false});await close(root)}
 }
});

test('ACT.06 reviewed/news/history paging is finite and preserves unresolved state',async()=>{
 const state={attention:{items:[...Array.from({length:11},(_,i)=>({id:'r'+i,title:'Reviewed '+i,read:true})),...Array.from({length:11},(_,i)=>({id:'i'+i,title:'News '+i,informational:true})),{...item,read:true}]},updates:{diagnostics:{failureDispositions:[{id:'receipt',target:'updates:failure',occurrences:2,at:1}]}}};
 const root=await mount(ActivityPanel,{state,act:async()=>{throw Error('Unexpected effect')}});
 try{
  assert.equal(root.root.findAllByProps({'aria-label':'Reviewed items'}).length,0);await act(async()=>button(root,'Show reviewed items').props.onClick());
  assert.equal(root.root.findByProps({'aria-label':'Reviewed items'}).findAllByProps({className:'a-attention-item'}).length,10);
  await act(async()=>button(root,'Show more reviewed items').props.onClick());assert.equal(root.root.findByProps({'aria-label':'Reviewed items'}).findAllByProps({className:'a-attention-item'}).length,11);
  await act(async()=>button(root,'Hide reviewed items').props.onClick());assert.equal(root.root.findAllByProps({'aria-label':'Reviewed items'}).length,0);
  assert.match(text(root.root),/Closed notices · recovery unverified/);assert.match(text(root.root.findByProps({'aria-label':'Needs action'})),/still unresolved/);assert.ok(!text(root.root).includes('All caught up'));
 }finally{await close(root)}
 done('ACT.06',['11-reviewed-first10-more11-hide','11-news-shared-pagination','closed-history-unverified','unresolved-kept'],'Native disclosure keyboard/actual counts separately in browser companion');
});

test('ACT.07 three attention destinations and missing-target refusal exact sequence',async()=>{
 const scenarios=[['chat',{id:'chat-item',title:'Open chat',sessionId:'chat'},[{action:'session.select',args:{id:'chat'}},{action:'view.update',args:{patch:{panel:null}}}]],['feedback',{id:'feedback-item',title:'Open feedback',requestId:'report',fingerprint:'report-fp'},[{action:'view.update',args:{patch:{panel:'feedback'}}},{action:'attention.read',args:{ids:['feedback-item'],fingerprints:{'feedback-item':'report-fp'}}}]],['settings',{id:'settings-item',title:'Open settings',section:'advanced',page:'repair'},[{action:'view.update',args:{patch:{panel:'settings',settingsSection:'advanced',settingsExpanded:['repair']}}}]]];
 for(const [label,row,expected] of scenarios)for(const fail of [false,true]){
  const calls=[];const root=await mount(ActivityPanel,{state:{attention:{items:[row]}},act:async(action,args)=>{calls.push({action,args});if(fail)throw Error('Synthetic target404');return {accepted:true}}});
  try{await act(async()=>root.root.findByProps({className:'a-attention-open'}).props.onClick());assert.deepEqual(calls,fail?[expected[0]]:expected);if(fail)assert.match(text(root.root.findByProps({role:'alert'})),/404/)}finally{await close(root)}
 }
 done('ACT.07',['chat','feedback','settings','404-no-follow-on-read-or-navigation'],'Exact current action sequence, no selection side effect in inert producer on refused destination');
});

test('ACT.08 preference uses matching operation and failed ACK/phase; visible read750ms excludes hidden/blur/inert',async()=>{
 let state={notificationSettings:{completionBadge:false},actionStatus:{}},root;const calls=[];
 root=await mount(CompletionBadgePreference,{state,act:async(action,args)=>{calls.push({action,args});return {accepted:true,operationId:'save-exact'}}});
 try{
  await act(async()=>root.root.findByType('input').props.onChange({target:{checked:true}}));assert.equal(root.root.findByType('input').props.disabled,true);
  state={...state,actionStatus:{'notifications.save':{commandId:'other',phase:'ready'}}};await act(async()=>root.update(React.createElement(CompletionBadgePreference,{state,act:async()=>{}})));assert.equal(root.root.findByType('input').props.disabled,true);
  state={notificationSettings:{completionBadge:true},actionStatus:{'notifications.save':{commandId:'save-exact',phase:'ready'}}};await act(async()=>root.update(React.createElement(CompletionBadgePreference,{state,act:async()=>{}})));assert.equal(root.root.findByType('input').props.checked,true);assert.equal(root.root.findByType('input').props.disabled,false);
  assert.deepEqual(calls,[{action:'notifications.save',args:{patch:{completionBadge:true}}}]);
 }finally{await close(root)}
 for(const receipt of [{accepted:false},{accepted:true}]){
  root=await mount(CompletionBadgePreference,{state:{notificationSettings:{completionBadge:false}},act:async()=>receipt});try{await act(async()=>root.root.findByType('input').props.onChange({target:{checked:true}}));assert.equal(root.root.findByType('input').props.disabled,false);assert.equal(root.root.findByType('input').props.checked,false);assert.ok(root.root.findByProps({role:'alert'}))}finally{await close(root)}
 }
 root=await mount(CompletionBadgePreference,{state:{notificationSettings:{completionBadge:false}},act:async()=>({accepted:true,operationId:'save-error'})});try{await act(async()=>root.root.findByType('input').props.onChange({target:{checked:true}}));await act(async()=>root.update(React.createElement(CompletionBadgePreference,{state:{notificationSettings:{completionBadge:false},actionStatus:{'notifications.save':{commandId:'save-error',phase:'error',error:'Synthetic save failed'}}},act:async()=>{}})));assert.match(text(root.root.findByProps({role:'alert'})),/failed/);assert.equal(root.root.findByType('input').props.checked,false)}finally{await close(root)}
 const names=['document','window','IntersectionObserver','setTimeout','clearTimeout'],originals=Object.fromEntries(names.map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)]));
 const listeners={},reads=[];let hidden=false,focused=true,blocked=false,timers=[],callback;
 const element={getClientRects:()=>[{}],closest:()=>blocked?{}:null};
 try{
  Object.assign(globalThis,{document:{get hidden(){return hidden},hasFocus:()=>focused,addEventListener:(n,fn)=>listeners[n]=fn,removeEventListener(){}},window:{addEventListener:(n,fn)=>listeners[n]=fn,removeEventListener(){}},IntersectionObserver:class{constructor(fn){callback=fn}observe(){}disconnect(){}},setTimeout:(fn,ms)=>{const row={fn,ms};timers.push(row);return row},clearTimeout:row=>timers=timers.filter(r=>r!==row)});
  root=await mount(ReadWhenVisible,{item:{id:'exact-notice',fingerprint:'version1'},act:async(name,args)=>reads.push({name,args}),children:'Readable'},{createNodeMock:()=>element});
  await act(async()=>callback([{isIntersecting:true}]));assert.equal(timers[0].ms,750);
  for(const reason of ['hidden','blur','inert']){if(reason==='hidden')hidden=true;if(reason==='blur')focused=false;if(reason==='inert')blocked=true;await act(async()=>timers[0]?.fn());assert.equal(reads.length,0);hidden=false;focused=true;blocked=false;await act(async()=>listeners.focus());}
  await act(async()=>timers[0].fn());assert.deepEqual(reads,[{name:'attention.read',args:{ids:['exact-notice'],fingerprints:{'exact-notice':'version1'}}}]);
 }finally{if(root)await close(root);for(const k of names){if(originals[k])Object.defineProperty(globalThis,k,originals[k]);else delete globalThis[k]}}
 done('ACT.08',['valid-save-matching-id','other-op-ignored','save-ready','save-error','refused-or-missing-id','750ms','hidden-blur-inert-no-read','visible-exactfingerprint'],'No false save acknowledgement, synthetic visibility clock explicitly scoped');
});

test('ACT.09 empty, routine notice expiry pause/dispose, unresolved failure never auto-closes',async()=>{
 const calls=[];const root=await mount(ActivityPanel,{state:{attention:{items:[]}},act:async(...args)=>calls.push(args)});
 try{assert.match(text(root.root),/All caught up/);assert.equal(button(root,'Mark all reviewed').props.disabled,true)}finally{await close(root)}
 let now=0,tasks=[],expired=0;const clock=createNoticeExpiry(()=>expired++,{duration:15000,now:()=>now,schedule:(fn,ms)=>{const task={fn,ms};tasks.push(task);return task},cancel:task=>tasks=tasks.filter(t=>t!==task)});
 assert.equal(tasks[0].ms,15000);now=5000;clock.pause('hidden',true);assert.equal(tasks.length,0);now=50000;clock.pause('hidden',false);assert.equal(tasks[0].ms,10000);clock.pause('keep-open',true);now=100000;assert.equal(expired,0);clock.dispose();assert.equal(tasks.length,0);
 const completing=createNoticeExpiry(()=>expired++,{duration:15000,now:()=>now,schedule:(fn,ms)=>{const task={fn,ms};tasks.push(task);return task},cancel:task=>tasks=tasks.filter(t=>t!==task)});const due=tasks[0];now+=14999;assert.equal(expired,0);now++;due.fn();assert.equal(expired,1);completing.pause('hidden',false);assert.equal(expired,1);completing.dispose();tasks=[];
 const failure=await mount(ActivityPanel,{state:{attention:{items:[{...item,read:true}]}},act:async(...args)=>calls.push(args)});try{assert.match(text(failure.root),/still unresolved/);assert.ok(!text(failure.root).includes('All caught up'));assert.deepEqual(calls,[])}finally{await close(failure)}
 done('ACT.09',['empty','15000-readinginterval','hidden-time-paused','Keep-open','dispose','failure-not-expired'],'Routine notice helper separate from unresolved Activity failure; no automatic acknowledgement/disposition');
});

test.after(async()=>{await vite.close();const output=process.env.TOOLS55_OUTPUT;if(output){await mkdir(output,{recursive:true});await writeFile(output+'/activity-unit-result.json',JSON.stringify({source:'d3e77e51',sourceHashes:{'src/attention.jsx':createHash('sha256').update(readFileSync('src/attention.jsx')).digest('hex'),'src/notice-expiry.js':createHash('sha256').update(readFileSync('src/notice-expiry.js')).digest('hex')},cases:records,closed:true,scope:'Inert production component unit/timer model, no host effects'},null,2))}});
