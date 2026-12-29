// Mobile virtual-keyboard viewport synchronization and blur-safe touch submit.
// Keeps the app shell, modal dialogs and focused inputs inside the visible area
// above mobile soft keyboards (iOS Safari, iOS PWA, Android Chrome) without
// altering desktop layouts or fighting normal message scrollback.

export const KEYBOARD_INSET_THRESHOLD = 100;
export const KEYBOARD_FOCUSED_INSET_THRESHOLD = 60;

const NON_TEXT_INPUT_TYPES = new Set([
 'button', 'checkbox', 'color', 'file', 'hidden',
 'image', 'radio', 'range', 'reset', 'submit',
]);

export function isEditableElement(node) {
 if (!node || typeof node.tagName !== 'string') return false;
 const tag = node.tagName.toUpperCase();
 if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
 if (tag === 'INPUT') {
  const type = String(node.type || 'text').toLowerCase();
  return !NON_TEXT_INPUT_TYPES.has(type);
 }
 const ce = node.getAttribute?.('contenteditable');
 if (ce === '' || ce === 'true' || ce === 'plaintext-only') return true;
 if (node.getAttribute?.('role') === 'textbox') return true;
 return false;
}

export function computeViewportMetrics({
 innerHeight = 0,
 visualHeight = 0,
 offsetTop = 0,
 scale = 1,
 parentHeight = innerHeight,
 editableFocused = false,
} = {}) {
 if (Number.isFinite(scale) && Math.abs(scale - 1) > 0.01) {
  return { active: false, keyboardOpen: false, height: null, top: null, keyboardInset: 0 };
 }
 if (!Number.isFinite(visualHeight) || visualHeight <= 0) {
  return { active: false, keyboardOpen: false, height: null, top: null, keyboardInset: 0 };
 }
 const layoutHeight = Number.isFinite(innerHeight) && innerHeight > 0 ? innerHeight : visualHeight;
 const containerHeight = Number.isFinite(parentHeight) && parentHeight > 0
  ? Math.max(layoutHeight, parentHeight)
  : layoutHeight;
 const height = Math.round(visualHeight);
 const rawOffset = Number.isFinite(offsetTop) ? offsetTop : 0;
 const top = Math.max(0, Math.min(Math.round(rawOffset), Math.max(0, Math.round(containerHeight) - height)));
 const keyboardInset = Math.max(0, Math.round(layoutHeight - visualHeight));
 const active = keyboardInset > 1 || top > 1;
 const keyboardOpen = keyboardInset >= KEYBOARD_INSET_THRESHOLD
  || (editableFocused && keyboardInset >= KEYBOARD_FOCUSED_INSET_THRESHOLD);
 return {
  active,
  keyboardOpen,
  height: active ? height : null,
  top: active ? top : null,
  keyboardInset,
 };
}

function findScrollContainer(element, root, win) {
 for (let cur = element?.parentElement; cur && cur !== root.parentElement; cur = cur.parentElement) {
  const style = win.getComputedStyle?.(cur);
  const overflowY = style?.overflowY || '';
  if ((overflowY === 'auto' || overflowY === 'scroll') && cur.scrollHeight > cur.clientHeight + 1) {
   return cur;
  }
  if (cur === root) break;
 }
 return null;
}

const ZOOM_SCALE_TOLERANCE = 0.02;

function isViewportZoomed(viewport) {
 const scale = viewport?.scale ?? 1;
 return Number.isFinite(scale) && Math.abs(scale - 1) > ZOOM_SCALE_TOLERANCE;
}

function isCoarsePointer(win) {
 try {
  return !!win?.matchMedia?.('(pointer: coarse)')?.matches;
 } catch {
  return false;
 }
}

function isTouchCompatClick(event) {
 if (!event) return false;
 const native = event.nativeEvent || event;
 const pointerType = event.pointerType !== undefined ? event.pointerType : native.pointerType;
 if (pointerType === 'touch' || pointerType === 'pen') return true;
 if (pointerType !== undefined) return false;
 const detail = typeof event.detail === 'number' ? event.detail : native.detail;
 return typeof detail === 'number' && detail > 0;
}

