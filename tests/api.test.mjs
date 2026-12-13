import test from 'node:test';
import assert from 'node:assert/strict';
import {request,visibleView} from '../src/api.js';
import {createQuestionMedia} from '../src/question-compose.js';

test('fresh PWA attachment after a host restart restores stable authenticated sidebar preferences',async()=>{
 const previousFetch=globalThis.fetch,previousLocal=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),
  previousSession=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
 const scope='sidebar-attach-account',host='sidebar-attach-host',calls=[],rows=new Map([
  ['amplifier.sidebar.v1:'+scope,JSON.stringify({navPinned:false,navMode:'status',navAge:'14d',navSectionsCollapsed:['recent'],navExpanded:true,draft:'never restore',navFilter:'private'})],
 ]);
 try{
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:key=>rows.get(key)??null}});
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{getItem:()=>null,setItem:()=>{}}});
  const api=await import('../src/api.js?sidebar-fresh-attach');
  globalThis.fetch=async(path,options)=>{
   const body=JSON.parse(options.body);calls.push({path,body});
   return new Response(JSON.stringify(path==='/api/clients/attach'
    ?{clientId:body.clientId,hostInstanceId:host,historyScope:scope}:{accepted:true}),{headers:{'X-Amplifier-History-Scope':scope}});
  };
  await api.attachClient();
  assert.equal(calls.length,2);
  assert.equal(calls[0].body.resumeClientId,undefined);
  assert.deepEqual(calls[1],{path:'/api/actions',body:{action:'view.update',args:{patch:{
   navPinned:false,navMode:'status',navAge:'14d',navSectionsCollapsed:['recent'],navExpanded:false,
  }}}});
  await api.attachClient();assert.equal(calls.length,2,'successful attachment is not repeated');
  const restarted=await import('../src/api.js?sidebar-after-runtime-restart');
  globalThis.fetch=async(path,options)=>{
   const body=JSON.parse(options.body);calls.push({path,body});
   return new Response(JSON.stringify(path==='/api/clients/attach'
    ?{clientId:body.clientId,hostInstanceId:'a-new-process-uuid',historyScope:scope}:{accepted:true}));
  };
  await restarted.attachClient();
  assert.deepEqual(calls[3],calls[1],'new runtime UUID restores the identical saved preference');
 }finally{
  globalThis.fetch=previousFetch;
  if(previousLocal)Object.defineProperty(globalThis,'localStorage',previousLocal);else delete globalThis.localStorage;
  if(previousSession)Object.defineProperty(globalThis,'sessionStorage',previousSession);else delete globalThis.sessionStorage;
 }
});

test('optional sidebar restore failure leaves attach usable and never replays its unknown mutation',async()=>{
 const previousFetch=globalThis.fetch,previousLocal=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),
  previousSession=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
 try{
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>JSON.stringify({navPinned:true})}});
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{getItem:()=>null,setItem:()=>{}}});
  for(const failure of ['unknown','rejected']){
   const api=await import('../src/api.js?sidebar-restore-'+failure),calls=[];
   globalThis.fetch=async(path,options)=>{
    calls.push(path);
    if(path==='/api/clients/attach')return new Response(JSON.stringify({clientId:JSON.parse(options.body).clientId,hostInstanceId:'optional-host-'+failure,historyScope:'optional-scope-'+failure}));
    if(failure==='unknown')throw Error('response lost after possible application');
    return new Response(JSON.stringify({accepted:false,error:'Fixture refusal'}),{status:409});
   };
   const result=await api.attachClient();
   assert.equal(result.clientId,api.clientId);
   assert.equal(result.sidebarRestore.status,'failed');
   assert.equal(result.sidebarRestore.unconfirmed,failure==='unknown');
   await api.attachClient();
   assert.deepEqual(calls,['/api/clients/attach','/api/actions']);
  }
  const api=await import('../src/api.js?sidebar-real-attach-failure');
  globalThis.fetch=async()=>{throw Error('attach offline')};
  await assert.rejects(api.attachClient(),/interrupted/,'actual attachment failure still rejects');
  const retry=await import('../src/api.js?sidebar-draft-recovery-retry');
  retry.draftJournal.stage('chat','retained draft');
  let attempts=0,restores=0,drafts=0;
  globalThis.fetch=async(path,options)=>{
   const body=JSON.parse(options.body);
   if(path==='/api/clients/attach'){attempts++;return new Response(JSON.stringify({clientId:retry.clientId,hostInstanceId:'retry-host',historyScope:'retry-scope'}))}
   if(Object.hasOwn(body.args.patch,'navPinned')){restores++;throw Error('unknown layout outcome')}
   drafts++;
   if(drafts===1)throw Error('draft transport failed');
   return new Response(JSON.stringify({accepted:true}));
  };
  await assert.rejects(retry.attachClient(),/interrupted/,'a separate failed draft recovery still fails attachment');
  const recovered=await retry.attachClient();
  assert.equal(recovered.sidebarRestore.status,'failed');
  assert.equal(attempts,2);
  assert.equal(drafts,2,'existing draft recovery behavior is unchanged');
  assert.equal(restores,1,'resetting the attachment promise cannot replay the unknown optional restore');
 }finally{
  globalThis.fetch=previousFetch;
  if(previousLocal)Object.defineProperty(globalThis,'localStorage',previousLocal);else delete globalThis.localStorage;
  if(previousSession)Object.defineProperty(globalThis,'sessionStorage',previousSession);else delete globalThis.sessionStorage;
 }
});

