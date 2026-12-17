import React, {useState} from 'react';
import {externalParticipants} from './external-participants';

const tokens = new Intl.NumberFormat();
const validCount = value => Number.isSafeInteger(value) && value >= 0;
const turnFields = [
 ['inputTokens', 'Input'],
 ['outputTokens', 'Output'],
 ['cachedReadTokens', 'Cache read'],
 ['cachedWriteTokens', 'Cache write'],
];

export function ExternalAgentUsage({session, act}){
 const participants = externalParticipants(session);
 return participants.map(({id, label, contextUsage, turnUsage, resolveAttemptUsage}) => {
  const context = validCount(contextUsage?.used) && validCount(contextUsage?.size) && contextUsage.size > 0;
  const cost = contextUsage?.cost;
  const estimate = Number.isFinite(cost?.amount) && cost.amount >= 0 && /^[A-Z]{3}$/.test(cost.currency)
   ? new Intl.NumberFormat(undefined, {style:'currency', currency:cost.currency, maximumFractionDigits:6}).format(cost.amount)
   : null;
  const counts = turnFields.filter(([key]) => validCount(turnUsage?.[key]));
  if(!context && !estimate && !counts.length && !resolveAttemptUsage)return null;
  return <section key={id} aria-label={participants.length > 1 ? `${label || id} usage` : 'Agent usage'}>
   <h3>{participants.length > 1 ? `${label || id} usage` : 'Agent usage'}</h3>
   {context && <p>Context usage {tokens.format(contextUsage.used)} of {tokens.format(contextUsage.size)} tokens</p>}
   {estimate && <p>Estimated session cost {estimate}</p>}
   {!!counts.length && <>
    <h4>Last reported prompt</h4>
    <dl>{counts.map(([key, name]) => <React.Fragment key={key}>
     <dt>{name}</dt><dd>{tokens.format(turnUsage[key])} tokens</dd>
    </React.Fragment>)}</dl>
   </>}
   {resolveAttemptUsage && <AttemptUsage key={session.id + '/' + id}
    sessionId={session.id} participantId={id} act={act}/>}
  </section>;
 });
}

function AttemptUsage({sessionId, participantId, act}){
 const [usage, setUsage] = useState(null);
 const [busy, setBusy] = useState(false);
 const [error, setError] = useState(false);
 async function read(){
  setBusy(true);
  setError(false);
  setUsage(null);
  try{
   const response = await act('conversation.resolveAttemptUsage', {sessionId, participantId});
   if(!response?.accepted || !response.result?.attemptId)throw Error();
   setUsage(response.result);
  }catch{
   setError(true);
  }finally{
   setBusy(false);
  }
 }
 const rows = [['input','Input'], ['output','Output'], ['cache_read','Cache read'], ['cache_write','Cache write']];
 return <div>
  <h4>Resolve Attempt usage</h4>
  <button type="button" className="a-link" disabled={busy} onClick={read}>
   {busy ? 'Reading Attempt usage…' : usage ? 'Refresh Attempt usage' : 'Read Attempt usage'}
  </button>
  {error && <p role="alert">Resolve usage could not be read for this Attempt.</p>}
  {usage && <>
   {usage.measurement === 'partial' && <p>Resolve recorded partial token usage.</p>}
   <dl>{rows.map(([key, label]) => <React.Fragment key={key}>
    <dt>{label}</dt><dd>{validCount(usage.tokens?.[key]) ? tokens.format(usage.tokens[key]) + ' tokens' : 'Unavailable'}</dd>
   </React.Fragment>)}</dl>
   {usage.estimates?.map(({amount, currency, coverage}) => <p key={currency}>
    {coverage === 'partial' ? 'Partial estimated Attempt cost' : 'Estimated Attempt cost'} {amount} {currency}
   </p>)}
  </>}
 </div>;
}
