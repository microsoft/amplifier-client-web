import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
import {
 KEYBOARD_INSET_THRESHOLD,
 KEYBOARD_FOCUSED_INSET_THRESHOLD,
 isEditableElement,
 computeViewportMetrics,
 revealFocusedInput,
 bindMobileViewport,
 createTouchSubmitController,
} from '../src/mobile-viewport.js';

test('computeViewportMetrics returns inactive when visual viewport matches layout viewport', () => {
 assert.deepEqual(
  computeViewportMetrics({ innerHeight: 844, visualHeight: 844, offsetTop: 0, scale: 1 }),
  { active: false, keyboardOpen: false, height: null, top: null, keyboardInset: 0 },
 );
});

test('computeViewportMetrics detects shrunk visual viewport for mobile soft keyboard', () => {
 assert.deepEqual(
  computeViewportMetrics({ innerHeight: 844, visualHeight: 460, offsetTop: 0, scale: 1 }),
  { active: true, keyboardOpen: true, height: 460, top: 0, keyboardInset: 384 },
 );
});

test('computeViewportMetrics tracks iOS Safari panned offsetTop and clamps rubber-band overscroll', () => {
 assert.deepEqual(
  computeViewportMetrics({ innerHeight: 844, visualHeight: 504, offsetTop: 340, scale: 1 }),
  { active: true, keyboardOpen: true, height: 504, top: 340, keyboardInset: 340 },
 );
 // Negative rubber-band overscroll clamps to 0; excess offsetTop clamps to layoutHeight - visualHeight.
 assert.equal(
  computeViewportMetrics({ innerHeight: 844, visualHeight: 504, offsetTop: -24, scale: 1 }).top,
  0,
 );
 assert.equal(
  computeViewportMetrics({ innerHeight: 844, visualHeight: 504, offsetTop: 420, scale: 1 }).top,
  340,
 );
});

test('computeViewportMetrics ignores pinch-zoomed viewports', () => {
 assert.deepEqual(
  computeViewportMetrics({ innerHeight: 844, visualHeight: 422, offsetTop: 100, scale: 2 }),
  { active: false, keyboardOpen: false, height: null, top: null, keyboardInset: 0 },
 );
});

test('computeViewportMetrics uses focused threshold only when an editable field is focused', () => {
 const shrink = KEYBOARD_FOCUSED_INSET_THRESHOLD + 8;
 assert.ok(shrink < KEYBOARD_INSET_THRESHOLD);
 assert.equal(
  computeViewportMetrics({ innerHeight: 800, visualHeight: 800 - shrink, editableFocused: false }).keyboardOpen,
  false,
 );
 assert.equal(
  computeViewportMetrics({ innerHeight: 800, visualHeight: 800 - shrink, editableFocused: true }).keyboardOpen,
  true,
 );
});

test('isEditableElement identifies text inputs, textareas, selects, and contenteditable editors', () => {
 assert.equal(isEditableElement({ tagName: 'TEXTAREA' }), true);
 assert.equal(isEditableElement({ tagName: 'SELECT' }), true);
 assert.equal(isEditableElement({ tagName: 'INPUT', type: 'text' }), true);
 assert.equal(isEditableElement({ tagName: 'INPUT', type: 'search' }), true);
 assert.equal(isEditableElement({ tagName: 'INPUT', type: 'checkbox' }), false);
 assert.equal(isEditableElement({ tagName: 'INPUT', type: 'button' }), false);
 assert.equal(isEditableElement({ tagName: 'DIV', getAttribute: name => name === 'contenteditable' ? 'true' : null }), true);
 assert.equal(isEditableElement({ tagName: 'DIV', getAttribute: name => name === 'role' ? 'textbox' : null }), true);
 assert.equal(isEditableElement({ tagName: 'BUTTON', getAttribute: () => null }), false);
});

