import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handleTranscriptTab, isTabbableElement} from '../src/transcript-tab.js';

function makeEnv({items, paneRect = {top: 100, bottom: 400, left: 0, right: 600, height: 300, width: 600}, scrollHeight = 1200, clientHeight = 300, activeId = null, blockingOverlay = false}) {
 const focused = [];
 const byId = new Map();
 const allOrdered = [];
 const paneChildren = [];

 const pane = {
  isConnected: true,
  scrollHeight,
  clientHeight,
  closest: () => null,
  getBoundingClientRect: () => paneRect,
  contains: el => paneChildren.includes(el),
  querySelectorAll: () => paneChildren,
  compareDocumentPosition(other) {
   const paneStart = items.findIndex(i => i.inPane);
   const paneEnd = items.findLastIndex(i => i.inPane);
   const oi = items.findIndex(i => i.id === other.id);
   if (oi < paneStart) return 2; // PRECEDING
   if (oi > paneEnd) return 4; // FOLLOWING
   return 0;
  },
 };

 for (let idx = 0; idx < items.length; idx++) {
  const spec = items[idx];
  const el = {
   id: spec.id,
   tagName: spec.tagName || 'BUTTON',
   tabIndex: spec.tabIndex ?? 0,
   isContentEditable: !!spec.isContentEditable,
   isConnected: true,
   parentElement: null,
   getAttribute: name => name === 'tabindex' ? (spec.tabIndexAttr ?? null) : null,
   closest: sel => {
    if (spec.hidden && sel.includes('[hidden]')) return {};
    if (spec.pending && sel.includes('[data-part="questions"][data-pending]')) return {};
    if (spec.trouble && sel.includes('[data-part="conversation-trouble"]')) return {};
    if (spec.form && sel === 'form') return spec.form;
    if (spec.tableScroll && sel === '.a-table-scroll') return {getBoundingClientRect: () => spec.tableScroll};
    return null;
   },
   getClientRects: () => spec.hidden ? [] : [spec.rect],
   getBoundingClientRect: () => spec.rect,
   focus(opts) {
    focused.push({id: spec.id, preventScroll: !!opts?.preventScroll});
    doc.activeElement = el;
   },
   compareDocumentPosition(other) {
    const oi = items.findIndex(i => i.id === other.id);
    if (oi < idx) return 2; // PRECEDING
    if (oi > idx) return 4; // FOLLOWING
    return 0;
   },
  };
  byId.set(spec.id, el);
  allOrdered.push(el);
  if (spec.inPane) paneChildren.push(el);
 }

 const root = {querySelectorAll: () => allOrdered};
 pane.closest = sel => sel === '#amp-one' ? root : null;

 const doc = {
  body: {tagName: 'BODY'},
  documentElement: {tagName: 'HTML'},
  activeElement: activeId ? byId.get(activeId) : null,
  querySelectorAll: () => blockingOverlay ? [{isConnected: true, closest: () => null, getClientRects: () => [{}]}] : [],
 };
 pane.ownerDocument = doc;

 const keyEvent = (overrides = {}) => {
  const ev = {
   key: 'Tab', shiftKey: false, metaKey: false, ctrlKey: false, altKey: false,
   isComposing: false, keyCode: 9, defaultPrevented: false,
   preventDefault() { ev.defaultPrevented = true; },
   ...overrides,
  };
  return ev;
 };

 return {pane, doc, byId, focused, keyEvent};
}

