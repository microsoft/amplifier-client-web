import React, { useId, useSyncExternalStore } from 'react';
import { createDeveloperModePreference } from './developer-mode.js';

export const developerModePreference = createDeveloperModePreference();

export function useDeveloperMode() {
 const state = useSyncExternalStore(
  developerModePreference.subscribe,
  developerModePreference.getSnapshot,
  developerModePreference.getSnapshot,
 );
 return {
  enabled: state.enabled,
  error: state.error,
  set: developerModePreference.set,
 };
}

export function DeveloperModeSettings() {
 const { enabled, error, set } = useDeveloperMode();
 const id = useId();
 return (
  <section className="a-writing-settings a-developer-mode-settings" aria-labelledby={id}>
   <h4 id={id}>Developer</h4>
   <div className="a-settings-row" data-developer-mode-preference>
    <div>
     <label htmlFor={`${id}-toggle`}>Developer mode</label>
     <p id={`${id}-help`} className="a-caption">
      This browser only. Show internal record IDs, history and execution folders, bundle details, and raw usage receipts in Canvas Overview.
     </p>
     {error && <p role="alert">{error}</p>}
    </div>
    <label className="a-suggestion-switch">
     <span className="a-sr-only">Developer mode</span>
     <input
      id={`${id}-toggle`}
      type="checkbox"
      checked={enabled}
      aria-describedby={`${id}-help`}
      onChange={event => set(event.target.checked)}
     />
    </label>
   </div>
  </section>
 );
}