function createFakeViewportEnv({ innerHeight = 844, visualHeight = 844, offsetTop = 0, scale = 1, coarsePointer = false } = {}) {
 const viewport = Object.assign(new EventTarget(), { height: visualHeight, offsetTop, scale });
 const frames = [];
 const win = Object.assign(new EventTarget(), {
  innerHeight,
  visualViewport: viewport,
  matchMedia(query) { return { matches: query === '(pointer: coarse)' ? coarsePointer : false }; },
  requestAnimationFrame(cb) { const id = frames.length + 1; frames.push({ id, cb, cancelled: false }); return id; },
  cancelAnimationFrame(id) { const item = frames.find(f => f.id === id); if (item) item.cancelled = true; },
  getComputedStyle(node) { return node._style || { overflowY: 'visible' }; },
 });
 const props = new Map();
 const root = Object.assign(new EventTarget(), {
  parentElement: { clientHeight: innerHeight },
  dataset: {},
  style: {
   setProperty(k, v) { props.set(k, v); },
   getPropertyValue(k) { return props.get(k) || ''; },
   removeProperty(k) { props.delete(k); },
  },
  contains(node) { return !!node && (node === root || node._inRoot === true); },
 });
 const doc = { defaultView: win, activeElement: null };
 root.ownerDocument = doc;
 const flushFrames = () => {
  while (frames.length) {
   const next = frames.shift();
   if (!next.cancelled) next.cb();
  }
 };
 return { win, doc, root, viewport, props, frames, flushFrames };
}

test('bindMobileViewport syncs visualViewport resize/scroll and restores cleanly on dismissal and dispose', () => {
 const env = createFakeViewportEnv({ innerHeight: 844, visualHeight: 844, offsetTop: 0 });
 const dispose = bindMobileViewport(env.root);

 // Initial full viewport: no inline overrides.
 assert.equal(env.props.get('--a-viewport-height'), undefined);
 assert.equal(env.root.dataset.viewportActive, undefined);
 assert.equal(env.root.dataset.keyboardOpen, undefined);

 // Keyboard opens (height shrinks to 450).
 env.viewport.height = 450;
 env.viewport.dispatchEvent(new Event('resize'));
 assert.equal(env.props.get('--a-viewport-height'), '450px');
 assert.equal(env.props.get('--a-viewport-top'), '0px');
 assert.equal(env.props.get('--a-keyboard-inset'), '394px');
 assert.equal(env.root.dataset.viewportActive, 'true');
 assert.equal(env.root.dataset.keyboardOpen, 'true');

 // iOS pans visualViewport offsetTop.
 env.viewport.offsetTop = 200;
 env.viewport.dispatchEvent(new Event('scroll'));
 assert.equal(env.props.get('--a-viewport-top'), '200px');

 // Keyboard closes.
 env.viewport.height = 844;
 env.viewport.offsetTop = 0;
 env.viewport.dispatchEvent(new Event('resize'));
 assert.equal(env.props.get('--a-viewport-height'), undefined);
 assert.equal(env.props.get('--a-viewport-top'), undefined);
 assert.equal(env.root.dataset.viewportActive, undefined);
 assert.equal(env.root.dataset.keyboardOpen, undefined);

 // Dispose removes listeners and properties.
 env.viewport.height = 420;
 env.viewport.dispatchEvent(new Event('resize'));
 assert.equal(env.root.dataset.viewportActive, 'true');
 dispose();
 assert.equal(env.props.size, 0);
 assert.equal(env.root.dataset.viewportActive, undefined);
 assert.equal(env.root.dataset.keyboardOpen, undefined);
 env.viewport.height = 380;
 env.viewport.dispatchEvent(new Event('resize'));
 assert.equal(env.props.size, 0);
});

test('revealFocusedInput scrolls obscured inline/dialog inputs into view without disturbing composer or visible inputs', () => {
 const env = createFakeViewportEnv({ innerHeight: 844, visualHeight: 440, offsetTop: 0 });
 const scroller = {
  parentElement: env.root,
  _style: { overflowY: 'auto' },
  scrollHeight: 900,
  clientHeight: 380,
  scrollTop: 0,
  getBoundingClientRect: () => ({ top: 52, bottom: 432, height: 380 }),
 };
 const field = {
  tagName: 'TEXTAREA',
  _inRoot: true,
  parentElement: scroller,
  closest: () => null,
  getBoundingClientRect: () => ({ top: 460, bottom: 520, height: 60 }),
 };
 env.doc.activeElement = field;

 assert.equal(revealFocusedInput(env.root, env.win), true);
 // field.bottom (520) - (visibleBottom 432 - 16) = 104
 assert.equal(scroller.scrollTop, 104);

 // Already visible input is untouched.
 field.getBoundingClientRect = () => ({ top: 200, bottom: 260, height: 60 });
 assert.equal(revealFocusedInput(env.root, env.win), false);
 assert.equal(scroller.scrollTop, 104);

 // Main composer input is left to composer's own caret reveal.
 field.closest = sel => sel === '.a-composer' ? {} : null;
 field.getBoundingClientRect = () => ({ top: 460, bottom: 520, height: 60 });
 assert.equal(revealFocusedInput(env.root, env.win), false);
});

