import React from 'react';
import {formatFieldAnswerValue,ownValue} from './question-fields.js';

export function QuestionFieldsForm({questionId,fields,values,errors={},locked,disabled,onChange,onSubmit}){
 return <div className="a-question-fields" data-part="question-fields">
  {fields.map(field=>{
   const inputId=`q-${questionId}-field-${field.id}`;
   const descId=field.description?`${inputId}-desc`:undefined;
   const fieldErr=ownValue(errors,field.id);
   const errId=fieldErr?`${inputId}-err`:undefined;
   const describedBy=[descId,errId].filter(Boolean).join(' ')||undefined;
   const rawVal=ownValue(values,field.id);

   if(field.type==='boolean'){
    const checked=rawVal===true;
    return <div key={field.id} className="a-question-field a-question-field-boolean" data-field-id={field.id}>
     <label className="a-question-field-toggle" htmlFor={inputId}>
      <input id={inputId} type="checkbox" checked={checked} disabled={locked||disabled}
       aria-invalid={fieldErr?'true':undefined} aria-describedby={describedBy}
       onChange={e=>onChange(field.id,e.target.checked)}/>
      <span><strong>{field.label}</strong>{field.description&&<small id={descId}>{field.description}</small>}</span>
     </label>
     {fieldErr&&<p id={errId} className="a-question-field-error" role="alert">{fieldErr}</p>}
    </div>;
   }

   if(field.type==='select'){
    const current=typeof rawVal==='string'?rawVal:'';
    const usePills=field.options.length<=4;
    if(usePills){
     const groupName=`q-${questionId}-radio-${field.id}`;
     return <fieldset key={field.id} role="radiogroup" className="a-question-field a-question-field-group" data-field-id={field.id}
      aria-required={field.required?'true':undefined} aria-invalid={fieldErr?'true':undefined} aria-describedby={describedBy}>
      <legend className="a-question-field-label">
       <span>{field.label}</span>
       {field.required&&<span className="a-question-field-required" aria-hidden="true">*</span>}
      </legend>
      {field.description&&<p id={descId} className="a-caption a-question-field-desc">{field.description}</p>}
      <div className="a-question-field-pills">
       {!field.required&&<label className={current===''?'a-question-pill a-question-pill-selected':'a-question-pill'} data-field-option="">
        <input className="a-sr-only" type="radio" name={groupName} value="" checked={current===''}
         disabled={locked||disabled} onChange={()=>onChange(field.id,'')}/>
        <strong>None</strong>
       </label>}
       {field.options.map(opt=>{
        const selected=current===opt.value;
        return <label key={opt.value} className={selected?'a-question-pill a-question-pill-selected':'a-question-pill'} data-field-option={opt.value}>
         <input className="a-sr-only" type="radio" name={groupName} value={opt.value} checked={selected}
          required={field.required} disabled={locked||disabled} onChange={()=>onChange(field.id,opt.value)}/>
         <strong>{opt.label}</strong>
         {opt.description&&<small>{opt.description}</small>}
        </label>;
       })}
      </div>
      {fieldErr&&<p id={errId} className="a-question-field-error" role="alert">{fieldErr}</p>}
     </fieldset>;
    }
    return <div key={field.id} className="a-question-field" data-field-id={field.id}>
     <label className="a-question-field-label" htmlFor={inputId}>
      <span>{field.label}</span>
      {field.required&&<span className="a-question-field-required" aria-hidden="true">*</span>}
     </label>
     {field.description&&<p id={descId} className="a-caption a-question-field-desc">{field.description}</p>}
     <select id={inputId} className="a-question-field-input" value={current} required={field.required}
      disabled={locked||disabled} aria-invalid={fieldErr?'true':undefined} aria-describedby={describedBy}
      onChange={e=>onChange(field.id,e.target.value)}>
      {!field.required&&<option value="">None</option>}
      {field.required&&!current&&<option value="" disabled>{'Choose an option\u2026'}</option>}
      {field.options.map(opt=><option key={opt.value} value={opt.value}>{opt.label}</option>)}
     </select>
     {fieldErr&&<p id={errId} className="a-question-field-error" role="alert">{fieldErr}</p>}
    </div>;
   }

   const current=typeof rawVal==='string'?rawVal:'';
   return <div key={field.id} className="a-question-field" data-field-id={field.id}>
    <label className="a-question-field-label" htmlFor={inputId}>
     <span>{field.label}</span>
     {field.required&&<span className="a-question-field-required" aria-hidden="true">*</span>}
    </label>
    {field.description&&<p id={descId} className="a-caption a-question-field-desc">{field.description}</p>}
    <input id={inputId} type="text" className="a-question-field-input" value={current}
     placeholder={field.placeholder||''} required={field.required} disabled={locked||disabled}
     aria-invalid={fieldErr?'true':undefined} aria-describedby={describedBy}
     onChange={e=>onChange(field.id,e.target.value)}/>
    {fieldErr&&<p id={errId} className="a-question-field-error" role="alert">{fieldErr}</p>}
   </div>;
  })}
  <div className="a-dialog-actions">
   <button type="submit" className="a-primary" data-action="question.answer" disabled={disabled}
    onClick={e=>{if(locked){e.preventDefault();onSubmit(e);}}}>
    {locked?'Confirm saved answer':'Submit'}
   </button>
  </div>
 </div>;
}

export function QuestionFieldsSummary({fields,values}){
 if(!fields?.length||!values||typeof values!=='object'||Array.isArray(values))return null;
 return <dl className="a-question-fields-summary" data-part="question-fields-summary">
  {fields.map(field=><React.Fragment key={field.id}>
   <dt>{field.label}</dt>
   <dd>{formatFieldAnswerValue(field,values)}</dd>
  </React.Fragment>)}
 </dl>;
}
