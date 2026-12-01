import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {FeedbackFiles}=await server.ssrLoadModule('/src/feedback-followup.jsx');
const {ConversationSharing}=await server.ssrLoadModule('/src/conversation-library.jsx');
const {OutputSettings}=await server.ssrLoadModule('/src/outputs.jsx');
const {request:clientRequest,authenticationBoundary,confirmAuthenticationBaseline}=await server.ssrLoadModule('/src/api.js');
test.after(()=>server.close());globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const button=(root,text)=>root.root.findAllByType('button').find(row=>row.children.includes(text));

test('invalid follow-up files explain the selection error without claiming uncertain delivery',async()=>{
 let root;const calls=[];
 await act(async()=>{root=create(React.createElement(FeedbackFiles,{feedbackId:'report',state:{client:{id:'client'},feedback:{}},act:async(name,args)=>{calls.push(name);return {accepted:true}},save:async()=>{}}))});
 await act(async()=>root.root.findByProps({type:'file'}).props.onChange({target:{files:[{name:'empty.txt',size:0}],value:''}}));
 assert.match(JSON.stringify(root.toJSON()),/Choose up to 8 nonempty files/);
 assert.doesNotMatch(JSON.stringify(root.toJSON()),/not acknowledged|uncertain upload/);
 assert.deepEqual(calls,[]);await act(async()=>root.unmount());
});

test('snapshot review can be cancelled without publishing or destroying saved links',async()=>{
 let root;const calls=[];
 const action=async(name,args)=>{calls.push(name);return {accepted:true,result:{id:'snapshot',title:'Review',text:'Only synthetic text',contentHash:'a'.repeat(64),nextOffset:null}}};
 await act(async()=>{root=create(React.createElement(ConversationSharing,{session:{id:'review'},act:action}))});
 await act(async()=>button(root,'Preview snapshot').props.onClick());
 const cancel=button(root,'Cancel snapshot review');assert.ok(cancel,'review has an explicit exit');
 await act(async()=>cancel.props.onClick());
 assert.equal(root.root.findAllByProps({'aria-label':'Snapshot preview'}).length,0);
 assert.deepEqual(calls,['session.sharePreview']);await act(async()=>root.unmount());
});

test('snapshot feedback announces preparation and complete readiness without focus movement',async()=>{
 let root,release,pending;
 await act(async()=>{root=create(React.createElement(ConversationSharing,{session:{id:'review-status'},act:()=>new Promise(resolve=>release=resolve)}))});
 await act(async()=>{pending=button(root,'Preview snapshot').props.onClick()});
 assert.match(JSON.stringify(root.toJSON()),/Preparing snapshot/);
 await act(async()=>{release({accepted:true,result:{id:'snapshot',text:'Text',contentHash:'a'.repeat(64),nextOffset:null}});await pending});
 assert.ok(root.root.findAllByProps({role:'status'}).length);
 assert.match(JSON.stringify(root.toJSON()),/Snapshot ready/);await act(async()=>root.unmount());
});

test('output rows have contextual names even when several rows share a title',async()=>{
 let root;const rows=[{id:'one',title:'Writing',kind:'writing',version:1,linked:true},{id:'two',title:'Writing',kind:'writing',version:2,linked:true}];
 await act(async()=>{root=create(React.createElement(OutputSettings,{session:{id:'review-outputs'},act:async()=>({accepted:true,result:{items:rows,nextOffset:null}})}))});
 await act(async()=>button(root,'Inspect outputs').props.onClick());
 const reads=root.root.findAllByProps({'data-action':'outputs.read'}),unlinks=root.root.findAllByProps({'data-action':'outputs.unlink'});
 assert.deepEqual(reads.map(row=>row.props['aria-label']),['Read saved output: Writing, version 1','Read saved output: Writing, version 2']);
 assert.deepEqual(unlinks.map(row=>row.props['aria-label']),['Unlink Writing, version 1','Unlink Writing, version 2']);
 await act(async()=>root.unmount());
});