test('revealFocusedInput is suppressed during pinch-zoom and on desktop fine-pointer viewports', () => {
 // 1. Pinch-zoomed mobile viewport (scale = 1.5) must NEVER auto-scroll focused inputs.
 const zoomed = createFakeViewportEnv({ innerHeight: 844, visualHeight: 440, offsetTop: 0, scale: 1.5, coarsePointer: true });
 zoomed.root.dataset.keyboardOpen = 'true';
 zoomed.root.dataset.viewportActive = 'true';
 const zoomedScroller = {
  parentElement: zoomed.root,
  _style: { overflowY: 'auto' },
  scrollHeight: 900,
  clientHeight: 380,
  scrollTop: 10,
  getBoundingClientRect: () => ({ top: 52, bottom: 432, height: 380 }),
 };
 zoomed.doc.activeElement = {
  tagName: 'TEXTAREA',
  _inRoot: true,
  parentElement: zoomedScroller,
  closest: () => null,
  getBoundingClientRect: () => ({ top: 460, bottom: 520, height: 60 }),
 };
 assert.equal(revealFocusedInput(zoomed.root, zoomed.win), false);
 assert.equal(zoomedScroller.scrollTop, 10);

 // 2. Desktop fine-pointer viewport with inactive visualViewport must NOT scroll on focus/resize.
 const desktop = createFakeViewportEnv({ innerHeight: 900, visualHeight: 900, offsetTop: 0, scale: 1, coarsePointer: false });
 const desktopScroller = {
  parentElement: desktop.root,
  _style: { overflowY: 'auto' },
  scrollHeight: 1200,
  clientHeight: 500,
  scrollTop: 0,
  getBoundingClientRect: () => ({ top: 52, bottom: 552, height: 500 }),
 };
 const desktopField = {
  tagName: 'TEXTAREA',
  _inRoot: true,
  parentElement: desktopScroller,
  closest: () => null,
  getBoundingClientRect: () => ({ top: 580, bottom: 640, height: 60 }),
 };
 desktop.doc.activeElement = desktopField;
 assert.equal(revealFocusedInput(desktop.root, desktop.win), false);
 assert.equal(desktopScroller.scrollTop, 0);

 const disposeDesktop = bindMobileViewport(desktop.root);
 const focusInEvent = new Event('focusin');
 Object.defineProperty(focusInEvent, 'target', { value: desktopField });
 desktop.root.dispatchEvent(focusInEvent);
 desktop.win.dispatchEvent(new Event('resize'));
 assert.equal(desktop.frames.length, 0);
 desktop.flushFrames();
 assert.equal(desktopScroller.scrollTop, 0);
 disposeDesktop();

 // 3. Android resizes-content (coarse pointer, scale = 1, innerHeight === visualHeight) still reveals.
 const android = createFakeViewportEnv({ innerHeight: 440, visualHeight: 440, offsetTop: 0, scale: 1, coarsePointer: true });
 const androidScroller = {
  parentElement: android.root,
  _style: { overflowY: 'auto' },
  scrollHeight: 900,
  clientHeight: 380,
  scrollTop: 0,
  getBoundingClientRect: () => ({ top: 52, bottom: 432, height: 380 }),
 };
 android.doc.activeElement = {
  tagName: 'TEXTAREA',
  _inRoot: true,
  parentElement: androidScroller,
  closest: () => null,
  getBoundingClientRect: () => ({ top: 460, bottom: 520, height: 60 }),
 };
 assert.equal(revealFocusedInput(android.root, android.win), true);
 assert.equal(androidScroller.scrollTop, 104);
});