test('Tab into transcript skips off-screen and partially clipped controls and lands on first fully visible control without scrolling', () => {
 const env = makeEnv({
  items: [
   {id: 'rail', inPane: false, rect: {top: 100, bottom: 130, left: 0, right: 40, height: 30, width: 40}},
   {id: 'msg-1-btn', inPane: true, rect: {top: -300, bottom: -270, left: 50, right: 100, height: 30, width: 50}},
   {id: 'msg-clipped-top', inPane: true, rect: {top: 80, bottom: 105, left: 50, right: 100, height: 25, width: 50}},
   {id: 'msg-2-btn', inPane: true, rect: {top: 150, bottom: 180, left: 50, right: 100, height: 30, width: 50}},
   {id: 'msg-3-btn', inPane: true, rect: {top: 320, bottom: 350, left: 50, right: 100, height: 30, width: 50}},
   {id: 'msg-clipped-bottom', inPane: true, rect: {top: 395, bottom: 425, left: 50, right: 100, height: 30, width: 50}},
   {id: 'msg-4-btn', inPane: true, rect: {top: 520, bottom: 550, left: 50, right: 100, height: 30, width: 50}},
   {id: 'composer', inPane: false, tagName: 'DIV', isContentEditable: true, tabIndex: -1, rect: {top: 420, bottom: 480, left: 50, right: 500, height: 60, width: 450}},
   {id: 'attach', inPane: false, rect: {top: 490, bottom: 520, left: 50, right: 90, height: 30, width: 40}},
  ],
  activeId: 'rail',
 });
 const ev = env.keyEvent({shiftKey: false});
 assert.equal(handleTranscriptTab(ev, env.pane, env.doc), true);
 assert.equal(ev.defaultPrevented, true);
 assert.deepEqual(env.focused, [{id: 'msg-2-btn', preventScroll: true}]);

 // Moving from msg-2-btn to msg-3-btn (adjacent and fully visible) defers to native Tab.
 const ev2 = env.keyEvent({shiftKey: false});
 assert.equal(handleTranscriptTab(ev2, env.pane, env.doc), false);
 assert.equal(ev2.defaultPrevented, false);

 // From last fully visible control (msg-3-btn), Tab exits straight to the contenteditable composer
 // (even though Chromium/WebKit report tabIndex === -1 on contenteditable without an explicit tabindex attr).
 env.doc.activeElement = env.byId.get('msg-3-btn');
 const ev3 = env.keyEvent({shiftKey: false});
 assert.equal(handleTranscriptTab(ev3, env.pane, env.doc), true);
 assert.equal(ev3.defaultPrevented, true);
 assert.equal(env.focused.at(-1).id, 'composer');
});

test('Shift+Tab backwards from contenteditable composer visits only fully visible controls then exits to rail', () => {
 const env = makeEnv({
  items: [
   {id: 'rail', inPane: false, rect: {top: 100, bottom: 130, left: 0, right: 40, height: 30, width: 40}},
   {id: 'msg-1-btn', inPane: true, rect: {top: -500, bottom: -470, left: 50, right: 100, height: 30, width: 50}},
   {id: 'msg-2-btn', inPane: true, rect: {top: 140, bottom: 170, left: 50, right: 100, height: 30, width: 50}},
   {id: 'msg-3-btn', inPane: true, rect: {top: 320, bottom: 350, left: 50, right: 100, height: 30, width: 50}},
   {id: 'msg-4-btn', inPane: true, rect: {top: 600, bottom: 630, left: 50, right: 100, height: 30, width: 50}},
   {id: 'composer', inPane: false, tagName: 'DIV', isContentEditable: true, tabIndex: -1, rect: {top: 420, bottom: 480, left: 50, right: 500, height: 60, width: 450}},
  ],
  activeId: 'composer',
 });
 const ev = env.keyEvent({shiftKey: true});
 assert.equal(handleTranscriptTab(ev, env.pane, env.doc), true);
 assert.deepEqual(env.focused, [{id: 'msg-3-btn', preventScroll: true}]);

 // From first visible control (msg-2-btn), Shift+Tab exits straight to rail instead of msg-1-btn.
 env.doc.activeElement = env.byId.get('msg-2-btn');
 const ev2 = env.keyEvent({shiftKey: true});
 assert.equal(handleTranscriptTab(ev2, env.pane, env.doc), true);
 assert.equal(env.focused.at(-1).id, 'rail');
});

