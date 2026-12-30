import {hasBlockingOverlay} from './composer-focus.js';

const TABBABLE_SELECTOR = [
 'a[href]',
 'area[href]',
 'button:not(:disabled)',
 'input:not(:disabled):not([type="hidden"])',
 'select:not(:disabled)',
 'textarea:not(:disabled)',
 'summary',
 'iframe',
 'audio[controls]',
 'video[controls]',
 '[contenteditable]:not([contenteditable="false"])',
 '[tabindex]:not([tabindex="-1"])',
].join(',');

function inClosedDetails(el) {
 let node = el.parentElement;
 while (node) {
  if (node.tagName === 'DETAILS' && !node.open) {
   const summary = node.querySelector(':scope > summary');
   if (el !== summary && !summary?.contains(el)) return true;
  }
  node = node.parentElement;
 }
 return false;
}

function isSkippedRadio(el, scope) {
 if (el.tagName !== 'INPUT' || el.type !== 'radio' || !el.name || el.checked) return false;
 const form = el.form || scope;
 const radios = form?.querySelectorAll?.(`input[type="radio"][name="${typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(el.name) : el.name}"]:not(:disabled)`);
 if (!radios?.length) return false;
 const checked = [...radios].find(r => r.checked && !r.closest('[hidden],[inert]'));
 if (checked) return true;
 const first = [...radios].find(r => !r.closest('[hidden],[inert]') && r.getClientRects().length > 0);
 return first && first !== el;
}

export function isTabbableElement(el, scope) {
 if (!el || !el.isConnected) return false;
 if (el.closest?.('[hidden],[inert]')) return false;
 if (typeof el.tabIndex === 'number' && el.tabIndex < 0) return false;
 if (!el.getClientRects?.().length) return false;
 const style = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
 if (style && (style.visibility === 'hidden' || style.visibility === 'collapse')) return false;
 if (inClosedDetails(el)) return false;
 if (isSkippedRadio(el, scope)) return false;
 return true;
}

export function collectTabbable(container) {
 if (!container?.querySelectorAll) return [];
 return [...container.querySelectorAll(TABBABLE_SELECTOR)].filter(el => isTabbableElement(el, container));
}

export function isInTranscriptViewport(el, paneRect) {
 if (!el || !paneRect || !(paneRect.height > 0) || !(paneRect.width > 0)) return false;
 const rect = el.getBoundingClientRect?.();
 if (!rect || !(rect.height > 0) || !(rect.width > 0)) return false;
 return rect.bottom > paneRect.top + 1 && rect.top < paneRect.bottom - 1 &&
  rect.right > paneRect.left + 1 && rect.left < paneRect.right - 1;
}

function isAfter(a, b) {
 return !!(b.compareDocumentPosition(a) & 4); // Node.DOCUMENT_POSITION_FOLLOWING
}

function isBefore(a, b) {
 return !!(b.compareDocumentPosition(a) & 2); // Node.DOCUMENT_POSITION_PRECEDING
}

// Restricts plain Tab / Shift+Tab inside a scrollable transcript pane to
// controls currently visible in the viewport so keyboard traversal does not
// walk through off-screen chat history. Screen readers and programmatic focus
// keep full access to the transcript.
export function handleTranscriptTab(event, pane, doc = pane?.ownerDocument) {
 if (!event || event.defaultPrevented || event.key !== 'Tab') return false;
 if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing || event.keyCode === 229) return false;
 if (!pane?.isConnected || !doc || pane.closest?.('[hidden],[inert]')) return false;
 if (hasBlockingOverlay(doc)) return false;
 if (!(pane.scrollHeight > pane.clientHeight + 1)) return false;

 const paneRect = pane.getBoundingClientRect?.();
 if (!paneRect || !(paneRect.height > 0)) return false;

 const paneItems = collectTabbable(pane);
 if (!paneItems.length) return false;

 const onScreen = paneItems.filter(el => isInTranscriptViewport(el, paneRect));
 if (onScreen.length === paneItems.length) return false;

 const root = pane.closest?.('#amp-one') || doc.body || doc.documentElement;
 const docItems = collectTabbable(root);
 if (!docItems.length) return false;

 const shift = !!event.shiftKey;
 const active = doc.activeElement;
 const outsideBefore = [];
 const outsideAfter = [];
 for (const el of docItems) {
  if (pane.contains(el)) continue;
  if (isBefore(el, pane)) outsideBefore.push(el);
  else if (isAfter(el, pane)) outsideAfter.push(el);
 }

 if (active && pane.contains(active)) {
  const nextOnScreen = shift
   ? [...onScreen].reverse().find(el => el !== active && isBefore(el, active))
   : onScreen.find(el => el !== active && isAfter(el, active));
  const nativeNext = shift
   ? [...paneItems].reverse().find(el => el !== active && isBefore(el, active))
   : paneItems.find(el => el !== active && isAfter(el, active));

  if (nextOnScreen) {
   if (nativeNext === nextOnScreen) return false;
   event.preventDefault();
   nextOnScreen.focus({preventScroll: true});
   return true;
  }

  // No remaining on-screen controls in this direction: exit the transcript cleanly.
  if (!nativeNext) return false; // Already at DOM edge of pane; let native Tab exit.
  const exitTarget = shift ? outsideBefore.at(-1) : outsideAfter[0];
  if (!exitTarget) return false;
  event.preventDefault();
  exitTarget.focus();
  return true;
 }

 // Active element is outside the transcript: only intervene if native Tab is
 // about to enter the transcript at an off-screen control.
 let nativeNext = null;
 const idx = docItems.indexOf(active);
 if (idx !== -1) {
  nativeNext = shift ? docItems[idx - 1] ?? null : docItems[idx + 1] ?? null;
 } else if (active && active !== doc.body && active !== doc.documentElement) {
  nativeNext = shift
   ? [...docItems].reverse().find(el => isBefore(el, active)) ?? null
   : docItems.find(el => isAfter(el, active)) ?? null;
 } else {
  nativeNext = shift ? docItems.at(-1) ?? null : docItems[0] ?? null;
 }

 if (!nativeNext || !pane.contains(nativeNext)) return false;

 const desired = shift
  ? (onScreen.at(-1) || outsideBefore.at(-1) || null)
  : (onScreen[0] || outsideAfter[0] || null);

 if (!desired || desired === nativeNext) return false;
 event.preventDefault();
 desired.focus({preventScroll: pane.contains(desired)});
 return true;
}