test('same-title same-version outputs retain distinguishable action and group names',async()=>{
 let root;const rows=['one','two'].map(id=>({id,title:'Writing',kind:'writing',version:1,linked:true}));
 await act(async()=>{root=create(React.createElement(OutputSettings,{session:{id:'same-versions'},act:async()=>({accepted:true,result:{items:rows,nextOffset:null}})}))});
 await act(async()=>button(root,'Inspect outputs').props.onClick());
 const labels=root.root.findAllByProps({'data-action':'outputs.read'}).map(row=>row.props['aria-label']);
 assert.deepEqual(labels,['Read saved output: Writing, version 1 · one','Read saved output: Writing, version 1 · two']);
 assert.equal(new Set(root.root.findAllByProps({role:'group'}).map(row=>row.props['aria-label'])).size,2);
 await act(async()=>root.unmount());
});

test('unconfirmed share creation warning survives cancel and remount until saved status is read',async()=>{
 let root;let created=false;const calls=[],session={id:'unknown-share-warning'};
 const action=async(name,args)=>{
  calls.push(name);
  if(name==='session.sharePreview')return {accepted:true,result:{id:'unknown-snapshot',text:'Text',contentHash:'a'.repeat(64),nextOffset:null}};
  if(name==='session.shareCreate'){created=true;throw Error('Connection lost')}
  return {accepted:true,result:{items:created?[{id:'unknown-snapshot',title:'Saved',status:'shared'}]:[],nextOffset:null}};
 };
 await act(async()=>{root=create(React.createElement(ConversationSharing,{session,act:action}))});
 await act(async()=>button(root,'Preview snapshot').props.onClick());
 await act(async()=>button(root,'Create share link').props.onClick());
 assert.match(JSON.stringify(root.toJSON()),/share request is.*unconfirmed/);
 await act(async()=>button(root,'Cancel snapshot review').props.onClick());
 assert.match(JSON.stringify(root.toJSON()),/share request is.*unconfirmed/);
 await act(async()=>root.unmount());
 await act(async()=>{root=create(React.createElement(ConversationSharing,{session,act:action}))});
 assert.match(JSON.stringify(root.toJSON()),/share request is.*unconfirmed/);
 assert.equal(calls.filter(name=>name==='session.shareCreate').length,1);
 await act(async()=>button(root,'Show shared snapshots').props.onClick());
 assert.doesNotMatch(JSON.stringify(root.toJSON()),/share request is.*unconfirmed/);
 await act(async()=>root.unmount());
});
test('snapshot clipboard absence is recoverable and successful retry clears its error',async()=>{
 const prior=Object.getOwnPropertyDescriptor(navigator,'clipboard'),windowPrior=globalThis.window;
 globalThis.window={location:{origin:'http://127.0.0.1'}};
 Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined});
 let root;
 try{
  const row={id:'link',title:'Synthetic',status:'shared',path:'/share/synthetic'};
  await act(async()=>{root=create(React.createElement(ConversationSharing,{session:{id:'clipboard'},act:async()=>({accepted:true,result:{items:[row],nextOffset:null}})}))});
  await act(async()=>button(root,'Show shared snapshots').props.onClick());
  const copy=root.root.findAllByType('button').find(node=>node.props.onClick&&node.children.includes('Copy link'));
  await act(async()=>copy.props.onClick());
  assert.match(JSON.stringify(root.toJSON()),/Select the link and copy it/);
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{}}});
  await act(async()=>copy.props.onClick());
  assert.equal(root.root.findAllByProps({role:'alert'}).length,0);
  assert.match(JSON.stringify(root.toJSON()),/Link copied/);
 }finally{if(root)await act(async()=>root.unmount());if(prior)Object.defineProperty(navigator,'clipboard',prior);else delete navigator.clipboard;globalThis.window=windowPrior}
});

