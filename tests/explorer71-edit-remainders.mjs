// Remaining original C46/C49/W45 finite classes, same production components.
// These are UNRUN author assertions, not a source-only proof of a defect or pass.
import assert from 'node:assert/strict';
import {expect} from '@playwright/test';
const settle=p=>p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));

export async function runExplorerEditRemainders(h){
 const {run,get,configure,patch,lastAction}=h;
 await run('C46-accepted-newer-edit',['oldRenameAccepted','newerChatPrivateEditRetained','oldCompletionNoNewDraftClear'],async p=>{
  await p.getByRole('button',{name:'Rename Same name',exact:true}).click();await p.getByRole('textbox',{name:'New name for Same name',exact:true}).fill('Private original A');
  await p.evaluate(()=>window.fixture.hold('session.rename'));await p.getByRole('button',{name:'Save conversation name',exact:true}).click();
  assert.deepEqual((await lastAction(p,'session.rename')).args,{id:'c0',title:'Private original A'});
  await configure(p,{detailId:'c1'});await expect(p.getByRole('heading',{name:'Report 001',exact:true})).toBeVisible();await p.getByRole('button',{name:'Rename Report 001',exact:true}).click();
  const newer=p.getByRole('textbox',{name:'New name for Report 001',exact:true});await newer.fill('Private newer B');await newer.focus();const before=(await get(p)).calls.filter(x=>x.action==='view.update').length;
  await p.evaluate(()=>window.fixture.release('session.rename',{accepted:true}));await settle(p);
  await expect(newer).toHaveValue('Private newer B');await expect(newer).toBeFocused();assert.equal((await get(p)).state.view.workspaceDraft.id,'c1');
  assert.equal((await get(p)).calls.filter(x=>x.action==='view.update').length,before,'Old accepted save must not clear a newer edit owner');
  assert.equal((await get(p)).calls.filter(x=>x.action==='session.rename').length,1);
 },{scene:'details'});
 await run('C46-current-error-focus',['heldSaveAutoDisabled','nativeCurrentRefusal','privateInputAndFocusPreserved','sameOwnerAcceptedClose'],async p=>{
  await p.getByRole('button',{name:'Rename Same name',exact:true}).click();const input=p.getByRole('textbox',{name:'New name for Same name',exact:true});await input.fill('Private current name');
  await p.evaluate(()=>window.fixture.hold('session.rename'));await p.getByRole('button',{name:'Save conversation name',exact:true}).click();
  await expect(p.getByRole('button',{name:'Auto name now',exact:true})).toBeDisabled();await expect(p.getByRole('button',{name:'Cancel conversation rename',exact:true})).toBeDisabled();
  await p.evaluate(()=>window.fixture.release('session.rename',{accepted:false,error:'Literal current rename refused'}));await expect(input).toBeEnabled();await expect(input).toHaveValue('Private current name');await expect(p.getByRole('alert')).toContainText('Literal current rename refused');await expect(input).toBeFocused();
  await input.focus();await input.press('Enter');await expect.poll(async()=>(await get(p)).pending['session.rename']).toBe(1);
  await p.evaluate(()=>window.fixture.release('session.rename',{accepted:true}));await expect(input).toHaveCount(0);await expect(p.getByRole('button',{name:'Rename Same name',exact:true})).toBeFocused();
  assert.equal((await get(p)).calls.filter(x=>x.action==='session.rename').length,2);assert.equal((await get(p)).calls.some(x=>x.action==='session.naming'),false);
 },{scene:'details'});
 for(const outcome of ['accepted','refused','thrown'])await run('C49-read-ABA-'+outcome,['heldExactReadFingerprint','singleOriginalRequest','renderedContextABA',outcome,'noOldReadCloseOrError'],async p=>{
  await patch(p,{attention:{sessions:{c0:1},items:[{id:'unread:c0',sessionId:'c0',fingerprint:'original-read-A',read:false}]}});
  await p.evaluate(()=>window.fixture.hold('attention.read'));await p.getByRole('button',{name:'Mark read',exact:true}).click();
  assert.deepEqual((await lastAction(p,'attention.read')).args,{ids:['unread:c0'],fingerprints:{'unread:c0':'original-read-A'}});
  await configure(p,{detailId:'c1'});await expect(p.getByRole('heading',{name:'Report 001',exact:true})).toBeVisible();await configure(p,{detailId:'c0'});await expect(p.getByRole('heading',{name:'Same name',exact:true})).toBeVisible();
  await p.locator('#outside-after').focus();
  if(outcome==='thrown')await p.evaluate(()=>window.fixture.reject('attention.read'));
  else await p.evaluate(outcome=>window.fixture.release('attention.read',outcome==='accepted'?{accepted:true}:{accepted:false,error:'Literal old read refused'}),outcome);
  await settle(p);await expect(p.locator('#outside-after')).toBeFocused();await expect(p.getByRole('alert')).toHaveCount(0);
  const calls=(await get(p)).calls;assert.equal(calls.filter(x=>x.action==='attention.read').length,1);assert.equal(calls.filter(x=>x.action==='fixture.close').length,0);
 },{scene:'details'});
 await run('W45-query-keys',['workspacePassIdentity','queryModeArchivePathChangesReset','exactCursorStableWorkspaceId','noHomeOrChatsBorrowing'],async p=>{
  await p.getByRole('button',{name:'One at a time',exact:true}).click();const next=p.getByRole('button',{name:'Next Focus item',exact:true});
  for(const field of ['filter','mode','archive','path']){
   await next.click();await expect(p.getByRole('navigation',{name:'Browse Focus items'})).toContainText('2 of 3');
   const before=await p.evaluate(()=>JSON.parse(sessionStorage.getItem('amplifier.work-pass.v1:workspaces')));assert.equal(before.id,'other');
   const prior=(await get(p)).state.workspaceExplorer,change=field==='filter'?'literal-key':field==='mode'?(prior.mode==='recent'?'folders':'recent'):field==='archive'?(prior.archive==='all'?'active':'all'):'/literal/key-'+prior.path.length;
   await patch(p,{workspaceExplorer:{...prior,[field]:change}});await expect(p.getByRole('navigation',{name:'Browse Focus items'})).toContainText('1 of 3');
   const after=await p.evaluate(()=>JSON.parse(sessionStorage.getItem('amplifier.work-pass.v1:workspaces')));assert.notEqual(after.key,before.key);assert.equal(after.index,0);assert.equal(after.id,'w');
  }
  assert.equal(await p.evaluate(()=>sessionStorage.getItem('amplifier.work-pass.v1:chats')),null);assert.equal(await p.evaluate(()=>sessionStorage.getItem('amplifier.work-pass.v1:home')),null);
 },{scene:'workspaces'});
 await run('C46-refusal-outside-focus',['heldCurrentSave','outsideFocusWithdrawsRefusalRestore','oneRequestPrivateInputRetained'],async p=>{
  await p.getByRole('button',{name:'Rename Same name',exact:true}).click();const input=p.getByRole('textbox',{name:'New name for Same name',exact:true});await input.fill('Private outside focus edit');
  await p.evaluate(()=>window.fixture.hold('session.rename'));await p.getByRole('button',{name:'Save conversation name',exact:true}).click();
  await p.locator('#outside-after').focus();await p.evaluate(()=>window.fixture.release('session.rename',{accepted:false,error:'Literal current save denied with outside focus'}));
  await expect(input).toBeEnabled();await expect(input).toHaveValue('Private outside focus edit');await expect(p.getByRole('alert')).toContainText('Literal current save denied with outside focus');await expect(p.locator('#outside-after')).toBeFocused();
  assert.equal((await get(p)).calls.filter(x=>x.action==='session.rename').length,1);
 },{scene:'details'});
 await run('C49-current-activity-error',['sameOwnerReadFailureVisible','activityDoesNotRetireRead','exactFingerprintNoReplay'],async p=>{
  const attention={sessions:{c0:1},items:[{id:'unread:c0',sessionId:'c0',fingerprint:'literal-current-read',read:false}]};await patch(p,{attention});await p.evaluate(()=>window.fixture.hold('attention.read'));
  await p.getByRole('button',{name:'Mark read',exact:true}).click();const before=(await get(p)).state;
  await patch(p,{sessions:before.sessions.map(row=>row.id==='c0'?{...row,recentActivityAt:row.recentActivityAt+1}:row)});await p.evaluate(()=>window.fixture.release('attention.read',{accepted:false,error:'Literal current read denied'}));
  await expect(p.getByRole('alert')).toContainText('Literal current read denied');assert.equal((await get(p)).calls.filter(x=>x.action==='fixture.close').length,0);
  const reads=(await get(p)).calls.filter(x=>x.action==='attention.read');assert.equal(reads.length,1);assert.deepEqual(reads[0].args,{ids:['unread:c0'],fingerprints:{'unread:c0':'literal-current-read'}});
 },{scene:'details'});
 for(const gesture of ['save','cancel'])for(const outcome of ['accepted-positive','accepted-hidden','accepted-outside','refused-hidden'])
 await run('C46-optimistic-close-'+gesture+'-'+outcome,
 ['optimisticDraftClearBeforeReceipt','editorUnmountObserved','parentCloseFocusLifetime',gesture,outcome,'oneClearNoActionReplay'],async(p,r)=>{
  await configure(p,{optimisticRenameClear:true});await p.getByRole('button',{name:'Rename Same name',exact:true}).click();
  const input=p.getByRole('textbox',{name:'New name for Same name',exact:true});await input.fill('Private optimistic '+gesture);
  await p.evaluate(()=>window.fixture.hold('view.update'));
  if(gesture==='save')await p.getByRole('button',{name:'Save conversation name',exact:true}).click();
  else await p.getByRole('button',{name:'Cancel conversation rename',exact:true}).click();
  await expect.poll(async()=>(await get(p)).pending['view.update']).toBe(1);
  await expect(input).toHaveCount(0);assert.deepEqual((await get(p)).state.view.workspaceDraft,{});
  const focusedBefore=await p.evaluate(()=>document.activeElement===document.body);
  assert.equal(focusedBefore,true,'Optimistic clear removes its focused form before receipt');
  if(outcome.endsWith('hidden'))await p.evaluate(()=>{
   Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});document.dispatchEvent(new Event('visibilitychange'));
   Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});document.dispatchEvent(new Event('visibilitychange'));
  });
  if(outcome==='accepted-outside')await p.locator('#outside-after').focus();
  await p.evaluate(outcome=>window.fixture.release('view.update',outcome==='refused-hidden'?{accepted:false,error:'Literal optimistic close refused'}:{accepted:true}),outcome);
  const invoker=p.getByRole('button',{name:'Rename Same name',exact:true});
  if(outcome==='accepted-positive')await expect(invoker).toBeFocused();
  else if(outcome==='accepted-outside')await expect(p.locator('#outside-after')).toBeFocused();
  else{await settle(p);assert.equal(await p.evaluate(()=>document.activeElement===document.body),true);await expect(invoker).not.toBeFocused()}
  if(outcome==='refused-hidden')await expect(p.getByRole('alert')).toContainText('Literal optimistic close refused');
  const calls=(await get(p)).calls,clears=calls.filter(x=>x.action==='view.update'&&x.args.patch.workspaceDraft&&Object.keys(x.args.patch.workspaceDraft).length===0);
  assert.equal(clears.length,1);assert.deepEqual(clears[0].args,{patch:{workspaceDraft:{}}});assert.equal(calls.filter(x=>x.action==='session.rename').length,gesture==='save'?1:0);
  r.checks.push({gesture,outcome,editorUnmountedBeforeClearReceipt:true,hideShow:outcome.endsWith('hidden'),oneClear:true,originalRenameRequests:gesture==='save'?1:0,
   visibilityControl:'Deliberate synthetic document.visibilityState transition, not OS lifecycle or physical AT qualification.'});
 },{scene:'details'});
 for(const gesture of ['save','cancel'])for(const outcome of ['accepted-positive','accepted-hidden','accepted-outside'])
 await run('C46-receipt-before-projection-'+gesture+'-'+outcome,
 ['clearReceiptBeforeEmptyDraftCommit','matchingEditorStillMountedAfterACK','retainedParentFocusIntent',gesture,outcome,'oneClearNoReplay'],async(p,r)=>{
  await configure(p,{renameClearReceiptFirst:true});await p.getByRole('button',{name:'Rename Same name',exact:true}).click();
  const input=p.getByRole('textbox',{name:'New name for Same name',exact:true});await input.fill('Private receipt-first '+gesture);
  if(gesture==='save')await p.getByRole('button',{name:'Save conversation name',exact:true}).click();
  else await p.getByRole('button',{name:'Cancel conversation rename',exact:true}).click();
  await expect.poll(()=>p.evaluate(()=>window.fixture.renameClearProjectionPending())).toBe(true);
  // This is the opposite producer ordering from the existing held-clear cases:
  // the accepted ACK has returned, but the matching editor remains rendered.
  await settle(p);await expect(input).toBeVisible();
  assert.equal((await get(p)).state.view.workspaceDraft.mode,'chat-rename');
  if(outcome==='accepted-hidden')await p.evaluate(()=>{
   Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});document.dispatchEvent(new Event('visibilitychange'));
   Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});document.dispatchEvent(new Event('visibilitychange'));
  });
  if(outcome==='accepted-outside')await p.locator('#outside-after').focus();
  await p.evaluate(()=>window.fixture.commitRenameClearProjection());await expect(input).toHaveCount(0);
  const opener=p.getByRole('button',{name:'Rename Same name',exact:true});
  if(outcome==='accepted-positive')await expect(opener).toBeFocused();
  else if(outcome==='accepted-outside')await expect(p.locator('#outside-after')).toBeFocused();
  else{await settle(p);await expect(opener).not.toBeFocused();assert.equal(await p.evaluate(()=>document.activeElement===document.body),true)}
  const calls=(await get(p)).calls,clears=calls.filter(x=>x.action==='view.update'&&x.args.patch.workspaceDraft&&Object.keys(x.args.patch.workspaceDraft).length===0);
  assert.equal(clears.length,1);assert.deepEqual(clears[0].args,{patch:{workspaceDraft:{}}});assert.equal(calls.filter(x=>x.action==='session.rename').length,gesture==='save'?1:0);
  r.checks.push({gesture,outcome,acceptedClearBeforeEmptyDraftCommit:true,matchingEditorObservedAfterACK:true,oneClear:true,
   visibilityControl:outcome==='accepted-hidden'?'Synthetic visibilityState transition, not native OS or AT evidence.':'No visibility override.'});
 },{scene:'details'});
}
