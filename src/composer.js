/** Presentation only: keep short prompts compact; give rich/long content full width. */
export function composerExpanded({draft='',attachments=[],quote=null}={}){
 return !!quote||attachments.length>0||draft.includes('\n')||draft.length>80;
}

/** Fit the mounted selection popup, including its link form and validation text.
 * Geometry only: never move focus, scroll a control into view or edit selection.
 */
export function observeComposerToolbar(element,anchor){
 const win=element.ownerDocument.defaultView,viewport=win.visualViewport;
 let disposed=false;
 const position=()=>{
  if(disposed)return;
  const width=viewport?.width??win.innerWidth,height=viewport?.height??win.innerHeight;
  const left=(viewport?.offsetLeft||0)+8,top=(viewport?.offsetTop||0)+8;
  const maxBottom=Math.max(top,top+height-16);
  element.style.maxWidth=`${Math.max(0,width-16)}px`;
  element.style.maxHeight=`${Math.max(0,height-16)}px`;
  const bounds=element.getBoundingClientRect();
  element.style.left=`${Math.max(left,Math.min(anchor.left,left+width-16-bounds.width))}px`;
  let targetTop;
  if(typeof anchor.anchorTop==='number'){
   const gap=anchor.gap??8,bottomAnchor=anchor.anchorBottom??anchor.anchorTop;
   const above=anchor.anchorTop-bounds.height-gap,below=bottomAnchor+gap;
   if(above>=top)targetTop=above;
   else if(below+bounds.height<=maxBottom)targetTop=below;
   else targetTop=(anchor.anchorTop-top)>=(maxBottom-bottomAnchor)?top:Math.max(top,maxBottom-bounds.height);
  }else targetTop=anchor.top;
  element.style.top=`${Math.max(top,Math.min(targetTop,Math.max(top,maxBottom-bounds.height)))}px`;
 };
 position();
 const resize=new win.ResizeObserver(position);resize.observe(element,{box:'border-box'});
 win.addEventListener('resize',position);viewport?.addEventListener('resize',position);viewport?.addEventListener('scroll',position);
 return()=>{disposed=true;resize.disconnect();win.removeEventListener('resize',position);viewport?.removeEventListener('resize',position);viewport?.removeEventListener('scroll',position)};
}

/** All values are border-box pixels in the conversation panel, never global vh.
 * Aim for 75% reading space, relax to 2/3 for three lines + chrome. If those
 * cannot coexist, the form scrolls. Very large type/short panels may use up to
 * half just to fit three lines, never to expand attachment or control chrome.
 * blockHeight is the tallest collapsed quote card of the draft, or 0.
 */
export function composerHeightBudget({panelHeight,reservedHeight=0,chromeHeight=0,outsideHeight=0,lineHeight=24,editorInsets=20,hasTranscript=true,blockHeight=0}){
 const threeLines=Math.ceil(lineHeight*3+editorInsets);
 // A collapsed quote card is read as one block. With one in the draft the form
 // may ask for the room to show it whole. A third of the panel is the ordinary
 // preference, not a wall for that: the half-panel hard limit below, with the
 // reserved rows and margins, is. It is a wish, not a minimum: where the room
 // is not there the three-line minimum stands and the editor scrolls.
 const blockWish=blockHeight>0?chromeHeight+Math.ceil(blockHeight+editorInsets)+outsideHeight:0;
 // A new chat has setup controls, but no transcript to reserve reading space for.
 // Let its ordinary controls and writing capacity fit before scrolling the form.
 const hardLimit=Math.max(0,Math.floor(panelHeight/(hasTranscript?2:1)-reservedHeight-outsideHeight));
 const preferred=Math.max(blockWish,hasTranscript?Math.max(panelHeight/4,Math.min(panelHeight/3,chromeHeight+threeLines+outsideHeight))
  :chromeHeight+threeLines+outsideHeight);
 const readingSpacePossible=hardLimit>=44;
 const formMaxHeight=Math.max(0,Math.floor(readingSpacePossible
  ?Math.min(hardLimit,Math.max(preferred-outsideHeight,Math.min(threeLines,hardLimit)))
  // Sibling notices leave less than one usable control in the protected half. Keep a
  // control-sized scrollport reachable rather than silently clipping the form.
  :Math.min(44,Math.max(0,panelHeight-reservedHeight-outsideHeight))));
 const fittingLines=Math.max(0,Math.floor((formMaxHeight-editorInsets)/lineHeight));
 const editorMinHeight=fittingLines>=3?threeLines:fittingLines>=2?Math.ceil(lineHeight*2+editorInsets):formMaxHeight;
 const editorMaxHeight=Math.max(editorMinHeight,formMaxHeight-chromeHeight);
 return {formMaxHeight,editorMinHeight,editorMaxHeight,minimumLines:Math.min(3,fittingLines),
  chromeScroll:chromeHeight+editorMinHeight>formMaxHeight,readingSpacePossible};
}

