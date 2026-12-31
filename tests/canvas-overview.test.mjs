import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createPendingView} from '../src/pending-view.js';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
const source=await readFile(new URL('../src/canvas-library.jsx',import.meta.url),'utf8');
const oldId=resolve('src/canvas-library-focus-negative.jsx');
const oldRemoveId=resolve('src/canvas-library-remove-negative.jsx');
const originGate='if(!fromDialog||dialogGeneration.current!==generation||!openRef.current)return;';
const intentGate='focusIntent.current!==intent||latest.selectedSessionId';
const movedGate='if(focusMovedElsewhere(row.id))return;';
assert.ok(source.includes(originGate)&&source.includes(intentGate)&&source.includes(movedGate),'Negative control must mutate the actual guards');
const removeGate='if(!ownsInteraction())return;';
assert.equal(source.split(removeGate).length-1,2,'Remove negative must disable both actual settlement and frame guards');
const vite=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]},
 plugins:[{name:'canvas-focus-negative-control',resolveId(id){if(id===oldId||id===oldRemoveId)return id},
  load(id){if(id===oldRemoveId)return source.replaceAll(removeGate,'');if(id!==oldId)return;return source
   .replace(originGate,'')
   .replace(movedGate,'')
   .replace(intentGate,'latest.selectedSessionId')}}]});
test.after(()=>vite.close());
const {overviewSectionOpen,overviewSectionPatch,CanvasOverviewSection}=await vite.ssrLoadModule('/src/canvas-overview-state.jsx');
const {ChatOverview}=await vite.ssrLoadModule('/src/work-overview.jsx');
const {CanvasTabs,SavedArtifacts,closeCanvasDialog}=await vite.ssrLoadModule('/src/canvas-library.jsx');
const state={selectedSessionId:'chat-a',selectedWorkspaceId:'workspace-a',view:{canvasDraft:{filter:'retained'}},canvas:{open:true,placeholder:true},canvasArtifacts:[],sessions:[{id:'chat-a',status:'idle',agentSummary:{primary:{id:'amplifier-work',name:'Amplifier (Work)',subagents:[{id:'explorer',name:'Explorer',runs:2}]}},messages:[{attachments:[{id:'source',name:'Source.txt'}]}],workers:[{id:'worker',status:'completed',name:'Source check'}]}],workspaces:[{id:'workspace-a',name:'Ideas',path:'/example/ideas',available:true}],recentNavigation:{items:[],total:0}};
test('section choices preserve the draft shape, sibling choices and search',()=>{
 assert.equal(overviewSectionOpen(state.view.canvasDraft,'outputs'),true);
 assert.equal(overviewSectionOpen(state.view.canvasDraft,'publishing',false),false);
 const draft={...state.view.canvasDraft,sections:{sources:false}};
 const patch=overviewSectionPatch(draft,'outputs',false);
 assert.deepEqual(patch,{...draft,sections:{sources:false,outputs:false}});
 assert.equal(overviewSectionOpen(patch,'outputs'),false);
 assert.equal(overviewSectionOpen({},'outputs'),true,'another chat does not inherit choices');
});
test('native disclosure retains heading/status while content is collapsed',()=>{
 const html=renderToStaticMarkup(React.createElement(CanvasOverviewSection,{draft:{sections:{agents:false}},id:'agents',title:'Agents',summary:'1 needs attention',onChange:()=>{}},'Observation detail'));
 assert.match(html,/<details[^>]+data-overview-section="agents"/);
 assert.doesNotMatch(html,/<details[^>]+open=""/);
 assert.match(html,/<summary[^>]*>.*Agents.*1 needs attention/s);
 assert.match(html,/Observation detail/);
});
test('flat hairline overview includes header, participants, outputs (without Open file/website), context and activity',()=>{
 const html=renderToStaticMarkup(React.createElement(ChatOverview,{state,act:()=>{},changeDraft:()=>{}}));
 for(const id of ['header','participants','outputs','context','activity'])assert.match(html,new RegExp('data-overview-section="'+id+'"'));
 assert.match(html,/amplifier:\/\/sessions\/local\/chat-a/);
 assert.match(html,/Amplifier \(Work\)/);assert.match(html,/Explorer/);
 assert.match(html,/Source\.txt/);assert.match(html,/Context inspector/);assert.match(html,/Usage, budget/);assert.match(html,/Chat coordination review/);
 assert.doesNotMatch(html,/>Open file<|>Open website</,'Open file/website live in header Plus dropdown, not inside Outputs');
 assert.doesNotMatch(html,/role="region"/,'outer shell owns the single overview scroll region');
});
test('one pinned overview and explicit document list affordance even without open tabs',()=>{
 const html=renderToStaticMarkup(React.createElement(CanvasTabs,{state,act:()=>{},overview:true,onOverview:()=>{}}));
 assert.equal((html.match(/aria-label="Chat overview"/g)||[]).length,1);
 assert.match(html,/aria-label="Open documents, 0 open"/);
 assert.match(html,/a-canvas-document-tabs/);
 assert.doesNotMatch(html,/Back to chat|Open views and view actions/);
});
test('accepted document selection closes native modality before scheduling tab focus',()=>{
 const previous=globalThis.requestAnimationFrame,frames=[],events=[];
 globalThis.requestAnimationFrame=callback=>{events.push('schedule');frames.push(callback);return frames.length};
 try{
  const dialog={open:true,close(){events.push('close');this.open=false}};
  closeCanvasDialog(dialog,()=>{assert.equal(dialog.open,false,'Focus must not target the modal-inert background');events.push('focus')});
  assert.deepEqual(events,['close','schedule']);
  frames.shift()();
  assert.deepEqual(events,['close','schedule','focus']);
  // Deliberate old sequence: focus runs before the passive native close.
  dialog.open=true;
  const oldPath=()=>{globalThis.requestAnimationFrame(()=>assert.equal(dialog.open,false,'modal-inert'));};
  oldPath();assert.throws(()=>frames.shift()(),/modal-inert/);
 }finally{if(previous===undefined)delete globalThis.requestAnimationFrame;else globalThis.requestAnimationFrame=previous}
});

