import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createDeveloperModePreference, DEVELOPER_MODE_STORAGE } from '../src/developer-mode.js';

test('Settings General CSS aligns all checkboxes flush right without 46rem mismatch and styles sub-item with vertical guide line', async () => {
 const css = await readFile(new URL('../src/settings-everyday.css', import.meta.url), 'utf8');
 const refCss = await readFile(new URL('../src/reference.css', import.meta.url), 'utf8');
 const nativeSrc = await readFile(new URL('../src/native-settings.jsx', import.meta.url), 'utf8');

 assert.doesNotMatch(css, /:is\(\.a-chat-helpers,\.a-writing-settings\)\{[^}]*max-width:46rem/);
 assert.match(css, /\.a-chat-helpers>\.a-chat-helpers-subrow\{[^}]*border-top:0[^}]*border-left:2px solid var\(--a-line\)/);
 assert.match(css, /#amp-one label\.a-suggestion-switch\{[^}]*justify-content:flex-end/);
 assert.match(refCss, /label:not\(\.a-suggestion-switch\):has\(> input:is\(\[type="checkbox"\], \[type="radio"\]\)\)/);
 assert.match(nativeSrc, /<Toggle native=\{native\} name="openAtLogin" title="Open Amplifier at sign-in" detail=\{s\.login\?\.detail\}\/>/);
});

test('Developer mode preference defaults to false, persists to localStorage, and handles unavailable storage', () => {
 const map = new Map();
 const pref = createDeveloperModePreference({
  storage: () => ({
   getItem: key => (map.has(key) ? map.get(key) : null),
   setItem: (key, val) => map.set(key, String(val)),
  }),
  eventTarget: { addEventListener() {}, removeEventListener() {} },
 });
 assert.equal(pref.getSnapshot().enabled, false);
 pref.set(true);
 assert.equal(pref.getSnapshot().enabled, true);
 assert.equal(map.get(DEVELOPER_MODE_STORAGE), 'true');
 pref.set(false);
 assert.equal(pref.getSnapshot().enabled, false);
 assert.equal(map.get(DEVELOPER_MODE_STORAGE), 'false');

 const noStorage = createDeveloperModePreference({
  storage: () => null,
  eventTarget: { addEventListener() {}, removeEventListener() {} },
 });
 assert.equal(noStorage.getSnapshot().enabled, false);
 noStorage.set(true);
 assert.equal(noStorage.getSnapshot().enabled, true);
 assert.match(noStorage.getSnapshot().error, /this tab only/i);
});
