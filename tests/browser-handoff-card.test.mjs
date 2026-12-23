import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

const h=React.createElement;
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ApprovalCard,approvalGroups,PermissionHistory}=await server.ssrLoadModule('/src/approval-card.jsx');
const {resolveBrowserHandoffState,safeHandoffOrigin,safeHandoffOpenUrl}=await server.ssrLoadModule('/src/browser-handoff-card.jsx');
test.after(()=>server.close());

const textOf=node=>{
 if(node==null||typeof node==='boolean')return '';
 if(typeof node==='string'||typeof node==='number')return String(node);
 if(Array.isArray(node))return node.map(textOf).join('');
 return textOf(node.children);
};

const makeApproval=(patch={})=>({
 id:'browser-handoff:req-bh-1',
 kind:'browser-handoff',
 requiresHuman:true,
 status:'pending',
 title:'Spoofed title must be ignored',
 prompt:'Spoofed prompt must be ignored',
 requestHash:'bh-hash-123',
 browserHandoff:{
  requestId:'req-bh-1',
  state:'pending',
  mode:'link',
  origin:'https://slack.com',
  deviceLabel:'Your browser',
  purpose:'Authorize CLU in your personal Slack workspace',
  providedByAssistant:true,
  expiresAt:1800000900,
  expectedReturnOrigin:null,
 },
 ...patch,
});

test('safeHandoffOrigin, safeHandoffOpenUrl, and resolveBrowserHandoffState enforce strict origin and terminal-precedence rules',()=>{
 assert.equal(safeHandoffOrigin('https://slack.com'),'https://slack.com');
 assert.equal(safeHandoffOrigin('https://xn--bcher-kva.example'),'https://xn--bcher-kva.example');
 assert.equal(safeHandoffOrigin('https://slack.com/oauth/authorize'),null);
 assert.equal(safeHandoffOrigin('https://slack.com/?code=123'),null);
 assert.equal(safeHandoffOrigin('https://user:pass@slack.com'),null);
 assert.equal(safeHandoffOrigin('javascript:alert(1)'),null);
 assert.equal(safeHandoffOpenUrl('https://slack.com/signin','https://slack.com'),'https://slack.com/signin');
 assert.equal(safeHandoffOpenUrl('https://evil.example/signin','https://slack.com'),null);
 assert.equal(safeHandoffOpenUrl('https://user:pass@slack.com/signin','https://slack.com'),null);
 assert.equal(safeHandoffOpenUrl('javascript:alert(1)','https://slack.com'),null);

 // Terminal explicit outcomes ALWAYS win over stale pending/active statuses
 assert.equal(resolveBrowserHandoffState({status:'active',browserHandoffOutcome:'expired',browserHandoff:{state:'active'}}),'expired');
 assert.equal(resolveBrowserHandoffState({status:'pending',browserHandoffOutcome:'cancelled',browserHandoff:{state:'pending'}}),'cancelled');
 assert.equal(resolveBrowserHandoffState({status:'completed'}),'completed');
 assert.equal(resolveBrowserHandoffState({status:'unavailable'}),'unavailable');
 // Any supplied unrecognized or empty state field fails closed to 'unknown'
 assert.equal(resolveBrowserHandoffState({status:'active',browserHandoffOutcome:'bogus-state'}),'unknown');
 assert.equal(resolveBrowserHandoffState({status:'active',browserHandoff:{state:'bogus'}}),'unknown');
 assert.equal(resolveBrowserHandoffState({status:'bogus',browserHandoff:{state:'pending'}}),'unknown');
 assert.equal(resolveBrowserHandoffState({status:'pending',browserHandoffOutcome:''}),'unknown');
});

