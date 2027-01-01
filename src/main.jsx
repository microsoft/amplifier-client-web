import {ApprovalPanel,approvalGroups,isCapabilityCardAction,createCapabilityStopFence,stopFailureOutcome} from './approval-card';
import {AutomationHub} from './automation-hub';
import {AgentActionForm} from './agent-action-form';
import {createArchiveAction} from './archive-action.js';
import {quoteNotice as makeQuoteNotice,quoteNoticeAfterRemoval,quoteNoticeAfterSend,visibleQuoteNotice} from './quote-notice.js';
import {ArchiveContext,ArchiveNotice} from './archive-feedback.jsx';
import {createStateStream} from './state-stream.js';
import {recordActionTiming} from './api.js';
import {useConnectionSetup} from './setup-journey';
import {createWorkspaceLinkReceiver,workspaceLinkTarget} from './chat-deep-link';
import {DictationButton} from './dictation-controls';
import {ChatPlan} from './chat-plan';
import {DependencyWaiting} from './dependency-waiting';
import {WorkProjectionStatus} from './work-projection-status';
import {voiceWorkRows,voiceWorkStream} from './voice-work-rows.js';
import {workProjectionReceipt} from './work-projection-receipt.js';
import {conversationHistoryPending} from './history-window.js';
import {ChatPages,chatPageTitles} from './chat-pages';
import {MarkdownComposer,SuggestionButton} from './markdown-composer.jsx';
import {isPlainPasteShortcut} from './clipboard-paste';
import {useTranscriptSuggestion} from './use-transcript-suggestion.jsx';
import {settingsPatch,settingsOpenPatch} from './settings-navigation.js';
import {UpdateActionContext,useUpdateAction} from './update-restart.jsx';
import {createActionCatalogReader} from './action-catalog.js';
import {suggestionScope,suggestionOutboxPending,chatHelpersSupported,suggestionSettingsState,hasInlineQuotes} from './transcript-suggestion.js';
import {clearChatHelpers} from './chat-helpers-settings.jsx';
import {ComposerReturnHelp,returnKeyPreference} from './composer-return-preference.jsx';
import {automaticReturnMode} from './composer-return.js';
import {sendScrollPreference as sendScrollPreferenceStore,useSendScrollPreference} from './chat-reading-preference.jsx';
import {LayoutSettings,layoutPreferenceStore,useLayoutPreference,useChatColumn} from './chat-layout-preference.jsx';
import {createClientPreferencesBridge} from './client-preferences-bridge.js';
import {createLayoutStarts,applyStartingLayout,layoutCommand} from './chat-layout-start.js';
import {sidebarPreferences} from './sidebar-preferences.js';
import {transcriptVisible} from './chat-reading.js';
import {ReadingSettleBoundary,TranscriptViewport} from './transcript-viewport.jsx';
import {noticeRowId,interleaveNotices,stableNoticeAnchor} from './transcript-notices.js';
import {ComposerAdd} from './composer-add.jsx';
import {QueuedMessages,SendTiming} from './queued-messages.jsx';
import {createSideChatController} from './side-chat-controller.js';
import {SideAskRow,SideChatAnnouncer,SideChatMenu,SideChatNotice,SideChatPanel,chatCovered} from './side-chat.jsx';
import {SideChatEntry} from './side-chat-entry.js';
import {SIDE_CHAT_KIND,TEXT_ONLY,sideChatEligible,sideChatSupported} from './side-chat-model.js';
import {afterTurnMessageError} from './queued-messages-policy.js';
import {ButtonTooltips} from './tooltips';
import {ConversationRail} from './conversation-rail.jsx';
import {ConversationStatus} from './conversation-usage.jsx';
import {ConnectionNotice} from './connection-notice.jsx';
import {transportFailure,noticeFailure,retainUnconfirmed,afterReconnect} from './connection-notice.js';
import {WorkNavigationContext,workSurface,browsePatch} from './work-navigation';
import {WorkHeader,WorkSurface,AppFooter,ComposerWorkspace,WorkspaceCreation,LiveChatActivity} from './work-shell';
import workShellCss from './work-shell.css?raw';
import mainRefreshCss from './main-refresh.css?raw';
import canvasExperienceCss from './canvas-experience.css?raw';
import compactComposerCss from './compact-composer.css?raw';
import {bindWindowControlsOverlay} from './window-controls-overlay';
import windowControlsOverlayCss from './window-controls-overlay.css?raw';
import './window-controls-overlay.css';
import {AppReloadContext,AppReloadNotice,useAppReload} from './app-reload.jsx';
import {NativeViewEntry} from './native-view-entry.jsx';
import {hasUnsavedScheduleDrafts} from './schedules.jsx';
import {AppearanceSettings} from './appearance-settings';
import {accentStyleTokens} from './accent-contrast.js';
import {useAppearanceEditor} from './appearance-editor';
import {appearancePreferenceMatches,createAppearancePreferenceClient,effectivePreferenceValue,sparseExecutionVisibilityPatch} from './appearance-preferences';
import {appearanceComposition,hasAppearanceIdentity} from './appearance-composition';
import {appearanceCatalogFor,clearAppearanceCatalogs} from './appearance-catalog';
import {appAppearanceState} from './app-appearance-state';
import {homePatch} from './adaptive-work.js';
import {SettingsExperience} from './settings-experience';
import {instanceTitle,updateInstanceHead} from './instance-branding.js';
import {useGuardedSettingsPanel,useGuardedSettingsSession} from './settings-drafts';
import {allowanceScope} from './recovery-allowance';
import {usePausedChat,resumeForMessage,stoppedDelivery} from './paused-chat';
import {useMessageOutbox,outboxMessages,outboxMatches,ClosedDeliveryItems} from './message-outbox';
import {observePendingMessageEdits} from './pending-message-edits';
import {checkedDelivery,deliveryRecovery,deliveryScope,deliverySourceScope,deliveryTargetMatches,nativeDeliverySource,retainedDeliveryTarget,freshRetrySource} from './pending-delivery-checks';
import {clientId,clientUrl,attachClient,draftJournal,clientResume} from './api';
import {checkpointSurfaces} from './surface-checkpoint';
import {useConversationDetail} from './conversation-detail';
import {trackAction,setFeedbackEventStream} from './feedback-diagnostics';
import {ContextDegradationNotice,ConversationError} from './conversation-controls';
import {useShell,ShellContext,ShellSlot} from './shell/runtime';
import {useThemeScheme,useThemeSurfaces,useAppearanceCache,useWindowChrome,useInstanceAccent} from './theme-presentation';
import {ownershipState,actionErrorMessage} from './ownership.js';
import {ArtifactLinks} from './inline-artifacts';
import {withArtifactRows} from './artifact-placement';
import {ReplyPreview,MessageFocus} from './message-interactions';
import {MessageEntry,StreamingMessage,newestMessageIds,completedTurnEnds} from './message-actions';
import {ReceiptAnnouncer} from './input-status.jsx';
import {latestHumanMessageId,quietReplyIds,withoutQuietReplies} from './input-status.js';
import {PeerPresentation,PeerRun} from './peer-message';
import {chatArtifacts} from './canvas-library';
import {peerPassageQuoteAllowed,peerRuns} from './peer-groups.js';
import {ActivityGroup,useActivityFocus} from './grouped-work';
import {usePeerPreview,PeerPreviewCanvas} from './peer-preview';
import {useStepInspector,StepInspector,StepInspectionContext} from './step-inspector';
import {WorkspaceRail,AgentCanvas,SessionHistoryControls,hasDisposedPrimaryInline,projectDisposedOverview,useDisposedOverview} from './shell-panels';
import './app-toolbar.css';
import {inertModalSiblings,useNarrowScreen,useNavigationPeek,NAVIGATION_NARROW_QUERY} from './responsive-navigation';
import {NewChatSetup,newChatSetup} from './new-chat';
import {ExternalAgentPicker} from './external-agent-picker';
import {WorkspaceLayout} from './panel-layout';
import {AttachmentStrip,readAttachment} from './chat-controls';
import {useChatFileDrop} from './chat-file-drop.js';
import {ComposerOptions} from './composer-options';
import {draftExternalAgentIds,draftIncludeLocalAgent,externalParticipants,externalAgentLabel,isMixedConversation,isSharedExternalConversation,externalAttachmentAvailability,externalAttachmentError,externalMessageError} from './external-participants';
import {CoordinationPanel,selectWorkspaceChat} from './coordination';
import {ActivityPanel,useReadCompletion} from './attention';
import {ChatDelete} from './chat-delete';
import {SessionLinkContext} from './session-link.jsx';
import {sessionMachineName} from './session-link.js';
import React,{useId,useState,useEffect,useLayoutEffect,useRef,useCallback,useMemo} from 'react';
import {createRoot} from 'react-dom/client';
import {Phone,MessageCircle,Bell,ArrowUp,X,GitBranch,Download,ChevronRight,AudioLines} from 'lucide-react';
import {request,download,visibleView} from './api';
import {createPendingView} from './pending-view';
import {createPanelFocus,panelFocusScope} from './panel-focus';
import {createSettingsActionQueue,settingsDraftKey,isProviderCatalogRead,isDraftDefaultsRead,isConversationChoiceRead,isAppearanceRead} from './settings-action-queue';
import {mergeSettingsNavigation} from './settings-mobile';
import {createStreamStateReader,onlyStateRevisionChanged} from './state-transport';
import {createProviderEditorRevisions} from './configuration-scope';
import {createViewReporter} from './view-reporter';
import {createConversationNavigation,isNavigationAction,usesNavigationQueue} from './conversation-navigation';
import {createDestinationHistory,destinationCommand,destinationKey} from './destination-history.js';
import {onAuthenticationChange,authenticationBoundary,confirmAuthenticationBaseline,captureReviewMutation,assertReviewMutationCurrent} from './api';
import {messageTextForCopy} from './message-copy';
import {deliverConversationExport} from './conversation-export.js';
import {VoiceClient} from './voice';
import {VoiceVisualClient,ComputerVisualClient} from './voice-visual';
import {VoiceVisualControls,SharingIndicator} from './voice-visual.jsx';
import {ComputersProvider,ComputerPicker,ComputerDialogs,ComputerActivity} from './computers.jsx';
import {nativeSettingsAdapter} from './native-settings.js';
import {sessionStatus} from './session-status';
import './markdown-content.css';
import {FeedbackPanel,FeedbackNotice} from './feedback';
import {notificationEvents,takeNotifications,showBrowserNotification} from './notifications';
import {ConversationWork,useInterimReplies} from './interim-replies.jsx';
import {executionData,turnPlacements,splitWork,conversationWorkRows,withModelChanges} from './timeline-data';
import {ModelChange} from './model-change';
import {LiveActivity} from './live-activity';
import {resizeComposer,composerPrimaryAction,composerExpanded,focusComposerFromSurface} from './composer';
import {bindMobileViewport,createTouchSubmitController} from './mobile-viewport.js';
import {peerFocusPending} from './peer-preview-focus.js';
import {composerFocusAction,createComposerPositionStore,hasCollapsedSelection,isComposerEligible,isDesktopFocusPointer,shouldDefaultFocusComposer} from './composer-focus.js';
import {ComposerOwnership} from './composer-ownership';
import {retainedExecution} from './conversation-execution.js';
import {Questions} from './questions';
import {PrivateSecrets} from './private-secrets.jsx';
import {McpOperations} from './mcp-tasks.jsx';
import {McpSubscriptions} from './mcp-events.jsx';
import {NewChatHandoffs} from './new-chat-handoffs.jsx';
import {createActionFeedback} from './action-feedback';
import './action-feedback.css';
import {createChatScroll,visibleMessage} from './chat-scroll';
import {followEarlierHistory,followLaterHistory} from './history-scroll';
import {isTopLevelChat} from './chat-navigation';
import {SubagentHistory} from './subagent-history';
import {McpAppThemeProvider} from './mcp-app-theme';
const logo='/branding/icons/amplifier-icon-128.png';
import chatPresentationCss from './chat-presentation.css?raw';
import './base.css';
import './reference.css';
import './settings-experience.css';
import responsiveNavigation from './responsive-navigation.css?raw';
import './settings-mobile.css';