export function composerOverflow({scrollTop=0,scrollHeight=0,clientHeight=0,paddingTop=0,paddingBottom=0}){
 const top=Math.max(0,scrollTop),overflow=scrollHeight-clientHeight>1;
 return {above:overflow&&top-paddingTop>1,below:overflow&&scrollHeight-paddingBottom-clientHeight-top>1};
}

export function updateComposerOverflow(element){
 if(!element)return;
 const style=element.ownerDocument?.defaultView?.getComputedStyle?.(element);
 const {above,below}=composerOverflow({
  scrollTop:element.scrollTop,scrollHeight:element.scrollHeight,clientHeight:element.clientHeight,
  paddingTop:number(style?.paddingTop),paddingBottom:number(style?.paddingBottom),
 }),host=element.closest?.('.a-markdown-composer-host');
 if(host){host.dataset.overflowAbove=String(above);host.dataset.overflowBelow=String(below);}
}

const number=value=>Number.parseFloat(value)||0;
const panelCaps=new WeakMap(),panelCapProperty='--a-composer-visible-panel-height';
function setComposerPanelCap(conversation,element,value){
 let cap=panelCaps.get(conversation);
 if(!cap){
  cap={previous:conversation.style.getPropertyValue(panelCapProperty),priority:conversation.style.getPropertyPriority?.(panelCapProperty)||''};
  panelCaps.set(conversation,cap);
 }
 cap.owner=element;cap.applied=value;
 if(conversation.style.getPropertyValue(panelCapProperty)!==value)conversation.style.setProperty(panelCapProperty,value);
}
function releaseComposerPanelCap(conversation,element){
 const cap=conversation&&panelCaps.get(conversation);
 if(!cap||cap.owner!==element)return;
 // A form-less question editor never owns this cap. A replacement main editor
 // or another owner changing the style must not lose its value on old cleanup.
 if(conversation.style.getPropertyValue(panelCapProperty)===cap.applied){
  if(cap.previous)conversation.style.setProperty(panelCapProperty,cap.previous,cap.priority);
  else conversation.style.removeProperty(panelCapProperty);
 }
 panelCaps.delete(conversation);
}
function revealComposerCaret(element){
 const doc=element.ownerDocument,selection=doc?.getSelection?.();
 if(doc?.activeElement!==element||!selection?.focusNode||!element.contains(selection.focusNode))return;
 // Geometry only. Do not replace the DOM selection or dispatch an edit (in
 // particular during native composition). Native scrollports retain the caret.
 const range=doc.createRange();
 range.setStart(selection.focusNode,selection.focusOffset);range.collapse(true);
 const reveal=(scrollport,padTop=0,padBottom=0)=>{
  const caret=range.getBoundingClientRect(),box=scrollport.getBoundingClientRect();
  if(!caret.height||!box.height)return;
  if(caret.bottom>box.bottom-padBottom)scrollport.scrollTop+=caret.bottom-(box.bottom-padBottom);
  else if(caret.top<box.top+padTop)scrollport.scrollTop-=(box.top+padTop)-caret.top;
 };
 const style=doc.defaultView?.getComputedStyle?.(element);
 reveal(element,number(style?.paddingTop),number(style?.paddingBottom));
 const form=element.closest?.('.a-composer');if(form)reveal(form);
}

// The tallest collapsed quote card of this editor. Its own box only: a card's
// margins depend on where it stands, and moving a card must not change the
// capacity. An expanded card has no bound and does not count. Only this
// editor is read, in the resize pass.
function quoteBlockHeight(element){
 let tallest=0;
 for(const card of element.querySelectorAll?.('.a-composer-quote')||[]){
  if(!card.querySelector('[aria-expanded="true"]'))tallest=Math.max(tallest,card.getBoundingClientRect().height);
 }
 return tallest;
}