test('successful attach exposes only its captured resume identity, without another request or mutable observation',async()=>{
 const originalFetch=globalThis.fetch,originalStorage=globalThis.sessionStorage;
 const rows=new Map([['amplifier.clientId','previous-browser']]);let posted=0,finish;
 try{
  globalThis.sessionStorage={getItem:key=>rows.get(key)||null,setItem:(key,value)=>rows.set(key,value),removeItem:key=>rows.delete(key)};
  globalThis.fetch=async(path,options)=>{
   assert.equal(path,'/api/clients/attach');posted++;
   const payload=JSON.parse(options.body);assert.ok(payload.resumeClientId);
   await new Promise(resolve=>finish=resolve);
   return new Response(JSON.stringify({clientId:payload.clientId,resumedClientId:payload.resumeClientId,hostInstanceId:'fixture-host',historyScope:'fixture-history'}),{headers:{'X-Amplifier-History-Scope':'fixture-history'}});
  };
  const api=await import('../src/api.js?question-resume-observation');
  assert.equal(api.clientResume(),null);
  const attach=api.attachClient();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(api.clientResume(),null);
  finish();await attach;
  assert.equal(api.clientResume(),null,'Attach is not a current stream authentication baseline');
  api.confirmAuthenticationBaseline({hostInstanceId:'fixture-host',historyScope:'fixture-history'},0);
  assert.deepEqual(api.clientResume(),{clientId:api.clientId,resumeClientId:'previous-browser',resumedClientId:'previous-browser',questionRecoveryClientId:'previous-browser',hostInstanceId:'fixture-host',historyScope:'fixture-history',generation:0});
  assert.equal(rows.get('amplifier.clientId'),api.clientId);
  await api.attachClient();assert.equal(posted,1);
  assert.ok(Object.isFrozen(api.clientResume()));
  const next=await import('../src/api.js?question-resume-observation-second-page');
  const nextAttach=next.attachClient();await new Promise(resolve=>setImmediate(resolve));
  finish();await nextAttach;
  next.confirmAuthenticationBaseline({hostInstanceId:'fixture-host',historyScope:'fixture-history'},0);
  assert.equal(next.clientResume().questionRecoveryClientId,'previous-browser');
  globalThis.fetch=async()=>new Response('{}',{headers:{'X-Amplifier-History-Scope':'other-account'}});
  await next.request('/api/state');
  assert.equal(next.clientResume(),null,'Account replacement invalidates the confirmed observation');
  globalThis.fetch=async()=>new Response('{}',{headers:{'X-Amplifier-History-Scope':'fixture-history'}});
  await next.request('/api/state');
  const returnedGeneration=next.authenticationBoundary().generation;
  next.confirmAuthenticationBaseline({hostInstanceId:'fixture-host',historyScope:'fixture-history'},returnedGeneration);
  assert.equal(next.clientResume().questionRecoveryClientId,'previous-browser');
  assert.equal(next.clientResume().resumedClientId,null,'Reauthentication is not predecessor migration');
  globalThis.fetch=async(path,options)=>{
   const payload=JSON.parse(options.body);
   return new Response(JSON.stringify({clientId:payload.clientId,resumedClientId:payload.resumeClientId,hostInstanceId:'fixture-host',historyScope:'fixture-history'}),{headers:{'X-Amplifier-History-Scope':'fixture-history'}});
  };
  const reloaded=await import('../src/api.js?question-resume-after-reauth');
  await reloaded.attachClient();reloaded.confirmAuthenticationBaseline({hostInstanceId:'fixture-host',historyScope:'fixture-history'},0);
  assert.equal(reloaded.clientResume().questionRecoveryClientId,'previous-browser','Reload preserves confirmed namespace after nonzero authentication generation');
 }finally{globalThis.fetch=originalFetch;globalThis.sessionStorage=originalStorage}
});