test('unconfirmed snapshots reconcile individually and a late rejection is visible after remount',async()=>{
 const session={id:'two-uncertain-snapshots'},other={id:'saved-b',title:'B',status:'shared',path:'/snapshot/b'},priorWindow=globalThis.window;
 globalThis.window={location:{origin:'http://127.0.0.1'}};
 let root,release,pending;let phase='initial';
 const action=async name=>{
  if(name==='session.sharePreview')return {accepted:true,result:{id:'created-a',text:'Text',contentHash:'a'.repeat(64),nextOffset:null}};
  if(name==='session.shareCreate')return new Promise((resolve,reject)=>release=()=>reject(Error('Delayed missing acknowledgement')));
  if(name==='session.shareRevoke')throw Error('Revocation acknowledgement lost');
  return {accepted:true,result:{items:phase==='initial'?[other]:[{...other,status:'revoked',path:undefined}],nextOffset:null}};
 };
 try{
  await act(async()=>{root=create(React.createElement(ConversationSharing,{session,act:action}))});
  await act(async()=>button(root,'Preview snapshot').props.onClick());
  await act(async()=>{pending=button(root,'Create share link').props.onClick()});
  await act(async()=>root.unmount());
  await act(async()=>{root=create(React.createElement(ConversationSharing,{session,act:action}))});
  assert.match(JSON.stringify(root.toJSON()),/created-a/);
  await act(async()=>{release();await pending});
  assert.match(JSON.stringify(root.toJSON()),/unconfirmed/);
  await act(async()=>button(root,'Show shared snapshots').props.onClick());
  await act(async()=>button(root,'Revoke link').props.onClick());
  assert.match(JSON.stringify(root.toJSON()),/Share requests are/);
  phase='confirm-b';await act(async()=>button(root,'Show shared snapshots').props.onClick());
  const warnings=root.root.findAllByProps({role:'alert'});
  const text=node=>typeof node==='string'?node:(node?.children||[]).map(text).join('');
  assert.ok(warnings.some(row=>text(row).includes('created-a')));
  assert.match(JSON.stringify(root.toJSON()),/share request is/);
 }finally{if(root)await act(async()=>root.unmount());globalThis.window=priorWindow}
});

test('partial snapshot must be read before publication; late responses never replace another chat',async()=>{
 let root,release,pending;const calls=[];
 const action=async(name,args)=>{calls.push({name,args});if(name==='session.sharePreview')return {accepted:true,result:{id:'partial',text:'One',contentHash:'a'.repeat(64),nextOffset:3}};return new Promise(resolve=>release=resolve)};
 await act(async()=>{root=create(React.createElement(ConversationSharing,{session:{id:'one'},act:action}))});
 await act(async()=>button(root,'Preview snapshot').props.onClick());
 assert.equal(button(root,'Create share link').props.disabled,true);
 await act(async()=>{pending=button(root,'Read more of this snapshot').props.onClick()});
 await act(async()=>root.update(React.createElement(ConversationSharing,{session:{id:'two'},act:action})));
 await act(async()=>{release({accepted:true,result:{id:'partial',text:'Old secret text',nextOffset:null}});await pending});
 assert.equal(root.root.findAllByProps({'aria-label':'Snapshot preview'}).length,0);
 assert.doesNotMatch(JSON.stringify(root.toJSON()),/Old secret text/);
 assert.equal(calls.some(row=>row.name==='session.shareCreate'),false);
 await act(async()=>root.unmount());
});

test('output review drafts stay with their target and content paging retains loaded comments',async()=>{
 let root;const calls=[],rows=[{id:'diff',title:'Diff',kind:'git_review',version:1,linked:true},{id:'file',title:'File',kind:'file',version:1,linked:true}];
 const action=async(name,args)=>{
  calls.push({name,args});
  if(name==='outputs.list')return {accepted:true,result:{items:rows,nextOffset:null}};
  if(name==='outputs.comment')return {accepted:true,result:{id:'note'}};
  return {accepted:true,result:{...rows.find(row=>row.id===args.id),origin:{source:'fixture'},text:args.offset?'More':'First',nextOffset:args.offset?null:10,comments:args.commentOffset?[{id:'older',body:'Retained older note'}]:[{id:'first',body:'First note'}],nextCommentOffset:args.commentOffset?null:1}};
 };
 await act(async()=>{root=create(React.createElement(OutputSettings,{session:{id:'draft-target'},act:action}))});
 await act(async()=>button(root,'Inspect outputs').props.onClick());
 const read=id=>root.root.findAllByProps({'data-action':'outputs.read'}).find(row=>row.props['aria-label']?.includes(id));
 await act(async()=>read('Diff').props.onClick());
 for(const [id,value] of [['output-comment','Keep this diff draft'],['output-comment-path','file.txt'],['output-comment-line','5']])await act(async()=>root.root.findByProps({id}).props.onChange({target:{value}}));
 await act(async()=>read('File').props.onClick());
 assert.equal(root.root.findByProps({id:'output-comment'}).props.value,'');
 await act(async()=>root.root.findByProps({id:'output-comment'}).props.onChange({target:{value:'File note'}}));
 await act(async()=>root.root.findByProps({'data-action':'outputs.comment'}).parent.props.onSubmit({preventDefault(){}}));
 const comment=calls.find(row=>row.name==='outputs.comment').args;
 assert.deepEqual(comment,{sessionId:'draft-target',id:'file',body:'File note'});
 await act(async()=>read('Diff').props.onClick());
 assert.equal(root.root.findByProps({id:'output-comment'}).props.value,'Keep this diff draft');
 assert.equal(root.root.findByProps({id:'output-comment-line'}).props.value,'5');
 await act(async()=>button(root,'More review notes').props.onClick());
 await act(async()=>button(root,'Read more').props.onClick());
 assert.match(JSON.stringify(root.toJSON()),/Retained older note/);
 await act(async()=>root.root.findAllByProps({'data-action':'outputs.unlink'}).find(row=>row.props['aria-label'].includes('Diff')).props.onClick());
 await act(async()=>read('Diff').props.onClick());
 assert.equal(root.root.findByProps({id:'output-comment'}).props.value,'Keep this diff draft');
 await act(async()=>root.unmount());
});

