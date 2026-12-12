import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {beginRegionActivity} from '../src/activity-feedback.js';
import {createActionFeedback} from '../src/action-feedback.js';

function element(action,region){
 const attributes=new Map(),listeners=new Map();
 return {tagName:'BUTTON',disabled:false,dataset:{action},getAttribute:name=>attributes.get(name)??null,
  setAttribute:(name,value)=>attributes.set(name,value),removeAttribute:name=>attributes.delete(name),
  closest:selector=>selector==='[data-action]'?null:selector.startsWith('button')?undefined:region,
  addEventListener:(name,fn)=>listeners.set(name,fn),removeEventListener:name=>listeners.delete(name),
  fire(type,button){let prevented=false;listeners.get(type)?.({type,target:{closest:()=>button},preventDefault:()=>{prevented=true},stopPropagation(){}});return prevented;},
 };
}
test('overlapping region work ends independently and preserves existing accessibility state',()=>{
 const region=element();region.setAttribute('aria-busy','false');
 const first=beginRegionActivity(region),second=beginRegionActivity(region);
 first();first();assert.equal(region.getAttribute('aria-busy'),'true');
 second();assert.equal(region.getAttribute('aria-busy'),'false');assert.equal(region.getAttribute('data-region-pending'),null);
});
test('only the initiating action is busy; another click cannot repeat it; cleanup permits retry',async()=>{
 const root=element(),region=element(),button=element('refresh',region),feedback=createActionFeedback();
 const detach=feedback.attach(root);root.fire('click',button);
 const unrelated=feedback.begin('other');assert.equal(button.getAttribute('aria-busy'),null);unrelated();
 const finish=feedback.begin('refresh');assert.equal(button.getAttribute('aria-busy'),'true');assert.equal(button.getAttribute('aria-disabled'),'true');
 assert.equal(button.disabled,false,'The runtime request observer leaves native disabled state to the component.');
 assert.equal(root.fire('click',button),true);assert.equal(root.fire('change',button),false);
 finish();assert.equal(button.getAttribute('aria-disabled'),null);assert.equal(button.getAttribute('aria-busy'),null);assert.equal(root.fire('click',button),false);
 await new Promise(resolve=>setTimeout(resolve,0));feedback.begin('refresh');assert.equal(button.getAttribute('aria-busy'),null,'background work must not animate the last focused control');detach();
});
test('component-owned pending ARIA state survives the action request finishing first',()=>{
 const root=element(),region=element(),button=element('appearance.preferences.undo',region),feedback=createActionFeedback();
 feedback.attach(root);root.fire('click',button);
 const finish=feedback.begin('appearance.preferences.undo');
 button.setAttribute('data-operation-pending','true');
 button.setAttribute('data-operation-aria-disabled','true');
 button.setAttribute('aria-disabled','true');button.setAttribute('aria-busy','true');
 finish();
 assert.equal(button.getAttribute('data-action-pending'),null,'The request-level marker ends with its request.');
 assert.equal(button.getAttribute('aria-disabled'),'true','The component retains focusable pending state until its own confirmation settles.');
 assert.equal(button.getAttribute('aria-busy'),'true');
});

test('optimistic navigation remains usable while its save is pending',()=>{
 const root=element(),button=element('view.update'),feedback=createActionFeedback();feedback.attach(root);root.fire('click',button);
 feedback.begin('view.update');assert.equal(button.getAttribute('aria-busy'),null);assert.equal(root.fire('click',button),false);
});

test('persistent feedback status reserves layout space instead of covering the composer',async()=>{
 const css=await readFile(new URL('../src/feedback.css',import.meta.url),'utf8');
 const notice=css.match(/#amp-one \.a-feedback-notice\{([^}]+)\}/)?.[1];
 assert.ok(notice);
 for(const rule of ['position:relative','flex:0 0 auto','max-height:30dvh','overflow:auto','overflow-wrap:anywhere']){
  assert.ok(notice.includes(rule),rule);
 }
 assert.doesNotMatch(notice,/(?:position:(?:fixed|absolute)|z-index:|bottom:)/);
 const main=await readFile(new URL('../src/main.jsx',import.meta.url),'utf8');
 assert.ok(main.indexOf('<FeedbackNotice state={state} act={act}/>')>main.indexOf('</WorkspaceLayout>'));
 const reference=await readFile(new URL('../src/reference.css',import.meta.url),'utf8');
 assert.match(reference,/#amp-one\.a-chat-shell\s*\{[^}]*display:\s*flex;[^}]*flex-direction:\s*column;/);
 // Structural regression only: native geometry/hit checks own visible acceptance.
});

test('short conversation areas shrink the transcript while keeping the frame fixed and controls scrollable',async()=>{
 const css=await readFile(new URL('../src/main-refresh.css',import.meta.url),'utf8');
 const messages=css.match(/#amp-one\.a-chat-shell\.a-approachable-shell \.a-messages\{([^}]+)\}/)?.[1];
 assert.ok(messages,'Host-owned transcript geometry must override saved skins and empty-chat padding');
 assert.match(messages,/padding-block:0/,'Flex min-height:0 alone cannot shrink physical padding');
 assert.match(css,/\.a-messages::before,\s*#amp-one\.a-approachable-shell \.a-messages::after\{[^}]*content:"";[^}]*flex:0 0 var\(--_a-message-pad-block\)/);
 assert.match(css,/\.a-messages::before\{margin-bottom:calc\(-1 \* var\(--_a-message-gap\)\)/);
 assert.match(css,/\.a-messages::after\{margin-top:calc\(-1 \* var\(--_a-message-gap\)\)/);
 const conversation=css.match(/#amp-one\.a-approachable-shell \.a-conversation\{([^}]+)\}/)?.[1];
 assert.match(conversation,/overflow:clip/,'The surrounding frame cannot scroll the footer out of place');
 const reference=await readFile(new URL('../src/reference.css',import.meta.url),'utf8');
 assert.match(reference,/#amp-one\.a-chat-shell \.a-messages\s*\{[^}]*min-height:\s*0;[^}]*overflow:\s*auto;/,'The transcript keeps its own shrinkable scroll region');
 const controls=await readFile(new URL('../src/compact-composer.css',import.meta.url),'utf8');
 assert.match(controls,/#amp-one\.a-chat-shell \.a-composer\.a-compact-composer\{[^}]*min-height:0;overflow-y:auto;overscroll-behavior:contain/,'Oversized composer controls scroll inside the bounded footer');
 assert.match(controls,/\.a-compact-composer \.a-markdown-composer\{[^}]*overflow-y:auto/,'Long drafts retain local editor scrolling');
 assert.match(controls,/\.a-compose-configuration\{[^}]*min-height:32px/);
 // The configuration container is not itself a target; the trigger keeps
 // the 44px minimum except in the explicit fine-pointer compact layout.
 assert.match(controls,/\.a-model-trigger\{[^}]*min-height:44px/);
 // Source structure only, not a browser flex-layout or native reachability proof.
});
