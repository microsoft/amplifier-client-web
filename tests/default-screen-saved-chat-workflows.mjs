import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {lstat, mkdtemp, readFile, readdir} from 'node:fs/promises';
import path from 'node:path';
import {isDeepStrictEqual as equals} from 'node:util';

export const cohort = 'savedchat391';
export const renamedTitle = 'Synthetic saved review café 391';
export const initialTitle = 'Synthetic saved review';
const initialMarker = 'Synthetic fixture: summarize the review.';
const jsonFilename = 'amplifier-export.json';
const mdPath = '/api/conversation/exports/';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const failUnless = (value, reason) => assert.ok(value, reason);
const verbs = {
 rename:'session.rename', preview:'session.export', reviewRead:'snapshot GET',
 markdown:'session.exportDeliver', downloadRead:'snapshot GET', report:'session.exportResult', json:'session.export',
};
const guardedActions = new Set([...Object.values(verbs),'session.naming','state.export',
 'session.sharePreview','session.shareRead','session.shareCreate','session.shareRevoke','session.shareList']);

// Capture the manifest from the existing inert seed, never from client selection or export.
// Share the gate with the driver's owned route. It must not be installed on a live host.
export function createSavedChatWorkflow(binding) {
 const {sessionId, initialName, messages} = binding;
 failUnless(binding.runtimeStarted === false && uuid(sessionId) && initialName === initialTitle &&
  Array.isArray(messages) && messages.length === 2 &&
  messages.every((m,i) => m.id === sessionId + (i ? '-answer' : '-question') &&
   m.role === (i ? 'assistant' : 'user') && typeof m.text === 'string') &&
  messages[0].text === initialMarker && messages[1].text.startsWith('## Saved review\n\nThe synthetic review is ready.'),
 'Exact two-message default-screen synthetic seed required');
 const expectedMessages = messages.map(({id,role,text})=>({id,role,text}));
 const log = [];
 const used = new Set();
 let pending, inFlight, snapshot, review, delivery, activeTitle;

 function arm(step, title) {
  failUnless(['rename','preview','markdown','json'].includes(step) && !used.has(step) && !pending && !inFlight &&
   log.every(r=>r.settled && r.checked),
   'Effect already attempted or another effect is unsettled; do not replay');
  failUnless(step !== 'markdown' || review?.checked === true, 'No exact rendered review proof');
  failUnless(title === initialTitle || title === renamedTitle, 'Unexpected fixture title');
  used.add(step);
  activeTitle = title;
  pending = step;
 }

 // Call before any generic action/view/read allowlist; null means outside this gate.
 // Supply attached:true ONLY for the exact owned origin, page and attached client/header.
 function admit({method, pathname, search, body, attached}) {
  const read = pathname.startsWith(mdPath);
  const command = pathname === '/api/actions' && method === 'POST' && body;
  if (!read && (!command || !guardedActions.has(command.action === 'shell.command' ? command.args?.action : command.action))) return null;
  const step = pending;
  const args = {
   rename:{id:sessionId,title:renamedTitle},
   preview:{id:sessionId,format:'markdown',destination:'none',scope:'all',minimal:false,
    includeExecution:false,includeTimestamps:false,includeReferenceIds:true},
   markdown:{id:sessionId,snapshotId:snapshot?.snapshotId,destination:'download'},
   report:{requestId:delivery?.requestId,status:'ready',message:'Markdown download started'},
   json:{id:sessionId},
  };
  const allowed = attached === true && search === '' && (read ?
   method === 'GET' && ['reviewRead','downloadRead'].includes(step) && pathname === snapshot?.url :
   step && command.action === verbs[step] &&
   equals(command,step === 'report' ? {action:verbs[step],args:args[step]} :
    {action:verbs[step],args:args[step],id:command.id}) && (step === 'report' || uuid(command.id)));
  if (!allowed) {
   log.push({step:step ?? null,allowed:false,forwarded:false});
   return {allowed:false};
  }
  pending = null; // Consume before network I/O, including on timeout/unknown.
  const record = {step,action:verbs[step],allowed:true,forwarded:true,settled:false,
   ...(read ? {pathname} : {args:structuredClone(args[step]),commandId:command.id})};
  log.push(record);
  inFlight = record;
  return {allowed:true, record};
 }

 function settle({record}, status, data) {
  failUnless(record && record === inFlight && !record.settled && !pending, 'Unexpected or overlapping effect receipt');
  inFlight = null;
  const step = record.step;
  Object.assign(record,{settled:true,httpStatus:status,accepted:data?.accepted === true});
  failUnless(status === 200, 'Owned production request did not return 200');
  if (step === 'reviewRead' || step === 'downloadRead') {
   const {content,filename,mimeType} = data;
   failUnless(typeof content === 'string' && Buffer.byteLength(content) === snapshot.summary.bytes &&
    filename === snapshot.filename && mimeType === snapshot.mimeType, 'Snapshot resource identity mismatch');
   const digest = sha(content);
   failUnless(content.startsWith('# '+activeTitle+'\n\nConversation: `'+sessionId+'`\n') &&
    expectedMessages.every(m=>content.includes(m.text)),
    'Markdown resource does not contain the exact synthetic conversation');
   if (step === 'reviewRead') review = {digest};
   else failUnless(digest === review.digest, 'Delivery GET did not return the reviewed snapshot');
   Object.assign(record,{snapshotId:snapshot.snapshotId,sha256:digest,bytes:Buffer.byteLength(content),checked:true});
   if (step === 'downloadRead') pending = 'report';
   return;
  }
  const effects = data?.effects;
  failUnless(data?.accepted === true && Array.isArray(effects), 'Missing actual host action receipt');
  record.revision = data.revision;
  record.effectTypes = effects.map(e=>e.type);
  const result = data.result, effect = effects[0];
  if (step === 'rename' || step === 'report') {
   failUnless(effects.length === 0,'Unexpected effect from rename or delivery report');
  } else if (step === 'preview') {
   failUnless(effects.length === 0 && hex(result?.snapshotId) && result.sessionId === sessionId &&
    result.url === mdPath + result.snapshotId && result.mimeType === 'text/markdown' &&
    /^Synthetic-saved-review[A-Za-z0-9_-]*\.md$/.test(result.filename) &&
    result.summary?.messageCount === expectedMessages.length && result.summary.scope === 'all' &&
    Number.isSafeInteger(result.summary.bytes) && result.summary.bytes > 0, 'Unexpected frozen snapshot receipt');
   snapshot = structuredClone(result);
   Object.assign(record,{snapshotId:result.snapshotId,sessionId,filename:result.filename,bytes:result.summary.bytes});
   pending = 'reviewRead';
  } else if (step === 'markdown') {
   failUnless(effects.length === 1 && effect.type === 'conversation.export' && effect.destination === 'download' &&
    uuid(effect.id) && uuid(effect.requestId) && effect.url === snapshot.url &&
    result?.snapshotId === snapshot.snapshotId && result.sessionId === sessionId, 'Wrong Markdown delivery effect');
   delivery = {requestId:effect.requestId,effectId:effect.id};
   Object.assign(record,{...delivery,snapshotId:snapshot.snapshotId});
   pending = 'downloadRead';
  } else if (step === 'json') {
   failUnless(effects.length === 1 && effect.type === 'download' && uuid(effect.id) &&
    effect.filename === jsonFilename && (effect.mimeType ?? effect.mime) === 'application/json' &&
    typeof effect.content === 'string', 'Wrong JSON download effect');
   checkJson(effect.content,activeTitle);
   Object.assign(record,{effectId:effect.id,filename:effect.filename,sha256:sha(effect.content),bytes:Buffer.byteLength(effect.content)});
  }
  record.checked = true;
 }

 function checkJson(bytes,title) {
  let data;
  try {data = JSON.parse(bytes);} catch {throw Error('Downloaded JSON is not parseable');}
  failUnless(data?.id === sessionId && data.title === title && data.exportAvailability?.status === 'complete' &&
   equals(data.exportAvailability.unavailableFields,[]) && Array.isArray(data.messages) &&
   equals(data.messages.map(({id,role,text})=>({id,role,text})),expectedMessages),
  'JSON is not the exact complete owned session/title/message sequence');
 }

 function receipt(step) {
  const value = log.find(r=>r.step === step && r.checked === true);
  failUnless(value,'Missing checked production receipt for '+step);
  return structuredClone(value);
 }
 return Object.freeze({sessionId,arm,admit,settle,receipt,checkJson,
  checkReview(text) {
   failUnless(review && sha(text) === review.digest,'Visible review differs from the frozen resource');
   review.checked = true;
   return {sha256:review.digest,bytes:Buffer.byteLength(text),snapshotId:snapshot.snapshotId,filename:snapshot.filename};
  },
  evidence:()=>structuredClone(log),
 });
}