test('a fresh explicitly reviewed snapshot may be created without resolving an earlier lost creation',async()=>{
 const session={id:'explicit-new-share'},state={client:{id:'browser',hostInstanceId:'host',historyScope:'account'}},calls=[];
 let previewNumber=0,root;
 const action=async(name,args)=>{
  calls.push({name,args:structuredClone(args)});
  if(name==='session.sharePreview'){const id='fresh-'+(++previewNumber);return {accepted:true,result:{id,text:'Reviewed text '+id,contentHash:id.repeat(8),nextOffset:null}}}
  if(name==='session.shareCreate'){
   if(args.id==='fresh-1')throw Error('Lost after synthetic acceptance');
   return {accepted:true,result:{id:args.id,title:'Fresh review',status:'shared'}};
  }
  return {accepted:true,result:{items:[],nextOffset:null}};
 };
 try{
  await act(async()=>{root=create(React.createElement(ConversationSharing,{session,state,act:action}))});
  await act(async()=>button(root,'Preview snapshot').props.onClick());
  await act(async()=>button(root,'Create share link').props.onClick());
  await act(async()=>root.unmount());
  await act(async()=>{root=create(React.createElement(ConversationSharing,{session,state,act:action}))});
  assert.equal(calls.filter(row=>row.name==='session.shareCreate').length,1,'remount never creates another share');
  await act(async()=>button(root,'Preview snapshot').props.onClick());
  assert.equal(button(root,'Create share link').props.disabled,false,'fresh explicit review is not globally blocked');
  assert.equal(calls.filter(row=>row.name==='session.shareCreate').length,1,'preview is not publication');
  await act(async()=>button(root,'Create share link').props.onClick());
  const creates=calls.filter(row=>row.name==='session.shareCreate');
  assert.deepEqual(creates.map(row=>row.args.id),['fresh-1','fresh-2']);
  assert.notEqual(creates[0].args.contentHash,creates[1].args.contentHash);
  assert.match(JSON.stringify(root.toJSON()),/fresh-1/,'new success does not settle the earlier possibly public link');
  assert.match(JSON.stringify(root.toJSON()),/fresh preview creates a separate snapshot/);
 }finally{if(root)await act(async()=>root.unmount())}
});

