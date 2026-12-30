import React,{useEffect,useId,useMemo,useRef,useState} from 'react';
import {RefreshCw,Layers,ArrowLeft,ChevronDown,ChevronUp,Code2,ArrowDownWideNarrow,ListOrdered} from 'lucide-react';
import {CopyDetail} from './navigation-details';
import {CopyControl} from './block-copy';
import {CanvasDetailsButton} from './canvas-controls';
import {detectFormat,FormattedBody} from './context-inspector-format';
import './context-inspector.css';

const colors={
 instructions:'#7c5fd4',
 tooldefs:'#b85090',
 conversation:'#2b82c4',
 media:'#5a7d8c',
 summary:'#229280',
 reminders:'#c08030',
 tools:'#b85090',
};
const SOURCE_LABELS={
 provider_budget:'Provider preflight',
 provider_defaults:'Model metadata',
 provider_count:'Provider count',
 mounted_context:'Mounted context',
 request:'Request option',
};
const REASON_CODES={
 captured_exact_model:'Provider metadata captured for this exact model.',
 different_default_model:'Provider defaults describe a different model; no exact-model window was reported by preflight.',
 contradictory_provider_default:'Provider default window was smaller than the captured input allowance and was rejected.',
 no_model_window:'The provider did not report a model window.',
 provider_input_allowance:'Captured provider input allowance; not the model context window.',
 captured_reserve:'Captured output reservation.',
 no_output_reserve:'No output reservation was reported by preflight or set on the host request. A model output maximum is not a reservation.',
 mounted_context_budget:'Mounted context configuration at capture.',
 automatic_context_policy:'Automatic boundary compaction policy; no fixed token limit configured.',
 mounted_compaction_threshold:'Configured budget × configured summarize trigger at capture.',
 automatic_compaction_threshold:'No fixed compaction threshold exposed at capture; context policy is automatic.',
 preflight_count:'Existing preflight count, separate from final reported usage.',
 no_count_receipt:'The provider decision did not contain a provider-count receipt.',
 provider_fit_decision:'Existing provider fit decision, not the local text heuristic.',
 captured:'The provider budget decision did not report this field.',
 not_reported:'The provider returned no usable budget decision for this input.',
 binding_bounded:'Preflight was observed, but request fingerprinting exceeded its observation allowance.',
 binding_unsupported:'Preflight was observed, but request options contained an unsupported representation.',
 request_changed:'The request or options changed after preflight; that count is not evidence for this captured request.',
 not_captured:'No preflight observation was retained for this request.',
 unmatched_preflight:'Preflight was observed, but no candidate matched this dispatch.',
 unsupported:'This mounted provider does not support preflight budget decisions.',
 ambiguous:'More than one identical preflight candidate was retained; no unique association was proven.',
 ticket_unavailable:'The fitted-owner ticket became unavailable or was superseded.',
};
const UNAVAILABLE_CODES={
 not_recorded:'Request text was not recorded.',
 recording_consent_off:'Request text is not available under current recording consent.',
 item_size_bound:'Item exceeds the per-item body storage limit; exact character and token size are preserved.',
 oversized_schema:'Schema unavailable within the observation allowance.',
 opaque_compaction:'Provider-owned opaque compacted state; not inspectable.',
 media_metadata_only:'Media attachment metadata only; raw binary media is not stored.',
 thinking_metadata_only:'Thinking/reasoning block metadata only; raw reasoning content is not stored.',
 opaque_block:'Provider-owned opaque block; not recorded or sized.',
 tool_args_unattributed:'Structured call arguments were not attributed in this capture.',
 metadata_bound:'Message metadata exceeded the observation allowance.',
 unsupported_message:'Unsupported message representation.',
};

const numeric=value=>Number.isFinite(value)&&value>=0;
const fmt=value=>numeric(value)?value.toLocaleString():'Unavailable';
const plural=(count,one,many=one+'s')=>`${fmt(count)} ${count===1?one:many}`;
const percent=(part,total)=>numeric(part)&&total>0?`${(100*part/total).toFixed(1)}%`:'Unavailable';
const sourceName=item=>{
 const label=item.sourceLabel||item.label||'Captured item',logical=label.split(' → ')[0].replace(/^@[^:]+:/,'');
 return logical.startsWith('__unified_')?label.split(/[\\/]/).at(-1):logical.includes('/')?logical.split(/[\\/]/).at(-1):logical;
};
const sourceSummary=item=>(item.sourceLabel||'').split(' → ')[0];
const humanSource=source=>source?SOURCE_LABELS[source]||source.replaceAll('_',' '):null;
const unavailableReason=item=>item?.bodyUnavailable||UNAVAILABLE_CODES[item?.bodyUnavailableCode]||'Captured content is unavailable.';
const evidenceText=(call,key,value)=>{
 const ev=call?.limitEvidence?.[key];
 if(ev?.reason)return ev.reason;
 if(ev?.reasonCode&&REASON_CODES[ev.reasonCode])return REASON_CODES[ev.reasonCode];
 return numeric(value)?'Captured with this request.':'Not captured for this request; current settings are not historical evidence.';
};
const maintenanceSummary=info=>{
 if(!info)return null;
 if(info.status==='unavailable')return {tone:'muted',text:'Worker inactive'};
 if(info.status==='inspection_timeout')return {tone:'warn',text:'Status timed out'};
 if(info.status==='unsupported')return {tone:'muted',text:'Unsupported'};
 const m=info.maintenance||{};
 if(m.activeAttempt)return {tone:'warn',text:`Compacting (${m.activeAttempt.phase||'running'})`};
 if(m.lastCompleted?.outcome==='failed')return {tone:'warn',text:'Last compaction failed'};
 if(m.lastCompleted?.checkpointPublished)return {tone:'ok',text:'Checkpoint active · idle'};
 return {tone:'ok',text:'Idle'};
};