function composerPanelBudget(element,lineHeight,editorInsets,blockHeight=0){
 const conversation=element.closest?.('.a-conversation'),form=element.closest?.('.a-composer');
 const messages=conversation?.querySelector('.a-messages'),win=element.ownerDocument?.defaultView;
 if(!win||!form||!messages||!element.getClientRects().length)return null;
 const viewport=win.visualViewport,viewportBottom=(viewport?.offsetTop||0)+(viewport?.height||win.innerHeight);
 // The OS keyboard can shrink only the visual viewport, not the shell's layout
 // viewport. Cap this panel locally so its bottom controls do not stay beneath it.
 const visibleHeight=`${Math.max(0,viewportBottom-conversation.getBoundingClientRect().top)}px`;
 setComposerPanelCap(conversation,element,visibleHeight);
 const box=conversation.getBoundingClientRect(),style=win.getComputedStyle(conversation);
 const top=Math.max(box.top+number(style.borderTopWidth)+number(style.paddingTop),viewport?.offsetTop||0);
 const bottom=Math.min(box.bottom-number(style.borderBottomWidth)-number(style.paddingBottom),viewportBottom);
 if(bottom<=top)return null;
 // A transcript wrapper may be inserted by the shell; do not depend on its name
 // or on the messages' current (possibly already squeezed) top/bottom positions.
 let messageRow=messages;
 while(messageRow.parentElement&&messageRow.parentElement!==conversation)messageRow=messageRow.parentElement;
 const rows=[...conversation.children].filter(row=>win.getComputedStyle(row).position!=='absolute'&&win.getComputedStyle(row).position!=='fixed'&&row.getClientRects().length);
 const margins=row=>{const s=win.getComputedStyle(row);return number(s.marginTop)+number(s.marginBottom);};
 const reservedHeight=rows.filter(row=>row!==form&&row!==messageRow).reduce((sum,row)=>sum+row.getBoundingClientRect().height+margins(row),0)
  +Math.max(0,rows.length-1)*number(style.rowGap)+margins(messageRow)+Math.max(0,messageRow.getBoundingClientRect().height-messages.getBoundingClientRect().height);
 // Temporarily remove only our form bound to measure ALL natural chrome,
 // including wrapped controls, attachments and notices. Never touch editor DOM.
 const scrollTop=form.scrollTop;
 form.style.maxHeight='none';
 const chromeHeight=Math.max(0,form.getBoundingClientRect().height-element.getBoundingClientRect().height);
 const budget=composerHeightBudget({panelHeight:bottom-top,reservedHeight,chromeHeight,outsideHeight:margins(form),lineHeight,editorInsets,blockHeight,
  hasTranscript:!conversation.classList?.contains('is-empty')});
 form.style.maxHeight=`${budget.formMaxHeight}px`;
 form.dataset.minimumLines=String(budget.minimumLines);
 form.dataset.chromeScroll=String(budget.chromeScroll);
 form.dataset.readingSpacePossible=String(budget.readingSpacePossible);
 form.scrollTop=scrollTop;
 return budget;
}

/** Re-measure after any draft update, including agent-origin updates. */
export function resizeComposer(element,{revealCaret=true}={}){
 if(!element)return;
 const form=element.closest?.('.a-composer');
 const prevFormMax=form?.style.maxHeight??'';
 const prevMin=element.style.minHeight,prevMax=element.style.maxHeight;
 const style=element.ownerDocument?.defaultView?.getComputedStyle(element);
 const lineHeight=number(style?.lineHeight)||number(style?.fontSize)*1.5||24;
 const editorInsets=style?number(style.paddingTop)+number(style.paddingBottom)+number(style.borderTopWidth)+number(style.borderBottomWidth):20;
 const budget=composerPanelBudget(element,lineHeight,editorInsets,quoteBlockHeight(element));
 // Three lines are writing capacity, not empty space to reserve for every
 // short prompt. Rich text grows naturally up to the same reading-space cap.
 const capacity=budget?.editorMinHeight??lineHeight*3+editorInsets;
 const minimum=budget?Math.min(capacity,Math.ceil(lineHeight+editorInsets)):capacity,maximum=budget?.editorMaxHeight??capacity;
 const minHeight=`${minimum}px`,maxHeight=`${maximum}px`;
 if(element.style.minHeight!==minHeight)element.style.minHeight=minHeight;
 if(element.style.maxHeight!==maxHeight)element.style.maxHeight=maxHeight;
 // Rich text blocks size naturally; only textareas need scrollHeight sizing.
 element.style.overflowY='auto';
 if(!element.hasAttribute?.('contenteditable')){
  element.style.height='auto';
  element.style.height=`${Math.max(minimum,Math.min(maximum,element.scrollHeight+editorInsets-(style?number(style.paddingTop)+number(style.paddingBottom):20)))}px`;
  element.style.resize='none';
 }
 const boundsChanged=(form?.style.maxHeight??'')!==prevFormMax||element.style.minHeight!==prevMin||element.style.maxHeight!==prevMax;
 if(revealCaret===true||(revealCaret==='if-bounds-changed'&&boundsChanged))revealComposerCaret(element);
 updateComposerOverflow(element);
}