for(const changed of ['account','host'])for(const rejected of [false,true])test(`share ${changed} replacement isolates a late ${rejected?'rejection':'success'} with reused chat and snapshot IDs`,async()=>{
 const session={id:'same-chat-'+changed+'-'+rejected},first={client:{id:'browser',hostInstanceId:'host-a',historyScope:'account-a'}};
 const second={client:{...first.client,[changed==='account'?'historyScope':'hostInstanceId']:changed+'-b'}};
 let root,resolveFirst,rejectFirst,pendingFirst,resolveSecond,pendingSecond;
 const actionFor=(context)=>(name,args)=>{
  if(name==='session.sharePreview')return Promise.resolve({accepted:true,result:{id:'same-snapshot',text:'Context '+context,contentHash:context.repeat(64),nextOffset:null}});
  return new Promise((resolve,reject)=>{if(context==='a'){resolveFirst=resolve;rejectFirst=reject}else resolveSecond=resolve});
 };
 const props=state=>({session,state,act:actionFor(state===first?'a':'b')});
 try{
  await act(async()=>{root=create(React.createElement(ConversationSharing,props(first)))});
  await act(async()=>button(root,'Preview snapshot').props.onClick());
  await act(async()=>{pendingFirst=button(root,'Create share link').props.onClick()});
  await act(async()=>root.update(React.createElement(ConversationSharing,props(second))));
  assert.doesNotMatch(JSON.stringify(root.toJSON()),/same-snapshot|Context a|unconfirmed/,'foreign preview and pending identity are not carried');
  await act(async()=>button(root,'Preview snapshot').props.onClick());
  await act(async()=>{pendingSecond=button(root,'Create share link').props.onClick()});
  assert.match(JSON.stringify(root.toJSON()),/same-snapshot/);
  await act(async()=>{if(rejected)rejectFirst(Error('Foreign context error'));else resolveFirst({accepted:true,result:{id:'same-snapshot',title:'Foreign context',status:'shared'}});await pendingFirst});
  assert.match(JSON.stringify(root.toJSON()),/same-snapshot/,'old completion does not clear new context identity');
  assert.doesNotMatch(JSON.stringify(root.toJSON()),/Foreign context/);
  await act(async()=>{resolveSecond({accepted:true,result:{id:'same-snapshot',title:'Current context',status:'shared'}});await pendingSecond});
  assert.doesNotMatch(JSON.stringify(root.toJSON()),/unconfirmed/);
  await act(async()=>root.update(React.createElement(ConversationSharing,props(first))));
  assert.equal(JSON.stringify(root.toJSON()).includes('unconfirmed'),rejected,'returning reads only original context disposition');
 }finally{if(root)await act(async()=>root.unmount())}
});

for(const changed of ['session','account','host'])test(`output drafts and delayed reads are isolated when ${changed} changes`,async()=>{
 let root,resolveRead,pendingRead;const calls=[];
 const oldState={client:{id:'browser',hostInstanceId:'host-a',historyScope:'account-a'}};
 const newState={client:{...oldState.client,...(changed==='account'?{historyScope:'account-b'}:changed==='host'?{hostInstanceId:'host-b'}:{})}};
 const output={id:'same-output',title:'Same output',kind:'git_review',version:1,linked:true,origin:{source:'fixture'},text:'Old output',nextOffset:null,comments:[],nextCommentOffset:null};
 const action=async(name,args)=>{
  calls.push({name,args:structuredClone(args)});
  if(name==='outputs.list')return {accepted:true,result:{items:[output],nextOffset:null}};
  return {accepted:true,result:output};
 };
 const props=(state,late=false)=>({session:{id:state===newState&&changed==='session'?'new-session':'old-session'},state,act:late?(name,args)=>name==='outputs.read'?new Promise(resolve=>resolveRead=resolve):action(name,args):action});
 try{
  await act(async()=>{root=create(React.createElement(OutputSettings,props(oldState)))});
  await act(async()=>button(root,'Inspect outputs').props.onClick());
  const read=()=>root.root.findAllByProps({'data-action':'outputs.read'})[0];
  await act(async()=>read().props.onClick());
  await act(async()=>root.root.findByProps({id:'output-comment'}).props.onChange({target:{value:'Private prior review draft'}}));
  await act(async()=>root.root.findByProps({id:'output-comment-line'}).props.onChange({target:{value:'9'}}));
  await act(async()=>root.update(React.createElement(OutputSettings,props(oldState,true))));
  await act(async()=>{pendingRead=read().props.onClick()});
  await act(async()=>root.update(React.createElement(OutputSettings,props(newState))));
  assert.equal(root.root.findAllByProps({'aria-label':'Saved output detail'}).length,0,'old detail is not displayed in new context');
  await act(async()=>button(root,'Inspect outputs').props.onClick());
  await act(async()=>read().props.onClick());
  assert.equal(root.root.findByProps({id:'output-comment'}).props.value,'');
  assert.equal(root.root.findByProps({id:'output-comment-line'}).props.value,'');
  await act(async()=>{resolveRead({accepted:true,result:{...output,text:'Foreign late output'}});await pendingRead});
  assert.doesNotMatch(JSON.stringify(root.toJSON()),/Private prior review draft|Foreign late output/);
  assert.ok(calls.filter(row=>row.name==='outputs.read').every(row=>row.args.sessionId===props(row.args.sessionId==='new-session'?newState:oldState).session.id));
 }finally{if(root)await act(async()=>root.unmount())}
});

