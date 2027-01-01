import React,{useEffect,useId,useLayoutEffect,useMemo,useRef,useState} from 'react';
import ReactMarkdown from 'react-markdown';
import {Markdown} from './markdown';
import {DocumentOutput} from './inline-artifacts';
import {AttachmentStrip} from './chat-controls';
import {clientResume,captureReviewMutation,assertReviewMutationCurrent,authenticationBoundary} from './api';
import {QuestionCompose,useQuestionMedia,useQuestionAuthentication} from './question-compose.jsx';
import {questionComposeScope,questionComposeKey,readQuestionDraft,readQuestionAnswer,writeQuestionDraft,questionDraftStorage,questionActionRefused,questionTextLength,QUESTION_TEXT_LIMIT} from './question-compose.js';
import {QuestionFieldsForm,QuestionFieldsSummary} from './question-fields.jsx';
import {blankFieldValues,hasOwn,initialFieldValues,parseQuestionFields,readQuestionFieldDraft,writeQuestionFieldDraft,validateFieldValues} from './question-fields.js';
import './interaction-card.css';
import './questions.css';
import {DisclosureRail} from './disclosure-rail.jsx';
import {isExternalOnlyConversation} from './external-participants';

function ReviewArtifact({reference,question,state,dispatch,onExpandedChange}){
 return <DocumentOutput item={{row:reference,version:reference.version}} state={state} dispatch={dispatch}
  questionBinding={{questionId:question.id,questionContentRevision:question.contentRevision||1}} onExpandedChange={onExpandedChange}/>;
}

const reminderDismissed=q=>q.status==='answered'&&!!q.delivery?.inputId&&q.reminderDismissal?.inputId===q.delivery.inputId;