test('commands send structured JSON to same origin and return server receipt',async()=>{
 const original=globalThis.fetch;
 try {globalThis.fetch=async(path,options)=>{assert.equal(path,'/api/actions');assert.equal(options.credentials,'same-origin');assert.equal(options.headers['Content-Type'],'application/json');assert.deepEqual(JSON.parse(options.body),{action:'conversation.send',args:{text:'Hello'}});return new Response(JSON.stringify({accepted:true,revision:4}))};assert.deepEqual(await request('/api/actions',{method:'POST',body:{action:'conversation.send',args:{text:'Hello'}}}),{accepted:true,revision:4});}finally{globalThis.fetch=original}
});

test('question file read and queued actions reuse the current authentication baseline guard',async()=>{
 const originalFetch=globalThis.fetch;
 try{
  const api=await import('../src/api.js?question-current-auth-guard'),client={id:'browser',hostInstanceId:'host-one',historyScope:'account-one'};
  const actions=['question.answer','question.attachment.add','question.attachment.remove','question.attachment.list','question.attachment.status'];
  for(const action of actions){
   const before=api.captureReviewMutation(action,client);assert.ok(before);
   assert.throws(()=>api.assertReviewMutationCurrent(before,client),/changed/);
  }
  api.confirmAuthenticationBaseline(client,0);
  const read=api.captureReviewMutation('question.attachment.add',client);
  api.assertReviewMutationCurrent(read,client);
  let finish;const fileRead=new Promise(resolve=>finish=resolve);let posts=0;
  const upload=fileRead.then(()=>{api.assertReviewMutationCurrent(read,client);posts++;});
  globalThis.fetch=async()=>new Response('{}',{headers:{'X-Amplifier-History-Scope':'account-two'}});
  // Prime initial response scope so replacement crosses the normal API boundary.
  globalThis.fetch=async()=>new Response('{}',{headers:{'X-Amplifier-History-Scope':'account-one'}});
  await api.request('/api/state');
  globalThis.fetch=async()=>new Response('{}',{headers:{'X-Amplifier-History-Scope':'account-two'}});
  await api.request('/api/state');finish();
  await assert.rejects(upload,/changed/);assert.equal(posts,0);
  const replacement={...client,historyScope:'account-two'},generation=api.authenticationBoundary().generation;
  const queued=api.captureReviewMutation('question.answer',replacement);
  assert.throws(()=>api.assertReviewMutationCurrent(queued,replacement),/changed/);
  api.confirmAuthenticationBaseline(replacement,generation);
  assert.throws(()=>api.assertReviewMutationCurrent(queued,replacement),/changed/,'late baseline cannot admit an earlier unready gesture');
  api.assertReviewMutationCurrent(api.captureReviewMutation('question.answer',replacement),replacement);
  assert.throws(()=>api.assertReviewMutationCurrent(read,replacement),/changed/,'new baseline cannot revive stale queued work');
 }finally{globalThis.fetch=originalFetch}
});