test('authentication expiry fences both review surfaces before replacement state arrives',async()=>{
 const oldFetch=globalThis.fetch,session={id:'auth-expiry-chat'},state={client:{id:'auth-client',historyScope:'auth-account',hostInstanceId:'auth-host'}};
 let sharing,outputs,resolveShare,resolveOutput,shareWork,outputWork,callCount=0;
 const sharingAction=async name=>{
  callCount++;
  if(name==='session.sharePreview')return {accepted:true,result:{id:'auth-snapshot',text:'Private source text',contentHash:'a'.repeat(64),nextOffset:null}};
  return new Promise(resolve=>resolveShare=resolve);
 };
 const outputAction=async name=>{
  callCount++;
  if(name==='outputs.list')return {accepted:true,result:{items:[{id:'auth-output',title:'Private output',version:1,kind:'file',linked:true}],nextOffset:null}};
  return new Promise(resolve=>resolveOutput=resolve);
 };
 try{
  await act(async()=>{sharing=create(React.createElement(ConversationSharing,{session,state,act:sharingAction}));outputs=create(React.createElement(OutputSettings,{session,state,act:outputAction}))});
  await act(async()=>button(sharing,'Preview snapshot').props.onClick());
  await act(async()=>{shareWork=button(sharing,'Create share link').props.onClick()});
  await act(async()=>button(outputs,'Inspect outputs').props.onClick());
  await act(async()=>{outputWork=outputs.root.findByProps({'data-action':'outputs.read'}).props.onClick()});
  globalThis.fetch=async()=>new Response('{"error":"Authentication expired"}',{status:401});
  await act(async()=>{await assert.rejects(clientRequest('/review-auth-expiry'))});
  assert.match(JSON.stringify(sharing.toJSON()),/Reconnecting before snapshot sharing/);
  assert.match(JSON.stringify(outputs.toJSON()),/Reconnecting before saved outputs/);
  await act(async()=>{
   resolveShare({accepted:true,result:{id:'auth-snapshot',status:'shared',title:'Old account acknowledgement'}});
   resolveOutput({accepted:true,result:{id:'auth-output',origin:{source:'old account'},text:'Old private result'}});
   await Promise.all([shareWork,outputWork]);
  });
  assert.doesNotMatch(JSON.stringify(sharing.toJSON()),/Old account acknowledgement|Private source text/);
  assert.doesNotMatch(JSON.stringify(outputs.toJSON()),/Old private result|Private output/);
  const before=callCount,newState={client:{...state.client,historyScope:'replacement-account'}};
  await act(async()=>{sharing.update(React.createElement(ConversationSharing,{session,state:newState,act:sharingAction}));outputs.update(React.createElement(OutputSettings,{session,state:newState,act:outputAction}))});
  assert.match(JSON.stringify(sharing.toJSON()),/Reconnecting/,'new client object is not an authenticated baseline');
  await act(async()=>sharing.unmount());
  await act(async()=>{sharing=create(React.createElement(ConversationSharing,{session,state:newState,act:sharingAction}))});
  assert.match(JSON.stringify(sharing.toJSON()),/Reconnecting/,'remount does not bypass authentication');
  const generation=authenticationBoundary().generation;
  globalThis.fetch=async()=>new Response('{}',{headers:{'X-Amplifier-History-Scope':'replacement-account'}});
  await clientRequest('/review-authenticated');
  assert.equal(confirmAuthenticationBaseline(newState.client,generation-1),false,'old transport cannot release the boundary');
  await act(async()=>assert.equal(confirmAuthenticationBaseline(newState.client,generation),true));
  assert.ok(button(sharing,'Preview snapshot'));assert.ok(button(outputs,'Inspect outputs'));
  assert.equal(callCount,before,'new context does not replay or automatically read');
 }finally{globalThis.fetch=oldFetch;if(sharing)await act(async()=>sharing.unmount());if(outputs)await act(async()=>outputs.unmount())}
});

