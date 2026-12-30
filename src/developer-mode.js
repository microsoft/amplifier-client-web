// Browser-local presentation preference: controls visibility of internal
// developer diagnostics (record IDs, disk folders, bundles, raw receipts).
// Default is false (off) so everyday views stay focused and quiet.
export const DEVELOPER_MODE_STORAGE = 'amplifier.developerMode.v1';

export function normalizeDeveloperMode(value) {
 return value === true || value === 'true' || value === '1';
}

export function createDeveloperModePreference({
 storage = () => globalThis.localStorage,
 eventTarget = globalThis.window,
} = {}) {
 let snapshot;
 const listeners = new Set();
 const emit = () => listeners.forEach(listener => listener());
 const getSnapshot = () => {
  if (!snapshot) {
   try {
    const target = storage();
    if (!target) throw Error('Storage unavailable');
    const saved = target.getItem(DEVELOPER_MODE_STORAGE);
    snapshot = { enabled: normalizeDeveloperMode(saved), error: '' };
   } catch {
    snapshot = { enabled: false, error: '' };
   }
  }
  return snapshot;
 };
 const changed = event => {
  if (event.key === DEVELOPER_MODE_STORAGE || event.key === null) {
   snapshot = undefined;
   emit();
  }
 };
 return {
  getSnapshot,
  subscribe(listener) {
   if (!listeners.size) eventTarget?.addEventListener?.('storage', changed);
   listeners.add(listener);
   return () => {
    listeners.delete(listener);
    if (!listeners.size) eventTarget?.removeEventListener?.('storage', changed);
   };
  },
  refresh() {
   snapshot = undefined;
   emit();
  },
  set(value) {
   const enabled = Boolean(value);
   let error = '';
   try {
    const target = storage();
    if (!target) throw Error('Storage unavailable');
    const serialized = enabled ? 'true' : 'false';
    target.setItem(DEVELOPER_MODE_STORAGE, serialized);
    if (target.getItem(DEVELOPER_MODE_STORAGE) !== serialized) {
     throw Error('Storage not confirmed');
    }
   } catch {
    error = 'Developer mode applies in this tab only. This browser could not confirm saving it for next time.';
   }
   snapshot = { enabled, error };
   emit();
  },
 };
}