// Real CanvasTabs handlers/hooks with mocked host nodes and deterministic receipt
// and frame delivery. This does not substitute for the real browser focus oracle.
async function controlledTabs(Component,run,{compact=false}={}){
 const keys=['window','document','requestAnimationFrame','ResizeObserver','IS_REACT_ACT_ENVIRONMENT'];
 const previous=Object.fromEntries(keys.map(key=>[key,globalThis[key]]));
 const listeners=new Map(),stripListeners=new Map(),frames=[],calls=[],events=[];
 let narrow=compact;
 const emit=(type,event={composedPath:()=>[]})=>{for(const fn of [...(listeners.get(type)||[])])fn(event)};
 let focused=null,root,pending,model={...state,canvas:{open:true,id:'a',selectedVersion:2},canvasArtifacts:['a','b'].map(id=>({id,title:'Document '+id,kind:'markdown',tabOpen:true,sessionId:'chat-a',workspaceId:'workspace-a'}))};
 const nodes=new Map();
 const node=id=>{if(!nodes.has(id))nodes.set(id,{dataset:id==='overview'?{}:{artifactId:id},focus(){focused=this;events.push('focus:'+id)},closest:selector=>['.a-canvas-document-entry','[role=tab]'].includes(selector)?node(id):null,getClientRects:()=>[{}],getBoundingClientRect(){return {left:0,right:100}}});return nodes.get(id)};
 const tabNodes=()=>['overview',...model.canvasArtifacts.filter(row=>row.tabOpen).map(row=>row.id)].map(node);
 const strip={scrollLeft:0,clientWidth:300,scrollWidth:900,querySelectorAll:()=>tabNodes().slice(1),getBoundingClientRect:()=>({left:0,right:300}),addEventListener(name,fn){stripListeners.set(name,fn)},removeEventListener(name){stripListeners.delete(name)}};
 const tabs={querySelectorAll:tabNodes,querySelector:selector=>selector==='[aria-selected=true]'?node(model.canvas.id||'overview'):selector.includes(':focus')&&tabNodes().includes(focused)?focused:null};
 const search={focus(){focused=this;events.push('focus:search')}};
 const panel={querySelector:()=>search,getBoundingClientRect:()=>({width:320,height:240}),contains:()=>false};
 const trigger={focus(){focused=this;events.push('focus:trigger')},getClientRects:()=>[{}],getBoundingClientRect:()=>({left:0,top:40,bottom:70,right:120}),closest:()=>null};
 const anchor={querySelector:()=>trigger,closest:()=>null,contains:()=>false};
 const dialog={get open(){return root?root.root.findAllByProps({role:'dialog','aria-label':'Documents in this chat'}).length>0:false}};
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 globalThis.window={innerWidth:1200,innerHeight:800,addEventListener(){},removeEventListener(){}};
 // A browser drops focus to the body when the picker that held it is removed.
 globalThis.document={get activeElement(){return focused===search&&!dialog.open?null:focused},getElementById:()=>null,body:{querySelector:()=>null},addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn)},removeEventListener(type,fn){listeners.get(type)?.delete(fn)}};
 globalThis.requestAnimationFrame=fn=>{frames.push(fn);return frames.length};
 globalThis.ResizeObserver=class{observe(){}disconnect(){}};
 const dispatch=(action,args)=>{calls.push({action,args});return new Promise((resolve,reject)=>{pending={resolve,reject,args,action}})};
 const render=()=>React.createElement(Component,{state:model,dispatch,compact:narrow});
 const findTab=id=>root.root.findAllByType('button').find(n=>id==='overview'?n.props['aria-label']==='Chat overview':n.props['data-artifact-id']===id);
 const key=async(value)=>{emit('keydown',{key:value,composedPath:()=>[]});await act(async()=>root.root.findByProps({className:'a-canvas-navigation'}).props.onKeyDown({key:value,target:focused,preventDefault(){}}))};
 const openList=async()=>{if(!dialog.open)await act(async()=>root.root.findByProps({'aria-haspopup':'dialog'}).props.onClick())};
 const choose=async(id,modal=false)=>{
  if(modal){await openList();emit('pointerdown',{composedPath:()=>[panel]});
   focused=search; // a browser keeps focus inside the picker while a row is chosen
   await act(async()=>{root.root.findAllByType('li').find(n=>n.findAllByType('strong')[0].children.join('')==='Document '+id).findAllByType('button')[0].props.onClick()});
  }else{node(id).focus();emit('keydown',{key:'Enter',composedPath:()=>[]});await act(async()=>{findTab(id).props.onClick()})}
 };
 const remove=async(id,modal=false)=>{
  if(modal){await openList();emit('pointerdown',{composedPath:()=>[panel]});await act(async()=>{root.root.findByProps({role:'dialog','aria-label':'Documents in this chat'}).findByProps({'aria-label':'Close tab Document '+id}).props.onClick()})}
  else{node(id).focus();await key('Delete')}
 };
 const settle=async(receipt={accepted:true})=>{await act(async()=>{
  if(receipt.accepted){
   if(pending.action==='canvas.tabClose'){const rows=model.canvasArtifacts.map(row=>row.id===pending.args.id?{...row,tabOpen:false}:row);model={...model,canvasArtifacts:rows,canvas:{...model.canvas,id:model.canvas.id===pending.args.id?rows.filter(row=>row.tabOpen).at(-1)?.id:model.canvas.id}}}
   else model={...model,canvas:{...model.canvas,id:pending.args.id}};
   root.update(render())
  }pending.resolve(receipt)
 })};
 const flush=async()=>{await act(async()=>{while(frames.length)frames.shift()()})};
 // act() holds the close render until it exits, so this frame runs while the picker is still open.
 // focused=null stands for the search field the browser drops with the picker.
 const frameBeforeClose=async()=>{await act(async()=>{
  model={...model,canvas:{...model.canvas,id:pending.args.id}};pending.resolve({accepted:true});
  for(let turn=0;turn<5&&!frames.length;turn++)await Promise.resolve();
  assert.ok(frames.length,'the focus frame is queued');assert.equal(dialog.open,true,'the close has not rendered');
  focused=null;while(frames.length)frames.shift()();
  root.update(render());
 })};
 try{
  await act(async()=>{root=create(render(),{createNodeMock:element=>element.props.role==='dialog'?panel:element.props.type==='search'?search:element.props.className==='a-canvas-docs-anchor'?anchor:element.props.className==='a-canvas-document-tabs'?strip:element.props.className==='a-canvas-navigation'?tabs:element.props['aria-haspopup']==='dialog'?trigger:null})});
  await run({choose,remove,openList,key,settle,flush,frameBeforeClose,calls,events,dialog,node,findTab,
   // Receipt accepted before the selected document has rendered.
   async acknowledge(){await act(async()=>pending.resolve({accepted:true}))},
   // The removed picker leaves focus on the body; the mock has to say so.
   blur(){focused=null},
   async widen(){await act(async()=>{narrow=false;root.update(render())})},
   async show(id){await act(async()=>{model={...model,canvas:{...model.canvas,id}};root.update(render())})},
   async closeElsewhere(id){await act(async()=>{model={...model,canvasArtifacts:model.canvasArtifacts.map(row=>row.id===id?{...row,tabOpen:false}:row)};root.update(render())})},
   closeButton:id=>root.root.findByProps({className:'a-canvas-document-tabs'}).findByProps({'aria-label':'Close tab Document '+id}),
   async clickClose(id){emit('pointerdown',{composedPath:()=>[]});await act(async()=>{root.root.findByProps({className:'a-canvas-document-tabs'}).findByProps({'aria-label':'Close tab Document '+id}).props.onClick()})},
   get focused(){return focused},get errors(){return root.root.findAllByProps({role:'alert'}).map(n=>n.children.join(''))},newKey(){emit('keydown',{key:'a',composedPath:()=>[]})},supersede(){emit('pointerdown',{composedPath:()=>[]});trigger.focus()},
   async reject(){await act(async()=>pending.reject(Error('Close failed')))},
   async scope(sessionId,workspaceId=model.selectedWorkspaceId){await act(async()=>{model={...model,selectedSessionId:sessionId,selectedWorkspaceId:workspaceId};root.update(render())})},
   async hide(){await act(async()=>{model={...model,canvas:{...model.canvas,open:false}};root.update(render())})},
   async cancel(){await act(async()=>root.root.findByProps({role:'dialog','aria-label':'Documents in this chat'}).props.onKeyDown({key:'Escape',preventDefault(){},stopPropagation(){}}))},
   get root(){return root},get trigger(){return trigger},get strip(){return strip},
   async wheel(patch={}){let prevented=false;await act(async()=>stripListeners.get('wheel')({...{deltaX:0,deltaY:60,deltaMode:0,ctrlKey:false,metaKey:false},...patch,preventDefault(){prevented=true}}));return prevented},
   async scrollRight(){await act(async()=>root.root.findByProps({'aria-label':'Scroll document tabs right'}).props.onClick())},
   async closeCurrent(){emit('pointerdown',{composedPath:()=>[]});await act(async()=>{root.root.findByProps({className:'a-icon a-canvas-close-current'}).props.onClick()})}
  });
 }finally{if(root)await act(async()=>root.unmount());for(const key of keys)if(previous[key]===undefined)delete globalThis[key];else globalThis[key]=previous[key]}
}
test('mouse arrows and strip wheel scroll overflow without selecting; zoom and trackpad remain native',()=>controlledTabs(CanvasTabs,async h=>{
 const before=h.strip.scrollLeft;await h.scrollRight();assert.ok(h.strip.scrollLeft>before);assert.deepEqual(h.calls,[]);
 h.strip.scrollLeft=0;assert.equal(await h.wheel(),true);assert.equal(h.strip.scrollLeft,60);
 assert.equal(await h.wheel({ctrlKey:true}),false);assert.equal(await h.wheel({metaKey:true}),false);
 assert.equal(await h.wheel({deltaX:90}),false);assert.equal(h.strip.scrollLeft,60);
 h.strip.scrollLeft=600;assert.equal(await h.wheel(),false,'at boundary normal content wheel is not consumed');
 assert.deepEqual(h.calls,[]);
}));
test('Compact keeps hidden tab DOM but excludes it from keyboard navigation and restores stable picker focus',()=>controlledTabs(CanvasTabs,async h=>{
 const strip=h.root.root.findByProps({className:'a-canvas-document-tabs'});assert.equal(strip.props.hidden,true);
 assert.equal(h.root.root.findByProps({className:'a-canvas-navigation'}).props.role,'group');
 assert.equal(h.findTab('overview').props.tabIndex,0,'Overview is reachable even with a selected document');
 h.node('overview').focus();await h.key('ArrowRight');assert.equal(h.focused,h.node('overview'),'arrows cannot focus hidden tabs');
 await h.choose('a',true);await h.settle();await h.flush();assert.equal(h.focused,h.trigger);
 await h.closeCurrent();await h.settle();await h.flush();assert.equal(h.focused,h.trigger);
 await h.closeCurrent();await h.settle();await h.flush();assert.equal(h.focused,h.trigger,'last close has a stable focus destination');
 assert.equal(h.root.root.findAllByProps({className:'a-icon a-canvas-close-current'}).length,0);
},{compact:true}));
const retainsNewerHome=async Component=>controlledTabs(Component,async h=>{
 await h.choose('b');await h.key('Home');await h.settle();await h.flush();
 assert.equal(h.focused,h.node('overview'),'late acceptance must not steal newer Home focus');
 assert.equal(h.findTab('overview').props.tabIndex,0,'the focused tab remains the roving Tab stop');
 assert.equal(h.findTab('b').props['aria-selected'],true,'selection still commits without moving focus');
 assert.deepEqual(h.calls,[{action:'canvas.select',args:{id:'b'}}]);
});
test('actual direct CanvasTabs choose preserves newer Home across delayed receipt and frame',()=>retainsNewerHome(CanvasTabs));
test('actual choose negative control rejects the previous unconditional deferred-focus path',async()=>{
 const {CanvasTabs:OldTabs}=await vite.ssrLoadModule(oldId);
 await assert.rejects(()=>retainsNewerHome(OldTabs),/late acceptance must not steal newer Home focus/);
});
test('actual dropdown choose closes before focus and keeps an exact selected version',()=>controlledTabs(CanvasTabs,async h=>{
 await h.choose('a',true);await h.settle();assert.equal(h.dialog.open,false);await h.flush();
 assert.equal(h.focused,h.node('a'));
 assert.deepEqual(h.calls,[{action:'canvas.select',args:{id:'a',version:2}}]);
}));
test('actual modal choose never overrides a newer input or Escape',async()=>{
 await controlledTabs(CanvasTabs,async h=>{await h.choose('b',true);await h.settle();h.supersede();await h.flush();assert.equal(h.events.at(-1),'focus:trigger');assert.ok(!h.events.includes('focus:b'))});
 await controlledTabs(CanvasTabs,async h=>{await h.choose('b',true);h.newKey();await h.settle();await h.flush();assert.equal(h.dialog.open,false);assert.ok(!h.events.includes('focus:b'))});
 await controlledTabs(CanvasTabs,async h=>{await h.choose('b',true);await h.cancel();await h.settle();await h.flush();assert.equal(h.events.at(-1),'focus:trigger');assert.equal(h.dialog.open,false)});
 await controlledTabs(CanvasTabs,async h=>{await h.choose('b',true);await h.settle({accepted:false,error:'Unsaved input'});await h.flush();assert.equal(h.dialog.open,true);assert.ok(!h.events.includes('focus:b'))});
});
test('a focus frame that beats the picker close still reaches the chosen tab',()=>controlledTabs(CanvasTabs,async h=>{
 await h.openList();await h.flush();await h.choose('b',true);await h.frameBeforeClose();
 assert.equal(h.dialog.open,false);assert.equal(h.focused,h.node('b'));
}));
const chooseThenWiden=(between,check)=>controlledTabs(CanvasTabs,async h=>{
 await h.openList();await h.flush();await h.choose('b',true);h.blur();await h.settle();await h.flush();
 assert.equal(h.focused,h.trigger,'the picker stands in while the header is narrow');
 await between(h);await h.widen();await check(h);
},{compact:true});
test('a narrow header hands focus from the picker to the chosen tab once tabs appear',async()=>{
 const reached=h=>assert.equal(h.focused,h.node('b'));
 await chooseThenWiden(()=>{},reached);
 await chooseThenWiden(h=>h.closeElsewhere('a'),reached); // unrelated updates keep the wait
});
test('the waiting tab focus yields to newer input, moved focus and a newer document',async()=>{
 const stayed=h=>assert.ok(!h.events.includes('focus:b'),h.events.join());
 await chooseThenWiden(h=>h.newKey(),stayed);
 await chooseThenWiden(h=>h.supersede(),stayed);
 await chooseThenWiden(h=>h.node('overview').focus(),stayed);
 await chooseThenWiden(h=>h.show('a'),stayed);
});
test('the first focus frame yields to focus moved without input',async()=>{
 for(const compact of [false,true])await controlledTabs(CanvasTabs,async h=>{
  await h.openList();await h.flush();await h.choose('b',true);await h.settle();
  h.node('overview').focus(); // programmatic: no keydown or pointerdown
  await h.flush();assert.equal(h.focused,h.node('overview'),h.events.join());
  if(compact){h.blur();await h.widen();assert.ok(!h.events.includes('focus:b'),'no restoration is left waiting')}
 },{compact});
});
test('a newer document that replaces the choice before it renders cancels the focus move',async()=>{
 // After the first frame, while the tab is still waiting for a wider header.
 await controlledTabs(CanvasTabs,async h=>{
  await h.openList();await h.flush();await h.choose('b',true);await h.acknowledge();await h.flush();
  assert.equal(h.focused,h.trigger);
  await h.show('c');await h.widen();assert.ok(!h.events.includes('focus:b'),h.events.join());
 },{compact:true});
 // Before the first frame.
 for(const compact of [false,true])await controlledTabs(CanvasTabs,async h=>{
  await h.openList();await h.flush();await h.choose('b',true);await h.acknowledge();await h.show('c');await h.flush();
  if(compact)await h.widen();
  assert.ok(!h.events.includes('focus:b')&&!h.events.includes('focus:trigger'),h.events.join());
 },{compact});
});
const closeRetainsHome=Component=>controlledTabs(Component,async h=>{
 await h.remove('b');await h.key('Home');await h.settle();await h.flush();
 assert.equal(h.focused,h.node('overview'),'late close must not steal newer Home focus');
 assert.equal(h.findTab('overview').props.tabIndex,0);
 assert.equal(h.findTab('b'),undefined);assert.deepEqual(h.calls,[{action:'canvas.tabClose',args:{id:'b'}}]);
});
test('actual Delete preserves newer Home through held acceptance',()=>closeRetainsHome(CanvasTabs));
test('visible tab close shares the guarded operation and retains a focusable pending control',()=>controlledTabs(CanvasTabs,async h=>{
 await h.clickClose('b');
 assert.equal(h.closeButton('b').props['aria-disabled'],true);
 assert.notEqual(h.closeButton('b').props.disabled,true,'Pending must not discard keyboard focus');
 await h.clickClose('b');
 assert.deepEqual(h.calls,[{action:'canvas.tabClose',args:{id:'b'}}]);
 await h.settle({accepted:false,error:'Unsaved edit'});await h.flush();
 assert.ok(h.findTab('b'));assert.equal(h.closeButton('b').props['aria-disabled'],false);
}));
test('actual remove negative rejects unconditional late focus',async()=>{
 const {CanvasTabs:OldTabs}=await vite.ssrLoadModule(oldRemoveId);
 await assert.rejects(()=>closeRetainsHome(OldTabs),/late close must not steal newer Home focus/);
});
test('actual removal restores focus for the still-owned direct and modal close',async()=>{
 await controlledTabs(CanvasTabs,async h=>{await h.remove('b');await h.settle();await h.flush();assert.equal(h.focused,h.node('a'))});
 await controlledTabs(CanvasTabs,async h=>{await h.remove('a');await h.settle();await h.flush();assert.equal(h.focused,h.node('b'))});
 await controlledTabs(CanvasTabs,async h=>{await h.remove('b',true);await h.settle();await h.flush();assert.equal(h.dialog.open,true);assert.equal(h.events.at(-1),'focus:search')});
 await controlledTabs(CanvasTabs,async h=>{await h.remove('b');await h.settle();await h.flush();await h.remove('a');await h.settle();await h.flush();assert.equal(h.focused,h.node('overview'))});
});
test('actual removal respects newer input before receipt and before the frame',async()=>{
 for(const beforeReceipt of [true,false])for(const input of ['Home','ArrowLeft','pointer']){
  await controlledTabs(CanvasTabs,async h=>{
   await h.remove('b');if(!beforeReceipt)await h.settle();
   if(input==='pointer')h.supersede();else await h.key(input);
   const focus=h.focused;if(beforeReceipt)await h.settle();await h.flush();
   assert.equal(h.focused,focus,`${input} owns focus ${beforeReceipt?'before receipt':'before frame'}`);
  });
 }
});
test('actual removal cannot focus or show old errors in another scope or reopened dialog',async()=>{
 for(const outcome of ['accepted','refused','thrown'])for(const newer of ['chat','workspace','roundtrip','reopened','hidden','pointer']){
  await controlledTabs(CanvasTabs,async h=>{
   await h.remove('b',newer==='reopened');
   if(newer==='chat')await h.scope('chat-b');
   if(newer==='workspace')await h.scope('chat-a','workspace-b');
   if(newer==='roundtrip'){await h.scope('chat-b');await h.scope('chat-a')}
   if(newer==='reopened'){await h.cancel();await h.flush();await h.openList();await h.flush()}
   if(newer==='hidden')await h.hide();
   if(newer==='pointer')h.supersede();
   const focus=h.focused;
   if(outcome==='thrown')await h.reject();else await h.settle(outcome==='accepted'?{accepted:true}:{accepted:false,error:'Close refused'});
   await h.flush();assert.equal(h.focused,focus);assert.deepEqual(h.errors,[]);
   if(newer==='reopened')assert.equal(h.dialog.open,true);
  });
 }
});
test('actual current removal surfaces refusal and failure without dropping the tab',async()=>{
 for(const outcome of ['refused','thrown'])await controlledTabs(CanvasTabs,async h=>{
  await h.remove('b',true);if(outcome==='thrown')await h.reject();else await h.settle({accepted:false,error:'Close refused'});
  await h.flush();assert.equal(h.dialog.open,true);assert.ok(h.findTab('b'));assert.deepEqual(h.errors,[outcome==='thrown'?'Close failed':'Close refused']);
 });
});
test('duplicate file-backed documents disambiguate tabs, compact picker, dropdown and saved outputs',async()=>{
 const dupState={
  ...state,
  view:{canvasDraft:{}},
  canvas:{open:true,id:'web-readme',title:'README.md',path:'/example/ideas/packages/web/README.md',kind:'markdown'},
  canvasArtifacts:[
   {id:'docs-readme',title:'README.md',path:'/example/ideas/docs/README.md',kind:'markdown',tabOpen:true,sessionId:'chat-a',workspaceId:'workspace-a'},
   {id:'web-readme',title:'README.md',path:'/example/ideas/packages/web/README.md',kind:'markdown',tabOpen:true,sessionId:'chat-a',workspaceId:'workspace-a'},
   {id:'single-notes',title:'notes.md',path:'/example/ideas/notes/notes.md',kind:'markdown',tabOpen:true,sessionId:'chat-a',workspaceId:'workspace-a'},
  ]
 };
 const tabsHtml=renderToStaticMarkup(React.createElement(CanvasTabs,{state:dupState,act:()=>{},compact:false}));
 assert.match(tabsHtml,/aria-label="README\.md \(docs\)"[^>]*data-tooltip="docs\/README\.md"/);
 assert.match(tabsHtml,/aria-label="README\.md \(web\)"[^>]*data-tooltip="packages\/web\/README\.md"/);
 assert.match(tabsHtml,/aria-label="Close tab README\.md \(docs\)"/);
 assert.match(tabsHtml,/aria-label="Close tab README\.md \(web\)"/);
 assert.match(tabsHtml,/aria-label="notes\.md"[^>]*data-tooltip="notes\/notes\.md"/);
 assert.doesNotMatch(tabsHtml,/notes\.md \(notes\)/);

 const prevAct=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const textOf=n=>typeof n==='string'?n:Array.isArray(n)?n.map(textOf).join(''):n?.children?textOf(n.children):'';
 let root;
 try{
  await act(async()=>{root=create(React.createElement(CanvasTabs,{state:dupState,act:()=>{},compact:false}))});
  await act(async()=>{root.root.findByProps({'aria-haspopup':'dialog'}).props.onClick()});
  const dropdown=textOf(root.root.findByProps({role:'dialog','aria-label':'Documents in this chat'}));
  assert.match(dropdown,/docs\/README\.md/);
  assert.match(dropdown,/packages\/web\/README\.md/);
 }finally{if(root)await act(async()=>root.unmount());globalThis.IS_REACT_ACT_ENVIRONMENT=prevAct}

 const compactHtml=renderToStaticMarkup(React.createElement(CanvasTabs,{state:dupState,act:()=>{},compact:true}));
 assert.match(compactHtml,/aria-label="Open documents, 3 open, README\.md \(web\)"[^>]*data-tooltip="packages\/web\/README\.md"/);
 assert.match(compactHtml,/class="a-canvas-tab-qualifier">web</);
 assert.match(compactHtml,/aria-label="Close tab README\.md \(web\)"/);

 const savedHtml=renderToStaticMarkup(React.createElement(SavedArtifacts,{state:dupState,act:()=>{},compact:true}));
 assert.match(savedHtml,/class="a-canvas-document-path">docs\/README\.md</);
 assert.match(savedHtml,/class="a-canvas-document-path">packages\/web\/README\.md</);
 assert.match(savedHtml,/data-tooltip="packages\/web\/README\.md"/);
});
test('duplicate basenames with distinct long titles disambiguate tabs and compact picker while pathless controls stay clean',()=>{
 const longState={
  ...state,
  view:{canvasDraft:{}},
  canvas:{open:true,id:'draft-summary',title:'Quarterly Platform Architecture Summary (Working Draft)',path:'/example/ideas/drafts/summary.md',kind:'markdown'},
  canvasArtifacts:[
   {id:'draft-summary',title:'Quarterly Platform Architecture Summary (Working Draft)',path:'/example/ideas/drafts/summary.md',kind:'markdown',tabOpen:true,sessionId:'chat-a',workspaceId:'workspace-a'},
   {id:'archive-summary',title:'Quarterly Platform Architecture Summary (Archived Copy)',path:'/example/ideas/archive/summary.md',kind:'markdown',tabOpen:true,sessionId:'chat-a',workspaceId:'workspace-a'},
   {id:'notes-review',title:'Comprehensive Security and Architecture Review Notes for Production Release',path:'/example/ideas/notes/review.md',kind:'markdown',tabOpen:true,sessionId:'chat-a',workspaceId:'workspace-a'},
   {id:'scratchpad',title:'Scratchpad Notes Without Backing File',kind:'markdown',tabOpen:true,sessionId:'chat-a',workspaceId:'workspace-a'},
  ]
 };
 const tabsHtml=renderToStaticMarkup(React.createElement(CanvasTabs,{state:longState,act:()=>{},compact:false}));
 assert.match(tabsHtml,/aria-label="Quarterly Platform Architecture Summary \(Working Draft\) \(drafts\)"[^>]*data-tooltip="Quarterly Platform Architecture Summary \(Working Draft\) — drafts\/summary\.md"/);
 assert.match(tabsHtml,/aria-label="Quarterly Platform Architecture Summary \(Archived Copy\) \(archive\)"[^>]*data-tooltip="Quarterly Platform Architecture Summary \(Archived Copy\) — archive\/summary\.md"/);
 assert.match(tabsHtml,/class="a-canvas-tab-qualifier">drafts</);
 assert.match(tabsHtml,/class="a-canvas-tab-qualifier">archive</);
 assert.match(tabsHtml,/aria-label="Comprehensive Security and Architecture Review Notes for Production Release"[^>]*data-tooltip="Comprehensive Security and Architecture Review Notes for Production Release — notes\/review\.md"/);
 assert.match(tabsHtml,/aria-label="Scratchpad Notes Without Backing File"[^>]*data-tooltip="Scratchpad Notes Without Backing File"/);

 const compactHtml=renderToStaticMarkup(React.createElement(CanvasTabs,{state:longState,act:()=>{},compact:true}));
 assert.match(compactHtml,/aria-label="Open documents, 4 open, Quarterly Platform Architecture Summary \(Working Draft\) \(drafts\)"[^>]*data-tooltip="Quarterly Platform Architecture Summary \(Working Draft\) — drafts\/summary\.md"/);
 assert.match(compactHtml,/class="a-canvas-tab-qualifier">drafts</);
});

