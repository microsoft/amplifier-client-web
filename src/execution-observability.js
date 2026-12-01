// Presentation over the existing receipt totals, never another usage accumulator.
export const metricChoices = [
 ['elapsedSeconds','Elapsed time'],['grossInputTokens','Input tokens'],['outputTokens','Output tokens'],
 ['grossTotalTokens','Total tokens'],['cacheReadTokens','Cache reads'],['cacheWriteTokens','Cache writes'],
 ['reasoningTokens','Reasoning tokens'],['voiceSeconds','Voice seconds'],['costUsd','Cost'],['calls','Recorded call count'],
];
export const metricKeys=metricChoices.map(([key])=>key);
export function selectedMetrics(presentation={}){
 return Array.isArray(presentation.executionMetrics)?presentation.executionMetrics.filter(key=>metricKeys.includes(key)):metricKeys;
}
export function metricsVisible(presentation={},scope='step'){
 return presentation.executionVisibility?.[scope]??true;
}
export function metricState(metric){
 if(metric?.value==null)return metric?.incompleteCalls>0?'Incomplete':metric?.status==='pending'?'Pending':metric?.status==='empty'?'No recorded calls':'Unavailable';
 return [metric.incompleteCalls>0?'Incomplete':metric.status==='partial'?'Partial':null,metric.status==='pending'||metric.pendingCalls>0?'Live':null,metric.estimatedCalls>0?'Includes estimates':null].filter(Boolean).join(' · ');
}
export function timingMetrics(record,observedAt){
 const live=!Number.isFinite(record.endedAt)&&['running','working','starting','queued','pending','retrying','idle'].includes(record.status||record.phase);
 const end=record.endedAt??(live?observedAt:null);
 const measured=Number.isFinite(record.elapsedSeconds);
 const elapsed=measured?record.elapsedSeconds:
  Number.isFinite(end)&&Number.isFinite(record.startedAt)?Math.max(0,end-record.startedAt):null;
 return {
  elapsedSeconds:elapsed==null?null:{value:elapsed,status:(measured?record.phase==='running':live)?'pending':'known'},
  calls:Number.isFinite(record.calls)?{value:record.calls,status:'known'}:null,
 };
}
