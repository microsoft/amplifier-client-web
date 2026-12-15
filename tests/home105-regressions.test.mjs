import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},optimizeDeps:{noDiscovery:true,include:[]}});
const {AdaptiveWorkChats}=await vite.ssrLoadModule('/src/adaptive-work.jsx');
const {WorkNavigationContext}=await vite.ssrLoadModule('/src/work-navigation.js');
const {NavigationResourceStatus}=await vite.ssrLoadModule('/src/shell/navigation-resource-status.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const kinds=['attention','unread','working','waiting','paused','idle'];
const chat={id:'literal',title:'Literal response',kind:'unread',activity:{kind:'unread',label:'New response'},recentActivityAt:1700000000};
function stateFor(row=chat){
 return {view:{workHomeView:'brief',workHomeFilter:'unread'},navigationResources:['workHome'],
  workHome:{scope:'all',requestedScope:'all',query:'',requestedPages:{},groups:Object.fromEntries(kinds.map(k=>[k,{
   items:k==='unread'?[row]:[],total:k==='unread'?1:0,index:0,pages:1,start:0,end:k==='unread'?1:0}]))},
  workHomeContext:{scope:'all',requestedScope:'all'},attention:{items:[{id:'completion:literal',sessionId:'literal',fingerprint:'fp1',read:false}]}};
}
const element=(state,dispatch)=>React.createElement(WorkNavigationContext.Provider,{value:{newChat(){},browse(){},setPresentation(){}}},
 React.createElement(AdaptiveWorkChats,{state,model:{state,refreshResources:async()=>{}},act:dispatch,presentation:{}}));
test.after(()=>vite.close());
for(const at of [Infinity,NaN,-1,0,'invalid',9e30])test('Home malformed timestamp stays readable: '+String(at),()=>{
 const state=stateFor({...chat,recentActivityAt:at,createdAt:at});
 const html=renderToStaticMarkup(element(state,async()=>({accepted:true})));
 assert.match(html,/Literal response/);assert.doesNotMatch(html,/<time/);
});
for(const response of [{accepted:false,error:'Literal refused'},undefined])test('Home read does not claim a refused or missing acknowledgement: '+JSON.stringify(response),async()=>{
 let root;const calls=[];
 await act(async()=>{root=create(element(stateFor(),async(...args)=>{calls.push(args);return response}))});
 try{
  const button=()=>root.root.findByProps({'aria-label':'Mark response reviewed: Literal response'});
  await act(async()=>button().props.onClick());
  assert.equal(calls.length,1);assert.deepEqual(calls[0],['attention.read',{ids:['completion:literal'],fingerprints:{'completion:literal':'fp1'}}]);
  assert.match(root.root.findByProps({role:'alert'}).children.join(''),response?.error?new RegExp(response.error):/not be confirmed/i);
  assert.equal(!!button().props.disabled,false);
 }finally{await act(async()=>root.unmount())}
});
for(const patch of [{workHomeQuery:'other'},{workHomeScope:'w2'},{workHomePages:{unread:1}}])test('Home resource retry error belongs to exact Home query: '+JSON.stringify(patch),async()=>{
 let reject,root;
 const base={navigationResourceScope:['same-host','same-client','same-home-demand'],selectedSessionId:'same',selectedWorkspaceId:'same',
  view:{workHomeQuery:'',workHomeScope:'all',workHomePages:{}},navigationResourcePending:{workHome:{status:'retry'}}};
 const refresh=()=>new Promise((_,fail)=>{reject=fail});
 const render=state=>React.createElement(NavigationResourceStatus,{state,resource:'workHome',label:'your work',refresh});
 await act(async()=>{root=create(render(base))});
 try{
  await act(async()=>{void root.root.findByType('button').props.onClick()});
  await act(async()=>root.update(render({...base,view:{...base.view,...patch}})));
  await act(async()=>reject(Error('Obsolete Home read failure')));
  assert.equal(root.root.findByType('button').props.disabled,false);
  assert.equal(JSON.stringify(root.toJSON()).includes('Obsolete Home read failure'),false);
 }finally{await act(async()=>root.unmount())}
});
test('Home retry A-B-A cannot let an old attempt clear a newer flight',async()=>{
 const held=[];let root;
 const initial={navigationResourceScope:['stable'],view:{workHomeQuery:'A'},navigationResourcePending:{workHome:{status:'retry'}}};
 const render=query=>React.createElement(NavigationResourceStatus,{state:{...initial,view:{workHomeQuery:query}},resource:'workHome',label:'your work',
  refresh:()=>new Promise((resolve,reject)=>held.push({resolve,reject}))});
 await act(async()=>{root=create(render('A'))});
 try{
  await act(async()=>{void root.root.findByType('button').props.onClick()});
  await act(async()=>root.update(render('B')));await act(async()=>root.update(render('A')));
  await act(async()=>{void root.root.findByType('button').props.onClick()});
  assert.equal(held.length,2);await act(async()=>held[0].reject(Error('Old A failure')));
  assert.equal(root.root.findByType('button').props.disabled,true);
  assert.doesNotMatch(JSON.stringify(root.toJSON()),/Old A failure/);
  await act(async()=>held[1].resolve());
 }finally{await act(async()=>root.unmount())}
});
test('Home read refusal from prior fingerprint cannot attach to a newer occurrence',async()=>{
 let finish,root;const state=stateFor();
 await act(async()=>{root=create(element(state,()=>new Promise(resolve=>{finish=resolve})))});
 try{
  await act(async()=>{void root.root.findByProps({'aria-label':'Mark response reviewed: Literal response'}).props.onClick()});
  const newer={...state,attention:{items:[{...state.attention.items[0],fingerprint:'fp2'}]}};
  await act(async()=>root.update(element(newer,async()=>({accepted:true}))));
  await act(async()=>finish({accepted:false,error:'Old occurrence refusal'}));
  assert.equal(root.root.findAllByProps({role:'alert'}).length,0);
 }finally{await act(async()=>root.unmount())}
});
test('Home and Workspace Home expose shared chat filters, distinguish truly empty vs filtered empty, and offer Show all reset',async()=>{
 const calls=[];let root;
 const firstRunState={view:{workHomeView:'brief',workHomeFilter:'all'},navigationResources:['workHome'],
  workHome:{scope:'all',requestedScope:'all',query:'',age:'7d',showAgentCreated:false,hidePinned:false,unfilteredTotal:0,requestedPages:{},
   groups:Object.fromEntries(kinds.map(k=>[k,{items:[],total:0,index:0,pages:1,start:0,end:0}]))},
  workHomeContext:{scope:'all',requestedScope:'all'},attention:{items:[]}};
 const firstRunHtml=renderToStaticMarkup(element(firstRunState,async()=>({accepted:true})));
 assert.match(firstRunHtml,/A fresh place to begin\./,'First-run truly empty Home keeps welcoming copy instead of blaming default filters');
 assert.doesNotMatch(firstRunHtml,/No chats match your filters|Show all chats/);
 const emptyState={...firstRunState,workHome:{...firstRunState.workHome,unfilteredTotal:3}};
 await act(async()=>{root=create(element(emptyState,async(...args)=>{calls.push(args);return {accepted:true}}))});
 try{
  const toggle=root.root.findByProps({'aria-label':'Chat filters (active)'});
  assert.equal(toggle.props['data-active'],'true');
  assert.equal(root.root.findAllByProps({'aria-label':'Filter work'}).length,0,'Zero-count status filter strip is omitted');
  assert.match(JSON.stringify(root.toJSON()),/No chats match your filters/);
  await act(async()=>root.root.findAllByType('button').find(b=>b.children.includes('Show all chats')).props.onClick());
  assert.deepEqual(calls.at(-1),['view.update',{patch:{navAge:'all',navShowAgentCreated:true,navHidePinned:false,workHomePages:{}}}]);
  await act(async()=>toggle.props.onClick());
  const tray=root.root.find(node=>node.type==='div'&&node.props.id===toggle.props['aria-controls']);
  assert.equal(tray.props.hidden,false);
  const checkboxes=tray.findAllByProps({type:'checkbox'});
  assert.equal(checkboxes[0].props.checked,true);assert.equal(checkboxes[1].props.checked,false);
  await act(async()=>checkboxes[1].props.onChange({target:{checked:true}}));
  assert.deepEqual(calls.at(-1),['view.update',{patch:{navHidePinned:true,workHomePages:{}}}]);
 }finally{await act(async()=>root.unmount())}
 const wsState={view:{workHomeView:'brief',workHomeFilter:'all'},navigationResources:['workHome'],
  workHome:{scope:'ws-1',requestedScope:'ws-1',query:'',age:'7d',showAgentCreated:false,hidePinned:false,unfilteredTotal:1,requestedPages:{},
   groups:Object.fromEntries(kinds.map(k=>[k,{items:k==='idle'?[{...chat,id:'saved-1',title:'Saved doc',workspaceName:'Project Alpha',activity:{kind:'idle',label:'Idle'}}]:[],total:k==='idle'?1:0,index:0,pages:1,start:0,end:k==='idle'?1:0}]))},
  workHomeContext:{scope:'ws-1',requestedScope:'ws-1',workspace:{id:'ws-1',name:'Project Alpha',path:'/alpha'}},attention:{items:[]}};
 const wsHtml=renderToStaticMarkup(React.createElement(WorkNavigationContext.Provider,{value:{newChat(){},browse(){},setPresentation(){}}},
  React.createElement(AdaptiveWorkChats,{state:{...wsState,view:{...wsState.view,workWorkspaceChats:{workspaceId:'ws-1',query:'',pages:{}}}},model:{state:wsState,refreshResources:async()=>{}},act:async()=>({accepted:true}),presentation:{},workspaceId:'ws-1',workspaceView:{workHomeFilter:'all',workHomeQuery:'',workHomePages:{},workHomeView:'brief'},onWorkspaceView(){}})));
 assert.match(wsHtml,/aria-label="New chat"/);
 assert.match(wsHtml,/aria-label="Chat filters \(active\)"/);
 assert.doesNotMatch(wsHtml,/Project Alpha/,'Workspace Home omits redundant workspace label on each card');
 assert.doesNotMatch(wsHtml,/Nothing needs your attention|No unread responses/,'Overview omits empty status sections');
 assert.doesNotMatch(wsHtml,/Continue chat/,'Compact idle cards omit redundant Continue chat CTA');
});