/** Layout-only changes (font size, uploads, Latest, notices) also consume space. */
export function observeComposerLayout(element){
 const conversation=element?.closest?.('.a-conversation'),win=element?.ownerDocument?.defaultView;
 if(!win?.ResizeObserver||!win?.MutationObserver)return ()=>{};
 const form=element.closest?.('.a-composer');
 let frame=null,disposed=false;
 const schedule=()=>{
  if(disposed||frame!==null)return;
  frame=win.requestAnimationFrame(()=>{frame=null;if(!disposed)resizeComposer(element,{revealCaret:'if-bounds-changed'})});
 };
 const resize=new win.ResizeObserver(schedule),children=new Set();
 if(conversation){
  resize.observe(conversation);
  // A dismissed banner above .a-layout expands the parent container while
  // --a-composer-visible-panel-height still caps .a-conversation itself.
  if(conversation.parentElement)resize.observe(conversation.parentElement);
 }
 resize.observe(element,{box:'border-box'});
 const sync=()=>{
  const next=new Set([...(conversation?.children||[]),...(form?.querySelectorAll('*')||[])].filter(child=>child!==element&&!element.contains(child)));
  for(const child of children)if(!next.has(child)){resize.unobserve(child);children.delete(child)}
  for(const child of next)if(!children.has(child)){children.add(child);resize.observe(child)}
  schedule();
 };
 const mutation=new win.MutationObserver(records=>{
  if(records.some(record=>!element.contains(record.target)))sync();else schedule();
 });
 // Ignore transcript streaming and our own styles. Nested composer chrome can
 // change without changing the already-capped form's border-box dimensions.
 if(conversation)mutation.observe(conversation,{childList:true});
 if(form)mutation.observe(form,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['class','hidden']});
 // A capped long editor need not change its border-box when inherited type
 // changes. Observe appearance-bearing ancestors, not our own inline bounds.
 const typography=new win.MutationObserver(schedule),layoutHost=conversation?.parentElement?.parentElement||null;
 for(let ancestor=conversation;ancestor;ancestor=ancestor.parentElement)
  typography.observe(ancestor,{attributes:true,attributeFilter:['style','class'],...(ancestor===layoutHost?{childList:true}:{})});
 sync();
 const overflow=()=>updateComposerOverflow(element);
 element.addEventListener('scroll',overflow,{passive:true});
 element.ownerDocument?.fonts?.addEventListener('loadingdone',schedule);
 win.addEventListener('resize',schedule);win.visualViewport?.addEventListener('resize',schedule);win.visualViewport?.addEventListener('scroll',schedule);
 return()=>{disposed=true;resize.disconnect();mutation.disconnect();typography.disconnect();element.removeEventListener('scroll',overflow);element.ownerDocument?.fonts?.removeEventListener('loadingdone',schedule);releaseComposerPanelCap(conversation,element);if(frame!==null)win.cancelAnimationFrame(frame);win.removeEventListener('resize',schedule);win.visualViewport?.removeEventListener('resize',schedule);win.visualViewport?.removeEventListener('scroll',schedule)};
}

/** Content wins over voice/Stop; a pending upload must never become a voice launch. */
export function composerPrimaryAction({draft='',attachments=[],uploading=false,working=false,responseActive=false,stopping=false,voiceStatus='idle',voiceStarting=false,voiceAvailable=true,busy=false,newChatPending=false,sending=false,historyPending=false,executionUnavailable=false}={}){
 const content=!!draft.trim()||attachments.length>0;
 if(content||uploading)return {action:'conversation.send',label:'Send message',icon:'send',disabled:!content||busy||newChatPending||uploading||historyPending||executionUnavailable};
 if(!['idle','ended','error'].includes(voiceStatus))return {action:'call.end',label:'End voice call',icon:'cancel',disabled:voiceStatus==='ending'};
 if(responseActive)return {action:'conversation.stop',label:stopping?'Cancelling response…':'Cancel response',icon:'cancel',disabled:stopping||executionUnavailable};
 if(newChatPending||sending||!voiceAvailable)return {action:'conversation.send',label:'Send message',icon:'send',disabled:true};
 return {action:'call.start',label:'Start voice call',icon:'voice',disabled:busy||voiceStarting||historyPending||executionUnavailable};
}

const COMPOSER_INTERACTIVE_SELECTOR='button, a, input, select, textarea, label, summary, [role="button"], [role="dialog"], [role="menu"], [role="listbox"], .a-attachment, .a-composer-format, .a-model-popover, .a-composer-options-panel';

/** Focus the composer editor when clicking anywhere inside the composer borders
 * outside interactive controls and outside ProseMirror itself.
 */
export function focusComposerFromSurface(event,editor,focus){
 if(!editor||(event?.button!==undefined&&event.button!==0))return false;
 if(editor.getAttribute?.('aria-disabled')==='true'||editor.getAttribute?.('aria-readonly')==='true')return false;
 const raw=event?.target,target=raw?.nodeType===3?raw.parentElement:raw;
 if(!target||typeof target.closest!=='function')return false;
 if(target.closest('.a-markdown-composer')||target.closest(COMPOSER_INTERACTIVE_SELECTOR))return false;
 event.preventDefault?.();
 if(typeof focus==='function')focus();
 else editor.focus?.();
 return true;
}
