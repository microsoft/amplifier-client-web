// Source-contract checks only. Actual text range, native scroll/touch and
// appearance acceptance belong to the named paired-browser owners.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const source=await readFile(new URL('../src/work-shell.jsx',import.meta.url),'utf8');
const css=await readFile(new URL('../src/work-shell.css',import.meta.url),'utf8');
const header=source.slice(source.indexOf('export function WorkHeader('),source.indexOf('export function WorkspaceFiles('));
const selector='#amp-one.a-approachable-shell .a-work-heading>[data-part="session-heading"]';
const rules=[...css.replace(/\/\*[^]*?\*\//g,'').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([,selector,body])=>({selector:selector.trim(),body}));
function declarations(rule){return Object.fromEntries(rule.body.split(';').filter(part=>part.includes(':')).map(part=>{const index=part.indexOf(':');return [part.slice(0,index).trim(),part.slice(index+1).trim()]}))}
const headingRule=()=>{const rule=rules.find(rule=>rule.selector===selector);assert.ok(rule,'The full session title has an explicit scoped reading rule');return rule};

test('session heading enters keyboard navigation only when overflowing without changing its heading/focus identity',()=>{
 const strong=header.match(/<strong\b[^]*?<\/strong>/)?.[0];assert.ok(strong);
 assert.match(strong,/role:'heading','aria-level':1,'data-part':'session-heading','data-session-id':session\.id,tabIndex:headingOverflow\?0:-1/);
 assert.match(header,/node\.scrollHeight>node\.clientHeight\+1\|\|node\.scrollWidth>node\.clientWidth\+1/);
 assert.match(header,/\[title,surface,session\?\.id\]/);
 assert.match(strong,/>\{title\}<\/strong>$/,'Render the entire title, including long, unbroken and Unicode values');
 assert.doesNotMatch(strong,/slice\(|substring\(|onClick|onKeyDown|data-action/,'No shortening, new action or custom keyboard protocol');
});
test('session title wraps naturally and can break an arbitrarily long token inside its flex allocation',()=>{
 const props=declarations(headingRule());assert.equal(props['white-space'],'normal');assert.equal(props['overflow-wrap'],'anywhere');assert.equal(props['min-width'],'0');
 assert.notEqual(props['text-overflow'],'ellipsis');assert.doesNotMatch(headingRule().body,/line-clamp|height\s*:\s*\d+px(?:;|$)/);
});
test('giant title remains a native scrollable reading area instead of hiding the tail or growing without bound',()=>{
 const rule=headingRule(),props=declarations(rule);
 assert.equal(props.overflow,'auto');assert.equal(props['max-height'],'max(44px,25dvh)');
 assert.match(rule.body,/max-height:max\(44px,25vh\);max-height:max\(44px,25dvh\)/,'Keep a viewport-relative fallback plus dynamic-viewport bound');
 assert.doesNotMatch(rule.body,/(?:^|;)overflow(?:-x|-y)?:(?:hidden|clip)|text-overflow:ellipsis/);
});
test('title growth leaves header height adaptive and existing navigation-top measurement intact',()=>{
 const props=declarations(rules.find(rule=>rule.selector==='#amp-one.a-approachable-shell .a-work-header'));
 assert.equal(props.flex,'none');assert.equal(props.height,undefined);assert.equal(props['max-height'],undefined);
 assert.match(header,/const observer=new ResizeObserver\(measure\);observer\.observe\(node\)/);
 assert.match(header,/style\.setProperty\('--a-navigation-top',`\$\{node\.getBoundingClientRect\(\)\.bottom\}px`\)/);
});
test('mobile heading allocation and 44px navigation targets are preserved',()=>{
 assert.match(css,/@media\(max-width:760px\)\{[^]*?\.a-work-header\{[^}]*flex-wrap:wrap/);
 assert.match(css,/\.a-work-heading\{order:1;flex:1 0 100%;min-height:44px\}/);
 assert.match(css,/\.a-work-heading\{flex-basis:calc\(100% - 96px\)\}/);
 assert.match(css,/\.a-destination-history>\.a-icon\{width:44px;min-width:44px;height:44px\}/);
 assert.match(css,/\.a-work-header \.a-icon\{width:44px;height:44px\}/);
});
test('integrated native titlebar bounds the reading viewport to its usable strip without reinstating ellipsis',()=>{
 const rule=rules.find(rule=>rule.selector==='#amp-one.a-approachable-shell[data-window-controls-overlay=true]:not([data-window-controls-overlay-stacked=true]) .a-work-heading>[data-part="session-heading"]');
 assert.ok(rule,'Integrated native chrome has a fixed header and needs a smaller reading viewport');
 assert.equal(declarations(rule)['max-height'],'var(--wco-height,32px)');
 assert.doesNotMatch(rule.body,/white-space:nowrap|text-overflow:ellipsis|overflow:hidden/);
});
test('focus indication stays inside the bounded reading area',()=>{
 const rule=rules.find(rule=>rule.selector===selector+':focus-visible');
 assert.ok(rule);assert.equal(declarations(rule)['outline-offset'],'-2px');
});