test('createTouchSubmitController uses gesture-bound suppression for delayed compat clicks without swallowing keyboard activation', () => {
 const win = new EventTarget();
 const button = { disabled: false, ownerDocument: { defaultView: win } };
 let submits = 0;
 let canSubmit = true;
 const ctrl = createTouchSubmitController({
  canSubmit: () => canSubmit,
  onSubmit: () => { submits++; },
 });

 // 1. Touch tap followed by blur/layout shift (NO compatibility click arrives).
 assert.equal(ctrl.onPointerDown({ pointerType: 'touch', isPrimary: true, pointerId: 1, clientX: 350, clientY: 400, currentTarget: button }), true);
 // Layout shifts button away; pointerup still arrives on window at original coordinates.
 win.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 1, clientX: 352, clientY: 401 }));
 assert.equal(submits, 1);

 // 2. Delayed compatibility click (>500ms later, no timer expiry!) is STILL suppressed
 //    so it can never invoke a repurposed Stop / call.start button.
 assert.equal(ctrl.onPointerDown({ pointerType: 'touch', isPrimary: true, pointerId: 2, clientX: 350, clientY: 400, currentTarget: button }), true);
 win.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 2, clientX: 350, clientY: 400 }));
 assert.equal(submits, 2);
 // Button role flips (e.g. Send -> Stop or Voice call.start) -> canSubmit is now false.
 canSubmit = false;
 let prevented = false;
 let stopped = false;
 const suppressed = ctrl.onClick({
  detail: 1,
  nativeEvent: { pointerType: 'touch', detail: 1 },
  preventDefault() { prevented = true; },
  stopPropagation() { stopped = true; },
 });
 assert.equal(suppressed, true);
 assert.equal(prevented, true);
 assert.equal(stopped, true);
 assert.equal(submits, 2);

 // 3. Subsequent ordinary click (after the single trailing compat click was consumed) passes through.
 canSubmit = true;
 assert.equal(ctrl.onClick({ detail: 1, preventDefault() {}, stopPropagation() {} }), false);

 // 4. Immediate keyboard activation (Enter/Space) right after touch submit is NOT swallowed:
 //    both when window keydown fires first AND on a direct detail===0 / pointerType==='' click.
 assert.equal(ctrl.onPointerDown({ pointerType: 'touch', isPrimary: true, pointerId: 20, clientX: 350, clientY: 400, currentTarget: button }), true);
 win.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 20, clientX: 350, clientY: 400 }));
 assert.equal(submits, 3);
 // 4a. Window keydown (Enter/Space) deterministically clears pending suppression before click.
 win.dispatchEvent(Object.assign(new Event('keydown'), { key: 'Enter' }));
 assert.equal(ctrl.onClick({ detail: 0, pointerType: '', preventDefault() {}, stopPropagation() {} }), false);

 // 4b. Direct keyboard/AT click (detail === 0, pointerType === '') without prior keydown is also never suppressed.
 assert.equal(ctrl.onPointerDown({ pointerType: 'touch', isPrimary: true, pointerId: 21, clientX: 350, clientY: 400, currentTarget: button }), true);
 win.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 21, clientX: 350, clientY: 400 }));
 assert.equal(submits, 4);
 let kbPrevented = false;
 assert.equal(ctrl.onClick({
  detail: 0,
  nativeEvent: { pointerType: '', detail: 0 },
  preventDefault() { kbPrevented = true; },
  stopPropagation() {},
 }), false);
 assert.equal(kbPrevented, false);

 // 4c. Next window pointerdown (e.g. tapping the repurposed Stop/Voice button after a no-click shift) clears suppression.
 assert.equal(ctrl.onPointerDown({ pointerType: 'touch', isPrimary: true, pointerId: 22, clientX: 350, clientY: 400, currentTarget: button }), true);
 win.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 22, clientX: 350, clientY: 400 }));
 assert.equal(submits, 5);
 win.dispatchEvent(Object.assign(new Event('pointerdown'), { pointerType: 'touch', pointerId: 23 }));
 assert.equal(ctrl.onClick({ detail: 1, pointerType: 'touch', preventDefault() {}, stopPropagation() {} }), false);

 // 5. Touch drag beyond tapSlop (> 16px) does NOT submit and does NOT arm suppression.
 assert.equal(ctrl.onPointerDown({ pointerType: 'touch', isPrimary: true, pointerId: 3, clientX: 350, clientY: 400, currentTarget: button }), true);
 win.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 3, clientX: 350, clientY: 370 }));
 assert.equal(submits, 5);
 assert.equal(ctrl.onClick({ detail: 1, pointerType: 'touch', preventDefault() {}, stopPropagation() {} }), false);

 // 6. pointercancel cancels pending touch tap.
 assert.equal(ctrl.onPointerDown({ pointerType: 'touch', isPrimary: true, pointerId: 4, clientX: 350, clientY: 400, currentTarget: button }), true);
 win.dispatchEvent(Object.assign(new Event('pointercancel'), { pointerId: 4 }));
 win.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 4, clientX: 350, clientY: 400 }));
 assert.equal(submits, 5);

 // 7. Desktop mouse pointerdown does NOT arm touch submit; onMouseDown prevents blur.
 assert.equal(ctrl.onPointerDown({ pointerType: 'mouse', isPrimary: true, pointerId: 5, clientX: 350, clientY: 400, currentTarget: button }), false);
 let mouseDownPrevented = false;
 ctrl.onMouseDown({ currentTarget: button, preventDefault() { mouseDownPrevented = true; } });
 assert.equal(mouseDownPrevented, true);

 // 8. Rapid second tap clears leftover suppression from a layout-shifted first tap.
 assert.equal(ctrl.onPointerDown({ pointerType: 'touch', isPrimary: true, pointerId: 6, clientX: 350, clientY: 400, currentTarget: button }), true);
 win.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 6, clientX: 350, clientY: 400 }));
 assert.equal(submits, 6);
 assert.equal(ctrl.onPointerDown({ pointerType: 'touch', isPrimary: true, pointerId: 7, clientX: 350, clientY: 400, currentTarget: button }), true);
 win.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 7, clientX: 350, clientY: 400 }));
 assert.equal(submits, 7);

 ctrl.dispose();
});

