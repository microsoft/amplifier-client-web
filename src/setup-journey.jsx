import React,{useEffect,useRef,useState} from 'react';
import {Sparkles,MessageSquare,Settings,LoaderCircle} from 'lucide-react';
import {settingsPatch} from './settings-navigation';
import {newChatSetup} from './new-chat';
import {draftExternalAgentIds} from './external-participants';
import './setup-journey.css';
import {fitPanels} from './panel-layout';

export function useConnectionSetup(state,session,act,settingsEntryPending=false){
 const prompted=useRef(null);
 const setup=state?.setup||{},workspace=session?.workspace||state?.settings?.workspace;
 const view=state?.view||{};
 const settingsOpen=['settings','appearance'].includes(view.panel)||(!view.panel&&state?.canvas?.kind==='settings'&&state.canvas.open&&!view.canvasDraft?.library);
 const external=!!(session?.externalAgent||(!session&&draftExternalAgentIds(view.newSessionDraft).length)||(settingsOpen&&view.settingsExpanded?.includes('external-agents')));
 const loaded=setup.providersLoadedAt&&(setup.providersWorkspace===workspace||!session&&setup.providersLocation?.kind==='managed');
 const any=setup.providers?.some(row=>row.enabled!==false);
 const discovering=!external&&(!session||['welcome','connect'].includes(state?.view?.setupJourney));
 useEffect(()=>{if(!discovering)return;const revisit=()=>{act('providers.list',session?{sessionId:session.id}:{})};window.addEventListener('focus',revisit);return()=>window.removeEventListener('focus',revisit)},[session?.id,discovering]);
 useEffect(()=>{
  // Remote agents own their providers. A late local catalog must not replace
  // their editor or reopen onboarding immediately after that editor closes.
  if(external){prompted.current=workspace;return;}
  // A deliberate entry wins even before its Settings patch is acknowledged.
  // The same render's empty catalog must not queue onboarding behind that entry.
  if(settingsEntryPending||(settingsOpen&&!view.settingsExpanded?.includes('ai-connections'))){prompted.current=workspace;return;}
  if(!loaded)return;
  if(any&&state?.view?.setupJourney!=='welcome'){prompted.current=null;return;}
  if(prompted.current===workspace)return;
  prompted.current=workspace;
  act('view.update',{patch:{...settingsPatch('ai-connections'),settingsCanvas:false,setupJourney:'connect'}});
 },[external,loaded,any,workspace,state?.view?.setupJourney,setup.providersLoadedAt,settingsEntryPending,settingsOpen,view.settingsExpanded]);
}

export const assistedSetupPrompt='Help me finish setting up Amplifier. Show me how you can help with settings, then offer a quick tour or let me start my own chat.';