export function revealFocusedInput(root, win) {
 if (!root || !win) return false;
 const viewport = win.visualViewport;
 if (isViewportZoomed(viewport)) return false;
 const coarsePointer = isCoarsePointer(win);
 const keyboardOrViewportActive = root.dataset?.keyboardOpen === 'true'
  || root.dataset?.viewportActive === 'true'
  || (viewport
   ? computeViewportMetrics({
    innerHeight: win.innerHeight,
    visualHeight: viewport.height,
    offsetTop: viewport.offsetTop,
    scale: viewport.scale ?? 1,
    parentHeight: root.parentElement?.clientHeight || win.innerHeight,
    editableFocused: true,
   }).active
   : false);
 if (!keyboardOrViewportActive && !coarsePointer) return false;
 const doc = root.ownerDocument;
 const active = doc?.activeElement;
 if (!active || !root.contains(active) || !isEditableElement(active)) return false;
 // Compact Settings owns its own viewport reveal; main composer is pinned at
 // the bottom of .a-conversation and reveals its caret locally.
 if (active.closest?.('.a-settings-experience[data-compact="true"]')) return false;
 if (active.closest?.('.a-composer')) return false;
 const scroller = findScrollContainer(active, root, win);
 if (!scroller) return false;
 const box = scroller.getBoundingClientRect();
 const vpTop = viewport?.offsetTop || 0;
 const vpBottom = vpTop + (viewport?.height || win.innerHeight || box.bottom);
 const visibleTop = Math.max(box.top, vpTop);
 const visibleBottom = Math.min(box.bottom, vpBottom);
 if (visibleBottom <= visibleTop) return false;
 const field = active.getBoundingClientRect();
 const pad = 16;
 if (field.bottom > visibleBottom - pad) {
  const delta = field.bottom - (visibleBottom - pad);
  const available = visibleBottom - visibleTop - pad * 2;
  const maxDelta = Math.max(0, field.top - (visibleTop + pad));
  scroller.scrollTop += field.height <= available ? delta : Math.min(delta, maxDelta);
  return true;
 }
 if (field.top < visibleTop + pad) {
  scroller.scrollTop += field.top - (visibleTop + pad);
  return true;
 }
 return false;
}

export function bindMobileViewport(root) {
 if (!root) return () => {};
 const doc = root.ownerDocument;
 const win = doc?.defaultView;
 if (!win) return () => {};
 const viewport = win.visualViewport || null;
 let disposed = false;
 let revealFrame = null;

 const clearProps = () => {
  root.style.removeProperty('--a-viewport-height');
  root.style.removeProperty('--a-viewport-top');
  root.style.removeProperty('--a-keyboard-inset');
  delete root.dataset.viewportActive;
  delete root.dataset.keyboardOpen;
 };

 const cancelReveal = () => {
  if (revealFrame !== null) {
   win.cancelAnimationFrame?.(revealFrame);
   revealFrame = null;
  }
 };

 const scheduleReveal = () => {
  if (disposed || !win.requestAnimationFrame) return;
  cancelReveal();
  revealFrame = win.requestAnimationFrame(() => {
   revealFrame = null;
   if (!disposed) revealFocusedInput(root, win);
  });
 };

 const sync = ({ reveal = false } = {}) => {
  if (disposed) return;
  const zoomed = isViewportZoomed(viewport);
  let viewportActive = false;
  let keyboardOpen = false;
  if (viewport) {
   const editableFocused = isEditableElement(doc.activeElement) && root.contains(doc.activeElement);
   const metrics = computeViewportMetrics({
    innerHeight: win.innerHeight,
    visualHeight: viewport.height,
    offsetTop: viewport.offsetTop,
    scale: viewport.scale ?? 1,
    parentHeight: root.parentElement?.clientHeight || win.innerHeight,
    editableFocused,
   });
   viewportActive = metrics.active;
   keyboardOpen = metrics.keyboardOpen;
   if (metrics.active) {
    root.style.setProperty('--a-viewport-height', `${metrics.height}px`);
    root.style.setProperty('--a-viewport-top', `${metrics.top}px`);
    root.style.setProperty('--a-keyboard-inset', `${metrics.keyboardInset}px`);
    root.dataset.viewportActive = 'true';
   } else {
    root.style.removeProperty('--a-viewport-height');
    root.style.removeProperty('--a-viewport-top');
    root.style.removeProperty('--a-keyboard-inset');
    delete root.dataset.viewportActive;
   }
   if (metrics.keyboardOpen) root.dataset.keyboardOpen = 'true';
   else delete root.dataset.keyboardOpen;
  }
  if (zoomed) {
   cancelReveal();
   return;
  }
  if (reveal && (viewportActive || keyboardOpen || isCoarsePointer(win))) scheduleReveal();
 };

 const onViewportChange = () => sync({ reveal: true });
 const onFocusIn = event => {
  if (isEditableElement(event.target)) sync({ reveal: true });
 };
 const onFocusOut = () => {
  // Re-evaluate keyboardOpen flag once focus settles without scrolling anything.
  sync({ reveal: false });
 };

 sync({ reveal: false });
 win.addEventListener('resize', onViewportChange);
 viewport?.addEventListener('resize', onViewportChange);
 viewport?.addEventListener('scroll', onViewportChange);
 root.addEventListener('focusin', onFocusIn);
 root.addEventListener('focusout', onFocusOut);

 return () => {
  disposed = true;
  cancelReveal();
  win.removeEventListener('resize', onViewportChange);
  viewport?.removeEventListener('resize', onViewportChange);
  viewport?.removeEventListener('scroll', onViewportChange);
  root.removeEventListener('focusin', onFocusIn);
  root.removeEventListener('focusout', onFocusOut);
  clearProps();
 };
}

