import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';

const vite=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
test.after(()=>vite.close());

const {ContextLimits,maintenanceSummary,fmtDelta,computeCapacity}=await vite.ssrLoadModule('/src/context-inspector.jsx');
const {detectFormat,FormattedBody,FORMAT_AUTO_RAW_LIMIT}=await vite.ssrLoadModule('/src/context-inspector-format.jsx');

test('identical missing preflight causes are grouped with every field name',()=>{
 const reason='Exact matching preflight was not captured.';
 const html=renderToStaticMarkup(React.createElement(ContextLimits,{call:{limits:{},budgetStatus:'not_captured',limitEvidence:Object.fromEntries(['requestInputAllowance','providerCount','providerEstimate'].map(k=>[k,{reason,status:'unavailable'}]))}}));
 assert.match(html,/Input allowance · Provider count receipt · Provider fit estimate/);
 assert.equal(html.split(reason).length-1,1);
 assert.match(html,/Not captured/);assert.doesNotMatch(html,/>0<|0%/);
});

test('explicit automatic evidence is distinct from unknown and not reported',()=>{
 const html=renderToStaticMarkup(React.createElement(ContextLimits,{call:{limits:{modelWindow:8000},budgetStatus:'not_reported',limitEvidence:{configuredContextBudget:{status:'automatic',reason:'Automatic policy; no fixed limit.'}}}}));
 assert.match(html,/8,000/);assert.match(html,/Automatic/);assert.match(html,/Not reported/);assert.match(html,/Unknown/);
});

test('historical absence is unknown, not a reason inferred from current settings',()=>{
 const html=renderToStaticMarkup(React.createElement(ContextLimits,{call:{}}));
 assert.match(html,/current settings are not historical evidence/);
 assert.doesNotMatch(html,/Automatic|Unsupported|>0</);
});

test('compact reasonCode and human-friendly source labels render cleanly without retired legacy rows',()=>{
 const html=renderToStaticMarkup(React.createElement(ContextLimits,{call:{
  limits:{modelWindow:null,requestInputAllowance:1000000,reservedOutput:128000},
  budget:{estimated_input_tokens:161200,measurement:{input_tokens:159765}},
  budgetStatus:'captured',
  limitEvidence:{
   modelWindow:{status:'unavailable',reasonCode:'contradictory_provider_default'},
   requestInputAllowance:{status:'captured',source:'provider_budget',reasonCode:'provider_input_allowance'},
   reservedOutput:{status:'captured',source:'provider_budget',reasonCode:'captured_reserve'},
   providerCount:{status:'captured',source:'provider_count',reasonCode:'preflight_count'},
   providerEstimate:{status:'captured',source:'provider_budget',reasonCode:'provider_fit_decision'},
  },
 }}));
 assert.match(html,/smaller than the captured input allowance/);
 assert.match(html,/Source: Provider preflight\./);
 assert.doesNotMatch(html,/provider_budget|provider_count|Configured budget|Compaction threshold/);
});

test('maintenanceSummary matches backend context_maintenance contract',()=>{
 assert.deepEqual(maintenanceSummary({status:'observed',maintenance:{active:{phase:'generating'}}}),{tone:'warn',text:'Compacting (generating)'});
 assert.deepEqual(maintenanceSummary({status:'observed',maintenance:{lastAttempt:{outcome:'failed'}}}),{tone:'warn',text:'Last compaction failed'});
 assert.deepEqual(maintenanceSummary({status:'observed',maintenance:{lastAttempt:{outcome:'installed',checkpointPublished:true}}}),{tone:'ok',text:'Checkpoint active · idle'});
 assert.deepEqual(maintenanceSummary({status:'observed',maintenance:{lastAdmission:{accepted:false,reason:'not_requested'}}}),{tone:'ok',text:'Idle'});
 assert.deepEqual(maintenanceSummary({status:'unavailable',reason:'inspection_timeout'}),{tone:'warn',text:'Status timed out'});
 assert.deepEqual(maintenanceSummary({status:'unavailable',reason:'unsupported'}),{tone:'muted',text:'Unsupported'});
 assert.deepEqual(maintenanceSummary({status:'unavailable',reason:'no_ready_worker'}),{tone:'muted',text:'Worker inactive'});
});

test('signed request deltas format positive, zero, and negative compaction reductions',()=>{
 assert.equal(fmtDelta(453),'+453');
 assert.equal(fmtDelta(0),'+0');
 assert.equal(fmtDelta(-124500),'−124,500');
 assert.equal(fmtDelta(null),null);
});