export function AssistedSettingsButton({state,dispatch,disabled=false,onBeforeStart,label='Help me with settings',compact=false,setupRequest,onSetupError}){
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const localRequest=useRef(null),request=setupRequest||localRequest;
 const renderedIntent=request.current;
 async function start(){
  if(request.current!==renderedIntent||renderedIntent?.running||disabled)return;
  if(onBeforeStart&&!(await onBeforeStart()))return;
  if(request.current!==renderedIntent||renderedIntent?.running)return;
  const intent=renderedIntent||(request.current={id:crypto.randomUUID(),setup:newChatSetup(state)});
  const ownsIntent=()=>request.current===intent;
  intent.running=true;setBusy(true);setError('');
  try{
   if(!intent.sessionId){
    const created=await dispatch('session.create',{...intent.setup,title:'Getting started with Amplifier'}, {id:intent.id});
    if(!ownsIntent())return;
    const id=created.sessionId||created.state?.selectedSessionId;
    if(!created.accepted||!id)throw Error(created.error||'Could not confirm the setup chat.');
    intent.sessionId=id;
   }
   const id=intent.sessionId,selected=await dispatch('session.select',{id});
   if(!ownsIntent())return;
   if(!selected?.accepted)throw Error(selected?.error||'Could not open the setup chat.');
   // An uncertain send is inspectable, never resubmitted by a later mount.
   if(intent.unconfirmed){
    const opened=await dispatch('view.update',{patch:{panel:null,settingsCanvas:false,workSurface:'chat'}});
    if(!ownsIntent())return;
    if(!opened?.accepted)throw Error(opened?.error||'Could not reveal the setup chat. No request was sent again.');
    return;
   }
   if(!intent.sent){
    intent.sendAttempted=true;
    const sent=await dispatch('conversation.send',{sessionId:id,text:assistedSetupPrompt,via:'chat',preserveDraft:true},{id:intent.id+'-welcome'});
    if(!ownsIntent())return;
    if(!sent.accepted)throw Error(sent.error||'The setup message was not accepted.');
    intent.sent=true;intent.sendAttempted=false;
   }
   // Seed the preferred split once for this new chat. Subsequent resizing,
   // settings navigation, and reloads use the normal persisted pane width.
   const host=document.querySelector('#amp-one .a-layout');
   const canvasWidth=fitPanels({available:host?.clientWidth||1200,gap:host?parseFloat(getComputedStyle(host).columnGap)||0:12,canvasOpen:true,canvasWidth:16384}).canvas;
   const view=await dispatch('view.update',{patch:{...settingsPatch('ai-connections'),panel:null,setupJourney:'assisted',workSurface:'chat',navPinned:false,navExpanded:false,canvasWidth:Math.round(canvasWidth)}});
   if(!ownsIntent())return;
   if(!view?.accepted)throw Error(view?.error||'Could not open the setup layout.');
   const opened=await dispatch('canvas.show',{kind:'settings',sessionId:id});
   if(!ownsIntent())return;
   if(!opened.accepted)throw Error(opened.error||'Could not open Settings.');
   if(ownsIntent())request.current=null;
  }catch(e){
   if(!ownsIntent())return;
   if(intent.sendAttempted)intent.unconfirmed=true;
   const message=e.message+(intent.sent?' The setup request was accepted. Open this setup chat to follow its progress.':intent.sessionId?' The setup chat was created, but the setup request is not confirmed. Open that chat before trying again.':'');
   setError(message);onSetupError?.(Object.assign(Error(message),{unconfirmed:e.unconfirmed,code:e.code}));
  }finally{intent.running=false;setBusy(false)}
 }
 const currentLabel=renderedIntent?.sessionId?'Open setup chat':label;
 return <><button type="button" className={compact?"a-icon":"a-soft"} aria-label={busy?'Opening setup chat…':currentLabel} aria-description="Starts a setup chat and sends a request. AI service charges may apply." title={currentLabel} disabled={disabled||busy} onClick={start}><Sparkles/>{!compact&&(busy?'Opening setup chat…':currentLabel)}</button>{error&&<p role="alert">{error}</p>}</>;
}
export function SetupJourney({state,act,dispatch,onBeforeStart,setupRequest,onSetupError}){
 const [starting,setStarting]=useState(false),[error,setError]=useState(''),startingRef=useRef(false);
 const journey=state.view?.setupJourney,providers=(state.setup?.providers||[]).filter(p=>p.enabled!==false),ready=providers.some(p=>p.config?.chat_enabled!==false&&!p.authenticationRequired&&(p.config?.default_model||p.config?.model));
 const updates=state.updates||{},preparing=updates.initialPreparation&&updates.sequence?.stage!=='complete',failed=updates.error||['error','interrupted'].includes(updates.phase),waitingForConnection=updates.currentStatus?.action==='connect';
 async function startChat(){
  if(startingRef.current)return;
  if(onBeforeStart&&!(await onBeforeStart()))return;
  startingRef.current=true;setStarting(true);setError('');
  try{
   const draft=await act('session.draft',{});
   if(!draft?.accepted)throw Error(draft?.error||'Could not open a new chat. Your connection settings are kept.');
   const closed=await act('view.update',{patch:{panel:null,settingsCanvas:false,setupJourney:'done'}});
   if(!closed?.accepted)throw Error(closed?.error||'The chat opened, but setup could not close. Your connection settings are kept.');
  }catch(error){setError(error.message)}
  finally{startingRef.current=false;setStarting(false)}
 }
 if(!['welcome','connect'].includes(journey))return null;
 return <section className="a-setup-journey" aria-label="Get started"><h3>{ready?'Your first connection is ready':'Welcome to Amplifier'}</h3><p>{ready?'Finish setting up with your assistant, or jump straight into your own work.':'Connect one AI service to start. You can use an existing account and add more services later.'}</p>
  {waitingForConnection?(!ready&&<p role="status">Amplifier can update its components after you connect an AI service.</p>):preparing&&<p role="status">{!failed&&<LoaderCircle className="a-progress-spinner"/>}{failed?'Some components need attention. Open Updates for details.':'Getting Amplifier ready. You can set up your connection while components prepare.'}</p>}
  {ready&&<div className="a-dialog-actions"><AssistedSettingsButton state={state} dispatch={dispatch} disabled={starting} onBeforeStart={onBeforeStart} setupRequest={setupRequest} onSetupError={onSetupError} label="Set up with the assistant"/><button type="button" className="a-primary" disabled={starting} onClick={startChat}><MessageSquare/>{starting?'Opening chat…':'Start a chat'}</button></div>}
  {error&&<p role="alert">{error}</p>}
  <p className="a-caption">{ready?'The optional assistant starts a setup chat and sends a request. AI service charges may apply. Start a chat opens a blank draft without sending.':'Keys and sign-in details stay in connection settings.'}</p>
 </section>;
}