test('QuestionCompose passes flushed IME composition text directly into submitted question answer', async () => {
 const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true, include: [] },
  plugins: [{
   name: 'question-flush-domless',
   enforce: 'pre',
   resolveId(source, importer) {
    if (source === './markdown-composer.jsx' && importer?.endsWith('/src/question-compose.jsx')) return '\0flush-test-editor';
    if (['./api', './api.js'].includes(source) && /\/src\/(questions|question-compose)\.jsx$/.test(importer || '')) return '\0flush-test-auth';
   },
   load(id) {
    if (id === '\0flush-test-editor') {
     return `import React from 'react';
export function MarkdownComposer(props){
 if(props.controlRef){
  props.controlRef.current={
   flush:({commitComposition}={})=>{
    globalThis.__questionFlushCalls.push({commitComposition});
    return {text:globalThis.__questionFlushedText,document:null};
   },
  };
 }
 return React.createElement('textarea',{...props,onChange:event=>props.onChange(event.target.value,null)});
}`;
    }
    if (id === '\0flush-test-auth') {
     return `export const clientResume=()=>null;export const authenticationBoundary=()=>globalThis.__questionFlushAuth;export const captureReviewMutation=()=>({generation:0});export const assertReviewMutationCurrent=()=>{};export const onAuthenticationChange=()=>()=>{};export const onAuthenticationBaseline=()=>()=>{};`;
    }
   },
  }],
 });
 const prevAct = globalThis.IS_REACT_ACT_ENVIRONMENT;
 const prevStorage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
 globalThis.IS_REACT_ACT_ENVIRONMENT = true;
 globalThis.__questionFlushAuth = { generation: 0, baseline: { host: 'host', scope: 'account', generation: 0 } };
 globalThis.__questionFlushCalls = [];
 globalThis.__questionFlushedText = 'Draft with IME committed word';
 const storageMap = new Map();
 Object.defineProperty(globalThis, 'sessionStorage', {
  configurable: true,
  value: {
   getItem: k => storageMap.get(k) ?? null,
   setItem: (k, v) => storageMap.set(k, String(v)),
   removeItem: k => storageMap.delete(k),
  },
 });
 try {
  const { Questions } = await server.ssrLoadModule('/src/questions.jsx');
  const calls = [];
  const dispatch = async (name, args, meta) => {
   calls.push({ name, args, meta });
   return { accepted: true };
  };
  const question = { id: 'q-flush', revision: 1, contentRevision: 1, status: 'pending', prompt: 'Enter your answer', required: true, allowFreeText: true, options: [] };
  const state = { client: { id: 'client', hostInstanceId: 'host', historyScope: 'account' } };
  let root;
  await act(async () => {
   root = create(React.createElement(Questions, {
    state,
    session: { id: 'chat-q', externalAgent: { id: 'ext' }, questions: [question] },
    dispatch,
   }));
  });
  const editor = root.root.findByType('textarea');
  await act(async () => {
   editor.props.onChange({ target: { value: 'Draft with' } });
  });
  const submitBtn = root.root.findByProps({ 'data-action': 'question.answer' });
  const win = new EventTarget();
  const fakeButton = { disabled: false, ownerDocument: { defaultView: win } };
  await act(async () => {
   submitBtn.props.onPointerDown({
    pointerType: 'touch',
    isPrimary: true,
    pointerId: 9,
    clientX: 100,
    clientY: 100,
    currentTarget: fakeButton,
   });
   win.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 9, clientX: 100, clientY: 100 }));
  });
  assert.equal(globalThis.__questionFlushCalls.length, 1);
  assert.deepEqual(globalThis.__questionFlushCalls[0], { commitComposition: true });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, 'question.answer');
  assert.equal(calls[0].args.text, 'Draft with IME committed word', 'Submitted answer must contain flushed composition text, not stale React state');
  await act(async () => root.unmount());

  // Also verify form onSubmit (desktop mouse click / keyboard Enter) flushes and submits committed composition text.
  calls.length = 0;
  globalThis.__questionFlushCalls.length = 0;
  globalThis.__questionFlushedText = 'Form submit flushed composition';
  await act(async () => {
   root = create(React.createElement(Questions, {
    state,
    session: { id: 'chat-q2', externalAgent: { id: 'ext' }, questions: [{ ...question, id: 'q-flush-form' }] },
    dispatch,
   }));
  });
  await act(async () => {
   root.root.findByType('textarea').props.onChange({ target: { value: 'Form submit' } });
  });
  await act(async () => {
   root.root.findByType('form').props.onSubmit({ preventDefault() {} });
  });
  assert.equal(globalThis.__questionFlushCalls.length, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].args.text, 'Form submit flushed composition');
  await act(async () => root.unmount());
 } finally {
  if (prevStorage) Object.defineProperty(globalThis, 'sessionStorage', prevStorage);
  else delete globalThis.sessionStorage;
  globalThis.IS_REACT_ACT_ENVIRONMENT = prevAct;
  delete globalThis.__questionFlushAuth;
  delete globalThis.__questionFlushCalls;
  delete globalThis.__questionFlushedText;
  await server.close();
 }
});

test('index.html, CSS, and composer wire mobile keyboard viewport and touch-submit contracts', () => {
 const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
 const refreshCss = readFileSync(new URL('../src/main-refresh.css', import.meta.url), 'utf8');
 const composerCss = readFileSync(new URL('../src/compact-composer.css', import.meta.url), 'utf8');
 const mainJsx = readFileSync(new URL('../src/main.jsx', import.meta.url), 'utf8');
 assert.match(html, /interactive-widget=resizes-content/);
 assert.match(refreshCss, /--a-viewport-height/);
 assert.match(refreshCss, /--a-viewport-top/);
 assert.match(refreshCss, /data-keyboard-open="true"\]\s+\.a-composer\{margin-bottom:8px\}/);
 assert.match(composerCss, /#amp-one \.a-compact-composer button\{touch-action:manipulation\}/);
 assert.match(mainJsx, /bindMobileViewport\(overlayRoot\)/);
 assert.match(mainJsx, /composerControl\.current\?\.flush\?\.\(\{commitComposition:true\}\)/);
});