test('an attach request alone never adopts an unconfirmed predecessor or another account recovery record',async()=>{
 const originalFetch=globalThis.fetch,originalStorage=globalThis.sessionStorage;
 try{
  const rows=new Map([['amplifier.clientId','requested-but-missing'],['amplifier.questionRecoveryClientId','unscoped-old-id']]);
  globalThis.sessionStorage={getItem:key=>rows.get(key)||null,setItem:(key,value)=>rows.set(key,value),removeItem:key=>rows.delete(key)};
  for(const disposition of [undefined,null,'different-client']){
   const api=await import('../src/api.js?question-no-confirmed-resume='+String(disposition));
   globalThis.fetch=async()=>new Response(JSON.stringify({clientId:api.clientId,hostInstanceId:'host-one',historyScope:'account-one',...(disposition===undefined?{}:{resumedClientId:disposition})}),{headers:{'X-Amplifier-History-Scope':'account-one'}});
   await api.attachClient();api.confirmAuthenticationBaseline({hostInstanceId:'host-one',historyScope:'account-one'},0);
   assert.equal(api.clientResume().resumedClientId,null);
   assert.equal(api.clientResume().resumeClientId,null);
   assert.equal(api.clientResume().questionRecoveryClientId,api.clientId);
  }
 }finally{globalThis.fetch=originalFetch;globalThis.sessionStorage=originalStorage}
});

