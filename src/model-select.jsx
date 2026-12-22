import React,{useRef,useState} from 'react';
import {useRegionActivity} from './activity-region';
import {familyTrackOptions} from './model-catalog.js';
import {modelOptions} from './setup-data';
import {useListFilter} from './list-filter.jsx';
import {ModelPricing} from './model-pricing.jsx';

const originNotices={configured:'Configured models — not checked against the service.',static:'Static recommendations — not a live inventory.',simulated:'Simulated models — test responses only.'};
export function ModelOriginNotice({entry}){
 const notice=originNotices[entry?.provenance];
 return notice?<small role="status" data-model-origin={entry.provenance}>{notice}</small>:null;
}

// Only the host's exact connection entry supplies options. Saved/default IDs
// are displayed separately and never promoted into discovery results.
export function ModelSelect({id,label='Model',value='',onChange,onCommit,entry,catalogKey,pending=false,refreshing=false,models:provided,state,act,disabled=false,placeholder='Enter an exact model or deployment ID',editable=false,renderOptions,presentation='full',allowManual=true,includeFamilyTracks=false,provider=null}){
 const key=catalogKey??entry?.sharedCatalogKey;
 const isRefreshing=!!(refreshing||entry?.refreshing);
 const loading=pending||isRefreshing||entry?.phase==='working'||entry?.phase==='queued',region=useRef(null),edited=useRef(false),identity=useRef(key);
 const [exactScope,setExactScope]=useState(null),scope=id+':'+(key??'');
 if(identity.current!==key){edited.current=false;identity.current=key}
 const baseModels=modelOptions(entry?.models??provided??[]);
 const preTracks=includeFamilyTracks?baseModels.filter(row=>row.isFamilyTrack):[];
 const concreteModels=baseModels.filter(row=>!row.isFamilyTrack);
 const extraTracks=includeFamilyTracks?familyTrackOptions(entry?{...entry,models:concreteModels}:provider?{models:concreteModels}:null,provider).filter(track=>!preTracks.some(existing=>existing.id===track.id)):[];
 const trackModels=[...preTracks,...extraTracks];
 const models=[...trackModels,...concreteModels];
 const manual=editable||exactScope===scope||!pending&&(entry?.supported===false||entry?.phase==='error'||(!loading&&!models.length));
 const listed=models.some(row=>row.id===value);
 const originNotice=originNotices[entry?.provenance];
 const listName=originNotice?'catalog':'discovered list';
 useRegionActivity(region,loading);
 const [shown,filter,query]=useListFilter(state,act,'model-picker-'+id,models,row=>[row.id,row.name],'Search '+label.toLowerCase(),{simple:true});
 const compact=presentation==='compact';
 // Compact settings hide search for small catalogs, so a retained query must
 // not silently hide their choices. Chat's Advanced wrapper keeps its own rule.
 const visibleModels=compact&&models.length<=12?models:shown;
 const visibleTracks=trackModels.length>0?visibleModels.filter(row=>row.isFamilyTrack):[];
 const visibleConcrete=trackModels.length>0?visibleModels.filter(row=>!row.isFamilyTrack):visibleModels;
 const showFilter=compact?models.length>12:!renderOptions||models.length>8||query;
 const input = <><label htmlFor={id}>Exact model ID</label><input id={id} aria-label={label} value={value} disabled={disabled} aria-busy={isRefreshing||undefined} data-action-pending={isRefreshing||undefined} placeholder={placeholder} data-action="view.update" onChange={e=>{edited.current=true;onChange(e.target.value)}} onBlur={e=>{if(edited.current&&e.target.value.trim()){edited.current=false;onCommit?.(e.target.value.trim())}}} onKeyDown={e=>{if(e.key==='Enter'&&e.currentTarget.value.trim()){e.preventDefault();edited.current=false;onCommit?.(e.currentTarget.value.trim())}}}/><small>Manual ID — not verified by discovery. The connection checks it when you send.</small></>;
 // Failed discovery can retain stale options. Keep the editable recovery path visible.
 // Explicit chat entry stays in Advanced as discovery arrives, so a late list
 // cannot move the focused input or turn its typed value back into a selection.
 const explicitInOptions=exactScope===scope&&!compact&&!!renderOptions;
 const manualFallback=manual&&!explicitInOptions&&(compact||!models.length||entry?.phase==='error');
 const options=<>
  {!manual&&<button type="button" disabled={disabled} onClick={()=>setExactScope(scope)}>Enter an exact model ID</button>}
  {manual&&!manualFallback&&input}
  <div data-part="model-pricing-announcement" aria-live="polite" aria-atomic="true">{value&&<ModelPricing model={models.find(row=>row.id===value)}/>}</div>
 </>;
 return <div className="a-model-select" ref={region} data-activity-region="models" data-model-presentation={presentation}>
  {!compact&&<ModelOriginNotice entry={entry}/>}
  {value&&!listed&&!pending&&<small role="status">Saved selection: {value} (not in the {listName})</small>}
  {pending&&!manual&&<input id={id} aria-label={label} value={value} disabled readOnly/>}
  {models.length>0&&<>{showFilter&&filter}<select id={manual?id+'-catalog':id} aria-label={manual?'Choose '+label.toLowerCase()+' from catalog':label} value={visibleModels.some(row=>row.id===value)?value:''} disabled={disabled} aria-busy={isRefreshing||undefined} data-action-pending={isRefreshing||undefined} data-action="view.update" onChange={e=>{if(e.target.value){onChange(e.target.value);onCommit?.(e.target.value)}}}>
   <option value="">{compact||originNotice?'Choose a model…':'Choose a discovered model…'}</option>{trackModels.length>0?<>{visibleTracks.length>0&&<optgroup label="Track latest">{visibleTracks.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</optgroup>}{visibleConcrete.length>0&&<optgroup label="Specific versions">{visibleConcrete.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</optgroup>}</>:visibleModels.map(row=><option key={row.id} value={row.id}>{row.name}</option>)}
  </select></>}
  {allowManual&&manualFallback?input:!models.length&&<small role="status">{pending?'Loading model settings…':loading?'Loading provider models…':'Choose an available model, or review Advanced settings for an unverified exact ID.'}</small>}
  {compact&&<details className="a-model-details"><summary>Model details</summary><ModelOriginNotice entry={entry}/>{value&&<ModelPricing model={models.find(row=>row.id===value)}/>}<p>{allowManual&&<button type="button" className="a-link" disabled={disabled||manual} onClick={()=>setExactScope(scope)}>Enter an exact model ID</button>}</p></details>}
  {entry?.error&&<>{allowManual&&manualFallback&&' '}<small className="a-danger" role="status">{entry.error}</small></>}
  {entry?.phase==='error'&&!entry.error&&<small className="a-danger" role="status">Model list unavailable. Enter a model ID or refresh this connection.</small>}
  {entry?.refreshError&&<small role="status">The model list could not be updated. Saved models remain available.</small>}
  {entry?.phase==='ready'&&!models.length&&<small>{entry.supported===false?'This connection does not supply verified model discovery.':'This connection returned no models.'}</small>}
  {!compact&&(renderOptions ? renderOptions(options) : options)}
 </div>;
}
