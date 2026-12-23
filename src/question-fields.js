// Pure validation and draft helpers for structured multi-field intake questions (U-6).

export const QUESTION_FIELD_TEXT_LIMIT=500;
export const QUESTION_FIELD_TYPES=new Set(['text','select','boolean']);
const FIELD_ID_RE=/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const unicodeLen=value=>Array.from(value).length;

export const hasOwn=(obj,key)=>Boolean(obj&&typeof obj==='object'&&Object.hasOwn(obj,key));
export const ownValue=(obj,key)=>hasOwn(obj,key)?obj[key]:undefined;

/**
 * Parse and strictly validate a question's optional `fields` schema.
 * Distinguishes absent fields (`present:false, valid:true`) from malformed
 * structured schemas (`present:true, valid:false`) so invalid schemas fail closed
 * instead of silently falling back to legacy options/free-text handling.
 */
export function parseQuestionFields(raw){
 if(raw===undefined||raw===null)return {present:false,valid:true,fields:[]};
 if(!Array.isArray(raw)||!raw.length||raw.length>8)return {present:true,valid:false,fields:[]};
 const seen=new Set();
 const fields=[];
 for(const item of raw){
  if(!item||typeof item!=='object'||Array.isArray(item))return {present:true,valid:false,fields:[]};
  const id=typeof item.id==='string'?item.id.trim():'';
  const label=typeof item.label==='string'?item.label.trim():'';
  const type=typeof item.type==='string'?item.type.trim():'';
  if(!FIELD_ID_RE.test(id)||seen.has(id)||!label||unicodeLen(label)>120||!QUESTION_FIELD_TYPES.has(type)){
   return {present:true,valid:false,fields:[]};
  }
  if(item.required!==undefined&&typeof item.required!=='boolean')return {present:true,valid:false,fields:[]};
  if(item.description!==undefined&&item.description!==null&&(typeof item.description!=='string'||unicodeLen(item.description.trim())>300)){
   return {present:true,valid:false,fields:[]};
  }
  seen.add(id);
  const field={
   id,
   label,
   type,
   required:item.required===true,
   ...(typeof item.description==='string'&&item.description.trim()?{description:item.description.trim()}:{}),
  };
  if(type==='text'){
   if(item.options!==undefined&&item.options!==null)return {present:true,valid:false,fields:[]};
   if(item.placeholder!==undefined&&item.placeholder!==null){
    if(typeof item.placeholder!=='string'||unicodeLen(item.placeholder.trim())>120)return {present:true,valid:false,fields:[]};
    if(item.placeholder.trim())field.placeholder=item.placeholder.trim();
   }
   if(item.default!==undefined&&item.default!==null){
    if(typeof item.default!=='string'||unicodeLen(item.default)>QUESTION_FIELD_TEXT_LIMIT)return {present:true,valid:false,fields:[]};
    field.default=item.default;
   }
  }else if(type==='select'){
   if(item.placeholder!==undefined&&item.placeholder!==null)return {present:true,valid:false,fields:[]};
   if(!Array.isArray(item.options)||item.options.length<2||item.options.length>8)return {present:true,valid:false,fields:[]};
   const optSeen=new Set();
   const opts=[];
   for(const opt of item.options){
    if(!opt||typeof opt!=='object'||Array.isArray(opt))return {present:true,valid:false,fields:[]};
    const value=typeof opt.value==='string'?opt.value.trim():'';
    const optLabel=typeof opt.label==='string'?opt.label.trim():'';
    if(!value||unicodeLen(value)>100||!optLabel||unicodeLen(optLabel)>120||optSeen.has(value)){
     return {present:true,valid:false,fields:[]};
    }
    if(opt.description!==undefined&&opt.description!==null&&(typeof opt.description!=='string'||unicodeLen(opt.description.trim())>300)){
     return {present:true,valid:false,fields:[]};
    }
    optSeen.add(value);
    opts.push({
     value,
     label:optLabel,
     ...(typeof opt.description==='string'&&opt.description.trim()?{description:opt.description.trim()}:{}),
    });
   }
   field.options=opts;
   if(item.default!==undefined&&item.default!==null){
    if(typeof item.default!=='string'||!optSeen.has(item.default))return {present:true,valid:false,fields:[]};
    field.default=item.default;
   }
  }else{
   if(item.options!==undefined&&item.options!==null)return {present:true,valid:false,fields:[]};
   if(item.placeholder!==undefined&&item.placeholder!==null)return {present:true,valid:false,fields:[]};
   if(item.default!==undefined&&item.default!==null&&typeof item.default!=='boolean'){
    return {present:true,valid:false,fields:[]};
   }
   field.default=item.default===true;
  }
  fields.push(field);
 }
 return {present:true,valid:true,fields};
}

export function normalizeQuestionFields(raw){
 return parseQuestionFields(raw).fields;
}

export function initialFieldValues(fields){
 const values=Object.create(null);
 for(const field of fields){
  if(field.type==='boolean')values[field.id]=field.default===true;
  else if(field.type==='select')values[field.id]=typeof field.default==='string'?field.default:'';
  else values[field.id]=typeof field.default==='string'?field.default:'';
 }
 return Object.assign({},values);
}

export function blankFieldValues(fields){
 const values=Object.create(null);
 for(const field of fields){
  values[field.id]=field.type==='boolean'?false:'';
 }
 return Object.assign({},values);
}

/**
 * Validate structured answer values against a valid field schema.
 * When `strict: true` (used for saved-command recovery), missing required booleans
 * and missing booleans are NOT synthesized from defaults.
 */
export function validateFieldValues(fields,rawValues,{strict=false}={}){
 const parsed=parseQuestionFields(fields);
 if(!parsed.present||!parsed.valid||!rawValues||typeof rawValues!=='object'||Array.isArray(rawValues)){
  return {ok:false,values:{},missing:[],errors:Object.create(null)};
 }
 const normalized=parsed.fields;
 const allowedIds=new Set(normalized.map(f=>f.id));
 const errors=Object.create(null);
 for(const key of Object.keys(rawValues)){
  if(!allowedIds.has(key)){
   errors[key]='Unknown field';
   return {ok:false,values:{},missing:[],errors};
  }
 }
 const cleaned={};
 const missing=[];
 for(const field of normalized){
  const present=hasOwn(rawValues,field.id);
  const raw=present?rawValues[field.id]:undefined;
  if(field.type==='boolean'){
   if(raw===undefined){
    if(strict||field.required){
     missing.push(field.id);
     errors[field.id]='Choose yes or no.';
     continue;
    }
    cleaned[field.id]=field.default===true;
   }else if(typeof raw!=='boolean'){
    errors[field.id]='Choose yes or no.';
    continue;
   }else{
    cleaned[field.id]=raw;
   }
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

export function formatFieldAnswerValue(field,values){
 if(!hasOwn(values,field.id))return '\u2014';
 const value=values[field.id];
 if(field.type==='boolean')return typeof value==='boolean'?(value?'Yes':'No'):'\u2014';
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
  const byId=new Map(fields.map(f=>[f.id,f]));
  const merged={...defaults};
  for(const [k,v] of Object.entries(parsed.values)){
   const field=byId.get(k);
   if(!field)return {values:defaults,corrupt:true};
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
