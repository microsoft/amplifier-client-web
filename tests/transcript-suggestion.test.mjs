import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
import {
 chatHelpersSupported,
 suggestionsEnabled,
 suggestionText,
 draftSuggestionText,
 draftAssistEligible,
 hasInlineQuotes,
 suggestionScope,
 suggestionEligible,
 lastAssistantMessageId,
 suggestionDraftEmpty,
 plainSuggestionTab,
 plainSuggestionSpace,
 plainSuggestionDismiss,
 plainSuggestionSpaceInput,
 suggestionOutboxPending,
 suggestionSettingsState,
} from '../src/transcript-suggestion.js';
import {composerState,insertComposerSuggestion,replaceComposerDraft,restoreComposerDraft,composerMarkdown,insertQuote} from '../src/markdown-composer.js';
import {focusComposerFromSurface} from '../src/composer.js';
import {undo,redo} from 'prosemirror-history';

const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {MarkdownComposer,SuggestionButton}=await server.ssrLoadModule('/src/markdown-composer.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>server.close());

function textOf(node){
 if(node==null||typeof node==='boolean')return '';
 if(typeof node==='string'||typeof node==='number')return String(node);
 if(Array.isArray(node))return node.map(textOf).join('');
 return textOf(node.children);
}

test('chatHelpersSupported checks state.settings.chatHelpers or required actions',()=>{
 assert.equal(chatHelpersSupported({settings:{chatHelpers:{autoName:true}}}),true);
 assert.equal(chatHelpersSupported({actions:['providers.chatHelpers','session.suggestion.request']}),true);
 assert.equal(chatHelpersSupported({actions:['providers.chatHelpers']}),false);
 assert.equal(chatHelpersSupported({},[{name:'providers.chatHelpers'},{name:'session.suggestion.request'}]),true);
 assert.equal(chatHelpersSupported({},[]),false);
});

test('suggestionsEnabled defaults to ON and respects explicit false',()=>{
 assert.equal(suggestionsEnabled(undefined),true);
 assert.equal(suggestionsEnabled({}),true);
 assert.equal(suggestionsEnabled({settings:{}}),true);
 assert.equal(suggestionsEnabled({settings:{chatHelpers:{}}}),true);
 assert.equal(suggestionsEnabled({settings:{chatHelpers:{suggestedMessages:true}}}),true);
 assert.equal(suggestionsEnabled({settings:{chatHelpers:{suggestedMessages:false}}}),false);
});

test('suggestionText rejects control chars and newlines while accepting full-length single-paragraph text',()=>{
 assert.equal(suggestionText('  Run the tests next  '),'Run the tests next');
 assert.equal(suggestionText('   '),null);
 assert.equal(suggestionText('line1\nline2'),null);
 assert.equal(suggestionText('trailing\n'),null);
 assert.equal(suggestionText('col1\tcol2'),null);
 assert.equal(suggestionText('line1\u2028line2'),null);
 assert.equal(suggestionText('bidi\u202etext'),null);
 assert.equal(suggestionText('isolate\u2066text'),null);
 const longSuggestion='Proceed with Option A and keep the rendering pipeline unified across external and local views. Start implementation and local testing first, verify the security and upgrade assumptions before shipping, and prepare the release notes once every check passes.';
 assert.ok(longSuggestion.length>240);
 assert.equal(suggestionText(longSuggestion),longSuggestion);
 const veryLong='word '.repeat(300).trim();
 assert.equal(suggestionText(veryLong),veryLong);
 assert.equal(suggestionText('a'.repeat(300)+'\nmore'),null);
 assert.equal(suggestionText(null),null);
});

test('suggestionEligible and lastAssistantMessageId gate on idle top-level chats with completed assistant reply',()=>{
 const base=()=>({
  client:{hostInstanceId:'host-1',historyScope:'principal'},
  selectedSessionId:'s1',
  view:{},
  sessions:[{id:'s1',status:'idle',messages:[{id:'u1',role:'user',text:'Hi'},{id:'a1',role:'assistant',text:'Hello!'}]}],
 });
 assert.equal(suggestionEligible(base()),true);
 assert.equal(lastAssistantMessageId(base()),'a1');

 const busy=base();busy.sessions[0].status='working';
 assert.equal(suggestionEligible(busy),false);

 const subagent=base();subagent.sessions[0].parentSessionId='root';
 assert.equal(suggestionEligible(subagent),false);

 const withDraft=base();withDraft.view.draft='Typing';
 assert.equal(suggestionEligible(withDraft),false);
 assert.equal(suggestionDraftEmpty(withDraft.view),false);

 const withSettings=suggestionSettingsState(base(),'settings');
 assert.equal(suggestionEligible(withSettings),false);

 const userLast=base();userLast.sessions[0].messages.push({id:'u2',role:'user',text:'Next'});
 assert.equal(lastAssistantMessageId(userLast),null);

 const streaming=base();streaming.sessions[0].messages[1].streaming=true;
 assert.equal(lastAssistantMessageId(streaming),null);
});

test('plainSuggestionTab, plainSuggestionSpace, plainSuggestionSpaceInput and suggestionOutboxPending keep exact boundaries',()=>{
 assert.equal(plainSuggestionTab({key:'Tab',shiftKey:false,ctrlKey:false,metaKey:false,altKey:false,isComposing:false,keyCode:9,cancelable:true}),true);
 assert.equal(plainSuggestionTab({key:'Tab',shiftKey:true}),false);
 assert.equal(plainSuggestionTab({key:'Tab',isComposing:true}),false);
 assert.equal(plainSuggestionTab({key:'Tab',cancelable:false}),false);
 assert.equal(plainSuggestionSpace({key:' ',shiftKey:false,ctrlKey:false,metaKey:false,altKey:false,isComposing:false,keyCode:32,cancelable:true}),true);
 assert.equal(plainSuggestionSpace({key:' ',shiftKey:true,cancelable:true}),true,'iOS auto-capitalization sets shiftKey on empty fields');
 assert.equal(plainSuggestionSpace({key:' ',ctrlKey:true}),false);
 assert.equal(plainSuggestionSpace({key:' ',metaKey:true}),false);
 assert.equal(plainSuggestionSpace({key:' ',altKey:true}),false);
 assert.equal(plainSuggestionSpace({key:' ',isComposing:true}),false);
 assert.equal(plainSuggestionSpace({key:' ',keyCode:229}),false);
 assert.equal(plainSuggestionSpace({key:' ',cancelable:false}),false);
 assert.equal(plainSuggestionSpace({key:'a'}),false);
 assert.equal(plainSuggestionSpaceInput({inputType:'insertText',data:' ',cancelable:true,isComposing:false}),true);
 assert.equal(plainSuggestionSpaceInput({inputType:'insertText',data:' ',cancelable:false,isComposing:false}),false);
 assert.equal(plainSuggestionSpaceInput({inputType:'insertText',data:' ',cancelable:true,isComposing:true}),false);
 assert.equal(plainSuggestionSpaceInput({inputType:'insertText',data:'hello ',cancelable:true,isComposing:false}),false);
 assert.equal(plainSuggestionSpaceInput({inputType:'insertCompositionText',data:' ',cancelable:true,isComposing:false}),false);
 assert.equal(plainSuggestionSpaceInput({inputType:'insertFromPaste',data:' ',cancelable:true,isComposing:false}),false);
 assert.equal(plainSuggestionDismiss({key:'Backspace',repeat:false,shiftKey:false,ctrlKey:false,metaKey:false,altKey:false,isComposing:false,keyCode:8,cancelable:true}),true);
 assert.equal(plainSuggestionDismiss({key:'Delete',repeat:false,shiftKey:false,ctrlKey:false,metaKey:false,altKey:false,isComposing:false,keyCode:46,cancelable:true}),true);
 assert.equal(plainSuggestionDismiss({key:'Escape',repeat:false,shiftKey:false,ctrlKey:false,metaKey:false,altKey:false,isComposing:false,keyCode:27,cancelable:true}),true);
 assert.equal(plainSuggestionDismiss({key:'Backspace',repeat:true,cancelable:true}),false,'held Backspace repeat must not dismiss restored suggestion');
 assert.equal(plainSuggestionDismiss({key:'Delete',repeat:true,cancelable:true}),false);
 assert.equal(plainSuggestionDismiss({key:'Escape',repeat:true,cancelable:true}),false,'held Escape repeat must not dismiss restored suggestion');
 assert.equal(plainSuggestionDismiss({key:'Escape',ctrlKey:true,cancelable:true}),false);
 assert.equal(plainSuggestionDismiss({key:'Escape',cancelable:false}),false);
 assert.equal(plainSuggestionDismiss({key:'Backspace',shiftKey:true,cancelable:true}),false);
 assert.equal(plainSuggestionDismiss({key:'Backspace',ctrlKey:true,cancelable:true}),false);
 assert.equal(plainSuggestionDismiss({key:'Backspace',metaKey:true,cancelable:true}),false);
 assert.equal(plainSuggestionDismiss({key:'Backspace',altKey:true,cancelable:true}),false);
 assert.equal(plainSuggestionDismiss({key:'Backspace',isComposing:true,cancelable:true}),false);
 assert.equal(plainSuggestionDismiss({key:'Backspace',keyCode:229,cancelable:true}),false);
 assert.equal(plainSuggestionDismiss({key:'Backspace',cancelable:false}),false);
 assert.equal(plainSuggestionDismiss({key:'a',repeat:false,cancelable:true}),false);
 assert.equal(suggestionScope({client:{hostInstanceId:'h',historyScope:'s'}}),JSON.stringify(['h','s']));
 assert.equal(suggestionOutboxPending([{closed:false,scope:'sc',sessionId:'s1'}],'sc','s1'),true);
 assert.equal(suggestionOutboxPending([{closed:true,scope:'sc',sessionId:'s1'}],'sc','s1'),false);
});

test('insertComposerSuggestion inserts literal text in one undoable step',()=>{
 let state=composerState('');
 const view={
  composing:false,
  focused:false,
  get state(){return state;},
  dispatch(tr){state=state.apply(tr);},
  focus(){this.focused=true;},
 };
 assert.equal(insertComposerSuggestion(view,'**literal** suggestion'),true);
 assert.equal(view.focused,true);
 assert.equal(composerMarkdown(state.doc),'\\*\\*literal\\*\\* suggestion');
 assert.equal(undo(state,tr=>view.dispatch(tr)),true);
 assert.equal(composerMarkdown(state.doc),'');
 assert.equal(redo(state,tr=>view.dispatch(tr)),true);
 assert.equal(composerMarkdown(state.doc),'\\*\\*literal\\*\\* suggestion');

 // Full long suggestion (>240 chars) inserts intact without truncation.
 state=composerState('');
 const longText='Step through the migration checklist carefully. '.repeat(12).trim();
 assert.ok(longText.length>500);
 assert.equal(insertComposerSuggestion(view,longText),true);
 assert.equal(composerMarkdown(state.doc),longText);
});

test('draftSuggestionText preserves multiline Markdown and emoji ZWJ while rejecting controls and bidi overrides',()=>{
 assert.equal(draftSuggestionText('Line 1\r\n\r\n- Bullet 1\n- Bullet 2'),'Line 1\n\n- Bullet 1\n- Bullet 2');
 assert.equal(draftSuggestionText('Family emoji: 👨‍👩‍👧‍👦 and ✨'),'Family emoji: 👨‍👩‍👧‍👦 and ✨');
 assert.equal(draftSuggestionText('  indented\n\tcode  '),'indented\n\tcode');
 assert.equal(draftSuggestionText('   \n\t  '),null);
 assert.equal(draftSuggestionText('bad\x00char'),null);
 assert.equal(draftSuggestionText('bidi\u202eoverride'),null);
 assert.equal(draftSuggestionText('isolate\u2066text'),null);
 assert.equal(draftSuggestionText('lrm\u200etext'),null);
 assert.equal(draftSuggestionText(null),null);
});

test('draftAssistEligible allows Turn 0 and busy chats while blocking panels and message edit',()=>{
 const base=()=>({
  selectedSessionId:'s1',
  view:{draft:'polish this'},
  sessions:[{id:'s1',status:'working',messages:[{id:'u1',role:'user',text:'Hi'}]}],
 });
 assert.equal(draftAssistEligible(base()),true);
 assert.equal(draftAssistEligible({...base(),selectedSessionId:null}),true,'Turn 0 allowed');
 assert.equal(draftAssistEligible(suggestionSettingsState(base(),'settings')),false);
 assert.equal(draftAssistEligible({...base(),view:{draft:'x',messageEdit:{id:'u1'}}}),false);
 assert.equal(hasInlineQuotes({version:1,segments:[{type:'quote',quote:{excerpt:'hi'}}]}),true);
 assert.equal(hasInlineQuotes({version:1,segments:[{type:'text',text:'hi'}]}),false);
});

test('replaceComposerDraft parses multiline Markdown in one undoable step, verifies expectedDraft, and refuses inline quotes',()=>{
 let state=composerState('rough draft');
 const view={
  composing:false,
  focused:false,
  get state(){return state;},
  dispatch(tr){state=state.apply(tr);},
  focus(){this.focused=true;},
 };
 // Mismatched expectedDraft refuses without mutating.
 assert.equal(replaceComposerDraft(view,'Improved draft','stale draft'),false);
 assert.equal(composerMarkdown(state.doc),'rough draft');

 // Matching expectedDraft replaces with parsed Markdown in one undoable step.
 assert.equal(replaceComposerDraft(view,'Please refactor:\n\n- Keep tests green\n- Avoid breaking changes','rough draft'),true);
 assert.equal(view.focused,true);
 assert.match(composerMarkdown(state.doc),/Please refactor:/);
 assert.match(composerMarkdown(state.doc),/Keep tests green/);
 assert.equal(undo(state,tr=>view.dispatch(tr)),true);
 assert.equal(composerMarkdown(state.doc),'rough draft');

 // Inline quote reference blocks refuse replacement so quotes are never duplicated or lost.
 let quoted=composerState('',{version:1,segments:[
  {type:'quote',instanceId:'q1',quote:{messageId:'m1',sessionId:'s1',speaker:'Assistant',excerpt:'Quoted text',sourceDigest:'abc'}},
  {type:'text',text:'with quote'},
 ]});
 const qView={composing:false,get state(){return quoted;},dispatch(tr){quoted=quoted.apply(tr);},focus(){}};
 const before=composerMarkdown(quoted.doc);
 assert.equal(replaceComposerDraft(qView,'Replaced text',before),false);
 assert.equal(composerMarkdown(quoted.doc),before);

 // Normalized externally-loaded Markdown (- foo, __hi__, trailing newline) still replaces when caller's currentDraft matches expectedDraft.
 for(const raw of ['- foo','__hi__','foo\n']){
  let normState=composerState(raw);
  const normView={composing:false,get state(){return normState;},dispatch(tr){normState=normState.apply(tr);},focus(){}};
  assert.equal(replaceComposerDraft(normView,'Rewritten clean draft',raw,raw),true,`expected normalized draft ${JSON.stringify(raw)} to replace`);
  assert.equal(composerMarkdown(normState.doc),'Rewritten clean draft');
  // restoreComposerDraft restores the original user draft even if further edits occurred.
  assert.equal(restoreComposerDraft(normView,raw),true);
  assert.equal(composerMarkdown(normState.doc),composerMarkdown(composerState(raw).doc));
 }
});

test('MarkdownComposer renders ghost suggestion with Tab/dismiss controls, State 3 preview bar, and persistent SuggestionButton',()=>{
 const htmlWithGhost=renderToStaticMarkup(React.createElement(MarkdownComposer,{
  value:'',
  onChange:()=>{},
  onSend:()=>{},
  editorRef:{current:null},
  suggestion:{text:'Check the test results',accept(){},dismiss(){}},
 }));
 assert.match(htmlWithGhost,/data-suggestion-visible="true"/);
 assert.match(htmlWithGhost,/class="a-composer-suggestion"/);
 assert.match(htmlWithGhost,/Check the test results/);
 assert.doesNotMatch(htmlWithGhost,/Suggested message · not sent/,'Banner label is removed');
 assert.match(htmlWithGhost,/class="a-composer-suggestion-accept"[^>]*aria-label="Use suggested message"/);
 assert.match(htmlWithGhost,/aria-keyshortcuts="Tab"/);
 assert.match(htmlWithGhost,/<kbd>Tab<\/kbd>/);
 assert.match(htmlWithGhost,/class="a-composer-suggestion-dismiss"[^>]*aria-label="Dismiss suggested message"/);
 assert.match(htmlWithGhost,/class="a-sr-only"[^>]*data-private="true"[^>]*>Suggested message: Check the test results\. Press Tab to use\.<\/span>/);
 assert.doesNotMatch(htmlWithGhost,/a-composer-suggestion-touch-label/);

 // Notice stays visible alongside a retained ghost or draft preview (e.g. after a retry repeats or returns empty).
 const htmlNoticeWithGhost=renderToStaticMarkup(React.createElement(MarkdownComposer,{
  value:'',
  onChange:()=>{},
  onSend:()=>{},
  editorRef:{current:null},
  suggestion:{text:'Check the test results',accept(){},dismiss(){}},
  suggestionNotice:'No different suggestion available right now.',
 }));
 assert.match(htmlNoticeWithGhost,/data-part="suggestion-notice"/);
 assert.match(htmlNoticeWithGhost,/No different suggestion available right now\./);

 // Non-empty draft hides the ghost placeholder immediately, and renders State 3 preview bar when draftSuggestion matches baseDraft.
 const htmlWithDraft=renderToStaticMarkup(React.createElement(MarkdownComposer,{
  value:'Custom text',
  onChange:()=>{},
  onSend:()=>{},
  editorRef:{current:null},
  suggestion:{text:'Check the test results',accept(){},dismiss(){}},
  draftSuggestion:{text:'Polished text\n\nWith [link](https://example.com)',baseDraft:'Custom text',accept(){},dismiss(){}},
 }));
 assert.match(htmlWithDraft,/data-suggestion-visible="false"/);
 assert.doesNotMatch(htmlWithDraft,/class="a-composer-suggestion"/);
 assert.match(htmlWithDraft,/data-part="draft-suggestion-preview"/);
 assert.match(htmlWithDraft,/data-private="true"/);
 assert.match(htmlWithDraft,/Polished text/);
 // Raw text preview never parses clickable anchor links.
 assert.doesNotMatch(htmlWithDraft,/<a\s+href=/);
 assert.match(htmlWithDraft,/class="a-draft-suggestion-accept"[^>]*aria-label="Use suggested message"/);
 assert.match(htmlWithDraft,/class="a-draft-suggestion-dismiss"[^>]*aria-label="Dismiss suggested message"/);

 // Mismatched baseDraft hides the preview bar automatically.
 const htmlStalePreview=renderToStaticMarkup(React.createElement(MarkdownComposer,{
  value:'Edited text',
  onChange:()=>{},
  onSend:()=>{},
  editorRef:{current:null},
  draftSuggestion:{text:'Polished text',baseDraft:'Custom text',accept(){},dismiss(){}},
 }));
 assert.doesNotMatch(htmlStalePreview,/data-part="draft-suggestion-preview"/);

 // CSS covers ghost, State 3 preview bar, undo bar, and persistent lightbulb button with reduced-motion and forced-colors.
 const css=readFileSync(new URL('../src/transcript-suggestion.css',import.meta.url),'utf8');
 assert.match(css,/\[data-suggestion-visible=true\] \.a-markdown-composer\[data-empty=true\]::before\{content:none\}/);
 assert.match(css,/\.a-composer-suggestion\{[^}]*pointer-events:none/);
 assert.match(css,/\.a-compact-composer \.a-composer-suggestion\{padding:5px 7px\}/);
 assert.match(css,/\.a-composer-suggestion-accept\{[^}]*pointer-events:auto[^}]*min-height:0/);
 assert.match(css,/\.a-composer-suggestion-dismiss\{[^}]*pointer-events:auto/);
 assert.match(css,/\.a-draft-suggestion-preview\{/);
 assert.match(css,/\.a-draft-suggestion-body\{[^}]*max-height:min\(10rem,30dvh\)/);
 assert.match(css,/\.a-suggestion-trigger\{/);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)\{[\s\S]*\.a-suggestion-trigger\[data-pending=true\] svg\{animation:none/);
 assert.match(css,/@media\(forced-colors:active\)\{[\s\S]*\.a-suggestion-trigger\[data-pending=true\]:not\(:focus-visible\)\{outline:1px dashed Highlight/);
 assert.match(css,/@media\(forced-colors:active\)\{[\s\S]*\.a-suggestion-trigger\[data-pending=true\] svg\{animation:none;opacity:1\}/);
 const actionFeedbackCss=readFileSync(new URL('../src/action-feedback.css',import.meta.url),'utf8');
 assert.match(actionFeedbackCss,/button:where\(:not\(\.a-suggestion-trigger\)\):is\(\[data-action-pending\],\[aria-busy="true"\]\)>svg:first-child/);

 // SuggestionButton renders hidden when not visible, solid when idle, and pulsing when pending.
 assert.equal(renderToStaticMarkup(React.createElement(SuggestionButton,{button:{visible:false}})),'');
 const htmlIdle=renderToStaticMarkup(React.createElement(SuggestionButton,{button:{visible:true,pending:false,disabled:false,mode:'restore',label:'Restore suggested message',title:'Restore suggested message'}}));
 assert.match(htmlIdle,/type="button"/);
 assert.match(htmlIdle,/class="a-suggestion-trigger"/);
 assert.match(htmlIdle,/data-part="suggestion-trigger"/);
 assert.match(htmlIdle,/data-pending="false"/);
 assert.match(htmlIdle,/data-private="true"/);
 assert.match(htmlIdle,/aria-label="Restore suggested message"/);
 const htmlPending=renderToStaticMarkup(React.createElement(SuggestionButton,{button:{visible:true,pending:true,disabled:false,mode:'cancel',label:'Cancel suggestion',title:'Thinking… Click to cancel'}}));
 assert.match(htmlPending,/data-pending="true"/);
 assert.match(htmlPending,/aria-busy="true"/);
 assert.match(htmlPending,/<svg[\s>]/);
});

test('focusComposerFromSurface focuses editor on clicks in empty composer space but ignores buttons, attachments and editor',()=>{
 function makeTarget(matches){
  return {
   nodeType:1,
   closest(selector){
    const parts=selector.split(',').map(s=>s.trim());
    return parts.some(p=>matches.includes(p))?this:null;
   },
  };
 }
 let focused=0,prevented=0;
 const editor={focus(){focused++;},getAttribute(){return 'false';}};

 // Click on empty compose-surface / writing area / ghost text -> focuses editor.
 const emptyEvt={button:0,target:makeTarget([]),preventDefault(){prevented++;}};
 assert.equal(focusComposerFromSurface(emptyEvt,editor),true);
 assert.equal(focused,1);assert.equal(prevented,1);

 // Click on a Text node inside empty area -> walks up to parentElement and focuses editor.
 const textEvt={button:0,target:{nodeType:3,parentElement:makeTarget([])},preventDefault(){prevented++;}};
 assert.equal(focusComposerFromSurface(textEvt,editor),true);
 assert.equal(focused,2);

 // Click on interactive controls or editor itself -> does not interfere.
 for(const match of ['button','a','input','select','.a-attachment','.a-model-popover','.a-markdown-composer']){
  const evt={button:0,target:makeTarget([match]),preventDefault(){prevented++;}};
  assert.equal(focusComposerFromSurface(evt,editor),false,match);
 }
 assert.equal(focused,2);

 // Right-click or disabled editor -> does not focus.
 assert.equal(focusComposerFromSurface({button:2,target:makeTarget([]),preventDefault(){}},editor),false);
 assert.equal(focusComposerFromSurface(emptyEvt,{focus(){focused++;},getAttribute:a=>a==='aria-disabled'?'true':'false'}),false);
 assert.equal(focused,2);
});
