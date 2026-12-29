import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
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

function createFakeViewportEnv({ innerHeight = 844, visualHeight = 844, offsetTop = 0, scale = 1 } = {}) {
 const viewport = Object.assign(new EventTarget(), { height: visualHeight, offsetTop, scale });
 const frames = [];
 const win = Object.assign(new EventTarget(), {
  innerHeight,
  visualViewport: viewport,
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
 return { win, doc, root, viewport, props, flushFrames };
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

test('createTouchSubmitController submits on touch tap even when blur shifts layout and prevents double submit', () => {
 const win = new EventTarget();
 const button = { disabled: false, ownerDocument: { defaultView: win } };
 let time = 1000;
 let submits = 0;
 let canSubmit = true;
 const ctrl = createTouchSubmitController({
  canSubmit: () => canSubmit,
  onSubmit: () => { submits++; },
  now: () => time,
 });

 // 1. Touch tap followed by blur/layout shift (NO compatibility click arrives).
 assert.equal(ctrl.onPointerDown({ pointerType: 'touch', isPrimary: true, pointerId: 1, clientX: 350, clientY: 400, currentTarget: button }), true);
 // Layout shifts button away; pointerup still arrives on window at original coordinates.
 win.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 1, clientX: 352, clientY: 401 }));
 assert.equal(submits, 1);

 // 2. Touch tap WITH compatibility click arriving 20ms later (must NOT double submit or trigger secondary role).
 time += 500;
 assert.equal(ctrl.onPointerDown({ pointerType: 'touch', isPrimary: true, pointerId: 2, clientX: 350, clientY: 400, currentTarget: button }), true);
 win.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 2, clientX: 350, clientY: 400 }));
 assert.equal(submits, 2);
 // Button role might now have flipped (e.g. from Send to Voice) -> canSubmit is now false.
 canSubmit = false;
 time += 20;
 let prevented = false;
 let stopped = false;
 const suppressed = ctrl.onClick({
  preventDefault() { prevented = true; },
  stopPropagation() { stopped = true; },
 });
 assert.equal(suppressed, true);
 assert.equal(prevented, true);
 assert.equal(stopped, true);
 assert.equal(submits, 2);

 // 3. Subsequent ordinary click (after suppression cleared) passes through.
 canSubmit = true;
 assert.equal(ctrl.onClick({ preventDefault() {}, stopPropagation() {} }), false);

 // 4. Touch drag beyond tapSlop (> 16px) does NOT submit.
 assert.equal(ctrl.onPointerDown({ pointerType: 'touch', isPrimary: true, pointerId: 3, clientX: 350, clientY: 400, currentTarget: button }), true);
 win.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 3, clientX: 350, clientY: 370 }));
 assert.equal(submits, 2);

 // 5. pointercancel cancels pending touch tap.
 assert.equal(ctrl.onPointerDown({ pointerType: 'touch', isPrimary: true, pointerId: 4, clientX: 350, clientY: 400, currentTarget: button }), true);
 win.dispatchEvent(Object.assign(new Event('pointercancel'), { pointerId: 4 }));
 win.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 4, clientX: 350, clientY: 400 }));
 assert.equal(submits, 2);

 // 6. Desktop mouse pointerdown does NOT arm touch submit; onMouseDown prevents blur.
 assert.equal(ctrl.onPointerDown({ pointerType: 'mouse', isPrimary: true, pointerId: 5, clientX: 350, clientY: 400, currentTarget: button }), false);
 let mouseDownPrevented = false;
 ctrl.onMouseDown({ currentTarget: button, preventDefault() { mouseDownPrevented = true; } });
 assert.equal(mouseDownPrevented, true);

 // 7. Rapid second tap clears leftover suppression from a layout-shifted first tap.
 time += 100;
 assert.equal(ctrl.onPointerDown({ pointerType: 'touch', isPrimary: true, pointerId: 6, clientX: 350, clientY: 400, currentTarget: button }), true);
 win.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 6, clientX: 350, clientY: 400 }));
 assert.equal(submits, 3);
 time += 50;
 assert.equal(ctrl.onPointerDown({ pointerType: 'touch', isPrimary: true, pointerId: 7, clientX: 350, clientY: 400, currentTarget: button }), true);
 win.dispatchEvent(Object.assign(new Event('pointerup'), { pointerId: 7, clientX: 350, clientY: 400 }));
 assert.equal(submits, 4);

 ctrl.dispose();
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