const icons={call:Phone,text:Bell,chat:MessageCircle};
const pretty=v=>JSON.stringify(v,null,2);
const nowLabel=value=>{try{return new Date(typeof value==='number'&&value<1e12?value*1000:value).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}catch{return ''}};
const canvasFocusScope=state=>JSON.stringify([state?.client?.hostInstanceId,state?.client?.id,state?.client?.historyScope,state?.selectedWorkspaceId,state?.selectedSessionId]);
function WorkspaceEntry({authenticationRequired=false,error='',retry,children}){
 return <main className="boot" aria-label="Connect to Amplifier">{children}<img src={logo} alt=""/><h1>Amplifier</h1>
  <p role={authenticationRequired||error?'alert':'status'}>{authenticationRequired?'Sign in to reconnect to Amplifier.':error||'Connecting to your workspace…'}</p>
  {(authenticationRequired||error)&&<><button type="button" onClick={retry}>{authenticationRequired?'Sign in':'Retry connection'}</button>{!authenticationRequired&&<p><a href="?shell=recovery">Open recovery mode</a></p>}</>}
 </main>;
}
function App(){
 const composerReturnHelpId=useId();
 const archiveRevision=useRef(0),archiveAction=useRef(null),[archiveFeedback,setArchiveFeedback]=useState({notice:null,pending:[]});
 const canvasInputRevision=useRef(0),permissionHistoryFocus=useRef(null),canvasFileNavigation=useRef(0);
 const capabilityCardQueue=useRef(Promise.resolve());
 const capabilityStopFence=useRef(null);
 if(!capabilityStopFence.current)capabilityStopFence.current=createCapabilityStopFence({request,clientId});
 useEffect(()=>{
  const supersede=()=>{canvasInputRevision.current++};
  for(const name of ['pointerdown','keydown','input'])document.addEventListener(name,supersede,true);
  return()=>{for(const name of ['pointerdown','keydown','input'])document.removeEventListener(name,supersede,true)};
 },[]);
 const narrow=useNarrowScreen(),navigationNarrow=useNarrowScreen(NAVIGATION_NARROW_QUERY);
 const [creatingWorkspace,setCreatingWorkspace]=useState(false),[deleteTarget,setDeleteTarget]=useState(null),[deleteBusy,setDeleteBusy]=useState(false);
 const deleteBusyRef=useRef(false);deleteBusyRef.current=deleteBusy;
 const actionFeedback=useRef(createActionFeedback()),outsidePointer=useRef(false),panelFocus=useRef(createPanelFocus()),settingsNavigation=useRef(null),workspaceSettingsNavigation=useRef(null);
 const dictationControl=useRef(null);
 const suggestionFence=useRef(null),[suggestionComposing,setSuggestionComposing]=useState(false),[dictating,setDictating]=useState(false);
 // Cleared on every transport open/error; populated only by this stream's
 // authoritative baseline (then its valid delta chain), not action/GET state.
 const [streamClient,setStreamClient]=useState(null);
 const [destinationTrail,setDestinationTrail]=useState(null),destinationHistory=useRef(null);
 if(!destinationHistory.current)destinationHistory.current=createDestinationHistory({changed:setDestinationTrail});
 const deliveryAuthentication=useRef(0);
 const setupRequest=useRef(null);
 const agentOperation=useRef({});
 useEffect(()=>onAuthenticationChange(scope=>{setAuthenticationRequired(scope===null);suggestionFence.current?.reset();clearChatHelpers();actionCatalog.clear();deliveryAuthentication.current++;layoutStarts.current?.invalidate();setupRequest.current=null;destinationHistory.current.invalidate(scope);clearAppearanceCatalogs();clientPreferencesBridge.current?.disconnect();setBootAttempt(value=>value+1)}),[]);
 const [state,setState]=useState(null),[hostCatalog,setHostCatalog]=useState(null),[error,setError]=useState(''),[authenticationRequired,setAuthenticationRequired]=useState(false),[connected,setConnected]=useState(false),[busy,setBusy]=useState(false),[bootAttempt,setBootAttempt]=useState(0),[draft,setDraft]=useState(''),[workerDraft,setWorkerDraft]=useState(''),[agentAction,setAgentAction]=useState('view.update'),[agentArgs,setAgentArgs]=useState('{"patch":{"mode":"chat"}}'),[voice,setVoice]=useState({status:'idle'}),[uploading,setUploading]=useState(false);
 const [appearancePreferenceStatus,setAppearancePreferenceStatus]=useState({status:'idle'});
 const [sidebarRestoreNotice,setSidebarRestoreNotice]=useState('');
 // One client-document owner survives modal/Canvas Settings mount changes.
 const appearancePreviewOwner=useRef({});
 const appearanceEditor=useAppearanceEditor(state?.appearance?.theme,'',{namespace:state?.appearance?.namespace});
 const visualClient=useRef(null),computerClient=useRef(null);const [visual,setVisual]=useState({status:'idle'}),[computerVisual,setComputerVisual]=useState({status:'idle'});
 const startingCall=useRef(false),[voiceStarting,setVoiceStarting]=useState(false),pttStartRef=useRef(()=>'busy'),startGenRef=useRef(0);
 const outbox=useMessageOutbox(),deliveries=useRef(new Set()),sendQueue=useRef(Promise.resolve()),draftSaves=useRef(new WeakMap());
 const [recipientChoices,setRecipientChoices]=useState({});
 const draftJournalEntries=useRef(new WeakMap()),[draftStorageError,setDraftStorageError]=useState(false);
 const referenceDraftLock=useRef(false),[referencingDraft,setReferencingDraft]=useState(false);
 const [sideChat]=useState(()=>createSideChatController({clientId})),[sideEpoch]=useState(()=>crypto.randomUUID());
 const sideDraftRevision=useRef(0),sideChatQueue=useRef(Promise.resolve()),sideEntryAsk=useRef(null);
 const quoteApi=useRef(null),addingQuote=useRef(false),[quoteNotice,setQuoteNotice]=useState(null),[quoteReturn,setQuoteReturn]=useState(null);
 const workerSubmission=useRef({busy:false,revision:0}),[workerSending,setWorkerSending]=useState(false);
 const conversationElement=useRef(null),layoutPreference=useLayoutPreference();
 const layoutStarts=useRef(null),layoutChoice=useRef(layoutPreference.value);
 if(!layoutStarts.current)layoutStarts.current=createLayoutStarts({authentication:authenticationBoundary,
  navigationPreference:state=>sidebarPreferences.read(state?.client).navPinned});
 layoutChoice.current=layoutPreference.value;
 const questionReviewState=useState({});
 const contextDismissalState=useState(()=>new Map());
 const decisionPlacements=useRef({scope:null,rows:new Map()});
 const creatingSession=useRef(null),uploadQueue=useRef(Promise.resolve()),uploadCount=useRef(0),fileInput=useRef(null),messagesPane=useRef(null),stickToBottom=useRef(true),chatScroll=useRef(null),historyScrollAnchor=useRef(null),composerRef=useRef(null),root=useRef(null),latest=useRef(null),voiceClient=useRef(null),draftTimer=useRef(),stagedDraft=useRef(null),stagedDraftPayload=useRef(null),lastNotify=useRef(new Set()),lastDraft=useRef(''),canvasVisibilityQueue=useRef(Promise.resolve()),commandQueue=useRef(Promise.resolve()),voiceControlQueue=useRef(Promise.resolve()),navigationQueue=useRef(Promise.resolve()),canvasDirtyBarrier=useRef(null),reviewQueue=useRef(Promise.resolve()),stateListeners=useRef(new Set()),seenEffects=useRef(new Set()),effectHandler=useRef(()=>{}),pendingView=useRef(createPendingView()),serverState=useRef(null),conversationNavigation=useRef(createConversationNavigation());
 const [overlayRoot,setOverlayRoot]=useState(null);
 const [conversationNode,setConversationNode]=useState(null),[messagesPaneNode,setMessagesPaneNode]=useState(null);
 const setRoot=useCallback(node=>{root.current=node;setOverlayRoot(current=>current===node?current:node)},[]);
 const setConversationElement=useCallback(node=>{conversationElement.current=node;setConversationNode(current=>current===node?current:node)},[]);
 const setMessagesPane=useCallback(node=>{messagesPane.current=node;setMessagesPaneNode(current=>current===node?current:node)},[]);
 const focusInteraction=useRef({touch:false});
 const workspaceEntryFocus=useRef(null);
 const answerFocus=useRef(null),composerForm=useRef(null),composerControl=useRef(null),composerPositions=useRef(null),composerFocusContext=useRef({visible:false,pasteDisabled:false,defaultBlocked:false}),tabWrappingRef=useRef(false),[,commitAnswerFocus]=useState(0);
 if(!composerPositions.current)composerPositions.current=createComposerPositionStore();
 const focusComposerEditor=useCallback(()=>{
  if(composerControl.current?.focus())return true;
  const editor=composerRef.current;
  if(!editor)return false;
  editor.focus({preventScroll:true});
  return true;
 },[]);
 const composerPanelFallback=useCallback(()=>{
  if(composerFocusContext.current.defaultBlocked)return null;
  const editor=composerRef.current;
  if(!editor||!isDesktopFocusPointer(window)||!hasCollapsedSelection(document))return null;
  return isComposerEligible(editor,{visible:composerFocusContext.current.visible})?editor:null;
 },[]);
 const [referenceFocus,setReferenceFocus]=useState(null);
 const pendingReferenceFocus=useRef(null);
 useEffect(()=>{
  // If native Tab wraps off the end/start of the document to document.body,
  // let the next Tab continue into the opposite end instead of trapping in the composer.
  const resetWrap=()=>{tabWrappingRef.current=false;};
  const onKeyDown=event=>{
   const active=document.activeElement;
   const plainTab=event.key==='Tab'&&!event.ctrlKey&&!event.altKey&&!event.metaKey;
   if(plainTab){
    const noTarget=!active||!active.isConnected||active===document.body||active===document.documentElement;
    if(!noTarget){tabWrappingRef.current=true;return;}
    if(tabWrappingRef.current){tabWrappingRef.current=false;return;}
   }else tabWrappingRef.current=false;
   const action=composerFocusAction(event,{editor:composerRef.current,active,...composerFocusContext.current,allowTabStart:true});
   if(!action)return;
   if(action==='tab'){event.preventDefault();focusComposerEditor();return;}
   if(action==='paste'){
    if(focusComposerEditor())composerControl.current?.armPlainPaste?.(isPlainPasteShortcut(event));
    return;
   }
   focusComposerEditor();
  };
  const onPaste=event=>{
   tabWrappingRef.current=false;
   const action=composerFocusAction(event,{editor:composerRef.current,active:document.activeElement,...composerFocusContext.current});
   if(action!=='paste')return;
   event.preventDefault();
   if(focusComposerEditor())composerControl.current?.paste(event.clipboardData);
  };
  const onWindowFocus=()=>{
   if(composerFocusContext.current.defaultBlocked)return;
   if(shouldDefaultFocusComposer({editor:composerRef.current,visible:composerFocusContext.current.visible,tabWrapping:tabWrappingRef.current}))
    focusComposerEditor();
  };
  document.addEventListener('keydown',onKeyDown);
  document.addEventListener('paste',onPaste);
  document.addEventListener('focusin',resetWrap,true);
  document.addEventListener('pointerdown',resetWrap,true);
  window.addEventListener('focus',onWindowFocus);
  return()=>{
   document.removeEventListener('keydown',onKeyDown);
   document.removeEventListener('paste',onPaste);
   document.removeEventListener('focusin',resetWrap,true);
   document.removeEventListener('pointerdown',resetWrap,true);
   window.removeEventListener('focus',onWindowFocus);
  };
 },[focusComposerEditor]);
 useEffect(()=>{
  const supersede=event=>{
   if(event.type==='focusin'&&event.target?.closest?.('[data-history-focus-restore="true"]'))return;
   focusInteraction.current={touch:event.type==='pointerdown'?event.pointerType!=='mouse':event.type==='keydown'?false:focusInteraction.current.touch};
  };
  for(const name of ['pointerdown','keydown','input','focusin','compositionstart'])document.addEventListener(name,supersede,true);
  const leave=()=>{canvasFileNavigation.current++;conversationNavigation.current.cancelFocus();workspaceEntryFocus.current=null;answerFocus.current=null};
  window.addEventListener('blur',leave);
  const hide=()=>{if(document.hidden){canvasFileNavigation.current++;conversationNavigation.current.cancelFocus()}};
  document.addEventListener('visibilitychange',hide);
  return()=>{for(const name of ['pointerdown','keydown','input','focusin','compositionstart'])document.removeEventListener(name,supersede,true);window.removeEventListener('blur',leave);document.removeEventListener('visibilitychange',hide)};
 },[]);
 const [connectionFailure,setConnectionFailure]=useState(null);
 const {scope:disposedOverviewScope,active:disposedOverviewActive,ref:disposedOverviewRef,open:openDisposedOverview,clear:clearDisposedOverview}=useDisposedOverview(state,{browsing:workSurface(state)!=='chat'});
 const workspaceLinkReceiver=useRef(null),workspaceLinkAction=useRef(null),workspaceLinkCurrent=useRef(null),[workspaceLink,setWorkspaceLink]=useState(null);
 const reportError=useCallback(error=>{
  if(transportFailure(error)&&latest.current)setConnectionFailure(previous=>retainUnconfirmed(previous,noticeFailure(error,latest.current)));
  else setError(actionErrorMessage(error));
 },[]);
 // A document navigation uses the host's normal sign-in redirect. Keep it explicit:
 // a loaded page may still hold private drafts or an unconfirmed action.
 const signIn=()=>window.location.reload();
 const reconnected=useCallback(()=>{setConnected(true);setConnectionFailure(failure=>afterReconnect(failure,latest.current))},[]);
 useEffect(()=>{setConnectionFailure(failure=>afterReconnect(failure,latest.current))},[state?.client?.hostInstanceId]);
 const handleEffects=useCallback(effects=>{
  for(const effect of effects||[]){
   if(effect.id&&seenEffects.current.has(effect.id))continue;
   if(effect.id)seenEffects.current.add(effect.id);
   if(effect.createdAt&&Date.now()-new Date(typeof effect.createdAt==='number'&&effect.createdAt<1e12?effect.createdAt*1000:effect.createdAt).getTime()>60000)continue;
   Promise.resolve().then(async()=>{
    if(effect.type==='download')download(effect.filename||'amplifier-export.json',effect.content??effect.data,effect.mimeType||effect.mime||'application/json');
    if(effect.type==='conversation.export')await deliverConversationExport(effect,{request,download,clipboard:navigator.clipboard});
    if(effect.type==='message.copy'){
     let status='ready',message='Copied Markdown';
     try{await navigator.clipboard.writeText(await messageTextForCopy(latest.current,effect,request))}
     catch(error){status='error';message='Could not copy: '+error.message}
     await request('/api/actions',{method:'POST',body:{action:'message.copyResult',args:{requestId:effect.requestId,status,message}}});
    }
    if(effect.type==='download.url'){const link=document.createElement('a');link.href=effect.url;link.download=effect.filename;link.click()}
    if(effect.type==='browser.open')window.open(effect.url,'_blank','noopener,noreferrer');
    if(['clipboard.write','clipboard.url'].includes(effect.type)){
     try{let content=effect.content;if(effect.type==='clipboard.url'){const response=await fetch(effect.url);if(!response.ok)throw Error('Source unavailable');content=await response.text()}await navigator.clipboard.writeText(content);await request('/api/actions',{method:'POST',body:{action:'canvas.report',args:{id:effect.canvasId,part:'clipboard',status:'ready',message:'Source copied'}}})}
     catch(e){await request('/api/actions',{method:'POST',body:{action:'canvas.report',args:{id:effect.canvasId,part:'clipboard',status:'error',message:'Clipboard unavailable: '+e.message}}});throw e}
    }
    if(effect.type==='call.start')await voiceClient.current.start(effect.args||{});
    if(effect.type==='canvas.checkpoint')await checkpointSurfaces(effect.sessionId,effect.id);
    if(effect.type==='voice.visual.capture')await visualClient.current?.capture(effect);
    if(effect.type==='computer.visual.capture')await computerClient.current?.capture(effect);
    if(effect.type==='call.end')await voiceClient.current.control('call.end',effect.args||{});
    if(effect.type==='call.resumeAudio')voiceClient.current.callAudio.resumePlayback();
    if(effect.type==='call.keepAwake')voiceClient.current.setKeepAwake(effect.enabled??effect.args?.enabled??true);
    if(effect.type==='call.mute')await voiceClient.current.control('call.mute',effect.args||{});
    if(effect.type==='call.replyMode')await voiceClient.current.control('call.replyMode',effect.args||{});
    if(['notification.request','notification-permission'].includes(effect.type)&&'Notification'in window){const permission=await Notification.requestPermission();window.dispatchEvent(new Event('amplifier:notification-permission'));await request('/api/view',{method:'POST',body:{clientId,notificationPermission:permission}})}
   }).catch(e=>reportError(e));
  }
 },[]);
 effectHandler.current=handleEffects;
 const stateWaiters=useRef(new Set()),stateRecovery=useRef(null),notifySnapshot=useRef(()=>{});
 const enqueueSettings=useRef(createSettingsActionQueue()),providerReadQueue=useRef(Promise.resolve()),handledActionResults=useRef(new WeakSet());
 const providerEditorRevisions=useRef(createProviderEditorRevisions());
 const acceptState=useCallback((next,historyOptions={})=>{
  if(!next||typeof next!=='object')return false;
  if(serverState.current && next.client?.hostInstanceId===serverState.current.client?.hostInstanceId && next.revision<serverState.current.revision)return false;
  observePendingMessageEdits(next,reportError);
  providerEditorRevisions.current.observe(next,{delta:historyOptions.providerDelta});
  if(canvasFocusScope(next)!==canvasFocusScope(serverState.current))canvasFileNavigation.current++;
  const unchangedPresentation=!historyOptions.baseline&&next.view?.panel!=='agent'&&onlyStateRevisionChanged(serverState.current,next);
  if(!latest.current){for(const effect of next.deviceCommands||[])if(effect.id)seenEffects.current.add(effect.id);for(const m of notificationEvents(next))lastNotify.current.add(m.id)}
  else effectHandler.current(next.deviceCommands);
  // Device effects follow accepted snapshots even when hidden UI rendering pauses.
  notifySnapshot.current(next);
  const previousSession=latest.current?.sessions?.find(s=>s.id===latest.current.selectedSessionId),nextSession=next.sessions?.find(s=>s.id===next.selectedSessionId);
  if(previousSession?.id===nextSession?.id&&Number(nextSession?.sharedHistoryOffset)<Number(previousSession?.sharedHistoryOffset)&&messagesPane.current){
   historyScrollAnchor.current=chatScroll.current?.captureLayout();stickToBottom.current=false;
  }
  serverState.current=next;conversationNavigation.current.remember(next);
  destinationHistory.current.observe(next,historyOptions);
  for(const wake of stateWaiters.current)wake(next);
  latest.current=providerEditorRevisions.current.project(conversationNavigation.current.apply(next));if(!document.hidden&&!unchangedPresentation)setState(pendingView.current.apply(latest.current));stateListeners.current.forEach(fn=>fn(pendingView.current.apply(latest.current)));
  return true;
 },[reportError]);
 useEffect(()=>{const resume=()=>{if(!document.hidden&&latest.current)setState(pendingView.current.apply(latest.current))};document.addEventListener('visibilitychange',resume);return()=>document.removeEventListener('visibilitychange',resume)},[]);
 const awaitState=useCallback(result=>{
  if(result.stateRevision===undefined)return Promise.resolve(); // Older hosts and test fixtures.
  const reached=next=>next?.client?.hostInstanceId===result.hostInstanceId&&next.revision>=result.stateRevision;
  if(reached(serverState.current))return Promise.resolve();
  return new Promise((resolve,reject)=>{
   const done=()=>{clearTimeout(timer);stateWaiters.current.delete(wake);resolve()};
   const wake=next=>{if(reached(next))done()};
   // Lost/disconnected streams recover once for all waiting actions, never poll.
   const timer=setTimeout(()=>{
    stateWaiters.current.delete(wake);
    if(!stateRecovery.current)stateRecovery.current=request('/api/state').then(acceptState).finally(()=>{stateRecovery.current=null});
    stateRecovery.current.then(resolve,reject);
   },1500);
   stateWaiters.current.add(wake);
  });
 },[acceptState]);
 const dispatch=useCallback((action,args={},meta={})=>{
  const navigationPatch=action==='view.update'?meta.settingsNavigation:null;
  if(isNavigationAction(action,args)||
     ['session.create','peer.preview','canvas.show','canvas.select','canvas.visibility','canvas.tabClose','canvas.openFile','canvas.openAttachment','canvas.openGif','canvas.reopen','canvas.close','canvas.views.loadVersion'].includes(action)||
     action==='view.update'&&['panel','settingsCanvas','canvasFocused','canvasControlsExpanded','canvasDraft'].some(key=>Object.hasOwn(args.patch||{},key)))canvasFileNavigation.current++;
  if(isNavigationAction(action,args)||['session.create','call.start'].includes(action)||action==='view.update'&&['panel','settingsCanvas','messageEdit'].some(key=>Object.hasOwn(args.patch||{},key))){
   conversationNavigation.current.cancelFocus();answerFocus.current=null;
  }
  if(action==='session.archive')suggestionFence.current?.forgetSession(args.id??latest.current?.selectedSessionId);
  if(['session.select','session.draft','session.create','attachment.add','message.reply','conversation.queue.edit'].includes(action))suggestionFence.current?.suspend();
  else if(action==='providers.configureChatHelpers')suggestionFence.current?.invalidate('*');
  else if(['conversation.send','conversation.stop','conversation.queue.sendNow','conversation.queue.resume','message.edit'].includes(action))suggestionFence.current?.invalidate(args.sessionId??latest.current?.selectedSessionId);
  layoutStarts.current.resume(serverState.current,clientResume());
  const layoutIntent=layoutStarts.current.begin(action,args,pendingView.current.apply(latest.current),layoutChoice.current,{automatic:meta.layoutAutomatic});
  const sidebarCommand=!meta.layoutAutomatic&&layoutCommand(action,args,latest.current);
  const sidebarIntent=sidebarCommand?.action==='view.update'
   ?sidebarPreferences.begin(latest.current?.client,sidebarCommand.args.patch,authenticationBoundary()):null;
  const reviewMutation=captureReviewMutation(action,latest.current?.client);
  if(action==='conversation.send'){
   args={sessionId:latest.current?.selectedSessionId,...args};
   if(!meta.preservePayload&&args.expectedSource===undefined){
    const source=nativeDeliverySource(latest.current?.sessions?.find(row=>row.id===args.sessionId));
    if(source)args={...args,expectedSource:source};
   }
  }
  const creatingConversation=action==='session.create'&&args.fromDraft;
  const readDeliveryTarget=(frame=latest.current)=>creatingConversation?{scope:deliveryScope(frame,null),connection:frame?.client?.hostInstanceId}:deliveryRecovery(frame,frame?.sessions?.find(row=>row.id===args.sessionId)||(args.expectedSource?{id:args.sessionId,...args.expectedSource}:null));
  const deliveryTarget=meta.capturedDelivery?.target??(action==='conversation.send'&&meta.outboxScope?retainedDeliveryTarget(latest.current,meta.outboxScope):creatingConversation||['conversation.delivery','conversation.send'].includes(action)?readDeliveryTarget():null),deliveryAuthenticationAtStart=meta.capturedDelivery?.authentication??deliveryAuthentication.current;
  if(deliveryTarget&&!meta.capturedDelivery)meta={...meta,capturedDelivery:{target:deliveryTarget,authentication:deliveryAuthenticationAtStart}};
  const matchesFrame=frame=>creatingConversation?JSON.stringify(readDeliveryTarget(frame))===JSON.stringify(deliveryTarget):deliveryTargetMatches(frame,deliveryTarget,args.sessionId);
  const deliverySession=action==='conversation.delivery'?latest.current?.sessions?.find(row=>row.id===args.sessionId):null;
  const externalDeliveryId=deliverySession?.externalAgent?args.sessionId:null;
  const mixedDeliverySession=deliverySession&&isMixedConversation(deliverySession)?deliverySession:null;
  const sameDeliveryTarget=()=>deliveryAuthenticationAtStart===deliveryAuthentication.current&&(!deliveryTarget||matchesFrame(latest.current));
  const validDeliveryState=frame=>!deliveryTarget||(sameDeliveryTarget()&&
   (!frame?.client?.hostInstanceId||frame.client.hostInstanceId===deliveryTarget.connection)&&
   (!frame?.client?.historyScope||!latest.current?.client?.historyScope||frame.client.historyScope===latest.current.client.historyScope)&&
   (!frame||creatingConversation||matchesFrame(frame)));
  const capabilityCard=isCapabilityCardAction(action,args,meta);
  const capabilityRead=capabilityCard&&action==='capability.read'?capabilityStopFence.current.beginRead(args):null;
  // Capture eligibility BEFORE passive recovery: this preflight cannot become
  // permission to send a decision merely because it reconciled an unknown Stop.
  const capabilityRecovery=action==='capability.read'?capabilityStopFence.current.reconcile(args.sessionId??latest.current?.selectedSessionId):null;
  const capabilityMutation=capabilityCard&&action!=='capability.read';
  if(capabilityMutation){
   try{capabilityStopFence.current.assertMutation(args,meta.capabilityRead)}catch(error){return Promise.reject(error)}
  }
  const permissionHistory=action==='view.update'&&args.patch?.canvasDraft?.delivery==='permissions';
  if(permissionHistory){
   const key=crypto.randomUUID();
   permissionHistoryFocus.current={key,sessionId:args.sessionId??latest.current?.selectedSessionId,revision:canvasInputRevision.current};
   args={...args,patch:{...args.patch,canvasDraft:{...args.patch.canvasDraft,permissionHistoryKey:key}}};
  }else if(action==='canvas.select'||action==='canvas.visibility'||isNavigationAction(action,args))canvasInputRevision.current++;
  const chatReference=action==='session.select'&&(args.chatReference||args.peerPreview);
  const handoffNavigation=action==='session.select'&&typeof meta.handoffIsCurrent==='function';
  if(handoffNavigation&&!meta.handoffIsCurrent())return Promise.resolve({accepted:false,error:'The handoff is no longer in this source chat.'});
  if(chatReference&&meta.chatReferenceIntent!==undefined&&meta.chatReferenceIntent!==archiveRevision.current)
   return Promise.resolve({accepted:false,superseded:true,error:'A newer navigation kept this chat reference from opening.'});
  if(meta.archiveIsCurrent&&!meta.archiveIsCurrent())return Promise.resolve({accepted:false});
  if(!meta.archiveIsCurrent&&!(chatReference&&meta.chatReferenceIntent!==undefined)&&(isNavigationAction(action,args)||action==='session.create'||action==='view.update'&&['panel','workWorkspaceTab'].some(key=>Object.hasOwn(args.patch||{},key))))archiveRevision.current++;
  if(chatReference)meta={...meta,chatReferenceIntent:meta.chatReferenceIntent??archiveRevision.current};
  if(meta.workspaceLink&&!meta.workspaceLinkIsCurrent())return Promise.resolve({accepted:false});
  const presentationOnly=['canvas.select','canvas.show'].includes(action)&&args.presentation&&args.presentation!=='canvas'&&args.id!==latest.current?.canvas?.id;
  const leavingSettings=!!meta.historyVisit||!!meta.recentPlace||!presentationOnly&&(['peer.preview','session.select','session.draft','workspace.select','session.create'].includes(action)||action==='canvas.visibility'&&args.open===false||['canvas.select','canvas.tabClose','canvas.show','canvas.openFile','canvas.openAttachment','canvas.openGif'].includes(action));
  if(leavingSettings&&!meta.settingsConfirmed&&settingsNavigation.current?.hasUnsaved())return settingsNavigation.current.confirmClose().then(accepted=>accepted?dispatch(action,args,{...meta,settingsConfirmed:true}):{accepted:false,superseded:!!chatReference&&meta.chatReferenceIntent!==archiveRevision.current,error:'Settings changes were kept.'});
  const workspaceGuard=workspaceSettingsNavigation.current;
  if(!meta.workspaceSettingsConfirmed&&workspaceGuard?.hasUnsaved()&&(meta.historyVisit||meta.recentPlace||workspaceGuard.leaving(action,args)))
   return workspaceGuard.confirmClose().then(accepted=>accepted?dispatch(action,args,{...meta,workspaceSettingsConfirmed:true}):{accepted:false,error:'Workspace settings changes were kept.'});
  if(!meta.workspaceLink&&(isNavigationAction(action,args)||action==='session.create'||action==='view.update'&&['panel','settingsCanvas','settingsSection','settingsExpanded'].some(key=>Object.hasOwn(args.patch||{},key))))workspaceLinkReceiver.current?.dismiss();
  if(action==='call.resumeAudio')voiceClient.current?.callAudio.resumePlayback(); // Preserve a click's user activation.
  if(action==='call.ptt'){
   if(args.action==='begin')return voiceClient.current?.beginPushToTalk()||Promise.resolve();
   if(args.action==='commit')return voiceClient.current?.commitPushToTalk()||Promise.resolve();
   if(args.action==='cancel')return voiceClient.current?.cancelPushToTalk()||Promise.resolve();
   return Promise.resolve();
  }
  if(action==='call.replyMode')return voiceClient.current?.setReplyMode(args.replyMode)||Promise.resolve();
  if(action==='call.start')args={attemptId:crypto.randomUUID(),...args};
  const localVoiceControl=action==='call.mute'||action==='call.end';
  if(localVoiceControl){
   const scope=voiceClient.current?.scope();
   if(!scope)return Promise.resolve({accepted:true,result:{ignored:true}});
   args={...scope,...args,controlId:args.controlId||crypto.randomUUID()};
   // Device privacy controls take effect before either HTTP or the command queue.
   // The shared action still records the same scoped intent for other clients.
   voiceClient.current.control(action,args).catch(reportError);
  }
  if(action==='message.reply'&&!meta.quotePrepared){
   if(addingQuote.current||!quoteApi.current||args.sessionId!==latest.current?.selectedSessionId)return Promise.reject(Error('Choose an available message in this conversation; a quote may already be pending.'));
   const api=quoteApi.current,target=api.capture(),sessionId=args.sessionId;
   addingQuote.current=true;setQuoteNotice(makeQuoteNotice(sessionId,'Adding quote…'));
   return (async()=>{
    let prepared={...args,snapshotOnly:true};
    if(args.selection){
     const targetMessage=latest.current?.sessions?.find(session=>session.id===sessionId)?.messages?.find(item=>item.id===args.messageId);
     if(targetMessage&&!peerPassageQuoteAllowed(targetMessage))throw Error('Passage quoting is unavailable for this message.');
    }
    const source=meta.quoteSource;
    if(!args.selection&&typeof source==='string'&&[...source].length>12000)throw Error('Choose a passage of at most 12,000 characters. Nothing was shortened.');
    if(typeof source==='string'){
     const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(source));
     const digest=[...new Uint8Array(bytes)].map(n=>n.toString(16).padStart(2,'0')).join('');
     prepared=args.selection?{...prepared,selection:{...args.selection,sourceDigest:digest}}:{...prepared,expectedSourceDigest:digest};
    }
    return dispatch(action,prepared,{...meta,quotePrepared:true});
   })().then(result=>{
    if(api!==quoteApi.current||latest.current?.selectedSessionId!==sessionId)throw Error('The conversation changed. The quote was not added.');
    api.insert(result.result.quote,target);setQuoteNotice(makeQuoteNotice(sessionId,'Quote added. Earlier quotes, commentary and attachments kept.'));return result;
   }).catch(error=>{setQuoteNotice(makeQuoteNotice(sessionId,error.message));throw error}).finally(()=>{addingQuote.current=false;});
  }
  const referenceAction=action==='canvas.reference'||action==='canvas.views.command'&&args.action==='canvas.reference'||action==='sideChat.addToDraft';
  if(referenceAction&&!meta.referencePrepared){
   if(referenceDraftLock.current)return Promise.reject(Error('A reference is already being added.'));
   const current=pendingView.current.apply(latest.current),sessionId=current?.selectedSessionId,expectedDraft=current?.view?.draft||'';
   const inner=action==='canvas.views.command'?args.args:args;
   referenceDraftLock.current=true;setReferencingDraft(true);clearTimeout(draftTimer.current);
   const payload=stagedDraftPayload.current,token=stagedDraft.current;
   return (async()=>{
    if(token&&payload)await saveDraft(payload,token);
    if(latest.current?.selectedSessionId!==sessionId)throw Error('The conversation changed. Your draft was kept; select the text again.');
    const prepared={...inner,sessionId:inner.sessionId??sessionId,...(action==='message.reply'?{}:{expectedDraft:inner.expectedDraft??expectedDraft})};
    return await dispatch(action,action==='canvas.views.command'?{...args,args:prepared}:prepared,{...meta,referencePrepared:true});
   })().finally(()=>{referenceDraftLock.current=false;setReferencingDraft(false)});
  }
  if(['conversation.send','conversation.stop','worker.spawn','worker.stop','worker.steer','approval.respond','attachment.add','attachment.remove'].includes(action))args={sessionId:latest.current?.selectedSessionId,...args};
  // This is synchronous request intent, before the command can wait on Canvas.
  // Reads may still reconcile display; later mutations cannot overtake this Stop.
  const stop=action==='conversation.stop'&&args.sessionId
   ?capabilityStopFence.current.beginStop(args.sessionId,meta.id||crypto.randomUUID()):null;
  if(stop)meta={...meta,id:stop.commandId};
  let stopPostStarted=false;
  if(action==='conversation.send'&&!meta.preservePayload&&args.expectedConfigurationRevision===undefined){const target=latest.current?.sessions?.find(row=>row.id===args.sessionId);args={...args,expectedConfigurationRevision:target?.nextMessageRevision||0}}
  if(action==='conversation.send'&&meta.outboxScope&&meta.outboxAuthentication===undefined)meta={...meta,outboxAuthentication:deliveryAuthentication.current};
  if(action==='conversation.send'&&!meta.checkpointed)return checkpointSurfaces(args.sessionId).then(()=>dispatch(action,args,{...meta,checkpointed:true}));
  if(action==='view.update'&&Object.keys(args.patch||{}).some(key=>key==='draft'||key.startsWith('canvas')))args={sessionId:latest.current?.selectedSessionId,...args};
  const selectedId=action==='session.select'?args.id:action==='shell.command'&&args.action==='session.select'?args.args?.id:null;
  const openingDraft=action==='session.draft'||action==='shell.command'&&args.action==='session.draft';
  // Handoffs and references, like external links, keep source controls mounted until
  // acceptance. The same navigation queue and Settings/Canvas guards still own
  // the transition; rejection must not destroy the control that shows it.
  const navigationToken=openingDraft?conversationNavigation.current.beginDraft():selectedId&&!meta.workspaceLink&&!chatReference&&!handoffNavigation&&!canvasDirtyBarrier.current?conversationNavigation.current.begin(pendingView.current.apply(latest.current),selectedId,meta.navigationSession):null;
  const referenceInteraction=chatReference?focusInteraction.current:null;
  const referenceToken=chatReference?{}:null;
  if(referenceToken)pendingReferenceFocus.current=referenceToken;
  const desktopFocus=()=>automaticReturnMode(window)==='desktop-send'&&!focusInteraction.current.touch;
  const draftFocus=openingDraft
   ?(meta.draftFocus?.interaction===focusInteraction.current
     ?meta.draftFocus
     :(!meta.workspaceLink&&desktopFocus()?{interaction:focusInteraction.current,authentication:authenticationBoundary().generation,draftTarget:'editor'}:null))
   :null;
  const focusToken=selectedId&&!meta.workspaceLink&&!chatReference&&!handoffNavigation
   ?conversationNavigation.current.beginFocus(latest.current,selectedId,{interaction:focusInteraction.current,desktop:desktopFocus()})
   :draftFocus?conversationNavigation.current.beginFocus(latest.current,null,draftFocus):null;
  if(navigationToken&&serverState.current){latest.current=providerEditorRevisions.current.project(conversationNavigation.current.apply(serverState.current));setState(pendingView.current.apply(latest.current))}
  if(action==='canvas.visibility'){
   if(args.open===false)clearDisposedOverview();
   args={sessionId:latest.current?.selectedSessionId??null,canvasId:latest.current?.canvas?.id??null,...args};
  }
  const pending=action==='canvas.visibility'?pendingView.current.addCanvas(latest.current,args.open):action==='view.update'?(meta.pendingViewToken??pendingView.current.add(args.patch||{},args.sessionId)):null;
  if(pending&&latest.current)setState(pendingView.current.apply(latest.current));
  // Mute stays reversible while host bookkeeping is pending. Hangup renders
  // its own ending state as soon as local media has been silenced.
  const settleTracking=trackAction(),settleFeedback=meta.feedback===false||localVoiceControl?()=>{}:actionFeedback.current.begin(action==='shell.command'?args.action:action);
  const dirtyBarrier=canvasDirtyBarrier.current;
  const execute=async()=>{
   if(meta.layoutIsCurrent&&!meta.layoutIsCurrent())return {accepted:false,superseded:true};
   if(meta.before)await meta.before;
   if(meta.suggestionIsCurrent&&!meta.suggestionIsCurrent())return {accepted:false};
   if(deliveryTarget&&!sameDeliveryTarget())throw Object.assign(Error('The delivery target changed. The original submission remains saved.'),{accepted:false,beforePost:true});
   if(action==='conversation.send'&&meta.outboxScope&&(meta.outboxAuthentication!==deliveryAuthentication.current||!deliveryTargetMatches(latest.current,{scope:meta.outboxScope},args.sessionId)))
    throw Object.assign(Error('The original message belongs to a different source. Nothing was sent again.'),{accepted:false,beforePost:true});
   if(action==='conversation.delivery'&&(!sameDeliveryTarget()||meta.deliveryRecovery&&JSON.stringify(meta.deliveryRecovery)!==JSON.stringify(deliveryTarget)))
    throw Error('The delivery target changed. Nothing was sent again.');
   if(capabilityRecovery)await capabilityRecovery;
   if(meta.consumePermissionHistory){
    // This is bundled presentation housekeeping, never a saved stale draft.
    // Resolve after queued document changes; an older effect cannot restore Overview.
    const current=serverState.current,draft=current?.view?.canvasDraft;
    if(current?.selectedSessionId!==args.sessionId||!draft?.library||draft.delivery!=='permissions'||draft.permissionHistoryKey!==meta.consumePermissionHistory)
     return {accepted:false,superseded:true};
    args={sessionId:args.sessionId,patch:{canvasDraft:{...draft,delivery:null}}};
   }
   // Navigation and answers have separate queues; neither may overtake an
   // already declared renderer edit when its transition can remove the view.
   if((navigation||['question.answer','question.cancel','question.supersede','canvas.views.loadVersion'].includes(action))&&dirtyBarrier)await dirtyBarrier;
   // An account or owner can change while a declared renderer edit settles.
   // Recheck the caller's exact scope after waits, before any command POST.
   if(meta.suggestionIsCurrent&&!meta.suggestionIsCurrent())return {accepted:false};
   if(capabilityMutation)capabilityStopFence.current.assertMutation(args,meta.capabilityRead);
   if(meta.workspaceLink&&!meta.workspaceLinkIsCurrent())return {accepted:false};
   if(handoffNavigation&&!meta.handoffIsCurrent())return {accepted:false,error:'The handoff is no longer in this source chat.'};
   if(meta.archiveIsCurrent&&!meta.archiveIsCurrent())return {accepted:false};
   if(chatReference&&(meta.chatReferenceIntent!==archiveRevision.current||
     latest.current?.selectedSessionId!==chatReference.sourceSessionId))
    return {accepted:false,superseded:true,error:'The view changed. Open the reference from its original reply.'};
   // Begin only when this queued command executes, after local/settings guards.
   // No file-open/create action is replayed by a history traversal.
   const historyVisit=meta.historyVisit?destinationHistory.current.begin(meta.historyVisit):meta.recentPlace?destinationHistory.current.beginRecent(destinationKey(meta.recentPlace.entry),meta.recentPlace.entry,meta.recentPlace.scope):null;
   if((meta.historyVisit||meta.recentPlace)&&!historyVisit)return {accepted:false};
   try{
    let result;
    try{
     if(stop)stopPostStarted=true;
     if(meta.layoutIsCurrent&&!meta.layoutIsCurrent())return {accepted:false,superseded:true};
     assertReviewMutationCurrent(reviewMutation,latest.current?.client);
     // Back changes the route, not the editor snapshot from before queued edits.
     if(navigationPatch)args={...args,patch:mergeSettingsNavigation(serverState.current?.view||{},navigationPatch)};
     result=await request('/api/actions',{signal:meta.signal,method:'POST',body:{action,args,id:meta.id||crypto.randomUUID(),...(meta.expectedRevision!==undefined?{expectedRevision:meta.expectedRevision}:{})}});
     // A positive preference receipt is independent of the following state
     // confirmation. Preserve it even if that read fails; never replay the write.
     sidebarPreferences.settle(sidebarIntent,latest.current?.client,authenticationBoundary(),result.accepted===true);
    }catch(error){
     if(stop){
      capabilityStopFence.current.settleStop(stop,stopFailureOutcome(error,stopPostStarted));
      void capabilityStopFence.current.reconcile(stop.sessionId);
     }
     throw error;
    }
    if(stop){
     capabilityStopFence.current.settleStop(stop,result?.accepted===true?'accepted':'unknown');
     void capabilityStopFence.current.reconcile(stop.sessionId);
    }
    // An exact positive delivery receipt is independent of the bounded message
    // window and of a following state read. Never treat generic acceptance as delivery.
    if(deliveryTarget&&!validDeliveryState(result.state))throw Error('The delivery target changed. The original submission remains saved.');
    if(action==='conversation.delivery'&&result.accepted===true){
     const returnedHost=result.hostInstanceId||result.state?.client?.hostInstanceId;
     const returnedSource=result.state?.client?.historyScope,currentSource=latest.current?.client?.historyScope;
     if(!sameDeliveryTarget()||deliveryTarget&&returnedHost!==deliveryTarget.connection||returnedSource&&currentSource&&returnedSource!==currentSource)throw Error('The delivery target changed. Nothing was sent again.');
     checkedDelivery(result,args.sessionId,args.inputId);
     // Compact replies still bind the source captured before the read: native
     // execution for native chats, the public conversation for external chats.
     const receiptScope=deliverySourceScope(latest.current,result.result.source,externalDeliveryId,mixedDeliverySession);
     if(!receiptScope||receiptScope!==deliveryTarget?.scope)
      throw Error('The delivery source could not be verified. Nothing was sent again.');
     outbox.acknowledge(args.sessionId,args.inputId,result.result,deliveryTarget?.scope);
     if(result.result?.delivery==='accepted'){
      try{sessionStorage.removeItem('amplifier.deliveryWarning.v1:'+JSON.stringify([args.sessionId,args.inputId]))}catch{}
     }
    }
    if(historyVisit)destinationHistory.current.finish(result);
    try{
     if(result.state)acceptState(result.state);
     // Exact annotation, preview, delivery and handoff receipts settle locally,
     // even when newer than the stream. Ordinary creation and navigation still
     // wait for their authoritative state.
    else if(!action.startsWith('session.suggestion.')&&!['providers.chatHelpers','providers.configureChatHelpers','message.reaction','peer.preview','context.inspect','conversation.delivery','session.handoff.read','session.handoff.confirm','session.handoff.cancel','client.preferences.report','sideChat.read','sideChat.ask','sideChat.stop'].includes(action))await awaitState(result);
    }catch(error){
     // An accepted reset is not a refusal when only its following read fails.
     // Keep the exact receipt; the Canvas owner offers a read, never a replay.
     if(action==='canvas.views.loadVersion'&&result.accepted===true)
      return {...result,stateConfirmation:{status:'unconfirmed',message:error.message}};
     throw error;
    }
    if(result?.accepted===true&&!presentationOnly&&['canvas.select','canvas.show','canvas.openFile','canvas.openAttachment','canvas.openGif'].includes(action)){
     const currentDraft=latest.current?.view?.canvasDraft;
     if(currentDraft?.usageView)void dispatch('view.update',{patch:{canvasDraft:{...currentDraft,usageView:false,library:false}}});
    }
    if(historyVisit){
     // awaitState's recovery may return without the receipt's revision. The
     // history model requires its own exact route/host/revision evidence.
     if(destinationHistory.current.snapshot().pending)destinationHistory.current.finish(null);
     const confirmed=await historyVisit.confirmed;
     if(!confirmed)throw Error('Navigation was not confirmed. History was kept; no action was retried.');
    }
    return capabilityRead&&result.result?.request
     ?{...result,result:{...result.result,capabilityRead:capabilityStopFence.current.finishRead(capabilityRead,result.result.request.requestHash)}}
     :result;
   }catch(error){if(historyVisit)destinationHistory.current.finish(null);throw error}
  };
  // Browse and chat selections share intent order. A later optimistic browse
  // stays pending until an earlier selection can no longer replace its scope.
  const navigation=isNavigationAction(action,args);
  // Reviewing exact item fingerprints is independent of send admission and view changes.
  const exactReview=action==='attention.read'&&Array.isArray(args.ids)&&args.ids.length>0&&args.ids.every(id=>typeof args.fingerprints?.[id]==='string');
  const defaultsRead=isDraftDefaultsRead(action,meta),choiceRead=isConversationChoiceRead(action,args,meta),catalogRead=isProviderCatalogRead(action,meta)||defaultsRead||choiceRead;
  const appearanceRead=isAppearanceRead(action,meta);
  // Optional plan summaries have their own exact read result; they must not
  // hold up browsing or ordered mutations while canonical files are read.
  const planRead=action==='session.plans'||action==='context.inspect'||action.startsWith('session.suggestion.')||action==='providers.chatHelpers';
  // GitHub CLI readiness is advisory and can be slow; keep it off the mutation queue.
  const feedbackReadiness=action==='feedback.readiness';
  // Reveal joins document ordering AND visibility ordering without merging their
  // queues globally. Capture the prior visibility tail before publishing this one.
  const after=permissionHistory?canvasVisibilityQueue.current:(catalogRead&&!choiceRead||appearanceRead)?commandQueue.current:null;
  // A read-only Canvas reveal must not hold a pending card's guarded read or
  // decision. Keep those individual calls ordered, independent of Canvas work.
  const queue=capabilityCard?capabilityCardQueue:usesNavigationQueue(action,args)?navigationQueue:action==='call.mute'?voiceControlQueue:action==='conversation.delivery'||action==='client.preferences.report'||localVoiceControl||action.startsWith('coordination.')||meta.presentation||defaultsRead||choiceRead||planRead||feedbackReadiness||appearanceRead||action==='sideChat.read'||action==='sideChat.stop'?{current:Promise.resolve()}:action==='sideChat.ask'?sideChatQueue:action==='canvas.visibility'?canvasVisibilityQueue:exactReview?reviewQueue:['conversation.send','message.edit','question.answer'].includes(action)?sendQueue:catalogRead?providerReadQueue:commandQueue;
  const queuedAt=performance.now();
  const timedExecute=()=>{const startedAt=performance.now();return Promise.resolve().then(execute).finally(()=>recordActionTiming(action,queuedAt,startedAt))};
  const promise=enqueueSettings.current(queue,timedExecute,settingsDraftKey(action,args,meta),after).then(result=>{
   // Each caller owns an optimistic token even when several waiting editor
   // snapshots share the final request. Settle all callers after its receipt.
   if(pending)pendingView.current.settle(pending);
   if(navigationToken){
    conversationNavigation.current.settle(navigationToken);
    const frame=result.state??serverState.current;
    const confirmed=result.stateRevision===undefined||frame?.revision>=result.stateRevision&&frame?.client?.hostInstanceId===result.hostInstanceId;
    conversationNavigation.current.settleFocus(focusToken,result.accepted===true&&(!draftFocus||confirmed),frame);
    latest.current=providerEditorRevisions.current.project(conversationNavigation.current.apply(serverState.current));
    setState(pendingView.current.apply(latest.current));
   }
   else if(focusToken){conversationNavigation.current.settleFocus(focusToken,result.accepted===true);if(latest.current)setState(pendingView.current.apply(latest.current))}
   if(pending&&latest.current)setState(pendingView.current.apply(latest.current));
   if(chatReference&&result.accepted===true&&meta.chatReferenceIntent===archiveRevision.current){
    setReferenceFocus({id:args.id,heading:!!args.chatReference,revision:meta.chatReferenceIntent,interaction:referenceInteraction});
   }
   if(!handledActionResults.current.has(result)){handledActionResults.current.add(result);handleEffects(result.effects)}
   layoutStarts.current.manual(layoutIntent,serverState.current,result.accepted===true);
   return result;
  }).catch(error=>{conversationNavigation.current.settleFocus(focusToken,false);if(stop&&!stopPostStarted)capabilityStopFence.current.settleStop(stop,'not-applied');if(navigationToken){conversationNavigation.current.settle(navigationToken);if(serverState.current){latest.current=providerEditorRevisions.current.project(conversationNavigation.current.apply(serverState.current));setState(pendingView.current.apply(latest.current))}}if(error.state&&validDeliveryState(error.state))acceptState(error.state);if(pending){pendingView.current.settle(pending);if(latest.current)setState(pendingView.current.apply(latest.current))}if(chatReference&&meta.chatReferenceIntent!==archiveRevision.current)error.navigationSuperseded=true;throw error}).finally(()=>{if(referenceToken&&pendingReferenceFocus.current===referenceToken)pendingReferenceFocus.current=null;settleTracking();settleFeedback()});
  queue.current=promise.catch(()=>{});
  if(permissionHistory)canvasVisibilityQueue.current=queue.current;
  if(action==='canvas.views.dirty'){
   canvasDirtyBarrier.current=promise;
   const settled=()=>{if(canvasDirtyBarrier.current===promise)canvasDirtyBarrier.current=null};
   promise.then(settled,settled);
  }
  // Release the source queue before an optional follow-up joins it. Awaiting
  // a navPinned update inside a session.draft queue tail would deadlock itself.
  return promise.then(async result=>{
   if(result.accepted===true&&layoutIntent&&['session.create','session.draft','session.select'].includes(layoutIntent.action)){
    try{await applyStartingLayout(layoutStarts.current,layoutIntent,{
     getState:()=>serverState.current,dispatch,receipt:result,
     environment:()=>({
      available:root.current?.querySelector('.a-layout')?.clientWidth||0,
      dirty:document.hidden||!!settingsNavigation.current?.hasUnsaved()||!!workspaceSettingsNavigation.current?.hasUnsaved()||
       !!canvasDirtyBarrier.current||!!latest.current?.canvasWorkspace?.views?.some(row=>row.dirty),
     }),
    })}catch{/* Optional one-shot layout defaults never fail or replay creation. */}
   }
   return result;
  });
 },[acceptState,handleEffects,awaitState]);
 const appearancePreferenceClient=useRef(null);
 if(!appearancePreferenceClient.current)appearancePreferenceClient.current=createAppearancePreferenceClient({dispatch,onStatus:setAppearancePreferenceStatus});
 else appearancePreferenceClient.current.setDispatch(dispatch);
 const clientPreferencesBridge=useRef(null);
 if(!clientPreferencesBridge.current)clientPreferencesBridge.current=createClientPreferencesBridge({
  clientId,
  dispatch,
  stores:[returnKeyPreference,sendScrollPreferenceStore,layoutPreferenceStore],
 });
 else clientPreferencesBridge.current.setDispatch(dispatch);
 const readAppearanceSnapshot=useCallback(async()=>{
  const owner=appearancePreferenceClient.current.getSnapshot();
  const receipt=await dispatch('appearance.preferences.read',{});
  const currentOwner=appearancePreferenceClient.current.getSnapshot();
  const ownerChanged=currentOwner.namespace!==owner.namespace||currentOwner.generation!==owner.generation;
  if(ownerChanged&&(receipt?.result?.namespace!==currentOwner.namespace||receipt?.result?.generation!==currentOwner.generation)){
   const error=Error('The appearance document changed before this read completed.');error.appearanceSuperseded=true;throw error;
  }
  if(receipt?.accepted!==true||!receipt.result)throw Error(receipt?.error||'Could not read appearance preferences.');
  if(receipt.result.availability==='failed'||!hasAppearanceIdentity(receipt.result)){
   if(currentOwner.namespace===owner.namespace&&currentOwner.generation===owner.generation)
    appearancePreferenceClient.current.disconnect();
   throw Error(receipt.result.error||'Appearance preferences are unavailable. Retry the connection.');
  }
  return receipt.result;
 },[dispatch]);
 const observeAppearanceSnapshot=useCallback(async(appearance)=>{
  await appearancePreferenceClient.current.observe(appearance,{connected:hasAppearanceIdentity(appearance)&&appearance?.availability==='connected'});
  return appearance;
 },[]);
 const readAppearancePreferences=useCallback(async()=>observeAppearanceSnapshot(await readAppearanceSnapshot()),[observeAppearanceSnapshot,readAppearanceSnapshot]);
 const updateAppearancePatch=useCallback((patch,options={})=>{
  const writeState=appearancePreferenceClient.current._writeState||(appearancePreferenceClient.current._writeState={queue:Promise.resolve(),revisions:new Map()});
  const run=async()=>{
   let current=await readAppearancePreferences();
   const scope=options.scope||current.activeScope||'shared';
   if(!['shared','client'].includes(scope))throw Error('Choose Global or This browser for this appearance.');
   if(scope==='client'){
    await appearancePreferenceClient.current.waitUntilReady();
    current=await readAppearancePreferences();
    if(current.local?.values===null)throw Error('Choose This browser before editing its appearance profile.');
   }
   const namespace=options.namespace??current.namespace,generation=options.generation??current.generation;
   if(namespace!==current.namespace||generation!==current.generation)throw Error('The appearance document changed. Read the selected profile again.');
   const revision=scope==='shared'?current.shared?.revision:current.local?.revision;
   if(!Number.isSafeInteger(revision))throw Error('Appearance preferences changed. Read them again before editing.');
   let expectedRevision=options.retry?revision:Number.isSafeInteger(options.expectedRevision)?options.expectedRevision:revision;
   let expectedStorageVersion=scope==='client'?(options.retry?current.local.storageVersion:options.expectedStorageVersion??current.local.storageVersion):undefined;
   // Advance only through transitions committed by this browser's own queued
   // writes; external edits remain unmapped and still fail optimistic CAS.
   if(!options.retry&&Number.isSafeInteger(options.expectedRevision)){
    for(let step=0;step<32&&expectedRevision<revision;step++){
     const transition=writeState.revisions.get(JSON.stringify([namespace,generation,scope,expectedRevision]));
     if(!transition)break;
     if(scope==='client'&&transition.fromStorageVersion!==expectedStorageVersion)break;
     expectedRevision=transition.revision;
     if(scope==='client')expectedStorageVersion=transition.storageVersion;
    }
   }
   const args={scope,generation,expectedRevision,patch};
   if(scope==='client'){
    if(typeof expectedStorageVersion!=='string')throw Error('Browser appearance storage is not ready. Read the selected profile again.');
    args.expectedStorageVersion=expectedStorageVersion;
   }
   const receipt=await dispatch('appearance.preferences.update',args);
   if(receipt?.accepted!==true||!receipt.result)throw Error(receipt?.error||'Could not save appearance preferences.');
   const result=receipt.result;
   const rememberOwnTransition=(nextRevision,nextStorageVersion)=>{
    if(!Number.isSafeInteger(nextRevision)||nextRevision<=expectedRevision)return;
    if(scope==='client'&&typeof nextStorageVersion!=='string')return;
    const key=JSON.stringify([namespace,generation,scope,expectedRevision]);
    writeState.revisions.set(key,{revision:nextRevision,fromStorageVersion:args.expectedStorageVersion,storageVersion:nextStorageVersion});
    while(writeState.revisions.size>32){
     const oldest=writeState.revisions.keys().next().value;
     writeState.revisions.delete(oldest);
    }
   };
   if(scope==='client'&&result.status==='awaiting-storage'){
    const latest=await readAppearancePreferences();
    await observeAppearanceSnapshot(latest);
    const stored=await appearancePreferenceClient.current.waitForCommand(result.commandId);
    const nextRevision=expectedRevision+1;
    const nextStorageVersion=stored?.storageVersion??appearancePreferenceClient.current.getSnapshot().acknowledged?.storageVersion;
    rememberOwnTransition(nextRevision,nextStorageVersion);
    return {...stored,namespace,generation,revision:nextRevision};
   }
   const nextRevision=result.revision??(scope==='shared'?result.shared?.revision:result.local?.revision)??expectedRevision+1;
   rememberOwnTransition(nextRevision,result.storageVersion??result.local?.storageVersion);
   return {...result,namespace,generation};
  };
  const next=writeState.queue.then(run,run);
  writeState.queue=next.then(()=>{},()=>{});
  return next;
 },[dispatch,observeAppearanceSnapshot,readAppearancePreferences]);
 const updateAppearancePreference=useCallback((field,value,options={})=>
  updateAppearancePatch({[field]:value},options),[updateAppearancePatch]);
 const selectAppearanceProfile=useCallback(async(activeScope,gesture={})=>{
  if(!['shared','client'].includes(activeScope))throw Error('Choose Global or This browser for this appearance.');
  await appearancePreferenceClient.current.waitUntilReady();
  const current=await readAppearancePreferences();
  if(activeScope===current.activeScope)return {status:'unchanged',activeScope};
  const namespace=gesture.namespace??current.namespace,generation=gesture.generation??current.generation;
  if(namespace!==current.namespace||generation!==current.generation)throw Error('The appearance document changed. Read the selected profile again.');
  const expectedRevision=Number.isSafeInteger(gesture.expectedRevision)?gesture.expectedRevision:current.local?.revision;
  const expectedStorageVersion=gesture.expectedStorageVersion??current.local?.storageVersion;
  if(!Number.isSafeInteger(expectedRevision)||typeof expectedStorageVersion!=='string')
   throw Error('Browser appearance storage is not ready. Read the selected profile again.');
  const args={generation,activeScope,expectedRevision,expectedStorageVersion};
  if(activeScope==='client'&&current.local?.values===null){
   const expectedSharedRevision=Number.isSafeInteger(gesture.expectedSharedRevision)
    ?gesture.expectedSharedRevision:current.shared?.revision;
   if(!Number.isSafeInteger(expectedSharedRevision))throw Error('Global appearance changed. Read it again before copying it to this browser.');
   args.expectedSharedRevision=expectedSharedRevision;
  }
  const receipt=await dispatch('appearance.preferences.select',args);
  if(receipt?.accepted!==true||!receipt.result)throw Error(receipt?.error||'Could not change the active appearance profile.');
  const result=receipt.result;
  if(result.status==='awaiting-storage'){
   const latest=await readAppearancePreferences();
   await observeAppearanceSnapshot(latest);
   const stored=await appearancePreferenceClient.current.waitForCommand(result.commandId);
   return {...stored,namespace,generation};
  }
  return {...result,namespace,generation};
 },[dispatch,observeAppearanceSnapshot,readAppearancePreferences]);
 const updatePresentation=useCallback(async patch=>{
  const nextPatch={},rendered=state?.appearance?.renderedPreferences||{};
  let changed=false;
  for(const [field,value] of Object.entries(patch||{})){
   const baseline=effectivePreferenceValue(field,rendered);
   const next=field==='executionVisibility'
    ?sparseExecutionVisibilityPatch(value,baseline):value;
   if(field==='executionVisibility'&&next&&typeof next==='object'&&!Array.isArray(next)&&!Object.keys(next).length)continue;
   if(!appearancePreferenceMatches(field,next,baseline))changed=true;
   nextPatch[field]=next;
  }
  // Retain all explicitly requested fields; Global equality cannot establish
  // equality in the retained browser profile selected by this transaction.
  if(!changed)return {status:'unchanged'};
  if(!hasAppearanceIdentity(state?.appearance)||state.appearance.availability==='failed')throw Error('Appearance preferences are unavailable. Retry the connection.');
  await appearancePreferenceClient.current.waitUntilReady();
  const inspected=await dispatch('shell.inspect',{clientId});
  if(inspected?.accepted!==true||!inspected.result?.composition||!Number.isSafeInteger(inspected.result.revision))
   throw Error(inspected?.error||'Could not read the current shell composition.');
  const current=inspected.result,target={clientId,expectedRevision:current.revision};
  const prepared=await dispatch('shell.changes.prepare',{...target,composition:{...current.composition,presentation:nextPatch}});
  if(prepared?.accepted!==true||!prepared.result?.id)throw Error(prepared?.error||'Could not prepare the presentation change.');
  const applied=await dispatch('shell.changes.apply',{...target,changeId:prepared.result.id});
  if(applied?.accepted!==true||!applied.result)throw Error(applied?.error||'Could not apply the presentation change.');
  if(applied.result.status==='awaiting-storage'){
   const latest=await readAppearancePreferences();
   await observeAppearanceSnapshot(latest);
   return appearancePreferenceClient.current.waitForCommand(applied.result.commandId);
  }
  return applied.result;
 },[dispatch,state?.appearance,observeAppearanceSnapshot,readAppearancePreferences]);
 useEffect(()=>{
  for(const entry of outbox.entries){
   if(entry.sessionId||!entry.creation?.id||!outboxMatches(entry,deliveryScope(state,null)))continue;
   const created=state?.sessions?.find(row=>row.creationCommandId===entry.creation.id);
   if(created)outbox.update(entry.id,{sessionId:created.id,scope:deliveryScope(state,created),...(entry.expectedSource===null?{expectedSource:nativeDeliverySource(created)}:{}),...(entry.expectedConfigurationRevision===null?{expectedConfigurationRevision:created.nextMessageRevision??0}:{})});
  }
 },[state?.sessions,outbox.entries]);
 // Shell snapshots are server-scoped. An optimistic browse patch can arrive
 // before its queued action; refresh only after the server accepts that scope.
 const navigationPeek=useNavigationPeek(state?.view,navigationNarrow,JSON.stringify([state?.client?.historyScope,state?.client?.hostInstanceId,state?.selectedSessionId,state?.selectedWorkspaceId,state?.view?.workSurface]));
 const shell=useShell(serverState.current,dispatch,clientId,state,{onError:reportError,onRecovered:()=>setConnectionFailure(failure=>afterReconnect(failure,latest.current)),updatePresentation,navigationPeek:navigationPeek.active});
 useChatColumn(conversationElement,layoutPreference.value,conversationNode);
 useEffect(()=>{if(streamClient)layoutStarts.current.resume(serverState.current,clientResume())},[streamClient,state?.client?.historyScope,state?.client?.hostInstanceId]);
 useEffect(()=>overlayRoot?actionFeedback.current.attach(overlayRoot):undefined,[overlayRoot]);
 const act=useCallback((name,args={},meta={})=>dispatch(name,args,meta).catch(e=>{if(meta.propagateError)throw e;return reportError(e)}),[dispatch,reportError]);
 const updateAction=useUpdateAction({updates:state?.updates||{},act});
 // Warm only the small catalog after attachment, without blocking chat startup
 // or reading full appearance CSS. Settings observes this same page-local owner.
 useEffect(()=>{
  const host=state?.client?.hostInstanceId;
  if(host)appearanceCatalogFor(host).refresh(dispatch).catch(()=>{});
 },[state?.client?.hostInstanceId,dispatch]);
 const peerPreview=usePeerPreview(state,dispatch),[peerOpen,setPeerOpen]=useState({});
 const stepInspector=useStepInspector(state);
 const previewPeer=useCallback(args=>{stepInspector.clear();return peerPreview.open(args)},[stepInspector.clear,peerPreview.open]);
 const inspectStep=useCallback((step,trigger)=>{peerPreview.close(peerPreview.active);stepInspector.open(step,trigger)},[peerPreview.close,peerPreview.active,stepInspector.open]);
 const peerPresentation=useMemo(()=>({open:peerOpen,setOpen:setPeerOpen,preview:previewPeer}),[peerOpen,previewPeer]);
 useEffect(()=>{
  if(!workspaceLinkReceiver.current)workspaceLinkReceiver.current=createWorkspaceLinkReceiver({location,history,
   launchQueue:window.launchQueue,onChange:value=>{workspaceLinkCurrent.current=value;setWorkspaceLink(value)}});
  const host=state?.client?.hostInstanceId,scope=state?.client?.historyScope;
  if(!host||!scope)return;
  return workspaceLinkReceiver.current.bind((target,isCurrent)=>{
   const current=()=>isCurrent()&&latest.current?.client?.hostInstanceId===host&&latest.current?.client?.historyScope===scope;
   return workspaceLinkAction.current(target,{workspaceLink:true,workspaceLinkIsCurrent:current,propagateError:true});
  });
 },[state?.client?.hostInstanceId,state?.client?.historyScope]);
 const viewReporter=useRef(null);
 if(!viewReporter.current)viewReporter.current=createViewReporter(body=>request('/api/view',{method:'POST',body}));
 const publishView=useCallback(()=>{if(latest.current&&!document.hidden)viewReporter.current({...visibleView(root.current,clientId,{interfaceOnly:true}),sessionId:latest.current.selectedSessionId??null,voice:voiceClient.current?.state,notificationPermission:'Notification'in window?Notification.permission:'unsupported'});},[]);
 const catalog=hostCatalog?.rows||[];
 const actionCatalog=useMemo(()=>createActionCatalogReader(signal=>request('/api/actions',{signal}),setHostCatalog),[]);
 const streamRecovery=useRef({delay:2000,lastWake:-Infinity});
 useEffect(()=>{
  let alive=true,source,retryTimer,restarting=false,wasHidden=document.hidden;const controller=new AbortController();setError('');setStreamClient(null);
  // Reconnect only the transport. Keep React, private drafts and Canvas mounts.
  const restart=()=>{
   if(!alive||restarting||document.hidden||!latest.current)return;
   restarting=true;clearTimeout(retryTimer);source?.close();setFeedbackEventStream('connecting');setConnected(false);setBootAttempt(value=>value+1);
  };
  const wake=()=>{
   if(document.hidden||!latest.current||Date.now()-streamRecovery.current.lastWake<1000)return;
   streamRecovery.current.lastWake=Date.now();restart();
  };
  const visible=()=>{const returned=wasHidden&&!document.hidden;wasHidden=document.hidden;if(returned)wake()};
  const restored=event=>{if(event.persisted)wake()};
  window.addEventListener('online',wake);window.addEventListener('pageshow',restored);document.addEventListener('visibilitychange',visible);
  const timer=setTimeout(()=>{controller.abort();if(alive&&!latest.current)setError('The workspace is taking too long to respond. You can retry the connection.')},10000);
  attachClient(controller.signal).then(attachment=>{
   if(!alive)return;
   setSidebarRestoreNotice(attachment.sidebarRestore?.status==='failed'?attachment.sidebarRestore.message:'');
   // The stream supplies the authoritative baseline. A separate state GET would
   // duplicate it and race it; explicit recovery still uses /api/state.
   const bindCatalog=frame=>actionCatalog.select(frame.client?.id===clientId?suggestionScope(frame):null);
   const stream=createStreamStateReader(),streamAuthentication=authenticationBoundary().generation;
   let historyBaseline=true,authenticationBaselineNeeded=true,reviewRecoveryAttempted=false,streamConnection=0,reviewBaselineRecovery;
   const recoverReviewBaseline=expected=>{
    if(!authenticationBaselineNeeded||reviewRecoveryAttempted||expected?.id!==clientId||!expected.historyScope||!expected.hostInstanceId)return;
    const client={...expected},connection=streamConnection;
    const current=()=>alive&&!restarting&&connection===streamConnection&&authenticationBoundary().generation===streamAuthentication&&
     latest.current?.client?.id===client.id&&latest.current.client.historyScope===client.historyScope&&latest.current.client.hostInstanceId===client.hostInstanceId;
    if(!current())return;
    const baseline=authenticationBoundary().baseline;
    if(baseline?.generation===streamAuthentication&&baseline.scope===client.historyScope&&baseline.host===client.hostInstanceId){authenticationBaselineNeeded=false;return}
    reviewRecoveryAttempted=true;
    // One explicit full read per connection; healthy deltas remain based on
    // the stream reader. HTTP/action presentation may have overtaken the first frame.
    reviewBaselineRecovery=(async()=>{
     const next=await request('/api/state',{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(1500)])});
     if(!current()||!authenticationBaselineNeeded)return;
     if(!next||!Array.isArray(next.sessions)||!Number.isSafeInteger(next.revision)||!next.view||typeof next.view!=='object'||
        next.client?.id!==client.id||next.client.historyScope!==client.historyScope||next.client.hostInstanceId!==client.hostInstanceId||
        acceptState(next,{baseline:historyBaseline})===false||!current()||!confirmAuthenticationBaseline(next.client,streamAuthentication))
      throw Error('The full review baseline was not confirmed.');
     setAuthenticationRequired(false);authenticationBaselineNeeded=false;historyBaseline=false;clearTimeout(timer);clearTimeout(retryTimer);retryTimer=null;
    })().catch(()=>{
     if(!current()||!authenticationBaselineNeeded||retryTimer)return;
     // Reuse the existing bounded transport recovery if this read was also
     // superseded or unavailable. Never poll or replay a mutation.
     retryTimer=setTimeout(()=>{retryTimer=null;if(current()&&authenticationBaselineNeeded)restart()},streamRecovery.current.delay);
     streamRecovery.current.delay=Math.min(streamRecovery.current.delay*2,30000);
    });
   };
   setFeedbackEventStream('connecting');source=createStateStream(clientUrl('/api/events?transport=delta-v1&reuse=message-page'),attachment.transports);source.addEventListener('state',e=>{
    if(!alive||restarting||authenticationBoundary().generation!==streamAuthentication)return;
    try{
     if(e.decodeError)throw e.decodeError;
     const next=e.data,initial=!latest.current;
     if(!next||!Array.isArray(next.sessions)||!Number.isSafeInteger(next.revision)||!next.view||typeof next.view!=='object')throw Error('Invalid state baseline');
     stream.baseline(next);
     bindCatalog(next);
     if(acceptState(next,{baseline:historyBaseline})===false){recoverReviewBaseline(next.client);return}
     historyBaseline=false;
     if(authenticationBaselineNeeded&&next.client?.id===clientId&&confirmAuthenticationBaseline(next.client,streamAuthentication)){setAuthenticationRequired(false);authenticationBaselineNeeded=false;clearTimeout(retryTimer);retryTimer=null}
     setStreamClient(next.client?.id===clientId?next.client:null);streamRecovery.current.delay=2000;reconnected();if(initial)setError('');clearTimeout(timer);
    }catch{}
   });
   source.addEventListener('state-delta',e=>{if(!alive||restarting||authenticationBoundary().generation!==streamAuthentication)return;try{if(e.decodeError)throw e.decodeError;const streamState=stream.advance(e.data);bindCatalog(streamState);acceptState(streamState,{providerDelta:e.data});if(authenticationBaselineNeeded)recoverReviewBaseline(streamState.client);setStreamClient(streamState.client?.id===clientId?streamState.client:null);reconnected()}catch{actionCatalog.clear();source.close();setFeedbackEventStream('closed');setConnected(false);setStreamClient(null);setBootAttempt(value=>value+1)}});
   source.addEventListener('shell',e=>{try{if(e.decodeError)throw e.decodeError;window.dispatchEvent(new CustomEvent('amplifier-shell',{detail:e.data}))}catch{}});
   source.onopen=()=>{actionCatalog.clear();clearTimeout(retryTimer);retryTimer=null;historyBaseline=true;authenticationBaselineNeeded=true;reviewRecoveryAttempted=false;reviewBaselineRecovery=undefined;streamConnection++;stream.baseline(undefined);setStreamClient(null);setFeedbackEventStream('open');reconnected();void capabilityStopFence.current.reconcile();viewReporter.current.invalidate();publishView();window.dispatchEvent(new Event('amplifier-reconnected'))};source.onerror=()=>{
    if(!alive||restarting)return;
    actionCatalog.clear();
    clearTimeout(retryTimer);retryTimer=null;
    streamConnection++;
    setFeedbackEventStream(source.readyState===2?'closed':'reconnecting');setConnected(false);setStreamClient(null);
    // CONNECTING is owned by EventSource's native retry. CLOSED cannot recover
    // by itself; retry at a bounded rate after a previously loaded chat.
    if(source.readyState===2&&latest.current&&!document.hidden&&!retryTimer){
     retryTimer=setTimeout(restart,streamRecovery.current.delay);streamRecovery.current.delay=Math.min(streamRecovery.current.delay*2,30000);
    }
   };
  }).catch(e=>{
   clearTimeout(timer);
   if(!alive||controller.signal.aborted)return;
   reportError(e.name==='AbortError'?Error('The connection was interrupted. Retry the connection to continue.'):e);
  });
  return()=>{alive=false;actionCatalog.clear();clearTimeout(timer);clearTimeout(retryTimer);controller.abort();source?.close();window.removeEventListener('online',wake);window.removeEventListener('pageshow',restored);document.removeEventListener('visibilitychange',visible);setFeedbackEventStream('closed')};
 },[acceptState,actionCatalog,bootAttempt,reconnected,reportError]);
 useEffect(()=>{window.amplifier=Object.freeze({shellClientId:clientId,getShellState:()=>shell.data,getState:()=>{const applied=pendingView.current.apply(latest.current);const projected=projectDisposedOverview(applied,disposedOverviewRef.current,{browsing:workSurface(applied)!=='chat'});return {...projected,renderedView:visibleView(root.current,clientId)}},getActions:()=>catalog,dispatch,subscribe:fn=>{stateListeners.current.add(fn);return()=>stateListeners.current.delete(fn)}});return()=>{delete window.amplifier}},[catalog,dispatch,shell.data]);
 useEffect(()=>{const timer=setTimeout(publishView,300);return()=>clearTimeout(timer)},[state,draft,voice,publishView,shell.data]);
 useEffect(()=>{let timer;const schedule=()=>{clearTimeout(timer);timer=setTimeout(publishView,200)};document.addEventListener('visibilitychange',schedule);document.addEventListener('selectionchange',schedule);document.addEventListener('focusin',schedule);document.addEventListener('input',schedule);window.addEventListener('resize',schedule);return()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',schedule);document.removeEventListener('selectionchange',schedule);document.removeEventListener('focusin',schedule);document.removeEventListener('input',schedule);window.removeEventListener('resize',schedule)}},[publishView]);
 useEffect(()=>{if(!state)return;const serverDraft=state.view?.draft||'';if(serverDraft!==lastDraft.current){sideDraftRevision.current++;setDraft(serverDraft);lastDraft.current=serverDraft}},[state?.view?.draft,state?.selectedSessionId]);
 const activeDraft=state&&(state.view?.draft||'')!==lastDraft.current?(state.view?.draft||''):draft;
 useEffect(()=>{
  const appearance=state?.appearance;
  if(!hasAppearanceIdentity(appearance)||appearance.availability==='failed'){appearancePreferenceClient.current.disconnect();return}
  void appearancePreferenceClient.current.observe(appearance,{connected:connected&&appearance.availability==='connected'})
   .catch(error=>setAppearancePreferenceStatus({status:'failed',error:error.message}));
 },[state?.appearance,connected]);
 useEffect(()=>{
  const prefs=state?.clientPreferences;
  if(!connected||!prefs||typeof prefs!=='object'||prefs.clientId!==clientId){clientPreferencesBridge.current.disconnect();return}
  void clientPreferencesBridge.current.observe(prefs,{connected:true}).catch(()=>{});
 },[state?.clientPreferences,connected]);
 useEffect(()=>()=>clientPreferencesBridge.current?.disconnect(),[]);
 useEffect(()=>{
  const refresh=()=>{
   if(!hasAppearanceIdentity(latest.current?.appearance)||latest.current.appearance.availability==='failed')return;
   void readAppearancePreferences().catch(error=>{if(!error.appearanceSuperseded)setAppearancePreferenceStatus({status:'failed',error:error.message})});
  };
  window.addEventListener('amplifier-shell',refresh);window.addEventListener('amplifier-reconnected',refresh);
  return()=>{window.removeEventListener('amplifier-shell',refresh);window.removeEventListener('amplifier-reconnected',refresh)};
 },[readAppearancePreferences]);
 useLayoutEffect(()=>{
  const appearance=state?.appearance,compositionId=appearance?.composition?.id;
  if(!hasAppearanceIdentity(appearance)||appearance.availability==='failed'||!compositionId)return;
  let first,second;
  first=requestAnimationFrame(()=>{second=requestAnimationFrame(()=>{
   if(hasAppearanceIdentity(latest.current?.appearance)&&latest.current.appearance.availability!=='failed'&&latest.current.appearance.composition?.id===compositionId)
    void appearancePreferenceClient.current.reportRendered(compositionId).catch(()=>{});
  })});
  return()=>{cancelAnimationFrame(first);if(second)cancelAnimationFrame(second)};
 },[state?.appearance?.namespace,state?.appearance?.generation,state?.appearance?.availability,state?.appearance?.composition?.id]);
 useEffect(()=>{const v=state?.view;if(!v)return;if(v.workerDraft!==undefined)setWorkerDraft(v.workerDraft);if(v.agentAction!==undefined)setAgentAction(v.agentAction);if(v.agentArgs!==undefined)setAgentArgs(v.agentArgs)},[state?.view?.workerDraft,state?.view?.agentAction,state?.view?.agentArgs]);
 const selectedSession=state?.sessions?.find(s=>s.id===state.selectedSessionId);
 const detail=useConversationDetail(selectedSession,()=>{stickToBottom.current=false;historyScrollAnchor.current=chatScroll.current?.captureLayout()},dispatch);
 useEffect(()=>{if(detail.jumpRequest?.id){const frame=requestAnimationFrame(()=>detail.jumpRequest.id==='latest'?chatScroll.current?.reveal():chatScroll.current?.jump(detail.jumpRequest.id));return()=>cancelAnimationFrame(frame)}},[detail.jumpRequest]);
 const [preparation,setPreparation]=useState(null);
 const session=detail.session,view=state?.view||{},mode=view.mode||'chat',activity=sessionStatus(session),working=activity.busy;
 useEffect(()=>{setSuggestionComposing(false);setDictating(false)},[session?.id]);
 const externalConversation=!!(session?.externalAgent||(!session&&draftExternalAgentIds(view.newSessionDraft).length));
 const sharedConversation=isSharedExternalConversation(session)||!session&&(draftExternalAgentIds(view.newSessionDraft).length>1||draftIncludeLocalAgent(view.newSessionDraft));
 const outboxSource=deliveryScope(state,session);
 const rejectedWhileStopped=outbox.entries.some(row=>row.sessionId===session?.id&&outboxMatches(row,outboxSource)&&!row.closed&&row.status==='failed'&&(stoppedDelivery(row)||row.errorCode==='resume_failed'));
 const [pausedChat,refreshPausedChat]=usePausedChat(dispatch,session,(state?.runtimeControl?.[session?.id]?.['task.get']??session)?.task,outboxSource,state?.client?.hostInstanceId,rejectedWhileStopped);
 const preparationScope=allowanceScope(session,outboxSource);
 const granted=preparation?.scope===preparationScope?preparation:null;
 useEffect(()=>{setPreparation(previous=>previous?.scope===preparationScope?previous:null)},[preparationScope]);
 const recipientKey=JSON.stringify([outboxSource,session?.id]);
 const recipientAgentId=recipientChoices[recipientKey]??session?.messages?.findLast(row=>row.recipientAgentId)?.recipientAgentId??externalParticipants(session)[0]?.id??'';
 const attachmentSupport=externalAttachmentAvailability(session,recipientAgentId,{external:externalConversation,shared:sharedConversation});
 const messages=useMemo(()=>outboxMessages(session?.messages||[],outbox.entries,session?.id,outboxSource,session?.queuedMessages?.items),[session?.messages,session?.queuedMessages,outbox.entries,session?.id,outboxSource]);
 // A quiet acknowledgment is its reaction and receipt, not a second bubble.
 const quietIds=useMemo(()=>quietReplyIds(messages),[messages]),shownMessages=useMemo(()=>withoutQuietReplies(messages),[messages]);
 // A history window can end before the newest message; ask the live tail then.
 const latestHumanId=useMemo(()=>latestHumanMessageId(detail.focused?selectedSession?.messages:messages),[detail.focused,selectedSession?.messages,messages]);
 const historyPending=conversationHistoryPending(session,state?.navigationPending,messages),ownership=ownershipState(session),executionUnavailable=session?.workspaceAvailable===false||!!session?.historyReadOnlyReason||ownership.blocked;
 // Pending New chat fences input without replacing the current transcript.
 const historyDisplayPending=conversationHistoryPending(session,!!state?.navigationPending&&!state?.draftNavigationPending,messages);
 const settingsSession=useGuardedSettingsSession(session,settingsNavigation,id=>dispatch(id?'session.select':'session.draft',id?{id}:{},{settingsConfirmed:true}));
 const settingsRoute=useGuardedSettingsPanel(state?.canvas?.kind==='settings'&&state.canvas.open&&!view.canvasDraft?.library&&!view.panel?'settings-canvas':view.panel,settingsNavigation,route=>act('view.update',{patch:{panel:route==='settings-canvas'?null:route,settingsCanvas:route==='settings-canvas'}}));
 const canvasSettingsVisible=settingsRoute==='settings-canvas',panel=canvasSettingsVisible?null:settingsRoute;
 // Commit the guarded display, not the acknowledged view or an unapproved
 // pending close. Panel-to-panel transitions retain the same outer invoker.
 const modalScope=panelFocusScope(state,authenticationBoundary().generation);
 const modalInput=useRef(null);
 useLayoutEffect(()=>{
  modalInput.current={panel,scope:modalScope,act};
  panelFocus.current.commit({panel,requestedPanel:view.panel,scope:modalScope,ready:shell.ready,root:root.current});
 });
 useEffect(()=>{
  const focus=event=>panelFocus.current.observeFocus(event.target);
  document.addEventListener('focusin',focus,true);
  return()=>{document.removeEventListener('focusin',focus,true);panelFocus.current.clear()};
 },[]);
 useEffect(()=>{
  const surface=workSurface(state),workspace=state?.workspaces?.find(row=>row.id===state.view?.workWorkspaceId);
  const title=surface==='home'?'':surface==='workspaces'?'All workspaces':surface==='chats'?'All chats':surface==='workspace'?workspace?.name||'Workspace':session?.title?.trim();
  document.title=instanceTitle(state?.instanceBranding,title);
 },[session?.id,session?.title,state?.view?.workSurface,state?.view?.workWorkspaceId,state?.workspaces,state?.instanceBranding?.name]);
 useReadCompletion(state,act,messagesPane,messagesPaneNode);
 const execution=useMemo(()=>splitWork(messages,executionData(session)),[messages,session?.id,session?.execution,session?.workers,session?.workerSummary?.bounded,session?.runtimeEvents,session?.status]);
 // Draft/setup/settings surfaces own provider discovery. Reading an existing
 // conversation must not refresh a workspace's complete provider inventory.
 useConnectionSetup(state,session,act,workspaceLinkTarget(location.search)?.kind==='settings');
 const availableAttachments=(session?.draftAttachments||state?.draftAttachments||[]).filter(file=>!outbox.entries.some(row=>outboxMatches(row,outboxSource)&&row.sessionId===session?.id&&row.attachmentIds.includes(file.id)));
 useEffect(()=>{for(const entry of outbox.entries){const owner=state?.sessions?.find(row=>row.id===entry.sessionId);if(!outboxMatches(entry,deliveryScope(state,owner)))continue;const saved=owner?.messages?.find(row=>row.inputId===entry.commandId);if(['accepted','queued_for_update','held'].includes(saved?.delivery?.status)||owner?.queuedMessages?.items?.some(item=>item.id===entry.commandId))outbox.update(entry.id,null)}},[state]);
 const turnEnds=useMemo(()=>completedTurnEnds(session),[session?.messages,session?.sharedHistoryUserTurnOffset,session?.execution?.turns,session?.status]);
 const workPlacement=useMemo(()=>turnPlacements(messages,execution),[messages,execution]),newest=useMemo(()=>newestMessageIds(shownMessages),[shownMessages]);
 const voiceStream=useMemo(()=>voiceWorkStream(session),[session?.streaming,session?.streamingId,session?.streamingInputId]);
 const rawConversationRows=useMemo(()=>withModelChanges(withArtifactRows(voiceWorkRows(conversationWorkRows(messages,workPlacement),execution,voiceStream)),session?.execution?.turns),[messages,workPlacement,execution,voiceStream,session?.execution?.turns]);
 const interim=useInterimReplies(rawConversationRows,execution,shell.composition?.presentation?.collapseInterimReplies===true,session?.id,messagesPane,state?.view?.executionExpanded,act,messagesPaneNode,chatScroll);
 const artifactBoundaries=useMemo(()=>new Set([
  ...chatArtifacts(state||{}).flatMap(row=>(row.publications||[{messageId:row.messageId}]).map(link=>link.messageId)),
  ...(session?.execution?.imageGeneration||[]).map(job=>job.messageId),
 ]),[state?.canvasArtifacts,state?.selectedSessionId,state?.selectedWorkspaceId,session?.execution?.imageGeneration]);
 const conversationRows=useMemo(()=>peerRuns(interim.rows,artifactBoundaries,execution.turns),[interim.rows,artifactBoundaries,execution.turns]);
 const groupedTurns=useMemo(()=>new Map(execution.turns.map(turn=>[turn.id,turn])),[execution.turns]);
 const ensureMessageVisible=useActivityFocus(conversationRows,session?.id,state?.view,peerOpen,setPeerOpen,act,interim.ensureVisible);
 const [recordingTarget,setRecordingTarget]=useState(null),openedRecording=useRef(null);
 useLayoutEffect(()=>{
  if(!recordingTarget)return;
  if(recordingTarget.sessionId!==session?.id){setRecordingTarget(null);return}
  const element=document.getElementById('work-'+recordingTarget.group);
  if(element){element.scrollIntoView({block:'center'});setRecordingTarget(null)}
 },[recordingTarget,session?.id,state?.view?.executionExpanded]);
 const recordingRow=detail.jumpRequest?.group?conversationRows.find(row=>row.kind==='work'&&row.items.some(item=>item.turnId===detail.jumpRequest.group)):null;
 const recordingSummary=recordingRow?(recordingRow.summaryId||(recordingRow.interim?recordingRow.id:'work:'+recordingRow.items[0].turnId)):null;
 useEffect(()=>{
  const requested=detail.jumpRequest?.group;
  if(!requested||!recordingSummary||openedRecording.current===detail.jumpRequest||detail.jumpRequest.sessionId!==session?.id)return;
  stepInspector.clear();
  const expanded=new Set(state.view?.executionExpanded||[]);
  for(const key of [recordingSummary,'turn:'+requested]){expanded.delete('closed:'+key);expanded.add(key)}
  let current=true;
  Promise.resolve(act('view.update',{patch:{executionExpanded:[...expanded]}})).then(()=>{
   if(current){openedRecording.current=detail.jumpRequest;setRecordingTarget({sessionId:session.id,group:requested})}
  }).catch(reportError);
  return()=>{current=false};
 },[detail.jumpRequest,session?.id,recordingSummary]);
 const openRecordings=requested=>detail.recordings(requested);

 const readingWindowLoader=useRef(null),readingReference=useRef(null),revealLoadedMessage=useRef(null),readingContext=useRef(null);
 revealLoadedMessage.current=ensureMessageVisible;
 const sendScrollPreference=useSendScrollPreference();
 readingContext.current={session,sendPreference:sendScrollPreference.value,state,navigationNarrow,compactCanvas:narrow,peerPreview:!!peerPreview.active,stepInspector:!!stepInspector.active};
 readingReference.current=(id,messageId)=>session?.id===id?messages.find(row=>row.id===messageId)?.sourceReference:null;
 readingWindowLoader.current=async(id,messageId,isCurrent,reference)=>{
  if(session?.id!==id)return false;
  if(await ensureMessageVisible(messageId))return true;
  const found=await detail.around(messageId,{jump:false,isCurrent,reference});
  if(!found)return false;
  // A newly opened history page can itself contain a collapsed source.
  await new Promise(resolve=>requestAnimationFrame(resolve));
  if(!isCurrent())return false;
  if(!visibleMessage(messagesPane.current,messageId))await revealLoadedMessage.current(messageId);
  return true;
 };
 useLayoutEffect(()=>{if(!messagesPaneNode)return;const scroll=createChatScroll(messagesPaneNode,stickToBottom,{
  loadAnchor:(...args)=>readingWindowLoader.current?.(...args),
  readingReference:(...args)=>readingReference.current?.(...args),
  sendPreference:()=>readingContext.current?.sendPreference,
  isVisible:()=>transcriptVisible(readingContext.current?.state,{
   ...readingContext.current,canvasOverlay:messagesPaneNode.closest('.a-layout')?.dataset.canvasOverlay==='true',
  }),
 });chatScroll.current=scroll;return()=>{scroll.dispose();chatScroll.current=null}},[messagesPaneNode]);
 useLayoutEffect(()=>{chatScroll.current?.update()},[session?.messages,session?.streaming,session?.streamingId,state?.view?.workSurface,state?.view?.panel,state?.view?.settingsCanvas,state?.view?.canvasFocused,state?.view?.navExpanded,state?.view?.toolbarMenuOpen,state?.canvas?.open,navigationNarrow,narrow,peerPreview.active,stepInspector.active]);
 useLayoutEffect(()=>{chatScroll.current?.select(session?.id??null,!historyPending&&!state?.navigationPending)},[session?.id,historyPending,state?.navigationPending,messagesPaneNode]);
 useLayoutEffect(()=>{
  const owned=voice.status==='connected'&&state?.voice?.status==='connected'&&voice.id&&voice.id===state?.voice?.id;
  chatScroll.current?.setCall(owned?voice.id:null,owned?state.voice.sessionId:null);
 },[voice.id,voice.status,state?.voice?.id,state?.voice?.status,state?.voice?.sessionId,messagesPaneNode]);
 useEffect(()=>{
  const pane=messagesPaneNode;if(!pane||!session)return;
  const earlier=followEarlierHistory(pane,()=>!detail.busy&&!session.historyLoading&&detail.hasEarlier,()=>{
   stickToBottom.current=false;
   return detail.earlier();
  });
  const later=followLaterHistory(pane,()=>!detail.busy&&!session.historyLoading&&detail.hasLater,()=>detail.later());
  return()=>{earlier();later.dispose()};
 },[session?.id,session?.messageWindow,session?.sharedHistoryOffset,session?.historyLoading,detail.busy,detail.hasEarlier,detail.hasLater,act,messagesPaneNode]);
 useLayoutEffect(()=>{const saved=historyScrollAnchor.current;historyScrollAnchor.current=null;if(saved)chatScroll.current?.restoreLayout(saved)},[session?.id,session?.sharedHistoryOffset,session?.messageWindow,session?.executionWindow,messagesPaneNode]);
 // Initial Work and genuine retry notices occupy space above the transcript.
 // Preserve reading intent in the same commit when those notices change.
 // ReadingSettleBoundary first classifies a move made just before that commit.
 useLayoutEffect(()=>{chatScroll.current?.settleLayout()},[session?.workProjection?.status,session?.id,messagesPaneNode]);
 useLayoutEffect(()=>{resizeComposer(composerRef.current);chatScroll.current?.update()},[draft,state?.selectedSessionId,messagesPaneNode]);
 useEffect(()=>{const resize=()=>resizeComposer(composerRef.current);window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize)},[]);
 notifySnapshot.current=next=>{
  for(const m of takeNotifications(next,lastNotify.current,{connected,permission:window.Notification?.permission,hidden:document.hidden})){
   void showBrowserNotification(m,next.notificationSettings,{icon:logo,onClick:()=>{window.focus();act('session.select',{id:m.sessionId});act('view.update',{patch:{mode:'text'}})}})
    .catch(()=>{/* Platform delivery is best-effort; never replay or affect work. */});
  }
 };
 useEffect(()=>{
  voiceClient.current=new VoiceClient({request,onAction:(name,args)=>dispatch(name,args),onState:value=>{setVoice(value);if(value.status!=='connected')visualClient.current?.stop()},onError:reportError});
  const ptt=window.__amplifierVoicePTT={
   begin:()=>{void voiceClient.current?.beginPushToTalk()},
   commit:()=>{void voiceClient.current?.commitPushToTalk()},
   cancel:()=>{void voiceClient.current?.cancelPushToTalk()},
   setReplyMode:mode=>{
    if(mode!=='silent'&&mode!=='spoken')return false;
    const client=voiceClient.current;
    if(!client?.call||client.call.closing||client.call.closed)return false;
    void client.setReplyMode(mode);
    return true;
   },
   toggleMute:()=>{
    const client=voiceClient.current;
    if(!client?.call||client.call.closing||client.call.closed)return false;
    if((client.call.micMode||client.state?.micMode||'open_mic')!=='open_mic')return false;
    client.setMuted(!client.state?.muted);
    return true;
   },
   end:()=>{
    startGenRef.current++;
    if(startingCall.current){startingCall.current=false;setVoiceStarting(false);}
    if(voiceClient.current?.call)void voiceClient.current.end();
    return true;
   },
   start:(opts={})=>pttStartRef.current(opts),
   state:()=>({status:voiceClient.current?.state?.status||'idle',starting:Boolean(startingCall.current),micMode:voiceClient.current?.state?.micMode||'open_mic',replyMode:voiceClient.current?.state?.replyMode||'spoken',muted:Boolean(voiceClient.current?.state?.muted),pttTalking:Boolean(voiceClient.current?.state?.pttTalking)}),
  };
  visualClient.current=new VoiceVisualClient({request,onState:setVisual,getVoice:()=>({...voiceClient.current?.state,sessionId:latest.current?.voice?.sessionId})});
  computerClient.current=new ComputerVisualClient({request,onState:setComputerVisual,getSession:()=>latest.current?.selectedSessionId});
  return()=>{if(window.__amplifierVoicePTT===ptt)delete window.__amplifierVoicePTT;computerClient.current?.dispose();visualClient.current?.dispose();voiceClient.current?.dispose()};
 },[]);
 useEffect(()=>{computerClient.current?.sync(null,connected,state?.computerVisual)},[connected,state?.computerVisual,state?.selectedSessionId]);
 useEffect(()=>{visualClient.current?.sync(voice,connected,state?.voice?.visual)},[voice,connected,state?.voice?.visual]);
 useEffect(()=>{voiceClient.current?.sync(state?.voice,connected)},[state?.voice,connected,voice.id]);
 const modeChange=m=>act('view.update',{patch:{mode:m}});
 const openSettings=useCallback(()=>{panelFocus.current.capture(root.current,undefined,composerPanelFallback);setError('');return act('view.update',{patch:settingsOpenPatch(window.matchMedia('(max-width:959px)').matches)})},[act,composerPanelFallback]);
 const open=p=>{if(p==='new-session'){newChat();return;}if(p==='settings'){openSettings();return;}panelFocus.current.capture(root.current,undefined,composerPanelFallback);setError('');return act('view.update',{patch:{panel:p,toolbarMenuOpen:false}})};
 useEffect(()=>{
  const shortcut=event=>{
   if(event.key!==','||event.altKey||event.shiftKey||event.isComposing)return;
   const mac=/Mac|iPhone|iPad/.test(navigator.platform||'');
   if(!(mac?event.metaKey&&!event.ctrlKey:event.ctrlKey&&!event.metaKey))return;
   event.preventDefault();
   if(!latest.current)return;
   openSettings();
  };
  window.addEventListener('keydown',shortcut);
  return()=>window.removeEventListener('keydown',shortcut);
 },[openSettings]);
 const dismissPanel=()=>act('view.update',{patch:{panel:null}});
 const close=()=>settingsNavigation.current?settingsNavigation.current.close():dismissPanel();
 const settingsModal=panel==='settings'||panel==='appearance';
 useLayoutEffect(()=>{
  if(!settingsModal||!shell.ready)return;
  const overlay=root.current?.querySelector(':scope > .a-settings-overlay');
  if(overlay)return inertModalSiblings(overlay,'.a-settings-draft-overlay');
 },[settingsModal,shell.ready]);
 useEffect(()=>{
  if(!panel||!shell.ready)return;
  const dialog=root.current?.querySelector(settingsModal?'.a-settings-overlay > [role=dialog]':'.a-overlay [role=dialog]');
  if(!dialog)return;
  const selector='button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),a[href],summary,[tabindex="0"]';
  const controls=()=>[...dialog.querySelectorAll(selector+(settingsModal?',iframe,[contenteditable],[tabindex]':''))].filter(el=>{
   if(!el.getClientRects().length||el.closest('[inert]'))return false;
   if(settingsModal&&(el.matches(':disabled,[contenteditable="false"]:not([tabindex])')||el.hasAttribute('tabindex')&&el.tabIndex<0||getComputedStyle(el).visibility!=='visible'))return false;
   if(settingsModal||panel==='chat-share'){
    // Chromium still reports rects for content in closed disclosures, even
    // though only the first summary participates in native tab order.
    for(let parent=el.parentElement;parent&&parent!==dialog;parent=parent.parentElement){
     if(parent.matches('details:not([open])')&&!parent.querySelector(':scope > summary')?.contains(el))return false;
    }
   }
   return true;
  });
  if(!dialog.contains(document.activeElement)||!document.activeElement?.getClientRects().length)controls()[0]?.focus();
  const handler=e=>{
   if(e.defaultPrevented||!dialog.isConnected||modalInput.current.panel!==panel||modalInput.current.scope!==modalScope)return;
   // Native modality owns keyboard input even when Tab visits browser chrome
   // and activeElement is temporarily outside the top-layer dialog.
   if(document.querySelector('dialog:modal'))return;
   const modal=document.activeElement?.closest('dialog[open],[aria-modal="true"]');
   if(modal&&modal!==dialog)return;
   if(e.key==='Escape'){
    if(panel==='delete-session'&&deleteBusyRef.current)return;
    if(settingsNavigation.current)settingsNavigation.current.close();else modalInput.current.act('view.update',{patch:{panel:null}});
   }
   if(e.key==='Tab'){
    const items=controls(),first=items[0],last=items.at(-1),focused=document.activeElement;
    if(!first){e.preventDefault();return}
    // Browsers can focus scrollable content without an explicit tab stop.
    // Let that inside focus continue natively instead of restarting the loop.
    if(!dialog.contains(focused)||!focused?.getClientRects().length||focused.closest('[inert]')){e.preventDefault();(e.shiftKey?last:first).focus();return}
    // Back focuses the compact Settings index heading for orientation. Unlike
    // a subpage heading, it has no Back button before it, so it can be the reverse edge.
    const indexHeadingAtStart=e.shiftKey&&(panel==='settings'||panel==='appearance')&&
     focused.matches('.a-settings-experience[data-settings-index="true"] > .a-settings-mobile-head > h3')&&
     (focused.compareDocumentPosition(first)&Node.DOCUMENT_POSITION_FOLLOWING);
    if(e.shiftKey&&(focused===first||indexHeadingAtStart)){e.preventDefault();last.focus()}
    else if(!e.shiftKey&&focused===last){e.preventDefault();first.focus()}
   }
  };
  window.addEventListener('keydown',handler);
  return()=>window.removeEventListener('keydown',handler);
 },[panel,modalScope,shell.ready,settingsModal]);
 function preserveOtherDraft(sessionId){
  const payload=stagedDraftPayload.current;
  if(!stagedDraft.current||payload?.sessionId===sessionId)return;
  // A new chat's edit/send must not cancel the previous chat's unsaved debounce.
  // Queue its explicitly bound save without blocking independent navigation.
  clearTimeout(draftTimer.current);saveDraft(payload,stagedDraft.current).catch(e=>reportError(e));
  stagedDraft.current=null;
 }
 function saveDraft(payload,token){
  if(draftSaves.current.has(payload))return draftSaves.current.get(payload);
  const save=(async()=>{
  // Autosave may become ready before the first conversation has an ID. Keep its
  // original optimistic position, then save against the conversation it created.
  if(payload.sessionId===null&&creatingSession.current){
   const owner=creatingSession.current,current=await owner.promise;
   owner.assertSource();
   payload.sessionId=current.id;pendingView.current.bindDraft(token,current.id);draftJournal.bind(draftJournalEntries.current.get(payload),current.id);
  }
  try{const result=await dispatch('view.update',payload,{pendingViewToken:token});if(draftJournal.acknowledge(draftJournalEntries.current.get(payload)))setDraftStorageError(false);return result}
  catch(error){
   // A failed autosave must leave the current unsent text available for retry.
   if(stagedDraft.current===token){stagedDraft.current=pendingView.current.add(payload.patch,payload.sessionId);if(latest.current)setState(pendingView.current.apply(latest.current))}
   throw error;
  }
  finally{if(stagedDraft.current===token)stagedDraft.current=null}
  })();
  draftSaves.current.set(payload,save);save.catch(()=>draftSaves.current.delete(payload));return save;
 }
 function editDraft(value,documentValue){
  suggestionFence.current?.suspend();
  if(referenceDraftLock.current||latest.current?.draftNavigationPending)return;
  if(documentValue===undefined&&value&&quoteApi.current?.document()){
   if(value.startsWith(lastDraft.current)){try{quoteApi.current.append(value.slice(lastDraft.current.length));}catch(error){reportError(error)}return;}
   setError('Quoted content was kept. Edit its commentary in the composer.');return;
  }
  documentValue??=null;
  if(value!==lastDraft.current){sideDraftRevision.current++;sideChat.clearNotice(latest.current?.selectedSessionId,'draft')}
  const sessionId=latest.current?.selectedSessionId??null;preserveOtherDraft(sessionId);setDraft(value);lastDraft.current=value;pendingView.current.settle(stagedDraft.current);const patch={draft:value,draftDocument:documentValue},token=pendingView.current.add(patch,sessionId),payload={patch,sessionId};const journalEntry=draftJournal.stage(sessionId,value,documentValue);draftJournalEntries.current.set(payload,journalEntry);setDraftStorageError(!journalEntry.persisted);stagedDraft.current=token;stagedDraftPayload.current=payload;if(latest.current)setState(pendingView.current.apply(latest.current));clearTimeout(draftTimer.current);draftTimer.current=setTimeout(()=>{saveDraft(payload,token).catch(e=>reportError(e))},220)
 }
 async function newChat(workspace,event){
  const click=event?.nativeEvent;
  // Native keyboard/AT activation has no pointer click count or pointer type.
  // Carry this local presentation intent, never the event, across the receipt.
  const draftFocus=click?.isTrusted&&click.detail===0&&!click.pointerType?{
   interaction:focusInteraction.current,authentication:authenticationBoundary().generation,
   draftTarget:automaticReturnMode(window)==='desktop-send'&&!focusInteraction.current.touch?'editor':'heading',
  }:null;
  preserveOtherDraft(null);stickToBottom.current=true;
  await act('session.draft',workspace&&typeof workspace==='object'?workspace:workspace?{workspace}:{},{draftFocus});
 }
 function creationSetup(){return {...newChatSetup(pendingView.current.apply(latest.current)),expectedDraftId:latest.current?.attachmentDraftId}}
 async function ensureSession(creation){
  const current=!creation&&latest.current?.sessions?.find(row=>row.id===latest.current?.selectedSessionId);
  if(current)return current;
  const source=()=>JSON.stringify([deliveryScope(latest.current,null),latest.current?.client?.hostInstanceId,deliveryAuthentication.current]);
  const binding=source(),assertSource=()=>{if(source()!==binding)throw Error('The delivery target changed. The original submission remains saved.')};
  if(creatingSession.current&&creatingSession.current.binding!==binding)throw Error('A conversation creation from another source is still settling. Nothing was sent again.');
  if(!creatingSession.current){
   const owner={binding,promise:null,assertSource};
   owner.promise=dispatch('session.create',{...(creation?.setup||creationSetup()),fromDraft:true},{id:creation?.id}).catch(error=>{
    assertSource();const created=creation?.id&&latest.current?.sessions?.find(row=>row.creationCommandId===creation.id);
    if(created)return {sessionId:created.id};throw error;
   }).then(result=>{
    assertSource();
    const id=result.sessionId||result.state?.selectedSessionId,created=latest.current?.sessions?.find(row=>row.id===id),payload=stagedDraftPayload.current;
    if(!created)throw Error('The new conversation is not confirmed in this source. The original submission remains saved.');
    if(stagedDraft.current&&payload?.sessionId===null){payload.sessionId=created.id;pendingView.current.bindDraft(stagedDraft.current,created.id);draftJournal.bind(draftJournalEntries.current.get(payload),created.id);clearTimeout(draftTimer.current);saveDraft(payload,stagedDraft.current).catch(e=>reportError(e));if(latest.current)setState(pendingView.current.apply(latest.current))}
    return created;
   }).finally(()=>{if(creatingSession.current===owner)creatingSession.current=null});
   creatingSession.current=owner;
  }
  return creatingSession.current.promise;
 }
 function addFiles(files){
  if(!files?.length||executionUnavailable||historyPending)return;
  suggestionFence.current?.suspend();
  const selected=Array.from(files);
  if(externalConversation){
   const unsupported=externalAttachmentError(session,recipientAgentId,selected,{external:true,shared:sharedConversation});
   if(unsupported){setError(unsupported);return;}
  }
  const target=latest.current?.selectedSessionId??null,expectedDraftId=target===null?latest.current?.attachmentDraftId:undefined;
  const admittedClient=latest.current?.client?.id,admittedHost=latest.current?.client?.hostInstanceId;
  if(target===null&&!expectedDraftId){setError('The new-chat draft is not ready. Try attaching again after it loads.');return;}
  uploadCount.current++;setUploading(true);setError('');
  const run=async()=>{let index=0;try{
   for(;index<selected.length;index++){
    const file=selected[index],base64=await readAttachment(file);
    if(admittedClient!==latest.current?.client?.id||admittedHost!==latest.current?.client?.hostInstanceId)throw Error('The connection changed before this file was uploaded. Choose the remaining files again in the intended chat.');
    await dispatch('attachment.add',{sessionId:target,...(expectedDraftId?{expectedDraftId}:{}),name:file.name,base64,...(file.attachmentSource?{source:file.attachmentSource}:{})});
   }
  }catch(error){
   // Keep uncertain transport outcomes in the existing recovery flow. For a
   // known file failure, explain which selection stopped this upload batch.
   if(transportFailure(error))reportError(error);
   else{const remaining=selected.length-index-1;setError(`${selected[index].name}: ${actionErrorMessage(error)}${remaining?` ${remaining} remaining file${remaining===1?' was':'s were'} not uploaded.`:''}`)}
  }finally{uploadCount.current--;setUploading(uploadCount.current>0)}};
  uploadQueue.current=uploadQueue.current.then(run,run);
 }
 const chatDrop=useChatFileDrop({ownerKey:JSON.stringify([session?.id??null,state?.attachmentDraftId,state?.selectedWorkspaceId]),enabled:!!state&&workSurface(state)==='chat'&&!executionUnavailable&&!historyPending&&!referencingDraft,onFiles:addFiles,onError:setError});
 async function deliver(entry,resume){
  if(deliveries.current.has(entry.id))return;
  const previouslyUncertain=entry.status==='unknown';
  deliveries.current.add(entry.id);outbox.update(entry.id,{status:'sending',error:''});
  try{
   if(!entry.sessionId){const current=await ensureSession(entry.creation);if(!outboxMatches(entry,deliveryScope(latest.current,null)))throw Object.assign(Error('The delivery target changed. The original submission remains saved.'),{accepted:false,beforePost:true});entry=outbox.update(entry.id,{sessionId:current.id,scope:deliveryScope(latest.current,current),...(entry.expectedSource===null?{expectedSource:nativeDeliverySource(current)}:{}),...(entry.expectedConfigurationRevision===null?{expectedConfigurationRevision:current.nextMessageRevision??0}:{})});}
   if(!deliveryTargetMatches(latest.current,{scope:entry.scope},entry.sessionId))throw Object.assign(Error('The original message belongs to a different source. Nothing was sent again.'),{accepted:false,beforePost:true});
   if(resume){
    try{
     await resumeForMessage(dispatch,resume,entry.id,()=>resume.sessionId===entry.sessionId&&latest.current?.selectedSessionId===resume.sessionId&&deliveryTargetMatches(latest.current,resume,entry.sessionId)&&
      latest.current.sessions.some(row=>row.id===resume.sessionId&&(row.interruptionRevision??0)===resume.interruption));
    }catch(error){refreshPausedChat();outbox.update(entry.id,{status:'failed',errorCode:'resume_failed',error:actionErrorMessage(error)});return}
   }
   const result=await dispatch('conversation.send',{sessionId:entry.sessionId,text:entry.text,...(entry.deliveryMode?{deliveryMode:entry.deliveryMode}:{}),...(entry.recipientAgentId?{recipientAgentId:entry.recipientAgentId}:{}),...(entry.expectedSource?{expectedSource:entry.expectedSource}:{}),...(entry.document?{document:entry.document}:{}),...(Number.isInteger(entry.expectedConfigurationRevision)?{expectedConfigurationRevision:entry.expectedConfigurationRevision}:{}),...(Number.isInteger(entry.expectedInterruptionRevision)?{expectedInterruptionRevision:entry.expectedInterruptionRevision}:{}),...(entry.recoveryAllowance?{recoveryAllowance:entry.recoveryAllowance}:{}),...(entry.replyTo?.id?{replyId:entry.replyTo.id}:{}),attachmentIds:entry.attachmentIds,via:entry.via,preserveDraft:true},{id:entry.commandId,feedback:false,outboxScope:entry.scope,preservePayload:true});
   if(!deliveryTargetMatches(latest.current,{scope:entry.scope},entry.sessionId)){outbox.update(entry.id,{status:'unknown',error:'The source changed before acknowledgement. The original submission remains saved.'});return;}
   outbox.update(entry.id,['sending','unknown'].includes(result.delivery)?{status:'unknown',error:'Delivery has not been confirmed. Checking again will not run it twice.'}:null);
  }catch(error){
   if(error.code==='assignment_stopped')refreshPausedChat();
   const received=deliveryTargetMatches(latest.current,{scope:entry.scope},entry.sessionId)&&latest.current?.sessions?.find(row=>row.id===entry.sessionId)?.messages?.some(row=>row.inputId===entry.commandId&&['accepted','queued_for_update','held'].includes(row.delivery?.status));
   if(received&&error.code!=='session_busy')outbox.update(entry.id,null);
   else outbox.update(entry.id,{status:!previouslyUncertain&&!error.unconfirmed&&(error.beforePost||error.receipt?.delivery==='failed'||error.accepted===false)?'failed':'unknown',errorCode:error.code,error:actionErrorMessage(error)});
  }finally{deliveries.current.delete(entry.id)}
 }
 function discardMessage(message){
  const entry=outbox.current.current.find(row=>row.id===message.localDelivery?.id);
  if(!entry||!['failed','unknown'].includes(entry.status)||deliveries.current.has(entry.id))return;
  const owner=latest.current?.sessions?.find(row=>row.id===entry.sessionId),saved=owner?.messages?.find(row=>row.inputId===entry.commandId);
  if(!deliveryTargetMatches(latest.current,{scope:entry.scope},entry.sessionId)||['sending','queued','queued_for_update'].includes(saved?.delivery?.status)||
   ['working','starting','running','stopping'].includes(owner?.status)&&owner?.execution?.currentTurnId===entry.commandId)return;
  outbox.update(entry.id,{closed:true});
 }
 async function retryMessage(message,text,resume){
  const previous=outbox.current.current.find(row=>row.id===(message.localDelivery?.id||message.id));if(!previous||previous.closed||previous.status==='sending'||!deliveryTargetMatches(latest.current,{scope:previous.scope},previous.sessionId))return;
  if(previous.recoveryAllowance){setError('Check delivery for this message. To try again, review preparation and send a fresh message.');return;}
  if(previous.document&&text!==undefined){setError('Retry this quoted message unchanged, or discard it and compose a correction.');return;}
  if(previous.status==='unknown'&&text!==undefined)return;
  if(previous.status==='unknown'&&(previous.expectedGenerationId!==undefined||previous.allowNextTurn!==undefined)){setError('This earlier submission is still uncertain and cannot be sent again here. Use Check delivery for its original receipt. The saved message was kept.');return;}
  const creation=previous.status==='failed'&&!previous.sessionId?{id:crypto.randomUUID(),setup:draftExternalAgentIds(previous.creation?.setup).length?previous.creation.setup:creationSetup()}:previous.creation;
  const currentSession=latest.current?.sessions?.find(row=>row.id===previous.sessionId);
  if(previous.status==='failed'&&previous.sessionId&&!currentSession){setError('Open the original chat before retrying this unsent message. Its saved submission was kept.');return;}
  const next=outbox.update(previous.id,{creation,...(previous.status==='failed'?{commandId:crypto.randomUUID(),...freshRetrySource(currentSession,creation),expectedGenerationId:undefined,allowNextTurn:undefined,expectedConfigurationRevision:currentSession?currentSession.nextMessageRevision??0:null,expectedInterruptionRevision:currentSession?.interruptionRevision??0,...(text!==undefined?{text}:{})}:{}),error:''});
  if(text!==undefined)act('view.update',{patch:{messageEdit:null}});
  await deliver(next,resume);
 }
 async function send(e,deliveryMode='now'){
  dictationControl.current?.cancel();
  e?.preventDefault();if(referenceDraftLock.current||uploadCount.current||busy||newChatPending||historyPending||executionUnavailable)return;
  const flushed=composerControl.current?.flush?.({commitComposition:true});
  const currentDraft=flushed&&typeof flushed.text==='string'?flushed.text:draft;
  if(!currentDraft.trim()&&!availableAttachments.length)return;
  preserveOtherDraft(session?.id??null);
  const submittedText=currentDraft,editorDocument=flushed?.document??quoteApi.current?.document(),id=crypto.randomUUID(),attachments=availableAttachments;
  const submittedDocument=editorDocument?.segments.some(part=>part.type==='quote')?editorDocument:null;
  if(externalConversation&&!session&&!creationSetup().workspace){setError('Choose an existing workspace before starting a chat with an external agent.');return;}
  const queueError=afterTurnMessageError(deliveryMode,session,sharedConversation,granted);
  if(queueError){setError(queueError);return;}
  const setup=!session?creationSetup():null;
  const recipient=externalConversation&&!sharedConversation?(session?recipientAgentId:draftExternalAgentIds(setup)[0]):null;
  if(session?.externalAgent&&!sharedConversation&&!externalParticipants(session).some(agent=>agent.id===recipient)){setError('Choose an agent in this conversation before sending.');return;}
  const externalError=externalMessageError({external:externalConversation,shared:sharedConversation,session,recipientAgentId:recipient,attachments,quoted:!!(submittedDocument||state.view?.messageReply)});
  if(externalError){setError(externalError);return;}
  if(!submittedText.trim()&&!attachments.length)return;
  if(granted&&(!submittedText.trim()||responseActive||callActive)){setError('Send a new text message after current work finishes to use the preparation allowance.');return;}
  if(detail.focused)detail.latest(false);
  chatScroll.current?.submitted(id);setError('');setQuoteNotice(notice=>quoteNoticeAfterSend(notice,session?.id));editDraft('');clearTimeout(draftTimer.current);
  const blankToken=stagedDraft.current;
  let entry=outbox.update(id,{commandId:id,sessionId:session?.id??null,scope:deliveryScope(latest.current,session),...(!externalConversation?{expectedSource:nativeDeliverySource(session)}:{}),...(granted?{recoveryAllowance:{offerId:granted.offerId,additionalCalls:granted.additionalCalls}}:{}),expectedInterruptionRevision:granted?.expectedInterruptionRevision??session?.interruptionRevision??0,expectedConfigurationRevision:session?session.nextMessageRevision??0:null,...(!session?{creation:{id:crypto.randomUUID(),setup}}:{}),...(recipient?{recipientAgentId:recipient,recipientAgentLabel:externalAgentLabel(session,recipient)}:{}),text:submittedText,...(!externalConversation||deliveryMode==='after_turn'?{deliveryMode}:{}),...(submittedDocument?{document:submittedDocument,replyTo:{version:2,segments:submittedDocument.segments}}:state.view?.messageReply?{replyTo:state.view.messageReply}:{}),via:!granted&&mode==='text'?'text':'chat',attachmentIds:attachments.map(file=>file.id),attachments,status:'sending',createdAt:Date.now()/1000});
  try{
   if(granted)setPreparation(null);
   const clearingDraft=saveDraft(stagedDraftPayload.current,blankToken);
   // The outbox already owns this exact submitted text. A slow/ lost draft
   // receipt must not prevent delivery to an existing chat. Draft saves keep
   // their own ordered queue; the send preserves any newer server draft.
   if(session)clearingDraft.catch(error=>reportError(error));
   else await clearingDraft;
   if(!outboxMatches(entry,deliveryScope(latest.current,session)))throw Error('The delivery target changed. The original submission remains saved.');
   const current=session||await ensureSession(entry.creation);if(!outboxMatches(entry,deliveryScope(latest.current,session)))throw Error('The delivery target changed. The original submission remains saved.');entry=outbox.update(id,{sessionId:current.id,scope:deliveryScope(latest.current,current),...(entry.expectedSource===null?{expectedSource:nativeDeliverySource(current)}:{}),...(entry.expectedConfigurationRevision===null?{expectedConfigurationRevision:current.nextMessageRevision??0}:{})});
   await deliver(entry,deliveryMode==='after_turn'?null:pausedChat);
  }catch(error){outbox.update(id,{status:error.receipt?.delivery==='failed'||error.status>=400&&error.status<500&&error.status!==408?'failed':'unknown',error:actionErrorMessage(error)});}
 }

 // Side Chat. Only plain draft text moves; quotes and attachments stay put.
 function mainDraftExtras(){
  const current=latest.current,owner=current?.sessions?.find(row=>row.id===current.selectedSessionId);
  const quoted=document=>document?.segments?.some(part=>part.type==='quote');
  const files=(owner?.draftAttachments||current?.draftAttachments||[]).filter(file=>!outbox.current.current.some(row=>row.sessionId===owner?.id&&row.attachmentIds.includes(file.id)));
  return !!(current?.view?.messageReply||quoted(current?.view?.draftDocument)||quoted(quoteApi.current?.document())||files.length||uploadCount.current||referenceDraftLock.current||current?.draftNavigationPending);
 }
 const readMainDraft=()=>({sessionId:latest.current?.selectedSessionId,text:lastDraft.current,revision:sideDraftRevision.current,epoch:sideEpoch,hasExtras:mainDraftExtras()});
 function clearMainDraft(){
  editDraft('');clearTimeout(draftTimer.current);
  if(stagedDraft.current)saveDraft(stagedDraftPayload.current,stagedDraft.current).catch(reportError);
 }
 // Opening starts no work. Only this explicit path asks for the side composer.
 async function openSideChat(from){
  const sessionId=latest.current?.selectedSessionId;if(!sessionId)return;
  sideChat.requestFocus(sessionId,from);
  const supersede=event=>{
   if(!event.target?.closest?.('.a-side-chat'))sideChat.cancelFocus();
   for(const name of ['pointerdown','keydown'])document.removeEventListener(name,supersede,true);
  };
  for(const name of ['pointerdown','keydown'])document.addEventListener(name,supersede,true);
  const current=pendingView.current.apply(latest.current);
  if(current.canvas?.kind===SIDE_CHAT_KIND&&current.canvas.open&&!current.view?.canvasDraft?.library&&!current.view?.canvasDraft?.usageView)return;
  const result=await act('canvas.show',{kind:SIDE_CHAT_KIND,sessionId});
  if(result?.accepted!==true){sideChat.cancelFocus();return}
  const canvasDraft=latest.current?.view?.canvasDraft;
  if(canvasDraft?.library&&latest.current?.selectedSessionId===sessionId)await act('view.update',{patch:{canvasDraft:{...canvasDraft,library:false,open:false,browser:false}}});
 }
 async function askOnSide(){
  const sessionId=latest.current?.selectedSessionId;if(!sessionId)return;
  dictationControl.current?.cancel();
  const flushed=composerControl.current?.flush?.({commitComposition:true});
  if(mainDraftExtras()||flushed?.document?.segments?.some(part=>part.type==='quote')){sideChat.announce(TEXT_ONLY);return}
  if(typeof flushed?.text==='string'&&flushed.text!==lastDraft.current)editDraft(flushed.text,flushed.document);
  const text=lastDraft.current;if(!text.trim())return;
  const asked=sideChat.ask({sessionId,text,source:'draft',revision:sideDraftRevision.current,epoch:sideEpoch});
  await Promise.all([openSideChat(document.querySelector('.a-send-timing>summary')),asked]);
 }
 const focusMainEnd=options=>composerControl.current?.focusEnd?.(options)||focusComposerEditor();
 const settledFrames=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
 // Close only what actually covers the chat; a side-by-side Canvas stays open.
 async function uncoverChat(){
  if(pendingView.current.apply(latest.current)?.view?.canvasFocused){await act('view.update',{patch:{canvasFocused:false}});await settledFrames()}
  if(chatCovered(document.querySelector('.a-side-chat')))await act('canvas.visibility',{open:false});
 }
 async function addSideAnswer(args){
  // A newer click or key press owns focus; the draft result is still announced.
  let moved=false;const mark=()=>{moved=true};
  const watch=method=>{for(const name of ['pointerdown','keydown'])document[method](name,mark,true)};
  watch('addEventListener');
  try{
   const result=await sideChat.addToDraft(args);
   if(!result.ok)return result;
   const here=()=>latest.current?.selectedSessionId===args.sessionId;
   if(!moved&&here())await uncoverChat();
   await settledFrames();
   if(!moved&&here())focusMainEnd({newLine:true});
   sideChat.announce('Added to main draft. Not sent.');
   return result;
  }finally{watch('removeEventListener')}
 }
 async function backToMain(){
  await uncoverChat();await settledFrames();
  if(isDesktopFocusPointer(window))focusMainEnd();
 }
 async function escapeSideChat(){
  const opener=sideChat.opener();
  await uncoverChat();await settledFrames();
  if(opener?.isConnected&&opener!==document.body&&opener.getClientRects().length&&!opener.closest('[inert],[hidden]'))opener.focus({preventScroll:true});
 }

 async function editQueuedMessage(item,expectedQueueRevision){
  const current=pendingView.current.apply(latest.current),sessionId=current?.selectedSessionId;
  const owner=current?.sessions?.find(row=>row.id===sessionId);
  if(!owner?.queuedMessages?.items?.some(row=>row.id===item.id))throw Error('The queue changed. Open the saved message again.');
  if(referenceDraftLock.current||uploadCount.current||current?.draftNavigationPending)throw Error('Finish the current draft action first. Your queued message is kept.');
  if(lastDraft.current||current?.view?.draftDocument||current?.view?.messageReply||(owner?.draftAttachments||current?.draftAttachments||[]).length)
   throw Object.assign(Error('Your composer already has a draft. Send or clear it before editing this queued message; both are kept.'),{code:'queue_draft_present'});
  referenceDraftLock.current=true;setReferencingDraft(true);clearTimeout(draftTimer.current);
  try{
   const token=stagedDraft.current,payload=stagedDraftPayload.current;
   if(token&&payload)await saveDraft(payload,token);
   if(latest.current?.selectedSessionId!==sessionId)throw Error('The conversation changed. Your queued message is kept.');
   const result=await dispatch('conversation.queue.edit',{sessionId,itemId:item.id,expectedQueueRevision},{feedback:false});
   // The service atomically restores the saved draft and attachment ownership.
   // Navigation or a lost acknowledgement must never lose the withdrawn item.
   if(result?.accepted===true&&latest.current?.selectedSessionId===sessionId)globalThis.requestAnimationFrame(()=>focusComposerEditor());
   return result;
  }finally{referenceDraftLock.current=false;setReferencingDraft(false)}
 }

 async function submitWorker(event){
  event.preventDefault();if(workerSubmission.current.busy||!workerDraft.trim())return;
  const revision=workerSubmission.current.revision,sessionId=latest.current?.selectedSessionId,instruction=workerDraft;
  workerSubmission.current.busy=true;setWorkerSending(true);setError('');
  try{
   await dispatch('worker.spawn',{sessionId,instruction});
   // An agent can replace this shared draft while the submission is pending.
   const currentDraft=pendingView.current.apply(latest.current)?.view?.workerDraft;
   if(workerSubmission.current.revision===revision&&latest.current?.selectedSessionId===sessionId&&currentDraft===instruction){
    setWorkerDraft('');
    await dispatch('view.update',{patch:{workerDraft:'',...(latest.current?.view?.panel==='worker'?{panel:null}:{})}});
   }
  }catch(error){reportError(error)}
  finally{workerSubmission.current.busy=false;setWorkerSending(false)}
 }
 async function startCall(options={}){dictationControl.current?.cancel();if((latest.current||state)?.voiceConfiguration?.available===false){await dispatch('view.update',{patch:{panel:'settings',settingsSection:'setup',settingsExpanded:['voice']}});return}if(startingCall.current)return;const gen=++startGenRef.current;startingCall.current=true;setVoiceStarting(true);setError('');try{await ensureSession();if(startGenRef.current!==gen)return;await dispatch('view.update',{patch:{mode:'call'}});if(startGenRef.current!==gen)return;const replyMode=options?.replyMode==='silent'||options?.replyMode==='spoken'?options.replyMode:undefined;if(startGenRef.current!==gen)return;await dispatch('call.start',replyMode?{replyMode}:{});if(startGenRef.current!==gen&&voiceClient.current?.call)void voiceClient.current.end()}catch(e){if(startGenRef.current===gen)reportError(e)}finally{if(startGenRef.current===gen){startingCall.current=false;setVoiceStarting(false)}}}
 const callActive=!['idle','ended','error'].includes(voice.status||'idle');
 const appearance=hasAppearanceIdentity(state?.appearance)&&state.appearance.availability!=='failed'?state.appearance:{};
 const composedAppearance=appearanceComposition(appearance);
 const activeCss=composedAppearance.css;
 const preview=!!appearance.preview;
 const presentation=composedAppearance.preferences;
 const requestedScheme=presentation.scheme||'system';
 const scheme=requestedScheme==='system'?'light dark':requestedScheme||'light';
 const themeScheme=useThemeScheme(requestedScheme);
 const activeThemeSurfaces=useThemeSurfaces({root,rootNode:overlayRoot,mode:themeScheme,css:activeCss,compositionId:composedAppearance.id});
 const accentTokens=useMemo(()=>presentation.accent?accentStyleTokens(presentation.accent,themeScheme,activeThemeSurfaces):{},[presentation.accent,themeScheme,activeThemeSurfaces]);
 const appearanceCacheLocal=appearance.local||{},appearanceCacheAck=appearancePreferenceClient.current?.getSnapshot().acknowledged;
 const appearanceCacheConfirmed=['ready','stored'].includes(appearancePreferenceStatus.status)&&appearance.availability==='connected'&&
  appearanceCacheLocal.reported===true&&!appearanceCacheLocal.error&&
  appearanceCacheAck?.namespace===appearance.namespace&&appearanceCacheAck?.generation===appearance.generation&&
  appearanceCacheAck?.revision===appearanceCacheLocal.revision&&appearanceCacheAck?.storageVersion===appearanceCacheLocal.storageVersion&&
  appearanceCacheAck?.activeScope===appearance.activeScope;
 useWindowChrome({root,rootNode:overlayRoot,shell,mode:themeScheme,compositionId:composedAppearance.id});
 useAppearanceCache({root,shell,namespace:appearance.namespace,scheme:requestedScheme,mode:themeScheme,preview,compositionId:composedAppearance.id,
  activeScope:appearance.activeScope,storageVersion:appearanceCacheLocal.storageVersion,confirmed:appearanceCacheConfirmed,
  invalidate:!!appearanceCacheLocal.error||!!state&&(!hasAppearanceIdentity(state.appearance)||state.appearance.availability==='failed'),rootNode:overlayRoot});
 const instanceAccent=useInstanceAccent({root,rootNode:overlayRoot,ready:shell.ready&&!!state&&hasAppearanceIdentity(state.appearance)&&state.appearance.availability!=='failed',namespace:hasAppearanceIdentity(state?.appearance)?state.appearance.namespace:undefined,confirmed:appearanceCacheConfirmed,preview:preview||!!shell.data?.preview,css:activeCss,scheme:themeScheme,accent:accentTokens['--a-accent']||presentation.accent,compositionId:composedAppearance.id});
 useLayoutEffect(()=>{updateInstanceHead(state?.instanceBranding,document,instanceAccent.committed)},[state?.instanceBranding?.name,state?.instanceBranding?.revision,state?.instanceBranding?.colorMode,state?.instanceBranding?.customIcon,instanceAccent.committed]);
 useLayoutEffect(()=>bindWindowControlsOverlay(overlayRoot),[overlayRoot]);
 useLayoutEffect(()=>bindMobileViewport(overlayRoot),[overlayRoot]);
 const newChatPending=!session&&outbox.entries.some(row=>!row.closed&&outboxMatches(row,outboxSource)&&row.sessionId===null&&['sending','unknown'].includes(row.status));
 const responseActive=working||retainedExecution(session)||(session?.workers||[]).some(worker=>['queued','starting','working','running','stopping'].includes(worker.status));
 const sendingHere=outbox.entries.some(row=>outboxMatches(row,outboxSource)&&row.sessionId===(session?.id??null)&&row.status==='sending');
 const primaryAction=composerPrimaryAction({draft,attachments:availableAttachments,uploading,working,responseActive,stopping:session?.status==='stopping',voiceStatus:voice.status,voiceStarting,voiceAvailable:!externalConversation,busy,newChatPending,sending:sendingHere,historyPending,executionUnavailable});
 const sendTouchState=useRef({canSubmit:false,submit:()=>{}});
 sendTouchState.current={canSubmit:primaryAction.action==='conversation.send'&&!primaryAction.disabled&&!referencingDraft,submit:()=>send()};
 const sendTouchSubmit=useRef(null);
 if(!sendTouchSubmit.current)sendTouchSubmit.current=createTouchSubmitController({canSubmit:()=>sendTouchState.current.canSubmit,onSubmit:()=>sendTouchState.current.submit()});
 useEffect(()=>()=>sendTouchSubmit.current?.dispose(),[]);
 pttStartRef.current=(opts={})=>{
  const current=latest.current||state;
  if(!current)return 'busy';
  if(current.voiceConfiguration?.available===false)return 'not_configured';
  if(draft.trim()||availableAttachments.length>0||uploading)return 'draft_present';
  const voiceStatus=voiceClient.current?.state?.status||voice.status||'idle';
  if(startingCall.current||voiceStarting||!['idle','ended','error'].includes(voiceStatus)||busy||responseActive||newChatPending||sendingHere||historyPending||executionUnavailable||externalConversation)return 'busy';
  void startCall(opts&&typeof opts==='object'?{replyMode:opts.replyMode}:{});
  return 'started';
 };
 const queueTimingDisabled=externalConversation
  ?busy||uploading||newChatPending||historyPending||executionUnavailable||referencingDraft||session?.status==='stopping'
  :primaryAction.disabled||referencingDraft;
 const resumeSend=pausedChat&&primaryAction.action==='conversation.send'&&!!(draft.trim()||availableAttachments.length);
 const appReload=useAppReload({client:streamClient,canvasWorkspace:state?.canvasWorkspace,blocked:callActive||voiceStarting?'Finish your voice call, then reload.':uploading||sendingHere||busy?'Wait for the current upload or send to finish.':'',
  restartBlocked:()=>hasUnsavedScheduleDrafts()?'unsaved-editor':['pending','opening'].includes(workspaceLinkCurrent.current?.status)?'local-effect':null,
  prepareRestart:async()=>{
   // Let already-admitted work settle, retaining each owner's unknown outcome.
   // Closing the native UI requires no new request or healthy connection.
   await Promise.allSettled([navigationQueue.current,commandQueue.current,capabilityCardQueue.current,sendQueue.current,uploadQueue.current]);
   if(!draftJournal.flush())throw Error('Your unsent text could not be kept in this window.');
  },prepare:async()=>{
  // Before a first state arrives there is no mounted editor to checkpoint.
  // The existing local draft journal remains intact across this recovery reload.
  if(!latest.current)return;
  await Promise.all([navigationQueue.current,commandQueue.current,capabilityCardQueue.current,sendQueue.current,uploadQueue.current]);
  await checkpointSurfaces(latest.current?.selectedSessionId);
  // Flush the composer before navigating away, including a just-typed debounce.
  clearTimeout(draftTimer.current);
  if(stagedDraft.current)await saveDraft(stagedDraftPayload.current,stagedDraft.current);
  const sessionId=latest.current?.selectedSessionId??null,value=lastDraft.current;
  await dispatch('view.update',{sessionId,patch:{draft:value}});
  if(value!==lastDraft.current||sessionId!==(latest.current?.selectedSessionId??null))throw Error('Your draft changed while saving. Select Reload now again when you’re ready.');
 }});
 const settingsState={...state,view:{...state?.view,settingsCanvas:canvasSettingsVisible}};
 const settingsAct=(name,args={},meta={})=>{
  if(name==='view.update'&&canvasSettingsVisible&&args.patch?.panel==='settings'){
   args={...args,patch:{...args.patch,panel:null,settingsCanvas:true}};
   if(meta.settingsNavigation)meta={...meta,settingsNavigation:{...meta.settingsNavigation,panel:null,settingsCanvas:true}};
  }
  return act(name,args,meta);
 };
 workspaceLinkAction.current=(target,meta)=>{
  if(target.kind==='chat')return dispatch('session.select',{id:target.id},meta);
  panelFocus.current.capture(root.current,undefined,composerPanelFallback);setError('');
  const patch=target.page==='settings'?settingsOpenPatch(window.matchMedia('(max-width:959px)').matches):settingsPatch(target.page);
  return settingsAct('view.update',{patch},{...meta,settingsNavigation:patch});
 };
 const suggestionOwner=suggestionScope(state);
 const helpersSupported=useMemo(()=>suggestionOwner&&suggestionOwner===hostCatalog?.scope?chatHelpersSupported(state,hostCatalog.rows):chatHelpersSupported(state),[hostCatalog,suggestionOwner,state]);
 const settingsSurface=<SettingsExperience chatHelpersSupported={helpersSupported} state={settingsState} session={settingsSession} act={settingsAct} dispatch={dispatch} setupRequest={setupRequest} onSetupError={reportError} open={open} close={()=>canvasSettingsVisible?act('canvas.tabClose',{id:state.canvas.id}):dismissPanel()} navigationRef={settingsNavigation} instanceAccent={instanceAccent.rendered} appearance={<><AppearanceSettings state={state} appearance={appearance} act={dispatch} editor={appearanceEditor} previewOwner={appearancePreviewOwner} preferenceStatus={appearancePreferenceStatus} themeSurfaces={activeThemeSurfaces} onPreferenceChange={updateAppearancePreference} onPreferenceSelect={selectAppearanceProfile}/><LayoutSettings/></>}/>;
 const browsing=workSurface(state)!=='chat';
 const beginAnswerFocus=(form,args,scope)=>{
  const pane=messagesPane.current,origin=document.activeElement,section=form?.closest('[data-part="questions"]');
  if(!section||!pane?.contains(section)||!form.contains(origin))return;
  // Record the forward order before React removes the active card. The request
  // settles independently of the stream and may outlive the submitting card.
  const following=[...pane.querySelectorAll('[data-part="questions"]')].filter(node=>
   section.compareDocumentPosition(node)&Node.DOCUMENT_POSITION_FOLLOWING);
  const intent={scope,revision:args.expectedRevision,origin,following,interaction:focusInteraction.current};
  answerFocus.current=intent;
  return accepted=>{
   if(answerFocus.current!==intent)return;
   if(!accepted){answerFocus.current=null;return}
   intent.accepted=true;commitAnswerFocus(revision=>revision+1);
  };
 };
 useLayoutEffect(()=>{
  const intent=answerFocus.current;if(!intent)return;
  const {scope,origin}=intent,client=state?.client,pane=messagesPane.current;
  const question=session?.questions?.find(q=>q.id===scope.questionId);
  if(intent.interaction!==focusInteraction.current||scope.sessionId!==session?.id||scope.sessionId!==latest.current?.selectedSessionId||
   scope.client!==client?.id||scope.host!==client.hostInstanceId||scope.historyScope!==client.historyScope||
   scope.authGeneration!==authenticationBoundary().generation||browsing||historyDisplayPending||settingsRoute||view.canvasFocused||
   !question||(question.contentRevision||1)!==scope.contentRevision||
   !document.hasFocus()||document.hidden||[...document.querySelectorAll('[role="dialog"],dialog[open]')].some(node=>node.getClientRects().length)){
   answerFocus.current=null;return;
  }
  if(question.status==='pending')return;
  if(question.status!=='answered'||question.answer?.questionRevision!==intent.revision||question.answer.provenance?.clientId!==scope.client||
   !['accepted','sending'].includes(question.delivery?.status)){answerFocus.current=null;return}
  if(!intent.accepted||question.delivery.status!=='accepted')return;
  answerFocus.current=null;
  // A disabled button may already have dropped focus to BODY. The unchanged
  // interaction above distinguishes that from the user moving elsewhere.
  if(origin.isConnected||document.activeElement!==document.body)return;
  const visible=node=>node?.getClientRects().length&&!node.closest('[hidden],[inert]')&&getComputedStyle(node).visibility==='visible';
  const next=intent.following.find(node=>pane?.contains(node)&&node.dataset.pending==='true'&&visible(node));
  if(next){next.focus();}
  else if(!composerFocusContext.current.defaultBlocked&&isDesktopFocusPointer(window)&&hasCollapsedSelection(document)&&isComposerEligible(composerRef.current,{visible:composerFocusContext.current.visible})){focusComposerEditor();}
  else if(visible(composerForm.current)){composerForm.current.focus();}
 });
 // Navigation/work-surface departure is handled by the suggestion owner so it
 // may retain READY privately. Actual history loading and safety blockers clear it.
 const suggestionBlocked=!!(!shell.ready||!hasAppearanceIdentity(state?.appearance)||state?.appearance?.availability==='failed'||busy||uploading||availableAttachments.length||referencingDraft||dictating||callActive||voiceStarting||conversationHistoryPending(session,false,messages)||executionUnavailable||detail.focused||!connected||
  suggestionOutboxPending(outbox.entries,outboxSource,session?.id));
 const draftSuggestionBlocked=!!(!shell.ready||!hasAppearanceIdentity(state?.appearance)||state?.appearance?.availability==='failed'||uploading||referencingDraft||dictating||callActive||voiceStarting||conversationHistoryPending(session,false,messages)||executionUnavailable||detail.focused||!connected||sendingHere);
 const suggestion=useTranscriptSuggestion({state:suggestionSettingsState(state,settingsRoute),supported:helpersSupported,act:dispatch,blocked:suggestionBlocked,draftBlocked:draftSuggestionBlocked,draft:activeDraft,hasInlineQuotes:hasInlineQuotes(state?.view?.draftDocument),connected,composing:suggestionComposing});
 suggestionFence.current=suggestion.owner;
 const composerPositionKey=state?.client?JSON.stringify([state.client.hostInstanceId,state.client.historyScope,session?.id??'new-chat']):null;
 const composerVisible=!!state&&shell.ready&&!browsing&&!panel&&!settingsRoute&&!creatingWorkspace&&transcriptVisible(state,{
  navigationNarrow,compactCanvas:narrow,
  canvasOverlay:messagesPane.current?.closest('.a-layout')?.dataset.canvasOverlay==='true',
  peerPreview:!!peerPreview.active,stepInspector:!!stepInspector.active,
 });
 const composerDefaultBlocked=!!(historyPending||executionUnavailable||referencingDraft||dictating||callActive||voiceStarting||detail.focused||referenceFocus||pendingReferenceFocus.current);
 composerFocusContext.current={
  visible:composerVisible,
  pasteDisabled:historyPending,
  defaultBlocked:composerDefaultBlocked,
 };
 useLayoutEffect(()=>{
  const editor=composerRef.current;
  const current=pendingView.current.apply(latest.current);
  const safe=!!state&&state.selectedSessionId===current?.selectedSessionId&&shell.ready&&connected&&!historyPending&&!executionUnavailable&&!referencingDraft&&!suggestionComposing&&!dictating&&!callActive&&!voiceStarting&&!detail.focused&&
   !document.hidden&&document.hasFocus()&&![...document.querySelectorAll('[role="dialog"],dialog[open]')].some(node=>node.getClientRects().length);
  const visible=node=>!!node?.isConnected&&!!node.getClientRects().length&&!node.closest('[hidden],[inert]')&&getComputedStyle(node).visibility==='visible';
  const editable=safe&&visible(editor)&&editor.isContentEditable&&editor.getAttribute('aria-readonly')!=='true'&&editor.getAttribute('aria-disabled')!=='true';
  const heading=root.current?.querySelector('[data-part="new-draft-heading"]');
  // The chosen chat's history is not on screen yet. Leave a navigation focus
  // intent unclaimed: the claim is made once, by the render that has the
  // history, and every guard is read then. A person who is waiting for the
  // chat they chose is still on that navigation, however long it takes.
  // Until then the intent ends as before: a newer pointer, key, input or
  // focus event replaces `focusInteraction`; a window blur or a hidden
  // document calls `cancelFocus`; another navigation calls `beginFocus`; a
  // changed host clears it in `remember`. A refused claim is not retried.
  if(historyPending)return;
  const target=conversationNavigation.current.claimFocus(current,{interaction:focusInteraction.current,editable,
   heading:safe&&visible(heading),authentication:authenticationBoundary().generation});
  if(target==='heading')heading.focus({preventScroll:true});
  else if(target)focusComposerEditor();
 });
 // A positive receipt can arrive before React commits the destination chat.
 useLayoutEffect(()=>{
  if(!referenceFocus)return;
  const {id,heading,revision,interaction}=referenceFocus;
  if(revision!==archiveRevision.current||interaction!==focusInteraction.current||id!==latest.current?.selectedSessionId){
   setReferenceFocus(null);return;
  }
  const pane=messagesPane.current;
  if(pane?.dataset.sessionId!==id)return;
  const target=heading?root.current?.querySelector('[data-part="session-heading"]'):pane;
  if(target?.dataset.sessionId!==id)return;
  if(!heading)target.tabIndex=-1;
  target.focus({preventScroll:true});
  setReferenceFocus(null);
 });
 useLayoutEffect(()=>{
  // Closing a narrow preview or step reveals the composer; its opener keeps priority.
  if(!composerVisible||composerDefaultBlocked||referenceFocus||pendingReferenceFocus.current||peerFocusPending(document))return;
  if(shouldDefaultFocusComposer({editor:composerRef.current,visible:composerVisible,tabWrapping:tabWrappingRef.current}))
   focusComposerEditor();
 },[composerVisible,composerDefaultBlocked,state?.selectedSessionId,browsing,focusComposerEditor]);
 const browse=(surface,id=null,{orient=false}={})=>{
  const result=act('view.update',{patch:{...browsePatch(surface,id),navExpanded:false}});
  if(orient){
   const intent={id,interaction:focusInteraction.current,source:state.client?.hostInstanceId,revision:archiveRevision.current};
   workspaceEntryFocus.current=intent;
   result.then(receipt=>{if(!receipt?.accepted&&workspaceEntryFocus.current===intent)workspaceEntryFocus.current=null});
  }
  return result;
 };
 const currentWorkspaceEntry=intent=>intent.revision===archiveRevision.current&&intent.interaction===focusInteraction.current&&
  intent.source===state.client?.hostInstanceId&&!state.view?.panel;
 useLayoutEffect(()=>{
  const intent=workspaceEntryFocus.current;
  if(!intent)return;
  const surface=workSurface(state),atEntry=surface==='workspace'&&state.view.workWorkspaceId===intent.id&&state.view.workWorkspaceTab==='chats';
  if(!currentWorkspaceEntry(intent)||!atEntry&&(intent.entered||surface!=='workspaces'))workspaceEntryFocus.current=null;
  else if(atEntry)intent.entered=true;
 });
 const focusWorkspaceHeading=(id,heading)=>{
  const intent=workspaceEntryFocus.current;
  if(!intent||!currentWorkspaceEntry(intent)||id!==intent.id||state.view.workWorkspaceTab!=='chats')return;
  // Consume once, without waiting on background requests or turning the heading
  // into a new Tab stop. A dialog/drawer or newer interaction owns its own focus.
  workspaceEntryFocus.current=null;
  if(document.hasFocus()&&heading?.getClientRects().length&&!heading.closest('[hidden],[inert]'))heading.focus();
 };
 const visitHistory=async key=>{
  const entry=destinationHistory.current.snapshot().entries.find(row=>row.key===key);
  if(!entry||destinationHistory.current.snapshot().pending)return;
  const [action,args]=destinationCommand(entry);
  try{await dispatch(action,args,{historyVisit:key})}catch(error){reportError(error)}
 };
 const visitRecent=async key=>{
  const entry=destinationHistory.current.snapshot().recent.find(row=>destinationKey(row)===key);
  if(!entry||destinationHistory.current.snapshot().pending)return;
  const [action,args]=destinationCommand(entry);
  try{await dispatch(action,args,{recentPlace:{entry,scope:serverState.current?.client?.historyScope}})}catch(error){reportError(error)}
 };
 if(!archiveAction.current)archiveAction.current=createArchiveAction({
  getState:()=>pendingView.current.apply(latest.current),getRevision:()=>archiveRevision.current,dispatch,
  onChange:setArchiveFeedback,
  navigate:async(patch,isCurrent,isActive)=>{
   if(!isCurrent()||settingsNavigation.current?.hasUnsaved())return {accepted:false};
   const revision=archiveRevision.current,id=latest.current?.selectedSessionId;
   // The browse itself paints an optimistic surface, so its queued guard uses
   // intent revision rather than comparing that surface with the old chat.
   const ownsNavigation=()=>isActive()&&archiveRevision.current===revision&&latest.current?.selectedSessionId===id;
   const result=await dispatch('view.update',{patch},{archiveIsCurrent:ownsNavigation});
   if(result.accepted&&ownsNavigation())requestAnimationFrame(()=>{
    if(!ownsNavigation())return;
    const heading=root.current?.querySelector('[data-part="work-browser"] h1');
    if(heading){heading.tabIndex=-1;heading.focus()}
   });
   return result;
  },
 });
 const archiveValue={...archiveFeedback,run:archiveAction.current.run,dismiss:archiveAction.current.dismiss,keep:archiveAction.current.keep,expire:archiveAction.current.expire};
 const stepInspection={selectedId:stepInspector.active?.id,open:inspectStep,update:stepInspector.update,close:stepInspector.close};
 const captureFocusInteraction=()=>{
  const interaction=focusInteraction.current,auth=authenticationBoundary().generation;
  return ()=>interaction===focusInteraction.current&&auth===authenticationBoundary().generation;
 };
 useEffect(()=>{
  if(panel!=='delete-session'){setDeleteTarget(null);setDeleteBusy(false);return}
  setDeleteTarget(prev=>prev||(session?{id:session.id,title:session.title,managed:session.location?.kind==='managed'}:null));
 },[panel]);
 const effectiveDeleteTarget=deleteTarget||(session?{id:session.id,title:session.title,managed:session.location?.kind==='managed'}:null);
 const closePanel=()=>{if(panel==='delete-session'&&deleteBusyRef.current)return;close()};
 const workNavigation={browse,focusWorkspaceHeading,captureFocusInteraction,create:()=>setCreatingWorkspace(true),deleteChat:chat=>{if(!chat?.id)return;const target={id:chat.id,title:chat.title,managed:!!chat.managed};setDeleteTarget(target);Promise.resolve(open('delete-session')).then(r=>{if(!r||r.accepted===false)setDeleteTarget(cur=>cur===target?null:cur)}).catch(()=>setDeleteTarget(cur=>cur===target?null:cur))},newChat,openRecordings,history:destinationTrail,visitHistory,visitRecent,
  sidebarView:view,updateSidebar:patch=>act('view.update',{patch}),peek:navigationPeek,
  home:(extra={})=>act('view.update',{patch:homePatch(presentation,extra,view)}),
  setPresentation:patch=>updatePresentation(patch).catch(reportError)};
 const previewVisible=!!peerPreview.active&&!browsing,inspectorVisible=!!stepInspector.active&&!browsing;
 const canvasState=projectDisposedOverview(settingsState,disposedOverviewScope,{browsing});
 // The action catalog is the only Side Chat signal: older hosts show nothing new.
 const sideChatAvailable=hostCatalog?sideChatSupported(hostCatalog.rows):null;
 const sideMain=sideChatEligible(selectedSession)?selectedSession:null,sideOffered=sideChatAvailable===true&&!!sideMain;
 const sideCanvas=canvasState.canvas?.kind===SIDE_CHAT_KIND;
 const sideChatShown=!!(sideCanvas&&canvasState.canvas.open&&!browsing&&!previewVisible&&!inspectorVisible&&!canvasSettingsVisible&&!view.canvasDraft?.library&&!view.canvasDraft?.usageView);
 sideChat.bind({dispatch,readDraft:readMainDraft,clearDraft:clearMainDraft});
 sideChat.setScope(state?.client?.historyScope);
 sideEntryAsk.current=(sessionId,passage)=>{
  if(latest.current?.selectedSessionId!==sessionId)return;
  sideChat.attachPassage(sessionId,passage);void openSideChat(document.activeElement);
 };
 const sideEntryId=sideOffered?sideMain.id:null;
 const sideEntry=useMemo(()=>sideEntryId?{sessionId:sideEntryId,ask:passage=>sideEntryAsk.current(sideEntryId,passage)}:null,[sideEntryId]);
 const sideBlocked=availableAttachments.length||uploading||state?.view?.messageReply||state?.view?.draftDocument?.segments?.some(part=>part.type==='quote')?TEXT_ONLY
  :historyPending||executionUnavailable||referencingDraft?'Wait until this chat is ready.':!activeDraft?.trim()?'Write your question in the message box first.':'';
 const sideAsk=sideOffered?({close})=><SideAskRow controller={sideChat} state={state} sessionId={sideMain.id} blocked={sideBlocked} onAsk={()=>{close();void askOnSide()}}/>:null;
 const sideChatCanvas=sideOffered||sideCanvas?{
  open:sideOffered?from=>void openSideChat(from):null,
  menu:sideOffered?close=><SideChatMenu controller={sideChat} state={state} sessionId={sideMain.id} close={close}/>:null,
  surface:sideMain?<><SideChatAnnouncer controller={sideChat} active={sideChatShown}/><SideChatPanel key={sideMain.id} controller={sideChat} state={canvasState} act={act} session={sideMain} available={sideChatAvailable} onAddToDraft={addSideAnswer} onBackToMain={backToMain} onEscape={escapeSideChat}/></>
   :<p className="a-caption">Side Chat is not available for this chat.</p>,
 }:null;
 const toggleCanvas=()=>{
  const current=pendingView.current.apply(latest.current);
  if(!current?.selectedSessionId)return;
  if(disposedOverviewActive){
   clearDisposedOverview();
   if(current.view?.canvasFocused)act('view.update',{patch:{canvasFocused:false}});
   return;
  }
  if(!current.canvas?.open&&hasDisposedPrimaryInline(current)){
   openDisposedOverview({sessionId:current.selectedSessionId,canvasId:current.canvas?.id??null});
   return;
  }
  act('canvas.visibility',{open:!current.canvas?.open});
 };
 const layoutState=browsing?{...settingsState,canvas:{...state?.canvas,open:false}}:previewVisible||inspectorVisible?{...settingsState,peerPreview:previewVisible,stepInspector:inspectorVisible,canvas:{...state?.canvas,open:true}}:canvasState;
 const captureRetryFocus=trigger=>{
  const current=captureFocusInteraction(),id=session?.id,doc=trigger?.ownerDocument;
  const keyboard=doc?.activeElement===trigger&&trigger.matches(':focus-visible');
  return ()=>requestAnimationFrame(()=>{
   if(!keyboard||!current()||latest.current?.selectedSessionId!==id||!doc.hasFocus()||
    (doc.activeElement!==doc.body&&doc.activeElement!==trigger))return;
   focusComposerEditor();
  });
 };
 // Show the latest page or open the source group so a decision card can mount.
 const showDecision=async needsInput=>{
  if(detail.focused)detail.latest();
  else if(needsInput.messageId)await ensureMessageVisible(needsInput.messageId);
  else chatScroll.current?.reveal();
 };
 const renderMessage=(row,options={})=><MessageEntry key={row.id} message={row.message} latestHuman={row.message.id===latestHumanId} quietReply={quietIds.has(row.message.id)} onShowDecision={showDecision} session={session||{id:null}} state={state} connected={connected} statusCurrent={!detail.focused} act={act} stamp={nowLabel} working={working} forkTurn={turnEnds.get(row.id)} newest={newest.has(row.id)} pausedChat={pausedChat} retry={retryMessage} discard={discardMessage} dispatch={dispatch} captureRetryFocus={captureRetryFocus} {...options}/>;
 const renderRow=row=>row.kind==='activity'?<ActivityGroup key={row.id} row={row} turns={groupedTurns} state={state} act={act} renderRow={renderRow}/>:row.kind==='model-change'?<ModelChange key={row.id} change={row.change}/>:row.kind==='artifacts'?<ArtifactLinks key={row.id} state={state} message={row.message} act={act} dispatch={dispatch}/>:row.kind==='work'?<ConversationWork key={row.id} row={row} data={execution} state={state} act={act} dispatch={dispatch} session={session} working={working} renderMessage={renderMessage}/>:row.kind==='peers'?<PeerRun key={row.id} row={row} session={session} state={state} renderMessage={renderMessage}/>:renderMessage(row);
 const failureRow=historyDisplayPending?null:noticeRowId(conversationRows,session?.failure,execution.turns);
 const contextRow=historyDisplayPending?null:noticeRowId(conversationRows,selectedSession?.contextDegradation,execution.turns);
 const planRow=historyDisplayPending?null:noticeRowId(conversationRows,selectedSession?.execution?.plan,execution.turns);
 const liveSession=state?.sessions?.find(row=>row.id===session?.id)||session;
 const liveRow=historyDisplayPending?null:noticeRowId(conversationRows,liveSession?.activity||{turnId:liveSession?.execution?.currentTurnId},execution.turns);
 const noticeRows=historyDisplayPending?[]:conversationRows;
 const decisionScope=JSON.stringify([state?.client?.hostInstanceId,state?.client?.id,session?.id]);
 if(decisionPlacements.current.scope!==decisionScope)decisionPlacements.current={scope:decisionScope,rows:new Map()};
 const decisionAnchor=(kind,row)=>stableNoticeAnchor(decisionPlacements.current.rows,JSON.stringify([kind,row.id,kind==='question'?row.contentRevision:kind==='secret'?row.id:row.requestHash]),noticeRowId(noticeRows,row,execution.turns));
 const permissions=approvalGroups(session);
 const notice=(id,after,content)=>({kind:'notice',id:'notice:'+id,after,content});
 const timelineEntries=interleaveNotices([
  ...noticeRows,
  ...(!historyDisplayPending&&!voiceStream?[notice('streaming',null,<StreamingMessage session={session} state={state}/>)]:[]),
 ],[
  notice('live',liveRow,<LiveActivity session={liveSession}/>),
  notice('plan',planRow,!historyDisplayPending&&presentation.planPlacement!=='overview'&&<ChatPlan session={selectedSession} state={state} act={act} placement="inline"/>),
  ...[...permissions.pending,...permissions.retired].map(approval=>notice(`approval:${session.id}:${approval.id}`,decisionAnchor('approval',approval),<ApprovalPanel session={{...session,approvals:[approval]}} act={act} dispatch={dispatch} canvasDraft={state.view?.canvasDraft} freshnessKey={`${connected}:${session?.interruptionRevision}:${session?.executionRevision}`} onOpenAccess={!browsing&&!externalConversation?()=>open('chat-write-files'):undefined}/>)),
  notice('permission-history',null,permissions.history.length>0&&<ApprovalPanel key={session?.id} session={{...session,approvals:permissions.history}} act={act} dispatch={dispatch} canvasDraft={state.view?.canvasDraft}/>),
  ...(!historyDisplayPending?session?.questions||[]:[]).map(question=>notice(`question:${session.id}:${question.id}`,decisionAnchor('question',question),<Questions session={{...session,questions:[question]}} state={state} dispatch={dispatch} reviewState={questionReviewState} onAnswerStart={beginAnswerFocus}/>)),
  ...(!historyDisplayPending?session?.secretRequests||[]:[]).map(secretReq=>notice(`secret:${session.id}:${secretReq.id}`,decisionAnchor('secret',secretReq),<PrivateSecrets sessionId={session.id} requests={[secretReq]}/>)),
  notice('tool-input',liveRow,!browsing&&!historyDisplayPending&&session&&<McpOperations key={`${state.client?.hostInstanceId}:${state.client?.historyScope}:${session.id}`} operations={state.smartTools?.operations||[]} servers={state.smartTools?.servers||[]} sessionId={session.id} act={dispatch}/>),
  notice('tool-events',liveRow,!browsing&&!historyDisplayPending&&session&&<McpSubscriptions key={`${state.client?.hostInstanceId}:${state.client?.historyScope}:${session.id}`} subscriptions={state.smartTools?.subscriptions} operations={state.smartTools?.operations} sessionId={session.id} act={dispatch}/>),
  notice('failure',failureRow,!browsing&&<ConversationError state={state} session={session} act={act} onWriteMessage={()=>focusComposerEditor()}/>),
  notice('context',contextRow,<ContextDegradationNotice session={browsing?null:selectedSession} dismissalState={contextDismissalState}/>),
 ]);
 if(!state||!shell.ready)return <AppReloadContext.Provider value={appReload}><WorkspaceEntry authenticationRequired={authenticationRequired} error={error||shell.error} retry={authenticationRequired?signIn:()=>{setBootAttempt(value=>value+1);shell.refresh()}}><AppReloadNotice/></WorkspaceEntry></AppReloadContext.Provider>;
 if(!hasAppearanceIdentity(state.appearance)||state.appearance.availability==='failed')return <div className="boot" role="alert"><h1>Appearance unavailable</h1><p>{state.appearance?.error||'Appearance preferences could not be loaded. Your saved data was not replaced.'}</p><button type="button" onClick={()=>setBootAttempt(value=>value+1)}>Retry connection</button></div>;
 return <SideChatEntry.Provider value={sideEntry}><SessionLinkContext.Provider value={{state,act,machine:sessionMachineName(state)}}><UpdateActionContext.Provider value={updateAction}><ComputersProvider state={state} session={session} act={dispatch} integrated={typeof window!=='undefined'&&!!nativeSettingsAdapter(window)} onShare={()=>computerClient.current.choose().catch(reportError)}><PeerPresentation.Provider value={peerPresentation}><ArchiveContext.Provider value={archiveValue}><WorkNavigationContext.Provider value={workNavigation}><ShellContext.Provider value={shell}><AppReloadContext.Provider value={appReload}><div id="amp-one" {...appAppearanceState(state,connected,streamClient!==null)} data-work-surface={workSurface(state)} ref={setRoot} data-appearance-composition={composedAppearance.id||undefined} data-layout={presentation.layout||'balanced'} data-interface-detail={presentation.interfaceDetail||'standard'} data-execution-detail={presentation.executionDetail||presentation.interfaceDetail||'standard'} data-density={presentation.density||'comfortable'} style={{colorScheme:scheme,...accentTokens}} data-theme-scheme={themeScheme} data-decorations={presentation.decorations===false?'off':'on'} data-part="app">
  {activeCss&&<style>{activeCss}</style>}<ButtonTooltips rootRef={root}/>
  <style>{responsiveNavigation}</style><style>{workShellCss}</style><style>{windowControlsOverlayCss}</style><style>{chatPresentationCss}</style><style>{mainRefreshCss}</style><style>{canvasExperienceCss}</style><style>{compactComposerCss}</style>
  <div className="a-window-chrome-blend" aria-hidden="true"/>

  <WorkHeader state={canvasState} session={session} act={act} open={open} narrow={narrow} presentation={presentation} instanceAccent={instanceAccent.rendered} panelOpen={!!panel} onToggleCanvas={toggleCanvas} fileDropHandlers={browsing?undefined:chatDrop.handlers}/>
  <AppReloadNotice/><ComputerDialogs/>
  {!panel&&<ArchiveNotice value={archiveValue}/>}
  {workspaceLink?.status==='failed'&&<div className="a-alert" role="alert" data-workspace-link-failure data-chat-link-failure={workspaceLink.kind==='chat'||undefined}><span>Couldn’t open {workspaceLink.kind==='settings'?'Settings':'chat'}: {actionErrorMessage(workspaceLink.error)}</span><button type="button" onClick={()=>workspaceLinkReceiver.current.retry()}>Retry opening {workspaceLink.kind==='settings'?'Settings':'chat'}</button><button type="button" aria-label={'Dismiss '+(workspaceLink.kind==='settings'?'Settings':'chat')+' link'} onClick={()=>workspaceLinkReceiver.current.dismiss()}><X/></button></div>}
  {!authenticationRequired&&<ConnectionNotice connected={connected} updates={state.updates} failure={connectionFailure} onRetry={()=>setBootAttempt(value=>value+1)} onDismiss={()=>setConnectionFailure(null)}/>}
  {sidebarRestoreNotice&&<div className="a-alert" role="status"><span>{sidebarRestoreNotice}</span><button type="button" aria-label="Dismiss sidebar layout notice" onClick={()=>setSidebarRestoreNotice('')}><X/></button></div>}
  {(authenticationRequired||error)&&<div className="a-alert" role="alert"><span>{authenticationRequired?'Sign in to reconnect to Amplifier.':error}</span>{authenticationRequired?<button type="button" onClick={signIn}>Sign in</button>:<button aria-label="Dismiss error" onClick={()=>{setError('');act('view.update',{patch:{notice:null}})}} data-action="view.update"><X/></button>}</div>}
  {!externalConversation&&!state.runtime?.available&&<div className="a-alert a-runtime"><span><strong>Connect Amplifier to get started.</strong> {state.runtime?.error||'The Amplifier runtime is not installed. Install this app with its runtime dependencies, then relaunch.'}</span><button className="a-link" onClick={()=>open('settings')} data-action="view.update">Setup details <ChevronRight/></button></div>}
  <LiveChatActivity voice={voice} callSession={state.sessions.find(row=>row.id===state.voice?.sessionId)} callActive={callActive} act={act}><SharingIndicator sessionId={session?.id} visual={computerVisual} client={computerClient} dispatch={dispatch} onError={reportError}/></LiveChatActivity>
  <WorkspaceLayout appearanceScheme={themeScheme} appearanceCss={activeCss} state={layoutState} act={act} presentation={presentation}><WorkspaceRail footer={<AppFooter state={state} act={act} connected={connected} open={open}/>} shell={shell} state={state} session={session} act={act} selectSession={id=>act('session.select',{id})} newSession={newChat}/><section ref={setConversationElement} data-chat-width={layoutPreference.value.widthMode} className={`a-conversation ${messages.length||historyDisplayPending||session?.historyError||executionUnavailable?'has-messages':'is-empty'}`} data-part="conversation" aria-label="Shared conversation" {...chatDrop.handlers}>{chatDrop.active&&<div className="a-chat-file-overlay" data-part="chat-file-drop" role="status"><div><strong>Drop to attach to {session?.title||'this draft'}</strong><p>Files join this draft. Nothing is sent.</p></div></div>}<WorkSurface shell={shell} state={state} act={act} dispatch={dispatch} navigationRef={workspaceSettingsNavigation} onError={reportError}/>
   <MessageFocus session={session} scope={state.client?.historyScope||state.client?.hostInstanceId} focus={state.view?.messageFocus} detail={detail} ensureVisible={ensureMessageVisible}/>
   <ReadingSettleBoundary scroll={chatScroll} sessionId={session?.id} status={session?.workProjection?.status}/>
   <TranscriptViewport pane={messagesPaneNode} focused={detail.focused} pendingQuestions={session?.questions?.filter(row=>row.status==='pending').length||0} active={responseActive||state.selectedActivity?.kind==='attention'||session?.approvals?.some(row=>!row.status||row.status==='pending')||session?.questions?.some(row=>row.status==='pending')||session?.secretRequests?.some(row=>row.status==='pending')} onEnd={()=>detail.focused?detail.latest():chatScroll.current?.reveal()} onJumpTop={top=>chatScroll.current?.restoreTop(top)}
    navigation={session&&!historyDisplayPending&&<ConversationRail paneRef={messagesPane} sessionId={session.id} messages={shownMessages} liveTail={selectedSession?.messages?.at(-1)?.id} onJump={id=>messages.some(row=>row.id===id)?chatScroll.current?.jump(id):detail.around(id)}/>}>
    <div className="a-messages" ref={setMessagesPane} data-part="messages" data-view-source={session?"conversation":undefined} data-session-id={session?.id??undefined} data-host-instance-id={state.client?.hostInstanceId} data-work-projection={workProjectionReceipt(session,state.client?.hostInstanceId)} role="log" aria-label="Conversation messages" aria-live="polite" aria-busy={historyDisplayPending||!!detail.busy}>
     {historyDisplayPending?<SessionHistoryControls session={{...session,historyLoading:!session?.historyError,messages:[],sharedHistoryOffset:0,historyActivity:null}} act={act}/>:<>
      <div className="a-session-history">{detail.controls}</div>
      <WorkProjectionStatus session={session} messages={messages}/>
      <SessionHistoryControls session={session?.messageWindow?.offset>0?{...session,sharedHistoryOffset:0}:session} messages={messages} act={act} hideEarlier/>
      {session?.parentId&&<div className="a-chat-origin"><GitBranch/><span>{!isTopLevelChat(session)?'Subagent conversation':session.editOrigin?'Continued from an edited message':'Forked conversation'}</span><button type="button" className="a-link" data-action="session.select" disabled={!state.sessions.some(s=>s.id===session.parentId)} onClick={()=>act('session.select',{id:session.parentId})}>{!isTopLevelChat(session)?'Open parent chat':'Open original chat'}</button></div>}
      {!session&&conversationRows.length===0&&<NewChatSetup draft={activeDraft} onChoose={value=>{if(lastDraft.current.trim())return;editDraft(value);focusComposerEditor()}}/>}
      {conversationRows.length===0&&!session?.historyError&&!executionUnavailable&&session&&<div className="a-empty"><img src={logo} alt=""/><h2>What shall we work on?</h2><p>{session.externalAgent?'Send a message to '+(session.externalAgent.label||session.externalAgent.id)+'.':'Bring an idea, a question, or a file.'}</p></div>}
      <NewChatHandoffs key={`handoffs:${session?.id}`} state={state} dispatch={dispatch}/>
     </>}
     <StepInspectionContext.Provider value={stepInspection}>{timelineEntries.map(row=><React.Fragment key={row.id}>{row.kind==='notice'?row.content:renderRow(row)}</React.Fragment>)}</StepInspectionContext.Provider>
     <div className="a-timeline-notices" data-part="conversation-notices">
      {!browsing&&<ConversationStatus session={session} act={act}/>}
      {!historyDisplayPending&&<DependencyWaiting key={'waiting:'+session?.id} sessionId={session?.id} activity={state.selectedActivity} act={act}/>}
      {granted&&<p role="status">Your next message can use up to {granted.additionalCalls} additional preparation {granted.additionalCalls===1?'call':'calls'}. <button type="button" className="a-link" onClick={()=>setPreparation(null)}>Cancel allowance</button></p>}
      {!session&&<ClosedDeliveryItems entries={outbox.entries} sessionId={null} scope={outboxSource} reopen={id=>outbox.update(id,{closed:false})}/>}
     </div>
     {!historyDisplayPending&&!detail.focused&&session&&<QueuedMessages key={session.id} session={selectedSession} state={state} dispatch={dispatch} onEdit={editQueuedMessage} onDraftFocus={()=>focusComposerEditor()} disabled={executionUnavailable||browsing||referencingDraft}/>}
    </div>
   </TranscriptViewport>
   {/* Outside the message log: one announcer for this open chat only. */}
   {selectedSession&&!browsing&&<ReceiptAnnouncer key={selectedSession.id} messages={selectedSession.messages}
    ready={!state.navigationPending&&!selectedSession.historyLoading&&!selectedSession.historyError&&selectedSession.historyLoaded!==false}/>}
   {!externalConversation&&!browsing&&<ComputerActivity/>}
   <form ref={composerForm} tabIndex={-1} aria-label="Message composer" className="a-composer a-compact-composer" data-part="composer" data-action="conversation.send" onSubmit={send}>
    {sideMain&&!sideChatShown&&<SideChatNotice controller={sideChat} sessionId={sideMain.id}/>}
    {draftStorageError&&<p role="alert" className="a-upload-status">This browser could not keep a recovery copy of your draft. Keep this tab open until it is saved.</p>}
    {outbox.storageError&&outbox.entries.length>0&&<p role="alert" className="a-upload-status">This browser could not save the pending message. Keep this tab open until delivery is confirmed.</p>}
    <ComposerOwnership session={session} runtimeAvailable={state.runtime?.available!==false} dispatch={dispatch}>
    {!session&&<><ComposerWorkspace state={state} act={act}/><ExternalAgentPicker state={state} act={dispatch} refreshKey={settingsRoute} disabled={newChatPending||busy}/></>}
    <div className="a-compose-surface" data-part="composer-surface" data-expanded={composerExpanded({draft:activeDraft,attachments:availableAttachments,quote:state.view?.messageReply||state.view?.draftDocument?.segments?.some(part=>part.type==='quote')})} onMouseDown={event=>focusComposerFromSurface(event,composerRef.current,focusComposerEditor)}>
    <div className="a-compose-writing">
    {/* act reports rejected/unconfirmed requests and resolves undefined. Release
        only the local pending UI fence; this never repeats or settles a request. */}
    <AttachmentStrip privateDraft sessionId={session?.id??null} items={availableAttachments} remove={id=>act('attachment.remove',{sessionId:session?.id??null,id}).then(result=>result??{removalPending:false})}/>{uploading&&<p role="status" className="a-upload-status">Uploading attachments…</p>}
    <ReplyPreview quote={state.view?.messageReply} sessionId={session?.id} dispatch={dispatch}/>
    <MarkdownComposer key={session?.id??'new-chat'} returnHelpId={composerReturnHelpId} editorRef={composerRef} controlRef={composerControl} positionStore={composerPositions.current} positionKey={composerPositionKey} quoteApi={quoteApi} value={activeDraft} document={state.view?.draftDocument} onChange={editDraft} onSend={send} suggestion={suggestion.ghost} draftSuggestion={suggestion.draftSuggestion} suggestionNotice={suggestion.notice} onSuggestionSupersede={suggestion.supersede} onComposing={setSuggestionComposing} onQuoteRemoved={left=>setQuoteNotice(notice=>quoteNoticeAfterRemoval(notice,session?.id,left))} onReveal={async(quote,button)=>{
     const sid=session?.id,owner=quoteApi.current;
     if(quote.sessionId!==sid)throw Error('This source is from another chat. Cross-chat quotation is not available.');
     const top=messagesPane.current?.scrollTop;
     const sameSource=()=>latest.current?.selectedSessionId===sid&&quoteApi.current===owner;
     if(!visibleMessage(messagesPane.current,quote.messageId)){
      const found=await readingWindowLoader.current(sid,quote.messageId,sameSource);
      if(!sameSource())return;
      if(!found)throw Error('Original unavailable. The saved quotation remains.');
     }
     setQuoteReturn({sid,top,button});
     chatScroll.current?.jump(quote.messageId);
     const source=session.messages?.find(row=>row.id===quote.messageId);
     if(!source)return 'Saved quotation retained; source version could not be compared.';
     const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(source.text||''));
     const digest=[...new Uint8Array(bytes)].map(n=>n.toString(16).padStart(2,'0')).join('');
     return digest===quote.sourceDigest?'Original revealed. Saved quotation is unchanged.':'Source changed since quoting. The earlier snapshot is retained.';
    }} onFiles={addFiles} disabled={executionUnavailable} readOnly={referencingDraft||!!state?.draftNavigationPending} pasteDisabled={historyPending}/>
    {visibleQuoteNotice(quoteNotice,session?.id)&&<small role="status">{visibleQuoteNotice(quoteNotice,session?.id)}</small>}
    {quoteReturn&&quoteReturn.sid===session?.id&&<button type="button" className="a-link" onClick={()=>{if(chatScroll.current)chatScroll.current.restoreTop(quoteReturn.top);else if(messagesPane.current)messagesPane.current.scrollTop=quoteReturn.top;const button=quoteReturn.button;setQuoteReturn(null);if(button?.isConnected&&button.getClientRects().length)button.focus({preventScroll:true});else focusComposerEditor();}}>Return to reading position</button>}
    </div>
    <div role="status" aria-live="polite" aria-atomic="true" className="a-sr-only">{sendingHere?'Sending message…':''}</div>
    <ComposerAdd sessionId={session?.id} panel={settingsRoute||null} disabled={uploading||executionUnavailable||historyPending} accessDisabled={browsing} external={externalConversation} fileDisabled={externalConversation&&!attachmentSupport.files} imageDisabled={externalConversation&&!attachmentSupport.images} fileReason={externalConversation?attachmentSupport.fileReason:''} imageReason={externalConversation?attachmentSupport.imageReason:''} computerOption={ComputerPicker} onFiles={kind=>{fileInput.current.accept=kind==='image'?'image/*':externalConversation?attachmentSupport.fileAccept:'';fileInput.current.click()}} onAccess={()=>open('chat-write-files')}><input ref={fileInput} type="file" multiple className="a-file-input" aria-label="Attach files" data-action="attachment.add" onChange={e=>{addFiles([...e.target.files]);e.target.value=''}}/></ComposerAdd>
    <div className="a-compose-configuration">
     {session&&responseActive&&!callActive&&primaryAction.action!=='conversation.stop'&&<button type="button" className="a-compose-stop" aria-label={session.status==='stopping'?'Cancelling response…':'Cancel response'} data-action="conversation.stop" disabled={session.status==='stopping'||executionUnavailable} onClick={()=>act('conversation.stop',{sessionId:session.id})}>{session.status==='stopping'?'Cancelling…':'Cancel'}</button>}
     <ShellSlot name="composer.actions">{!(panel==='chat-models'&&session?.failure?.code==='transition_intent_required')&&<ComposerOptions state={state} session={session} act={act} working={working} detail={presentation.interfaceDetail||presentation.executionDetail} recipientAgentId={recipientAgentId} onRecipientChange={id=>setRecipientChoices(current=>({...current,[recipientKey]:id}))} attachmentSupport={attachmentSupport}/>}</ShellSlot>
    </div>
    <div className="a-compose-end"><SuggestionButton button={suggestion.button} onTrigger={suggestion.trigger} onFocusEditor={focusComposerEditor}/><DictationButton key={session?.id??'dictation-new'} draft={draft} onChange={value=>{if((latest.current?.selectedSessionId??null)===(session?.id??null))editDraft(value)}} controlRef={dictationControl} onListening={value=>{if(value)suggestionFence.current?.suspend();setDictating(value)}} disabled={executionUnavailable||historyPending||referencingDraft||sendingHere||browsing||callActive}/><button type={primaryAction.action==='conversation.send'?'submit':'button'} className={resumeSend?"a-primary":"a-send"} data-part="composer-primary-action" data-action={primaryAction.action} aria-label={primaryAction.action==='call.start'&&state.voiceConfiguration?.available===false?'Set up voice':resumeSend?'Resume and send':primaryAction.action==='conversation.send'&&responseActive?'Send now':primaryAction.label} title={primaryAction.action==='call.start'&&state.voiceConfiguration?.available===false?'Set up voice in Settings':resumeSend?'Resume and send':primaryAction.action==='conversation.send'&&responseActive?'Send now':primaryAction.label} disabled={primaryAction.disabled||(referencingDraft&&primaryAction.action==='conversation.send')} onPointerDown={sendTouchSubmit.current.onPointerDown} onMouseDown={sendTouchSubmit.current.onMouseDown} onClick={event=>{if(sendTouchSubmit.current.onClick(event))return;if(primaryAction.action==='call.start')startCall();else if(primaryAction.action==='call.end')act('call.end');else if(primaryAction.action==='conversation.stop')act('conversation.stop',{sessionId:session.id});}}>{resumeSend?'Resume and send':primaryAction.icon==='voice'?<AudioLines/>:primaryAction.icon==='cancel'?<X/>:<ArrowUp/>}</button>{session&&responseActive&&!granted&&primaryAction.action==='conversation.send'&&(!externalConversation||!sharedConversation)&&<SendTiming disabled={primaryAction.disabled||referencingDraft} queueDisabled={queueTimingDisabled} external={externalConversation} onSend={send} sideAsk={sideAsk}/>}</div>
    </div>
    <ComposerReturnHelp id={composerReturnHelpId}/>
    </ComposerOwnership>
   </form>
  </section><McpAppThemeProvider scheme={requestedScheme}><AgentCanvas suppressed={browsing||previewVisible||inspectorVisible} state={canvasState} act={act} dispatch={dispatch} settingsSurface={settingsSurface} sideChat={sideChatCanvas} captureFileFocus={()=>{
   const revision=canvasFileNavigation.current,interaction=focusInteraction.current,auth=authenticationBoundary().generation;
   return ()=>revision===canvasFileNavigation.current&&interaction===focusInteraction.current&&auth===authenticationBoundary().generation;
  }} permissionHistoryCurrent={key=>{
   const intent=permissionHistoryFocus.current,current=latest.current;
   return intent?.key===key&&intent.revision===canvasInputRevision.current&&intent.sessionId===current?.selectedSessionId&&current?.canvas?.open&&current?.view?.canvasDraft?.library&&!current?.view?.settingsCanvas;
  }}/></McpAppThemeProvider>
  {inspectorVisible&&<StepInspector step={stepInspector.active} state={layoutState} session={session} act={act} dispatch={dispatch} onClose={stepInspector.close}/>}
  {previewVisible&&<PeerPreviewCanvas key={peerPreview.active.source.sourceId} active={peerPreview.active} onClose={peerPreview.close} state={layoutState} dispatch={dispatch}/>}</WorkspaceLayout>
  {creatingWorkspace&&<WorkspaceCreation state={state} act={act} onClose={()=>setCreatingWorkspace(false)}/>}
  <SideChatAnnouncer controller={sideChat} active={!sideChatShown}/>
  <FeedbackNotice state={state} act={act}/>
  {panel&&<div className={`a-overlay ${panel==='session-details'?'a-chat-info-overlay':''} ${(panel==='settings'||panel==='appearance')?'a-settings-overlay a-settings-redesign-overlay':''}`} data-part="overlay" onPointerDown={e=>{outsidePointer.current=e.target===e.currentTarget}} onClick={e=>{if(outsidePointer.current&&e.target===e.currentTarget)closePanel()}}><section role="dialog" aria-modal="true" aria-labelledby="panel-title" className={`a-dialog ${panel==='appearance'||panel==='agent'||panel==='runtime'||panel==='coordination'||panel==='automation'||Object.hasOwn(chatPageTitles,panel)||panel==='settings'?'wide':''}`} data-part="dialog"><div className="a-dialog-head"><h2 id="panel-title">{{appearance:'Settings',agent:'What the agent sees',settings:'Settings',activity:'Ready for you',automation:'Automation',feedback:'Send feedback',worker:'Give it a worker lane','delete-session':'Delete chat?',runtime:'Advanced',...chatPageTitles,'subagent-history':'Subagent history',coordination:'Chat coordination review'}[panel]||panel}</h2>{(panel==='settings'||panel==='appearance')&&<div className="a-settings-header-assistance" data-settings-help/>}<button className="a-icon" data-action="view.update" aria-label="Close panel" disabled={panel==='delete-session'&&deleteBusy} onClick={closePanel}><X/></button></div>
   <ArchiveNotice value={archiveValue}/>
   {(authenticationRequired||error)&&<div className="a-alert" role="alert"><span>{authenticationRequired?'Sign in to reconnect to Amplifier.':error}</span>{authenticationRequired?<button type="button" onClick={signIn}>Sign in</button>:<button type="button" aria-label="Dismiss error" onClick={()=>setError('')}><X/></button>}</div>}
   {(Object.hasOwn(chatPageTitles,panel)||panel==='runtime')&&<ChatPages key={session?.id||'draft'} page={panel} state={state} session={session} act={act} dispatch={dispatch} open={open} working={working} onRecoveryAllowance={choice=>{
    const current=latest.current,owner=current?.sessions?.find(row=>row.id===session.id);
    if(!preparationScope||current?.selectedSessionId!==session.id||
       allowanceScope(owner,deliveryScope(current,owner))!==preparationScope||
       choice.expectedInterruptionRevision!==(owner?.interruptionRevision??0)){
     setError('This chat changed. Check preparation again before choosing an allowance.');return;
    }
    setPreparation({...choice,scope:preparationScope});close();
   }} questionReviewState={questionReviewState} computerControls={<VoiceVisualControls sessionId={session?.id} visual={computerVisual} client={computerClient} dispatch={dispatch} onError={reportError}/>}/>}
   {panel==='session-details'&&<ClosedDeliveryItems entries={outbox.entries} sessionId={session?.id} scope={outboxSource} reopen={id=>outbox.update(id,{closed:false})}/>}
    {panel==='coordination'&&<CoordinationPanel key={session?.id} dispatch={dispatch} sessionId={session?.id} session={session} onOpenChat={id=>selectWorkspaceChat(dispatch,id,target=>latest.current?.selectedSessionId===target&&latest.current?.view?.panel==='coordination')}/>}
   {panel==='subagent-history'&&<SubagentHistory state={state} session={session} act={act}/>}
   {panel==='automation'&&<AutomationHub state={state} dispatch={dispatch} isCurrent={id=>latest.current?.selectedSessionId===id&&pendingView.current.apply(latest.current)?.view?.panel==='automation'}/>}
   {panel==='activity'&&<ActivityPanel state={state} act={dispatch}/>}
   {panel==='feedback'&&<FeedbackPanel state={state} act={dispatch}/>}

   {panel==='worker'&&<form data-action="worker.spawn" onSubmit={submitWorker}><p>Tell the worker what to investigate or build. Results return to this conversation.</p><label htmlFor="worker-instruction">Work to delegate</label><textarea id="worker-instruction" value={workerDraft} data-action="view.update" onChange={e=>{workerSubmission.current.revision++;setWorkerDraft(e.target.value);act('view.update',{patch:{workerDraft:e.target.value}})}} placeholder="Review the project and propose a focused implementation plan…"/><div className="a-dialog-actions"><button className="a-primary" disabled={workerSending||!workerDraft.trim()}><GitBranch/>{workerSending?'Starting…':'Start worker'}</button></div></form>}

   {panel==='agent'&&<><p>Every app control uses the same action interface. The agent can read the selected conversation, worker lanes, open panels, and nonprivate controls. Unsent messages, message edits and attachments are excluded from ordinary readback. When you ask for help with a draft, the agent can inspect that draft in this chat by explicitly selecting its browser.</p><div className="a-form-grid"><div><label>Local browser state (includes private input)</label><pre data-private="true" className="a-state-view" tabIndex={0} aria-label="Local browser state (includes private input)">{pretty({...state,devices:Object.fromEntries(Object.entries(state.devices||{}).map(([id,device])=>[id,{clientId:device.clientId,viewport:device.viewport,controls:device.controls?.length,visibleTextLength:device.visibleText?.length,voice:device.voice,notificationPermission:device.notificationPermission}])),deviceCommands:(state.deviceCommands||[]).map(({id,type,origin,createdAt})=>({id,type,origin,createdAt})),theme:{name:state.theme?.name,css:`${state.theme?.css?.length||0} characters`},view:{...view,themeDraft:view.themeDraft?`${view.themeDraft.length} characters`:undefined}})}</pre></div><div><label>Visible controls</label><pre data-private="true" className="a-state-view" tabIndex={0} aria-label="Visible controls">{pretty(visibleView(root.current,clientId).controls?.map(c=>({label:c.label,action:c.action,disabled:c.disabled})))}</pre></div></div>
   <AgentActionForm key={JSON.stringify([state.client?.hostInstanceId,state.client?.historyScope,session?.id])}
    operation={agentOperation.current} scope={JSON.stringify([state.client?.hostInstanceId,state.client?.historyScope,session?.id])}
    catalog={catalog} action={agentAction} args={agentArgs} act={dispatch} onAction={value=>{setAgentAction(value);act('view.update',{patch:{agentAction:value}})}} onArgs={value=>{setAgentArgs(value);act('view.update',{patch:{agentArgs:value}})}}/>
   <button type="button" className="a-soft" data-action="state.export" onClick={()=>act('state.export')}><Download/>Export app state</button><p className="a-caption">Also available to integrations as window.amplifier.getState(), getActions(), and dispatch().</p></>}
   {panel==='delete-session'&&effectiveDeleteTarget&&<ChatDelete key={effectiveDeleteTarget.id} id={effectiveDeleteTarget.id} title={effectiveDeleteTarget.title} managed={effectiveDeleteTarget.managed} act={dispatch} cancel={close} onBusyChange={setDeleteBusy}/>}{(panel==='settings'||panel==='appearance')&&settingsSurface }
  </section></div>}
 </div></AppReloadContext.Provider></ShellContext.Provider></WorkNavigationContext.Provider></ArchiveContext.Provider></PeerPresentation.Provider></ComputersProvider></UpdateActionContext.Provider></SessionLinkContext.Provider></SideChatEntry.Provider>;
}
createRoot(document.getElementById('root')).render(<NativeViewEntry fallback={props=><WorkspaceEntry {...props}/>}><App/></NativeViewEntry>);