test('an actual question upload controller cannot post a held FileReader after account replacement',async()=>{
 const originalFetch=globalThis.fetch;
 try{
  const api=await import('../src/api.js?question-held-upload-auth'),client={id:'browser',hostInstanceId:'host-one',historyScope:'account-one'};
  globalThis.fetch=async()=>new Response('{}',{headers:{'X-Amplifier-History-Scope':'account-one'}});
  await api.request('/api/state');api.confirmAuthenticationBaseline(client,0);
  const captured=api.captureReviewMutation('question.attachment.add',client),scope={host:client.hostInstanceId,client:client.id,historyScope:client.historyScope,authGeneration:0,authenticated:true,sessionId:'chat',questionId:'q',contentRevision:1};
  let finish;const gate=new Promise(resolve=>finish=resolve),calls=[];
  const controller=createQuestionMedia({scope,readFile:()=>gate,isCurrent:()=>{
   try{api.assertReviewMutationCurrent(captured,client);return true}catch{return false}
  },dispatch:async(action,args)=>{calls.push(action);return {accepted:true,result:{...args,attachments:[]}}}});
  await controller.load();const upload=controller.add([{name:'synthetic.png',size:70}]);
  await new Promise(resolve=>setImmediate(resolve));
  globalThis.fetch=async()=>new Response('{}',{headers:{'X-Amplifier-History-Scope':'account-two'}});
  await api.request('/api/state');finish('synthetic bytes');
  await upload;
  assert.deepEqual(calls,['question.attachment.list']);
  assert.throws(()=>api.assertReviewMutationCurrent(captured,{...client,hostInstanceId:'host-two'}),/changed/);
 }finally{globalThis.fetch=originalFetch}
});
test('server validation errors remain visible and do not report success',async()=>{
 const original=globalThis.fetch;try{globalThis.fetch=async()=>new Response(JSON.stringify({accepted:false,error:'Select a conversation first.'}),{status:400});await assert.rejects(request('/api/actions',{method:'POST',body:{}}),/Select a conversation first/);}finally{globalThis.fetch=original}
});
test('explicit action refusal metadata survives the API boundary for restart and reminder recovery',async()=>{
 const original=globalThis.fetch;let calls=0;
 try{
  for(const action of ['updates.forceRestart','question.dismiss'])for(const status of [409,200]){
   globalThis.fetch=async()=>{calls++;return new Response(JSON.stringify({accepted:false,status:409,error:'The target changed.',code:'stale_target'}),{status})};
   await assert.rejects(request('/api/actions',{method:'POST',body:{action,args:{}}}),error=>{
    assert.equal(error.accepted,false);assert.equal(error.status,409);assert.equal(error.code,'stale_target');
    assert.notEqual(error.unconfirmed,true);return true;
   });
  }
  globalThis.fetch=async()=>{calls++;throw new TypeError('Disconnected')};
  await assert.rejects(request('/api/actions',{method:'POST',body:{action:'updates.forceRestart'}}),error=>{
   assert.equal(error.accepted,undefined);assert.equal(error.unconfirmed,true);return true;
  });
  assert.equal(calls,5,'The API does not retry confirmed refusals or uncertain effects');
 }finally{globalThis.fetch=original}
});
test('rejection identifies its request endpoint without retaining private query context',async()=>{
 const original=globalThis.fetch;
 try{
  globalThis.fetch=async()=>new Response(JSON.stringify({error:'Permission denied'}),{status:403});
  for(const path of ['/api/actions','/api/state'])await assert.rejects(request(path+'?private=do-not-retain'),error=>{
   assert.equal(error.requestPath,path);assert.equal(error.status,403);assert.ok(!JSON.stringify(error).includes('do-not-retain'));return true;
  });
 }finally{globalThis.fetch=original}
});
test('unexpected HTML response gives useful connection error',async()=>{
 const original=globalThis.fetch;try{globalThis.fetch=async()=>new Response('<html>proxy failure</html>',{status:502});await assert.rejects(request('/api/state'),/unexpected response \(502\)/);}finally{globalThis.fetch=original}
});
test('unreadable acknowledgements keep mutations unconfirmed and never replay',async()=>{
 const original=globalThis.fetch;let calls=0;
 try{
  for(const [status,body] of [[502,'<html>proxy failure</html>'],[200,'{"accepted":'],[200,''],[200,'null'],[200,'{}'],[200,'[]'],[200,'{"accepted":"true"}'],[502,''],[502,'{"error":{}}'],[502,'{"message":true}']]){
   globalThis.fetch=async()=>{calls++;return new Response(body,{status})};
   await assert.rejects(request('/api/actions',{method:'POST',body:{action:'canvas.views.loadVersion'}}),error=>{
    assert.equal(error.unconfirmed,true,`Unreadable ${status} acknowledgement is not a refusal`);
    assert.equal(error.code,'invalid_response');assert.equal(error.status,status);return true;
   });
  }
  assert.equal(calls,10);
  globalThis.fetch=async()=>new Response('<html>proxy failure</html>',{status:502});
  await assert.rejects(request('/api/state'),error=>error.code==='invalid_response'&&error.unconfirmed===false);
  for(const status of [409,200]){
   globalThis.fetch=async()=>new Response(JSON.stringify({accepted:false,status:409,error:'Unfinished edits',code:'dirty_view'}),{status});
   await assert.rejects(request('/api/actions',{method:'POST',body:{action:'canvas.views.loadVersion'}}),error=>error.status===409&&!error.unconfirmed&&error.code==='dirty_view');
  }
 }finally{globalThis.fetch=original}
});
test('live timers anchor to the host response clock instead of a skewed device clock',async()=>{
 const {hostNow}=await import('../src/api.js'),original=globalThis.fetch;
 try{
  globalThis.fetch=async()=>new Response('{}',{headers:{date:'Sun, 20 Sep 2026 12:00:00 GMT'}});
  await request('/api/state');const anchored=Date.parse('2026-09-20T12:00:00Z')/1000;
  assert.ok(Math.abs(hostNow()-anchored)<1);
 }finally{globalThis.fetch=original}
});

test('an older host date arriving after a newer response cannot rewind elapsed time',async()=>{
 const {hostNow}=await import('../src/api.js'),{elapsedLabel}=await import('../src/timeline-data.js'),original=globalThis.fetch;
 let finishSlow;
 try{
  globalThis.fetch=path=>path==='/api/slow'?new Promise(resolve=>finishSlow=resolve):Promise.resolve(new Response('{}',{headers:{date:'Thu, 20 Jan 2050 12:00:10 GMT'}}));
  const slow=request('/api/slow');await request('/api/fast');
  const before=hostNow(),record={phase:'running',startedAt:Date.parse('2050-01-20T12:00:00Z')/1000},elapsed=elapsedLabel(record,before);
  finishSlow(new Response('{}',{headers:{date:'Thu, 20 Jan 2050 12:00:05 GMT'}}));await slow;
  assert.ok(hostNow()>=before);assert.equal(elapsedLabel(record,hostNow()),elapsed);
 }finally{globalThis.fetch=original}
});