test('a delayed output-note acknowledgement cannot clear or refresh the replacement caller draft',async()=>{
 const first={client:{id:'browser',hostInstanceId:'host-a',historyScope:'account-a'}},second={client:{...first.client,historyScope:'account-b'}};
 const session={id:'shared-chat-id'},calls=[];let root,resolveComment,pending;
 const output={id:'same-note-target',title:'Target',kind:'file',version:1,linked:true,origin:{source:'fixture'},text:'Text',nextOffset:null};
 const forContext=context=>async(name,args)=>{
  calls.push({context,name,args});
  if(name==='outputs.list')return {accepted:true,result:{items:[output],nextOffset:null}};
  if(name==='outputs.comment')return new Promise(resolve=>resolveComment=resolve);
  return {accepted:true,result:output};
 };
 const oldFetch=globalThis.fetch;
 try{
  globalThis.fetch=async()=>new Response('{}',{headers:{'X-Amplifier-History-Scope':first.client.historyScope}});
  await clientRequest('/review-note-authentication');
  confirmAuthenticationBaseline(first.client,authenticationBoundary().generation);
  await act(async()=>{root=create(React.createElement(OutputSettings,{session,state:first,act:forContext('old')}))});
  await act(async()=>button(root,'Inspect outputs').props.onClick());
  await act(async()=>root.root.findByProps({'data-action':'outputs.read'}).props.onClick());
  await act(async()=>root.root.findByProps({id:'output-comment'}).props.onChange({target:{value:'Submitted old note'}}));
  await act(async()=>{pending=root.root.findByProps({'data-action':'outputs.comment'}).parent.props.onSubmit({preventDefault(){}})});
  await act(async()=>root.update(React.createElement(OutputSettings,{session,state:second,act:forContext('new')})));
  globalThis.fetch=async()=>new Response('{}',{headers:{'X-Amplifier-History-Scope':second.client.historyScope}});
  await act(async()=>{await clientRequest('/review-note-new-authentication');confirmAuthenticationBaseline(second.client,authenticationBoundary().generation)});
  await act(async()=>button(root,'Inspect outputs').props.onClick());
  await act(async()=>root.root.findByProps({'data-action':'outputs.read'}).props.onClick());
  await act(async()=>root.root.findByProps({id:'output-comment'}).props.onChange({target:{value:'New account draft'}}));
  const before=calls.length;
  await act(async()=>{resolveComment({accepted:true,result:{id:'stored-old-note'}});await pending});
  assert.equal(root.root.findByProps({id:'output-comment'}).props.value,'New account draft');
  assert.equal(calls.length,before,'old completion starts no list/read under either caller');
  assert.doesNotMatch(JSON.stringify(root.toJSON()),/Review note saved locally/);
 }finally{globalThis.fetch=oldFetch;if(root)await act(async()=>root.unmount())}
});

test('late same-snapshot acknowledgement cannot settle a replacement pending request',async()=>{
 const session={id:'same-source-overlap'},resolvers=[];let root,first,second;
 const action=async(name,args)=>{
  if(name==='session.sharePreview')return {accepted:true,result:{id:'reused-id',text:'Review',contentHash:'a'.repeat(64),nextOffset:null}};
  return new Promise(resolve=>resolvers.push(resolve));
 };
 try{
  await act(async()=>{root=create(React.createElement(ConversationSharing,{session,act:action}))});
  await act(async()=>button(root,'Preview snapshot').props.onClick());
  await act(async()=>{first=button(root,'Create share link').props.onClick()});
  await act(async()=>root.unmount());
  await act(async()=>{root=create(React.createElement(ConversationSharing,{session,act:action}))});
  await act(async()=>button(root,'Preview snapshot').props.onClick());
  await act(async()=>{second=button(root,'Create share link').props.onClick()});
  await act(async()=>{resolvers[0]({accepted:true,result:{id:'reused-id',status:'shared'}});await first});
  assert.match(JSON.stringify(root.toJSON()),/unconfirmed/);
  await act(async()=>{resolvers[1]({accepted:true,result:{id:'reused-id',status:'shared'}});await second});
  assert.doesNotMatch(JSON.stringify(root.toJSON()),/unconfirmed/);
 }finally{if(root)await act(async()=>root.unmount())}
});

