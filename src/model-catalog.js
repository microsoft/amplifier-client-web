import {modelOptions} from './setup-data.js';
// The service owns discovery. Every picker reads the same connection catalog;
// opening a picker never repairs, probes or invents another copy of it.
export function modelCatalogFor(state,provider){
 const key=provider?.sharedCatalogKey;
 return typeof key==='string'&&key?state.modelCatalogs?.[key]:undefined;
}
function rawFamilyTracks(entry,provider=null){
 const tracks=entry?.metadata?.modelListInfo?.family_tracks??entry?.providerMetadata?.modelListInfo?.family_tracks??provider?.modelListInfo?.family_tracks;
 return Array.isArray(tracks)?tracks:[];
}
export function familyTrackOptions(entry,provider=null){
 const raw=rawFamilyTracks(entry,provider);
 if(!raw.length)return [];
 const concrete=modelOptions(entry?.models||[]).filter(row=>!row.isFamilyTrack);
 const byId=new Map(concrete.map(row=>[row.id,row]));
 const seen=new Set();
 const tracks=[];
 for(const item of raw){
  if(!item||typeof item!=='object'||Array.isArray(item))continue;
  const id=typeof item.id==='string'?item.id.trim():'';
  const resolved=typeof item.resolved_model==='string'?item.resolved_model.trim():'';
  if(!id||!resolved||seen.has(id)||byId.has(id))continue;
  seen.add(id);
  const target=byId.get(resolved);
  const {id:_id,value:_v,name:_name,display_name:_dn,displayName:_dN,model:_m,...inherited}=target||{};
  const label=typeof item.display_name==='string'&&item.display_name.trim()?item.display_name.trim():typeof item.displayName==='string'&&item.displayName.trim()?item.displayName.trim():id;
  tracks.push({
   ...inherited,
   id,
   name:`${label} (${resolved})`,
   isFamilyTrack:true,
   resolvedModel:resolved,
   trackSource:typeof item.source==='string'&&item.source.trim()?item.source.trim():null,
  });
 }
 return tracks;
}
export function formatModelChoice(modelId,entry,provider=null){
 if(typeof modelId!=='string'||!modelId)return modelId;
 const match=familyTrackOptions(entry,provider).find(track=>track.id===modelId);
 return match?match.name:modelId;
}
function directRequestEfforts(metadata,row,model,models){
 if(typeof model!=='string'||!model)return null;
 const choices=metadata?.modelListInfo?.request_reasoning_efforts?.[model]??metadata?.providerMetadata?.modelListInfo?.request_reasoning_efforts?.[model]??row?.modelListInfo?.request_reasoning_efforts?.[model];
 if(Array.isArray(choices))return choices;
 const list=Array.isArray(models)?models:Array.isArray(row?.models)?row.models:null;
 if(list){
  const match=list.find(item=>item&&typeof item==='object'&&!item.isFamilyTrack&&(item.id||item.name||item.model)===model);
  const supported=match?.defaults?.supported_reasoning_efforts;
  if(Array.isArray(supported)){
   const valid=supported.filter(value=>typeof value==='string'&&value);
   if(valid.length>0)return valid;
  }
 }
 return null;
}
export function requestEfforts(metadata,row,model,models){
 const direct=directRequestEfforts(metadata,row,model,models);
 if(direct!==null)return direct;
 if(typeof model!=='string'||!model)return null;
 const rawTracks=metadata?.modelListInfo?.family_tracks??metadata?.providerMetadata?.modelListInfo?.family_tracks??row?.modelListInfo?.family_tracks;
 if(Array.isArray(rawTracks)){
  const track=rawTracks.find(item=>item&&typeof item==='object'&&!Array.isArray(item)&&typeof item.id==='string'&&item.id.trim()===model&&typeof item.resolved_model==='string'&&item.resolved_model.trim());
  if(track){
   const resolved=track.resolved_model.trim();
   if(resolved!==model)return directRequestEfforts(metadata,row,resolved,models);
  }
 }
 return null;
}
