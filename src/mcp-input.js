// Elicitation values are private component state, never view.update or storage.
// The host remains authoritative for request ownership, expiry and validation.
const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const own=(value,key)=>Object.hasOwn(value,key);
const invalid=message=>{throw new Error(message);};
const supportedFormats=new Set(['email','uri','date','date-time']);
const fieldKeys=new Set(['type','title','description','default','minLength','maxLength','pattern','format','minimum','maximum','enum','enumNames','oneOf','items','minItems','maxItems']);
const integerBound=(value,label)=>{if(value!==undefined&&(!Number.isSafeInteger(value)||value<0))invalid(`Invalid ${label} in this form.`);};

export const elicitationIdentity=(operation,input)=>JSON.stringify([
  operation.id,operation.serverId,operation.sessionId,input.id,input.mode,input.serverOrigin,input.requestOrigin,
]);

// Public settlement may precede the private HTTP reply. Only the exact one-step
// consent acknowledgement may finish the original gesture's blank-tab navigation.
export function urlConsentMatches(attempt,operation,input,result){
  const reply=result?.input;
  return attempt.action==='open'&&attempt.input.mode==='url'&&
    Number.isSafeInteger(attempt.input.revision)&&
    attempt.identity===elicitationIdentity(operation,input)&&
    ((input.status==='pending'&&input.revision===attempt.input.revision)||
     (input.status==='opened'&&input.revision===attempt.input.revision+1))&&
    result?.accepted===true&&reply?.status==='opened'&&reply.revision===attempt.input.revision+1&&
    ['id','mode','serverOrigin','requestOrigin'].every(key=>reply[key]===attempt.input[key])&&
    (result.url===attempt.link.fullUrl||result.url===attempt.link.href);
}

function choices(schema,titled){
  if(schema.enum!==undefined){
    if(!Array.isArray(schema.enum)||!schema.enum.length||schema.enum.some(value=>typeof value!=='string')||new Set(schema.enum).size!==schema.enum.length)invalid('This form has invalid choices.');
    if(schema.enumNames!==undefined&&(!Array.isArray(schema.enumNames)||schema.enumNames.length!==schema.enum.length||schema.enumNames.some(value=>typeof value!=='string')))invalid('This form has invalid choice labels.');
    return schema.enum.map((value,index)=>({value,label:schema.enumNames?.[index]??value}));
  }
  if(schema[titled]!==undefined){
    const values=schema[titled];
    if(!Array.isArray(values)||!values.length||values.some(value=>!object(value)||typeof value.const!=='string'||typeof value.title!=='string'||Object.keys(value).some(key=>!['const','title'].includes(key)))||new Set(values.map(value=>value.const)).size!==values.length)invalid('This form has invalid titled choices.');
    return values.map(({const:value,title:label})=>({value,label}));
  }
}

export function elicitationFields(schema){
  // Closed flat objects need no extra controls: collection emits only declared
  // fields. Schema-valued additional properties still require an unsupported UI.
  if(!object(schema)||schema.type!=='object'||!object(schema.properties)||Object.keys(schema).some(key=>!['type','properties','required','$schema','title','description','additionalProperties'].includes(key))||own(schema,'additionalProperties')&&typeof schema.additionalProperties!=='boolean')invalid('This information request uses an unsupported form. Decline it or ask the tool provider to correct it.');
  if(schema.required!==undefined&&(!Array.isArray(schema.required)||schema.required.some(key=>typeof key!=='string'||!own(schema.properties,key))||new Set(schema.required).size!==schema.required.length))invalid('This form has invalid required fields.');
  return Object.entries(schema.properties).map(([name,field])=>{
    if(!object(field)||Object.keys(field).some(key=>!fieldKeys.has(key))||!['string','number','integer','boolean','array'].includes(field.type))invalid('This form contains an unsupported field. Passwords and other credentials must be entered on the provider’s website, not here.');
    if(field.format==='password'||field.writeOnly===true)invalid('Credentials must be entered on the provider’s website, not in this form.');
    if(field.title!==undefined&&typeof field.title!=='string'||field.description!==undefined&&typeof field.description!=='string')invalid('This form has invalid labels.');
    if(field.format!==undefined&&(!supportedFormats.has(field.format)||field.type!=='string'))invalid('This form uses an unsupported format.');
    if(field.pattern!==undefined&&(typeof field.pattern!=='string'||field.type!=='string'))invalid('This form has an invalid text pattern.');
    for(const key of ['minLength','maxLength','minItems','maxItems'])integerBound(field[key],key);
    for(const key of ['minimum','maximum'])if(field[key]!==undefined&&!Number.isFinite(field[key]))invalid('This form has invalid number limits.');
    if(field.minLength>field.maxLength||field.minItems>field.maxItems||field.minimum>field.maximum)invalid('This form has inconsistent limits.');
    let options;
    if(field.type==='array'){
      if(!object(field.items)||Object.keys(field.items).some(key=>!['type','enum','anyOf'].includes(key))||field.items.type!==undefined&&field.items.type!=='string')invalid('Only lists of text choices are supported in this form.');
      options=choices(field.items,'anyOf');
      if(!options)invalid('Only lists of text choices are supported in this form.');
    }else if(field.type==='string')options=choices(field,'oneOf');
    else if(field.enum!==undefined||field.oneOf!==undefined)invalid('This form has unsupported choices.');
    if(field.enum!==undefined&&field.oneOf!==undefined||field.items?.enum!==undefined&&field.items?.anyOf!==undefined)invalid('This form has conflicting choices.');
    return {name,label:field.title||name,description:field.description||'',required:schema.required?.includes(name)||false,schema:field,options};
  });
}