// Playwright waits for the actual browser-owned download, then copies the completed
// artifact into an empty case directory. No hand-built blobs, fake clicks or disk fallback.
async function browserFile(page, root, gesture, filename, verify) {
 failUnless(path.isAbsolute(root) && (await lstat(root)).isDirectory(),'Dedicated owned download root required');
 const dir = await mkdtemp(path.join(root,'saved-chat-'));
 const [download] = await Promise.all([page.waitForEvent('download',{timeout:10000}),gesture()]);
 failUnless(download.page() === page && download.suggestedFilename() === filename &&
  (await download.failure()) === null,'Browser download failed or returned an unexpected file');
 const destination = path.join(dir,filename);
 await download.saveAs(destination);
 const stat = await lstat(destination);
 failUnless(stat.isFile() && stat.size > 0 && stat.size <= 1024 * 1024 &&
  equals(await readdir(dir),[filename]), 'No completed single owned browser file');
 const bytes = await readFile(destination);
 verify(bytes);
 return {filename,relativePath:path.relative(root,destination),bytes:bytes.length,sha256:sha(bytes),browserCompleted:true};
}

// Small injected consumer: runCase(id, variant, expected, fn), native helper
// functions from default-screen-browser; readDurableTitle(id) independently reads
// reopened native storage (NOT window.amplifier/browser cache or service hot state).
export async function runScenes({page,expect,workflow:w,runCase,activate,reach,
 openChatPanel,enterSaved,navigateHome,readDurableTitle,downloadRoot}) {
 const sid = w.sessionId, button = (scope,name)=>scope.getByRole('button',{name,exact:true});
 const titleState = ()=>page.evaluate(id=>{
  const state = window.amplifier?.getState(), chat = state?.sessions?.find(row=>row.id===id);
  return {selected:state?.selectedSessionId,title:chat?.title,source:chat?.titleSource};
 },sid);
 const navRow = title=>button(page.locator('#workspace-navigation [data-session-id='+JSON.stringify(sid)+']'),title);
 async function navOpen() {
  const toggle = button(page,'Open navigation');
  if (await toggle.isVisible()) await activate('Open native saved chat navigation',toggle);
 }
 async function closeNav() {
  const toggle = button(page,'Close navigation');
  if (await toggle.isVisible()) await activate('Close native saved chat navigation',toggle);
 }
 async function heading(title) {
  const target = page.locator('[data-part="session-heading"]');
  await expect(target).toBeVisible();
  await expect(target).toHaveText(title);
  await expect.poll(async()=>{const s=await titleState();return [s.selected,s.title];}).toEqual([sid,title]);
 }
 async function checkedCase(id,variant,expected,fn) {
  const outcome = await runCase(id,variant,expected,async row=>{
   const start = w.evidence().length;
   row.observed = {sessionId:sid,scope:'Fresh synthetic fixture only; not whole-surface or human acceptance'};
   try {await fn(row.observed);}
   finally {row.observed.effects=w.evidence().slice(start);}
  });
  failUnless(['PASS','NOT_SELECTED'].includes(outcome),'Dependent effect cases did not run after failed qualification');
 }

 await checkedCase('chat.panel.chat-rename','manual-save-and-durable-reopen',
  'Trim and save one fresh synthetic name; exact host storage, header and list survive reload and native reopen.',async proof=>{
   await enterSaved();
   await heading(initialTitle);
   const before = await readDurableTitle(sid);
   failUnless(before?.sessionId === sid && before.title === initialTitle,'Fixture not fresh in native storage');
   proof.before = {sessionId:sid,title:before.title};
   const panel = await openChatPanel(page,'Rename','chat-rename');
   const field = panel.getByLabel('Chat name',{exact:true});
   await expect(field).toHaveValue(initialTitle);
   await reach('Reach native Chat name field',field);
   await page.keyboard.press('ControlOrMeta+A');
   const typed = '  '+renamedTitle+'  ';
   await page.keyboard.insertText(typed);
   await expect(field).toHaveValue(typed);
   w.arm('rename',initialTitle);
   await activate('Save exactly one synthetic Chat name',button(panel,'Save name'));
   await expect(field).toHaveValue(renamedTitle);
   proof.save = w.receipt('rename');
   await activate('Close native Rename panel',button(page,'Close panel'));
   await heading(renamedTitle);
   await expect.poll(async()=>(await titleState()).source).toBe('manual');
   await navOpen();
   await expect(navRow(renamedTitle)).toBeVisible();
   proof.headerAndOwnSidebarAfterSave = true;
   const persisted = await readDurableTitle(sid);
   failUnless(persisted?.sessionId === sid && persisted.title === renamedTitle && persisted.source === 'manual',
    'Native stored manual title did not settle');
   proof.nativeStore = {sessionId:sid,title:persisted.title,source:persisted.source};
   await page.reload();
   await expect.poll(()=>page.evaluate(()=>Boolean(window.amplifier?.getState()?.client))).toBe(true);
   await navigateHome(page);
   await navOpen();
   await expect(navRow(renamedTitle)).toBeVisible();
   await activate('Reopen the same saved chat from its renamed sidebar row',navRow(renamedTitle));
   await closeNav();
   await heading(renamedTitle);
   const reopened = await openChatPanel(page,'Rename','chat-rename');
   await expect(reopened.getByLabel('Chat name',{exact:true})).toHaveValue(renamedTitle);
   await activate('Close reopened Rename panel without saving',button(page,'Close panel'));
   proof.sameIdReloadedAndReopened = true;
  });

 async function filePanel() {
  const sel = await titleState();
  if (sel.selected !== sid || !await page.locator('[data-part="session-heading"]').isVisible()) await enterSaved();
  const {title} = await titleState();
  failUnless(title === initialTitle || title === renamedTitle,'Unexpected export source title');
  await closeNav();
  await heading(title);
  const panel = await openChatPanel(page,'Share or save','chat-share');
  const summary = panel.locator('summary').filter({hasText:/^Save to a file$/});
  const local = summary.locator('..');
  if (!await local.evaluate(node=>node.open)) await activate('Open native Save to a file disclosure',summary);
  await expect(local).toHaveJSProperty('open',true);
  return {title,local};
 }
 await checkedCase('chat.panel.chat-share','reviewed-markdown-browser-file',
  'Download one Markdown file with bytes identical to the visible frozen review; retain real host report and browser completion.',async proof=>{
   const {title,local} = await filePanel();
   await expect(local.getByLabel('Export scope',{exact:true})).toHaveValue('all');
   w.arm('preview',title);
   await activate('Prepare exact owned Markdown review',button(local,'Preview Markdown'));
   const field = local.getByLabel('Reviewed Markdown',{exact:true});
   await expect(field).toBeVisible();
   proof.review = w.checkReview(await field.inputValue());
   w.arm('markdown',title);
   proof.file = await browserFile(page,downloadRoot,()=>activate('Download exact reviewed Markdown',button(local,'Download Markdown')),
    proof.review.filename,bytes=>failUnless(sha(bytes)===proof.review.sha256 && bytes.length===proof.review.bytes,
     'Completed Markdown file bytes differ from reviewed snapshot'));
   await expect(local.getByText('Markdown download started',{exact:true})).toBeVisible();
   proof.browserReport = w.receipt('report');
  });
 await checkedCase('chat.panel.chat-share','json-browser-file-own-transcript',
  'More formats delivers a completed JSON file whose decoded ID, title and full message sequence match the owned seed.',async proof=>{
   const {title,local} = await filePanel();
   await activate('Open native More formats disclosure',local.locator('summary').filter({hasText:/^More formats$/}));
   w.arm('json',title);
   proof.file = await browserFile(page,downloadRoot,()=>activate('Export exact synthetic chat JSON',button(local,'Export JSON')),
    jsonFilename,bytes=>{
     w.checkJson(bytes,title);
     failUnless(sha(bytes)===w.receipt('json').sha256,'Completed JSON bytes differ from actual download effect');
    });
   proof.ownTranscriptVerified = true;
  });
}