import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act as renderAct} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {useTranscriptSuggestion}=await server.ssrLoadModule('/src/use-transcript-suggestion.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>server.close());

function makeState(overrides={}){
 return {
  client:{hostInstanceId:'host-1',historyScope:'principal'},
  configurationRevision:1,
  selectedSessionId:'s1',
  view:{},
  settings:{chatHelpers:{autoName:true,continuousRenaming:false,suggestedMessages:true,revision:'rev-1'}},
  sessions:[
   {id:'s1',status:'idle',messages:[{id:'u1',role:'user',text:'Hi'},{id:'a1',role:'assistant',text:'Hello!'}]},
   {id:'s2',status:'idle',messages:[{id:'u2',role:'user',text:'Second'},{id:'a2',role:'assistant',text:'Answer 2'}]},
  ],
  ...overrides,
 };
}

async function mountHook(initialState,handler,hookOptions={}){
 let state=initialState,opts=hookOptions,result,root;
 const calls=[];
 const act=async(action,args,meta)=>{
  calls.push({action,args,meta});
  return handler(action,args,meta);
 };
 function Probe(){
  result=useTranscriptSuggestion({state,act,...opts});
  return null;
 }
 const render=async(nextState=state,nextOpts=opts)=>{
  state=nextState;opts=nextOpts;
  await renderAct(async()=>{
   if(root)root.update(React.createElement(Probe));
   else root=create(React.createElement(Probe));
  });
 };
 await render();
 return {calls,render,get current(){return result;},unmount:()=>renderAct(async()=>root.unmount())};
}

test('enabled by default and requests once per idle assistant turn',async()=>{
 const state=makeState({settings:{}});
 const h=await mountHook(state,async(action,args)=>{
  if(action==='session.suggestion.request'){
   return {accepted:true,result:{sessionId:args.sessionId,requestId:args.requestId,status:'ready',suggestion:'Ask for a summary',sourceKey:'src-1',error:null,reused:true}};
  }
  return {accepted:true,result:{status:'idle'}};
 });
 try{
  assert.equal(h.calls.filter(c=>c.action==='session.suggestion.request').length,1);
  assert.equal(h.calls[0].args.sessionId,'s1');
  assert.equal(h.calls[0].args.expectedLastMessageId,'a1');
  assert.equal(h.current.ghost?.text,'Ask for a summary');
  assert.equal(h.current.ghost?.sourceKey,'src-1');

  // Re-rendering with same turn does not fire a second request.
  await h.render({...state});
  assert.equal(h.calls.filter(c=>c.action==='session.suggestion.request').length,1);

  // Accepting clears ghost cleanly.
  await renderAct(async()=>{h.current.ghost.accept();});
  assert.equal(h.current.ghost,null);
 }finally{await h.unmount();}
});

test('does not request when disabled in settings or unsupported',async()=>{
 const disabled=makeState({settings:{chatHelpers:{suggestedMessages:false,revision:'rev-1'}}});
 const h1=await mountHook(disabled,async()=>({accepted:true,result:{status:'ready',suggestion:'Should not run'}}));
 try{
  assert.deepEqual(h1.calls,[]);
  assert.equal(h1.current.ghost,null);
 }finally{await h1.unmount();}

 const h2=await mountHook(makeState(),async()=>({accepted:true,result:{status:'ready',suggestion:'Should not run'}}),{supported:false});
 try{
  assert.deepEqual(h2.calls,[]);
  assert.equal(h2.current.ghost,null);
 }finally{await h2.unmount();}
});

test('polls pending suggestions until ready, reports pending state, and shows result',async()=>{
 let statusCalls=0;
 const h=await mountHook(makeState(),async(action,args)=>{
  if(action==='session.suggestion.request'){
   return {accepted:true,result:{sessionId:args.sessionId,requestId:args.requestId,status:'pending',suggestion:null,sourceKey:'src-1',error:null,reused:false}};
  }
  if(action==='session.suggestion.status'){
   statusCalls++;
   if(statusCalls<2)return {accepted:true,result:{sessionId:args.sessionId,requestId:args.requestId,status:'pending',suggestion:null,sourceKey:'src-1',error:null,reused:false}};
   return {accepted:true,result:{sessionId:args.sessionId,requestId:args.requestId,status:'ready',suggestion:'Run the build now',sourceKey:'src-1',error:null,reused:false}};
  }
  return {accepted:true,result:{status:'idle'}};
 },{pollMs:15,timeoutMs:2000});
 try{
  assert.equal(h.current.ghost,null);
  assert.equal(h.current.pending,true);
  await renderAct(async()=>{await new Promise(r=>setTimeout(r,80));});
  assert.equal(statusCalls,2);
  assert.equal(h.current.pending,false);
  assert.equal(h.current.ghost?.text,'Run the build now');
 }finally{await h.unmount();}
});

test('cancels in-flight request on chat switch, typing, and unmount, and never leaks suggestions across chats',async()=>{
 const state=makeState();
 const h=await mountHook(state,async(action,args)=>{
  if(action==='session.suggestion.request'){
   if(args.sessionId==='s1'){
    return {accepted:true,result:{sessionId:'s1',requestId:args.requestId,status:'pending',suggestion:null,sourceKey:'src-1',error:null,reused:false}};
   }
   return {accepted:true,result:{sessionId:'s2',requestId:args.requestId,status:'ready',suggestion:'Follow up on s2',sourceKey:'src-2',error:null,reused:false}};
  }
  return {accepted:true,result:{sessionId:args.sessionId,requestId:args.requestId,status:'idle'}};
 },{pollMs:5000,timeoutMs:10000});
 try{
  // Switch from s1 (pending) -> s2 (ready): s1 must be cancelled and s2 suggestion shown.
  const s2State={...state,selectedSessionId:'s2'};
  await h.render(s2State);
  assert.ok(h.calls.some(c=>c.action==='session.suggestion.cancel'&&c.args.sessionId==='s1'));
  assert.equal(h.current.ghost?.text,'Follow up on s2');
  assert.equal(h.current.pending,false);

  // User starts typing -> ghost hides immediately and does not leak.
  await renderAct(async()=>{h.current.supersede('editor-input');});
  assert.equal(h.current.ghost,null);
  await h.render({...s2State,view:{draft:'Hello'}});
  assert.equal(h.current.ghost,null);
 }finally{await h.unmount();}
});

test('restores cached suggestion after typing/clearing, undo after accept, and switching chats without re-requesting',async()=>{
 const state=makeState();
 const h=await mountHook(state,async(action,args)=>{
  if(action==='session.suggestion.request'){
   const text=args.sessionId==='s1'?'Follow up on s1':'Follow up on s2';
   return {accepted:true,result:{sessionId:args.sessionId,requestId:args.requestId,status:'ready',suggestion:text,sourceKey:'src-'+args.sessionId,error:null,reused:false}};
  }
  return {accepted:true,result:{status:'idle'}};
 });
 try{
  assert.equal(h.current.ghost?.text,'Follow up on s1');
  assert.equal(h.current.pending,false);

  // Accidental keypress (` or Space) hides ghost; clearing restores it immediately with zero extra requests.
  await renderAct(async()=>{h.current.supersede('editor-input');});
  await h.render({...state,view:{draft:'`'}});
  await renderAct(async()=>{h.current.supersede('editor-input-end');});
  assert.equal(h.current.ghost,null);
  await h.render({...state,view:{draft:''}});
  assert.equal(h.current.ghost?.text,'Follow up on s1');
  assert.equal(h.calls.filter(c=>c.action==='session.suggestion.request'&&c.args.sessionId==='s1').length,1);

  // Accepting then undoing back to an empty composer restores the suggestion.
  await renderAct(async()=>{h.current.ghost.accept();});
  assert.equal(h.current.ghost,null);
  await h.render({...state,view:{draft:'Follow up on s1'}});
  await h.render({...state,view:{draft:''}});
  assert.equal(h.current.ghost?.text,'Follow up on s1');

  // Switching to s2 and back to s1 preserves both chats' cached suggestions without re-requesting s1.
  await renderAct(async()=>{h.current.owner.suspend();});
  await h.render({...state,selectedSessionId:'s2'});
  assert.equal(h.current.ghost?.text,'Follow up on s2');
  await renderAct(async()=>{h.current.owner.suspend();});
  await h.render({...state,selectedSessionId:'s1'});
  assert.equal(h.current.ghost?.text,'Follow up on s1');
  assert.equal(h.calls.filter(c=>c.action==='session.suggestion.request'&&c.args.sessionId==='s1').length,1);
 }finally{await h.unmount();}
});

test('explicit dismissal keeps suggestion hidden until next turn or invalidate',async()=>{
 const state=makeState();
 const h=await mountHook(state,async(action,args)=>{
  if(action==='session.suggestion.request'){
   return {accepted:true,result:{sessionId:args.sessionId,requestId:args.requestId,status:'ready',suggestion:'Suggested reply',sourceKey:'src-1',error:null,reused:false}};
  }
  return {accepted:true,result:{status:'idle'}};
 });
 try{
  assert.equal(h.current.ghost?.text,'Suggested reply');
  await renderAct(async()=>{h.current.ghost.dismiss();});
  assert.equal(h.current.ghost,null);

  // Typing and clearing or switching away and back must keep it dismissed.
  await h.render({...state,view:{draft:'x'}});
  await h.render({...state,view:{draft:''}});
  assert.equal(h.current.ghost,null);
  await h.render({...state,selectedSessionId:'s2'});
  await h.render({...state,selectedSessionId:'s1'});
  assert.equal(h.current.ghost,null);

  // A new assistant turn clears dismissal and requests a fresh suggestion.
  const nextTurn=makeState({
   sessions:[
    {id:'s1',status:'idle',messages:[{id:'u1',role:'user',text:'Hi'},{id:'a1',role:'assistant',text:'Hello!'},{id:'u2',role:'user',text:'More'},{id:'a2',role:'assistant',text:'Done!'}]},
    state.sessions[1],
   ],
  });
  await h.render(nextTurn);
  assert.equal(h.current.ghost?.text,'Suggested reply');
 }finally{await h.unmount();}
});

test('re-requests cleanly after mid-flight cancellation, skips unconfigured helpers, and remembers settled empty',async()=>{
 let s1Calls=0;
 const state=makeState();
 const h=await mountHook(state,async(action,args)=>{
  if(action==='session.suggestion.request'){
   if(args.sessionId==='s1'){
    s1Calls++;
    if(s1Calls===1)return {accepted:true,result:{sessionId:'s1',requestId:args.requestId,status:'pending',suggestion:null,sourceKey:'src-1',error:null,reused:false}};
    return {accepted:true,result:{sessionId:'s1',requestId:args.requestId,status:'ready',suggestion:'Recovered suggestion',sourceKey:'src-1',error:null,reused:false}};
   }
   return {accepted:true,result:{sessionId:'s2',requestId:args.requestId,status:'empty',suggestion:null,sourceKey:'src-2',error:null,reused:false}};
  }
  return {accepted:true,result:{status:'idle'}};
 },{pollMs:5000,timeoutMs:10000});
 try{
  assert.equal(h.current.pending,true);
  // Switch away while s1 is still pending -> cancels s1.
  await h.render({...state,selectedSessionId:'s2'});
  assert.equal(h.current.pending,false);
  assert.equal(h.current.ghost,null);

  // Switch back to s1 -> s1 was cancelled (not settled), so it cleanly requests again and lands.
  await h.render({...state,selectedSessionId:'s1'});
  assert.equal(s1Calls,2);
  assert.equal(h.current.ghost?.text,'Recovered suggestion');

  // Switch back to s2 -> s2 settled as empty, so it does not spam another request.
  await h.render({...state,selectedSessionId:'s2'});
  assert.equal(h.calls.filter(c=>c.action==='session.suggestion.request'&&c.args.sessionId==='s2').length,1);
 }finally{await h.unmount();}

 const unconfigured=makeState({settings:{chatHelpers:{suggestedMessages:true,resolved:{configured:false},revision:'rev-u'}}});
 const hUnconf=await mountHook(unconfigured,async()=>({accepted:true,result:{status:'ready',suggestion:'Should not fire'}}));
 try{
  assert.deepEqual(hUnconf.calls,[]);
  assert.equal(hUnconf.current.pending,false);
 }finally{await hUnconf.unmount();}
});

test('retries transient failures on re-eligibility with a bounded attempt cap and ignores late cancelled results',async()=>{
 // 1. Failed response retries once composer cycles through typing/clearing, and respects MAX_ATTEMPTS=3.
 let attempts=0;
 const state=makeState();
 const hFail=await mountHook(state,async(action,args)=>{
  if(action==='session.suggestion.request'){
   attempts++;
   if(attempts===1)return {accepted:true,result:{sessionId:args.sessionId,requestId:args.requestId,status:'failed',suggestion:null,sourceKey:null,error:'transient',reused:false}};
   return {accepted:true,result:{sessionId:args.sessionId,requestId:args.requestId,status:'ready',suggestion:'Recovered after failure',sourceKey:'src-r',error:null,reused:false}};
  }
  return {accepted:true,result:{status:'idle'}};
 });
 try{
  assert.equal(attempts,1);
  assert.equal(hFail.current.ghost,null);
  // Staying eligible does not spin-loop.
  await hFail.render({...state});
  assert.equal(attempts,1);
  // Typing and clearing re-arms retry and succeeds.
  await hFail.render({...state,view:{draft:'a'}});
  await hFail.render({...state,view:{draft:''}});
  assert.equal(attempts,2);
  assert.equal(hFail.current.ghost?.text,'Recovered after failure');
 }finally{await hFail.unmount();}

 // Persistent failures enter cooldown after 3 failures, then recover once cooldown expires.
 let capCalls=0;
 const hCap=await mountHook(state,async(action,args)=>{
  if(action==='session.suggestion.request'){
   capCalls++;
   if(capCalls<=3)return {accepted:true,result:{sessionId:args.sessionId,requestId:args.requestId,status:'failed',suggestion:null,sourceKey:null,error:'down',reused:false}};
   return {accepted:true,result:{sessionId:args.sessionId,requestId:args.requestId,status:'ready',suggestion:'Recovered after cooldown',sourceKey:'src-cd',error:null,reused:false}};
  }
  return {accepted:true,result:{status:'idle'}};
 },{failureCooldownMs:35});
 try{
  for(let i=0;i<5;i++){
   await hCap.render({...state,view:{draft:'x'}});
   await hCap.render({...state,view:{draft:''}});
  }
  assert.equal(capCalls,3,'cooldown stops immediate failure storms after 3 failures');
  await renderAct(async()=>{await new Promise(r=>setTimeout(r,45));});
  await hCap.render({...state,view:{draft:'y'}});
  await hCap.render({...state,view:{draft:''}});
  assert.equal(capCalls,4);
  assert.equal(hCap.current.ghost?.text,'Recovered after cooldown');
 }finally{await hCap.unmount();}

 // Cancellations and backend idle races NEVER exhaust the failure budget: 4th attempt succeeds cleanly.
 let cancelAttempts=0;
 const hCancel=await mountHook(state,async(action,args)=>{
  if(action==='session.suggestion.request'){
   cancelAttempts++;
   if(cancelAttempts<=3)return {accepted:true,result:{sessionId:args.sessionId,requestId:args.requestId,status:'pending',suggestion:null,sourceKey:'src-c',error:null,reused:false}};
   return {accepted:true,result:{sessionId:args.sessionId,requestId:args.requestId,status:'ready',suggestion:'Recovered after 3 cancels',sourceKey:'src-c',error:null,reused:false}};
  }
  return {accepted:true,result:{status:'idle'}};
 },{pollMs:5000,timeoutMs:10000});
 try{
  for(let i=0;i<3;i++){
   await hCancel.render({...state,view:{draft:'z'}});
   await hCancel.render({...state,view:{draft:''}});
  }
  assert.equal(cancelAttempts,4);
  assert.equal(hCancel.current.ghost?.text,'Recovered after 3 cancels');
 }finally{await hCancel.unmount();}

 let idleAttempts=0;
 const hIdle=await mountHook(state,async(action,args)=>{
  if(action==='session.suggestion.request'){
   idleAttempts++;
   if(idleAttempts<=3)return {accepted:true,result:{sessionId:args.sessionId,requestId:args.requestId,status:'idle',suggestion:null,sourceKey:null,error:null,reused:false}};
   return {accepted:true,result:{sessionId:args.sessionId,requestId:args.requestId,status:'ready',suggestion:'Recovered after 3 idles',sourceKey:'src-i',error:null,reused:false}};
  }
  return {accepted:true,result:{status:'idle'}};
 });
 try{
  for(let i=0;i<3;i++){
   await hIdle.render({...state,view:{draft:'q'}});
   await hIdle.render({...state,view:{draft:''}});
  }
  assert.equal(idleAttempts,4);
  assert.equal(hIdle.current.ghost?.text,'Recovered after 3 idles');
 }finally{await hIdle.unmount();}

 // 2. Late deferred ready response resolving after suspend() cancellation is ignored completely.
 let resolveDeferred;
 const hLate=await mountHook(state,async(action,args)=>{
  if(action==='session.suggestion.request'){
   return await new Promise(resolve=>{resolveDeferred=resolve;});
  }
  return {accepted:true,result:{status:'idle'}};
 });
 try{
  await renderAct(async()=>{hLate.current.owner.suspend();});
  await renderAct(async()=>{
   resolveDeferred({accepted:true,result:{sessionId:'s1',requestId:'late',status:'ready',suggestion:'Should be fenced',sourceKey:'src-late',error:null,reused:false}});
   await Promise.resolve();
  });
  assert.equal(hLate.current.ghost,null);
  assert.equal(hLate.current.pending,false);
 }finally{await hLate.unmount();}
});

test('forgetSession and session-addressed invalidate isolate sessions without restarting unrelated pending requests',async()=>{
 const state=makeState();
 const h=await mountHook(state,async(action,args)=>{
  if(action==='session.suggestion.request'){
   if(args.sessionId==='s1'){
    return {accepted:true,result:{sessionId:'s1',requestId:args.requestId,status:'pending',suggestion:null,sourceKey:'src-1',error:null,reused:false}};
   }
   return {accepted:true,result:{sessionId:'s2',requestId:args.requestId,status:'ready',suggestion:'Ready on s2',sourceKey:'src-2',error:null,reused:false}};
  }
  return {accepted:true,result:{status:'idle'}};
 },{pollMs:5000,timeoutMs:10000});
 try{
  assert.equal(h.current.pending,true);
  assert.equal(h.calls.filter(c=>c.action==='session.suggestion.request'&&c.args.sessionId==='s1').length,1);

  // Archiving or invalidating unrelated s2 must NOT cancel or restart s1's active pending request.
  await renderAct(async()=>{h.current.owner.forgetSession('s2');});
  await renderAct(async()=>{h.current.owner.invalidate('s2');});
  assert.equal(h.calls.filter(c=>c.action==='session.suggestion.cancel'&&c.args.sessionId==='s1').length,0);
  assert.equal(h.calls.filter(c=>c.action==='session.suggestion.request'&&c.args.sessionId==='s1').length,1);
  assert.equal(h.current.pending,true);

  // Switch to s2, dismiss it, then navigate to new-chat (null selection) and call invalidate() -> s2 stays dismissed.
  await h.render({...state,selectedSessionId:'s2'});
  assert.equal(h.current.ghost?.text,'Ready on s2');
  await renderAct(async()=>{h.current.ghost.dismiss();});
  assert.equal(h.current.ghost,null);
  await h.render({...state,selectedSessionId:null});
  await renderAct(async()=>{h.current.owner.invalidate();});
  await h.render({...state,selectedSessionId:'s2'});
  assert.equal(h.current.ghost,null);

  // Explicit global invalidate('*') (e.g. Chat helpers config change) clears s2's dismissal and re-requests.
  await renderAct(async()=>{h.current.owner.invalidate('*');});
  assert.equal(h.current.ghost?.text,'Ready on s2');

  // Archiving the currently open chat (forgetSession(selectedSid)) clears it without immediately issuing a new request.
  const s2BeforeForget=h.calls.filter(c=>c.action==='session.suggestion.request'&&c.args.sessionId==='s2').length;
  await renderAct(async()=>{h.current.owner.forgetSession('s2');});
  assert.equal(h.current.ghost,null);
  assert.equal(h.calls.filter(c=>c.action==='session.suggestion.request'&&c.args.sessionId==='s2').length,s2BeforeForget);
 }finally{await h.unmount();}
});

test('persistent lightbulb restores dismissed ghost instantly, cycles with declined context, and preserves previous on empty/repeat/failure',async()=>{
 const replies=['First suggestion','Second suggestion','Second suggestion'];
 let reqIdx=0;
 const state=makeState();
 const h=await mountHook(state,async(action,args)=>{
  if(action==='session.suggestion.request'){
   const next=replies[reqIdx++]??null;
   if(next===null)return {accepted:true,result:{sessionId:args.sessionId,requestId:args.requestId,status:'empty',suggestion:null,sourceKey:'src-1',error:null,reused:false}};
   return {accepted:true,result:{sessionId:args.sessionId,requestId:args.requestId,status:'ready',suggestion:next,sourceKey:'src-1',error:null,reused:false}};
  }
  return {accepted:true,result:{status:'idle'}};
 });
 try{
  assert.equal(h.current.ghost?.text,'First suggestion');
  assert.equal(h.current.button.visible,true);
  assert.equal(h.current.button.disabled,false);
  assert.equal(h.current.button.mode,'retry-ghost');

  // Dismiss then click lightbulb -> restores cached suggestion with zero new API calls.
  await renderAct(async()=>{h.current.ghost.dismiss();});
  assert.equal(h.current.ghost,null);
  assert.equal(h.current.button.mode,'restore');
  const callsBeforeRestore=h.calls.filter(c=>c.action==='session.suggestion.request').length;
  await renderAct(async()=>{h.current.trigger();});
  assert.equal(h.current.ghost?.text,'First suggestion');
  assert.equal(h.calls.filter(c=>c.action==='session.suggestion.request').length,callsBeforeRestore,'restore needs zero network calls');

  // Click lightbulb while ghost is showing -> requests a different suggestion with declined list.
  await renderAct(async()=>{h.current.trigger();});
  const reqs=h.calls.filter(c=>c.action==='session.suggestion.request');
  assert.equal(reqs.length,2);
  assert.equal(reqs[1].args.manual,true);
  assert.deepEqual(reqs[1].args.declined,['First suggestion']);
  assert.equal(h.current.ghost?.text,'Second suggestion');

  // Repeat of declined suggestion -> preserves Second suggestion and surfaces a concise notice.
  await renderAct(async()=>{h.current.trigger();});
  assert.equal(h.current.ghost?.text,'Second suggestion');
  assert.match(h.current.notice||'',/No different suggestion/i);

  // Empty response on retry -> still preserves Second suggestion.
  await renderAct(async()=>{h.current.trigger();});
  assert.equal(h.current.ghost?.text,'Second suggestion');
  assert.match(h.current.notice||'',/No different suggestion/i);
 }finally{await h.unmount();}
});

test('Option A: when automatic suggestions are off, zero auto calls fire but manual lightbulb generates, polls, and cancels cleanly',async()=>{
 let pollCount=0;
 const disabled=makeState({settings:{chatHelpers:{suggestedMessages:false,revision:'rev-off'}}});
 const h=await mountHook(disabled,async(action,args)=>{
  if(action==='session.suggestion.request'){
   return {accepted:true,result:{sessionId:args.sessionId,requestId:args.requestId,status:'pending',suggestion:null,sourceKey:'src-off',error:null,reused:false}};
  }
  if(action==='session.suggestion.status'){
   pollCount++;
   if(pollCount<2)return {accepted:true,result:{sessionId:args.sessionId,requestId:args.requestId,status:'pending',suggestion:null,sourceKey:'src-off',error:null,reused:false}};
   return {accepted:true,result:{sessionId:args.sessionId,requestId:args.requestId,status:'ready',suggestion:'On-demand follow-up',sourceKey:'src-off',error:null,reused:false}};
  }
  return {accepted:true,result:{status:'idle'}};
 },{pollMs:15,timeoutMs:2000});
 try{
  assert.deepEqual(h.calls,[],'auto suggestions stay off');
  assert.equal(h.current.button.visible,true);
  assert.equal(h.current.button.disabled,false);
  assert.equal(h.current.button.mode,'suggest');

  await renderAct(async()=>{h.current.trigger();});
  assert.equal(h.current.pending,true);
  assert.equal(h.current.button.mode,'cancel');
  assert.equal(h.calls[0].args.manual,true);

  await renderAct(async()=>{await new Promise(r=>setTimeout(r,80));});
  assert.equal(h.current.pending,false);
  assert.equal(h.current.ghost?.text,'On-demand follow-up');
 }finally{await h.unmount();}
});

test('cancelling an automatic pending request via lightbulb suppresses immediate auto-restart',async()=>{
 const state=makeState();
 const h=await mountHook(state,async(action,args)=>{
  if(action==='session.suggestion.request'){
   return {accepted:true,result:{sessionId:args.sessionId,requestId:args.requestId,status:'pending',suggestion:null,sourceKey:'src-auto',error:null,reused:false}};
  }
  return {accepted:true,result:{status:'idle'}};
 },{pollMs:5000,timeoutMs:10000});
 try{
  assert.equal(h.current.pending,true);
  assert.equal(h.calls.filter(c=>c.action==='session.suggestion.request').length,1);
  await renderAct(async()=>{h.current.trigger();});
  assert.equal(h.current.pending,false);
  await h.render({...state});
  assert.equal(h.calls.filter(c=>c.action==='session.suggestion.request').length,1,'must not auto-restart immediately after cancel');
  assert.equal(h.calls.filter(c=>c.action==='session.suggestion.cancel').length,1);
 }finally{await h.unmount();}
});

test('State 3 draft assistance works on Turn 0 and busy chats, retries from unchanged baseDraft, enforces length limit and inline quote guard',async()=>{
 const responses=['First rewrite:\n- Point A\n- Point B','Second rewrite:\n- Better angle','Third rewrite','Fourth rewrite'];
 let idx=0;
 const newChat=makeState({selectedSessionId:null,view:{draft:'make this clearer'},settings:{chatHelpers:{suggestedMessages:false,revision:'rev-1'}}});
 const h=await mountHook(newChat,async(action,args)=>{
  if(action==='session.suggestion.request'){
   const text=responses[idx++]??null;
   return {accepted:true,result:{sessionId:args.sessionId??null,requestId:args.requestId,status:text?'ready':'empty',suggestion:text,sourceKey:null,error:null,reused:false}};
  }
  return {accepted:true,result:{status:'idle'}};
 },{draft:'make this clearer'});
 try{
  assert.equal(h.calls.length,0,'never auto-sends draft');
  assert.equal(h.current.button.visible,true);
  assert.equal(h.current.button.disabled,false);
  assert.equal(h.current.button.mode,'assist-draft');

  // Turn 0 omits sessionId cleanly.
  await renderAct(async()=>{h.current.trigger();});
  assert.equal(Object.hasOwn(h.calls[0].args,'sessionId'),false,'Turn 0 omits sessionId');
  assert.equal(h.calls[0].args.manual,true);
  assert.equal(h.calls[0].args.draft,'make this clearer');
  assert.equal(h.current.draftSuggestion?.text,'First rewrite:\n- Point A\n- Point B');
  assert.equal(h.current.draftSuggestion?.baseDraft,'make this clearer');
  assert.equal(h.current.button.mode,'retry-draft');

  // Clicking bulb again while preview visible retries from original baseDraft with declined list.
  await renderAct(async()=>{h.current.trigger();});
  assert.equal(h.calls[1].args.draft,'make this clearer');
  assert.deepEqual(h.calls[1].args.declined,['First rewrite:\n- Point A\n- Point B']);
  assert.equal(h.current.draftSuggestion?.text,'Second rewrite:\n- Better angle');

  // Dismissing preview with × records it as declined so next click avoids repeating it.
  await renderAct(async()=>{h.current.draftSuggestion.dismiss();});
  assert.equal(h.current.draftSuggestion,null);
  await renderAct(async()=>{h.current.trigger();});
  assert.deepEqual(h.calls[2].args.declined,['First rewrite:\n- Point A\n- Point B','Second rewrite:\n- Better angle']);

  // Session-addressed invalidate clears declined draft history for that session.
  const chatDraft=makeState({selectedSessionId:'s1',view:{draft:'draft on s1'},settings:{chatHelpers:{suggestedMessages:false,revision:'rev-1'}}});
  await h.render(chatDraft,{draft:'draft on s1'});
  await renderAct(async()=>{h.current.trigger();});
  await renderAct(async()=>{h.current.draftSuggestion.dismiss();});
  await renderAct(async()=>{h.current.owner.invalidate('s1');});
  await renderAct(async()=>{h.current.trigger();});
  assert.equal(h.calls.at(-1).args.declined,undefined,'invalidate(sid) clears declined draft history for that session');

  // Active IME composition (Android Gboard) must NOT disable the lightbulb or cancel in-flight draft requests.
  await h.render({...newChat,view:{draft:'gboard word'}},{draft:'gboard word',composing:true});
  assert.equal(h.current.button.disabled,false);
  assert.equal(h.current.button.mode,'assist-draft');
  await renderAct(async()=>{h.current.supersede('composition-start');});
  assert.equal(h.current.button.disabled,false);

  // Editing the draft immediately hides the stale preview.
  await h.render({...newChat,view:{draft:'make this clearer please'}},{draft:'make this clearer please'});
  assert.equal(h.current.draftSuggestion,null);

  // Oversized draft (>6000 chars) sets a clear notice without calling the backend.
  const huge='x'.repeat(6001);
  await h.render({...newChat,view:{draft:huge}},{draft:huge});
  const callsBeforeHuge=h.calls.length;
  await renderAct(async()=>{h.current.trigger();});
  assert.equal(h.calls.length,callsBeforeHuge);
  assert.match(h.current.notice||'',/6,000/);

  // Inline quotes disable draft assistance with explanatory label.
  await h.render({...newChat,view:{draft:'with quote'}},{draft:'with quote',hasInlineQuotes:true});
  assert.equal(h.current.button.disabled,true);
  assert.match(h.current.button.title,/inline quotes/i);

  // Busy session still allows State 3 draft assistance.
  const busy=makeState({sessions:[{id:'s1',status:'working',messages:[{id:'u1',role:'user',text:'Hi'}]}],view:{draft:'queue follow-up'}});
  await h.render(busy,{draft:'queue follow-up'});
  assert.equal(h.current.button.disabled,false);
  assert.equal(h.current.button.mode,'assist-draft');
 }finally{await h.unmount();}
});