export function ContextLimits({call}){
 const limits=call.limits||{},budget=call.budget||{},groups=new Map();
 const labels={not_captured:'Not captured',not_reported:'Not reported',unsupported:'Unsupported',automatic:'Automatic',binding_bounded:'Association bounded',binding_unsupported:'Association unsupported',ambiguous:'Ambiguous',request_changed:'Request changed',unmatched_preflight:'Not associated',ticket_unavailable:'Unavailable'};
 const fields=[
  ['modelWindow','Model window',limits.modelWindow],
  ['requestInputAllowance','Input allowance',limits.requestInputAllowance],
  ['reservedOutput','Output reserve',limits.reservedOutput],
  ['configuredContextBudget','Configured budget',limits.configuredContextBudget],
  ['compactionThreshold','Compaction threshold',limits.compactionThreshold],
  ['providerCount','Provider count receipt',budget.measurement?.input_tokens],
  ['providerEstimate','Provider fit estimate',budget.estimated_input_tokens],
 ];
 for(const [field,name,value] of fields){
  const evidence=call.limitEvidence?.[field];
  // Hide retired legacy fields only when the new backend explicitly omitted them
  // (limits object present with other limits, and neither value nor evidence for these legacy keys).
  const isLegacyUnset=(field==='configuredContextBudget'||field==='compactionThreshold')
   &&value==null&&evidence==null&&call.limitEvidence!=null&&Object.keys(call.limitEvidence).length>0;
  if(isLegacyUnset)continue;
  const reason=evidenceText(call,field,value);
  const status=numeric(value)?fmt(value):labels[evidence?.status]||(['requestInputAllowance','providerCount','providerEstimate'].includes(field)?labels[call.budgetStatus]:null)||'Unknown';
  const key=numeric(value)?field:`${status}:${reason}`;
  const group=groups.get(key)||{names:[],status,reason,source:humanSource(evidence?.source)};
  group.names.push(name);
  groups.set(key,group);
 }
 return <dl className="a-context-facts">{[...groups].map(([key,group])=><React.Fragment key={key}><dt>{group.names.join(' · ')}</dt><dd><strong>{group.status}</strong><small>{group.reason}{group.source&&<> Source: {group.source}.</>}</small></dd></React.Fragment>)}</dl>;
}

// Client-local navigation only, never retained prompt bodies or shared state.
const selections=new Map();

function Share({value,total,label}){
 return <span className="a-context-share"><strong>{percent(value,total)}</strong> {label}</span>;
}

export function ContextEntry({act,session}){
 if(!session)return null;
 return <button className="a-context-entry" type="button" onClick={()=>openContextInspector(act,session)}><Layers/><span><strong>Context inspector</strong><small>Last observed request · usage &amp; contents</small></span></button>;
}
export const openContextInspector=(act,session)=>act('canvas.show',{kind:'context-inspector',sessionId:session.id});

