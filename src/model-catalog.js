// The service owns discovery. Every picker reads the same connection catalog;
// opening a picker never repairs, probes or invents another copy of it.
export function modelCatalogFor(state,provider){
 const key=provider?.sharedCatalogKey;
 return typeof key==='string'&&key?state.modelCatalogs?.[key]:undefined;
}
export function requestEfforts(metadata,row,model,models){
 if(!model)return null;
 const choices=metadata?.modelListInfo?.request_reasoning_efforts?.[model]??row?.modelListInfo?.request_reasoning_efforts?.[model];
 if(Array.isArray(choices))return choices;
 const list=Array.isArray(models)?models:Array.isArray(row?.models)?row.models:null;
 if(list){
  const match=list.find(item=>item&&typeof item==='object'&&(item.id||item.name||item.model)===model);
  const supported=match?.defaults?.supported_reasoning_efforts;
  if(Array.isArray(supported)){
   const valid=supported.filter(value=>typeof value==='string'&&value);
   if(valid.length>0)return valid;
  }
 }
 return null;
}
