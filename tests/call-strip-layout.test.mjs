// Foundation source contracts; rendered geometry is checked separately.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const css=readFileSync(new URL('../src/reference.css',import.meta.url),'utf8');
const rules=[...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
const declarations=selector=>rules.find(([,head])=>head.trim().endsWith(selector))?.[2]||'';

test('Reference owns the live-call row alignment, wrapping and spacing',()=>{
 const rule=declarations('#amp-one .a-call-strip');
 assert.match(rule,/display:\s*flex/);
 assert.match(rule,/align-items:\s*center/);
 assert.match(rule,/flex-wrap:\s*wrap/);
 assert.match(rule,/gap:\s*8px 12px/);
 assert.match(rule,/padding:\s*8px 12px/);
});

test('call labels and notices wrap without squeezing or clipping controls',()=>{
 const label=declarations('#amp-one .a-call-strip > span');
 assert.match(label,/min-width:\s*0/);
 assert.match(label,/overflow-wrap:\s*anywhere/);
 const controls=declarations('#amp-one .a-call-strip > button');
 assert.match(controls,/min-height:\s*44px/);
 assert.match(controls,/max-width:\s*100%/);
 assert.match(controls,/white-space:\s*normal/);
 assert.match(declarations('#amp-one .a-call-strip > small'),/flex:\s*1 0 100%/);
});

test('call layout uses appearance tokens without changing call actions',()=>{
 const rule=declarations('#amp-one .a-call-strip');
 assert.match(rule,/background:\s*var\(--a-tint\)/);
 assert.match(rule,/color:\s*var\(--a-accent\)/);
 const source=readFileSync(new URL('../src/work-shell.jsx',import.meta.url),'utf8');
 for(const name of ['call.mute','call.end','conversation.stop','call.keepAwake'])
  assert.ok(source.includes(`data-action="${name}"`));
 assert.doesNotMatch(rule,/font-size|height:\s*\d|overflow:\s*hidden/);
});