/** Reliable touch submit for buttons paired with editable fields.
 * Prevents blur-before-click keyboard-collapse layout shifts from swallowing
 * the tap on iOS Safari / Android Chrome while guarding against double-submit
 * and accidental activation of a button whose role changes after submit.
 */
export function createTouchSubmitController({
 onSubmit,
 canSubmit = () => true,
 tapSlop = 16,
} = {}) {
 let activePress = null;
 let pendingTouchClickSuppression = false;
 let detachWindow = null;
 let detachSuppression = null;

 const clearWindow = () => {
  detachWindow?.();
  detachWindow = null;
 };

 const clearSuppression = () => {
  pendingTouchClickSuppression = false;
  detachSuppression?.();
  detachSuppression = null;
 };

 const armSuppression = win => {
  clearSuppression();
  pendingTouchClickSuppression = true;
  if (win?.addEventListener) {
   const handleNextInteraction = () => {
    clearSuppression();
   };
   win.addEventListener('pointerdown', handleNextInteraction, true);
   win.addEventListener('keydown', handleNextInteraction, true);
   detachSuppression = () => {
    win.removeEventListener('pointerdown', handleNextInteraction, true);
    win.removeEventListener('keydown', handleNextInteraction, true);
   };
  }
 };

 const cancel = () => {
  activePress = null;
  clearWindow();
 };

 const onPointerDown = event => {
  clearSuppression();
  cancel();
  if (!event || (event.pointerType !== 'touch' && event.pointerType !== 'pen')) return false;
  if (event.isPrimary === false) return false;
  if (!canSubmit()) return false;
  const button = event.currentTarget;
  if (button?.disabled) return false;
  const win = button?.ownerDocument?.defaultView || (typeof window !== 'undefined' ? window : null);
  const press = {
   pointerId: event.pointerId,
   startX: event.clientX ?? 0,
   startY: event.clientY ?? 0,
   button,
  };
  activePress = press;

  if (win?.addEventListener) {
   const handleUp = upEvent => {
    if (activePress !== press || upEvent.pointerId !== press.pointerId) return;
    cancel();
    const dx = (upEvent.clientX ?? press.startX) - press.startX;
    const dy = (upEvent.clientY ?? press.startY) - press.startY;
    if (Math.hypot(dx, dy) > tapSlop) return;
    if (press.button?.disabled || !canSubmit()) return;
    armSuppression(win);
    onSubmit?.(upEvent);
   };
   const handleCancel = cancelEvent => {
    if (activePress !== press || cancelEvent.pointerId !== press.pointerId) return;
    cancel();
   };
   win.addEventListener('pointerup', handleUp, true);
   win.addEventListener('pointercancel', handleCancel, true);
   detachWindow = () => {
    win.removeEventListener('pointerup', handleUp, true);
    win.removeEventListener('pointercancel', handleCancel, true);
   };
  }
  return true;
 };

 const onMouseDown = event => {
  if (!canSubmit()) return;
  if (event?.currentTarget?.disabled) return;
  event?.preventDefault?.();
 };

 const onClick = event => {
  if (!pendingTouchClickSuppression) return false;
  clearSuppression();
  if (!isTouchCompatClick(event)) return false;
  event?.preventDefault?.();
  event?.stopPropagation?.();
  return true;
 };

 const dispose = () => {
  cancel();
  clearSuppression();
 };

 return { onPointerDown, onMouseDown, onClick, cancel, dispose };
}