test('a list started before a replacement share request cannot reconcile that newer intent',async()=>{
 const session={id:'old-list-new-intent'};let first,second,resolveList,resolveNew,pendingList,pendingNew;
 const snapshot={id:'same-list-snapshot',text:'Review',contentHash:'a'.repeat(64),nextOffset:null};
 const oldAction=async name=>{
  if(name==='session.sharePreview')return {accepted:true,result:snapshot};
  if(name==='session.shareCreate')throw Error('Old request lost');
  return new Promise(resolve=>resolveList=resolve);
 };
 const newAction=async name=>name==='session.sharePreview'?{accepted:true,result:snapshot}:new Promise(resolve=>resolveNew=resolve);
 try{
  await act(async()=>{first=create(React.createElement(ConversationSharing,{session,act:oldAction}))});
  await act(async()=>button(first,'Preview snapshot').props.onClick());
  await act(async()=>button(first,'Create share link').props.onClick());
  await act(async()=>{pendingList=button(first,'Show shared snapshots').props.onClick()});
  await act(async()=>{second=create(React.createElement(ConversationSharing,{session,act:newAction}))});
  await act(async()=>button(second,'Preview snapshot').props.onClick());
  await act(async()=>{pendingNew=button(second,'Create share link').props.onClick()});
  await act(async()=>{resolveList({accepted:true,result:{items:[{id:snapshot.id,title:'Earlier accepted snapshot',status:'shared'}],nextOffset:null}});await pendingList});
  assert.match(JSON.stringify(second.toJSON()),/unconfirmed/);
  await act(async()=>{resolveNew({accepted:true,result:{id:snapshot.id,title:'Current result',status:'shared'}});await pendingNew});
  assert.doesNotMatch(JSON.stringify(second.toJSON()),/unconfirmed/);
 }finally{if(first)await act(async()=>first.unmount());if(second)await act(async()=>second.unmount())}
});

test('a definite local pre-POST share refusal removes only its own pending warning',async()=>{
 let root;const session={id:'local-refusal-only'},calls=[];
 const action=async(name,args,meta)=>{
  calls.push({name,meta});
  if(name==='session.sharePreview')return {accepted:true,result:{id:'never-posted',text:'Review',contentHash:'a'.repeat(64),nextOffset:null}};
  throw Object.assign(Error('The review account or host changed before submission. Nothing was sent.'),{accepted:false,beforePost:true});
 };
 try{
  await act(async()=>{root=create(React.createElement(ConversationSharing,{session,act:action}))});
  await act(async()=>button(root,'Preview snapshot').props.onClick());
  await act(async()=>button(root,'Create share link').props.onClick());
  assert.equal(calls.at(-1).meta.propagateError,true,'real act wrapper must preserve definite no-send evidence');
  assert.doesNotMatch(JSON.stringify(root.toJSON()),/share request is.*unconfirmed/);
  assert.match(JSON.stringify(root.toJSON()),/Nothing was sent/);
 }finally{if(root)await act(async()=>root.unmount())}
});

test('a definitely unsent repeat revocation preserves the earlier same-snapshot unknown',async()=>{
 let root,attempt=0;const session={id:'repeat-revoke-refusal'};
 const row={id:'repeated-revocation',title:'Saved snapshot',status:'shared',path:'/snapshot/repeated'};
 const action=async(name,args,meta)=>{
  if(name==='session.shareList')return {accepted:true,result:{items:[row],nextOffset:null}};
  assert.equal(meta.propagateError,true);
  if(++attempt===1)throw Error('First sent revocation acknowledgement lost');
  throw Object.assign(Error('Context changed before second submission. Nothing was sent.'),{accepted:false,beforePost:true});
 };
 const oldWindow=globalThis.window;globalThis.window={location:{origin:'http://127.0.0.1'}};
 try{
  await act(async()=>{root=create(React.createElement(ConversationSharing,{session,act:action}))});
  await act(async()=>button(root,'Show shared snapshots').props.onClick());
  await act(async()=>button(root,'Revoke link').props.onClick());
  assert.match(JSON.stringify(root.toJSON()),/unconfirmed/);
  await act(async()=>button(root,'Revoke link').props.onClick());
  assert.equal(attempt,2);
  assert.match(JSON.stringify(root.toJSON()),/unconfirmed/,'unsent repeat does not erase the earlier sent request');
  await act(async()=>root.unmount());
  await act(async()=>{root=create(React.createElement(ConversationSharing,{session,act:action}))});
  assert.match(JSON.stringify(root.toJSON()),/repeated-revocation/);
 }finally{globalThis.window=oldWindow;if(root)await act(async()=>root.unmount())}
});
