// Pure validation and draft helpers for structured multi-field intake questions (U-6).

export const QUESTION_FIELD_TEXT_LIMIT=500;
export const QUESTION_FIELD_TYPES=new Set(['text','select','boolean']);
const FIELD_ID_RE=/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const unicodeLen=value=>Array.from(value).length;

export function normalizeQuestionFields(raw){
 if(!Array.isArray(raw)||!raw.length||raw.length>8)return [];
 const seen=new Set();
 const fields=[];
 for(const item of raw){
  if(!item||typeof item!=='object')return [];
  const id=typeof item.id==='string'?item.id.trim():'';
  const label=typeof item.label==='string'?item.label.trim():'';
  const type=typeof item.type==='string'?item.type.trim():'';
  if(!FIELD_ID_RE.test(id)||seen.has(id)||!label||!QUESTION_FIELD_TYPES.has(type))return [];
  seen.add(id);
  const field={
   id,
   label,
   type,
   required:item.required===true,
   ...(typeof item.description==='string'&&item.description.trim()?{description:item.description.trim()}:{}),
  };
  if(type==='text'){
   if(typeof item.placeholder==='string'&&item.placeholder.trim())field.placeholder=item.placeholder.trim();
   if(typeof item.default==='string'&&unicodeLen(item.default)<=QUESTION_FIELD_TEXT_LIMIT)field.default=item.default;
  }else if(type==='select'){
   if(!Array.isArray(item.options)||item.options.length<2||item.options.length>8)return [];
   const optSeen=new Set();
   const opts=[];
   for(const opt of item.options){
    if(!opt||typeof opt!=='object')return [];
    const value=typeof opt.value==='string'?opt.value.trim():'';
    const optLabel=typeof opt.label==='string'?opt.label.trim():'';
    if(!value||!optLabel||optSeen.has(value))return [];
    optSeen.add(value);
    opts.push({
     value,
     label:optLabel,
     ...(typeof opt.description==='string'&&opt.description.trim()?{description:opt.description.trim()}:{}),
    });
   }
   field.options=opts;
   if(typeof item.default==='string'&&optSeen.has(item.default))field.default=item.default;
  }else if(type==='boolean'){
   field.default=item.default===true;
  }
  fields.push(field);
 }
 return fields;
}

export function initialFieldValues(fields){
 const values={};
 for(const field of fields){
  if(field.type==='boolean')values[field.id]=field.default===true;
  else if(field.type==='select')values[field.id]=typeof field.default==='string'?field.default:'';
  else values[field.id]=typeof field.default==='string'?field.default:'';
 }
 return values;
}

export function validateFieldValues(fields,rawValues){
 const normalized=normalizeQuestionFields(fields);
 if(!normalized.length||!rawValues||typeof rawValues!=='object'||Array.isArray(rawValues)){
  return {ok:false,values:{},missing:[],errors:{}};
 }
 const allowedIds=new Set(normalized.map(f=>f.id));
 for(const key of Object.keys(rawValues)){
  if(!allowedIds.has(key))return {ok:false,values:{},missing:[],errors:{[key]:'Unknown field'}};
 }
 const cleaned={};
 const missing=[];
 const errors={};
 for(const field of normalized){
  const raw=rawValues[field.id];
  if(field.type==='boolean'){
   if(raw!==undefined&&typeof raw!=='boolean'){
    errors[field.id]='Choose yes or no.';
    continue;
   }
   cleaned[field.id]=raw===undefined?field.default===true:raw;
  }else if(field.type==='select'){
   const val=raw===undefined?'':raw;
   if(typeof val!=='string'){
    errors[field.id]='Choose a valid option.';
    continue;
   }
   if(!val){
    if(field.required){missing.push(field.id);errors[field.id]='Select an option.';}
    continue;
   }
   if(!field.options.some(o=>o.value===val)){
    errors[field.id]='Choose one of the listed options.';
    continue;
   }
   cleaned[field.id]=val;
  }else{
   const val=raw===undefined?'':raw;
   if(typeof val!=='string'){
    errors[field.id]='Enter text.';
    continue;
   }
   const trimmed=val.trim();
   if(unicodeLen(trimmed)>QUESTION_FIELD_TEXT_LIMIT){
    errors[field.id]=`Enter at most ${QUESTION_FIELD_TEXT_LIMIT} characters.`;
    continue;
   }
   if(!trimmed&&field.required){
    missing.push(field.id);
    errors[field.id]='This field is required.';
    continue;
   }
   cleaned[field.id]=trimmed;
  }
 }
 return {ok:missing.length===0&&Object.keys(errors).length===0,values:cleaned,missing,errors};
}

export function formatFieldAnswerValue(field,value){
 if(field.type==='boolean')return value===true?'Yes':'No';
 if(field.type==='select'){
  const match=field.options?.find(o=>o.value===value);
  return match?match.label:(typeof value==='string'&&value?value:'\u2014');
 }
 return typeof value==='string'&&value.trim()?value.trim():'\u2014';
}

export function readQuestionFieldDraft(storage,key,fields){
 const defaults=initialFieldValues(fields);
 try{
  const raw=storage?.getItem(key);
  if(raw===null||raw===undefined)return {values:defaults,corrupt:false};
  const parsed=JSON.parse(raw);
  if(parsed?.version!==1||!parsed.values||typeof parsed.values!=='object'||Array.isArray(parsed.values)){
   return {values:defaults,corrupt:true};
  }
  const allowed=new Set(fields.map(f=>f.id));
  const merged={...defaults};
  for(const [k,v] of Object.entries(parsed.values)){
   if(!allowed.has(k))return {values:defaults,corrupt:true};
   const field=fields.find(f=>f.id===k);
   if(field.type==='boolean'&&typeof v!=='boolean')return {values:defaults,corrupt:true};
   if(field.type!=='boolean'&&typeof v!=='string')return {values:defaults,corrupt:true};
   if(field.type==='select'&&v&&!field.options.some(o=>o.value===v))return {values:defaults,corrupt:true};
   merged[k]=v;
  }
  return {values:merged,corrupt:false};
 }catch{
  return {values:defaults,corrupt:true};
 }
}

export function writeQuestionFieldDraft(storage,key,values){
 if(!storage)throw Error('Draft storage unavailable');
 storage.setItem(key,JSON.stringify({version:1,values}));
}
