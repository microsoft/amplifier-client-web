import {conversationHistoryPending} from './history-window.js';
import {configurationHeld} from './configuration-recovery';
import {ownershipState} from './ownership.js';
import {modelCatalogFor} from './model-catalog.js';
import {useOutsideDismiss} from './use-outside-dismiss';
import React,{useEffect,useState,useRef,useId} from 'react';
import {X,Paperclip,Download,RefreshCw} from 'lucide-react';
import {providerFields} from './setup-data';
import {ModelSelect} from './model-select';
import {NextMessageImpact,bundleToolsMayChange,selectionImpact} from './next-message-impact';
import {ProviderSelect} from './model-selection-fields.jsx';
import {newChatSetup,draftDefaults} from './new-chat';
import {useComposerPopover} from './composer-popover';
import {providerOptions} from './provider-options';
import {useDraftDiscovery} from './use-draft-discovery';
import {AttachmentPreview} from './attachment-preview';
import {imageAttachment} from './attachment-view.js';
const EMPTY={};
export function AttachmentStrip({items=[],remove,act,sessionId,privateDraft=false,transcript=false}){
 const [error,setError]=useState(''),[pending,setPending]=useState(null),[image,setImage]=useState(null);
 const removals=useRef({sessionId,ids:new Set()});
 if(removals.current.sessionId!==sessionId)removals.current={sessionId,ids:new Set()};
 for(const id of removals.current.ids)if(!items.some(file=>file.id===id))removals.current.ids.delete(id);
 useEffect(()=>{if(image&&(image.sessionId!==sessionId||!items.some(file=>file.id===image.file.id)))setImage(null)},[sessionId,items,image]);
 const showImage=(file,event,imagePosition)=>setImage({file,sessionId,opener:event.currentTarget,imagePosition});
 const imageVisible=image&&image.sessionId===sessionId&&items.some(file=>file.id===image.file.id);
 async function removeDraft(file,event){
  const button=event.currentTarget;
  const removing=removals.current.ids;
  if(privateDraft&&removing.has(file.id))return;
  if(privateDraft)removing.add(file.id);
  if(privateDraft&&button.ownerDocument.activeElement===button){
   // Move before the focused control unmounts. Only draft removals participate;
   // submitted cards and newer focus elsewhere keep their existing behavior.
   const card=button.closest('.a-attachment'),strip=card.parentElement;
   const cards=[...strip.children].filter(node=>node.classList.contains('a-attachment')),index=cards.indexOf(card);
   const eligible=node=>!removing.has(node.dataset.attachmentId);
   const neighbor=cards.slice(index+1).find(eligible)||cards.slice(0,index).reverse().find(eligible);
   const target=neighbor?.querySelector('[data-action="attachment.remove"]')||strip.closest('.a-composer')?.querySelector('[role="textbox"]');
   // Let the native form scrollport reveal the next target, including a
   // wrapped card below the fold. The transcript is a separate scroll owner.
   target?.focus();
  }
  try{
   const result=await remove(file.id);
   // Successful receipt may arrive before the item-removal render. Keep that
   // destination fenced until it disappears. A reported error ends this local
   // pending state, not an uncertain host effect; it never starts a retry or
   // clears the App's feedback. Old sessions settle only their own Set.
   if(result?.accepted===false||result?.removalPending===false)removing.delete(file.id);
   return result;
  }catch(error){removing.delete(file.id);throw error}
 }
 async function preview(file){
  if(pending)return;setPending(file.id);setError('');
  try{await act('canvas.openAttachment',{sessionId,id:file.id})}
  catch(error){setError(error.message||'Could not open this attachment. You can still download it.')}
  finally{setPending(null)}
 }
 if(!items.length)return null;
 const imageNames=new Map();
 if(transcript&&!privateDraft)for(const file of items)if(imageAttachment(file)){
  const group=imageNames.get(file.name)||{total:0,seen:0};
  group.total++;imageNames.set(file.name,group);
 }
 return <div className="a-attachments" data-private={privateDraft||undefined} data-transcript-images={imageNames.size>0||undefined}>{items.map(file=>{
  const isImage=imageAttachment(file),group=isImage&&imageNames.get(file.name);
  const position=group&&group.total>1?`${++group.seen} of ${group.total}`:null;
  const label=file.name+(position?`, image ${position}`:'');
  const size=`${Math.ceil(file.size/1024)} KB`;
  return <div className="a-attachment" key={file.id} data-attachment-id={file.id} data-transcript-image={!!group||undefined}>
   {group?<button type="button" className="a-attachment-preview-button a-transcript-image-preview" aria-haspopup="dialog" aria-label={`Preview ${position?`${position}: `:''}${file.name}`} title={file.name} onClick={e=>showImage(file,e,position)}>
    <img src={file.url} alt=""/><span className="a-transcript-image-caption"><small>{position?`Preview ${position}`:'Preview image'}</small><span className="a-attachment-label">{file.name}</span><small>{size}</small></span>
   </button>:isImage?<>
    <button type="button" className="a-attachment-preview-button" aria-haspopup="dialog" aria-label={'Preview '+file.name} onClick={e=>showImage(file,e)}><img src={file.url} alt={file.name}/></button>
    <button type="button" className="a-attachment-preview-button a-attachment-preview-name" aria-haspopup="dialog" aria-label={'Preview '+file.name} title={file.name} onClick={e=>showImage(file,e)}><span className="a-attachment-label">{file.name}</span><small>{size}</small></button>
   </>:<><Paperclip/>{act&&sessionId&&file.mime==='text/plain'&&file.size<=1000000?
    <button type="button" className="a-link" disabled={!!pending} data-action="canvas.openAttachment" title={file.name} onClick={()=>preview(file)}><span className="a-attachment-label">{file.source==='clipboard-text'?(file.preview||'Pasted text'):file.name}</span><small>{size}</small></button>
    :<a href={file.url} target="_blank" rel="noopener noreferrer" title={file.name}><span className="a-attachment-label">{file.source==='clipboard-text'?(file.preview||'Pasted text'):file.name}</span><small>{file.source==='clipboard-text'?'Pasted text · ':''}{size}</small></a>}</>}
   {act&&sessionId&&<a href={file.url} download={file.name} aria-label={'Download '+label}><Download size={14}/></a>}
   {remove&&<button type="button" className="a-icon" aria-label={'Remove '+file.name} data-action="attachment.remove" onClick={event=>removeDraft(file,event)}><X/></button>}
  </div>;
 })}{error&&<span role="alert">{error}</span>}{imageVisible&&<AttachmentPreview key={image.file.id} {...image} privateDraft={privateDraft} onClose={()=>setImage(null)}/>}</div>;
}
function configuredEffort(row,model){
 const field=providerFields(row,{model,default_model:model}).find(field=>field.id==='reasoning_effort');
 return row?.effort||row?.config?.reasoning_effort||row?.info?.defaults?.reasoning_effort||field?.default||'';
}
function requestEfforts(metadata,row,model){
 const choices=metadata?.modelListInfo?.request_reasoning_efforts?.[model]??row?.modelListInfo?.request_reasoning_efforts?.[model];
 return Array.isArray(choices)?choices:null;
}
export function nextMessageBlocked(session,working=false){
 // Saving future intent neither interrupts nor reconfigures active work.
 // Actual unresolved mutations and remote ownership still need resolution.
 return !!(configurationHeld(session)||ownershipState(session).blocked);
}
// Bridge only our acknowledged saves while their state update is in flight.
// Never replace an action's captured revision with a later poll/client revision.
export function useNextMessageConfiguration(session,act,sharedControl=null){
 const sessionId=session?.id,revision=session?.nextMessageRevision||0,owner=useRef(null);
 const [saving,setSaving]=useState(null);
 if(!owner.current||owner.current.sessionId!==sessionId)owner.current={sessionId,pending:false,ack:null};
 async function configure(patch,capturedRevision=revision){
  const request=owner.current;
  if(request.sessionId!==sessionId||request.pending)return false;
  const ack=request.ack,expectedRevision=!patch.restorePreviousInputId&&ack&&capturedRevision>=ack.from&&capturedRevision<=ack.to?ack.to:capturedRevision;
  request.pending=true;setSaving(request);
  try{
   const receipt=await act('conversation.configure',{sessionId,expectedRevision,...patch});
   const next=receipt?.result?.revision;
   if(receipt?.accepted!==true||!Number.isInteger(next)||next!==expectedRevision+1)
    throw Error(receipt?.error||'Next message settings were not confirmed. Review the saved choices before trying again.');
   request.ack={from:ack?.to===expectedRevision?ack.from:expectedRevision,to:next};
   return true;
  }finally{request.pending=false;setSaving(current=>current===request?null:current)}
 }
 return sharedControl||{configure,pending:saving===owner.current};
}
export function ModelControl({state,session,act,working,embedded=false,compact=false,children,nextMessageControl,detail='standard'}){
 const descriptionId=useId();
 const setup=newChatSetup(state),isDraft=!session,sessionId=session?.id||null,defaults=draftDefaults(state);
 const nextMessage=useNextMessageConfiguration(session,act,nextMessageControl);
 // A different bundle has different defaults. Until its probe resolves, do not
 // present the previous bundle's connection as the next request's destination.
 const configurationRevision=state.configurationRevision||0,nextMessageRevision=session?.nextMessageRevision||0;
 const resolvedDefaults=defaults;
 const checkingDefaults=isDraft&&defaults.phase!=='ready'&&defaults.phase!=='error';
 const unavailable=!!state.navigationPending||session?.workspaceAvailable===false||!!session?.historyReadOnlyReason||conversationHistoryPending(session);
 const blocked=unavailable||nextMessageBlocked(session,working)||nextMessage.pending;
 const shared=state.view?.composerModel||EMPTY,[draft,setDraft]=useState(shared),[error,setError]=useState(''),[refreshingCatalog,setRefreshingCatalog]=useState(null),effortPending=useRef(null);
 useEffect(()=>{
  const pending=effortPending.current;
  // A poll can replace an equal view object during a slider gesture. Preserve
  // that gesture only within its original chat/provider/model selection.
  if(pending&&pending.sessionId===sessionId&&pending.instance===shared.instance&&pending.model===shared.model)
   setDraft({...shared,effort:pending.effort});
  else{effortPending.current=null;setDraft(shared)}
 },[shared,sessionId]);
 const edit=patch=>{const next={...draft,...patch,...(embedded?{open:true,sessionId}:{})};setDraft(next);act('view.update',{patch:{composerModel:next}})};
 const managed=setup.location?.kind==='managed';
 const draftCatalog=state.setup?.providersRequestedWorkspace===setup.workspace&&(state.setup?.providersLocation?.kind==='managed')===managed?state.setup:EMPTY;
 const cachedProviders=(draftCatalog.providers||[]).filter(row=>row.enabled!==false);
 const controls=state.runtimeControl?.[sessionId]||{},catalog=controls['configuration.catalog'];
 const catalogIsCurrent=catalog?.configurationRevision===configurationRevision&&(catalog?.nextMessageRevision||0)===nextMessageRevision;
 const rosterIsCurrent=catalog?.configurationRevision===configurationRevision;
 const rosterPending=!isDraft&&(!rosterIsCurrent||!Array.isArray(catalog?.providers));
 const pendingBundle=session?.pendingBundleSelection;
 const providers=isDraft?cachedProviders:(rosterIsCurrent?catalog.providers||[]:[]);
 const pinned=isDraft?!!setup.selection?.model:(catalog?.pinned??!!(session?.runtimeReport?.selection||session?.selection));
 const initial=!catalog&&!session?.runtimeReport?session?.initialModel:undefined;
 const effective=isDraft?(pinned?setup.selection:resolvedDefaults.effective||{}):(session?.pendingModelSelection||
  (pendingBundle?(!pendingBundle.resetModel&&session?.selection)||(catalogIsCurrent&&catalog?.effective)||{}:
   session?.selection||(catalogIsCurrent&&catalog?.effective)||session?.runtimeReport?.effective_selection||initial||{}));
 const lastCall=[...(session?.execution?.nodes||[])].reverse().find(n=>n.kind==='llm'&&(n.sessionId===sessionId||(!n.sessionId&&!n.parentId)));
 const noProviders=(isDraft?defaults.phase==='ready':rosterIsCurrent&&Array.isArray(catalog?.providers))&&!providers.length;
 const model=effective.model||(!isDraft&&!pendingBundle?lastCall?.model:'')||(noProviders?'Set up a model':pendingBundle?'Bundle default':defaults.phase==='error'?'Model unavailable':!isDraft?'Choose a model':'Loading model…');
 const provider=effective.instance||effective.id||(!isDraft&&!pendingBundle?lastCall?.provider:'')||'';
 // The effective report includes connection defaults. Only saved conversation intent belongs in a model edit.
 const explicitlySelected=isDraft?setup.selection:session?.pendingModelSelection||(!pendingBundle?.resetModel&&(session?.selection||
  (catalogIsCurrent&&(catalog.selection||(catalog.pinned&&catalog.effective)))||(!pendingBundle&&session?.runtimeReport?.selection)));
 const explicitEffort=explicitlySelected?.instance===provider&&explicitlySelected?.model===model?explicitlySelected.effort||'':'';
 const effectiveProvider=providers.find(row=>row.id===provider),effectiveMetadata=state.modelCatalogs?.[effectiveProvider?.sharedCatalogKey]?.metadata;
 const reportedEffort=effective.effort||configuredEffort(effectiveProvider,model)||configuredEffort(effectiveMetadata,model);
 const effectiveChoices=requestEfforts(effectiveMetadata,effectiveProvider,model);
 const effectiveEffort=explicitEffort||(!effectiveChoices||effectiveChoices.includes(reportedEffort)?reportedEffort:'');
 const options=providerOptions(providers);
 const providerLabel=options.find(row=>row.id===provider)?.label||provider;
 const modelAndEffort=(compact?explicitEffort:effectiveEffort)?`${model} (${effectiveEffort})`:model;
 const usingChatGPTPlan=effectiveProvider?.info?.defaults?.auth_mode==='chatgpt_plan'||(isDraft&&effectiveProvider?.config?.auth_mode==='chatgpt_plan');
 const modelLabel=providerLabel?`${providerLabel} · ${modelAndEffort}`:modelAndEffort;
 const open=embedded||(draft.open&&(draft.sessionId??null)===sessionId),popover=useRef(null),{style:position,panelRef,renderPopover}=useComposerPopover(open&&!embedded,popover);
 // The narrow-screen menu is locally mounted, but catalog demand is shared
 // with the server just like the desktop popover.
 useEffect(()=>{
  if(!embedded)return;
  act('view.update',{patch:{composerModel:{...shared,open:true,sessionId}}});
  return()=>{act('view.update',{patch:{composerModel:{open:false,sessionId}}})};
 },[embedded,sessionId]);
 const focusRequested=useRef(false);
 const close=reason=>{focusRequested.current=false;edit({open:false});if(compact&&reason!=='outside')popover.current?.querySelector('button')?.focus()};
 useOutsideDismiss(open&&!embedded,popover,close,panelRef);
 useEffect(()=>{
  if(compact&&open&&position.visibility==='visible'&&focusRequested.current){
   focusRequested.current=false;
   const panel=panelRef.current;
   (panel?.querySelector('#chat-provider:not(:disabled)')||panel?.querySelector('button:not(:disabled)'))?.focus();
  }
 },[compact,open,position.visibility]);
 useEffect(()=>{focusRequested.current=false},[sessionId]);
 const previousPanel=useRef(state.view?.panel);
 useEffect(()=>{
  if(previousPanel.current===state.view?.panel)return;
  previousPanel.current=state.view?.panel;
  if(compact&&open)close('outside');
 },[state.view?.panel]);
 const selected=providers.find(row=>row.id===draft.instance);
 const binding=!isDraft&&rosterIsCurrent&&catalog?.connectionBindings?.[draft.instance];
 const entry=binding?.eligible===false?null:modelCatalogFor(state,selected);
 // An unanswered scope read is not an empty connection list. The shared body
 // can also arrive after its exact connection reference; neither absence is a
 // discovery result or permission to borrow another account's catalog.
 const modelPending=rosterPending||!!selected?.sharedCatalogKey&&binding?.eligible!==false&&
  (!entry||(['unloaded','working','queued'].includes(entry.phase)&&!entry.models?.length));
 const missingConnection=!rosterPending&&!!draft.instance&&!selected;
 const metadata=entry?.metadata||selected||{};
 const exactChoices=requestEfforts(metadata,selected,draft.model);
 const choices=exactChoices??(providerFields(metadata,{model:draft.model,default_model:draft.model}).find(field=>field.id==='reasoning_effort')?.choices||[]).map(row=>typeof row==='object'?row.value:row);
 const inheritedEffort=configuredEffort(selected,draft.model)||configuredEffort(metadata,draft.model)||(draft.instance===provider&&draft.model===model?reportedEffort:'');
 const effort=draft.effort||(!exactChoices||exactChoices.includes(inheritedEffort)?inheritedEffort:'');
 // Exact request choices describe explicit overrides. The separate default position leaves the request unpinned.
 const defaultPosition=!!exactChoices;
 const effortLabel=defaultPosition&&!draft.effort?(effort?`Provider default (${effort})`:'Provider default'):effort||'Provider default';
 const sliderPosition=defaultPosition?choices.indexOf(draft.effort):Math.max(0,choices.indexOf(effort));
 const touched=useRef(false),draftRevision=useRef({sessionId,revision:nextMessageRevision});
 if(draftRevision.current.sessionId!==sessionId){touched.current=false;draftRevision.current={sessionId,revision:nextMessageRevision}}
 const discovery=useDraftDiscovery({enabled:isDraft,setup,defaults,configurationRevision,hostInstanceId:state.client?.hostInstanceId??state.hostInstanceId,act,needsProviders:draftCatalog===EMPTY});
 useEffect(()=>{
  if(open&&!touched.current){draftRevision.current={sessionId,revision:nextMessageRevision};const instance=effective.instance||effective.id||draft.instance||'',row=providers.find(p=>p.id===instance);edit({instance,model:effective.model||draft.model||row?.info?.defaults?.model||'',effort:explicitEffort})}
 },[open,sessionId,nextMessageRevision,providers.map(row=>row.id).join('|'),effective.instance,effective.id,effective.model,explicitEffort]);
 function show(){touched.current=false;draftRevision.current={sessionId,revision:nextMessageRevision};effortPending.current=null;setError('');if(open){close();return}
  focusRequested.current=compact;
  edit({open:true,sessionId,instance:provider,model:effective.model||'',effort:explicitEffort});
 }
 async function apply(patch,capturedRevision=draftRevision.current.revision){
  if(blocked)return;
  touched.current=true;const next={...draft,...patch};edit(patch);setError('');
  if(!providers.some(row=>row.id===next.instance)||!next.model||catalog?.connectionBindings?.[next.instance]?.eligible===false)return;
  const selection={instance:next.instance,model:next.model,...(next.effort?{effort:next.effort}:{})};
  try{if(isDraft)await act('view.update',{patch:{newSessionDraft:{...setup,selection}}});
   else await nextMessage.configure({selection},capturedRevision);
  }catch(e){setError(e.message)}
 }
 function chooseProvider(value){
  if(!value||blocked)return;
  const row=providers.find(row=>row.id===value);
  if(!row)return;touched.current=true;edit({instance:value,model:'',effort:''});
 }
 function previewEffort(event){if(blocked)return;const index=Number(event.currentTarget.value),value=defaultPosition&&index===-1?'':choices[index];touched.current=true;effortPending.current={sessionId,instance:draft.instance,model:draft.model,effort:value,revision:draftRevision.current.revision};setDraft({...draft,effort:value});}
 function commitEffort(){const pending=effortPending.current;effortPending.current=null;if(pending&&pending.sessionId===sessionId&&pending.instance===draft.instance&&pending.model===draft.model&&(choices.includes(pending.effort)||(defaultPosition&&pending.effort==='')))apply({effort:pending.effort},pending.revision);}
 const catalogRequest=useRef('');
 const missingCatalogs=providers.filter(row=>row.sharedCatalogKey&&!state.modelCatalogs?.[row.sharedCatalogKey]).map(row=>row.sharedCatalogKey).join('|');
 // The remembered read is a latch for one outstanding request: renders and
 // receipts must not repeat it. A current catalog that arrived settles it,
 // also while the picker is closed. If the host then drops that catalog at
 // unchanged revisions, as a bundle switch does, an open picker asks once
 // again: one read per loss. A current error is a current catalog too: while
 // it is there it is shown with its Retry and never asked for again by itself.
 const catalogSettled=catalogIsCurrent&&!missingCatalogs;
 useEffect(()=>{if(catalogSettled)catalogRequest.current=''},[catalogSettled]);
 useEffect(()=>{
  if(!open||!session||unavailable)return;
  const key=sessionId+'|'+configurationRevision+'|'+nextMessageRevision+'|'+missingCatalogs;
  if(catalogRequest.current===key||catalogSettled)return;
  catalogRequest.current=key;act('runtime.control',{sessionId,operation:'configuration.catalog',args:{}});
 },[open,sessionId,configurationRevision,nextMessageRevision,unavailable,missingCatalogs,catalogSettled]);
 const failure=error||session?.nextMessageError||(isDraft?(discovery.error||defaults.error):(rosterIsCurrent&&catalog?.error));
 const delayed=isDraft&&checkingDefaults&&discovery.delayed;
 const impact=session?.nextMessageImpact;
 const selectedImpact=selectionImpact(impact,draft.instance,draft.model);
 const savedChoice=session?.pendingModelSelection;
 const savedModelImpact=selectionImpact(impact,savedChoice?.instance,savedChoice?.model);
 const savedBundleImpact=bundleToolsMayChange(session,pendingBundle?.bundle)?'tools':null;

 const previous = session?.previousTurnSettings;
 // Old chats may have an actual runtime selection but no per-turn settings receipt.
 // Use it only for explanatory text. Restoring still needs the host's proof.
 const hasHistory = !!lastCall || session?.messages?.some(message=>message.role==='assistant');
 const priorChoice = previous?.selection || (hasHistory && (session.runtimeReport?.effective_selection ||
  (!savedChoice && session.selection) || (lastCall?.model && {model:lastCall.model})));
 const pendingChoice = !!(savedChoice || pendingBundle);
 const restoreOffered = !!previous?.canAvoidHistoryPreparation && !!savedModelImpact && !previous.restorePending && !pendingBundle && !session.configurationPending && !session.configurationBusy && previous.configurationRevision===configurationRevision;
 async function restorePrevious() {
  if (!restoreOffered || blocked) return;
  setError('');
  touched.current=false;
  effortPending.current=null;
  try {
   await nextMessage.configure({onlyIfAvoidable:true,restorePreviousInputId:previous.inputId,restorePreviousGenerationId:previous.generationId},nextMessageRevision);
  } catch (err) {setError(err.message)}
 }
 function settingsNotice(kind) {
  const target = open ? draft : savedChoice;
  const selectionChanged = priorChoice && target?.instance &&
   ((priorChoice.instance && target.instance!==priorChoice.instance) || (target.model && priorChoice.model && target.model!==priorChoice.model));
  const viewingUnsavedChoice = open && touched.current && (target?.instance!==savedChoice?.instance || target?.model!==savedChoice?.model);
  const pendingLabel = nextMessage.pending ? 'Saving next message settings…' :
   pendingChoice && !viewingUnsavedChoice ? 'Saved for your next message.' : working && open ? 'Changes apply to your next message.' : '';
  const unmeasured = !kind && selectionChanged && !impact;
  const showSwitchHint = open && !kind && !unmeasured && !pendingChoice && !touched.current &&
   draft.instance === impact?.source?.instance && draft.model === impact?.source?.model &&
   impact?.coldModels === true && Number.isSafeInteger(impact.inputTokens) && impact.inputTokens > 0;
  if (!kind && !unmeasured && !pendingLabel && !restoreOffered && !showSwitchHint) return null;
  return <div className="a-next-choice" data-part="next-message-settings" data-impact={kind||undefined}>
   {pendingLabel&&<span className="a-caption" role="status">{pendingLabel}</span>}
   {showSwitchHint&&<p className="a-caption">Switching models may make the next reply slower or cost more if earlier messages need to be read again.</p>}
   <NextMessageImpact impact={impact} kind={kind}/>
   {unmeasured&&<p className="a-caption" data-next-message-impact="unknown">Earlier messages may need preparing again. The time and cost are unknown.</p>}
   {restoreOffered&&<button type="button" className="a-link" data-action="conversation.configure" disabled={blocked} onClick={restorePrevious}>Keep {options.find(row=>row.id===previous.selection.instance)?.label||previous.selection.instance} · {previous.selection.model}</button>}
  </div>;
 }
 const manageConnections=<div className="a-dialog-actions"><button type="button" className="a-link" data-action="view.update" onClick={()=>act('view.update',{patch:{composerModel:{...draft,open:false},panel:'settings',settingsSection:'setup',settingsExpanded:['ai-connections'],aiConnectionEditor:{...(state.view?.aiConnectionEditor||{}),step:'list'}}})}>Manage connections</button></div>;
 const needsConnectionHelp=noProviders||missingConnection||binding?.eligible===false||!!failure||delayed;
 const renderModelOptions=(optionsContent,pending=false)=><>
  {settingsNotice(selectedImpact || savedBundleImpact || (!touched.current && savedModelImpact))}
   {(!pending||choices.length>0)&&<div data-composer-page="effort">
   {choices.length>0?<><label htmlFor="chat-effort">Effort <strong>{effortLabel}</strong></label>{draft.effort&&!choices.includes(draft.effort)&&<small>Saved effort {effort} is not advertised for this model. Choose an available effort to replace it.</small>}<input id="chat-effort" type="range" min={defaultPosition?-1:0} max={choices.length-1} step="1" value={sliderPosition} aria-valuetext={draft.effort&&!choices.includes(draft.effort)?'Choose effort; saved value is not advertised':effortLabel} disabled={blocked||!draft.model||binding?.eligible===false} data-action={isDraft?'view.update':'conversation.configure'} onChange={previewEffort} onPointerUp={commitEffort} onKeyUp={commitEffort} onBlur={commitEffort}/><div className="a-effort-labels"><span>{defaultPosition?'Provider default':choices[0]}</span><span>{choices.at(-1)}</span></div></>:<small>{binding?.eligible===false?'Saved connection settings need review before changing effort.':entry?.metadata||selected?.configSchema||selected?.info?.config_fields?'Effort is not configurable for this model.':failure||delayed||entry?.phase==='error'?'Model capabilities unavailable.':'Loading model capabilities…'}{effort&&` Saved effort: ${effort}.`}</small>}
   </div>}
  {/* The children are choices that need no connection, such as the registered
      bundles. Without provider rows the model stays unavailable, but they do not. */}
  {(!pending||optionsContent||children&&(!!failure||missingConnection||noProviders))&&<details className="a-picker-advanced"><summary>Advanced</summary>
   {optionsContent}
   {children}
   {usingChatGPTPlan&&<p className="a-caption">Using ChatGPT plan · <a href="https://chatgpt.com/settings/usage" target="_blank" rel="noopener noreferrer">Manage usage</a></p>}
   {!isDraft&&!embedded&&<button type="button" className="a-link" data-action="view.update" onClick={()=>act('view.update',{patch:{composerModel:{...draft,open:false},panel:'chat-models'}})}>Model &amp; tools settings</button>}
  </details>}
  {needsConnectionHelp&&manageConnections}
 </>;
 const canRefreshModels=!rosterPending&&!missingConnection&&binding?.eligible!==false&&!!selected;
 const refreshingModels=canRefreshModels&&(!!entry?.refreshing||refreshingCatalog===(selected.sharedCatalogKey||selected.id));
 async function refreshModels(){
  if(!canRefreshModels||blocked||refreshingModels)return;
  const key=selected.sharedCatalogKey||selected.id;
  setRefreshingCatalog(key);setError('');
  try{
   const scope=isDraft?(managed?{location:{kind:'managed'}}:{workspace:setup.workspace}):{sessionId};
   await act('providers.models',{id:selected.id,refresh:true,...scope});
  }catch(e){setError(e.message)}
  finally{setRefreshingCatalog(current=>current===key?null:current)}
 }
 const renderPanel=embedded?content=>content:renderPopover;
 return <div className="a-model-control" ref={popover}>
  {!embedded&&<button type="button" className="a-model-trigger" aria-label="Model and reasoning settings" aria-haspopup={compact?'dialog':undefined} disabled={unavailable} aria-expanded={!!open} aria-busy={checkingDefaults||undefined} title={checkingDefaults?`${modelLabel} · Checking bundle settings…`:modelLabel} data-action="view.update" onClick={show}><span>{!effective.model&&(delayed||failure)?'Model settings unavailable':compact?modelAndEffort:modelLabel}</span>{(session?.pendingModelSelection||pendingBundle)&&<small>Next message</small>}</button>}

  {!open&&error&&<p className="a-danger" role="status">{error}</p>}
  {open&&renderPanel(<section ref={panelRef} className={embedded?"a-embedded-model":`a-model-popover a-compact-popover${compact?' a-composer-options-panel':''}`} style={embedded?undefined:position} role="dialog" aria-label="Model for this chat" aria-describedby={`${descriptionId}-heading`}>
   <div className="a-settings-row a-composer-options-heading"><strong id={`${descriptionId}-heading`}>Model for this chat</strong>{(canRefreshModels||!embedded)&&<span className="a-model-head-actions">{canRefreshModels&&<button type="button" className="a-icon a-model-refresh" aria-label="Refresh models" title="Refresh models" data-action="providers.models" disabled={blocked||refreshingModels} aria-busy={refreshingModels||undefined} onClick={refreshModels}><RefreshCw className={refreshingModels?'a-name-spinning':undefined}/></button>}{!embedded&&<button type="button" className="a-icon" aria-label={compact?'Close chat options':'Close model settings'} data-action="view.update" onClick={close}><X/></button>}</span>}</div>
   {binding?.eligible===false&&<p role="status">{binding.reason} The existing selection is preserved.</p>}
   <div data-composer-page="provider">
   <label htmlFor="chat-provider">Connection</label>{rosterPending?<input id="chat-provider" value={draft.instance||''} disabled readOnly/>:<ProviderSelect controlId="chat-provider" value={draft.instance} providers={providers} options={options} placeholderDisabled data-action={isDraft?'view.update':'conversation.configure'} disabled={blocked} onChange={chooseProvider} placeholder={providers.length?'Choose a connection':noProviders?'No connections configured':failure||delayed?'Connections unavailable':'Loading connections…'}/>}
   {missingConnection&&<small>Saved connection {draft.instance} is not available.</small>}
   </div>
   <div data-composer-page="model">
   <label htmlFor="chat-model">Model</label>{rosterPending||missingConnection?<><input id="chat-model" aria-label="Conversation model" value={draft.model||''} disabled readOnly/>{modelPending&&!failure&&<small role="status">Loading model settings…</small>}{renderModelOptions(null,true)}</>:binding?.eligible===false?<><input id="chat-model" aria-label="Conversation model" value={draft.model||''} disabled readOnly/><p className="a-caption">The configured connection’s model list cannot be used for this chat until its saved connection settings match. This does not mean the model is unavailable. Choose a different connection above or review the saved configuration.</p></>:<ModelSelect key={draft.instance} id="chat-model" label="Conversation model" value={draft.model||''} entry={entry} catalogKey={selected?.sharedCatalogKey} pending={modelPending} refreshing={refreshingModels} state={state} act={act} disabled={blocked||!selected} onChange={model=>{touched.current=true;edit({model,...(model!==draft.model?{effort:''}:{})})}} onCommit={model=>apply({model,effort:draft.model===model?draft.effort:''})} renderOptions={options=>renderModelOptions(options,modelPending)}/>}
   </div>
   {binding?.eligible===false&&renderModelOptions(null)}
   {embedded&&session?.failure?.code==='transition_intent_required'&&<button type="button" className="a-soft" disabled={blocked||!selected||!draft.model||binding?.eligible===false} onClick={()=>apply({model:draft.model})}>Use this model for my next message</button>}
   {catalogIsCurrent&&catalog?.selectionIssue&&<p role="status">{catalog.selectionIssue}</p>}
   {catalogIsCurrent&&catalog?.defaultError&&<p role="status">{catalog.defaultError}</p>}
   {isDraft&&(failure||delayed)&&<div className="a-discovery-recovery" role="status">{delayed&&!failure&&<p>Model settings are taking longer than expected. You can retry without refreshing or losing your draft.</p>}<button type="button" className="a-soft" onClick={discovery.retry}>Retry model settings</button></div>}
   {!isDraft&&rosterIsCurrent&&catalog?.phase==='error'&&<button type="button" className="a-soft" disabled={blocked} onClick={()=>act('runtime.control',{sessionId,operation:'configuration.catalog',args:{}})}>Retry model settings</button>}
   {failure&&<small className="a-danger" role="status">{failure}</small>}

  </section>)}
 </div>;
}
export function readAttachment(file){return new Promise((resolve,reject)=>{if(file.size>32*1024*1024||!file.size){reject(new Error('Choose a nonempty file up to 32 MB.'));return}const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(new Error('Could not read '+file.name));reader.onabort=()=>reject(new Error('Reading '+file.name+' was cancelled. Nothing was uploaded.'));reader.readAsDataURL(file)})}
