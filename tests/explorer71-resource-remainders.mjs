// Remaining ORIGINAL frozen C28/C30/W41/W50 consumer classes; controlled public
// App HTTP/native SSE peer only. Registration does not run a provider or real host.
import assert from 'node:assert/strict';
import {expect} from '@playwright/test';

const posts=h=>h.resourceReads.filter(r=>r.path==='/api/shell/resources'&&r.method==='POST');
const pause=p=>p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
const forbiddenWrite=event=>event.event==='action'&&['workspace.select','workspace.add','workspace.create','session.pin','session.archive','conversation.send','attention.read'].includes(event.action);
const viewState=h=>h.page.evaluate(()=>window.amplifier.getState());
const manualPublicRead=p=>p.waitForRequest(request=>request.method()==='POST'&&new URL(request.url()).pathname==='/api/shell/resources'&&request.postDataJSON()?.reason==='manual');
async function settleExactResponse(p,request,release){
 const observed=p.waitForResponse(response=>response.request()===request);
 release();const response=await observed;await response.finished();
 // A finite quiet checkpoint after this exact browser HTTP completion, not a
 // production polling mechanism or an unlimited no-poll guarantee.
 await p.waitForTimeout(250);await pause(p);return{status:response.status(),requestURL:request.url()};
}

export async function runExplorerResourceRemainders(h){
 for(const [id,surface,resource,label]of[
  ['C28-public-demand','chats','sidebarSearch','chat search'],
  ['W41-public-demand','workspaces','workspaceExplorer','workspaces'],
 ])await h.check(id,['nativeRetryPublicResourceDemand','singleFlightDisabledKeyboard','currentReadFailureAndRecovery','noMutationReplay'],async()=>{
  await h.start(surface);const p=h.page;
  const q=p.getByRole('searchbox',{name:surface==='chats'?'Search chats':'Filter workspaces',exact:true});await q.fill(surface==='chats'?'Report 001':'other');
  await expect.poll(()=>surface==='chats'?h.state.view.navRecentView?.navFilter:h.state.workspaceExplorer.filter).toBe(surface==='chats'?'Report 001':'other');
  h.pending(resource,'retry');const retry=p.getByRole('button',{name:'Retry '+label,exact:true});await expect(retry).toBeEnabled();
  h.holdReads(true);const before=posts(h).length,observedRead=manualPublicRead(p);await retry.focus();await p.keyboard.press('Enter');const browserRead=await observedRead;await expect.poll(()=>h.heldReads.length).toBe(1);await expect(retry).toBeDisabled();
  await p.keyboard.press('Space');await p.keyboard.press('Enter');await pause(p);assert.equal(posts(h).length,before+1);
  const request=posts(h).at(-1);assert.ok(request.body.resources.includes(resource));assert.deepEqual(request.body.scope,h.scope());assert.equal(request.body.reason,'manual');
  if(surface==='chats')assert.equal(request.view.navRecentView.navFilter,'Report 001');else assert.equal(request.view.navWorkspaceFilter,'other');
  const envelope=h.heldReads[0].adapted;assert.equal(envelope.hostInstanceId,h.identity.host);assert.equal(envelope.bootstrapKey,h.identity.bootstrap);assert.equal(envelope.demandId,request.body.demandId);
  await settleExactResponse(p,browserRead,()=>h.settleHeld(0,{error:'Literal current public resource unavailable'}));await expect(retry).toBeEnabled();await expect(p.getByRole('alert').filter({hasText:'Navigation resources could not be refreshed.'})).toBeVisible();
  // Explicit second human gesture after current failure; never an automatic replay.
  await retry.click();await expect.poll(()=>h.heldReads.length).toBe(1);assert.equal(posts(h).length,before+2);
  h.pending(resource,null);h.holdReads(false);h.settleHeld(0,{current:true});await expect(retry).toHaveCount(0);
  if(surface==='chats')await expect(p.getByRole('button',{name:'Report 001',exact:true})).toBeVisible();else await expect(p.getByRole('button',{name:'Open chats in /literal/other',exact:true})).toBeVisible();
  assert.equal(h.events().some(forbiddenWrite),false);
  return{resource,publicRequestScope:request.body.scope,demandId:request.body.demandId,resources:request.body.resources,manualGestures:2,resourcePOSTs:2,nativeEventSource:true,noUserActionReplay:true};
 });

 for(const [id,surface,resource,label]of[
  ['C28-obsolete-public-error','chats','sidebarSearch','chat search'],
  ['W41-obsolete-public-error','workspaces','workspaceExplorer','workspaces'],
 ])await h.check(id,['heldRetryOldQuery','publicNewQueryWhileReadHeld','oldFailureNotAttachedToReplacement','boundedQuietReadCount'],async()=>{
  await h.start(surface);const p=h.page,q=p.getByRole('searchbox',{name:surface==='chats'?'Search chats':'Filter workspaces',exact:true});
  await p.locator('#navigation-toggle').click();await expect(p.locator('#workspace-navigation')).toBeVisible();
  await q.fill(surface==='chats'?'Report 001':'project');await expect.poll(()=>surface==='chats'?h.state.view.navRecentView?.navFilter:h.state.workspaceExplorer.filter).toBe(surface==='chats'?'Report 001':'project');
  h.pending(resource,'retry');h.holdReads(true);const retry=p.locator('[data-part=work-browser]').getByRole('button',{name:'Retry '+label,exact:true}),observedRead=manualPublicRead(p);await retry.click();const browserRead=await observedRead;await expect.poll(()=>h.heldReads.length).toBe(1);
  const oldRead=posts(h).at(-1);await q.fill(surface==='chats'?'Report 064':'other');await expect.poll(()=>surface==='chats'?h.state.view.navRecentView?.navFilter:h.state.workspaceExplorer.filter).toBe(surface==='chats'?'Report 064':'other');
  await expect(retry).toBeEnabled();
  await expect.poll(()=>p.evaluate(({resource,query})=>{
   const snapshots=window.amplifier.getShellState()?.snapshots||{};
   return Object.values(snapshots).some(s=>resource==='sidebarSearch'?s.sidebarNavigation?.search?.scope?.filter===query:s.workspaceExplorer?.filter===query);
  },{resource,query:surface==='chats'?'Report 064':'other'})).toBe(true);
  // The oracle owns visible obsolete-error suppression across both local retry
  // feedback and the shared shell alert, not absence from hidden mounted DOM.
  const countBeforeRelease=posts(h).length;
  const completed=await settleExactResponse(p,browserRead,()=>h.settleHeld(0,{error:'Literal obsolete public query error'}));
  await expect(p.locator('#workspace-navigation')).toBeVisible();
  await expect(p.getByRole('alert').filter({hasText:'Literal obsolete public query error'})).toHaveCount(0);await expect(p.getByRole('alert').filter({hasText:'Navigation resources could not be refreshed.'})).toHaveCount(0);
  await p.waitForTimeout(250);await pause(p);assert.equal(posts(h).length,countBeforeRelease,'No additional public read across the entire bounded response-and-quiet checkpoint');
  h.holdReads(false);h.pending(resource,null);
  await expect(q).toHaveValue(surface==='chats'?'Report 064':'other');
  return{resource,oldReadView:oldRead.view,latestQuery:await q.inputValue(),noObsoleteVisibleError:true,navigationGlobalAlertSurfaceVisible:true,exactBrowserHTTPCompletion:completed,noAdditionalResourcePOSTDuringQuiet500ms:true};
 });

 await h.check('W50-query-path-old-envelope',['workspacePublicProjectionQueryABA','registeredAndUnavailableRows','oldQueryAndPathVersionsRejected','noExecutionWorkspaceChange'],async()=>{
  await h.start('workspaces');const p=h.page,q=p.getByRole('searchbox',{name:'Filter workspaces',exact:true});await q.fill('project');await expect(p.getByRole('button',{name:'Open chats in /literal/project',exact:true})).toBeVisible();
  const oldQuery=h.snapshot().shellResources;await q.fill('other');await expect(p.getByRole('button',{name:'Open chats in /literal/other',exact:true})).toBeVisible();await expect(p.getByRole('button',{name:'Open chats in /literal/project',exact:true})).toHaveCount(0);
  h.inject(oldQuery);await pause(p);await expect(q).toHaveValue('other');await expect(p.getByRole('button',{name:'Open chats in /literal/project',exact:true})).toHaveCount(0);
  await q.fill('project');await expect(p.getByRole('button',{name:'Open chats in /literal/project',exact:true})).toBeVisible();const oldPath=h.snapshot().shellResources;
  h.change({view:{navWorkspaceMode:'folders',navWorkspaceFilter:'',navWorkspacePath:'/literal/new'},
   workspaces:[...h.state.workspaces,{id:'literal-missing-registration',name:'Missing registered',path:'/literal/new/missing',available:false}],
   workspaceExplorer:{mode:'folders',archive:'active',filter:'',path:'/literal/new',page:1,pages:1,start:0,end:2,totalRows:2,totalWorkspaces:3,parentPath:'/literal',breadcrumbs:[{name:'new',path:'/literal/new'}],rows:[{workspaceId:'literal-missing-registration',name:'Missing registered',path:'/literal/new/missing',available:false,chatCount:0},{name:'Plain folder',path:'/literal/new/plain',canBrowse:true,descendantWorkspaceCount:0}]}});
  await expect(p.getByRole('button',{name:'Open chats in /literal/new/missing',exact:true})).toBeVisible();await expect(p.getByRole('button',{name:'Browse /literal/new/plain',exact:true})).toBeVisible();h.inject(oldPath);await pause(p);
  await expect(p.getByRole('button',{name:'Open chats in /literal/new/missing',exact:true})).toBeVisible();await expect(p.getByRole('button',{name:'Open chats in /literal/project',exact:true})).toHaveCount(0);
  assert.equal(h.state.selectedWorkspaceId,'w');assert.equal(h.state.selectedSessionId,'c0');assert.equal(h.events().some(forbiddenWrite),false);
  return{querySequence:['project','other','project'],lowerVersionOldEnvelopeInjectedTwice:true,currentPath:'/literal/new',registeredUnavailableAndPlainRowProducer:true,noAutoAttachOrExecutionSelection:true,scope:'Valid literal projection + production version/envelope gate, not actual server filesystem discovery.'};
 });

 for(const [id,replacement]of[
  ['C30-accepted-generation',{generation:1,bootstrap:'fixture-bootstrap-generation-1'}],
  ['C30-accepted-source',{host:'fixture-replacement-host',bootstrap:'fixture-replacement-bootstrap'}],
 ])await h.check(id,['acceptedCompositeReplacementBootstrap','sameChatCurrentQuery','oldEnvelopeRejectedAfterNewDescriptor','privateDraftPreserved'],async()=>{
  await h.start('chats');const p=h.page,q=p.getByRole('searchbox',{name:'Search chats',exact:true});await q.fill('Report 001');await expect(p.getByRole('button',{name:'Report 001',exact:true})).toBeVisible();
  const old=h.snapshot().shellResources,prior=h.identity;
  const marker='Report 001 replacement '+(replacement.generation?'generation':'source');
  h.replaceIdentity(replacement,{sessions:h.state.sessions.map(row=>row.id==='c1'?{...row,title:marker}:row)});
  await expect.poll(()=>h.resourceReads.some(x=>x.path==='/api/shell'&&Object.entries(replacement).every(([key,value])=>x.identity[key]===value))).toBe(true);
  await expect.poll(()=>p.evaluate(()=>window.amplifier.getShellState()?.instanceGenerations?.chats)).toBe(h.identity.generation);
  await expect(q).toHaveValue('Report 001');await expect(p.getByRole('button',{name:marker,exact:true})).toBeVisible();
  h.inject(old);await pause(p);await expect(q).toHaveValue('Report 001');await expect(p.getByRole('button',{name:marker,exact:true})).toBeVisible();await expect(p.getByRole('button',{name:'Report 001',exact:true})).toHaveCount(0);
  const actual=await viewState(h);assert.equal(actual.client.hostInstanceId,h.identity.host);assert.equal(actual.view.draft,'Private synthetic retained draft');assert.equal(h.state.view.draft,'Private synthetic retained draft');
  assert.equal(h.events().some(forbiddenWrite),false);
  return{beforeIdentity:prior,afterIdentity:h.identity,acceptedFreshDescriptorAndGenerationObserved:true,oldSourceEnvelopeInjectedAndRejected:true,privateLiteralDraftPreservedInClientAndProducer:true,scope:'Actual public App/native SSE with accepted replacement host/bootstrap/generation producer. Generation+bootstrap replacement is composite identity coverage, not independent old-generation-under-current-envelope proof, external host reconnect or engine reload.'};
 });
 await h.check('W45-public-ready-keys',['naturalWorkspaceReadingPosition','awayBackMissingPublicResource','restoreAfterCurrentReadyOnly','declaredPathKeyReset'],async()=>{
  await h.start('workspaces');const p=h.page,template=h.state.workspaceExplorer.rows[0];
  const projection={...h.state.workspaceExplorer,rows:Array.from({length:40},(_,i)=>({...template,workspaceId:'literal-w'+i,name:'Literal current workspace '+i,path:'/literal/current/'+i})),start:0,end:40,totalRows:40,totalWorkspaces:40,page:1,pages:1};
  h.change({workspaceExplorer:projection});await expect(p.locator('.a-landing-workspace')).toHaveCount(40);
  const pane=p.locator('[data-part=work-browser]');await expect.poll(()=>pane.evaluate(el=>el.scrollHeight>el.clientHeight)).toBe(true);await pane.hover();await p.mouse.wheel(0,400);await expect.poll(()=>pane.evaluate(el=>el.scrollTop)).toBeGreaterThan(100);
  const top=await pane.evaluate(el=>el.scrollTop);await p.waitForTimeout(240);
  await p.evaluate(()=>window.amplifier.dispatch('view.update',{patch:{workSurface:'chats'}}));await expect(p.getByRole('heading',{name:'All chats',exact:true})).toBeVisible();
  h.omitUntilReady('workspaceExplorer',true);await p.evaluate(()=>window.amplifier.dispatch('view.update',{patch:{workSurface:'workspaces'}}));
  await expect(p.getByRole('heading',{name:'All workspaces',exact:true})).toBeVisible();await expect(p.locator('.a-landing-workspace')).toHaveCount(0);await expect(pane.getByText('Loading workspaces…',{exact:true})).toBeVisible();
  assert.ok((await pane.evaluate(el=>el.scrollTop))<=1,'No scroll restoration into a missing workspace projection');
  h.omitUntilReady('workspaceExplorer',false);await expect(p.locator('.a-landing-workspace')).toHaveCount(40);await expect.poll(()=>pane.evaluate(el=>Math.round(el.scrollTop))).toBe(Math.round(top));
  h.change({view:{navWorkspacePath:'/literal/new-reading-key'},workspaceExplorer:{...projection,path:'/literal/new-reading-key'}});
  await expect.poll(()=>pane.evaluate(el=>Math.round(el.scrollTop))).toBe(0);
  assert.equal(h.state.view.draft,'Private synthetic retained draft');assert.equal(h.state.selectedWorkspaceId,'w');assert.equal(h.events().some(forbiddenWrite),false);
  return{naturalTop:top,missingProjectionWasNotReady:true,exactReadyRestoration:true,pathKeyResetsOnlyThisIdentity:true,noInlineSpacerOrScrollerOverride:true};
 });
 for(const [prefix,surface,resource,label]of[['C28','chats','sidebarSearch','chat search'],['W41','workspaces','workspaceExplorer','workspaces']])
 for(const control of ['accepted-query-ABA','same-query-activity'])await h.check(prefix+'-owner-'+control,
 ['publicHeldManualHTTP','acceptedContextOwnerToken',control,'currentFailureNotHiddenByActivity','noAutomaticReadReplay'],async()=>{
  await h.start(surface);const p=h.page,q=p.getByRole('searchbox',{name:surface==='chats'?'Search chats':'Filter workspaces',exact:true}),a=surface==='chats'?'Report 001':'project',b=surface==='chats'?'Report 064':'other';
  await p.locator('#navigation-toggle').click();await expect(p.locator('#workspace-navigation')).toBeVisible();await q.fill(a);
  const accepted=async text=>expect.poll(()=>p.evaluate(({resource,text})=>Object.values(window.amplifier.getShellState()?.snapshots||{}).some(s=>resource==='sidebarSearch'?s.sidebarNavigation?.search?.scope?.filter===text:s.workspaceExplorer?.filter===text),{resource,text})).toBe(true);
  await accepted(a);h.pending(resource,'retry');h.holdReads(true);
  const retry=p.locator('[data-part=work-browser]').getByRole('button',{name:'Retry '+label,exact:true}),waiting=manualPublicRead(p);await retry.click();const browserRead=await waiting;await expect.poll(()=>h.heldReads.length).toBe(1);
  const demandId=posts(h).at(-1).body.demandId;
  if(control==='accepted-query-ABA'){
   await q.fill(b);await accepted(b);await q.fill(a);await accepted(a);
  }else if(surface==='chats'){
   const now=h.state.sessions.find(row=>row.id==='c1').recentActivityAt+1;
   h.change({sessions:h.state.sessions.map(row=>row.id==='c1'?{...row,recentActivityAt:now}:row)});
   await expect.poll(()=>p.evaluate(now=>Object.values(window.amplifier.getShellState()?.snapshots||{}).some(s=>s.sidebarNavigation?.search?.items?.some(row=>row.id==='c1'&&row.recentActivityAt===now)),now)).toBe(true);
  }else{
   const count=h.state.workspaceExplorer.rows[0].chatCount+1;
   h.change({workspaceExplorer:{...h.state.workspaceExplorer,rows:h.state.workspaceExplorer.rows.map((row,index)=>index===0?{...row,chatCount:count}:row)}});
   await expect.poll(()=>p.evaluate(count=>Object.values(window.amplifier.getShellState()?.snapshots||{}).some(s=>s.workspaceExplorer?.rows?.[0]?.chatCount===count),count)).toBe(true);
  }
  const before=posts(h).length,completed=await settleExactResponse(p,browserRead,()=>h.settleHeld(0,{error:'Literal owner-control public failure'}));
  if(control==='accepted-query-ABA'){
   await expect(p.getByRole('alert').filter({hasText:'Literal owner-control public failure'})).toHaveCount(0);
   await expect(p.getByRole('alert').filter({hasText:'Navigation resources could not be refreshed.'})).toHaveCount(0);
  }else{
   await expect(p.locator('#workspace-navigation').getByRole('alert').filter({hasText:'Literal owner-control public failure'})).toBeVisible();
   await expect(p.locator('[data-part=work-browser]').getByRole('alert').filter({hasText:'Navigation resources could not be refreshed.'})).toBeVisible();
  }
  await p.waitForTimeout(250);assert.equal(posts(h).length,before);assert.equal(h.heldReads.length,0);await expect(q).toHaveValue(a);
  h.holdReads(false);h.pending(resource,null);
  return{resource,control,originalDemandId:demandId,visibleFailureRequired:control==='same-query-activity',acceptedQueryChangesObserved:control==='accepted-query-ABA'?['A','B','A']:['A','activity-only-A'],HTTP:completed,noAdditionalPOST:true};
 });
}