test('publishing rejection preserves authoritative unknown receipt even on HTTP409',async()=>{
 const original=globalThis.fetch,receipt={requestId:'admitted-import',state:'unknown',reconciliationError:{code:'invalid_response'}};
 try{
  globalThis.fetch=async()=>new Response(JSON.stringify({accepted:false,error:'The remote receipt is malformed',code:'invalid_response',receipt}),{status:409});
  await assert.rejects(request('/api/actions',{method:'POST',body:{}}),error=>{
   assert.equal(error.status,409);assert.equal(error.code,'invalid_response');assert.deepEqual(error.receipt,receipt);return true;
  });
 }finally{globalThis.fetch=original}
});

test('visible view recognizes the WCO display mode as installed',()=>{
 const values={window:{matchMedia:query=>({matches:query==='(display-mode: window-controls-overlay)'}),getSelection:()=>null},navigator:{onLine:true},document:{createTreeWalker:()=>({nextNode:()=>null})},NodeFilter:{SHOW_ELEMENT:1,SHOW_TEXT:4},innerWidth:1000,innerHeight:800,scrollX:0,scrollY:0,location:{pathname:'/'}};
 const descriptors=Object.fromEntries(Object.keys(values).map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]));
 try{
  for(const [key,value] of Object.entries(values))Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
  const root={closest:()=>null,querySelectorAll:()=>[],querySelector:()=>null,innerText:''};
  assert.equal(visibleView(root,'test-client').webApp.standalone,true);
  window.matchMedia=()=>({matches:false});
  assert.equal(visibleView(root,'test-client').webApp.standalone,false);
 }finally{
  for(const [key,descriptor] of Object.entries(descriptors))if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];
 }
});

test('transport failures distinguish interrupted reads from unconfirmed writes without replay',async()=>{
 const original=globalThis.fetch;let calls=0;
 try{
  globalThis.fetch=async()=>{calls++;throw new TypeError('Failed to fetch')};
  await assert.rejects(request('/api/state'),error=>error.code==='transport_unavailable'&&!error.unconfirmed);
  await assert.rejects(request('/api/actions',{method:'POST',body:{action:'session.pin'}}),error=>error.code==='transport_unavailable'&&error.unconfirmed);
  assert.equal(calls,2);
 }finally{globalThis.fetch=original}
});
test('transport errors name only the action so banner policy can distinguish presentation from mutation',async()=>{
 const original=globalThis.fetch;let calls=0;
 try{
  globalThis.fetch=async()=>{calls++;throw new TypeError('Disconnected')};
  for(const action of ['view.update','attention.read','shell.view.update','updates.check','updates.diagnostics','conversation.send','workspace.delete']){
   await assert.rejects(request('/api/actions?private=never-retain',{method:'POST',body:{action,args:{text:'private message'}}}),error=>{
    assert.equal(error.unconfirmed,true);
    assert.equal(error.requestAction,action);
    assert.equal(error.requestPath,'/api/actions');
    assert.doesNotMatch(JSON.stringify(error),/never-retain|private message/);
    return true;
   });
  }
  assert.equal(calls,7,'Unknown effects are not replayed');
 }finally{globalThis.fetch=original}
});
test('disconnect while reading an acknowledgement is still an unconfirmed write',async()=>{
 const original=globalThis.fetch;
 try{
  globalThis.fetch=async()=>({headers:new Headers(),text:async()=>{throw new TypeError('Load failed')}});
  await assert.rejects(request('/api/actions',{method:'POST',body:{}}),error=>error.code==='transport_unavailable'&&error.unconfirmed);
 }finally{globalThis.fetch=original}
});
test('intentional aborts and server rejections retain their original meaning',async()=>{
 const original=globalThis.fetch,abort=new DOMException('Cancelled','AbortError');
 try{
  globalThis.fetch=async()=>{throw abort};
  await assert.rejects(request('/api/state'),error=>error===abort);
  globalThis.fetch=async()=>new Response(JSON.stringify({error:'Permission denied'}),{status:403});
  await assert.rejects(request('/api/actions',{method:'POST'}),error=>error.status===403&&error.code!=='transport_unavailable');
 }finally{globalThis.fetch=original}
});