test('pending question and approval controls stay reachable even when scrolled above the viewport', () => {
 const env = makeEnv({
  items: [
   {id: 'rail', inPane: false, rect: {top: 100, bottom: 130, left: 0, right: 40, height: 30, width: 40}},
   {id: 'old-msg-btn', inPane: true, rect: {top: -500, bottom: -470, left: 50, right: 100, height: 30, width: 50}},
   {id: 'pending-opt-1', inPane: true, pending: true, rect: {top: 40, bottom: 80, left: 50, right: 200, height: 40, width: 150}},
   {id: 'pending-opt-2', inPane: true, pending: true, rect: {top: 160, bottom: 200, left: 50, right: 200, height: 40, width: 150}},
   {id: 'composer', inPane: false, tagName: 'DIV', isContentEditable: true, tabIndex: -1, rect: {top: 420, bottom: 480, left: 50, right: 500, height: 60, width: 450}},
  ],
  activeId: 'rail',
 });
 // Tab from rail skips old-msg-btn but lands on pending-opt-1 (allowing scroll into view since it's above fold).
 const ev = env.keyEvent({shiftKey: false});
 assert.equal(handleTranscriptTab(ev, env.pane, env.doc), true);
 assert.deepEqual(env.focused, [{id: 'pending-opt-1', preventScroll: false}]);

 // Shift+Tab from pending-opt-2 reaches pending-opt-1 (native Tab handles adjacent pending controls).
 env.doc.activeElement = env.byId.get('pending-opt-2');
 const ev2 = env.keyEvent({shiftKey: true});
 assert.equal(handleTranscriptTab(ev2, env.pane, env.doc), false);
});

test('explicit tabindex="-1" is excluded while implicit contenteditable tabIndex=-1 stays tabbable', () => {
 const editable = {
  isConnected: true, isContentEditable: true, tabIndex: -1, tagName: 'DIV',
  getAttribute: () => null, closest: () => null, getClientRects: () => [{top: 0, bottom: 20}],
 };
 const explicitNeg = {
  isConnected: true, isContentEditable: true, tabIndex: -1, tagName: 'DIV',
  getAttribute: name => name === 'tabindex' ? '-1' : null, closest: () => null, getClientRects: () => [{top: 0, bottom: 20}],
 };
 assert.equal(isTabbableElement(editable), true);
 assert.equal(isTabbableElement(explicitNeg), false);
});

test('skips transcript entirely when no controls are currently on screen', () => {
 const env = makeEnv({
  items: [
   {id: 'rail', inPane: false, rect: {top: 100, bottom: 130, left: 0, right: 40, height: 30, width: 40}},
   {id: 'msg-1-btn', inPane: true, rect: {top: -500, bottom: -470, left: 50, right: 100, height: 30, width: 50}},
   {id: 'msg-4-btn', inPane: true, rect: {top: 600, bottom: 630, left: 50, right: 100, height: 30, width: 50}},
   {id: 'composer', inPane: false, rect: {top: 420, bottom: 480, left: 50, right: 500, height: 60, width: 450}},
  ],
  activeId: 'composer',
 });
 assert.equal(handleTranscriptTab(env.keyEvent({shiftKey: true}), env.pane, env.doc), true);
 assert.equal(env.focused.at(-1).id, 'rail');

 env.doc.activeElement = env.byId.get('rail');
 assert.equal(handleTranscriptTab(env.keyEvent({shiftKey: false}), env.pane, env.doc), true);
 assert.equal(env.focused.at(-1).id, 'composer');
});

