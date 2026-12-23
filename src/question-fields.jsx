import React from 'react';
import {QUESTION_FIELD_TEXT_LIMIT,formatFieldAnswerValue} from './question-fields.js';

export function QuestionFieldsForm({questionId,fields,values,errors={},locked,disabled,onChange,onSubmit}){
 return <div className="a-question-fields" data-part="question-fields">
  {fields.map(field=>{
   const inputId=`q-${questionId}-field-${field.id}`;
   const descId=field.description?`${inputId}-desc`:undefined;
   const errId=errors[field.id]?`${inputId}-err`:undefined;
   const describedBy=[descId,errId].filter(Boolean).join(' ')||undefined;

   if(field.type==='boolean'){
    const checked=values[field.id]===true;
    return <div key={field.id} className="a-question-field a-question-field-boolean" data-field-id={field.id}>
     <label className="a-question-field-toggle" htmlFor={inputId}>
      <input id={inputId} type="checkbox" checked={checked} disabled={locked||disabled}
       aria-describedby={describedBy} onChange={e=>onChange(field.id,e.target.checked)}/>
      <span><strong>{field.label}</strong>{field.description&&<small id={descId}>{field.description}</small>}</span>
     </label>
     {errors[field.id]&&<p id={errId} className="a-question-field-error" role="alert">{errors[field.id]}</p>}
    </div>;
   }

   if(field.type==='select'){
    const current=typeof values[field.id]==='string'?values[field.id]:'';
    const usePills=field.options.length<=4;
    return <div key={field.id} className="a-question-field" data-field-id={field.id}>
     <label className="a-question-field-label" htmlFor={usePills?undefined:inputId}>
      <span>{field.label}</span>
      {field.required&&<span className="a-question-field-required" aria-hidden="true">*</span>}
     </label>
     {field.description&&<p id={descId} className="a-caption a-question-field-desc">{field.description}</p>}
     {usePills
      ?<div className="a-question-field-pills" role="radiogroup" aria-label={field.label} aria-describedby={describedBy}>
        {field.options.map(opt=>{
         const selected=current===opt.value;
         return <button key={opt.value} type="button" role="radio" aria-checked={selected}
          className={selected?'a-question-pill a-question-pill-selected':'a-question-pill'}
          data-field-option={opt.value} disabled={locked||disabled}
          onClick={()=>onChange(field.id,opt.value)}>
          <strong>{opt.label}</strong>
          {opt.description&&<small>{opt.description}</small>}
         </button>;
        })}
       </div>
      :<select id={inputId} className="a-question-field-input" value={current} required={field.required}
        disabled={locked||disabled} aria-describedby={describedBy}
        onChange={e=>onChange(field.id,e.target.value)}>
        {!field.required&&<option value="">None</option>}
        {field.required&&!current&&<option value="" disabled>Choose an option\u2026</option>}
        {field.options.map(opt=><option key={opt.value} value={opt.value}>{opt.label}</option>)}
       </select>}
     {errors[field.id]&&<p id={errId} className="a-question-field-error" role="alert">{errors[field.id]}</p>}
    </div>;
   }

   const current=typeof values[field.id]==='string'?values[field.id]:'';
   return <div key={field.id} className="a-question-field" data-field-id={field.id}>
    <label className="a-question-field-label" htmlFor={inputId}>
     <span>{field.label}</span>
     {field.required&&<span className="a-question-field-required" aria-hidden="true">*</span>}
    </label>
    {field.description&&<p id={descId} className="a-caption a-question-field-desc">{field.description}</p>}
    <input id={inputId} type="text" className="a-question-field-input" value={current}
     maxLength={QUESTION_FIELD_TEXT_LIMIT} placeholder={field.placeholder||''}
     required={field.required} disabled={locked||disabled} aria-describedby={describedBy}
     onChange={e=>onChange(field.id,e.target.value)}/>
    {errors[field.id]&&<p id={errId} className="a-question-field-error" role="alert">{errors[field.id]}</p>}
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
 if(!fields?.length||!values||typeof values!=='object')return null;
 return <dl className="a-question-fields-summary" data-part="question-fields-summary">
  {fields.map(field=><React.Fragment key={field.id}>
   <dt>{field.label}</dt>
   <dd>{formatFieldAnswerValue(field,values[field.id])}</dd>
  </React.Fragment>)}
 </dl>;
}
