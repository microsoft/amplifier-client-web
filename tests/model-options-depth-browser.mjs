// Every finite captured model/option and pinned voice pair, using production
// components and effect-refusing synthetic peers. No actual host or audio APIs.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {build} from 'esbuild';
import {chromium,expect} from '@playwright/test';
const output=resolve(process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/model-options-depth');
await mkdir(output,{recursive:true});
const fixture=JSON.parse(await readFile(new URL('./fixtures/model-options-depth.json',import.meta.url),'utf8'));
const voices=JSON.parse(await readFile(new URL('../.build-inputs/amplifier_web/voice_options.json',import.meta.url),'utf8'));
const compiled=await build({stdin:{resolveDir:process.cwd(),loader:'jsx',contents:`
 import React from 'react';import {createRoot} from 'react-dom/client';
 import {ProviderSettings} from './src/setup';
 import {VoiceSettings} from './src/settings-personal';
 import {SettingsDraftProvider} from './src/settings-drafts';
 const fixture=${JSON.stringify(fixture)},voices=${JSON.stringify(voices)};
 const root=createRoot(document.getElementById('amp-one'));let generation=0;
 window.calls=[];window.rejectSave=false;window.fixtureEntries=new Map();
 function Frame({kind,provider,model,options={}}){
  const sharedCatalogKey=provider?'fixture-account:'+provider.id:null;
  const [state,setState]=React.useState(()=>kind==='voice'?{
   settings:{preferredVoice:model,voiceName:options.voice||'marin',fallbackVoice:options.fallback??'',fallbackVoiceName:options.fallbackVoice||''},
   voiceConfiguration:{available:true,environmentAvailable:true,source:'environment'},
  }:{
   view:{providerEditor:{id:provider.id,module:provider.module,model,config:'{}',credentialMode:'private',detailOpen:true,dirty:true}},
   setup:{providers:[{id:provider.id,module:provider.module,sharedCatalogKey,credentialsConfigured:true,credential:{hasStoredKey:true},config:{default_model:model}}]},
   modelCatalogs:{[sharedCatalogKey]:{phase:'ready',provenance:'configured',models:provider.models,metadata:{configSchema:{fields:provider.fields}}}},
  });
  const send=async(name,args)=>{
   window.calls.push({name,args});
   if(['providers.list','voice.configuration'].includes(name))return {accepted:true};
   if(name==='view.update'){setState(old=>({...old,view:{...old.view,...args.patch}}));return {accepted:true}}
   if(name==='settings.update'){
    if(window.rejectSave)return {accepted:false,error:'Fixture preference save refused'};
    setState(old=>({...old,settings:{...old.settings,...args.patch}}));return {accepted:true};
   }
   if(name==='providers.save')return {accepted:false,error:'Fixture provider save refused; entries kept'};
   throw Error('Fixture refuses effect: '+name);
  };
  window.fixtureState=()=>({model:state.view?.providerEditor?.model,config:state.view?.providerEditor?.config,voice:state.settings?.voiceName,fallback:state.settings?.fallbackVoice,fallbackVoice:state.settings?.fallbackVoiceName});
  return <SettingsDraftProvider value={{register:(id,entry)=>window.fixtureEntries.set(id,entry),remove:id=>window.fixtureEntries.delete(id)}}>
   <div data-fixture={kind}>{kind==='voice'?<VoiceSettings state={state} act={send}/>:<ProviderSettings state={state} act={send}/>}</div>
  </SettingsDraftProvider>;
 }
 window.mount=(kind,provider,model,options={})=>{window.calls=[];window.rejectSave=false;root.render(<Frame key={++generation} {...{kind,provider,model,options}}/>);};
 window.fixtureReady=true;
`},bundle:true,write:false,format:'iife',platform:'browser',resolveExtensions:['.js','.jsx','.json'],loader:{'.css':'empty'}});
const script=compiled.outputFiles[0].text;
const server=createServer((req,res)=>{res.setHeader('Content-Type',req.url==='/fixture.js'?'application/javascript':'text/html');res.end(req.url==='/fixture.js'?script:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><main id="amp-one"></main><script src="/fixture.js"></script>')});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const report={kind:'synthetic-production-configuration-browser',catalogSource:fixture.source,limits:['Captured finite catalog, not fresh provider qualification.','Native unstyled loopback fixture; no actual server/styled reflow claim.','No refresh/probe/inference/credential write/external account/mic/paid sample invocation.','Actual voice/audio/desktop-device acceptance BLOCKED/NOT RUN: no suitable target exercised.'],cases:[],pageErrors:[]};
let browser;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH||undefined,args:['--disable-dev-shm-usage']});
 const page=await browser.newPage({viewport:{width:1440,height:1000}});page.on('pageerror',e=>report.pageErrors.push(e.message));
 await page.goto(`http://127.0.0.1:${server.address().port}`);await page.waitForFunction(()=>window.fixtureReady);
 async function check(id,options,run){
  const row={id,options,expected:'Configuration controls retain exact choice/draft/error semantics without invoking a real provider or device.',status:'running'};report.cases.push(row);
  try{await run();row.status='passed';row.observed='Assertions completed using actual DOM and synthetic peer.'}catch(error){row.status='failed';row.error=error.message;throw error}
 }
 async function mount(kind,provider,model,options){
  await page.evaluate(({kind,provider,model,options})=>window.mount(kind,provider,model,options),{kind,provider,model,options});
  await expect(page.locator(`[data-fixture=${kind}]`)).toBeVisible();
  if(kind==='provider')await expect(page.locator('#provider-model')).toHaveValue(model);
  else await expect(page.locator('#preferred-voice')).toHaveValue(model);
 }
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:1000});
  for(const provider of fixture.providers)for(const model of [...provider.models,'unlisted/exact-ID']){
   await check(`provider.${provider.id}.${model}.${width}`,{model,fields:provider.fields.map(f=>({id:f.id,choices:f.choices||f.field_type==='boolean'&&['','true','false']||['','https://fixture.invalid/v1']}))},async()=>{
    await mount('provider',provider,model);
    const catalog=page.locator('#provider-model-catalog');
    await expect(catalog).toHaveValue(provider.models.includes(model)?model:'');
    assert.deepEqual(await catalog.locator('option').evaluateAll(nodes=>nodes.map(node=>node.value)),['',...provider.models]);
    const presets=await page.locator('#provider-preset option').evaluateAll(nodes=>nodes.map(node=>({id:node.value,label:node.textContent.trim()})));
    assert.equal(presets.length,12);assert.ok(presets.every(option=>option.label),'every source preset has a visible name');
    for(const field of provider.fields){
     const input=page.locator('#provider-option-'+field.id);
     const shown=(!field.requires_model||!!model)&&Object.entries(field.show_when||{}).every(([,condition])=>condition.startsWith('matches:')?new RegExp(condition.slice(8),'i').test(model):condition.startsWith('not_contains:')?!model.toLowerCase().includes(condition.slice(13)):true);
     if(!shown){await expect(input).toHaveCount(0);continue}
     await expect(input).toBeVisible();await expect(input).toHaveAccessibleDescription(field.prompt);
     const choices=field.choices?['',...field.choices]:field.field_type==='boolean'?['','true','false']:['','https://fixture.invalid/v1'];
     if(field.choices||field.field_type==='boolean')assert.deepEqual(await input.locator('option').evaluateAll(nodes=>nodes.map(n=>n.value)),choices);
     for(const choice of choices){
      if(field.choices||field.field_type==='boolean')await input.selectOption(choice);else await input.fill(choice);
      const cfg=JSON.parse((await page.evaluate(()=>window.fixtureState())).config);
      assert.equal(cfg[field.id],choice===''?(field.id==='reasoning_effort'?null:undefined):field.field_type==='boolean'?choice==='true':choice);
     }
    }
    await page.getByRole('button',{name:'Save provider',exact:true}).click();
    await expect(page.getByRole('alert')).toContainText('Fixture provider save refused');
    assert.equal((await page.evaluate(()=>window.fixtureState())).model,model);
    assert.ok((await page.evaluate(()=>window.calls)).every(c=>['providers.list','view.update','providers.save'].includes(c.name)));
   });
  }
  await check(`provider.json.invalid.review.discard.${width}`,{values:['{','[]','{"x":1}']},async()=>{
   await mount('provider',fixture.providers[0],fixture.providers[0].models[0]);
   await page.getByRole('button',{name:'Show advanced configuration',exact:true}).click();
   const input=page.getByLabel('Provider configuration (JSON)',{exact:true});await input.fill('{');
   await expect(input).toHaveAttribute('aria-invalid','true');await expect(input).toHaveAccessibleDescription(/JSON/);
   await expect(page.getByRole('button',{name:'Save provider',exact:true})).toBeDisabled();
   await input.fill('[]');await expect(input).toHaveAccessibleDescription(/JSON object/);
   await page.getByRole('button',{name:'Hide advanced configuration',exact:true}).click();
   await expect(page.getByRole('alert')).toBeVisible();
   await page.evaluate(()=>window.fixtureEntries.get('providers').review());
   await page.getByRole('button',{name:'Show advanced configuration',exact:true}).click();await expect(input).toHaveValue('[]');
   await input.fill('{"x":1}');await expect(input).not.toHaveAttribute('aria-invalid','true');
   await page.evaluate(()=>window.fixtureEntries.get('providers').discard());
   await expect(page.locator('#provider-id')).toHaveValue('');
   assert.equal((await page.evaluate(()=>window.fixtureState())).config,'{}');
   await expect(page.getByRole('button',{name:'Add provider',exact:true})).toBeVisible();
   assert.ok((await page.evaluate(()=>window.calls)).every(c=>['providers.list','view.update'].includes(c.name)));
  });
  for(const model of voices.models){
   for(const choice of model.voices){
    await check(`voice.${model.id}.${choice.id}.${width}`,{model:model.id,voice:choice.id},async()=>{
     await mount('voice',null,model.id,{voice:choice.id==='marin'?'cedar':'marin'});
     await page.getByRole('button',{name:'Choose a voice',exact:true}).click();
     const radio=page.getByRole('radio',{name:new RegExp('^'+choice.name)});
     await radio.click();await expect(page.getByRole('button',{name:'Choose a voice',exact:true})).toBeFocused();
     assert.equal((await page.evaluate(()=>window.fixtureState())).voice,choice.id);
     assert.deepEqual((await page.evaluate(()=>window.calls)).map(c=>c.name),['voice.configuration','settings.update']);
    });
   }
   await check(`voice.${model.id}.fallback-all.${width}`,{model:model.id,choices:['',...model.voices.map(v=>v.id)]},async()=>{
    await mount('voice',null,model.id,{fallback:model.id});
    await page.getByText('If the preferred model is unavailable',{exact:true}).click();
    const input=page.getByLabel('Fallback speaking voice',{exact:true});
    const choices=['',...model.voices.map(v=>v.id)];assert.deepEqual(await input.locator('option').evaluateAll(nodes=>nodes.map(n=>n.value)),choices);
    for(const value of choices){await input.selectOption(value);assert.equal((await page.evaluate(()=>window.fixtureState())).fallbackVoice,value)}
    for(const value of ['',...voices.models.map(m=>m.id)]){await page.getByLabel('Fallback model',{exact:true}).selectOption(value);assert.equal((await page.evaluate(()=>window.fixtureState())).fallback,value)}
   });
  }
  await check(`voice.search.cancel.failure.local-dictation.${width}`,{dictation:['auto','show','hide']},async()=>{
   await mount('voice',null,voices.models[0].id);
   for(const value of ['auto','show','hide']){await page.getByLabel('Microphone in the message box',{exact:true}).selectOption(value);await expect(page.getByLabel('Microphone in the message box',{exact:true})).toHaveValue(value)}
   await page.getByRole('button',{name:'Choose a voice',exact:true}).click();
   await page.getByLabel('Find a voice',{exact:true}).fill('NO-SUCH-VOICE');await expect(page.getByText('No voices match your search.',{exact:true})).toBeVisible();
   await page.getByRole('button',{name:'Close voice list',exact:true}).click();
   await page.getByRole('button',{name:'Choose a voice',exact:true}).click();await expect(page.getByLabel('Find a voice',{exact:true})).toHaveValue('NO-SUCH-VOICE');
   await page.getByLabel('Find a voice',{exact:true}).fill('Cedar');await page.evaluate(()=>window.rejectSave=true);
   const radio=page.getByRole('radio',{name:/^Cedar/});await radio.click();await expect(page.getByRole('alert')).toContainText('Fixture preference save refused');await expect(radio).toBeVisible();
   assert.ok((await page.evaluate(()=>window.calls)).every(c=>['voice.configuration','settings.update'].includes(c.name)));
  });
 }
 assert.deepEqual(report.pageErrors,[]);
}finally{
 if(browser)await browser.close();
 await new Promise(done=>server.close(done));
 report.finishedAt=new Date().toISOString();await writeFile(output+'/result.json',JSON.stringify(report,null,2)+'\n');
}
console.log(JSON.stringify({output:output+'/result.json',passed:report.cases.filter(c=>c.status==='passed').length,failed:report.cases.filter(c=>c.status==='failed').length,pageErrors:report.pageErrors.length,browserClosed:true,serverClosed:true}));