test('support timings retain correlation and exclude query strings and bodies',async()=>{
 const {recentRequestTimings}=await import('../src/api.js');
 const original=globalThis.fetch;
 try{
  globalThis.fetch=async()=>new Response('{"accepted":true}',{headers:{'Server-Timing':'app;dur=12.3','X-Amplifier-Request-Id':'request-1'}});
  await request('/api/actions?private=secret',{method:'POST',body:{action:'session.create',args:{text:'private prompt'}}});
  const row=recentRequestTimings().at(-1);
  assert.equal(row.serverMs,12.3);assert.equal(row.requestId,'request-1');assert.equal(row.action,'session.create');
  assert.equal(row.route,'/api/actions');assert.ok(row.elapsedMs>=0);
  assert.ok(!JSON.stringify(row).includes('private'));
 }finally{globalThis.fetch=original}
});

test('history authentication changes invalidate once and ignore older in-flight responses',async()=>{
 const api=await import('../src/api.js?history-auth-test'),original=globalThis.fetch;
 const changes=[],stop=api.onAuthenticationChange(scope=>changes.push(scope));
 const response=scope=>new Response(JSON.stringify({accepted:true,state:{client:{kind:'web'}}}),{headers:{'X-Amplifier-History-Scope':scope}});
 let release;
 try{
  globalThis.fetch=async()=>response('scope-a');
  assert.equal((await api.request('/api/actions')).state.client.historyScope,'scope-a');
  assert.equal(changes.length,0);
  globalThis.fetch=()=>new Promise(resolve=>{release=resolve});
  const old=api.request('/api/actions');
  globalThis.fetch=async()=>response('scope-b');
  assert.equal((await api.request('/api/actions')).state.client.historyScope,'scope-b');
  assert.deepEqual(changes,['scope-b']);
  release(response('scope-a'));
  assert.equal((await old).state.client.historyScope,undefined);
  await api.request('/api/actions');assert.equal(changes.length,1);
  globalThis.fetch=async()=>new Response('{"error":"Authentication required."}',{status:401});
  await assert.rejects(api.request('/api/state'),error=>error.status===401);
  await assert.rejects(api.request('/api/state'),error=>error.status===401);
  assert.deepEqual(changes,['scope-b',null]);
 }finally{stop();globalThis.fetch=original}
});

test('review authentication readiness comes only from the current transport baseline',async()=>{
 const api=await import('../src/api.js?review-auth-baseline'),original=globalThis.fetch;
 const client={id:'private-browser',historyScope:'account-a',hostInstanceId:'host-a'};
 let notifications=0;const stop=api.onAuthenticationBaseline(()=>notifications++);
 try{
  assert.equal(api.confirmAuthenticationBaseline(client,0),true);
  globalThis.fetch=async()=>new Response('{"error":"Expired"}',{status:401});
  await assert.rejects(api.request('/api/state'));
  const version=api.authenticationBoundary().generation;
  assert.equal(api.authenticationBoundary().baseline,null);
  assert.equal(api.confirmAuthenticationBaseline(client,version-1),false);
  globalThis.fetch=async()=>new Response('{}',{headers:{'X-Amplifier-History-Scope':'account-b'}});
  await api.request('/api/state');
  assert.equal(api.confirmAuthenticationBaseline(client,version),false,'old account cannot reopen');
  assert.equal(api.confirmAuthenticationBaseline({...client,historyScope:'account-b'},version),true);
  assert.equal(notifications,2);
  assert.equal(api.authenticationBoundary().baseline.scope,'account-b');
 }finally{stop();globalThis.fetch=original}
});
