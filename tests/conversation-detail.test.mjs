import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {useConversationDetail}=await server.ssrLoadModule('/src/conversation-detail.jsx');
const {overlayAnnotation,useVisibleMessageAnnotations}=await server.ssrLoadModule('/src/message-annotations.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;test.after(()=>server.close());
test('pending or failed annotation refresh cannot replace a newer exact status correction',()=>{
 const working={version:1,inputId:'one',phase:'working',basis:'execution_observed',updatedAt:10};
 const cached={inputStatus:working,reactions:['like'],annotationRevision:3};
 for(const phase of ['done','failed','unknown']){
  const row={id:'row',inputId:'one',inputStatus:{...working,phase,updatedAt:20}};
  assert.equal(overlayAnnotation(row,cached).inputStatus.phase,phase);
  assert.deepEqual(overlayAnnotation(row,cached).reactions,['like']);
 }
 const old={id:'row',inputId:'one',inputStatus:working};
 assert.equal(overlayAnnotation(old,{...cached,inputStatus:{...working,phase:'done',updatedAt:20}}).inputStatus.phase,'done');
 assert.equal(overlayAnnotation(old,{...cached,inputStatus:{...working,inputId:'other',updatedAt:30}}).inputStatus.phase,'working');
});
test('populated viewport annotation cache preserves a streamed correction during failed refresh',async()=>{
 const original={document:globalThis.document,observer:globalThis.IntersectionObserver,fetch:globalThis.fetch};
 const target={dataset:{messageId:'input'}},pane={querySelectorAll:()=>[target]};
 globalThis.document={querySelector:()=>pane};
 globalThis.IntersectionObserver=class{
  constructor(callback){this.callback=callback}
  observe(target){this.callback([{target,isIntersecting:true}])}
  disconnect(){}
 };
 const working={version:1,inputId:'one',phase:'working',basis:'execution_observed',updatedAt:10};
 let root,result,pending=[],value={id:'chat',messageAnnotationRevision:1,messages:[{id:'input',inputId:'one',inputStatus:working}]};
 globalThis.fetch=()=>new Promise(resolve=>pending.push(resolve));
 function Probe(){result=useVisibleMessageAnnotations(value,true);return null}
 try{
  await act(async()=>{root=create(React.createElement(Probe));await new Promise(resolve=>setTimeout(resolve,60))});
  // The observer effect is installed after initial rendering.
  if(!pending.length)await act(async()=>new Promise(resolve=>setTimeout(resolve,60)));
  assert.equal(pending.length,1);
  await act(async()=>pending.shift()(response({sessionId:'chat',revision:1,items:{input:{reactions:['like'],inputStatus:working}}})));
  assert.equal(result.messages[0].inputStatus.phase,'working');
  const failure={category:'authentication',summary:'This exact request failed',generationId:'generation-one'};
  value={...value,messageAnnotationRevision:2,messages:[{...value.messages[0],inputStatus:{...working,phase:'failed',updatedAt:20,failure}}]};
  await act(async()=>{root.update(React.createElement(Probe))});
  assert.equal(result.messages[0].inputStatus.phase,'failed');
  assert.deepEqual(result.messages[0].inputStatus.failure,failure);
  await act(async()=>new Promise(resolve=>setTimeout(resolve,60)));
  await act(async()=>pending.shift()(new Response('{"error":"Unavailable"}',{status:503})));
  assert.equal(result.messages[0].inputStatus.phase,'failed');
  assert.deepEqual(result.messages[0].inputStatus.failure,failure);
 }finally{
  await act(async()=>root?.unmount());
  globalThis.fetch=original.fetch;globalThis.document=original.document;globalThis.IntersectionObserver=original.observer;
 }
});
const source=id=>({id,messages:[{id:id+'-last',text:'Current'}],messageWindow:{offset:1,before:id+'-last'},execution:{nodes:[],turns:[],segments:[]},executionWindow:{offset:1,before:'g-last',part:'groups'}});
const response=value=>new Response(JSON.stringify(value),{headers:{'content-type':'application/json'}});
test('unchanged message branches survive parent renders and unrelated session updates',async()=>{
 let detail,root,value=source('one');
 function Probe(){detail=useConversationDetail(value);return detail.controls}
 try{
  await act(async()=>{root=create(React.createElement(Probe))});
  const original=detail.session,rows=original.messages;
  await act(async()=>root.update(React.createElement(Probe)));
  assert.equal(detail.session,original);
  value={...value,status:'working'};await act(async()=>root.update(React.createElement(Probe)));
  assert.equal(detail.session.messages,rows);assert.equal(detail.session.status,'working');
  value={...value,messageAnnotations:{'one-last':{reactions:['like']}}};
  await act(async()=>root.update(React.createElement(Probe)));
  assert.deepEqual(detail.session.messages[0].reactions,['like']);
  value={...value,messages:[{...value.messages[0],text:'Edited!'}]};
  await act(async()=>root.update(React.createElement(Probe)));
  assert.equal(detail.session.messages[0].text,'Edited!');
  assert.equal(rows[0].text,'Current');
  value={...value,messageAnnotations:{}};await act(async()=>root.update(React.createElement(Probe)));
  assert.deepEqual(detail.session.messages[0].reactions,[]);
  assert.equal(detail.session.messages[0].annotationRevision,0);
 }finally{await act(async()=>root?.unmount())}
});

for(const change of ['no-op','draft','status']){
 test(`accepted earlier-page window retains identity through ${change} parent render`,async()=>{
  let detail,root,draft='',calls=0,value={...source('window'),status:'idle',
   messageWindow:{mode:'cursor',hasEarlier:true,before:'first',revision:'saved'},executionWindow:null};
  const original=globalThis.fetch;
  globalThis.fetch=async()=>{calls++;return response({mode:'cursor',items:[{id:'prior'}],hasEarlier:true,before:'second',revision:'saved'})};
  function Probe({draft}){detail=useConversationDetail(value);return React.createElement('div',null,draft,detail.controls)}
  try{
   await act(async()=>{root=create(React.createElement(Probe,{draft}))});
   await act(async()=>detail.earlier());
   assert.equal(calls,1);assert.equal(detail.busy,'');
   assert.deepEqual(detail.session.messages.map(row=>row.id),['prior','window-last']);
   const window=detail.session.messageWindow,rows=detail.session.messages;
   if(change==='draft')draft='Unsent private draft';
   if(change==='status')value={...value,status:'working'};
   await act(async()=>root.update(React.createElement(Probe,{draft})));
   assert.equal(detail.session.messageWindow,window,'unchanged effective page must not restart the mounted history follower');
   assert.equal(detail.session.messages,rows,'unchanged saved text remains the same branch');
   assert.equal(detail.session.status,change==='status'?'working':'idle');
   assert.equal(calls,1,'rendering does not fetch another page');
  }finally{await act(async()=>root?.unmount());globalThis.fetch=original}
 });
}

test('accepted pages, return to latest and chat switches replace the effective window identity',async()=>{
 let detail,root,calls=[],value={...source('window'),
  messageWindow:{mode:'cursor',hasEarlier:true,before:'first',revision:'live'},executionWindow:null};
 const original=globalThis.fetch;
 globalThis.fetch=async url=>{
  const before=new URL(url,'http://test').searchParams.get('before');calls.push(before);
  return response({mode:'cursor',items:[{id:before==='first'?'prior':'oldest'}],
   hasEarlier:before==='first',before:before==='first'?'second':null,revision:'saved'});
 };
 function Probe(){detail=useConversationDetail(value);return detail.controls}
 try{
  await act(async()=>{root=create(React.createElement(Probe))});const latest=detail.session.messageWindow;
  await act(async()=>detail.earlier());const first=detail.session.messageWindow;
  assert.notEqual(first,latest);assert.equal(first.before,'second');
  await act(async()=>detail.earlier());const second=detail.session.messageWindow;
  assert.notEqual(second,first);assert.equal(second.hasEarlier,false);
  assert.deepEqual(calls,['first','second']);assert.deepEqual(detail.session.messages.map(row=>row.id),['oldest','prior','window-last']);
  await act(async()=>detail.latest(false));
  assert.notEqual(detail.session.messageWindow,second);assert.equal(detail.session.messageWindow,latest);
  value={...source('other'),messageWindow:{mode:'cursor',hasEarlier:true,before:'other-first'},executionWindow:null};
  await act(async()=>root.update(React.createElement(Probe)));
  assert.notEqual(detail.session.messageWindow,latest);assert.equal(detail.session.id,'other');
  assert.equal(detail.session.messageWindow.before,'other-first');assert.deepEqual(calls,['first','second']);
 }finally{await act(async()=>root?.unmount());globalThis.fetch=original}
});

test('frozen cursor identity and all page metadata survive a new live publication until return to latest',async()=>{
 let detail,root,calls=0,value={...source('window'),historyManaged:true,sharedHistoryOffset:100,
  messageWindow:{mode:'cursor',hasEarlier:true,before:'live-first',revision:'live',windowKey:'live-window'},executionWindow:null};
 const original=globalThis.fetch;
 const page={mode:'cursor',items:[{id:'prior'}],hasEarlier:true,before:'saved-next',revision:'saved',
  windowKey:'saved-window',coverage:{kind:'saved-web',historyComplete:false},unavailableRanges:[{start:2,end:3}]};
 globalThis.fetch=async()=>{calls++;return response(page)};
 function Probe(){detail=useConversationDetail(value);return detail.controls}
 try{
  await act(async()=>{root=create(React.createElement(Probe))});await act(async()=>detail.earlier());
  const accepted=detail.session.messageWindow;
  assert.equal(accepted.before,'saved-next');assert.equal(accepted.revision,'saved');assert.equal(accepted.windowKey,'saved-window');
  assert.deepEqual(accepted.coverage,page.coverage);assert.deepEqual(accepted.unavailableRanges,page.unavailableRanges);
  value={...value,status:'working',historyManaged:false,sharedHistoryOffset:0,
   messages:[{id:'new-live',text:'A new live window'}],
   messageWindow:{mode:'cursor',hasEarlier:true,before:'new-live-next',revision:'new',windowKey:'new-window'}};
  await act(async()=>root.update(React.createElement(Probe)));
  assert.equal(detail.session.messageWindow,accepted,'incoming live metadata cannot invalidate the unchanged saved reading page');
  assert.deepEqual(detail.session.messages.map(row=>row.id),['prior','window-last']);assert.equal(detail.session.status,'working');assert.equal(calls,1);
  await act(async()=>detail.latest(false));
  assert.equal(detail.session.messageWindow,value.messageWindow);assert.notEqual(detail.session.messageWindow,accepted);
  assert.deepEqual(detail.session.messages.map(row=>row.id),['new-live']);assert.equal(calls,1);
 }finally{await act(async()=>root?.unmount());globalThis.fetch=original}
});

for(const [label,sourceOffset,pageOffset,steps] of [
 ['absolute offset',10,7,[[true,3,7],[true,5,5],[false,5,10],[true,20,0]]],
 ['zero absolute offset',0,7,[[true,3,0],[false,0,0],[true,0,0]]],
 ['null absolute offset',null,7,[[true,3,7],[true,5,7],[false,5,7]]],
]){
 test(`legacy paged-window memo preserves ${label} arithmetic and dependency changes`,async()=>{
  let detail,root,calls=0,value={...source('window'),historyManaged:true,sharedHistoryOffset:3,
   messageWindow:{offset:20,before:'live-first',total:40,revision:'legacy'},executionWindow:null};
  const original=globalThis.fetch;
  globalThis.fetch=async()=>{calls++;return response({items:[{id:'prior'}],offset:pageOffset,sourceOffset})};
  function Probe(){detail=useConversationDetail(value);return detail.controls}
  try{
   await act(async()=>{root=create(React.createElement(Probe))});await act(async()=>detail.earlier());
   for(const [historyManaged,sharedHistoryOffset,expectedOffset] of steps){
    const previous=detail.session.messageWindow;
    value={...value,historyManaged,sharedHistoryOffset};await act(async()=>root.update(React.createElement(Probe)));
    const current=detail.session.messageWindow;
    assert.equal(current.offset,expectedOffset);assert.equal(current.sourceOffset,sourceOffset);
    assert.equal(current.before,'prior');assert.equal(current.total,40);assert.equal(current.revision,'legacy');
    if(previous.offset!==expectedOffset)assert.notEqual(current,previous,'changed effective offset invalidates the old window');
    const stable=current;await act(async()=>root.update(React.createElement(Probe)));
    assert.equal(detail.session.messageWindow,stable,'no-op render preserves the calculated legacy window');
   }
   assert.equal(calls,1);assert.deepEqual(detail.session.messages.map(row=>row.id),['prior','window-last']);
  }finally{await act(async()=>root?.unmount());globalThis.fetch=original}
 });
}

test('paired history failure preserves both windows and a retry commits them together',async()=>{
 let detail,root,pending=[],value=source('one');const original=globalThis.fetch;
 globalThis.fetch=()=>new Promise(resolve=>pending.push(resolve));
 function Probe(){detail=useConversationDetail(value);return detail.controls}
 try{
  await act(async()=>{root=create(React.createElement(Probe))});
  let loading;await act(async()=>{loading=detail.earlier('all')});
  assert.equal(pending.length,2);
  await act(async()=>pending[1](response({items:[{id:'g-first'}],turns:[],offset:0,before:null})));
  assert.equal(detail.session.execution.segments.length,0);
  await act(async()=>{pending[0](new Response(JSON.stringify({error:'Unavailable'}),{status:503}));await loading});
  assert.equal(detail.session.messages.length,1);assert.equal(detail.session.execution.segments.length,0);
  assert.equal(root.root.findAllByProps({role:'alert'}).length,1);
  pending=[];await act(async()=>{loading=detail.earlier('all')});
  await act(async()=>{pending[0](response({items:[{id:'one-first'}],offset:0}));pending[1](response({items:[{id:'g-first'}],turns:[],offset:0,before:null}));await loading});
  assert.deepEqual(detail.session.messages.map(row=>row.id),['one-first','one-last']);
  assert.equal(detail.session.execution.segments.length,1);assert.equal(detail.session.executionWindow.offset,0);
 }finally{await act(async()=>root?.unmount());globalThis.fetch=original}
});
test('late history cannot attach to a chat after leaving and returning',async()=>{
 let detail,root,pending=[],value=source('one');const original=globalThis.fetch;
 globalThis.fetch=()=>new Promise(resolve=>pending.push(resolve));
 function Probe(){detail=useConversationDetail(value);return detail.controls}
 try{
  await act(async()=>{root=create(React.createElement(Probe))});
  let loading;await act(async()=>{loading=detail.earlier('all')});
  value=source('two');await act(async()=>root.update(React.createElement(Probe)));
  value=source('one');await act(async()=>root.update(React.createElement(Probe)));
  await act(async()=>{pending[0](response({items:[{id:'stale'}],offset:0}));pending[1](response({items:[],turns:[],offset:0}));await loading});
  assert.deepEqual(detail.session.messages.map(row=>row.id),['one-last']);assert.equal(detail.busy,'');
 }finally{await act(async()=>root?.unmount());globalThis.fetch=original}
});

test('reading-window restoration does not issue a jump or override newer navigation intent',async()=>{
 let detail,root,pending=[],value=source('one'),current=true;const original=globalThis.fetch;
 globalThis.fetch=()=>new Promise(resolve=>pending.push(resolve));
 function Probe(){detail=useConversationDetail(value);return detail.controls}
 try{
  await act(async()=>{root=create(React.createElement(Probe))});
  let loading;await act(async()=>{loading=detail.around('older',{jump:false,isCurrent:()=>current})});
  await act(async()=>{pending.shift()(response({messages:[{id:'older'}],execution:{nodes:[],turns:[]}}));await loading});
  assert.equal(detail.focused,true);assert.equal(detail.jumpRequest,null);
  await act(async()=>detail.latest(false));
  await act(async()=>{loading=detail.around('stale',{jump:false,isCurrent:()=>current})});
  current=false;
  await act(async()=>{pending.shift()(response({messages:[{id:'stale'}],execution:{nodes:[],turns:[]}}));await loading});
  assert.equal(detail.focused,false);assert.equal(detail.busy,'');assert.equal(detail.jumpRequest,null);
  assert.deepEqual(detail.session.messages.map(row=>row.id),['one-last']);
 }finally{await act(async()=>root?.unmount());globalThis.fetch=original}
});

test('unknown history totals page only on demand and consume opaque cursors without canonical expansion',async()=>{
 let detail,root,pending=[],calls=[],commands=[];
 const original=globalThis.fetch;
 const value={...source('window'),sharedHistoryOffset:999999,
  messageWindow:{mode:'cursor',hasEarlier:true,before:'opaque-first',offset:null,total:null},
  executionWindow:{mode:'cursor',hasEarlier:false,before:null,part:'groups'}};
 globalThis.fetch=url=>{calls.push(new URL(url,'http://test'));return new Promise(resolve=>pending.push(resolve))};
 function Probe(){detail=useConversationDetail(value,null,(...args)=>commands.push(args));return detail.controls}
 try{
  await act(async()=>{root=create(React.createElement(Probe))});
  assert.equal(calls.length,0,'mounting must not request old pages');
  let loading;await act(async()=>{loading=detail.earlier('all')});
  assert.equal(calls.length,1);assert.equal(calls[0].searchParams.get('before'),'opaque-first');
  await act(async()=>{pending.shift()(response({mode:'cursor',items:[{id:'prior'}],hasEarlier:true,before:'opaque-second',offset:null,total:null}));await loading});
  assert.deepEqual(detail.session.messages.map(row=>row.id),['prior','window-last']);
  assert.equal(detail.session.messageWindow.total,null);
  assert.equal(calls.length,1,'settling a page must not fetch another one');
  await act(async()=>{loading=detail.earlier()});
  assert.equal(calls[1].searchParams.get('before'),'opaque-second');
  // A bounded range can contain no visible messages; its continuation still advances.
  await act(async()=>{pending.shift()(response({mode:'cursor',items:[],hasEarlier:false,before:null,offset:null,total:null}));await loading});
  assert.equal(detail.session.messageWindow.hasEarlier,false);
  assert.equal(root.root.findAllByType('button').filter(row=>row.children.join('').includes('Load earlier')).length,0);
  assert.deepEqual(commands,[],'cursor reads must not expand the authoritative session history');
 }finally{await act(async()=>root?.unmount());globalThis.fetch=original}
});

test('stale cursor failure preserves readable messages and the last accepted cursor',async()=>{
 let detail,root,pending=[];const original=globalThis.fetch;
 const value={...source('window'),messageWindow:{mode:'cursor',hasEarlier:true,before:'first',offset:null,total:null},executionWindow:null};
 globalThis.fetch=()=>new Promise(resolve=>pending.push(resolve));
 function Probe(){detail=useConversationDetail(value);return detail.controls}
 try{
  await act(async()=>{root=create(React.createElement(Probe))});
  let loading;await act(async()=>{loading=detail.earlier()});
  await act(async()=>{pending.shift()(new Response(JSON.stringify({error:'History changed. Return to latest and try again.'}),{status:409}));await loading});
  assert.deepEqual(detail.session.messages.map(row=>row.id),['window-last']);
  assert.equal(detail.session.messageWindow.before,'first');
  assert.match(JSON.stringify(root.toJSON()),/History changed/);
 }finally{await act(async()=>root?.unmount());globalThis.fetch=original}
});


test('earlier pages remain a snapshot while new publications and live status continue',async()=>{
 let detail,root,value={...source('window'),status:'idle',messageWindow:{mode:'cursor',hasEarlier:true,before:'first',revision:'old'},executionWindow:null};
 const original=globalThis.fetch;globalThis.fetch=async()=>response({mode:'cursor',items:[{id:'prior'}],hasEarlier:false,before:null,revision:'old'});
 function Probe(){detail=useConversationDetail(value);return detail.controls}
 try{
  await act(async()=>{root=create(React.createElement(Probe))});await act(async()=>detail.earlier());
  value={...value,status:'working',messages:[{id:'changed',text:'New epoch'}],messageWindow:{mode:'cursor',hasEarlier:false,before:null,revision:'new'}};
  await act(async()=>root.update(React.createElement(Probe)));
  assert.deepEqual(detail.session.messages.map(row=>row.id),['prior','window-last']);
  assert.equal(detail.session.status,'working');
  await act(async()=>detail.latest());assert.deepEqual(detail.session.messages.map(row=>row.id),['changed']);
 }finally{await act(async()=>root?.unmount());globalThis.fetch=original}
});

test('frozen earlier history receives exact status correction without unfreezing its text',async()=>{
 let detail,root,value={...source('window'),messageWindow:{mode:'cursor',hasEarlier:true,before:'first'},executionWindow:null};
 const working={version:1,inputId:'one',phase:'working',basis:'execution_observed',startedAt:10,updatedAt:12};
 value.messages=[{id:'input',role:'user',inputId:'one',text:'Original text',inputStatus:working}];
 const original=globalThis.fetch;globalThis.fetch=async()=>response({mode:'cursor',items:[{id:'prior'}],hasEarlier:false,before:null});
 function Probe(){detail=useConversationDetail(value);return detail.controls}
 try{
  await act(async()=>{root=create(React.createElement(Probe))});await act(async()=>detail.earlier());
  assert.equal(detail.focused,true);
  value={...value,messages:[{...value.messages[0],text:'New text',inputStatus:{...working,phase:'done',endedAt:20,updatedAt:20}}]};
  await act(async()=>root.update(React.createElement(Probe)));
  const row=detail.session.messages.find(row=>row.id==='input');
  assert.equal(row.text,'Original text');assert.equal(row.inputStatus.phase,'done');
  assert.equal(detail.focused,true);
 }finally{await act(async()=>root?.unmount());globalThis.fetch=original}
});

test('ordinary chat keeps saved messages and exposes no alternate runtime-history mode',async()=>{
 let detail,root;const original=globalThis.fetch;let calls=0;
 const value={...source('window'),nativeContinuation:{status:'available'},executionWindow:null};
 globalThis.fetch=async()=>{calls++;throw Error('Unexpected read')};
 function Probe(){detail=useConversationDetail(value);return detail.controls}
 try{
  await act(async()=>{root=create(React.createElement(Probe))});
  assert.equal(calls,0);assert.equal(detail.openNativeHistory,undefined);
  assert.deepEqual(detail.session.messages.map(row=>row.id),['window-last']);
  assert.equal(root.root.findAllByType('button').length,0);
 }finally{await act(async()=>root?.unmount());globalThis.fetch=original}
});

test('malformed or nonadvancing pages cannot replace a readable window',async()=>{
 let detail,root;const original=globalThis.fetch;
 const value={...source('window'),messageWindow:{mode:'cursor',hasEarlier:true,before:'same'},executionWindow:null};
 globalThis.fetch=async()=>response({mode:'cursor',items:[{id:'should-not-appear'}],hasEarlier:true,before:'same'});
 function Probe(){detail=useConversationDetail(value);return detail.controls}
 try{
  await act(async()=>{root=create(React.createElement(Probe))});await act(async()=>detail.earlier());
  assert.deepEqual(detail.session.messages.map(row=>row.id),['window-last']);assert.match(JSON.stringify(root.toJSON()),/did not advance/);
 }finally{await act(async()=>root?.unmount());globalThis.fetch=original}
});


test('booting without a selected session does not dereference an absent history snapshot',async()=>{
 let detail,root,value;
 function Probe(){detail=useConversationDetail(value);return detail.controls}
 try{
  await act(async()=>{root=create(React.createElement(Probe))});assert.equal(detail.session,undefined);
  value=null;await act(async()=>root.update(React.createElement(Probe)));assert.equal(detail.session,null);
  value=source('loaded');await act(async()=>root.update(React.createElement(Probe)));assert.equal(detail.session.id,'loaded');
 }finally{await act(async()=>root?.unmount())}
});


test('ordinary earlier scrolling requests messages without saved execution pages',async()=>{
 let detail,root;const original=globalThis.fetch,calls=[];
 globalThis.fetch=async url=>{calls.push(new URL(url,'http://test'));return response({items:[{id:'prior'}],offset:0})};
 function Probe(){detail=useConversationDetail(source('window'));return detail.controls}
 try{
  await act(async()=>{root=create(React.createElement(Probe))});await act(async()=>detail.earlier());
  assert.deepEqual(calls.map(url=>url.searchParams.get('part')),['messages']);
  assert.deepEqual(detail.session.messages.map(row=>row.id),['prior','window-last']);
  assert.equal(root.root.findAllByType('button').length,0);
 }finally{await act(async()=>root?.unmount());globalThis.fetch=original}
});

test('a distant message jump continues automatically in both directions without a reading-mode toolbar',async()=>{
 let detail,root;const original=globalThis.fetch,calls=[];let anchored=0;
 const pages={middle:{messages:[{id:'middle'},{id:'newer'}],before:'older',after:'later'},
  older:{messages:[{id:'older'},{id:'middle'}],before:null,after:'newer'},
  later:{messages:[{id:'newer'},{id:'later'}],before:'middle',after:null}};
 globalThis.fetch=async url=>{const id=new URL(url,'http://test').searchParams.get('messageId');calls.push(id);return response({...pages[id],execution:{nodes:[],turns:[],segments:[]}})};
 function Probe(){detail=useConversationDetail(source('window'),()=>anchored++);return detail.controls}
 try{
  await act(async()=>{root=create(React.createElement(Probe))});await act(async()=>detail.around('middle'));
  assert.equal(detail.hasEarlier,true);assert.equal(detail.hasLater,true);
  await act(async()=>detail.earlier());
  assert.equal(detail.hasEarlier,false);assert.equal(detail.hasLater,true);
  assert.deepEqual(detail.session.messages.map(row=>row.id),['older','middle','newer']);
  await act(async()=>detail.later());
  assert.equal(detail.hasLater,false);assert.deepEqual(detail.session.messages.map(row=>row.id),['older','middle','newer','later']);
  assert.deepEqual(calls,['middle','older','later']);assert.equal(anchored,2);
  assert.equal(root.root.findAllByType('button').length,0);
 }finally{await act(async()=>root?.unmount());globalThis.fetch=original}
});

const recordingGroup='event-window:requested';
const recordingPage=(group=recordingGroup)=>({group,revision:'recording-one',before:null,offset:0,total:1,
 coverage:{kind:'event-window',historyComplete:false},
 items:[{id:'recorded-request',turnId:group,observationWindow:true,kind:'llm',phase:'recorded'}]});
const recordingDescriptor=group=>({id:group,turnId:group,observationWindow:true,anchorMessageId:null,detailRevision:'recording-one'});

test('a loaded exact recording opens without reading or falling back to another group',async()=>{
 let detail,root;const original=globalThis.fetch;
 const value=source('window');value.execution={nodes:[],turns:[recordingDescriptor(recordingGroup)],segments:[recordingDescriptor(recordingGroup)]};
 globalThis.fetch=async()=>{throw Error('Unexpected recording read')};
 function Probe(){detail=useConversationDetail(value);return detail.controls}
 try{
  await act(async()=>{root=create(React.createElement(Probe))});
  await act(async()=>assert.equal(await detail.recordings(recordingGroup),true));
  assert.deepEqual(detail.jumpRequest,{sessionId:'window',group:recordingGroup});
  assert.equal(detail.session.messageWindow,value.messageWindow);
 }finally{await act(async()=>root?.unmount());globalThis.fetch=original}
});

test('missing recording uses one exact lookup and preserves the visible message window and work',async()=>{
 let detail,root;const original=globalThis.fetch,calls=[];
 const value=source('window'),unrelated=recordingDescriptor('event-window:unrelated');
 value.execution={nodes:[{id:'live',turnId:'live-turn'}],turns:[unrelated,{id:'live-turn'}],segments:[unrelated]};
 globalThis.fetch=async url=>{calls.push(new URL(url,'http://test'));return response(recordingPage())};
 function Probe(){detail=useConversationDetail(value);return detail.controls}
 try{
  await act(async()=>{root=create(React.createElement(Probe))});
  const messages=detail.session.messages,window=detail.session.messageWindow;
  await act(async()=>assert.equal(await detail.recordings(recordingGroup),true));
  assert.deepEqual(calls.map(url=>Object.fromEntries(url.searchParams)),[{sessionId:'window',part:'nodes',group:recordingGroup}]);
  assert.equal(detail.session.messages,messages);assert.equal(detail.session.messageWindow,window);
  assert.equal(detail.session.execution.nodes,value.execution.nodes);
  assert.equal(detail.session.execution.detailsDeferred,undefined,'loaded work must not become deferred');
  const group=detail.session.execution.segments.find(row=>row.id===recordingGroup);
  assert.deepEqual(group.detailPage,recordingPage());assert.equal(group.observationWindow,true);
  assert.deepEqual(detail.jumpRequest,{sessionId:'window',group:recordingGroup});
  await act(async()=>detail.recordings(recordingGroup));assert.equal(calls.length,1);
  await act(async()=>detail.latest(false));
  assert.equal(detail.session.execution.segments.some(row=>row.id===recordingGroup),false);
 }finally{await act(async()=>root?.unmount());globalThis.fetch=original}
});

for(const failure of ['expired','different group']){
 test(`an ${failure} recording keeps messages and retries only the requested group`,async()=>{
  let detail,root;const original=globalThis.fetch,calls=[];
  globalThis.fetch=async url=>{calls.push(new URL(url,'http://test'));return calls.length>1?response(recordingPage()):
   failure==='expired'?new Response('{"error":"This saved work window expired. Open the recent window again."}',{status:409}):response(recordingPage('event-window:other'))};
  function Probe(){detail=useConversationDetail(source('window'));return detail.controls}
  try{
   await act(async()=>{root=create(React.createElement(Probe))});
   await act(async()=>assert.equal(await detail.recordings(recordingGroup),false));
   assert.equal(detail.jumpRequest,null);assert.deepEqual(detail.session.execution.segments,[]);
   assert.deepEqual(detail.session.messages.map(row=>row.id),['window-last']);
   const retry=root.root.findByType('button');assert.equal(retry.children.join(''),'Try again');
   await act(async()=>retry.props.onClick());
   assert.deepEqual(calls.map(url=>[url.searchParams.get('part'),url.searchParams.get('group')]),[['nodes',recordingGroup],['nodes',recordingGroup]]);
   assert.deepEqual(detail.jumpRequest,{sessionId:'window',group:recordingGroup});
   assert.equal(root.root.findAllByProps({role:'alert'}).length,0);
  }finally{await act(async()=>root?.unmount());globalThis.fetch=original}
 });
}

for(const change of ['switch away and return','latest']){
 test(`late exact recordings cannot replace the view after ${change}`,async()=>{
  let detail,root,resolve,signal,value=source('one');const original=globalThis.fetch;
  globalThis.fetch=(url,options)=>{signal=options.signal;return new Promise(done=>{resolve=done})};
  function Probe(){detail=useConversationDetail(value);return detail.controls}
  try{
   await act(async()=>{root=create(React.createElement(Probe))});
   let pending;await act(async()=>{pending=detail.recordings(recordingGroup)});
   assert.equal(detail.busy,'recordings');assert.match(JSON.stringify(root.toJSON()),/Loading saved recording/);
   if(change==='latest')await act(async()=>detail.latest(false));
   else{value=source('two');await act(async()=>root.update(React.createElement(Probe)));value=source('one');await act(async()=>root.update(React.createElement(Probe)))}
   assert.equal(signal.aborted,true);
   await act(async()=>{resolve(response(recordingPage()));assert.equal(await pending,false)});
   assert.deepEqual(detail.session.execution.segments,[]);assert.equal(detail.jumpRequest,null);
   assert.equal(detail.busy,'');assert.deepEqual(detail.session.messages.map(row=>row.id),['one-last']);
  }finally{await act(async()=>root?.unmount());globalThis.fetch=original}
 });
}

for(const mode of ['focus','native']){
 test(`opening a recording preserves the ${mode} message window and its work`,async()=>{
  let detail,root;const original=globalThis.fetch,calls=[];
  const value=source('window'),nodes=[{id:'focused-work',turnId:'turn'}];
  globalThis.fetch=async url=>{const parsed=new URL(url,'http://test');calls.push(parsed);
   if(parsed.searchParams.get('group'))return response(recordingPage());
   return response(mode==='native'?{mode:'cursor',items:[{id:'native-window:one'}],hasEarlier:true,before:'prior'}:
    {messages:[{id:'older'}],before:'prior',after:'later',execution:{nodes,turns:[{id:'turn'}],segments:[]}});
  };
  function Probe(){detail=useConversationDetail(value);return detail.controls}
  try{
   await act(async()=>{root=create(React.createElement(Probe))});
   await act(async()=>detail.around(mode==='native'?'native-window:one':'older',mode==='native'?{reference:{kind:'transcript-window',restoreCursor:'restore'}}:{}));
   const messages=detail.session.messages,window=detail.session.messageWindow,work=detail.session.execution.nodes;
   await act(async()=>detail.recordings(recordingGroup));
   assert.equal(detail.session.messages,messages);assert.equal(detail.session.messageWindow,window);
   assert.equal(detail.session.execution.nodes,work);assert.equal(detail.focused,true);
   assert.equal(calls.length,2);assert.equal(calls[1].searchParams.get('group'),recordingGroup);
   assert.deepEqual(detail.jumpRequest,{sessionId:'window',group:recordingGroup});
  }finally{await act(async()=>root?.unmount());globalThis.fetch=original}
 });
}

test('exact recording response seeds existing work details without a duplicate read and later revisions refresh normally',async()=>{
 const {useWorkDetail}=await server.ssrLoadModule('/src/work-detail.jsx');
 const {splitWork,executionData}=await server.ssrLoadModule('/src/timeline-data.js');
 let detail,work,root,revision='recording-one';const original=globalThis.fetch,calls=[];
 globalThis.fetch=async url=>{calls.push(url);return response({...recordingPage(),revision,items:[{...recordingPage().items[0],id:revision}]})};
 function Work({data,turn}){work=useWorkDetail(data,turn,true);return null}
 function Probe(){
  detail=useConversationDetail(source('window'));
  const data=splitWork(detail.session.messages,executionData(detail.session));
  const turn=data.turns.find(row=>row.id===recordingGroup);
  return turn?React.createElement(Work,{data:{...data,detailsDeferred:true},turn:{...turn,detailRevision:revision}}):detail.controls;
 }
 try{
  await act(async()=>{root=create(React.createElement(Probe))});
  await act(async()=>detail.recordings(recordingGroup));
  await act(async()=>new Promise(resolve=>setTimeout(resolve,140)));
  assert.equal(calls.length,1,'explicit lookup already returned the exact bounded work page');
  assert.equal(work.busy,false);assert.deepEqual(work.nodes.map(row=>row.id),['recording-one']);
  revision='recording-two';await act(async()=>root.update(React.createElement(Probe)));
  await act(async()=>new Promise(resolve=>setTimeout(resolve,140)));
  assert.equal(calls.length,2);assert.deepEqual(work.nodes.map(row=>row.id),['recording-two']);
 }finally{await act(async()=>root?.unmount());globalThis.fetch=original}
});

test('useWorkDetail recovers cleanly past the 800-row work-sync limit after loading earlier steps',async()=>{
 const {useWorkDetail}=await server.ssrLoadModule('/src/work-detail.jsx');
 const makeRows=(start,count)=>Array.from({length:count},(_,index)=>({
  id:`node-${start+index}`,kind:'tool',title:`Step ${start+index}`,status:'done',detailVersion:`v-${start+index}`,
 }));
 const allRows=makeRows(1,900);
 let work,root,revision='rev-1';
 const original=globalThis.fetch,requests=[];
 globalThis.fetch=async(url,options={})=>{
  const parsed=new URL(url,'http://test');
  const body=options.body?JSON.parse(options.body):null;
  requests.push({pathname:parsed.pathname,search:parsed.search,knownCount:body?Object.keys(body.known||{}).length:null});
  if(parsed.pathname==='/api/conversation/work-sync'){
   const knownCount=Object.keys(body.known||{}).length;
   if(knownCount>800){
    return new Response(JSON.stringify({error:'Work sync known map exceeds limit'}),{status:400,headers:{'content-type':'application/json'}});
   }
   const latest=allRows.slice(-600);
   return response({revision,items:latest.slice(-2),order:latest.map(row=>row.id),before:latest[0].id});
  }
  const before=parsed.searchParams.get('before');
  if(before==='node-301'){
   return response({revision,items:allRows.slice(0,300),before:null});
  }
  const latest=allRows.slice(-600);
  return response({revision,items:latest,before:latest[0].id});
 };
 function Probe(){
  work=useWorkDetail({sessionId:'large-work',detailsDeferred:true,nodes:[]},{id:'group-1',detailRevision:revision},true);
  return null;
 }
 try{
  await act(async()=>{root=create(React.createElement(Probe))});
  await act(async()=>new Promise(resolve=>setTimeout(resolve,140)));
  assert.equal(work.error,'');
  assert.equal(work.nodes.length,600);
  assert.equal(work.before,'node-301');
  // Load earlier steps so resident rows exceed 800 (600 + 300 = 900).
  await act(async()=>work.earlier());
  assert.equal(work.error,'');
  assert.equal(work.nodes.length,900,'explicit Load earlier steps keeps the requested older rows visible');
  assert.equal(work.before,null);
  // Now trigger a live revision refresh while resident rows > 800.
  revision='rev-2';
  await act(async()=>root.update(React.createElement(Probe)));
  await act(async()=>new Promise(resolve=>setTimeout(resolve,140)));
  assert.equal(work.error,'','live refresh above 800 rows must recover without surfacing an error');
  assert.equal(work.nodes.length,600);
  assert.equal(work.before,'node-301');
  assert.match(work.windowNotice,/latest work window/i,'boundary recovery must surface user-visible window notice');
  // Re-paginating via Load earlier steps works after recovery and clears the notice.
  await act(async()=>work.earlier());
  assert.equal(work.error,'');
  assert.equal(work.nodes.length,900);
  assert.equal(work.windowNotice,'','explicit Load earlier steps clears the boundary notice');
  // Trigger another live revision refresh to settle back <= 800, then verify subsequent refresh resumes work-sync.
  revision='rev-2b';
  await act(async()=>root.update(React.createElement(Probe)));
  await act(async()=>new Promise(resolve=>setTimeout(resolve,140)));
  assert.equal(work.nodes.length,600);
  // No work-sync request may ever exceed 800 known entries.
  const syncCalls=requests.filter(req=>req.pathname==='/api/conversation/work-sync');
  assert.equal(syncCalls.filter(req=>req.knownCount>800).length,0,'client must not send >800 known entries to work-sync');
  // Subsequent refresh while <= 800 resumes normal work-sync and clears the boundary notice.
  revision='rev-3';
  await act(async()=>root.update(React.createElement(Probe)));
  await act(async()=>new Promise(resolve=>setTimeout(resolve,140)));
  assert.equal(work.error,'');
  assert.equal(work.windowNotice,'','subsequent clean work-sync must clear the boundary notice');
  assert.equal(requests.at(-1).pathname,'/api/conversation/work-sync');
  assert.ok(requests.at(-1).knownCount<=800);
 }finally{await act(async()=>root?.unmount());globalThis.fetch=original}
});

test('useWorkDetail detects shifted work-sync order with missing IDs and recovers via full detail read without dropping rows',async()=>{
 const {useWorkDetail}=await server.ssrLoadModule('/src/work-detail.jsx');
 const makeRows=(start,count)=>Array.from({length:count},(_,index)=>({
  id:`step-${start+index}`,kind:'tool',title:`Step ${start+index}`,status:'done',detailVersion:`v-${start+index}`,
 }));
 const pageOne=makeRows(1,100);
 const shiftedPage=makeRows(51,100);
 let work,root,revision='s1';
 const original=globalThis.fetch,requests=[];
 globalThis.fetch=async(url,options={})=>{
  const parsed=new URL(url,'http://test');
  requests.push(parsed.pathname);
  if(parsed.pathname==='/api/conversation/work-sync'){
   // Simulate shifted window where order references 100 rows (step-51..step-150),
   // only 1 new item is returned, and 49 IDs (step-101..step-149) are absent from both previous and result.items.
   return response({revision,items:[shiftedPage.at(-1)],order:shiftedPage.map(r=>r.id),before:shiftedPage[0].id});
  }
  const rows=revision==='s1'?pageOne:shiftedPage;
  return response({revision,items:rows,before:revision==='s1'?null:shiftedPage[0].id});
 };
 function Probe(){
  work=useWorkDetail({sessionId:'shifted-work',detailsDeferred:true,nodes:[]},{id:'group-shift',detailRevision:revision},true);
  return null;
 }
 try{
  await act(async()=>{root=create(React.createElement(Probe))});
  await act(async()=>new Promise(resolve=>setTimeout(resolve,140)));
  assert.equal(work.nodes.length,100);
  revision='s2';
  await act(async()=>root.update(React.createElement(Probe)));
  await act(async()=>new Promise(resolve=>setTimeout(resolve,140)));
  assert.equal(work.error,'');
  assert.equal(work.nodes.length,100,'must recover all 100 rows instead of silently dropping missing order IDs');
  assert.equal(work.nodes[0].id,'step-51');
  assert.equal(work.nodes.at(-1).id,'step-150');
  assert.equal(work.before,'step-51');
  assert.match(work.windowNotice,/latest work window/i);
  assert.deepEqual(requests,['/api/conversation/detail','/api/conversation/work-sync','/api/conversation/detail']);
 }finally{await act(async()=>root?.unmount());globalThis.fetch=original}
});

test('useWorkDetail fails closed on non-400 work-sync errors and failing detail fallbacks, keeping Retry loading work functional',async()=>{
 const {useWorkDetail}=await server.ssrLoadModule('/src/work-detail.jsx');
 const makeRows=(start,count)=>Array.from({length:count},(_,index)=>({
  id:`err-${start+index}`,kind:'tool',title:`Step ${start+index}`,status:'done',detailVersion:`v-${start+index}`,
 }));
 let work,root,revision='e1',mode='ok';
 const original=globalThis.fetch,requests=[];
 globalThis.fetch=async url=>{
  const parsed=new URL(url,'http://test');
  requests.push(`${parsed.pathname}:${mode}`);
  if(parsed.pathname==='/api/conversation/work-sync'){
   if(mode==='sync-500')return new Response(JSON.stringify({error:'Internal server error'}),{status:500,headers:{'content-type':'application/json'}});
   if(mode==='sync-400-detail-500')return new Response(JSON.stringify({error:'Bad work-sync window'}),{status:400,headers:{'content-type':'application/json'}});
   return response({revision,items:makeRows(1,5),order:makeRows(1,5).map(r=>r.id),before:null});
  }
  if(mode==='sync-400-detail-500')return new Response(JSON.stringify({error:'Detail read unavailable'}),{status:500,headers:{'content-type':'application/json'}});
  return response({revision,items:makeRows(1,5),before:null});
 };
 function Probe(){
  work=useWorkDetail({sessionId:'error-work',detailsDeferred:true,nodes:[]},{id:'group-err',detailRevision:revision},true);
  return null;
 }
 try{
  await act(async()=>{root=create(React.createElement(Probe))});
  await act(async()=>new Promise(resolve=>setTimeout(resolve,140)));
  assert.equal(work.error,'');
  assert.equal(work.nodes.length,5);
  // 1) Non-400 (500) work-sync failure must NOT fall back to /api/conversation/detail; surfaces error.
  mode='sync-500';revision='e2';
  await act(async()=>root.update(React.createElement(Probe)));
  await act(async()=>new Promise(resolve=>setTimeout(resolve,140)));
  assert.match(work.error,/Internal server error/);
  assert.equal(requests.at(-1),'/api/conversation/work-sync:sync-500','non-400 error must not silently fall back to detail');
  // 2) 400 work-sync followed by 500 detail fallback must surface detail failure error.
  mode='sync-400-detail-500';revision='e3';
  await act(async()=>root.update(React.createElement(Probe)));
  await act(async()=>new Promise(resolve=>setTimeout(resolve,140)));
  assert.match(work.error,/Detail read unavailable/);
  assert.deepEqual(requests.slice(-2),['/api/conversation/work-sync:sync-400-detail-500','/api/conversation/detail:sync-400-detail-500']);
  // 3) Reload ("Retry loading work") recovers once server is healthy again.
  mode='ok';
  await act(async()=>{work.reload();await new Promise(resolve=>setTimeout(resolve,140))});
  assert.equal(work.error,'','reload must clear error and recover');
  assert.equal(work.nodes.length,5);
 }finally{await act(async()=>root?.unmount());globalThis.fetch=original}
});

test('useWorkDetail falls back to full detail fetch when work-sync returns 400 and trims oversized sync payloads to 800 rows',async()=>{
 const {useWorkDetail}=await server.ssrLoadModule('/src/work-detail.jsx');
 const makeRows=(start,count)=>Array.from({length:count},(_,index)=>({
  id:`row-${start+index}`,kind:'tool',title:`Tool ${start+index}`,status:'done',detailVersion:`v-${start+index}`,
 }));
 const initialRows=makeRows(1,100);
 const oversizedRows=makeRows(1,850);
 let work,root,revision='r1',syncAttempts=0;
 const original=globalThis.fetch,requests=[];
 globalThis.fetch=async(url,options={})=>{
  const parsed=new URL(url,'http://test');
  const body=options.body?JSON.parse(options.body):null;
  requests.push({pathname:parsed.pathname,knownCount:body?Object.keys(body.known||{}).length:null});
  if(parsed.pathname==='/api/conversation/work-sync'){
   syncAttempts++;
   if(syncAttempts===1){
    return new Response(JSON.stringify({error:'known map rejected'}),{status:400,headers:{'content-type':'application/json'}});
   }
   return response({revision,items:oversizedRows,order:oversizedRows.map(row=>row.id),before:null});
  }
  const rows=revision==='r1'?initialRows:makeRows(101,100);
  return response({revision,items:rows,before:revision==='r1'?null:'row-101'});
 };
 function Probe(){
  work=useWorkDetail({sessionId:'fallback-work',detailsDeferred:true,nodes:[]},{id:'group-fb',detailRevision:revision},true);
  return null;
 }
 try{
  await act(async()=>{root=create(React.createElement(Probe))});
  await act(async()=>new Promise(resolve=>setTimeout(resolve,140)));
  assert.equal(work.error,'');
  assert.equal(work.nodes.length,100);
  // Revision 2 triggers work-sync which returns 400; must fall back to /api/conversation/detail cleanly.
  revision='r2';
  await act(async()=>root.update(React.createElement(Probe)));
  await act(async()=>new Promise(resolve=>setTimeout(resolve,140)));
  assert.equal(work.error,'','400 from work-sync must fall back to detail without surfacing an error');
  assert.equal(work.nodes[0].id,'row-101');
  assert.deepEqual(requests.slice(-2).map(r=>r.pathname),['/api/conversation/work-sync','/api/conversation/detail']);
  // Revision 3 returns 850 rows from work-sync; client falls back to /api/conversation/detail
  // and keeps the genuine signed server cursor (never fabricating a raw row ID).
  revision='r3';
  await act(async()=>root.update(React.createElement(Probe)));
  await act(async()=>new Promise(resolve=>setTimeout(resolve,140)));
  assert.equal(work.error,'');
  assert.equal(work.nodes.length,100);
  assert.equal(work.nodes[0].id,'row-101');
  assert.equal(work.before,'row-101');
  assert.equal(requests.at(-1).pathname,'/api/conversation/detail');
 }finally{await act(async()=>root?.unmount());globalThis.fetch=original}
});

test('useWorkDetail rejects duplicate sync order IDs and does not swallow newer revisions on failed in-flight request',async()=>{
 const {useWorkDetail}=await server.ssrLoadModule('/src/work-detail.jsx');
 const makeRows=(start,count)=>Array.from({length:count},(_,index)=>({
  id:`dup-${start+index}`,kind:'tool',title:`Step ${start+index}`,status:'done',detailVersion:`v-${start+index}`,
 }));
 let work,root,revision='d1',rejectFirstSync;
 const original=globalThis.fetch,requests=[];
 globalThis.fetch=async url=>{
  const parsed=new URL(url,'http://test');
  requests.push(`${parsed.pathname}:${revision}`);
  if(parsed.pathname==='/api/conversation/work-sync'){
   if(revision==='d2'){
    // Duplicate IDs in order -> must trigger fallback to /api/conversation/detail
    return response({revision,items:makeRows(1,2),order:['dup-1','dup-1'],before:'signed-dup'});
   }
   if(revision==='d3'){
    return new Promise((_,reject)=>{rejectFirstSync=()=>reject(new Error('transient d3 failure'))});
   }
   return response({revision,items:makeRows(1,3),order:['dup-1','dup-2','dup-3'],before:null});
  }
  return response({revision,items:makeRows(1,3),before:'signed-detail'});
 };
 function Probe(){
  work=useWorkDetail({sessionId:'dup-rev-work',detailsDeferred:true,nodes:[]},{id:'group-dup',detailRevision:revision},true);
  return null;
 }
 try{
  await act(async()=>{root=create(React.createElement(Probe))});
  await act(async()=>new Promise(resolve=>setTimeout(resolve,140)));
  assert.equal(work.nodes.length,3);
  // Duplicate order triggers detail fallback cleanly (no duplicate React keys).
  revision='d2';
  await act(async()=>root.update(React.createElement(Probe)));
  await act(async()=>new Promise(resolve=>setTimeout(resolve,140)));
  assert.equal(work.error,'');
  assert.deepEqual(work.nodes.map(n=>n.id),['dup-1','dup-2','dup-3']);
  assert.equal(requests.at(-1),'/api/conversation/detail:d2');
  // In-flight d3 fails AFTER d4 arrives -> d4 must NOT be swallowed; d4 must execute and clear error!
  revision='d3';
  await act(async()=>root.update(React.createElement(Probe)));
  await act(async()=>new Promise(resolve=>setTimeout(resolve,140)));
  assert.ok(rejectFirstSync,'d3 sync request must be in flight');
  revision='d4';
  await act(async()=>root.update(React.createElement(Probe)));
  await act(async()=>{rejectFirstSync();await new Promise(resolve=>setTimeout(resolve,160))});
  assert.equal(work.error,'','newer revision d4 must run after d3 failed instead of being swallowed');
  assert.ok(requests.includes('/api/conversation/work-sync:d4'));
 }finally{await act(async()=>root?.unmount());globalThis.fetch=original}
});

test('useConversationDetail native view preserves messageWindow reference identity across re-renders',async()=>{
 const {useConversationDetail}=await server.ssrLoadModule('/src/conversation-detail.jsx');
 let source={id:'native-stable',status:'idle',messages:[{id:'m1',role:'user',text:'hi'}],messageWindow:{mode:'cursor',hasEarlier:true,before:'c1'},execution:{nodes:[],turns:[],segments:[]},executionWindow:null};
 const original=globalThis.fetch;
 globalThis.fetch=async()=>response({items:[{id:'native-window:1',role:'user',text:'native'}],before:null,hasEarlier:false,mode:'cursor'});
 let detail,root;
 function Probe(){detail=useConversationDetail(source);return null}
 try{
  await act(async()=>{root=create(React.createElement(Probe))});
  await act(async()=>detail.around('native-window:1',{reference:{kind:'transcript-window',restoreCursor:'signed-c'}}));
  const firstWin=detail.session.messageWindow;
  assert.equal(detail.session.hasLaterHistory,true);
  // Trigger re-render with updated source object -> messageWindow identity must stay identical!
  source={...source,status:'working'};
  await act(async()=>root.update(React.createElement(Probe)));
  assert.strictEqual(detail.session.messageWindow,firstWin,'native reading view must preserve messageWindow identity across re-renders');
 }finally{await act(async()=>root?.unmount());globalThis.fetch=original}
});
