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
import {composerState,insertComposerSuggestion,composerMarkdown} from '../src/markdown-composer.js';
import {focusComposerFromSurface} from '../src/composer.js';
import {undo,redo} from 'prosemirror-history';

const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {MarkdownComposer,SuggestionPendingIndicator}=await server.ssrLoadModule('/src/markdown-composer.jsx');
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

test('MarkdownComposer renders ghost suggestion inline as the placeholder with Tab hint and no banner',()=>{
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
 assert.match(htmlWithGhost,/class="a-sr-only"[^>]*data-private="true"[^>]*>Suggested message: Check the test results\. Press Tab to use\.<\/span>/);
 assert.doesNotMatch(htmlWithGhost,/a-composer-suggestion-touch-label/);
 assert.doesNotMatch(htmlWithGhost,/a-composer-suggestion-dismiss/);

 // Non-empty draft hides the ghost placeholder immediately.
 const htmlWithDraft=renderToStaticMarkup(React.createElement(MarkdownComposer,{
  value:'Custom text',
  onChange:()=>{},
  onSend:()=>{},
  editorRef:{current:null},
  suggestion:{text:'Check the test results',accept(){},dismiss(){}},
 }));
 assert.match(htmlWithDraft,/data-suggestion-visible="false"/);
 assert.doesNotMatch(htmlWithDraft,/class="a-composer-suggestion"/);

 // CSS hides Ask Amplifier... when suggestion is visible, keeps the same inline capsule on desktop and mobile, and expands touch hit area without distorting line height.
 const css=readFileSync(new URL('../src/transcript-suggestion.css',import.meta.url),'utf8');
 assert.match(css,/\[data-suggestion-visible=true\] \.a-markdown-composer\[data-empty=true\]::before\{content:none\}/);
 assert.match(css,/\.a-composer-suggestion\{[^}]*pointer-events:none/);
 assert.match(css,/\.a-compact-composer \.a-composer-suggestion\{padding:5px 7px\}/);
 assert.match(css,/\.a-composer-suggestion-accept\{[^}]*pointer-events:auto[^}]*min-height:0/);
 assert.match(css,/@media\(pointer:coarse\)\{[\s\S]*\.a-composer-suggestion-accept::after\{[^}]*position:absolute/);
 assert.match(css,/\.a-suggestion-pending\{/);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)\{[\s\S]*\.a-suggestion-pending svg\{animation:none/);
 assert.match(css,/@media\(forced-colors:active\)\{[\s\S]*\.a-suggestion-pending svg\{animation:none;opacity:1\}/);
 assert.doesNotMatch(css,/a-composer-suggestion-touch-label|a-composer-suggestion-dismiss/);

 // SuggestionPendingIndicator renders only while active, with private/decorative attributes.
 assert.equal(renderToStaticMarkup(React.createElement(SuggestionPendingIndicator,{active:false})),'');
 const htmlPending=renderToStaticMarkup(React.createElement(SuggestionPendingIndicator,{active:true}));
 assert.match(htmlPending,/class="a-suggestion-pending"/);
 assert.match(htmlPending,/data-part="suggestion-pending"/);
 assert.match(htmlPending,/data-private="true"/);
 assert.match(htmlPending,/aria-hidden="true"/);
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