test('documents dropdown lists both open tabs and closed saved artifacts and filters across both',async()=>{
 const mixedState={
  ...state,
  view:{canvasDraft:{}},
  canvas:{open:true,id:'open-1',title:'Active triage',kind:'mcp-app'},
  canvasArtifacts:[
   {id:'closed-1',title:'Closed spec',kind:'markdown',tabOpen:false,sessionId:'chat-a',workspaceId:'workspace-a'},
   {id:'open-1',title:'Active triage',kind:'mcp-app',tabOpen:true,sessionId:'chat-a',workspaceId:'workspace-a'},
  ]
 };
 const prevAct=globalThis.IS_REACT_ACT_ENVIRONMENT;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const textOf=n=>typeof n==='string'?n:Array.isArray(n)?n.map(textOf).join(''):n?.children?textOf(n.children):'';
 let root;
 try{
  await act(async()=>{root=create(React.createElement(CanvasTabs,{state:mixedState,act:()=>{},compact:true}))});
  await act(async()=>{root.root.findByProps({'aria-haspopup':'dialog'}).props.onClick()});
  const dropdown=root.root.findByProps({role:'dialog','aria-label':'Documents in this chat'});
  assert.match(textOf(dropdown.findByProps({'data-section':'open'})),/Active triage.*MCP App/);
  assert.match(textOf(dropdown.findByProps({'data-section':'saved'})),/Closed spec.*Closed · Reopen/);
  assert.match(textOf(dropdown),/1 open · 2 saved outputs/);
 }finally{if(root)await act(async()=>root.unmount());globalThis.IS_REACT_ACT_ENVIRONMENT=prevAct}
 const savedHtml=renderToStaticMarkup(React.createElement(SavedArtifacts,{state:mixedState,act:()=>{},compact:true}));
 assert.match(savedHtml,/Active triage.*Open tab/s);
});

