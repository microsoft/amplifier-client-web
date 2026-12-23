import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

const h=React.createElement;
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ApprovalCard,approvalGroups,PermissionHistory}=await server.ssrLoadModule('/src/approval-card.jsx');
const {safeHandoffOrigin,safeHandoffOpenUrl}=await server.ssrLoadModule('/src/browser-handoff-card.jsx');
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
 title:'Continue in browser',
 prompt:'Sign in directly in a top-level browser tab.',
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

test('safeHandoffOrigin and safeHandoffOpenUrl enforce strict origin-only and matching-origin rules',()=>{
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
});

test('BrowserHandoffCard renders host-derived punycode origin, device name, assistant-labeled purpose, and fails closed on missing disclosures',()=>{
 const approval=makeApproval({
  browserHandoff:{
   ...makeApproval().browserHandoff,
   origin:'https://xn--bcher-kva.example',
   deviceLabel:"Brian's MacBook Pro",
   mode:'component',
   expectedReturnOrigin:'https://app.example.com',
  },
 });
 let renderer;
 act(()=>{renderer=create(h(ApprovalCard,{approval,sessionId:'s-1',act:async()=>({accepted:true})}));});
 const fullText=textOf(renderer.toJSON());
 assert.match(fullText,/https:\/\/xn--bcher-kva\.example/);
 assert.match(fullText,/Brian's MacBook Pro/);
 assert.match(fullText,/Purpose \(provided by the assistant\)/);
 assert.match(fullText,/Authorize CLU in your personal Slack workspace/);
 assert.match(fullText,/blocks screenshots and page reads/i);
 const buttons=renderer.root.findAllByType('button');
 assert.ok(buttons.some(b=>b.props['data-action']==='computers.handoff.continue'&&!b.props.disabled));
 assert.ok(buttons.some(b=>b.props['data-action']==='computers.handoff.cancel'&&!b.props.disabled));
 assert.ok(!buttons.some(b=>b.props['data-action']==='computers.handoff.complete'));

 for(const broken of [
  makeApproval({requestHash:''}),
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

test('Reach-free link handoff opens validated top-level tab on Continue and finishes on Done',async()=>{
 const calls=[];
 const opened=[];
 const origWindow=globalThis.window;
 globalThis.window={open:(url,target,features)=>{opened.push({url,target,features});return {closed:false};}};
 try{
  const actFn=async(action,args)=>{
   calls.push({action,args});
   if(action==='computers.handoff.continue'){
    return {accepted:true,result:{requestId:'req-bh-1',state:'active',origin:'https://slack.com',openUrl:'https://slack.com/workspace-signin'}};
   }
   if(action==='computers.handoff.complete'){
    return {accepted:true,result:{requestId:'req-bh-1',state:'completed',origin:'https://slack.com'}};
   }
   return {accepted:true,result:{state:'cancelled'}};
  };
  let renderer;
  act(()=>{renderer=create(h(ApprovalCard,{approval:makeApproval(),sessionId:'s-1',act:actFn}));});
  const contBtn=renderer.root.find(b=>b.type==='button'&&b.props['data-action']==='computers.handoff.continue');
  await act(async()=>{await contBtn.props.onClick();});

  assert.equal(calls.length,1);
  assert.equal(calls[0].action,'computers.handoff.continue');
  assert.deepEqual(calls[0].args,{sessionId:'s-1',requestId:'req-bh-1',expectedRequestHash:'bh-hash-123'});
  assert.deepEqual(opened,[{url:'https://slack.com/workspace-signin',target:'_blank',features:'noopener,noreferrer'}]);

  const doneBtn=renderer.root.find(b=>b.type==='button'&&b.props['data-action']==='computers.handoff.complete');
  await act(async()=>{await doneBtn.props.onClick();});
  assert.equal(calls.length,2);
  assert.equal(calls[1].action,'computers.handoff.complete');
  assert.match(textOf(renderer.toJSON()),/verify the application result separately/i);
  assert.equal(renderer.root.findAll(b=>b.type==='button'&&b.props['data-action']==='computers.handoff.complete').length,0);
 }finally{
  globalThis.window=origWindow;
 }
});

test('Link handoff ignores mismatched openUrl origin and shows fallback link when popup is blocked',async()=>{
 const opened=[];
 const origWindow=globalThis.window;
 globalThis.window={open:(url)=>{opened.push(url);return null;}};
 try{
  let rBad;
  act(()=>{rBad=create(h(ApprovalCard,{approval:makeApproval(),sessionId:'s-1',act:async()=>({accepted:true,result:{state:'active',openUrl:'https://evil.example/phish'}})}));});
  await act(async()=>{await rBad.root.find(b=>b.type==='button'&&b.props['data-action']==='computers.handoff.continue').props.onClick();});
  assert.deepEqual(opened,[]);
  assert.equal(rBad.root.findAll(a=>a.type==='a'&&a.props['data-part']==='browser-handoff-fallback-link').length,0);

  let rPop;
  act(()=>{rPop=create(h(ApprovalCard,{approval:makeApproval(),sessionId:'s-1',act:async()=>({accepted:true,result:{state:'active',openUrl:'https://slack.com/signin'}})}));});
  await act(async()=>{await rPop.root.find(b=>b.type==='button'&&b.props['data-action']==='computers.handoff.continue').props.onClick();});
  assert.deepEqual(opened,['https://slack.com/signin']);
  const link=rPop.root.find(a=>a.type==='a'&&a.props['data-part']==='browser-handoff-fallback-link');
  assert.equal(link.props.href,'https://slack.com/signin');
  assert.equal(link.props.target,'_blank');
  assert.equal(link.props.rel,'noopener noreferrer');
 }finally{
  globalThis.window=origWindow;
 }
});

test('Host terminal state overrides local active state (auto-return / Interrupt / expiry) and approvalGroups + PermissionHistory classify cleanly',async()=>{
 const base=makeApproval({
  browserHandoff:{...makeApproval().browserHandoff,mode:'component',deviceLabel:"Brian's MacBook Pro",expectedReturnOrigin:'https://app.example.com'},
 });
 let renderer;
 act(()=>{renderer=create(h(ApprovalCard,{approval:base,sessionId:'s-1',act:async()=>({accepted:true,result:{state:'active'}})}));});
 await act(async()=>{await renderer.root.find(b=>b.type==='button'&&b.props['data-action']==='computers.handoff.continue').props.onClick();});
 assert.equal(renderer.toJSON().props['data-browser-handoff-state'],'active');

 const completed=makeApproval({...base,status:'completed',browserHandoffOutcome:'completed',browserHandoff:{...base.browserHandoff,state:'completed'}});
 act(()=>{renderer.update(h(ApprovalCard,{approval:completed,sessionId:'s-1',act:async()=>({accepted:true})}));});
 assert.equal(renderer.toJSON().props['data-browser-handoff-state'],'completed');

 const groups=approvalGroups({
  approvals:[
   makeApproval({id:'browser-handoff:p1',status:'pending'}),
   makeApproval({id:'browser-handoff:a1',status:'active'}),
   makeApproval({id:'browser-handoff:c1',status:'completed',browserHandoffOutcome:'completed'}),
   makeApproval({id:'browser-handoff:x1',status:'cancelled',browserHandoffOutcome:'cancelled'}),
   makeApproval({id:'browser-handoff:u1',status:'unknown',browserHandoffOutcome:'unknown'}),
  ],
 });
 assert.deepEqual(groups.pending.map(r=>r.id),['browser-handoff:p1','browser-handoff:a1']);
 assert.deepEqual(groups.history.map(r=>r.id),['browser-handoff:c1','browser-handoff:x1','browser-handoff:u1']);

 let hist;
 act(()=>{hist=create(h(PermissionHistory,{session:{approvals:groups.history}}));});
 const hText=textOf(hist.toJSON());
 assert.match(hText,/Browser handoff completed/);
 assert.match(hText,/Browser handoff cancelled/);
 assert.match(hText,/Browser handoff outcome unknown/);
});