test('computeCapacity handles independent output reserve, allowance tick, and unknown window',()=>{
 const gemini=computeCapacity({limits:{modelWindow:1048576,requestInputAllowance:983040,reservedOutput:65536},usage:{grossInputTokens:559899}});
 assert.equal(gemini.showAllowanceTick,false);
 assert.equal(gemini.remaining,423141);

 const openai=computeCapacity({limits:{modelWindow:1050000,requestInputAllowance:267904,reservedOutput:128000},usage:{grossInputTokens:248120}});
 assert.equal(openai.showAllowanceTick,true);
 assert.equal(openai.allowanceRemaining,19784);

 const anthropic=computeCapacity({limits:{modelWindow:null,requestInputAllowance:1000000,reservedOutput:128000},budget:{input_limit_independent_of_output:true},usage:{grossInputTokens:159765}});
 assert.equal(anthropic.knownWindow,false);
 assert.equal(anthropic.knownAllowance,true);
 assert.equal(anthropic.independentReserve,true);
 assert.equal(anthropic.allowanceRemaining,840235);
});

test('format detection handles tool envelopes accurately without false OK or dropped non-string content',()=>{
 const failed=detectFormat({category:'conversation',label:'Tool · bash'},JSON.stringify({error:null,success:false,output:{returncode:2,content:[{type:'text',text:'kept'}]}}));
 assert.equal(failed.kind,'tool_envelope');
 const failHtml=renderToStaticMarkup(React.createElement(FormattedBody,{text:'',detected:failed,rawMode:false}));
 assert.match(failHtml,/Exit code/);assert.match(failHtml,/Failed/);assert.doesNotMatch(failHtml,/Status.*OK/);assert.match(failHtml,/kept/);
 // Exactly one Captured text landmark even with nested structured fields.
 assert.equal(failHtml.match(/aria-label="Captured text"/g)?.length,1);

 const strOut=detectFormat({category:'conversation',label:'Tool · bash'},JSON.stringify({error:null,success:true,output:'line1\nline2'}));
 assert.equal(strOut.kind,'tool_envelope');
 const strHtml=renderToStaticMarkup(React.createElement(FormattedBody,{text:'',detected:strOut,rawMode:false}));
 assert.match(strHtml,/line1\nline2/);assert.match(strHtml,/OK/);

 // Contradictory envelopes: failure/error must always override success:true.
 const badRc=detectFormat({category:'conversation',label:'Tool · bash'},JSON.stringify({error:null,success:true,output:{returncode:2,stdout:'nope'}}));
 const badRcHtml=renderToStaticMarkup(React.createElement(FormattedBody,{text:'',detected:badRc,rawMode:false}));
 assert.match(badRcHtml,/Failed/);assert.doesNotMatch(badRcHtml,/Status.*OK/);
 const badErr=detectFormat({category:'conversation',label:'Tool · bash'},JSON.stringify({error:'boom',success:true,output:{returncode:0,stdout:'hi'}}));
 const badErrHtml=renderToStaticMarkup(React.createElement(FormattedBody,{text:'',detected:badErr,rawMode:false}));
 assert.match(badErrHtml,/boom/);assert.doesNotMatch(badErrHtml,/Status.*OK/);
});

test('format detection avoids Markdown misfires on partial pages, tool outputs, redacted JSON, and deep JSON',()=>{
 const partial=detectFormat({category:'conversation',label:'Tool 5'},'{"output": "__init__ **bold**"}',{partialPage:true});
 assert.equal(partial.kind,'text');

 const toolText=detectFormat({category:'conversation',label:'Tool · read_file'},'# python comment\n- list item\n__init__');
 assert.equal(toolText.kind,'text');

 const brokenRedacted=detectFormat({category:'conversation',label:'Tool · bash'},'{"token": [REDACTED]}');
 assert.equal(brokenRedacted.kind,'text');

 // Deeply nested JSON falls back cleanly to raw text.
 let deep='1';for(let i=0;i<24;i++)deep=`{"a":${deep}}`;
 assert.equal(detectFormat({category:'conversation',label:'Tool · bash'},deep).kind,'text');

 // Tool def splits on lastIndexOf('\n{') so braces inside description do not break it.
 const toolDef=detectFormat({category:'tooldefs',label:'Tool · delegate'},'Example:\n{not json}\nRun a sub-agent.\n{"type":"object","properties":{"instruction":{"type":"string"}}}');
 assert.equal(toolDef.kind,'tool_def');
 const defHtml=renderToStaticMarkup(React.createElement(FormattedBody,{text:'',detected:toolDef,rawMode:false}));
 assert.equal(defHtml.match(/aria-label="Captured text"/g)?.length,1);

 // Markdown preserves XML tags literally and auto-raws above 30k.
 const md=detectFormat({category:'instructions',label:'AGENTS.md'},'# Rules\n\n<system-reminder source="x">hi</system-reminder>');
 assert.equal(md.kind,'markdown');
 const mdHtml=renderToStaticMarkup(React.createElement(FormattedBody,{text:'# Rules\n\n<system-reminder source="x">hi</system-reminder>',detected:md,rawMode:false}));
 assert.match(mdHtml,/&lt;system-reminder source=&quot;x&quot;&gt;/);
 assert.equal(detectFormat({category:'instructions',label:'big.md'},'# Big\n'+'a'.repeat(FORMAT_AUTO_RAW_LIMIT+10)).autoRaw,true);
});