test('leaves Tab untouched when transcript does not overflow, event is prevented, or blocking overlay is open', () => {
 const shortEnv = makeEnv({
  scrollHeight: 280, clientHeight: 300,
  items: [
   {id: 'rail', inPane: false, rect: {top: 100, bottom: 130, left: 0, right: 40, height: 30, width: 40}},
   {id: 'msg-1-btn', inPane: true, rect: {top: 150, bottom: 180, left: 50, right: 100, height: 30, width: 50}},
   {id: 'composer', inPane: false, rect: {top: 420, bottom: 480, left: 50, right: 500, height: 60, width: 450}},
  ],
  activeId: 'composer',
 });
 assert.equal(handleTranscriptTab(shortEnv.keyEvent({shiftKey: true}), shortEnv.pane, shortEnv.doc), false);

 const modalEnv = makeEnv({
  blockingOverlay: true,
  items: [
   {id: 'rail', inPane: false, rect: {top: 100, bottom: 130, left: 0, right: 40, height: 30, width: 40}},
   {id: 'msg-1-btn', inPane: true, rect: {top: -500, bottom: -470, left: 50, right: 100, height: 30, width: 50}},
   {id: 'composer', inPane: false, rect: {top: 420, bottom: 480, left: 50, right: 500, height: 60, width: 450}},
  ],
  activeId: 'composer',
 });
 assert.equal(handleTranscriptTab(modalEnv.keyEvent({shiftKey: true}), modalEnv.pane, modalEnv.doc), false);
 assert.equal(handleTranscriptTab(modalEnv.keyEvent({shiftKey: true, defaultPrevented: true}), modalEnv.pane, modalEnv.doc), false);
});

test('header DOM order places navigation toggle before NativeComputerButton without CSS order:-1', () => {
 const jsx = readFileSync(new URL('../src/work-shell.jsx', import.meta.url), 'utf8');
 const css = readFileSync(new URL('../src/work-shell.css', import.meta.url), 'utf8');
 const navTogglePos = jsx.indexOf('id="navigation-toggle"');
 const computerPos = jsx.indexOf('<NativeComputerButton/>');
 assert.ok(navTogglePos > 0 && computerPos > 0 && navTogglePos < computerPos, 'navigation-toggle must precede NativeComputerButton in DOM');
 assert.doesNotMatch(css, /\.a-work-nav-toggle\{[^}]*order:\s*-1/);
});

