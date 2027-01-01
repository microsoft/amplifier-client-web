// Finite package F, frozen plan.json. No live service or runtime operations.
import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {finiteServer} from './chat38-authority-detail-server.mjs';
import {chromium,expect} from '@playwright/test';
const out=process.env.AMPLIFIER_TEST_ARTIFACTS||'output/chat38-authority-detail';
await mkdir(out,{recursive:true});
const report={source:process.env.AMPLIFIER_TEST_SOURCE||'adb88f3',tier:'Production component / inert synthetic producers',cases:[],pageErrors:[],network:[],startedAt:new Date().toISOString(),closure:{}};
let vite,browser,page;
const cases=[],add=(fixture,variants,run)=>{for(const variant of variants)cases.push({fixture,variant,id:'F.'+fixture+'.'+variant,run})};
const root=()=>page.getByRole('main',{name:'F consumer'}),button=name=>root().getByRole('button',{name,exact:true}),summary=text=>root().locator('summary').filter({hasText:text}).first();
const native=async locator=>{await locator.focus();await page.keyboard.press('Enter')};
const evidence=()=>page.evaluate(()=>window.fEvidence),effects=async action=>(await evidence()).effects.filter(row=>!action||row.action===action);
const fixture=label=>page.getByRole('button',{name:'Fixture: '+label,exact:true});
add('inspector.populated',['foreground-current','foreground-older'],async variant=>{
 await expect(root().getByLabel('Observed request')).toHaveValue('foreground-current');
 if(variant==='foreground-older')await root().getByLabel('Observed request').selectOption(variant);
 await native(summary('Request & measurement details'));
 await expect(root()).toContainText('Model window');await expect(root()).toContainText('Text composition');await expect(root()).toContainText('This view remains bound');
 await expect(root()).toContainText('Not captured; current settings are not historical evidence.');
 assert.equal((await effects()).filter(row=>row.action!=='context.inspect').length,0);
});
add('inspector.find-source',['Unicode-source','no-match','request-selection-restored'],async variant=>{
 const search=root().getByRole('searchbox');await search.fill(variant==='no-match'?'NO SUCH CAPTURED SOURCE':'tools-Ω');
 if(variant==='no-match'){await expect(root()).toContainText('No matching items');return}
 await expect(root().locator('[data-item-id]')).toHaveCount(1);await native(root().locator('[data-item-id]'));await expect(root()).toContainText('tools-Ω.txt');
 if(variant==='request-selection-restored'){
  await native(button('Back to items'));await fixture('mount toggle').click();await fixture('mount toggle').click();await expect(search).toHaveValue('tools-Ω');await expect(root().getByLabel('Observed request')).toHaveValue('foreground-current');
 }
 assert.equal((await effects()).filter(row=>row.action!=='context.inspect').length,0);
});
add('inspector.category',['instructions','conversation','summary','reminders','tools'],async variant=>{
 await button(variant[0].toUpperCase()+variant.slice(1)+' 1 items'+(variant==='tools'?' · 1 unsized':'')+' 20.0% known text').count().then(async n=>{
  if(n)await native(button(variant[0].toUpperCase()+variant.slice(1)+' 1 items'+(variant==='tools'?' · 1 unsized':'')+' 20.0% known text'));
  else await native(root().locator('.a-context-category').filter({hasText:variant[0].toUpperCase()+variant.slice(1)}));
 });
 await native(root().locator('[data-item-id]').first());await expect(root().getByLabel('Captured text')).toContainText('Captured Ω');
 await native(summary('Provenance, bytes & measurement'));await expect(root()).toContainText('a9ea31c2a1c50a4615b79b8681a6134c624ebb61db548a328c834c0b06463e4d');await expect(root()).toContainText('captured source label');
 if(variant==='tools')await expect(root()).toContainText('Size unknown');
 await native(button('Back to items'));await expect(root().locator('[data-item-id]').first()).toBeFocused();
});
add('inspector.body',['redacted','expired','unknown-size','page-1','page-2','read-error-retry'],async variant=>{
 await native(root().locator('.a-context-category').last());await native(root().locator('[data-item-id]').first());
 if(['redacted','expired'].includes(variant)){await expect(root()).toContainText('Captured body '+variant);await expect(root()).toContainText('No current file is substituted');return}
 if(variant==='read-error-retry'){await expect(root().getByRole('alert')).toContainText('Synthetic captured body read failed');await native(button('Retry selected item'))}
 await expect(root().getByLabel('Captured text')).toContainText('Captured Ω');
 if(variant==='page-2'){await native(button('Next page'));await expect(root().getByLabel('Captured text')).toContainText('page two');await native(button('Previous page'));await expect(root().getByLabel('Captured text')).toContainText('page one')}
 if(variant==='unknown-size')await expect(root()).toContainText('Size unknown');
 await page.keyboard.press('/');await expect(root().getByRole('searchbox')).toBeFocused();
});
add('inspector.late-scope',['session-change-during-initial-read','item-change-during-held-read','unmount-held-read'],async variant=>{
 if(variant==='item-change-during-held-read'){
  await native(root().locator('.a-context-category').first());await native(root().locator('[data-item-id]').first());
  await native(button('Back to items'));await native(button('All categories'));await native(root().locator('.a-context-category').last());await native(root().locator('[data-item-id]').first());
 }else if(variant==='session-change-during-initial-read')await fixture('change session').click();
 else await fixture('mount toggle').click();
 await page.getByLabel('Outside private draft').focus();await page.evaluate(()=>window.fControl.release());
 if(variant==='session-change-during-initial-read'){
  await expect(root().locator('[data-selected-call]')).toHaveAttribute('data-selected-call','foreground-current');
  assert.ok((await effects('context.inspect')).some(row=>row.args.sessionId==='f-chat-new'));
 }else if(variant==='unmount-held-read')await expect(root().locator('.a-context-inspector')).toHaveCount(0);
 else await expect(root().locator('[data-item-id="4"]')).toHaveAttribute('aria-pressed','true');
 await expect(page.getByLabel('Outside private draft')).toBeFocused();
});
add('inspector.share',['read-only-current-source'],async()=>{
 await expect(root().getByRole('button',{name:/share|preview share/i})).toHaveCount(0);
 return {status:'UNSUPPORTED',reason:'ContextInspector exposes captured-source copy/provenance, not a share-preview or publication control.'};
});
add('usage.snapshot',['known','empty','partial','pending','estimated','wrong-session','read-error'],async variant=>{
 if(['wrong-session','read-error'].includes(variant)){await expect(root().getByRole('alert')).toContainText('Usage could not be read');return}
 await expect(root()).toContainText('Snapshot');await native(summary('Model breakdown'));
 if(variant==='partial')await expect(root()).toContainText('Partial');
 if(variant==='pending')await expect(root()).toContainText('Live');
 if(variant==='estimated')await expect(root()).toContainText('Includes estimates');
 if(variant!=='empty')await expect(root()).toContainText('synthetic / test-model');
 await native(summary('Cache and accounting details'));await expect(root()).toContainText('Input includes cache reads and writes');
 await page.evaluate(()=>window.fControl.fail(true));await native(button('Refresh usage'));await expect(root().getByRole('alert')).toBeVisible();
 await expect(root()).toContainText('Snapshot');assert.equal(await summary('Model breakdown').evaluate(node=>node.parentElement.open),true);
});
add('usage.metrics',['grossInputTokens','outputTokens','cacheReadTokens','cacheWriteTokens','reasoningTokens','grossTotalTokens','costUsd','elapsedSeconds','calls','voiceSeconds','none'],async variant=>{
 await expect(root()).toContainText('Snapshot');await native(button('Copy selected metrics'));
 const exported=JSON.parse((await evidence()).clipboard.at(-1));
 assert.deepEqual(Object.keys(exported.metrics),variant==='none'?[]:[variant]);assert.equal(exported.identity.sessionId,'f-chat');assert.equal(exported.observedAt,10);
 const pending=page.waitForEvent('download');await native(button('Download selected metrics'));const download=await pending;
 const text=await readFile(await download.path(),'utf8');assert.deepEqual(JSON.parse(text),exported);
 await page.evaluate(()=>{window.fDenyClipboard=true});await native(button('Copy selected metrics'));await expect(root()).toContainText('Clipboard unavailable');
});
add('usage.late-scope',['session-change-held-read','unmount-held-read'],async variant=>{
 await fixture(variant==='session-change-held-read'?'change session':'mount toggle').click();await page.evaluate(()=>window.fControl.release());
 if(variant==='session-change-held-read'){await expect(root()).toContainText('Snapshot');await native(button('Copy selected metrics'));assert.equal(JSON.parse((await evidence()).clipboard.at(-1)).identity.sessionId,'f-chat-new')}
 else await expect(root().getByRole('region',{name:'Conversation usage'})).toHaveCount(0);
});
add('plan.groups',['empty','unavailable','active','finished','many-32'],async variant=>{
 if(variant==='empty'){await expect(root().getByRole('region',{name:'Plan'})).toHaveCount(0);return}
 await expect(root()).toContainText(variant==='unavailable'?'Details unavailable':variant==='finished'?'3 of 3 done':variant==='many-32'?'1 of 32 done':'1 of 3 done');
 await native(summary('Plan'));if(variant==='unavailable')await expect(root()).toContainText('latest plan could not be read');
 else assert.equal(await root().locator('ol li').count(),variant==='many-32'?32:3);
});
add('plan.fold',['composer','inline','overview'],async()=>{
 const node=summary('Plan');if(await node.evaluate(node=>node.parentElement.open))await native(node);
 else {await native(node);await native(node)}
 assert.equal(await node.evaluate(node=>node.parentElement.open),false);await fixture('remount/new data').click();assert.equal(await summary('Plan').evaluate(node=>node.parentElement.open),false);
 await native(summary('Plan'));await expect(summary('Plan')).toBeFocused();await expect(root()).toContainText('1 of 4 done');assert.equal(await root().locator('ol li').count(),4);
 assert.equal((await effects()).filter(row=>row.action!=='view.update').length,0);
});
add('ownership.current',['Continue here','Try again','updated-location','refused','unknown'],async variant=>{
 if(variant==='updated-location'){await fixture('update location').click();await expect(root()).toContainText('checkout B')}
 const target=button(variant==='Try again'?'Try again':'Continue here');await expect(root().getByLabel('Message Amplifier')).toBeDisabled();await native(target);
 assert.equal((await effects('session.takeover')).length,1);assert.equal((await effects('session.takeover'))[0].args.id,'f-chat');
 if(['refused','unknown'].includes(variant)){await expect(root().getByRole('alert')).toContainText(variant);await expect(root().getByLabel('Message Amplifier')).toBeDisabled()}
 else await expect(root().getByLabel('Message Amplifier')).toBeEditable();
 await expect(root().getByLabel('Message Amplifier')).toHaveValue('UNSENT DRAFT Ω');
});
add('approvals.grants',['empty','active','expired','revoked','older-page','stale-revoke','read-error'],async variant=>{
 await native(summary('Agent permissions for settings'));
 if(variant==='read-error'){await expect(root().getByRole('alert')).toContainText('permission read failed');return}
 if(variant==='empty'){await expect(root()).toContainText('No configuration permissions');return}
 await expect(root()).toContainText('Scope: this chat');
 if(variant==='older-page'){await native(button('Older permissions'));await expect(root()).toContainText('Older synthetic grant');assert.equal((await effects('capability.read')).at(-1).args.offset,16);return}
 if(variant==='expired'){await expect(root()).toContainText('Expired or stopped');return}
 if(variant==='revoked'){await expect(root()).toContainText('revoked');await expect(button('Revoke permission')).toHaveCount(0);return}
 await native(button('Revoke permission'));assert.equal((await effects('capability.revoke'))[0].args.expectedRevision,3);
 if(variant==='stale-revoke')await expect(root().getByRole('alert')).toContainText('permission changed');
 else await expect(root()).toContainText('revoked');
});
add('approvals.note',['4000-boundary','refused','new-request-hash'],async variant=>{
 const note=root().getByLabel('Note to Amplifier (optional)');await note.fill('Ω'.repeat(4001));assert.equal((await note.inputValue()).length,4000);
 if(variant==='new-request-hash'){await fixture('remount/new data').click();await expect(note).toHaveValue('');assert.equal((await effects('approval.respond')).length,0);return}
 await native(button('Deny'));await expect(root().getByRole('alert')).toContainText('Decision not confirmed');
 assert.equal((await effects('approval.respond')).length,1);assert.equal((await effects('approval.respond'))[0].args.comment.length,4000);
});
add('approvals.dismiss',['expired-dismiss'],async()=>{
 await native(button('Review current scope'));await expect(root()).toContainText('Current configuration scope');
 await expect(button('Allow')).toHaveCount(0);await native(button('Close scope review'));
 await native(button('Dismiss old request'));await expect(button('Dismiss old request')).toHaveCount(0);
 const row=(await effects('capability.revoke')).at(-1);assert.equal(row.args.expectedRevision,3);assert.equal(row.args.expectedRequestHash,'f-expired-hash');assert.equal(row.args.dismissRequest,true);
 assert.equal((await effects('approval.respond')).length,0);
});
add('questions.context',['long-Unicode-context','8000-boundary','over-limit-8001','read-only-history','stale-revision','replaced-content-while-typing','artifact-review-error'],async variant=>{
 if(variant==='read-only-history'){await native(summary('Answers and closed questions'));await native(root().locator('.a-question-summary'));await expect(root()).toContainText('Saved synthetic answer');await expect(root().getByRole('button',{name:'Submit answer'})).toHaveCount(0);return}
 const answer=root().getByRole('textbox');await answer.fill(variant.includes('800')?'Ω'.repeat(8001):'Private answer Ω');
 if(variant==='artifact-review-error'){
  await native(root().getByRole('button',{name:/Preview.*Synthetic decision document/}));
  await expect(root()).toContainText('The presentation was not accepted');await expect(answer).toHaveValue('Private answer Ω');
  const row=(await effects('canvas.select')).at(-1);assert.equal(row.args.questionId,'f-question');assert.equal(row.args.questionContentRevision,1);assert.equal(row.args.version,1);assert.equal((await effects('question.answer')).length,0);return;
 }
 if(variant.includes('800'))assert.equal((await answer.inputValue()).length,8000);
 if(variant==='replaced-content-while-typing'){await fixture('remount/new data').click();await expect(answer).toHaveValue('');assert.equal((await effects('question.answer')).length,0);return}
 if(variant==='long-Unicode-context')await expect(summary('Question context')).toHaveCount(0);
 await native(button('Submit answer'));await expect(root().getByRole('alert')).toContainText('stale question revision');
 await expect(answer).not.toHaveValue('');assert.equal((await effects('question.answer'))[0].args.expectedRevision,2);
});
add('dependency.wait',['empty','partial','abandoned','completed','working','wrong-session'],async variant=>{
 if(['empty','wrong-session'].includes(variant)){await expect(root().getByRole('region',{name:'Chat dependencies'})).toHaveCount(0);return}
 if(variant==='partial'){await native(summary('Waiting'));await expect(root()).toContainText('More references are not shown')}
 await native(button('Synthetic helper Ω'));assert.deepEqual((await effects('session.select')).at(-1).args,{id:'f-dependency'});assert.equal((await effects()).filter(row=>row.action.includes('resume')).length,0);
});
add('dependency.interim',['hidden-interim','earlier-updates','completed-update','working-update','compact','compact-spacing','compact-many'],async variant=>{
 if(variant==='compact'||variant==='compact-spacing'||variant==='compact-many'){
  // A completed collapsed group is one compact receipt line, not a prose card.
  // The receipt is the same section/button element used when expanded, so the
  // disclosure trigger never remounts and keeps focus across both toggles.
  // The disclosure trigger is the same button element in both states; only the
  // compact modifiers come and go. Scope the trigger to the persistent work
  // group so it survives the toggle, and scope the collapsed receipt by the
  // modifier for the collapsed-only assertions below.
  const trigger=root().locator('.a-work-group').locator('button.a-execution-turn-line');
  const collapsedGroup=root().locator('.a-work-group.a-interim-collapsed');
  const collapsedTrigger=root().locator('.a-work-group.a-interim-collapsed button.a-execution-turn-line.a-interim-summary');
  await expect(collapsedGroup).toHaveCount(1);
  await expect(collapsedTrigger).toHaveCount(1);
  await expect(trigger).toHaveAttribute('aria-expanded','false');
  await expect(trigger).toHaveAttribute('aria-controls',/.+/);
  // The receipt is one muted work line with the update count; the folded
  // prose itself reserves no collapsed height.
  await expect(trigger).toContainText(variant==='compact-many'?'4 updates':'1 update');
  await expect(root()).not.toContainText('Earlier synthetic interim');
  await expect(page.locator('.a-work-group-items')).toHaveCount(0);
  if(variant==='compact-spacing'||variant==='compact-many'){
   const box=await collapsedTrigger.boundingBox();
   assert.ok(box&&box.height<=44,`Collapsed interim receipt reserves ${box?.height}px; expected one compact line`);
   const styles=await collapsedTrigger.evaluate(node=>{const value=getComputedStyle(node);return {padding:parseFloat(value.paddingTop)+parseFloat(value.paddingBottom),border:parseFloat(value.borderTopWidth)}});
   assert.ok(styles.padding<=16,`Summary vertical padding totals ${styles.padding}px`);
   assert.equal(styles.border,0,'Summary must not draw a card border');
  }
  if(variant==='compact-many'){
   // The receipt sits inside the real production flex column: #amp-one carries
   // a-chat-shell/a-approachable-shell (reference.css makes .a-messages a flex
   // column and main-refresh.css sets its 24px row gap), so the collapsed card
   // is one flex child and the final answer is the next. Assert the computed
   // layout directly, then measure receipt-bottom to answer-top so a cumulative
   // blank band (extra flex children, or a tall collapsed card) cannot pass.
   const layout=await collapsedTrigger.evaluate(receipt=>{
    const list=receipt.closest('.a-messages');const value=getComputedStyle(list);
    return {display:value.display,flexDirection:value.flexDirection,rowGap:parseFloat(value.rowGap)||0,children:list.children.length};
   });
   assert.equal(layout.display,'flex',`.a-messages must be the real flex column, got ${layout.display}`);
   assert.equal(layout.flexDirection,'column',`.a-messages must stack vertically, got ${layout.flexDirection}`);
   assert.ok(layout.rowGap>=18&&layout.rowGap<=32,`.a-messages row gap is ${layout.rowGap}px; expected the production 24px flex gap`);
   const gap=await collapsedTrigger.evaluate(receipt=>{const list=receipt.closest('.a-messages');const answer=list.querySelector('.a-final-answer');const r=receipt.getBoundingClientRect(),a=answer.getBoundingClientRect();return a.top-r.bottom});
   // One flex child (the collapsed receipt) plus one flex gap; a collapsed card
   // that still reserved prose height or extra children would add a blank band.
   assert.ok(gap<=48,`Receipt-to-answer gap is ${gap}px; expected one flex gap, not a cumulative blank band`);
   assert.ok(gap>=layout.rowGap,`Receipt-to-answer gap ${gap}px is below the ${layout.rowGap}px flex gap; children are not laid out in the column`);
  }
  // Expanding opens the full work card: the compact modifiers are removed and
  // the section is the same persistent .a-work-group, so focus stays on trigger.
  await native(trigger);await expect(root()).toContainText('Earlier synthetic interim');
  await expect(root().locator('.a-work-group')).toHaveCount(1);
  await expect(collapsedGroup).toHaveCount(0);
  await expect(trigger).toHaveAttribute('aria-expanded','true');
  await expect(page.locator('.a-work-group-items').first()).toBeVisible();
  await expect(trigger).toBeFocused();
  // Collapsing restores the one-line compact receipt on the same element.
  await native(trigger);
  await expect(root()).not.toContainText('Earlier synthetic interim');
  await expect(collapsedGroup).toHaveCount(1);
  await expect(collapsedTrigger).toHaveCount(1);
  await expect(trigger).toHaveAttribute('aria-expanded','false');
  await expect(trigger).toBeFocused();
  return {status:'PASS',note:'Compact receipt expands to the full work card and collapses back, keeping focus.'};
 }
 // Completed collapsed groups render the compact receipt; the full work card
 // header appears only after the reader expands it. Running groups keep the
 // live card header without folding.
 const summary=root().locator('.a-work-group.a-interim-collapsed button.a-execution-turn-line.a-interim-summary');
 if(variant==='working-update'){
  const node=root().locator('.a-work-group>.a-execution-turn-line');await native(node);await expect(root()).toContainText('Earlier synthetic interim Ω');
  await native(node);
  await expect(root().getByText('Earlier synthetic interim Ω')).toHaveCount(0);await expect(node).toBeFocused();
  return;
 }
 await expect(summary).toHaveCount(1);
 await native(summary);await expect(root()).toContainText('Earlier synthetic interim Ω');
 if(variant==='earlier-updates'){
  await expect(root().locator('[data-node-id="f-current-step"]')).toBeVisible();await native(button('Load earlier steps'));await expect(root().locator('[data-node-id="f-old-step"]')).toBeVisible();
  assert.ok((await evidence()).reads.some(row=>row.query?.before==='f-before-step'));
 }
 const node=root().locator('.a-work-group>.a-execution-turn-line').first();
 await native(node);
 await expect(root().getByText('Earlier synthetic interim Ω')).toHaveCount(0);await expect(summary).toHaveCount(1);
 await expect(node).toBeFocused();
});
add('outputs.empty-gaps',['text-only-many','text-only-many-media-enabled','mixed-many'],async variant=>{
 const receipt=root().locator('.a-work-group.a-interim-collapsed button.a-execution-turn-line.a-interim-summary');
 await expect(receipt).toHaveCount(1);
 const historyDisplay=await root().locator('.a-session-history').evaluate(node=>getComputedStyle(node).display);
 assert.equal(historyDisplay,'none','Empty .a-session-history must collapse via display:none');
 if(variant==='mixed-many'){
  // 12 folded updates with linkedMediaAvailable=true: 10 empty text-only
  // updates, 1 retained GIF (f-interim-5), and 1 saved document (f-interim-9).
  await expect(receipt).toContainText('12 updates');
  const figure=root().locator('[data-interim-output="f-interim-5"] figure[data-media-id="f-media-f-interim-5"]');
  await expect(figure).toBeVisible();
  const decoderPresent=await page.evaluate(()=>typeof globalThis.ImageDecoder!=='undefined');
  await expect(figure).toHaveAttribute('data-media-state',decoderPresent?'ready':'error',{timeout:4500});
  await expect(root().locator('[data-interim-output="f-interim-9"] [data-artifact-id="f-artifact-doc"]')).toBeVisible();
  const gaps=await receipt.evaluate(node=>{
   const list=node.closest('.a-messages'),rowGap=parseFloat(getComputedStyle(list).rowGap)||0;
   const group=node.closest('.a-work-group').getBoundingClientRect();
   const media=list.querySelector('[data-interim-output="f-interim-5"]').getBoundingClientRect();
   const doc=list.querySelector('[data-interim-output="f-interim-9"]').getBoundingClientRect();
   const answer=list.querySelector('.a-final-answer').getBoundingClientRect();
   return {rowGap,receiptToMedia:media.top-group.bottom,mediaToDoc:doc.top-media.bottom,docToAnswer:answer.top-doc.bottom};
  });
  for(const [label,value] of [['receiptToMedia',gaps.receiptToMedia],['mediaToDoc',gaps.mediaToDoc],['docToAnswer',gaps.docToAnswer]]){
   assert.ok(value>=gaps.rowGap-1&&value<=gaps.rowGap+24,
    `${label} is ${value}px (rowGap=${gaps.rowGap}px); expected single-gap spacing without empty-wrapper accumulation`);
  }
  return {status:'PASS',note:`Mixed 12 folded updates keep retained GIF + artifact visible with single-gap spacing (${JSON.stringify(gaps)}).`};
 }
 // Regression for microsoft/amplifier-unified#3432: N=30 text-only folded
 // updates must not create ~25px * N flex gaps between the collapsed receipt
 // and the final answer, and an empty .a-session-history collapses cleanly.
 await expect(receipt).toContainText('30 updates');
 const outputs=root().locator('[data-interim-output]');
 if(variant==='text-only-many'){
  await expect(outputs).toHaveCount(0);
  assert.equal((await evidence()).reads.filter(row=>row.path==='/api/outputs/media').length,0,'No /api/outputs/media lookups when linkedMediaAvailable is false');
 }else{
  await expect(outputs).toHaveCount(30);
  await expect.poll(async()=>(await evidence()).reads.filter(row=>row.path==='/api/outputs/media').length,4000).toBe(30);
 }
 const spacing=await receipt.evaluate(node=>{
  const list=node.closest('.a-messages'),value=getComputedStyle(list);
  const group=node.closest('.a-work-group'),answer=list.querySelector('.a-final-answer');
  const answerMarginTop=parseFloat(getComputedStyle(answer).marginTop)||0;
  return {display:value.display,flexDirection:value.flexDirection,rowGap:parseFloat(value.rowGap)||0,
   gap:answer.getBoundingClientRect().top-answerMarginTop-group.getBoundingClientRect().bottom};
 });
 assert.equal(spacing.display,'flex',`.a-messages must be flex, got ${spacing.display}`);
 assert.equal(spacing.flexDirection,'column',`.a-messages must stack vertically, got ${spacing.flexDirection}`);
 assert.ok(spacing.rowGap>=18&&spacing.rowGap<=32,`.a-messages row gap is ${spacing.rowGap}px; expected 18-32px`);
 assert.ok(Math.abs(spacing.gap-spacing.rowGap)<=1,
  `Receipt-to-final-answer gap is ${spacing.gap}px (rowGap=${spacing.rowGap}px); expected exactly one flex gap, not ~25px * 30`);
 // Expand and collapse keeps single-gap spacing on return.
 const trigger=root().locator('.a-work-group').locator('button.a-execution-turn-line');
 await native(trigger);
 await expect(root()).toContainText('Earlier synthetic interim 29');
 await native(trigger);
 await expect(receipt).toHaveCount(1);
 const afterGap=await receipt.evaluate(node=>{
  const list=node.closest('.a-messages'),group=node.closest('.a-work-group'),answer=list.querySelector('.a-final-answer');
  const answerMarginTop=parseFloat(getComputedStyle(answer).marginTop)||0;
  return answer.getBoundingClientRect().top-answerMarginTop-group.getBoundingClientRect().bottom;
 });
 assert.ok(Math.abs(afterGap-spacing.rowGap)<=1,
  `Post-toggle receipt-to-final-answer gap is ${afterGap}px (rowGap=${spacing.rowGap}px)`);
 return {status:'PASS',note:`30 text-only folded updates (${variant}) keep single-gap receipt-to-answer spacing (${spacing.gap}px).`};
});
add('outputs.folding',['collapsed','expanded'],async variant=>{
 // Real ConversationWork (not a bare WorkTimeline): the collapsed receipt must
 // keep each folded update's data-interim-output wrapper alive as its own flex
 // child, with InlineMedia and ArtifactLinks rendering inside. Expanding opens
 // the work card and re-homes the output wrappers inside it, exactly as
 // production folds.
 const outputs=root().locator('[data-interim-output]');
 await expect(outputs).toHaveCount(2);
 const receipt=root().locator('.a-work-group.a-interim-collapsed button.a-execution-turn-line.a-interim-summary');
 await expect(receipt).toHaveCount(1);
 // Each folded update keeps its own output wrapper: retained media renders
 // through the real InlineMedia path and the saved document through ArtifactLinks.
 // The media figure must reach a terminal, non-error state: on a host with
 // ImageDecoder (the production surface) that is 'ready' via the real
 // GifPlayer decode; without ImageDecoder the component's documented
 // unsupported path renders 'error' with the download retained. A figure
 // stuck in 'loading', or an error while a decoder exists, fails the case.
 await expect(outputs.nth(0)).toContainText('Synthetic retained GIF');
 const figure=outputs.nth(0).locator('figure[data-media-id="f-media-f-interim-0"]');
 await expect(figure).toBeVisible();
 const decoderPresent=await page.evaluate(()=>typeof globalThis.ImageDecoder!=='undefined');
 await expect(figure).toHaveAttribute('data-media-state',decoderPresent?'ready':'error',{timeout:4500});
 if(decoderPresent)await expect(figure.locator('figcaption')).toContainText('Synthetic retained GIF');
 // The saved document belongs to the first folded update's output wrapper.
 await expect(outputs.nth(0)).toContainText('Synthetic decision document');
 await expect(outputs.nth(0).locator('[data-artifact-id="f-artifact-doc"]')).toBeVisible();
 // The wrappers are direct children of the real .a-messages flex column: the
 // compact receipt plus one wrapper per folded update plus the final answer.
 const layout=await outputs.first().evaluate(node=>{
  const list=node.closest('.a-messages'),value=getComputedStyle(list);
  return {display:value.display,flexDirection:value.flexDirection,rowGap:parseFloat(value.rowGap)||0,children:list.children.length,parentIsList:[...list.children].includes(node)};
 });
 assert.equal(layout.display,'flex',`.a-messages must be the real flex column, got ${layout.display}`);
 assert.equal(layout.flexDirection,'column',`.a-messages must stack vertically, got ${layout.flexDirection}`);
 assert.ok(layout.rowGap>=18&&layout.rowGap<=32,`.a-messages row gap is ${layout.rowGap}px; expected the production 24px flex gap`);
 assert.ok(layout.parentIsList,'Folded output wrappers must be direct children of .a-messages');
 assert.equal(layout.children,4,'Expected receipt + 2 folded outputs + final answer as flex children');
 // The receipt-to-first-output gap stays a single flex gap: no cumulative
 // blank band between the collapsed card and the retained outputs.
 const gap=await receipt.evaluate(node=>{const first=node.closest('.a-messages').querySelector('[data-interim-output]');return first.getBoundingClientRect().top-node.getBoundingClientRect().bottom});
 assert.ok(gap>=layout.rowGap&&gap<=48,`Receipt-to-output gap is ${gap}px; expected one flex gap`);
 // Media discovery flows through the real InlineMedia transport: the in-page
 // shim answers /api/outputs/media per folded update (the harness route blocks
 // /api/ before the wire). Playback reporting (outputs.mediaReport) goes over
 // POST /api/actions, which this fixture's dispatch stub does not transport;
 // the terminal media-state assertion above covers the figure lifecycle
 // instead (ready with a decoder, documented unsupported error without).
 await expect.poll(async()=>(await evidence()).reads.some(row=>row.path==='/api/outputs/media'),4000).toBe(true);
 const reads=(await evidence()).reads.filter(row=>row.path==='/api/outputs/media').map(row=>row.query.messageId);
 assert.ok(reads.includes('f-interim-0')&&reads.includes('f-interim-1'),'Both folded updates report retained media: '+JSON.stringify(reads));
 // Expand and collapse through the work group's persistent trigger button so
 // focus survives the toggle (same pattern as dependency.interim compact).
 const trigger=root().locator('.a-work-group').locator('button.a-execution-turn-line');
 await native(trigger);
 await expect(root()).toContainText('Earlier synthetic interim');
 await expect(root().locator('.a-work-group.a-interim-collapsed')).toHaveCount(0);
 await expect(outputs).toHaveCount(2);
 await expect(root().locator('.a-work-group [data-interim-output]')).toHaveCount(2);
 // Re-homed figures keep their terminal media state through the toggle.
 await expect(figure).toHaveAttribute('data-media-state',decoderPresent?'ready':'error',{timeout:4500});
 if(variant==='expanded'){
  await expect(receipt).toHaveCount(0);
  await expect(root().locator('.a-work-group .a-execution-turn-line')).toHaveCount(1);
  await expect(trigger).toBeFocused();
 }else{
  await native(trigger);
  await expect(root()).not.toContainText('Earlier synthetic interim');
  await expect(root().locator('.a-work-group.a-interim-collapsed')).toHaveCount(1);
  await expect(receipt).toHaveCount(1);
  await expect(trigger).toBeFocused();
 }
 return {status:'PASS',note:'ConversationWork keeps folded interim outputs mounted through expand/collapse with media and artifact wrappers.'};
});
add('detail.payload',['raw-JSON','patch-diff','lines-28','characters-4200','copy-denied'],async variant=>{
 if(variant==='copy-denied')await page.evaluate(()=>{window.fDenyClipboard=true});
 const copy=root().getByRole('button',{name:/^Copy /}).first();await native(copy);
 if(variant==='copy-denied')await expect(root()).toContainText('Select the text to copy it manually');else assert.ok((await evidence()).clipboard.at(-1).includes('Ω')||variant==='lines-28');
 if(variant==='lines-28'){await native(button('Show all 28 lines'));await expect(root()).toContainText('Synthetic line 28')}
 if(variant==='characters-4200'){await native(button('Show all 4,200 characters'));assert.equal(await root().locator('pre code').textContent(),'Ω'.repeat(4200))}
 if(variant==='patch-diff'){await expect(root()).toContainText('before Ω');await expect(root()).toContainText('after Ω')}
});
add('detail.status',['queued','running','completed','failed','cancelled','interrupted','many-24-children','outcome_unknown','partial-window','observation-window'],async variant=>{
 const turn=root().locator('.a-execution-turn-line');await native(turn);assert.equal(await root().locator('[data-node-id]').count(),variant==='many-24-children'?24:1);
 await native(root().locator('.a-execution-action-line').first());if(variant==='completed')await expect(root()).toContainText('Synthetic retained output Ω');
 if(variant==='outcome_unknown'){await expect(root().locator('.a-execution-action-line')).toContainText('Outcome unknown');await expect(root().locator('.a-execution-action-line').getByLabel('Completed')).toHaveCount(0)}
 if(['partial-window','observation-window'].includes(variant)){await expect(root().locator('.a-execution-call-counts')).toHaveCount(0);await expect(root()).not.toContainText('99 tool calls')}
 if(variant==='observation-window')await expect(root()).toContainText('Full conversation totals and earlier activity are not included');
 assert.equal((await effects()).filter(row=>row.action!=='view.update').length,0);
});
add('detail.recording',['request','response','partial-recording','expired','read-error-passive-retry'],async variant=>{
 if(variant==='expired'){await expect(root()).toContainText('intentionally expired');return}
 const field=variant==='response'?'response':'request';await native(root().getByRole('button',{name:new RegExp('^View '+field)}));
 if(variant==='read-error-passive-retry'){await expect(root().getByRole('alert')).toContainText('Synthetic saved recording failed');await native(button('Retry '+field))}
 await expect(button('Download recorded '+field+' (JSON)')).toBeVisible();
 const pending=page.waitForEvent('download');await native(button('Download recorded '+field+' (JSON)'));const download=await pending;const text=await readFile(await download.path(),'utf8');assert.ok(text.includes('Synthetic recorded request'));
 await native(button('Copy raw '+field));assert.ok((await evidence()).clipboard.at(-1).includes('Synthetic recorded request'));assert.equal((await effects()).length,0);
});
add('peer.exchange',['full-request','full-response','request-receipt','followup-failed','copy-denied','stop-inert-new-worker'],async variant=>{
 if(variant==='full-request')await native(button('Show full request'));
 if(variant==='full-response')await native(button('Show full response'));
 if(variant==='request-receipt'){await native(button('Request receipt'));assert.equal(JSON.parse(await root().locator('.a-execution-payload').filter({hasText:'Result'}).first().locator('pre').textContent()).accepted,true)}
 if(variant==='followup-failed'){await expect(root()).toContainText('Follow-up failed; delivery was not confirmed');await native(button('Follow-up receipt'))}
 if(variant==='copy-denied'){await page.evaluate(()=>{window.fDenyClipboard=true});await native(button('Copy original request'));await expect(root()).toContainText('Copy failed: Synthetic clipboard denied')}
 if(variant==='stop-inert-new-worker'){await native(button('Stop worker'));assert.deepEqual((await effects('worker.stop')).at(-1).args,{id:'f-new-owned-worker'})}
});
add('peer.preview',['late-selection','missing-historical-child','open-original','open-unknown','copy-original','preview-read-error'],async variant=>{
 if(variant==='late-selection'){await native(button('Preview synthetic original'));await fixture('change session').click();await page.evaluate(()=>window.fControl.release());await expect(root()).not.toContainText('incorrectly survived');return}
 if(['missing-historical-child','preview-read-error'].includes(variant)){await expect(root().getByRole('alert')).toBeVisible();return}
 await expect(root()).toContainText('Original Ω retained reply');
 if(variant==='copy-original'){await native(button('Copy preview original as Markdown'));await expect(root()).toContainText('Copied Markdown');assert.equal((await evidence()).clipboard.at(-1),'Original Ω retained reply');return}
 await native(button('Open chat'));assert.deepEqual((await effects('session.select')).at(-1).args,{id:'peer-original',peerPreview:{proof:'f-proof',sourceSessionId:'f-chat'}});
 if(variant==='open-unknown'){await expect(root()).toContainText('no automatic retry');await expect(button('Open chat')).toBeDisabled()}
 else await expect(root()).toContainText('Preview closed');
});
add('peer.subagents',['empty','pending','51-two-pages','filter-Unicode','missing-child-refusal'],async variant=>{
 if(variant==='empty'){await expect(root()).toContainText('No saved subagent conversations');return}
 if(variant==='pending'){await expect(root()).toContainText('Loading subagent conversations');return}
 if(variant==='51-two-pages'){assert.equal(await root().locator('[data-action="session.select"]').count(),50);await native(button('More subagents'));await expect(root()).toContainText('Research child 50');assert.equal(await root().locator('[data-action="session.select"]').count(),1);await native(button('Previous subagents'));await expect(root()).toContainText('Research child 0');return}
 if(variant==='filter-Unicode'){await root().getByRole('searchbox').fill('Ω');await expect(root()).toContainText('Research Ω');return}
 await native(root().locator('[data-action="session.select"]').first());assert.equal((await effects()).filter(row=>row.action==='view.update'&&row.args.patch.panel===null).length,0);
});
try{
 vite=await finiteServer({port:43911});
 // Sandboxed hosts pin the system browser with hardened single-process flags;
 // other machines fall back to the Playwright-managed chromium, unmodified.
 const fArgs=['--single-process','--no-zygote','--no-sandbox','--disable-dev-shm-usage'];
 const fPath=process.env.F_CHROMIUM||((process.env.F_SANDBOXED==='true'||process.env.F_SANDBOXED==='1')?'/usr/bin/chromium':null);
 browser=await chromium.launch({headless:true,...(fPath?{executablePath:fPath,args:fArgs}:{})});
 page=await browser.newPage({viewport:{width:Number(process.env.F_WIDTH||390),height:1100},reducedMotion:'reduce',acceptDownloads:true});page.setDefaultTimeout(4500);page.on('pageerror',error=>report.pageErrors.push(error.message));
 await page.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url()),allowed=url.origin==='http://127.0.0.1:43911'&&!url.pathname.startsWith('/api/');
  report.network.push({method:request.method(),url:request.url(),allowed,expectedCanary:url.href==='http://127.0.0.1:43913/f-guard-canary'});
  if(allowed)await route.continue();else await route.abort('blockedbyclient');
 });
 await page.goto('http://127.0.0.1:43911/tests/fixtures/chat38-authority-detail.html?case=plan.groups&variant=empty');
 await page.evaluate(()=>fetch('http://127.0.0.1:43913/f-guard-canary').then(()=>{throw Error('Guard failed open')},()=>{}));
 assert.ok(report.network.some(row=>row.expectedCanary&&!row.allowed),'Failclosed guard blocks an observed cross-origin canary before wire');
 const selectedIds=process.env.F_SELECTION?new Set(JSON.parse(await readFile(process.env.F_SELECTION,'utf8')).selected):process.env.F_IDS?new Set(process.env.F_IDS.split(',')):null;
 for(const spec of cases.filter(spec=>(!process.env.F_CASE||spec.id.includes(process.env.F_CASE))&&(!selectedIds||selectedIds.has(spec.id)))){
  const entry={id:spec.id,fixture:spec.fixture,input:spec.variant,width:Number(process.env.F_WIDTH||390),detail:process.env.F_DETAIL||'standard',textScale:process.env.F_ENLARGED==='1'?1.5:1,status:'RUNNING',assertion:'tests/chat38-authority-detail-browser.mjs',tier:report.tier};report.cases.push(entry);
  try{
   await page.goto(vite.resolvedUrls.local[0]+'tests/fixtures/chat38-authority-detail.html?'+new URLSearchParams({case:spec.fixture,variant:spec.variant,detail:entry.detail}));await expect(root()).toBeVisible({timeout:20000});
   if(entry.textScale>1)await page.addStyleTag({content:'#amp-one{--a-text-base:21px;--a-text-lg:24px;--a-text-sm:19.5px;--a-text-xs:18px;line-height:1.8}input,textarea,button,summary{letter-spacing:.05em}'});
   const result=await spec.run(spec.variant);Object.assign(entry,result||{status:'PASS'});entry.observed=await evidence();entry.dom=(await root().innerText()).slice(0,18000);
   await expect(page.getByLabel('Outside private draft')).toHaveValue('UNSENT DRAFT Ω');
   entry.geometry=await root().evaluate(node=>({clientWidth:node.clientWidth,scrollWidth:node.scrollWidth,horizontalOverflow:node.scrollWidth>node.clientWidth+1}));
  }catch(error){entry.status='FAIL';entry.error=error.message;entry.dom=(await page.locator('body').innerText()).slice(0,22000);entry.observed=await evidence().catch(()=>null);entry.pageErrors=await page.evaluate(()=>window.fErrors||[]).catch(()=>[])}
  await writeFile(out+'/report.json',JSON.stringify(report,null,2)+'\n');console.log(entry.status+' '+entry.id+(entry.error?' '+entry.error.split('\n')[0]:''));
 }
}finally{
 if(page){await page.close();report.closure.page=true}if(browser){await browser.close();report.closure.browser=true}if(vite){await vite.close();report.closure.vite=true}
 report.finishedAt=new Date().toISOString();report.summary={pass:report.cases.filter(row=>row.status==='PASS').length,fail:report.cases.filter(row=>row.status==='FAIL').length,unsupported:report.cases.filter(row=>row.status==='UNSUPPORTED').length,pageErrors:report.pageErrors};
 await writeFile(out+'/report.json',JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report.summary));
}
assert.equal(report.summary.fail,0);assert.equal(report.pageErrors.length,0);assert.deepEqual(report.network.filter(row=>!row.allowed&&!row.expectedCanary),[]);