const questionLabel=q=>q.prompt.replace(/[#*_`]/g,'').slice(0,200);

function QuestionCard({question,sessionId,textOnly,state,dispatch,onPreviewChange,history,onAnswerStart}){
 const q=question,scope=questionComposeScope(state,sessionId,q,clientResume(),authenticationBoundary()),draftKey=questionComposeKey(scope),legacyKey=undefined,storage=questionDraftStorage();
 const fieldsInfo=useMemo(()=>parseQuestionFields(q.fields),[q.fields]);
 const fields=fieldsInfo.fields,hasFields=fieldsInfo.present&&fieldsInfo.valid,malformedFields=fieldsInfo.present&&!fieldsInfo.valid;
 const [authentication]=useState(()=>captureReviewMutation('question.answer',state.client));
 const authCurrent=()=>{try{assertReviewMutationCurrent(authentication,state.client);return true}catch{return false}};
 const [initialDraft]=useState(()=>q.status==='pending'&&scope.authenticated&&!fieldsInfo.present?readQuestionDraft(storage,draftKey,legacyKey):{text:'',corrupt:false});
 const [initialFieldsDraft]=useState(()=>hasFields?q.status==='pending'&&scope.authenticated?readQuestionFieldDraft(storage,draftKey+':fields',fields):{values:initialFieldValues(fields),corrupt:false}:{values:{},corrupt:false});
 const [text,setText]=useState(initialDraft.text),[corruptRecovery,setCorruptRecovery]=useState(initialDraft.corrupt||initialFieldsDraft.corrupt);
 const [fieldValues,setFieldValues]=useState(initialFieldsDraft.values),[fieldErrors,setFieldErrors]=useState({});
 const [document,setDocument]=useState(null),[choice,setChoice]=useState(null);
 const [alternativeOpen,setAlternativeOpen]=useState(()=>!!text);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[draftWarning,setDraftWarning]=useState(''),[deliveryNote,setDeliveryNote]=useState('');
 const pending=useRef(false),request=useRef(null),live=useRef(false),form=useRef(null),answerFlush=useRef(null);
 const [locked,setLocked]=useState(false);
 // External-agent questions have an explicit text-only contract. Do not probe
 // the native attachment API or interpret its refusal as capability discovery.
 const media=useQuestionMedia({scope,dispatch,enabled:!fieldsInfo.present&&!textOnly&&q.status==='pending'&&q.allowFreeText&&scope.authenticated,canMutate:()=>!pending.current&&!request.current});
 const mediaPending=!fieldsInfo.present&&!textOnly&&q.allowFreeText&&(media.corrupt||!media.ready||media.loading||media.rows.length>0);
 useEffect(()=>{if(media.ready&&(media.items.length||media.rows.length))setAlternativeOpen(true)},[media.ready]);
 useLayoutEffect(()=>{live.current=q.status==='pending';return()=>{live.current=false}},[q.status]);
 useLayoutEffect(()=>{
  if(q.status!=='pending'||!scope.authenticated||malformedFields)return;
  const saved=readQuestionAnswer(storage,draftKey+':answer',scope,q);
  // An old uncertain native answer is not a new text-only answer. Preserve it
  // rather than stripping its files, replaying it, or discarding its identity.
  if(saved.corrupt||textOnly&&saved.request?.args.attachmentIds!==undefined){setCorruptRecovery(true);return}
  if(saved.request){
   request.current=saved.request;
   setLocked(true);
   if(hasFields&&saved.request.args?.values&&typeof saved.request.args.values==='object'){
    // Overlay saved values onto blanks (never schema defaults) so cleared optional selects stay None!
    setFieldValues({...blankFieldValues(fields),...saved.request.args.values});
   }
  }
 },[]);
 const dismissal=useRef(null),currentDismissal=useRef(null),dismissalDescription=useId();
 const dismissalKey=JSON.stringify([state.client?.hostInstanceId,sessionId,q.id,q.revision,q.delivery?.inputId,q.status,q.delivery?.status,reminderDismissed(q),history]);
 const [cleared,setCleared]=useState(false),[clearing,setClearing]=useState(false);
 useLayoutEffect(()=>{
  currentDismissal.current=dismissalKey;setCleared(false);
  return ()=>{currentDismissal.current=null};
 },[dismissalKey]);
 const label=questionLabel(q),fileContext=useMemo(()=>({sessionId,act:dispatch}),[sessionId,dispatch]);
 const editText=(value,richDocument)=>{
  if(corruptRecovery||pending.current||request.current||!live.current||!authCurrent())return;
  setText(value);
  setDocument(richDocument);setChoice(null);
  try{writeQuestionDraft(storage,draftKey,legacyKey,value);setDraftWarning('')}
  catch{setDraftWarning('This browser could not retain the answer draft across reload. Keep this page open.')}
 };
 const editField=(fieldId,value)=>{
  if(corruptRecovery||pending.current||request.current||!live.current||!authCurrent())return;
  const next={...fieldValues,[fieldId]:value};
  setFieldValues(next);
  setFieldErrors(current=>{if(!hasOwn(current,fieldId))return current;const copy={...current};delete copy[fieldId];return copy;});
  try{writeQuestionFieldDraft(storage,draftKey+':fields',next);setDraftWarning('')}
  catch{setDraftWarning('This browser could not retain the answer draft across reload. Keep this page open.')}
 };
 useEffect(()=>{if(q.status!=='pending')try{for(const key of [draftKey,legacyKey,draftKey+':fields',draftKey+':answer',...(!textOnly?[draftKey+':uploads']:[])])storage?.removeItem(key)}catch{}},[q.status,draftKey,legacyKey,textOnly]);
 async function submit(event,optionId='',confirmedChoice=false,overrideText){
  event?.preventDefault();if(corruptRecovery||malformedFields||pending.current||!live.current||!authCurrent())return;
  let answer;
  if(!request.current){
   if(hasFields){
    const checked=validateFieldValues(fields,fieldValues);
    if(!checked.ok){setFieldErrors(checked.errors);return;}
    setFieldErrors({});
    answer={values:checked.values};
   }else{
    const files=media.controller.getSnapshot();
    if(!textOnly&&q.allowFreeText&&(files.corrupt||!files.ready||files.loading||files.rows.length))return;
    const flushed=!optionId&&overrideText===undefined?answerFlush.current?.():null;
    const currentText=typeof overrideText==='string'?overrideText:flushed&&typeof flushed.text==='string'?flushed.text:text;
    if(optionId&&(currentText.trim()||!textOnly&&media.items.length)&&!confirmedChoice){setChoice(optionId);return;}
    if(!optionId&&(!q.allowFreeText||questionTextLength(currentText)>QUESTION_TEXT_LIMIT||!currentText.trim()&&(textOnly||!media.items.length)))return;
    if(!optionId&&currentText!==text)editText(currentText,document);
    answer=optionId?{optionId}:{text:currentText,...(!textOnly&&media.items.length?{attachmentIds:media.items.map(file=>file.id)}:{})};
   }
  }
  // Keep the same command after a lost reply. Closed revisions also prevent
  // duplicate delivery after reload or submission from a second device.
  if(!request.current)request.current={args:{sessionId,id:q.id,expectedRevision:q.revision,...answer},id:crypto.randomUUID()};
  const submitted=request.current;
  try{storage?.setItem(draftKey+':answer',JSON.stringify(submitted))}catch{setDraftWarning('This browser could not retain answer confirmation across reload. Keep this page open.')}
  const settleFocus=onAnswerStart?.(form.current,submitted.args,scope);
  setLocked(true);
  pending.current=true;setBusy(true);setError('');
  try{const result=await dispatch('question.answer',submitted.args,{id:submitted.id,propagateError:true});if(!result?.accepted)throw Object.assign(Error(result?.error||'The answer could not be confirmed.'),{accepted:result?.accepted,requestPath:'/api/actions'});settleFocus?.(true)}
  catch(error){
   settleFocus?.(false);
   // A confirmed dirty-view rejection recorded no answer. A later explicit
   // click after finishing the edit is a new attempt, not a lost-reply replay.
   if(!live.current||!authCurrent())return;
   if(!submitted.uncertain&&questionActionRefused(error)){
    request.current=null;setLocked(false);try{storage?.removeItem(draftKey+':answer')}catch{}
   }else{submitted.uncertain=true;try{storage?.setItem(draftKey+':answer',JSON.stringify(submitted))}catch{}}
   setError(error.message||'The answer could not be confirmed. Your choice is kept.');
  }
  finally{pending.current=false;if(live.current)setBusy(false)}
 }
 async function skip(){
  if(corruptRecovery||pending.current||request.current||mediaPending||!live.current||!authCurrent())return;pending.current=true;setBusy(true);setError('');
  try{const result=await dispatch('question.cancel',{sessionId,id:q.id,expectedRevision:q.revision,reason:'Skipped by the user'});if(!result?.accepted)throw Error(result?.error||'The question was not cancelled.')}
  catch(error){setError(error.message)}finally{pending.current=false;setBusy(false)}
 }
 async function checkDelivery(){
  if(pending.current)return;pending.current=true;setBusy(true);setError('');setDeliveryNote('');
  try{
   const result=await dispatch('conversation.delivery',{sessionId,inputId:q.delivery.inputId});
   if(!result?.accepted)throw Error(result?.error||'Delivery could not be checked.');
   setDeliveryNote(result.result?.delivery==='accepted'?'Amplifier received this answer. It was not sent again.':'Delivery is still unconfirmed. Nothing was sent again; other work can continue.');
  }catch(error){setError(error.message||'Delivery could not be checked. Nothing was sent again.')}
  finally{pending.current=false;setBusy(false)}
 }
 async function clearReminder(){
  if(pending.current||currentDismissal.current!==dismissalKey||history||reminderDismissed(q)||q.status!=='answered'||!['unknown','rejected'].includes(q.delivery?.status)||!q.delivery?.inputId)return;
  const args={sessionId,id:q.id,expectedRevision:q.revision,inputId:q.delivery.inputId};
  const key=JSON.stringify(args);
  if(dismissal.current?.key!==key)dismissal.current={key,id:crypto.randomUUID()};
  pending.current=true;setBusy(true);setClearing(true);setError('');
  try{
   const result=await dispatch('question.dismiss',args,{id:dismissal.current.id,propagateError:true});
   if(currentDismissal.current!==dismissalKey)return;
   if(result?.accepted!==true)throw Object.assign(Error(result?.error||'The reminder could not be cleared.'),{accepted:result?.accepted});
   // Only the host's durable marker moves a card to history, never a local mute.
   setCleared(true);
  }catch(error){
   if(currentDismissal.current===dismissalKey){
    if(error.accepted===false)dismissal.current=null;
    setError(error.message||'Clearing the reminder could not be confirmed. The saved answer was not sent again.');
   }
  }finally{pending.current=false;setBusy(false);setClearing(false)}
 }
 const delivery=q.delivery?.status;
 const original=<>
  <Markdown text={q.prompt} className="a-question-prompt" userContent fileContext={fileContext}/>
  <Markdown text={q.dependency} className="a-caption a-question-dependency" userContent fileContext={fileContext}/>
 </>;
 const answerEditor=<QuestionCompose label={`Your answer: ${label} (${q.id})`} text={text} document={document} onChange={editText} onSend={flushedText=>submit(undefined,'',false,flushedText)} busy={busy} locked={locked} unavailable={!scope.authenticated||corruptRecovery} media={textOnly?null:media} flushRef={answerFlush}/>;
 return <details className="a-question-item" open={history?undefined:true}>
  <summary className="a-question-summary" hidden={!history} aria-label={`${q.status==='answered'?'Answered':'Closed'} question: ${label}`}>
   <strong>{q.status==='answered'?'Answered':'Closed question'}</strong>
   <span><ReactMarkdown allowedElements={['strong','em','del','code','br']} unwrapDisallowed skipHtml>{q.answer?.text||q.prompt}</ReactMarkdown></span>
  </summary>
  <article className="a-question a-interaction-card" data-attention={q.status==='pending'?'pending':undefined} aria-label={`Question ${q.id}`} data-question-id={q.id}>
  <div className="a-question-kind a-interaction-kind">{q.status==='pending'?(q.required?'Your answer is needed':'Optional question'):q.status==='answered'?'Answered':'Closed question'}</div>
  {q.status==='pending'?<div key="prompt">{original}</div>:<div key="answer" className="a-question-result" role="status">
   {q.status==='answered'?<><strong>Your answer:</strong>{hasFields&&q.answer?.values&&typeof q.answer.values==='object'&&!Array.isArray(q.answer.values)?<QuestionFieldsSummary fields={fields} values={q.answer.values}/>:<Markdown text={q.answer.text} userContent fileContext={fileContext}/>}<AttachmentStrip items={q.answer.attachments} act={dispatch} sessionId={sessionId}/><small>{delivery==='accepted'?'Answer saved and delivered to Amplifier.':delivery==='sending'?'Answer saved. Confirming delivery…':delivery==='rejected'?'Answer saved; not delivered.': 'Answer saved. Delivery is unconfirmed; it has not been sent again.'}</small>{q.delivery?.message&&delivery!=='accepted'&&<p>{q.delivery.message}</p>}</>:<small>{q.status==='superseded'?'Replaced by a newer question.':'Question cancelled without an answer.'}</small>}
   {reminderDismissed(q)&&<p className="a-caption">Reminder cleared. The saved answer and delivery status are kept.</p>}
   {q.status==='answered'&&delivery==='unknown'&&q.delivery?.inputId&&<div className="a-dialog-actions"><button type="button" className="a-soft" disabled={busy} onClick={checkDelivery}>{busy&&!clearing?'Checking delivery…':'Check delivery'}</button></div>}
   {!history&&!reminderDismissed(q)&&q.status==='answered'&&['unknown','rejected'].includes(delivery)&&q.delivery?.inputId&&<>
    <p id={dismissalDescription} className="a-caption">Clear this reminder to keep the answer in history. Delivery status stays unchanged; nothing is sent again.</p>
    <div className="a-dialog-actions"><button type="button" className="a-soft" data-action="question.dismiss" aria-describedby={dismissalDescription} disabled={busy||cleared} onClick={clearReminder}>{cleared?'Reminder cleared':busy?'Please wait…':'Clear reminder'}</button></div>
   </>}
   {deliveryNote&&delivery!=='accepted'&&<p>{deliveryNote}</p>}
  </div>}
  {!!q.artifacts?.length&&<div key="review-artifacts" className="a-question-artifacts" aria-label="Documents for this decision">{q.artifacts.map(ref=><ReviewArtifact key={`${ref.id}:${ref.version}`} reference={ref} question={q} state={state} dispatch={dispatch}
   onExpandedChange={expanded=>onPreviewChange(q.id,`${ref.id}:${ref.version}`,expanded)}/>)}</div>}
  {q.status==='pending'?<form key="decision" ref={form} onSubmit={event=>submit(event)} aria-label={`Answer: ${label}`}>
   <fieldset disabled={busy||!scope.authenticated||corruptRecovery||malformedFields}><legend className="a-sr-only">{label}</legend>
    {malformedFields
     ?<p role="alert">This structured question could not be validated. No answer can be sent.</p>
     :hasFields
      ?<QuestionFieldsForm questionId={q.id} fields={fields} values={fieldValues} errors={fieldErrors} locked={locked} disabled={busy||!scope.authenticated||corruptRecovery} onChange={editField} onSubmit={submit}/>
      :<>
      {q.options.map((choice,index)=><div key={choice.id}>
       <button type="button" className="a-question-option" data-action="question.answer" disabled={locked||mediaPending} aria-describedby={choice.description?`${q.id}-choice-${index}-description`:undefined} onClick={event=>submit(event,choice.id)}>
        <strong><ReactMarkdown allowedElements={['strong','em','del','code','br']} unwrapDisallowed skipHtml>{choice.label}</ReactMarkdown></strong>
       </button>
       {choice.description&&<div id={`${q.id}-choice-${index}-description`} className="a-question-option-description"><Markdown text={choice.description} userContent fileContext={fileContext}/></div>}
      </div>)}
      {q.allowFreeText&&(q.options.length?<details className="a-question-alternative" open={alternativeOpen} onToggle={event=>setAlternativeOpen(event.currentTarget.open)}>
       <summary>Write a different answer</summary><div className="a-question-disclosure-body a-disclosure-with-rail"><DisclosureRail/>{answerEditor}</div>
      </details>:answerEditor)}
      {choice&&!locked&&<div role="status" className="a-question-choice-confirm"><p>{textOnly?'Use this option instead of your written answer?':'Use this option instead of your written answer and its files?'}</p><button type="button" className="a-primary" disabled={mediaPending} onClick={event=>submit(event,choice,true)}>Use selected option</button><button type="button" className="a-soft" onClick={()=>setChoice(null)}>Keep writing</button></div>}
      {locked&&(!q.allowFreeText||!alternativeOpen&&q.options.length>0)&&<button type="button" className="a-primary" onClick={()=>submit()}>Confirm saved answer</button>}
     </>}
   </fieldset>
   {!q.required&&<div className="a-dialog-actions"><button className="a-soft" type="button" data-action="question.cancel" disabled={busy||locked||mediaPending} onClick={skip}>Skip question</button></div>}
  </form>:<details key="original" className="a-question-original">
   <summary>Original question &amp; provenance</summary><div className="a-question-disclosure-body a-disclosure-with-rail"><DisclosureRail/>{original}
   {q.answer&&<p className="a-caption">Answer to question revision {q.answer.questionRevision}.</p>}
   </div>
  </details>}
  {error&&<p role="alert">{error}</p>}
  {draftWarning&&<p role="status">{draftWarning}</p>}
  {corruptRecovery&&<p role="alert">Saved answer recovery could not be validated. The original records are kept; no answer was retried.</p>}
  {textOnly&&(media.corrupt||media.rows.length>0)&&<p role="status">Earlier file recovery records are kept for their original question. This agent accepts text-only answers; no file operation was retried or discarded.</p>}
 </article></details>;
}

export function activeQuestions(session){
 return (session?.questions||[]).filter(q=>q.status==='pending'||q.status==='answered'&&q.delivery?.status!=='accepted'&&!reminderDismissed(q));
}

export function Questions({session,state={},dispatch,history=false,reviewState,onAnswerStart}){
 const authentication=useQuestionAuthentication();
 const localReviews=useState({}),[previews,setPreviews]=reviewState||localReviews,owner=useId();
 useEffect(()=>()=>setPreviews(current=>Object.fromEntries(Object.entries(current).filter(([,entry])=>entry.owner!==owner))),[setPreviews,owner]);
 const onPreviewChange=(questionId,reference,expanded)=>setPreviews(current=>{
  const references={...current[questionId]?.references,[reference]:expanded},next={...current};
  if(Object.values(references).some(Boolean))next[questionId]={owner,references};
  else delete next[questionId];
  return next;
 });
 const active=activeQuestions(session);
 // Preserve a mounted review through answer/delivery/status updates. A late
 // renderer dirty report still has its editor; closing the review lets the
 // completed card leave the active surface. Status is not content identity.
 const questions=(session?.questions||[]).filter(q=>previews[q.id]
  ?previews[q.id].owner===owner
  :history?!active.includes(q):active.includes(q));
 if(!questions.length)return null;
 const textOnly=isExternalOnlyConversation(session);
 const cards=questions.map(q=><QuestionCard key={JSON.stringify([questionComposeScope(state,session.id,q,clientResume(),authentication),textOnly])} question={q} sessionId={session.id} textOnly={textOnly} state={state} dispatch={dispatch} onPreviewChange={onPreviewChange} history={history} onAnswerStart={onAnswerStart}/>);
 return history?<details className="a-question-history"><summary>Answers and closed questions ({questions.length})</summary><div className="a-questions">{cards}</div></details>:<section tabIndex={-1} className="a-questions" data-part="questions" data-pending={onAnswerStart&&questions.some(q=>q.status==='pending')||undefined} aria-label={onAnswerStart&&questions.length===1?`Question: ${questionLabel(questions[0])}`:'Questions for you'}>{cards}</section>;
}
