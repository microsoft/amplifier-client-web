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

const PENDING_INTERACTION_SELECTOR = [
 '[data-part="questions"][data-pending]',
 '[data-part="approvals"][data-pending]',
 '[data-private-secret-card]',
 '[data-part="conversation-trouble"]',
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
 const name = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(el.name) : el.name;
 const radios = form?.querySelectorAll?.(`input[type="radio"][name="${name}"]:not(:disabled)`);
 if (!radios?.length) return false;
 const checked = [...radios].find(r => r.checked && !r.closest('[hidden],[inert]'));
 if (checked) return true;
 const first = [...radios].find(r => !r.closest('[hidden],[inert]') && r.getClientRects().length > 0);
 return first && first !== el;
}

function hasExplicitNegativeTabIndex(el) {
 if (typeof el.getAttribute === 'function') {
  const raw = el.getAttribute('tabindex');
  if (raw !== null) {
   const parsed = Number.parseInt(raw, 10);
   return !Number.isNaN(parsed) && parsed < 0;
  }
  // Plain contenteditable editing hosts report tabIndex === -1 in Chromium and
  // WebKit despite being natively tabbable; only explicit negative tabindex excludes them.
  return false;
 }
 return !el.isContentEditable && typeof el.tabIndex === 'number' && el.tabIndex < 0;
}

export function isTabbableElement(el, scope) {
 if (!el || !el.isConnected) return false;
 if (el.closest?.('[hidden],[inert]')) return false;
 if (hasExplicitNegativeTabIndex(el)) return false;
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

export function isPendingInteractionControl(el) {
 return !!el?.closest?.(PENDING_INTERACTION_SELECTOR);
}

export function isInTranscriptViewport(el, paneRect) {
 if (!el || !paneRect || !(paneRect.height > 0)) return false;
 const rect = el.getBoundingClientRect?.();
 if (!rect || !(rect.height > 0) || !(rect.width > 0)) return false;
 // Judge transcript scroll visibility on the vertical axis only so links inside
 // horizontally scrollable wide tables remain keyboard-reachable.
 return rect.height >= paneRect.height
  ? (rect.bottom > paneRect.top + 1 && rect.top < paneRect.bottom - 1)
  : (rect.top >= paneRect.top - 1 && rect.bottom <= paneRect.bottom + 1);
}

// Vertical fit decides eligibility; skip the browser scroll only when the control is also inside the pane
// and its own table scroller sideways (a wide table is often narrower than the pane).
function fitsPaneWidth(el, paneRect) {
 const rect = el.getBoundingClientRect?.();
 const clip = el.closest?.('.a-table-scroll')?.getBoundingClientRect?.() || paneRect;
 return !!rect && rect.left >= Math.max(paneRect.left, clip.left) - 1 && rect.right <= Math.min(paneRect.right, clip.right) + 1;
}

function isAfter(a, b) {
 return !!(b.compareDocumentPosition(a) & 4); // Node.DOCUMENT_POSITION_FOLLOWING
}

function isBefore(a, b) {
 return !!(b.compareDocumentPosition(a) & 2); // Node.DOCUMENT_POSITION_PRECEDING
}

// Restricts plain Tab / Shift+Tab inside a scrollable transcript pane to
// controls currently visible in the viewport (plus pending interactive
// question/approval/secret cards and active conversation-trouble notices,
// which must remain keyboard-reachable even when overflowing on narrow viewports).
export function handleTranscriptTab(event, pane, doc = pane?.ownerDocument) {
 if (!event || event.defaultPrevented || event.key !== 'Tab') return false;
 if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing || event.keyCode === 229) return false;
 if (!pane?.isConnected || !doc || pane.closest?.('[hidden],[inert]')) return false;
 if (hasBlockingOverlay(doc)) return false;
 if (!(pane.scrollHeight > pane.clientHeight + 1)) return false;

 const paneRect = pane.getBoundingClientRect?.();
 if (!paneRect || !(paneRect.height > 0)) return false;

 const root = pane.closest?.('#amp-one') || doc.body || doc.documentElement;
 const docItems = collectTabbable(root);
 if (!docItems.length) return false;

 const paneItems = [];
 const outsideBefore = [];
 const outsideAfter = [];
 for (const el of docItems) {
  if (pane.contains(el)) {
   paneItems.push(el);
  } else if (isBefore(el, pane)) {
   outsideBefore.push(el);
  } else if (isAfter(el, pane)) {
   outsideAfter.push(el);
  }
 }
 if (!paneItems.length) return false;

 const eligible = paneItems.filter(el => isInTranscriptViewport(el, paneRect) || isPendingInteractionControl(el));
 if (eligible.length === paneItems.length) return false;

 const shift = !!event.shiftKey;
 const active = doc.activeElement;

 if (active && pane.contains(active)) {
  const nextEligible = shift
   ? [...eligible].reverse().find(el => el !== active && isBefore(el, active))
   : eligible.find(el => el !== active && isAfter(el, active));
  const nativeNext = shift
   ? [...paneItems].reverse().find(el => el !== active && isBefore(el, active))
   : paneItems.find(el => el !== active && isAfter(el, active));

  // Keep Tab inside an active inline form (e.g. inline message edit or tool input form)
  // even if the next button is partially clipped at the bottom edge.
  const activeForm = active.closest?.('form');
  if (activeForm && nativeNext && activeForm.contains?.(nativeNext)) return false;

  if (nextEligible) {
   const inView = isInTranscriptViewport(nextEligible, paneRect);
   if (nativeNext === nextEligible && !inView) return false;
   if (nativeNext === nextEligible) {
    // Fully inside viewport: check whether native focus could still scroll
    // a control taller than the viewport; if so, focus with preventScroll.
    const rect = nextEligible.getBoundingClientRect?.();
    if (!rect || rect.height < paneRect.height) return false;
   }
   event.preventDefault();
   nextEligible.focus({preventScroll: inView && fitsPaneWidth(nextEligible, paneRect)});
   return true;
  }

  // No remaining eligible controls in this direction: exit the transcript cleanly.
  if (!nativeNext) return false;
  const exitTarget = shift ? outsideBefore.at(-1) : outsideAfter[0];
  if (!exitTarget) return false;
  event.preventDefault();
  exitTarget.focus();
  return true;
 }

 // Active element is outside the transcript: only intervene if native Tab is
 // about to enter the transcript at an ineligible (off-screen) control.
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
  ? (eligible.at(-1) || outsideBefore.at(-1) || null)
  : (eligible[0] || outsideAfter[0] || null);

 if (!desired || desired === nativeNext) return false;
 event.preventDefault();
 desired.focus({preventScroll: pane.contains(desired) && isInTranscriptViewport(desired, paneRect) && fitsPaneWidth(desired, paneRect)});
 return true;
}