test('BrowserHandoffCard uses fixed trusted copy, truthful mode-specific privacy assurance, and fails closed on invalid disclosures',()=>{
 const comp=makeApproval({
  browserHandoff:{
   ...makeApproval().browserHandoff,
   origin:'https://xn--bcher-kva.example',
   deviceLabel:"Brian's MacBook Pro",
   mode:'component',
   expectedReturnOrigin:'https://app.example.com',
  },
 });
 let rComp;
 act(()=>{rComp=create(h(ApprovalCard,{approval:comp,sessionId:'s-1',act:async()=>({accepted:true})}));});
 const compText=textOf(rComp.toJSON());
 assert.match(compText,/https:\/\/xn--bcher-kva\.example/);
 assert.match(compText,/Brian's MacBook Pro/);
 assert.match(compText,/Purpose \(provided by the assistant\)/);
 assert.match(compText,/blocks screenshots and page reads/i);
 assert.doesNotMatch(compText,/Spoofed title|Spoofed prompt/);

 // Link mode MUST NOT overstate component observation-blocking guarantees
 let rLink;
 act(()=>{rLink=create(h(ApprovalCard,{approval:makeApproval(),sessionId:'s-1',act:async()=>({accepted:true})}));});
 const linkText=textOf(rLink.toJSON());
 assert.doesNotMatch(linkText,/blocks screenshots and page reads/i);
 assert.match(linkText,/without computer control/i);

 // Fail closed on missing hash, origin with path/query, mismatched approval.id, or missing assistant flag
 for(const broken of [
  makeApproval({requestHash:''}),
  makeApproval({id:'browser-handoff:wrong-id'}),
  makeApproval({browserHandoff:{...makeApproval().browserHandoff,origin:'https://slack.com/oauth?code=secret'}}),
  makeApproval({browserHandoff:{...makeApproval().browserHandoff,providedByAssistant:false}}),
 ]){
  let bad;
  act(()=>{bad=create(h(ApprovalCard,{approval:broken,sessionId:'s-1',act:async()=>({accepted:true})}));});
  assert.match(textOf(bad.toJSON()),/disclosures are incomplete/i);
  const badBtn=bad.root.find(b=>b.type==='button'&&b.props['data-action']==='computers.handoff.continue');
  assert.equal(badBtn.props.disabled,true);
 }
});

test('Link mode opens top-level tab with noopener (real browsers return null), shows neutral fallback link without falsely claiming blocked, and finishes on Done',async()=>{
 const calls=[];
 const opened=[];
 const origWindow=globalThis.window;
 // Per HTML spec, window.open with noopener ALWAYS returns null even on successful open!
 globalThis.window={open:(url,target,features)=>{opened.push({url,target,features});return null;}};
 try{
  const actFn=async(action,args)=>{
   calls.push({action,args});
   if(action==='computers.handoff.continue'){
    return {accepted:true,result:{requestId:'req-bh-1',state:'active',origin:'https://slack.com',openUrl:'https://slack.com/workspace-signin'}};
   }
   if(action==='computers.handoff.complete'){
    return {accepted:true,result:{requestId:'req-bh-1',state:'completed',origin:'https://slack.com'}};
   }
   return {accepted:true,result:{requestId:'req-bh-1',state:'cancelled'}};
  };
  let renderer;
  act(()=>{renderer=create(h(ApprovalCard,{approval:makeApproval(),sessionId:'s-1',act:actFn}));});
  await act(async()=>{await renderer.root.find(b=>b.type==='button'&&b.props['data-action']==='computers.handoff.continue').props.onClick();});

  assert.deepEqual(opened,[{url:'https://slack.com/workspace-signin',target:'_blank',features:'noopener,noreferrer'}]);
  const activeText=textOf(renderer.toJSON());
  assert.doesNotMatch(activeText,/Browser blocked/i);
  assert.doesNotMatch(activeText,/Browser tab opened/i);
  assert.match(activeText,/If no tab opened/i);
  const link=renderer.root.find(a=>a.type==='a'&&a.props['data-part']==='browser-handoff-open-link');
  assert.equal(link.props.href,'https://slack.com/workspace-signin');
  assert.equal(link.props.target,'_blank');
  assert.equal(link.props.rel,'noopener noreferrer');

  await act(async()=>{await renderer.root.find(b=>b.type==='button'&&b.props['data-action']==='computers.handoff.complete').props.onClick();});
  assert.equal(calls.length,2);
  assert.equal(calls[1].action,'computers.handoff.complete');
  assert.match(textOf(renderer.toJSON()),/verify the application result separately/i);
  assert.equal(renderer.root.findAll(a=>a.type==='a'&&a.props['data-part']==='browser-handoff-open-link').length,0);
 }finally{
  globalThis.window=origWindow;
 }
});

test('Single execution owner: component mode NEVER calls window.open; link mode errors on mismatched openUrl or missing requestId',async()=>{
 const opened=[];
 const origWindow=globalThis.window;
 globalThis.window={open:(url)=>{opened.push(url);return null;}};
 try{
  // Component mode must NEVER call window.open even if a response includes openUrl
  const comp=makeApproval({browserHandoff:{...makeApproval().browserHandoff,mode:'component',deviceLabel:"Brian's MacBook Pro"}});
  let rComp;
  act(()=>{rComp=create(h(ApprovalCard,{approval:comp,sessionId:'s-1',act:async()=>({accepted:true,result:{requestId:'req-bh-1',state:'active',openUrl:'https://slack.com/signin'}})}));});
  await act(async()=>{await rComp.root.find(b=>b.type==='button'&&b.props['data-action']==='computers.handoff.continue').props.onClick();});
  assert.deepEqual(opened,[]);

  // Link mode rejects mismatched openUrl origin with visible error (never claims tab opened)
  let rBad;
  act(()=>{rBad=create(h(ApprovalCard,{approval:makeApproval(),sessionId:'s-1',act:async()=>({accepted:true,result:{requestId:'req-bh-1',state:'active',openUrl:'https://evil.example/phish'}})}));});
  await act(async()=>{await rBad.root.find(b=>b.type==='button'&&b.props['data-action']==='computers.handoff.continue').props.onClick();});
  assert.deepEqual(opened,[]);
  assert.match(textOf(rBad.toJSON()),/destination could not be verified\. No tab was opened/i);

  // Link mode rejects missing/mismatched requestId in response
  let rWrongId;
  act(()=>{rWrongId=create(h(ApprovalCard,{approval:makeApproval(),sessionId:'s-1',act:async()=>({accepted:true,result:{requestId:'other-req',state:'active',openUrl:'https://slack.com/signin'}})}));});
  await act(async()=>{await rWrongId.root.find(b=>b.type==='button'&&b.props['data-action']==='computers.handoff.continue').props.onClick();});
  assert.deepEqual(opened,[]);
  assert.match(textOf(rWrongId.toJSON()),/mismatched browser handoff response/i);
 }finally{
  globalThis.window=origWindow;
 }
});

test('Late Continue settling after host expiry/cancellation/completion NEVER opens a tab, same-tick double-click is locked, and uncertain failure requires Check status',async()=>{
 const opened=[];
 const origWindow=globalThis.window;
 globalThis.window={open:(url)=>{opened.push(url);return null;}};
 try{
  // 1. Deferred Continue invalidated when host transitions to expired / cancelled / completed
  for(const terminalState of ['expired','cancelled','completed']){
   let resolveAct;
   const actFn=()=>new Promise(resolve=>{resolveAct=resolve;});
   let r;
   act(()=>{r=create(h(ApprovalCard,{approval:makeApproval(),sessionId:'s-1',act:actFn}));});
   const btn=r.root.find(b=>b.type==='button'&&b.props['data-action']==='computers.handoff.continue');
   const pendingPromise=btn.props.onClick();
   // Host terminates handoff before Continue responds!
   act(()=>{r.update(h(ApprovalCard,{approval:makeApproval({status:terminalState,browserHandoffOutcome:terminalState,browserHandoff:{...makeApproval().browserHandoff,state:terminalState}}),sessionId:'s-1',act:actFn}));});
   await act(async()=>{
    resolveAct({accepted:true,result:{requestId:'req-bh-1',state:'active',openUrl:'https://slack.com/late'}});
    await pendingPromise;
   });
   assert.deepEqual(opened,[]);
   assert.equal(r.toJSON().props['data-browser-handoff-state'],terminalState);
  }

  // 2. Same-tick double-click sends only ONE request via synchronous ref lock
  let callCount=0;
  let release;
  const slowAct=()=>{callCount++;return new Promise(res=>{release=res;});};
  let rLock;
  act(()=>{rLock=create(h(ApprovalCard,{approval:makeApproval(),sessionId:'s-1',act:slowAct}));});
  const cBtn=rLock.root.find(b=>b.type==='button'&&b.props['data-action']==='computers.handoff.continue');
  const p1=cBtn.props.onClick();
  const p2=cBtn.props.onClick();
  assert.equal(callCount,1);
  await act(async()=>{release({accepted:true,result:{requestId:'req-bh-1',state:'active',openUrl:'https://slack.com/ok'}});await Promise.all([p1,p2]);});
  assert.equal(opened.length,1);

  // 3. Uncertain transport failure locks replay and offers passive Check status reconciliation
  const seenActions=[];
  const failThenStatus=async(action)=>{
   seenActions.push(action);
   if(action==='computers.handoff.continue')throw Error('Connection lost');
   if(action==='computers.handoff.status')return {accepted:true,result:{requestId:'req-bh-1',state:'completed'}};
   return {accepted:true};
  };
  let rUnc;
  act(()=>{rUnc=create(h(ApprovalCard,{approval:makeApproval(),sessionId:'s-1',act:failThenStatus}));});
  await act(async()=>{await rUnc.root.find(b=>b.type==='button'&&b.props['data-action']==='computers.handoff.continue').props.onClick();});
  assert.equal(rUnc.root.findAll(b=>b.type==='button'&&b.props['data-action']==='computers.handoff.continue').length,0);
  const checkBtn=rUnc.root.find(b=>b.type==='button'&&b.props['data-action']==='computers.handoff.status');
  await act(async()=>{await checkBtn.props.onClick();});
  assert.deepEqual(seenActions,['computers.handoff.continue','computers.handoff.status']);
  assert.equal(rUnc.toJSON().props['data-browser-handoff-state'],'completed');
 }finally{
  globalThis.window=origWindow;
 }
});

test('approvalGroups and PermissionHistory honor terminal-outcome precedence, cover status-only completed/unavailable, and render only limited receipt fields',()=>{
 const groups=approvalGroups({
  approvals:[
   makeApproval({id:'browser-handoff:p1',status:'pending',browserHandoff:{...makeApproval().browserHandoff,requestId:'p1',state:'pending'}}),
   makeApproval({id:'browser-handoff:a1',status:'active',browserHandoff:{...makeApproval().browserHandoff,requestId:'a1',state:'active'}}),
   // Conflicting status='active' with explicit terminal outcome='expired' MUST move to history!
   makeApproval({id:'browser-handoff:conf1',status:'active',browserHandoffOutcome:'expired',browserHandoff:{...makeApproval().browserHandoff,requestId:'conf1',state:'active'}}),
   // Status-only completed & unavailable (without browserHandoffOutcome)
   makeApproval({id:'browser-handoff:c1',status:'completed',prompt:'SECRET_PROMPT_SHOULD_NOT_SHOW',detail:'SECRET_DETAIL',browserHandoff:{...makeApproval().browserHandoff,requestId:'c1',state:'completed'}}),
   makeApproval({id:'browser-handoff:u1',status:'unavailable',browserHandoff:{...makeApproval().browserHandoff,requestId:'u1',state:'unavailable'}}),
  ],
 });
 assert.deepEqual(groups.pending.map(r=>r.id),['browser-handoff:p1','browser-handoff:a1']);
 assert.deepEqual(groups.history.map(r=>r.id),['browser-handoff:conf1','browser-handoff:c1','browser-handoff:u1']);

 let hist;
 act(()=>{hist=create(h(PermissionHistory,{session:{approvals:groups.history}}));});
 const hText=textOf(hist.toJSON());
 assert.match(hText,/Browser handoff expired/);
 assert.match(hText,/Browser handoff completed/);
 assert.match(hText,/Browser handoff unavailable/);
 assert.match(hText,/https:\/\/slack\.com/);
 assert.doesNotMatch(hText,/SECRET_PROMPT_SHOULD_NOT_SHOW|SECRET_DETAIL/);
});

test('Unidentified status response never unlocks replay, missing openUrl errors, and request replacement fences late Done/Cancel',async()=>{
 const opened=[];
 const origWindow=globalThis.window;
 globalThis.window={open:(url)=>{opened.push(url);return null;}};
 try{
  // 1. Uncertain Continue followed by unidentified Check status (missing requestId) MUST stay locked!
  let step=0;
  const actFn=async(action)=>{
   step++;
   if(action==='computers.handoff.continue')throw Error('Timeout');
   if(action==='computers.handoff.status'&&step===2)return {accepted:true,result:{state:'pending'}}; // missing requestId!
   if(action==='computers.handoff.status'&&step===3)return {accepted:true,result:{requestId:'req-bh-1',state:'pending'}};
   return {accepted:true};
  };
  let r;
  act(()=>{r=create(h(ApprovalCard,{approval:makeApproval(),sessionId:'s-1',act:actFn}));});
  await act(async()=>{await r.root.find(b=>b.type==='button'&&b.props['data-action']==='computers.handoff.continue').props.onClick();});
  // First Check status lacks requestId -> Continue MUST stay hidden, Check status + Cancel remain available
  await act(async()=>{await r.root.find(b=>b.type==='button'&&b.props['data-action']==='computers.handoff.status').props.onClick();});
  assert.equal(r.root.findAll(b=>b.type==='button'&&b.props['data-action']==='computers.handoff.continue').length,0);
  assert.equal(r.root.findAll(b=>b.type==='button'&&b.props['data-action']==='computers.handoff.status').length,1);
  assert.equal(r.root.findAll(b=>b.type==='button'&&b.props['data-action']==='computers.handoff.cancel').length,1);
  // Second Check status carries matching requestId -> unlocks cleanly
  await act(async()=>{await r.root.find(b=>b.type==='button'&&b.props['data-action']==='computers.handoff.status').props.onClick();});
  assert.equal(r.root.findAll(b=>b.type==='button'&&b.props['data-action']==='computers.handoff.continue').length,1);

  // 2. Missing openUrl on link Continue shows explicit error and opens nothing
  let rMiss;
  act(()=>{rMiss=create(h(ApprovalCard,{approval:makeApproval(),sessionId:'s-1',act:async()=>({accepted:true,result:{requestId:'req-bh-1',state:'active'}})}));});
  await act(async()=>{await rMiss.root.find(b=>b.type==='button'&&b.props['data-action']==='computers.handoff.continue').props.onClick();});
  assert.deepEqual(opened,[]);
  assert.match(textOf(rMiss.toJSON()),/destination could not be verified\. No tab was opened/i);

  // 3. Request replacement during in-flight Done ignores late response from previous request
  let resolveDone;
  const activeA=makeApproval({status:'active',browserHandoff:{...makeApproval().browserHandoff,state:'active'}});
  const pendingB=makeApproval({id:'browser-handoff:req-bh-2',requestHash:'bh-hash-2',status:'pending',browserHandoff:{...makeApproval().browserHandoff,requestId:'req-bh-2',state:'pending'}});
  let rSwap;
  act(()=>{rSwap=create(h(ApprovalCard,{approval:activeA,sessionId:'s-1',act:()=>new Promise(res=>{resolveDone=res;})}));});
  const doneP=rSwap.root.find(b=>b.type==='button'&&b.props['data-action']==='computers.handoff.complete').props.onClick();
  act(()=>{rSwap.update(h(ApprovalCard,{approval:pendingB,sessionId:'s-1',act:async()=>({accepted:true})}));});
  await act(async()=>{resolveDone({accepted:true,result:{requestId:'req-bh-1',state:'completed'}});await doneP;});
  assert.equal(rSwap.toJSON().props['data-browser-handoff-state'],'pending');
  assert.equal(rSwap.root.findAll(b=>b.type==='button'&&b.props['data-action']==='computers.handoff.continue').length,1);
 }finally{
  globalThis.window=origWindow;
 }
});