test('badged icon buttons expand width across desktop, WCO, narrow and coarse-pointer rules', () => {
 const refCss = readFileSync(new URL('../src/reference.css', import.meta.url), 'utf8');
 const wcoCss = readFileSync(new URL('../src/window-controls-overlay.css', import.meta.url), 'utf8');
 const wsCss = readFileSync(new URL('../src/work-shell.css', import.meta.url), 'utf8');
 assert.match(refCss, /\.a-icon:has\(>\s*\.a-attention-badge\)\s*\{[^}]*width:\s*auto/);
 assert.match(refCss, /#amp-one \.a-icon:has\(> \.a-attention-badge\)\s*\{\s*min-width:\s*44px/);
 assert.match(wcoCss, /\.a-icon:has\(>\s*\.a-attention-badge\)\s*\{[^}]*width:\s*auto!important/);
 assert.match(wsCss, /\.a-work-header \.a-icon:has\(>\s*\.a-attention-badge\)\{width:auto;min-width:44px;padding-inline:7px\}/);
});

test('draft image attachment renders a single preview button instead of split thumbnail and label buttons', () => {
 const jsx = readFileSync(new URL('../src/chat-controls.jsx', import.meta.url), 'utf8');
 const start = jsx.indexOf(':isImage?');
 const end = jsx.indexOf(':<><Paperclip/>', start);
 assert.ok(start > 0 && end > start);
 const branch = jsx.slice(start, end);
 assert.equal((branch.match(/<button\b/g) || []).length, 1, 'draft image preview should be one focus target');
 assert.match(branch, /a-attachment-preview-button a-attachment-preview-name/);
});

test('defers to native Tab within the same inline form even when the next button is clipped, and keeps horizontally-scrolled table links reachable', () => {
 const formMembers = [];
 const editForm = {contains: el => formMembers.includes(el)};
 const env = makeEnv({
  items: [
   {id: 'rail', inPane: false, rect: {top: 100, bottom: 130, left: 0, right: 40, height: 30, width: 40}},
   {id: 'old-msg', inPane: true, rect: {top: -500, bottom: -470, left: 50, right: 100, height: 30, width: 50}},
   {id: 'table-link-wide', inPane: true, tableScroll: {left: 50, right: 400}, rect: {top: 160, bottom: 184, left: 430, right: 550, height: 24, width: 120}},
   {id: 'edit-textarea', inPane: true, form: editForm, rect: {top: 220, bottom: 320, left: 50, right: 500, height: 100, width: 450}},
   {id: 'edit-cancel-clipped', inPane: true, form: editForm, rect: {top: 380, bottom: 419, left: 50, right: 130, height: 39, width: 80}},
   {id: 'composer', inPane: false, tagName: 'DIV', isContentEditable: true, tabIndex: -1, rect: {top: 420, bottom: 480, left: 50, right: 500, height: 60, width: 450}},
  ],
  activeId: 'rail',
 });
 formMembers.push(env.byId.get('edit-textarea'), env.byId.get('edit-cancel-clipped'));

 // Tab from rail lands on the horizontally-scrolled table link (vertically in view).
 const ev1 = env.keyEvent({shiftKey: false});
 assert.equal(handleTranscriptTab(ev1, env.pane, env.doc), true);
 assert.deepEqual(env.focused.at(-1), {id: 'table-link-wide', preventScroll: false});

 // Inside editForm, Tab from textarea to clipped Cancel button defers to native Tab instead of skipping Cancel.
 env.doc.activeElement = env.byId.get('edit-textarea');
 const ev2 = env.keyEvent({shiftKey: false});
 assert.equal(handleTranscriptTab(ev2, env.pane, env.doc), false);
 assert.equal(ev2.defaultPrevented, false);
});

test('preserves Tab and Shift+Tab inside an overflowing conversation-trouble notice', () => {
 const env = makeEnv({
  paneRect: {top: 100, bottom: 500, left: 0, right: 320, height: 400, width: 320},
  scrollHeight: 1600,
  clientHeight: 400,
  items: [
   {id: 'old-msg', inPane: true, rect: {top: -300, bottom: -270, left: 10, right: 100, height: 30, width: 90}},
   {id: 'trouble-summary', inPane: true, trouble: true, tagName: 'SUMMARY', rect: {top: 430, bottom: 474, left: 20, right: 200, height: 44, width: 180}},
   {id: 'trouble-tech', inPane: true, trouble: true, rect: {top: 520, bottom: 564, left: 20, right: 180, height: 44, width: 160}},
   {id: 'trouble-report', inPane: true, trouble: true, rect: {top: 572, bottom: 616, left: 20, right: 180, height: 44, width: 160}},
   {id: 'trouble-dismiss', inPane: true, trouble: true, rect: {top: 270, bottom: 314, left: 256, right: 300, height: 44, width: 44}},
   {id: 'composer', inPane: false, tagName: 'DIV', isContentEditable: true, tabIndex: -1, rect: {top: 520, bottom: 580, left: 10, right: 310, height: 60, width: 300}},
  ],
  activeId: 'trouble-summary',
 });

 // Forward Tab from Details & reporting summary yields to native Tab so the notice scrolls to Technical details
 const fwd1 = env.keyEvent({shiftKey: false});
 assert.equal(handleTranscriptTab(fwd1, env.pane, env.doc), false);
 assert.equal(fwd1.defaultPrevented, false);

 // Forward Tab from Technical details yields to native Tab for Report a problem
 env.doc.activeElement = env.byId.get('trouble-tech');
 const fwd2 = env.keyEvent({shiftKey: false});
 assert.equal(handleTranscriptTab(fwd2, env.pane, env.doc), false);
 assert.equal(fwd2.defaultPrevented, false);

 // Reverse Shift+Tab from Dismiss yields to native Shift+Tab for Report a problem
 env.doc.activeElement = env.byId.get('trouble-dismiss');
 const rev = env.keyEvent({shiftKey: true});
 assert.equal(handleTranscriptTab(rev, env.pane, env.doc), false);
 assert.equal(rev.defaultPrevented, false);
});