export function initialElicitationValues(fields){
  // Object.fromEntries defines own data properties, including "__proto__".
  return Object.fromEntries(fields.map(field=>[field.name,own(field.schema,'default')?field.schema.default:undefined]));
}

function validDate(value){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const parsed=new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.valueOf())&&parsed.toISOString().slice(0,10)===value;
}

export function collectElicitation(fields,values){
  const content=[],errors={};
  for(const field of fields){
    const {name,schema,required,options}=field;
    let value=own(values,name)?values[name]:undefined;
    const fail=message=>{Object.defineProperty(errors,name,{value:message,enumerable:true,configurable:true});};
    const absent=value===undefined||value===null||value===''&&schema.type!=='string';
    if(absent){if(required)fail('Complete this field.');continue;}
    if(schema.type==='string'){
      if(typeof value!=='string'){fail('Enter text.');continue;}
      const length=Array.from(value).length;
      if(length<(schema.minLength??0))fail(`Use at least ${schema.minLength} characters.`);
      if(length>(schema.maxLength??Infinity))fail(`Use no more than ${schema.maxLength} characters.`);
      if(options&&!options.some(option=>option.value===value))fail('Choose one of the listed options.');
      if(schema.format==='email'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))fail('Enter a valid email address.');
      if(schema.format==='uri')try{new URL(value)}catch{fail('Enter a complete URI.');}
      if(schema.format==='date'&&!validDate(value))fail('Enter a valid date.');
      if(schema.format==='date-time'&&(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(value)||!validDate(value.slice(0,10))||!Number.isFinite(Date.parse(value))))fail('Enter a date and time with a time zone.');
      // Arbitrary server regex must not run on the UI thread. Pattern validation
      // is performed by the host's authoritative response validator.
    }else if(schema.type==='number'||schema.type==='integer'){
      if(typeof value!=='number'&&!(typeof value==='string'&&value.trim()&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value))){fail('Enter a number.');continue;}
      value=Number(value);
      if(!Number.isFinite(value)||schema.type==='integer'&&!Number.isSafeInteger(value))fail(schema.type==='integer'?'Enter a whole number.':'Enter a finite number.');
      else if(value<(schema.minimum??-Infinity))fail(`Enter ${schema.minimum} or more.`);
      else if(value>(schema.maximum??Infinity))fail(`Enter ${schema.maximum} or less.`);
    }else if(schema.type==='boolean'){
      if(value==='true')value=true;else if(value==='false')value=false;
      if(typeof value!=='boolean')fail('Choose Yes or No.');
    }else{
      if(!Array.isArray(value)||value.some(item=>typeof item!=='string'||!options.some(option=>option.value===item))||new Set(value).size!==value.length){fail('Choose only the listed options.');continue;}
      if(value.length<(schema.minItems??0))fail(`Choose at least ${schema.minItems} options.`);
      if(value.length>(schema.maxItems??Infinity))fail(`Choose no more than ${schema.maxItems} options.`);
    }
    content.push([name,value]);
  }
  return {content:Object.fromEntries(content),errors,valid:Object.keys(errors).length===0};
}

export function elicitationLink(value,{allowLoopbackHttp=false}={}){
  if(typeof value!=='string'||!value||/[\u0000-\u0020\u007f-\u009f\u202a-\u202e\u2066-\u2069\\]/u.test(value))invalid('The tool supplied an invalid URL.');
  let url;try{url=new URL(value)}catch{invalid('The tool supplied an invalid URL.');}
  const loopback=['localhost','127.0.0.1','[::1]'].includes(url.hostname);
  if(url.username||url.password)invalid('A URL containing credentials cannot be opened.');
  if(url.protocol!=='https:'&&!(url.protocol==='http:'&&allowLoopbackHttp&&loopback))invalid('This link must use HTTPS.');
  return {href:url.href,fullUrl:value,origin:url.origin,hostname:url.hostname,
    warning:url.hostname.split('.').some(label=>label.startsWith('xn--'))?'This address contains an internationalized domain. Check the full address carefully.':url.protocol==='http:'?'This development address is not encrypted.':''};
}