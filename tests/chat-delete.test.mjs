import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act as renderAct} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ChatDelete}=await server.ssrLoadModule('/src/chat-delete.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>server.close());
const preview=id=>({accepted:true,result:{id,title:'Managed notes',confirmationToken:'review-'+id,summary:{conversationCount:1,fileCount:2,attachmentCount:1,artifactCount:0,shareCount:1},description:'Saved history and files will be permanently deleted.',preserved:['Independent copies']}});

test('single-chat delete opens instantly without pre-scan, cancel never deletes, and duplicate clicks submit once',async()=>{
 const calls=[];let root,finish,cancelled=0;
 const act=async(name,args)=>{calls.push({name,args});return new Promise(resolve=>finish=resolve)};
 await renderAct(async()=>{root=create(React.createElement(ChatDelete,{id:'one',title:'Managed notes',managed:true,act,cancel:()=>cancelled++}))});
 assert.deepEqual(calls,[]);
 const text=JSON.stringify(root.toJSON());
 assert.match(text,/Managed notes/);assert.match(text,/saved files/);assert.match(text,/cannot be undone/);
 await renderAct(async()=>root.root.findByProps({'data-action':'view.update'}).props.onClick());
 assert.equal(cancelled,1);assert.equal(calls.length,0);
 const button=root.root.findByProps({'data-action':'session.delete'});
 await renderAct(async()=>{button.props.onClick();button.props.onClick()});
 assert.deepEqual(calls,[{name:'session.delete',args:{id:'one'}}]);
 assert.equal(root.root.findByProps({'data-action':'session.delete'}).props.disabled,true);
 await renderAct(async()=>finish({accepted:true,result:{id:'one',deleted:true}}));
 assert.equal(cancelled,2);
 await renderAct(async()=>root.unmount());
});

test('workspace chat delete reassures that workspace files are untouched and keeps modal open on refusal',async()=>{
 let closed=false,root;const calls=[];
 const act=async(name,args)=>{calls.push({name,args});throw Error('Chat is now working. Stop it first.')};
 await renderAct(async()=>{root=create(React.createElement(ChatDelete,{id:'ws-1',title:'Project chat',managed:false,act,cancel:()=>closed=true}))});
 const before=JSON.stringify(root.toJSON());
 assert.match(before,/workspace files won’t be touched/i);
 await renderAct(async()=>root.root.findByProps({'data-action':'session.delete'}).props.onClick());
 assert.equal(closed,false);
 assert.match(JSON.stringify(root.toJSON()),/Chat is now working/);
 assert.equal(root.root.findAllByProps({'data-action':'session.delete'}).length,1);
 assert.deepEqual(calls,[{name:'session.delete',args:{id:'ws-1'}}]);
 await renderAct(async()=>root.unmount());
});

test('detailed review mode requires reviewed scope, handles failure, and ignores late responses for another chat',async()=>{
 let root,complete;const calls=[];
 const act=async(name,args)=>{calls.push({name,args});return args.id==='one'?new Promise(resolve=>complete=resolve):preview(args.id)};
 const render=id=>React.createElement(ChatDelete,{id,detailedReview:true,act,cancel:()=>{}});
 await renderAct(async()=>{root=create(render('one'))});
 await renderAct(async()=>root.update(render('two')));
 await renderAct(async()=>complete(preview('one')));
 await renderAct(async()=>root.root.findByProps({'data-action':'session.delete'}).props.onClick());
 assert.deepEqual(calls.at(-1),{name:'session.delete',args:{id:'two',confirmationToken:'review-two'}});
 await renderAct(async()=>root.unmount());
});

test('detailed review refusal never offers a delete button',async()=>{
 let root;await renderAct(async()=>{root=create(React.createElement(ChatDelete,{id:'busy',detailedReview:true,act:async()=>{throw Error('Finish active work before deleting.')},cancel:()=>{}}))});
 assert.match(JSON.stringify(root.toJSON()),/Finish active work before deleting/);
 assert.equal(root.root.findAllByProps({'data-action':'session.delete'}).length,0);
 await renderAct(async()=>root.unmount());
});

test('review distinguishes same titles by authoritative workspace, activity and scoped identity',async()=>{
 let root;const calls=[];
 const act=async(name,args)=>{calls.push({name,args});return {...preview(args.nativeId),result:{...preview(args.nativeId).result,reviewIdentity:{scope:'session',workspace:'/projects/one',sessionId:args.nativeId,lastActivityAt:1791979200}}}};
 try{
  await renderAct(async()=>{root=create(React.createElement(ChatDelete,{id:'history-one',historySelection:{project:'projects-one',nativeId:'one'},act,cancel:()=>{}}))});
  const rendered=JSON.stringify(root.toJSON());assert.match(rendered,/\/projects\/one/);assert.match(rendered,/Session link/);
  assert.equal(root.root.findByType('code').children.join(''),'amplifier://sessions/local/one');assert.equal(root.root.findByType('time').props.dateTime,'2026-10-14T12:00:00.000Z');
  assert.deepEqual(calls,[{name:'storage.historyDeletePreview',args:{project:'projects-one',nativeId:'one'}}]);
 }finally{if(root)await renderAct(async()=>root.unmount())}
});

test('successful delete closes modal via unguarded cancel while user dismiss stays blocked in-flight',async()=>{
 let root,finish,busy=false,closed=0,userBlocked=0;
 const userDismiss=()=>{if(busy){userBlocked++;return}closed++};
 const act=async()=>new Promise(resolve=>finish=resolve);
 await renderAct(async()=>{root=create(React.createElement(ChatDelete,{
  id:'non-selected',title:'Other chat',managed:false,act,
  onBusyChange:value=>{busy=value},
  cancel:()=>{closed++},
 }))});
 await renderAct(async()=>{root.root.findByProps({'data-action':'session.delete'}).props.onClick()});
 assert.equal(busy,true);
 userDismiss();
 assert.equal(userBlocked,1);assert.equal(closed,0);
 await renderAct(async()=>finish({accepted:true,result:{id:'non-selected',deleted:true}}));
 assert.equal(closed,1,'accepted completion must always dismiss the modal');
 assert.equal(busy,false);
 await renderAct(async()=>root.unmount());
});
