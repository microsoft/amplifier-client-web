import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';

const vite=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
test.after(()=>vite.close());

const {ContextLimits}=await vite.ssrLoadModule('/src/context-inspector.jsx');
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

test('format detection identifies tool envelopes, JSON, tool schemas, markdown, and redacted invalid JSON',()=>{
 const env=detectFormat({category:'conversation',label:'Tool · bash'},JSON.stringify({error:null,output:{returncode:0,stdout:'line1\nline2',stderr:''}}));
 assert.equal(env.kind,'tool_envelope');
 const envHtml=renderToStaticMarkup(React.createElement(FormattedBody,{item:{category:'conversation'},text:'',detected:env,rawMode:false}));
 assert.match(envHtml,/Exit code/);assert.match(envHtml,/line1\nline2/);

 const brokenRedacted=detectFormat({category:'conversation',label:'Tool · bash'},'{"token": [REDACTED]}');
 assert.equal(brokenRedacted.kind,'text');

 const toolDef=detectFormat({category:'tooldefs',label:'Tool · delegate'},'Run a sub-agent.\n{"type":"object","properties":{"instruction":{"type":"string"}}}');
 assert.equal(toolDef.kind,'tool_def');
 assert.equal(toolDef.description,'Run a sub-agent.');

 const md=detectFormat({category:'instructions',label:'AGENTS.md'},'# Rules\n\nKeep `<system-reminder source="x">` literal.');
 assert.equal(md.kind,'markdown');
 const mdHtml=renderToStaticMarkup(React.createElement(FormattedBody,{item:{category:'instructions'},text:'# Rules\n\n<system-reminder source="x">hi</system-reminder>',detected:md,rawMode:false}));
 assert.match(mdHtml,/&lt;system-reminder source=&quot;x&quot;&gt;/);

 const huge=detectFormat({category:'instructions',label:'big.md'},'# Big\n'+'a'.repeat(FORMAT_AUTO_RAW_LIMIT+10));
 assert.equal(huge.autoRaw,true);
});