export function ContextInspector({session,act,open}){
 const [result,setResult]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [view,setView]=useState('explorer'); // 'explorer' | 'diagnostics'
 const [category,setCategory]=useState(null),[query,setQuery]=useState(''),[filter,setFilter]=useState('all'),[sortBy,setSortBy]=useState('size');
 const [selected,setSelected]=useState(null),[body,setBody]=useState(null),[bodyBusy,setBodyBusy]=useState(false),[bodyError,setBodyError]=useState('');
 const [rawOverride,setRawOverride]=useState(null); // null = auto, true = raw, false = formatted
 const [maintenance,setMaintenance]=useState(null);
 const [summaryExpanded,setSummaryExpanded]=useState(false),[measureExpanded,setMeasureExpanded]=useState(false),summaryId=useId(),measureId=useId();
 const requestEpoch=useRef(0),requestPending=useRef(false),bodyEpoch=useRef(0),readerTitle=useRef(null),reader=useRef(null),itemList=useRef(null),search=useRef(null),initial=useRef(selections.get(session.id)),pageOffset=useRef(0),returnItem=useRef(null),pageSizeRef=useRef(6000);

 const read=async args=>{
  const response=await act('context.inspect',{sessionId:session.id,...args});
  if(response?.accepted===false)throw Error(response.error?.message||response.error||'Request inspection failed.');
  if(!response?.result)throw Error('No inspection result was returned.');
  return response.result;
 };

 const loadMaintenance=()=>{
  let alive=true;
  act('context.maintenance.status',{sessionId:session.id}).then(res=>{
   if(alive&&res?.accepted!==false&&res?.result)setMaintenance(res.result);
  }).catch(()=>{});
  return()=>{alive=false};
 };

 const select=async(item,offset=0,exactCallId)=>{
  const epoch=++bodyEpoch.current,callId=exactCallId||result?.selected?.callId;pageOffset.current=offset;
  setSelected(item);setBody(null);setBodyError('');setRawOverride(null);setBodyBusy(!!item.bodyAvailable);
  if(!item.bodyAvailable){setBodyBusy(false);return}
  try{
   const next=await read({callId,itemId:item.id,offset});
   if(epoch===bodyEpoch.current){
    if(numeric(next.endOffset)&&numeric(next.offset)&&next.endOffset>next.offset&&next.nextOffset!=null){
     pageSizeRef.current=next.endOffset-next.offset;
    }
    setBody(next);
    readerTitle.current?.focus({preventScroll:true});
   }
  }
  catch(err){if(epoch===bodyEpoch.current)setBodyError(err.message)}
  finally{if(epoch===bodyEpoch.current)setBodyBusy(false)}
 };

 const refresh=async(callId,restore)=>{
  if(requestPending.current)return;requestPending.current=true;
  const epoch=++requestEpoch.current;++bodyEpoch.current;setBusy(true);setError('');setBodyBusy(false);
  try{
   const next=await read(callId?{callId}:{});
   if(epoch!==requestEpoch.current)return;
   setResult(next);setSelected(null);setBody(null);setBodyError('');setRawOverride(null);
   setCategory(restore?.category||null);setQuery(restore?.query||'');setFilter('all');
   if(restore?.view==='diagnostics')setView('diagnostics');
   pageOffset.current=0;
   if(restore?.itemId!=null){
    const item=next.items?.find(i=>i.id===restore.itemId);
    if(item)select(item,restore.offset||0,next.selected?.callId);
   }
  }
  catch(err){if(epoch===requestEpoch.current)setError(err.message)}
  finally{if(epoch===requestEpoch.current){requestPending.current=false;setBusy(false)}}
 };

 useEffect(()=>{
  refresh(initial.current?.callId,initial.current);
  const cancelMaint=loadMaintenance();
  return()=>{++requestEpoch.current;++bodyEpoch.current;cancelMaint()};
 },[session.id]);

 useEffect(()=>{
  if(!result?.selected)return;
  selections.delete(session.id);
  selections.set(session.id,{callId:result.selected.callId,category,query,view,itemId:selected?.id,offset:pageOffset.current});
  if(selections.size>16)selections.delete(selections.keys().next().value);
 },[session.id,result,category,query,view,selected,body]);

 useEffect(()=>{if(selected){reader.current?.scrollTo({top:0});readerTitle.current?.focus({preventScroll:true})}},[selected?.id,body?.offset]);
 useEffect(()=>{itemList.current?.scrollTo({top:0})},[result?.selected?.callId,category,query,filter,sortBy]);
 useEffect(()=>{setSummaryExpanded(false);setMeasureExpanded(false)},[selected?.id]);

 const choose=id=>{setCategory(id);setView('explorer');setSelected(null);setBody(null);setRawOverride(null);++bodyEpoch.current;setBodyBusy(false);setBodyError('')};
 const back=()=>{
  const id=selected?.id;setSelected(null);setBody(null);setRawOverride(null);++bodyEpoch.current;setBodyBusy(false);
  requestAnimationFrame(()=>{
   const target=returnItem.current?.isConnected&&returnItem.current.dataset.itemId===String(id)?returnItem.current:[...(itemList.current?.querySelectorAll('[data-item-id]')||[])].find(node=>node.dataset.itemId===String(id));
   (target||search.current)?.focus({preventScroll:true});
   target?.scrollIntoView({block:'nearest',behavior:'instant'});
  });
 };

 const manifest=result?.manifest||{},call=result?.selected,limits=call?.limits||{},budget=call?.budget||{},usage=call?.usage||{};
 const total=manifest.estimatedTextTokens,categories=manifest.categories||[],items=result?.items||[];
 const omittedStats=manifest.omittedStats||null;
 const omittedTokens=numeric(omittedStats?.tokens)?omittedStats.tokens:0;
 const barTotal=(numeric(total)?total:0)+omittedTokens;
 const group=categories.find(c=>c.id===category),itemGroup=categories.find(c=>c.id===selected?.category);

 const redactedCount=useMemo(()=>items.filter(i=>i.redacted).length,[items]);
 const unsizedCount=useMemo(()=>items.filter(i=>!numeric(i.tokens)).length,[items]);

 const shown=useMemo(()=>{
  const q=query.trim().toLowerCase();
  const filtered=items.filter(i=>{
   if(category&&i.category!==category)return false;
   if(filter==='redacted'&&!i.redacted)return false;
   if(filter==='unsized'&&numeric(i.tokens))return false;
   if(q&&!`${i.label||''} ${i.sourceLabel||''} ${i.toolName||''}`.toLowerCase().includes(q))return false;
   return true;
  });
  if(sortBy==='size')return [...filtered].sort((a,b)=>(numeric(b.tokens)?b.tokens:-1)-(numeric(a.tokens)?a.tokens:-1));
  return filtered;
 },[items,category,filter,query,sortBy]);

 const topConsumers=useMemo(()=>[...items].filter(i=>numeric(i.tokens)&&i.tokens>0).sort((a,b)=>b.tokens-a.tokens).slice(0,5),[items]);
 const maxShownTokens=useMemo(()=>Math.max(1,...shown.map(i=>numeric(i.tokens)?i.tokens:0)),[shown]);
 const maxCatTokens=useMemo(()=>Math.max(1,...categories.map(c=>numeric(c.tokens)?c.tokens:0)),[categories]);

 // Capacity metrics
 const input=usage.grossInputTokens??usage.inputTokens;
 const cached=numeric(usage.cacheReadTokens)?usage.cacheReadTokens:null;
 const window=limits.modelWindow,allowance=limits.requestInputAllowance,reserve=limits.reservedOutput;
 const independentReserve=budget.input_limit_independent_of_output===true;
 const knownWindow=numeric(window)&&window>0;
 const knownAllowance=numeric(allowance)&&allowance>0;
 // Show allowance utilization bar honestly when modelWindow is unknown but allowance is known.
 const barDenom=knownWindow?window:knownAllowance?allowance:null;
 const usingAllowanceBar=!knownWindow&&knownAllowance;
 const remaining=knownWindow&&numeric(input)?(independentReserve?window-input:numeric(reserve)?window-input-reserve:null):null;
 const allowanceRemaining=usingAllowanceBar&&numeric(input)?allowance-input:null;
 const capacityBalance=remaining==null?'remaining unknown':remaining<0?`${fmt(-remaining)} over window`:`${fmt(remaining)} remaining`;
 // Show a vertical allowance tick ONLY when allowance is genuinely lower than (window - effective reserve).
 const effectiveWindowHeadroom=knownWindow?window-(independentReserve?0:(numeric(reserve)?reserve:0)):null;
 const showAllowanceTick=knownWindow&&knownAllowance&&effectiveWindowHeadroom>0&&allowance<effectiveWindowHeadroom;

 // Previous request delta in the retained ring (requests are newest-first)
 const reqs=result?.requests||[];
 const callIndex=call?reqs.findIndex(r=>r.callId===call.callId):-1;
 const prevReq=callIndex>=0&&callIndex+1<reqs.length?reqs[callIndex+1]:null;
 const prevInput=prevReq?(prevReq.usage?.grossInputTokens??prevReq.usage?.inputTokens):null;
 const deltaInput=numeric(input)&&numeric(prevInput)?input-prevInput:null;

 // Format detection for selected item body
 const detected=useMemo(()=>detectFormat(selected,body?.text),[selected,body?.text]);
 const rawMode=rawOverride===null?detected.autoRaw:rawOverride;
 const canToggleRaw=body?.text!=null&&detected.kind!=='text';

 const maintBadge=maintenanceSummary(maintenance);
 const boundaryText=result?.boundary?(result.boundary.endsWith('.')?result.boundary:`${result.boundary}.`):'';
 const summaryBrief=`${numeric(input)?`${fmt(input)} input`:'Input unknown'} · ${knownWindow?`${fmt(window)} window`:knownAllowance?`${fmt(allowance)} allowance`:'window unknown'}`;

 return <div className="a-context-inspector" data-selected-call={call?.callId||''} data-reading={!!selected&&view==='explorer'} data-view={view} onKeyDown={event=>{if(event.key==='/'&&!['INPUT','TEXTAREA'].includes(event.target.tagName)){event.preventDefault();if(view==='diagnostics'){setView('explorer');requestAnimationFrame(()=>search.current?.focus())}else if(selected&&event.currentTarget.clientWidth<650){back();requestAnimationFrame(()=>search.current?.focus())}else search.current?.focus()}}}>
  <div className="a-context-summary" data-expanded={summaryExpanded}>
   {selected&&view==='explorer'&&<button type="button" className="a-context-summary-toggle" aria-label={summaryExpanded?'Collapse request summary':'Expand request summary'} aria-describedby={`${summaryId}-brief`} aria-expanded={summaryExpanded} aria-controls={summaryId} onClick={()=>setSummaryExpanded(v=>!v)}><span id={`${summaryId}-brief`}>{summaryBrief}</span>{summaryExpanded?<ChevronUp aria-hidden="true"/>:<ChevronDown aria-hidden="true"/>}</button>}
   <div id={summaryId} className="a-context-summary-full">
    <header className="a-context-top">
     <label className="a-context-request">
      <span>Observed request</span>
      <select aria-label="Observed request" value={call?.callId||''} onChange={event=>{if(requestPending.current){event.target.value=call?.callId||'';return}refresh(event.target.value)}} aria-disabled={busy} aria-busy={busy}>
       <option value="">Last completed foreground request</option>
       {reqs.map((r,idx)=>{
        const rIn=r.usage?.grossInputTokens??r.usage?.inputTokens;
        const pIn=idx+1<reqs.length?(reqs[idx+1].usage?.grossInputTokens??reqs[idx+1].usage?.inputTokens):null;
        const d=numeric(rIn)&&numeric(pIn)?rIn-pIn:null;
        return <option value={r.callId} key={r.callId}>{new Date(r.startedAt*1000).toLocaleTimeString()} · {r.phase} · {r.model||'unknown model'}{numeric(rIn)?` · ${fmt(rIn)} in`:''}{d!=null?` (${d>=0?'+':''}${fmt(d)})`:''}</option>;
       })}
      </select>
     </label>
     {call&&<div className="a-context-view-tabs" role="tablist" aria-label="Inspector view">
      <button type="button" role="tab" aria-selected={view==='explorer'} className={view==='explorer'?'is-active':''} onClick={()=>setView('explorer')}>Explorer</button>
      <button type="button" role="tab" aria-selected={view==='diagnostics'} className={view==='diagnostics'?'is-active':''} onClick={()=>setView('diagnostics')}>Limits &amp; diagnostics</button>
     </div>}
     <button type="button" className="a-icon" aria-label="Refresh" title="Refresh retained observation — no model call" onClick={()=>{refresh();loadMaintenance()}} aria-disabled={busy} aria-busy={busy}><RefreshCw/></button>
     <CanvasDetailsButton/>
    </header>
    {error&&<p role="alert">{error} <button type="button" className="a-link" onClick={()=>refresh()}>Try again</button></p>}
    {!result&&busy&&<p role="status">Reading the retained request observation…</p>}
    {call&&<>
     <section className="a-context-capacity" aria-label="Request capacity">
      <div className="a-context-metric"><strong>{numeric(input)?fmt(input):'Unknown'}</strong><span>input tokens<small>provider reported</small></span></div>
      <div className="a-context-window" data-window-known={knownWindow}>
       {knownWindow?<>
        <div className="a-context-window-head">
         <strong>Model window {fmt(window)}</strong>
         {numeric(input)&&remaining!=null&&<span className={remaining<0?'is-over':''}>{capacityBalance}</span>}
        </div>
        {numeric(input)?<>
         <div className="a-context-capacity-track" role="img" aria-label={`${fmt(input)} reported input tokens of ${fmt(window)} model window; output reserve ${fmt(reserve)}${independentReserve?' (independent)':''}; ${capacityBalance}`}>
          <span className="a-context-capacity-inner">
           {cached>0&&<i className="is-cached" style={{width:`${Math.min(100,100*Math.min(cached,input)/window)}%`}} title={`Cached input: ${fmt(cached)} (${percent(cached,input)})`}/>}
           <i className="is-uncached" style={{width:`${Math.min(100,100*Math.max(0,input-(cached||0))/window)}%`}} title={`Uncached input: ${fmt(Math.max(0,input-(cached||0)))}`}/>
           {!independentReserve&&numeric(reserve)&&<b style={{width:`${Math.max(0,Math.min(100-100*input/window,100*reserve/window))}%`}} title={`Output reserve: ${fmt(reserve)}`}/>}
          </span>
          {showAllowanceTick&&<span className="a-context-allowance-tick" style={{left:`${Math.min(100,100*allowance/window)}%`}} title={`Effective input allowance: ${fmt(allowance)} (${percent(input,allowance)} used)`}/>}
         </div>
         <small className="a-context-capacity-sub">
          <span>{percent(input,window)} reported input</span>
          {cached>0&&<span> · {percent(cached,input)} cached</span>}
          <span> · reserve {numeric(reserve)?fmt(reserve):'unknown'}{independentReserve?' (independent)':''}</span>
          {showAllowanceTick&&<span className="is-cap"> · {percent(input,allowance)} of {fmt(allowance)} input allowance</span>}
          {remaining==null&&<span> · {capacityBalance}</span>}
         </small>
        </>:<small>Input usage unavailable. No capacity percentage is inferred.</small>}
       </>:knownAllowance&&numeric(input)?<>
        <div className="a-context-window-head">
         <strong>Model window unknown</strong>
         <span>Input allowance {fmt(allowance)}{allowanceRemaining!=null&&` · ${allowanceRemaining<0?`${fmt(-allowanceRemaining)} over allowance`:`${fmt(allowanceRemaining)} remaining`}`}</span>
        </div>
        <div className="a-context-capacity-track" role="img" aria-label={`Model window unknown; ${fmt(input)} reported input tokens of ${fmt(allowance)} input allowance`}>
         <span className="a-context-capacity-inner">
          {cached>0&&<i className="is-cached" style={{width:`${Math.min(100,100*Math.min(cached,input)/allowance)}%`}} title={`Cached input: ${fmt(cached)}`}/>}
          <i className="is-uncached" style={{width:`${Math.min(100,100*Math.max(0,input-(cached||0))/allowance)}%`}} title={`Uncached input: ${fmt(Math.max(0,input-(cached||0)))}`}/>
         </span>
        </div>
        <small className="a-context-capacity-sub">
         <span>{percent(input,allowance)} of input allowance</span>
         {cached>0&&<span> · {percent(cached,input)} cached</span>}
         <span> · reserve {numeric(reserve)?fmt(reserve):'unknown'}{independentReserve?' (independent)':''}</span>
        </small>
       </>:<>
        <strong>Model window unknown</strong>
        <small>No captured denominator — capacity cannot be calculated.</small>
       </>}
      </div>
     </section>

     <div className="a-context-kpis" aria-label="Request metrics">
      {cached>0&&numeric(input)&&input>0&&<span className="a-context-pill is-ok"><small>Cache hit</small> <strong>{percent(cached,input)}</strong></span>}
      {numeric(usage.outputTokens)&&<span className="a-context-pill"><small>Output</small> <strong>{fmt(usage.outputTokens)}</strong>{numeric(usage.reasoningTokens)&&usage.reasoningTokens>0&&<small> ({fmt(usage.reasoningTokens)} thinking)</small>}</span>}
      {Number.isFinite(usage.costUsd)&&<span className="a-context-pill"><small>Est. cost</small> <strong>${usage.costUsd<0.01?usage.costUsd.toFixed(4):usage.costUsd.toFixed(3)}</strong></span>}
      {deltaInput!=null&&<span className="a-context-pill"><small>Δ prev</small> <strong>{deltaInput>=0?'+':''}{fmt(deltaInput)}</strong></span>}
      {maintBadge&&<span className={`a-context-pill is-${maintBadge.tone}`} title="Current session compaction status (live, not historical request state)"><small>Current session</small> <strong>{maintBadge.text}</strong></span>}
     </div>

     {categories.length>0&&barTotal>0&&<section className="a-context-composition" aria-label="Estimated text composition">
      <div className="a-context-comp-head">
       <span><strong>Captured text composition</strong> · ≈ {fmt(total)} estimated text tokens{omittedTokens>0?` (+ ≈ ${fmt(omittedTokens)} omitted)`:''}</span>
       {manifest.bounded&&<span className="a-context-bounded-tag">Bounded capture</span>}
      </div>
      <div className="a-context-stack" aria-label="Estimated category proportions">
       {categories.filter(c=>c.tokens>0).map(c=><button type="button" key={c.id} className={category&&category!==c.id?'is-dim':''} title={`${c.label}: approximately ${fmt(c.tokens)} tokens, ${percent(c.tokens,barTotal)} of measured text`} aria-label={`${c.label}: ${percent(c.tokens,barTotal)} of known text`} onClick={()=>choose(category===c.id?null:c.id)} style={{width:`${100*c.tokens/barTotal}%`,backgroundColor:colors[c.id]||'#888'}}/>)}
       {omittedTokens>0&&<span className="a-context-stack-omitted" style={{width:`${100*omittedTokens/barTotal}%`}} title={`Omitted by observation bound: ≈ ${fmt(omittedTokens)} tokens (${omittedStats?.items||0} items)`}/>}
      </div>
      <div className="a-context-legend">
       {categories.map(c=><button type="button" key={c.id} aria-pressed={category===c.id} onClick={()=>choose(category===c.id?null:c.id)}><i aria-hidden="true" style={{background:colors[c.id]||'#888'}}/><span>{c.label} <small>{c.tokens>0?`${fmt(c.tokens)} · ${percent(c.tokens,barTotal)}`:`${plural(c.items,'item')}`}</small></span></button>)}
      </div>
     </section>}
    </>}
   </div>
   {selected&&error&&<p className="a-context-summary-error" role="alert">{error} Expand request summary to retry.</p>}
  </div>

  {result&&!call&&<section className="a-context-empty" role="status"><h3>No completed request observation</h3><p>{result.reason||'This runtime has not retained a completed foreground request. Unknown is not zero; saved history cannot prove what was sent.'}</p>{result.latest&&<p>Latest attempt: {result.latest.phase} · {new Date(result.latest.startedAt*1000).toLocaleString()}</p>}<p>Opening this view does not start a model or enable recording.</p></section>}

  {call&&view==='diagnostics'&&<section className="a-context-diagnostics" role="tabpanel" aria-label="Limits and diagnostics">
   <div className="a-context-diag-head">
    <div>
     <h3>{call.model||'Unknown model'} · {call.provider||'Unknown provider'} · {call.phase}</h3>
     <small>{new Date(call.startedAt*1000).toLocaleString()}</small>
     <CopyDetail label="Call ID" value={call.callId}/>
    </div>
    <button type="button" className="a-soft" onClick={()=>setView('explorer')}><ArrowLeft/>Back to Explorer</button>
   </div>
   {result.latest&&result.latest.callId!==call.callId&&<p className="a-context-notice">A newer request is {result.latest.phase}. This view remains bound to the selected request.</p>}
   <h4 className="a-context-diag-section">Window &amp; budget limits (selected request)</h4>
   <ContextLimits call={call}/>
   <h4 className="a-context-diag-section">Usage &amp; cost (selected request)</h4>
   <dl className="a-context-facts">
    <dt>Reported input (gross)</dt><dd><strong>{fmt(input)}</strong><small>Includes cached input and cache writes when supplied.</small></dd>
    <dt>Cache read tokens</dt><dd><strong>{cached!=null?fmt(cached):'Not reported'}</strong><small>{cached!=null&&numeric(input)&&input>0?`${percent(cached,input)} cache hit; cached tokens still occupy context.`:'No cache read tokens reported for this request.'}</small></dd>
    {numeric(usage.cacheWriteTokens)&&<><dt>Cache write tokens</dt><dd><strong>{fmt(usage.cacheWriteTokens)}</strong><small>Prompt tokens written to provider cache.</small></dd></>}
    <dt>Output tokens</dt><dd><strong>{fmt(usage.outputTokens)}</strong><small>{numeric(usage.reasoningTokens)&&usage.reasoningTokens>0?`Includes ${fmt(usage.reasoningTokens)} reasoning tokens.`:'Final completion tokens.'}</small></dd>
    {Number.isFinite(usage.costUsd)&&<><dt>Estimated cost</dt><dd><strong>${usage.costUsd.toFixed(4)}</strong><small>{usage.costType||'reported'} cost for this request.</small></dd></>}
   </dl>
   <h4 className="a-context-diag-section">Current session maintenance (live — not historical)</h4>
   <dl className="a-context-facts">
    <dt>Compaction status</dt><dd><strong>{maintBadge?maintBadge.text:'Unavailable'}</strong><small>Live in-memory state of the mounted context manager for this conversation, independent of the selected historical request.</small></dd>
   </dl>
   <details className="a-context-about">
    <summary>About these measurements &amp; retention</summary>
    <p>Category shares use {manifest.method||'local heuristic'} over known captured text and are separate from provider-reported totals and preflight counts. {manifest.unscaled}</p>
    {manifest.bounded&&<p>The observation reached a size/item bound{omittedStats?.items?` (${plural(omittedStats.items,'item')} omitted${omittedStats.complete===false?', traversal bound reached':''})`:''}; some context is omitted.</p>}
    <p>{boundaryText} Captured source labels do not prove filesystem versions. No current files, drafts, or saved history are reread.</p>
    <p>{result.retention} Body recording: {call.bodyRecording?'enabled at capture; current consent also applies':'off at capture; only generic noncontent measurements retained'}.</p>
   </details>
  </section>}

  {call&&view==='explorer'&&categories.length===0&&<p className="a-context-notice">{manifest.reason||'Category attribution is unavailable for this request.'}</p>}

  {call&&view==='explorer'&&categories.length>0&&<div className="a-context-explore" role="tabpanel" aria-label="Context explorer" data-item-selected={!!selected}>
   <section className="a-context-nav" aria-label="Context categories and items">
    <div className="a-context-nav-head">
     <nav aria-label="Context breadcrumb"><button type="button" className="a-link" onClick={()=>choose(null)}>All categories</button>{group&&<span> / {group.label}</span>}</nav>
     <label>Find item or source<input ref={search} type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search captured items"/></label>
     <div className="a-context-nav-controls">
      <div className="a-context-filters" role="group" aria-label="Filter items">
       <button type="button" className={`a-context-filter ${filter==='all'?'is-active':''}`} aria-pressed={filter==='all'} onClick={()=>setFilter('all')}>All</button>
       {redactedCount>0&&<button type="button" className={`a-context-filter ${filter==='redacted'?'is-active':''}`} aria-pressed={filter==='redacted'} onClick={()=>setFilter('redacted')}>Redacted ({redactedCount})</button>}
       {unsizedCount>0&&<button type="button" className={`a-context-filter ${filter==='unsized'?'is-active':''}`} aria-pressed={filter==='unsized'} onClick={()=>setFilter('unsized')}>Unsized ({unsizedCount})</button>}
      </div>
      <button type="button" className="a-context-sort" onClick={()=>setSortBy(s=>s==='size'?'order':'size')} title="Toggle item sort order">{sortBy==='size'?<><ArrowDownWideNarrow aria-hidden="true"/>Largest</>:<><ListOrdered aria-hidden="true"/>Order</>}</button>
     </div>
     <small role="status">{plural(shown.length,'item')} · shares of ≈ {fmt(total)} known text tokens</small>
    </div>
    <div className="a-context-items" ref={itemList} tabIndex={0} role="region" aria-label="Captured items">
     {!category&&!query&&filter==='all'?<>
      {categories.map(c=><button type="button" className="a-context-category" key={c.id} onClick={()=>choose(c.id)}>
       <div className="a-context-row-main"><i style={{background:colors[c.id]||'#888'}}/><span>{c.label}<small>{plural(c.items,'item')}{c.unknownItems>0?` · ${c.unknownItems} unsized`:''}</small></span><strong>{percent(c.tokens,total)}<small>known text</small></strong></div>
       {c.tokens>0&&<div className="a-context-row-bar"><i style={{width:`${100*c.tokens/maxCatTokens}%`,background:colors[c.id]||'#888'}}/></div>}
      </button>)}
      {topConsumers.length>0&&<>
       <div className="a-context-list-divider">Largest items</div>
       {topConsumers.map(i=><button type="button" key={`top-${i.id}`} className="a-context-item" data-item-id={i.id} aria-pressed={selected?.id===i.id} onClick={event=>{returnItem.current=event.currentTarget;select(i)}}>
        <div className="a-context-row-main"><i className="a-context-item-dot" style={{background:colors[i.category]||'#888'}}/><span className="a-context-item-title">{sourceName(i)}</span><strong className="a-context-item-tok">≈ {fmt(i.tokens)}</strong></div>
        <small>{percent(i.tokens,total)} of known text{i.redacted?' · redacted':''}</small>
        <div className="a-context-row-bar"><i style={{width:`${100*i.tokens/topConsumers[0].tokens}%`,background:colors[i.category]||'#888'}}/></div>
       </button>)}
      </>}
     </>:shown.length?shown.map(i=><button type="button" key={i.id} className="a-context-item" data-item-id={i.id} aria-pressed={selected?.id===i.id} onClick={event=>{returnItem.current=event.currentTarget;select(i)}}>
      <div className="a-context-row-main"><i className="a-context-item-dot" style={{background:colors[i.category]||'#888'}}/><span className="a-context-item-title">{sourceName(i)}</span>{numeric(i.tokens)&&<strong className="a-context-item-tok">≈ {fmt(i.tokens)}</strong>}</div>
      {i.sourceLabel&&<small className="a-context-source-summary" title={sourceSummary(i)}>{sourceSummary(i)}</small>}
      <small>{numeric(i.tokens)?`${percent(i.tokens,total)} of known text`:'Size unavailable'}{i.redacted?' · redacted':''}{!i.bodyAvailable?' · content unavailable':''}</small>
      {numeric(i.tokens)&&i.tokens>0&&<div className="a-context-row-bar"><i style={{width:`${100*i.tokens/maxShownTokens}%`,background:colors[i.category]||'#888'}}/></div>}
     </button>):<p className="a-context-no-match">No matching items. Try another name.</p>}
    </div>
   </section>

   <article ref={reader} className="a-context-reader" role="region" tabIndex={0} aria-label="Captured item reader">
    {!selected?<div className="a-context-reader-empty"><Layers/><h3>Choose a captured item</h3><p>Open a category or pick a top consumer on the left to read its formatted content.</p><p>Unknown sizes are never presented as zero.</p></div>:<>
     <div className="a-context-reader-nav">
      <button type="button" className="a-link" onClick={back}><ArrowLeft/>Back to items</button>
      <h3 ref={readerTitle} tabIndex="-1" title={sourceSummary(selected)||selected.label}>{sourceName(selected)}</h3>
      <div className="a-context-reader-actions">
       {body?.text!=null&&<span className="a-context-fmt-badge">{rawMode?'Raw':detected.label}</span>}
       {selected.redacted&&<span className="a-context-fmt-badge is-redacted">Redacted</span>}
       {body?.text!=null&&<CopyControl text={body.text} compact label={body.nextOffset!=null||body.offset>0?'Copy current page':'Copy captured text'} identity={`${call.callId}:${selected.id}:${body.offset||0}:${body.sha256||''}`}/>}
       {canToggleRaw&&<button type="button" className={`a-icon ${rawMode?'is-active':''}`} aria-label={rawMode?`View formatted (${detected.label})`:'View raw source'} title={rawMode?`View formatted (${detected.label})`:'View raw source'} aria-pressed={rawMode} onClick={()=>setRawOverride(v=>!(v===null?detected.autoRaw:v))}><Code2 aria-hidden="true"/></button>}
      </div>
     </div>
     <div className="a-context-reader-metadata" data-expanded={measureExpanded}>
      <button type="button" className="a-context-measure-toggle a-link" aria-label={measureExpanded?'Hide item measurements':'Show item measurements'} aria-expanded={measureExpanded} aria-controls={measureId} onClick={()=>setMeasureExpanded(v=>!v)}>{numeric(selected.tokens)?`≈ ${plural(selected.tokens,'token')}`:'Size unknown'} · measurements {measureExpanded?<ChevronUp aria-hidden="true"/>:<ChevronDown aria-hidden="true"/>}</button>
      <div id={measureId} className="a-context-measure-full">
       {selected.sourceLabel&&<p className="a-context-source-summary" title={sourceSummary(selected)}>{sourceSummary(selected)}</p>}
       <p className="a-context-reader-measure">{numeric(selected.tokens)?`≈ ${plural(selected.tokens,'token')} · ${selected.method==='sanitized_heuristic'?'sanitized text heuristic':'local heuristic'}`:'Token size unavailable'}</p>
       <div className="a-context-shares"><Share value={selected.tokens} total={itemGroup?.tokens} label="of known text in this category"/><Share value={selected.tokens} total={total} label="of all known text in this request"/></div>
      </div>
     </div>
     {bodyBusy&&<p role="status">Reading selected captured text…</p>}
     {bodyError&&<p role="alert">{bodyError} <button type="button" className="a-link" onClick={()=>select(selected)}>Retry selected item</button></p>}
     {!selected.bodyAvailable&&<p className="a-context-notice">{unavailableReason(selected)} No current file is substituted.</p>}
     {body?.text!=null&&<>
      <FormattedBody item={selected} text={body.text} detected={detected} rawMode={rawMode} onFormatLarge={()=>setRawOverride(false)}/>
      {(body.offset>0||body.nextOffset!=null)&&<div className="a-context-pagination"><button type="button" className="a-soft" disabled={!body.offset} onClick={()=>select(selected,Math.max(0,body.offset-pageSizeRef.current))}>Previous page</button><small>{body.offset+1}–{body.endOffset} of {body.characters} characters</small><button type="button" className="a-soft" disabled={body.nextOffset==null} onClick={()=>select(selected,body.nextOffset)}>Next page</button></div>}
     </>}
     {body&&body.text==null&&<p role="status">{body.reason}</p>}
     <details className="a-context-provenance">
      <summary>Provenance, bytes &amp; measurement</summary>
      {selected.sourceLabel&&<CopyDetail label="Recorded source label" value={selected.sourceLabel}/>}
      <dl className="a-context-facts">
       <dt>Source evidence</dt><dd>{selected.sourceKind||'Observed request position, not a current file'}</dd>
       <dt>Captured copy SHA-256</dt><dd>{selected.sha256||'Unavailable'}</dd>
       <dt>Captured bytes</dt><dd>{fmt(selected.bytes)}</dd>
       <dt>Text characters</dt><dd>{fmt(selected.characters)}</dd>
       <dt>Method</dt><dd>{selected.method==='sanitized_heuristic'?'ceil(sanitized code points / 4) after secret redaction':selected.method==='local_heuristic'?manifest.method:'Unavailable for this item'}</dd>
      </dl>
      <p>Actual full-request share is unknown. Category and request shares above use only known text.</p>
      {selected.note&&<p>{selected.note}</p>}
     </details>
    </>}
   </article>
  </div>}

  <footer className="a-context-footer"><span>Read only · no provider calls</span><button type="button" className="a-link" onClick={()=>open('chat-context')}>Context settings</button></footer>
 </div>;
}