test('closing the last open tab when Canvas collapses closes the dropdown and focuses #canvas-toggle regardless of frame-vs-commit order',async()=>{
 for(const order of ['commit-then-frame','frame-then-commit','newer-input-wins']){
  const keys=['window','document','requestAnimationFrame','ResizeObserver','IS_REACT_ACT_ENVIRONMENT'];
  const previous=Object.fromEntries(keys.map(key=>[key,globalThis[key]]));
  const listeners=new Map(),frames=[],calls=[],events=[];
  const emit=(type,event={composedPath:()=>[]})=>{for(const fn of [...(listeners.get(type)||[])])fn(event)};
  let focused=null,root,pending;
  let model={...state,canvas:{open:true,id:'only',title:'Only doc',kind:'markdown'},canvasArtifacts:[{id:'only',title:'Only doc',kind:'markdown',tabOpen:true,sessionId:'chat-a',workspaceId:'workspace-a'}]};
  const toggle={id:'canvas-toggle',focus(){focused=this;events.push('focus:toggle')}};
  const other={id:'other',focus(){focused=this;events.push('focus:other')}};
  const panel={querySelector:()=>null,getBoundingClientRect:()=>({width:320,height:240}),contains:()=>false};
  const trigger={focus(){focused=this;events.push('focus:trigger')},getClientRects:()=>[{}],getBoundingClientRect:()=>({left:0,top:40,bottom:70,right:120}),closest:()=>null};
  const anchor={querySelector:()=>trigger,closest:()=>null,contains:()=>false};
  const isOpen=()=>root?root.root.findAllByProps({role:'dialog','aria-label':'Documents in this chat'}).length>0:false;
  globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  globalThis.window={innerWidth:1200,innerHeight:800,addEventListener(){},removeEventListener(){}};
  globalThis.document={get activeElement(){return focused},getElementById:()=>null,body:{querySelector:()=>null},querySelector:sel=>sel==='#canvas-toggle'?toggle:null,addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn)},removeEventListener(type,fn){listeners.get(type)?.delete(fn)}};
  globalThis.requestAnimationFrame=fn=>{frames.push(fn);return frames.length};
  globalThis.ResizeObserver=class{observe(){}disconnect(){}};
  const dispatch=(action,args)=>{calls.push({action,args});return new Promise(resolve=>{pending={resolve,action,args}})};
  const render=()=>React.createElement(CanvasTabs,{state:model,dispatch,compact:true});
  try{
   await act(async()=>{root=create(render(),{createNodeMock:el=>el.props.role==='dialog'?panel:el.props.className==='a-canvas-docs-anchor'?anchor:el.props['aria-haspopup']==='dialog'?trigger:null})});
   await act(async()=>{root.root.findByProps({'aria-haspopup':'dialog'}).props.onClick()});
   assert.equal(isOpen(),true);
   emit('pointerdown',{composedPath:()=>[panel]});
   await act(async()=>{root.root.findByProps({role:'dialog','aria-label':'Documents in this chat'}).findByProps({'aria-label':'Close tab Only doc'}).props.onClick()});
   assert.deepEqual(calls,[{action:'canvas.tabClose',args:{id:'only'}}]);
   if(order==='frame-then-commit'){
    await act(async()=>{pending.resolve({accepted:true})});
    await act(async()=>{while(frames.length)frames.shift()()});
    await act(async()=>{
     model={...model,canvas:{open:false,placeholder:true},canvasArtifacts:[{...model.canvasArtifacts[0],tabOpen:false}]};
     root.update(render());
    });
    assert.equal(isOpen(),false);
    assert.equal(focused,toggle,'frame-then-commit still focuses #canvas-toggle once collapsed state commits');
   }else if(order==='newer-input-wins'){
    await act(async()=>{pending.resolve({accepted:true})});
    emit('pointerdown',{composedPath:()=>[]});
    other.focus();
    await act(async()=>{
     model={...model,canvas:{open:false,placeholder:true},canvasArtifacts:[{...model.canvasArtifacts[0],tabOpen:false}]};
     root.update(render());
     while(frames.length)frames.shift()();
    });
    assert.equal(isOpen(),false);
    assert.equal(focused,other,'newer user input owns focus over late collapse');
   }else{
    await act(async()=>{
     model={...model,canvas:{open:false,placeholder:true},canvasArtifacts:[{...model.canvasArtifacts[0],tabOpen:false}]};
     root.update(render());
     pending.resolve({accepted:true});
    });
    assert.equal(isOpen(),false);
    await act(async()=>{while(frames.length)frames.shift()()});
    assert.equal(focused,toggle);
   }
  }finally{if(root)await act(async()=>root.unmount());for(const key of keys)if(previous[key]===undefined)delete globalThis[key];else globalThis[key]=previous[key]}
 }
});
