import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act as renderAct} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';

const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ChatHelpersSettings,clearChatHelpers}=await server.ssrLoadModule('/src/chat-helpers-settings.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
globalThis.sessionStorage={getItem:()=>null};
globalThis.localStorage={getItem:()=>null,setItem(){}};
test.after(()=>server.close());

function textOf(node){
 if(node==null||typeof node==='boolean')return '';
 if(typeof node==='string'||typeof node==='number')return String(node);
 if(Array.isArray(node))return node.map(textOf).join('');
 return textOf(node.children);
}

const metadata={info:{config_fields:[]},configSchema:{fields:[{id:'reasoning_effort',choices:['low','medium','high'],requires_model:true}]}};
const providers=[
 {id:'sol',displayName:'OpenAI API',module:'provider-openai',enabled:true,sharedCatalogKey:'sol-key'},
 {id:'chatgpt',displayName:'ChatGPT Plan',module:'provider-openai-chatgpt',enabled:true,config:{auth_mode:'chatgpt_plan'},sharedCatalogKey:'chatgpt-key'},
 {id:'disabled-p',displayName:'Disabled',module:'provider-anthropic',enabled:false,sharedCatalogKey:'dis-key'},
];

function baseChatHelpers(overrides={}){
 return {
  autoName:true,
  continuousRenaming:false,
  suggestedMessages:true,
  mode:'auto',
  provider:null,
  model:null,
  effort:null,
  suggestionPrompt:null,
  defaultSuggestionPrompt:'Default helper instruction.',
  resolved:{
   provider:'sol',
   providerDisplayName:'OpenAI API',
   model:'gpt-6-luna',
   effort:null,
   basis:'provider-fast',
   configured:true,
  },
  revision:'rev-1',
  ...overrides,
 };
}

function makeState(chatHelpersOverrides={}){
 return {
  client:{hostInstanceId:crypto.randomUUID(),historyScope:'principal'},
  configurationRevision:1,
  view:{},
  settings:{chatHelpers:baseChatHelpers(chatHelpersOverrides)},
  modelCatalogs:{
   'sol-key':{phase:'ready',supported:true,provenance:'provider-api',models:['gpt-6-luna','gpt-6.1-sol'],metadata},
   'chatgpt-key':{phase:'ready',supported:true,provenance:'provider-api',models:['gpt-5.4-mini','gpt-5.4'],metadata},
  },
 };
}

async function mountSettings(state,handler){
 clearChatHelpers();
 const calls=[];
 let currentState=state;
 const act=async(action,args,meta)=>{
  calls.push({action,args,meta});
  if(handler)return handler(action,args,meta);
  if(action==='providers.chatHelpers'){
   return {accepted:true,result:{chatHelpers:currentState.settings.chatHelpers,providers}};
  }
  if(action==='providers.configureChatHelpers'){
   const next={...currentState.settings.chatHelpers,...args,revision:'rev-'+(calls.length+1)};
   if(args.mode==='auto'){next.provider=null;next.model=null;next.resolved={provider:'sol',providerDisplayName:'OpenAI API',model:'gpt-6-luna',effort:next.effort||null,basis:'provider-fast',configured:true};}
   else if(args.mode==='custom'){const row=providers.find(p=>p.id===args.provider);next.resolved={provider:args.provider,providerDisplayName:row?.displayName||args.provider,model:args.model,effort:next.effort||null,basis:'custom',configured:true};}
   currentState={...currentState,settings:{...currentState.settings,chatHelpers:next}};
   return {accepted:true,result:{chatHelpers:next,providers}};
  }
  return {accepted:true};
 };
 let root;
 const render=async(nextState=currentState)=>{
  currentState=nextState;
  await renderAct(async()=>{
   const el=React.createElement(ChatHelpersSettings,{state:currentState,act});
   if(root)root.update(el);else root=create(el);
  });
 };
 await render();
 return {root,calls,render,get state(){return currentState;},close:()=>renderAct(async()=>root.unmount())};
}

test('ChatHelpersSettings renders default ON toggles, conditional continuous renaming, and zero blurb under Helper model',async()=>{
 const h=await mountSettings(makeState());
 try{
  assert.equal(textOf(h.root.root.findByType('h4').children),'Chat helpers');
  const checkboxes=h.root.root.findAll(node=>node.type==='input'&&node.props.type==='checkbox');
  assert.equal(checkboxes.length,3,'Automatic chat names, Allow continuous renaming, and Suggested next messages');
  assert.equal(checkboxes[0].props.checked,true,'Automatic chat names ON by default');
  assert.equal(checkboxes[1].props.checked,false,'Continuous renaming OFF by default');
  assert.equal(checkboxes[2].props.checked,true,'Suggested next messages ON by default');

  // Helper model row shows Auto + resolved summary and has NO explanatory paragraph under it.
  const modelRow=h.root.root.findByProps({className:'a-settings-row a-chat-helpers-model-row'});
  assert.equal(modelRow.findAllByType('p').length,0,'No explanatory paragraph inside Helper model row');
  const trigger=modelRow.findByProps({className:'a-helper-model-trigger'});
  assert.equal(textOf(trigger.children),'Auto \u00b7 OpenAI API \u00b7 gpt-6-luna');

  // Toggling Automatic chat names OFF saves immediately and hides the continuous-renaming sub-toggle.
  await renderAct(async()=>{await checkboxes[0].props.onChange({target:{checked:false}});});
  const saveCall=h.calls.find(c=>c.action==='providers.configureChatHelpers');
  assert.equal(saveCall.args.autoName,false);
  assert.equal(saveCall.args.scope,'global');
  await h.render();
  const checkboxesAfter=h.root.root.findAll(node=>node.type==='input'&&node.props.type==='checkbox');
  assert.equal(checkboxesAfter.length,2,'Continuous renaming sub-toggle hides when autoName is OFF');

  // Toggling Suggested next messages OFF saves immediately.
  await renderAct(async()=>{await checkboxesAfter[1].props.onChange({target:{checked:false}});});
  const sugSave=h.calls.filter(c=>c.action==='providers.configureChatHelpers').at(-1);
  assert.equal(sugSave.args.suggestedMessages,false);
 }finally{await h.close();}
});

test('Helper model popover offers Auto at top and allows choosing any enabled provider/model including ChatGPT plan',async()=>{
 const h=await mountSettings(makeState());
 try{
  const trigger=h.root.root.findByProps({className:'a-helper-model-trigger'});
  await renderAct(async()=>{trigger.props.onClick();});

  const popover=h.root.root.findByProps({role:'dialog','aria-label':'Helper model'});
  const autoBtn=popover.findByProps({className:'a-helper-auto-option'});
  assert.equal(autoBtn.props['aria-pressed'],true);
  assert.match(textOf(autoBtn.children),/Auto/);
  assert.match(textOf(autoBtn.children),/OpenAI API \u00b7 gpt-6-luna/);

  // Connection dropdown includes enabled providers (including ChatGPT Plan) and excludes disabled ones.
  const providerSelect=popover.find(node=>node.type==='select'&&node.props['aria-label']==='Connection');
  const providerIds=providerSelect.findAllByType('option').map(o=>o.props.value).filter(Boolean);
  assert.deepEqual(providerIds,['sol','chatgpt']);

  // Select ChatGPT Plan and pick gpt-5.4-mini -> commits custom mode and closes popover.
  await renderAct(async()=>{providerSelect.props.onChange({target:{value:'chatgpt'}});});
  const modelSelect=popover.find(node=>node.type==='select'&&node.props['aria-label']==='Helper model');
  await renderAct(async()=>{await modelSelect.props.onChange({target:{value:'gpt-5.4-mini'}});});
  const customSave=h.calls.filter(c=>c.action==='providers.configureChatHelpers').at(-1);
  assert.equal(customSave.args.mode,'custom');
  assert.equal(customSave.args.provider,'chatgpt');
  assert.equal(customSave.args.model,'gpt-5.4-mini');
  assert.equal(h.root.root.findAllByProps({role:'dialog','aria-label':'Helper model'}).length,0,'Popover closes after choosing custom model');

  await h.render();
  assert.equal(textOf(h.root.root.findByProps({className:'a-helper-model-trigger'}).children),'ChatGPT Plan \u00b7 gpt-5.4-mini');

  // Reopen popover and click Auto -> saves {mode: 'auto'} and closes popover.
  await renderAct(async()=>{h.root.root.findByProps({className:'a-helper-model-trigger'}).props.onClick();});
  const autoBtn2=h.root.root.findByProps({className:'a-helper-auto-option'});
  assert.equal(autoBtn2.props['aria-pressed'],false);
  await renderAct(async()=>{await autoBtn2.props.onClick();});
  const autoSave=h.calls.filter(c=>c.action==='providers.configureChatHelpers').at(-1);
  assert.equal(autoSave.args.mode,'auto');
  assert.equal(h.root.root.findAllByProps({role:'dialog','aria-label':'Helper model'}).length,0,'Popover closes after choosing Auto');
 }finally{await h.close();}
});

test('Advanced disclosure starts collapsed and supports reasoning effort and custom suggestion instruction',async()=>{
 const h=await mountSettings(makeState());
 try{
  const details=h.root.root.findByProps({className:'a-suggestion-disclosure a-chat-helpers-advanced'});
  assert.equal(details.props.open,undefined,'Advanced disclosure starts collapsed');
  assert.equal(textOf(details.findByType('summary').children),'Advanced');

  const effortSelect=details.find(node=>node.type==='select'&&node.props['aria-label']==='Helper reasoning effort');
  assert.deepEqual(effortSelect.findAllByType('option').map(o=>o.props.value),['','low','medium','high']);
  await renderAct(async()=>{await effortSelect.props.onChange({target:{value:'low'}});});
  assert.equal(h.calls.filter(c=>c.action==='providers.configureChatHelpers').at(-1).args.effort,'low');

  const textarea=details.findByType('textarea');
  assert.equal(textarea.props.placeholder,'Default helper instruction.');
  await renderAct(async()=>{textarea.props.onChange({target:{value:'Keep suggestions under 8 words.'}});});
  const saveBtn=details.findAllByType('button').find(b=>textOf(b.children)==='Save instruction');
  await renderAct(async()=>{await saveBtn.props.onClick();});
  assert.equal(h.calls.filter(c=>c.action==='providers.configureChatHelpers').at(-1).args.suggestionPrompt,'Keep suggestions under 8 words.');

  await h.render();
  const resetBtn=h.root.root.findByProps({className:'a-suggestion-disclosure a-chat-helpers-advanced'}).findAllByType('button').find(b=>textOf(b.children)==='Reset to default');
  await renderAct(async()=>{await resetBtn.props.onClick();});
  assert.equal(h.calls.filter(c=>c.action==='providers.configureChatHelpers').at(-1).args.suggestionPrompt,null);
 }finally{await h.close();}
});

test('Helper model popover portals inside the modal dialog and stacks above Settings overlays',async()=>{
 const {readFileSync}=await import('node:fs');
 const css=readFileSync(new URL('../src/settings-everyday.css',import.meta.url),'utf8');
 assert.match(css,/#amp-one\.a-chat-shell\s+\.a-model-popover\.a-helper-model-popover[^{]*\{[^}]*z-index\s*:\s*200\b/);
 const popoverSrc=readFileSync(new URL('../src/composer-popover.js',import.meta.url),'utf8');
 assert.match(popoverSrc,/closest\(['"]\.a-overlay > \[role="dialog"\]['"]\)/);
});

test('Helper reasoning effort falls back to catalog model defaults.supported_reasoning_efforts',async()=>{
 const state=makeState({mode:'custom',provider:'sol',model:'future-model',resolved:{provider:'sol',providerDisplayName:'OpenAI API',model:'future-model',effort:null,basis:'custom',configured:true}});
 state.modelCatalogs['sol-key']={phase:'ready',supported:true,provenance:'provider-api',
  models:[{id:'future-model',display_name:'Future Model',defaults:{supported_reasoning_efforts:['low','medium','xhigh']}}],
  metadata:{modelListInfo:{request_reasoning_efforts:{'gpt-6-luna':['low','high']}},configSchema:{fields:[]}}};
 const h=await mountSettings(state);
 try{
  const effortSelect=h.root.root.find(node=>node.type==='select'&&node.props['aria-label']==='Helper reasoning effort');
  assert.deepEqual(effortSelect.findAllByType('option').map(o=>o.props.value),['','low','medium','xhigh']);
 }finally{await h.close();}
});
