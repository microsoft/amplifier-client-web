// Telegram, quiet hours and test delivery against the host's notification
// contract: notifications.get, notifications.save and notifications.test only.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
import {settingsCatalog} from '../src/settings-catalog.js';
import {readManagementResult} from '../src/management-result.js';
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {NotificationSettings}=await server.ssrLoadModule('/src/notification-settings.jsx');
test.after(()=>server.close());globalThis.IS_REACT_ACT_ENVIRONMENT=true;

async function mount(t,settings={},props={}){
 const prior={window:globalThis.window,document:globalThis.document};
 globalThis.window=new EventTarget();globalThis.document=new EventTarget();
 let renderer,state={view:{},notificationSettings:{server:'https://ntfy.sh',enabled:false,telegramEnabled:false,quietHoursEnabled:false,quietHoursStart:'22:00',quietHoursEnd:'07:00',quietHoursTimezone:'',...settings}},sequence=0;
 const calls=[];
 const update=async(patch={})=>{state={...state,...patch};await act(async()=>renderer.update(render()))};
 const send=async(name,args)=>{
  if(name==='view.update'){state={...state,view:{...state.view,...args.patch}};renderer.update(render());return {accepted:true}}
  calls.push([name,args]);return {accepted:true,operationId:'op-'+ ++sequence};
 };
 const render=()=>React.createElement(NotificationSettings,{state,act:send,...props});
 await act(async()=>{renderer=create(render())});
 t.after(async()=>{await act(async()=>renderer.unmount());for(const [key,value] of Object.entries(prior)){if(value===undefined)delete globalThis[key];else globalThis[key]=value}});
 const byId=id=>renderer.root.findByProps({id});
 const button=label=>renderer.root.findAllByType('button').find(node=>node.children.includes(label));
 const phoneSwitch=()=>renderer.root.findAllByType('input').find(node=>node.props.type==='checkbox'&&node.props['data-action']==='view.update'&&node.props.id===undefined);
 return {calls,byId,button,update,phoneSwitch,
  draft:()=>state.view.maintenanceDraft||{},
  text:()=>JSON.stringify(renderer.toJSON()),
  type:(id,value)=>act(async()=>byId(id).props.onChange({target:{value}})),
  check:(id,checked)=>act(async()=>byId(id).props.onChange({target:{checked}})),
  click:label=>act(async()=>button(label).props.onClick()),
  settle:(action,phase,error)=>update({actionStatus:{[action]:{commandId:'op-'+sequence,phase,error}}})};
}

test('Telegram credentials are private, outbound only and cleared only after the save completes',async t=>{
 const ui=await mount(t);
 for(const id of ['notify-telegram-token','notify-telegram-chat']){
  const input=ui.byId(id).props;
  assert.equal(input.type,'password');assert.equal(input.autoComplete,'off');assert.equal(input['data-private'],'true');
 }
 assert.match(ui.text(),/outbound only/);assert.match(ui.text(),/does not read or act/);
 assert.equal(ui.button('Save Telegram connection'),undefined);
 await ui.check('notify-telegram',true);
 assert.deepEqual(ui.calls,[],'An unconfigured channel is only a draft until saved');
 assert.equal(ui.button('Save Telegram connection').props.disabled,true,'Both values are required to turn it on');
 await ui.type('notify-telegram-token','  123:synthetic-token  ');await ui.type('notify-telegram-chat','@synthetic_channel');
 await ui.click('Save Telegram connection');
 assert.deepEqual(ui.calls,[['notifications.save',{patch:{telegramEnabled:true,telegramBotToken:'123:synthetic-token',telegramChatId:'@synthetic_channel'}}]]);
 assert.equal(ui.byId('notify-telegram-chat').props.value,'@synthetic_channel','Acknowledgement is not completion');
 await ui.update({notificationSettings:{telegramEnabled:true,telegramBotTokenConfigured:true,telegramChatIdConfigured:true}});
 await ui.settle('notifications.save','ready');
 assert.equal(ui.byId('notify-telegram-token').props.value,'');assert.equal(ui.byId('notify-telegram-chat').props.value,'');
 assert.doesNotMatch(ui.text(),/synthetic-token|synthetic_channel/,'Saved values are never echoed');
 await ui.update({notificationSettings:{telegramEnabled:false,telegramBotTokenConfigured:true,telegramChatIdConfigured:true}});
 assert.equal(ui.byId('notify-telegram').props.checked,false,'A later host change is not hidden by the saved draft');
 await ui.check('notify-telegram',true);
 assert.deepEqual(ui.calls.at(-1),['notifications.save',{patch:{telegramEnabled:true}}],'A configured channel toggles immediately');
});

test('a refused Telegram save keeps the private entries',async t=>{
 const ui=await mount(t);
 await ui.type('notify-telegram-token','bad token');await ui.click('Save Telegram connection');
 await ui.settle('notifications.save','error','Enter a Telegram bot token');
 assert.equal(ui.byId('notify-telegram-token').props.value,'bad token');assert.match(ui.text(),/Enter a Telegram bot token/);
});

test('quiet hours save the switch immediately and the schedule explicitly',async t=>{
 const ui=await mount(t);
 assert.equal(ui.byId('notify-quiet-start').props.type,'time');assert.equal(ui.byId('notify-quiet-end').props.value,'07:00');
 await ui.check('notify-quiet',true);
 assert.deepEqual(ui.calls,[['notifications.save',{patch:{quietHoursEnabled:true}}]]);
 assert.equal(ui.byId('notify-quiet').props.checked,true);
 await ui.update({notificationSettings:{quietHoursEnabled:true}});await ui.settle('notifications.save','ready');
 await ui.type('notify-quiet-start','21:30');await ui.type('notify-quiet-zone','America/Los_Angeles ');
 await ui.click('Save quiet hours');
 assert.deepEqual(ui.calls.at(-1),['notifications.save',{patch:{quietHoursStart:'21:30',quietHoursEnd:'07:00',quietHoursTimezone:'America/Los_Angeles'}}]);
 await ui.update({notificationSettings:{quietHoursEnabled:true,quietHoursStart:'21:30',quietHoursEnd:'07:00',quietHoursTimezone:'America/Los_Angeles'}});
 await ui.settle('notifications.save','ready');
 assert.equal(ui.button('Save quiet hours'),undefined);assert.equal(ui.byId('notify-quiet-start').props.value,'21:30');
});

test('a test send reads its own completed result and shows each channel',async t=>{
 const reads=[];
 const readResult=async(id,options)=>{reads.push([id,options]);return {phase:'ready',error:null,result:{testedAt:1,quietHoursActive:true,channels:{
  ntfy:{configured:true,enabled:true,status:'sent',detail:'Test notification accepted for delivery.'},
  telegram:{configured:true,enabled:true,status:'failed',detail:'Telegram delivery failed; check the bot token and chat ID.'}}}}};
 const ui=await mount(t,{},{readResult});
 await ui.click('Send test notification');
 assert.deepEqual(ui.calls,[['notifications.test',{channel:'all'}]]);
 assert.equal(ui.button('Sending\u2026').props.disabled,true);
 await ui.update({actionStatus:{'notifications.test':{commandId:'someone-else',phase:'ready'}}});
 assert.deepEqual(reads,[],'Another command cannot settle this send');
 await ui.settle('notifications.test','ready');
 assert.deepEqual(reads,[['op-1',{limit:3}]]);
 for(const expected of ['ntfy: Sent','Telegram: Failed','check the bot token and chat ID','Quiet hours are active'])assert.ok(ui.text().includes(expected),expected);
 await ui.type('notify-test-channel','telegram');await ui.click('Send test notification');
 assert.deepEqual(ui.calls.at(-1),['notifications.test',{channel:'telegram'}]);
 assert.ok(!ui.text().includes('ntfy: Sent'),'A new send removes the previous outcome');
});

for(const [name,outcome,expected] of [['absent',null,/not confirmed/],['failed',{phase:'error',error:'Choose all, ntfy or telegram'},/Choose all, ntfy or telegram/]])
 test(`an ${name} test result is reported without sending again`,async t=>{
  const ui=await mount(t,{},{readResult:async()=>outcome});
  await ui.click('Send test notification');await ui.settle('notifications.test',outcome?'error':'ready');
  assert.match(ui.text(),expected);assert.equal(ui.calls.length,1);
  assert.equal(ui.button('Send test notification').props.disabled,false);
 });

const saveStatus=(commandId,phase='ready')=>({actionStatus:{'notifications.save':{commandId,phase}}});
const fillPhone=async ui=>{await ui.type('notify-topic','synthetic-topic');await ui.type('notify-token','synthetic-token');await ui.click('Save phone connection')};
const phoneEntries=ui=>[ui.byId('notify-topic').props.value,ui.byId('notify-token').props.value];
const saves=ui=>ui.calls.filter(([name])=>name==='notifications.save').length;

test('a save whose status another command replaced settles from its own result',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const reads=[];let outcome=null;
 const ui=await mount(t,{},{readResult:async id=>{reads.push(id);return outcome}});
 await fillPhone(ui);
 await ui.update(saveStatus('someone-else','working'));
 assert.deepEqual(reads,['op-1'],'The accepted operation is read, not the other one');
 assert.equal(ui.button('Saving\u2026').props.disabled,true,'An unpublished result is still pending');
 outcome={phase:'ready',error:null};
 await act(async()=>t.mock.timers.tick(500));
 assert.deepEqual(phoneEntries(ui),['','']);assert.match(ui.text(),/Notification preferences saved/);
 assert.equal(ui.button('Saving\u2026'),undefined);assert.equal(saves(ui),1,'Never saved again');
});

for(const [name,readResult,expected] of [
 ['refused',async()=>({phase:'error',error:'Enter an HTTPS notification server URL'}),/Enter an HTTPS notification server URL/],
 ['unreadable',async()=>{throw Error('offline')},/save is not confirmed/],
 ['never published',async()=>null,/save is not confirmed/]])
 test(`a replaced save status keeps the private entries when its result is ${name}`,async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const ui=await mount(t,{},{readResult});
  await fillPhone(ui);await ui.update(saveStatus('someone-else'));
  await act(async()=>t.mock.timers.tick(10000));
  assert.match(ui.text(),expected);assert.deepEqual(phoneEntries(ui),['synthetic-topic','synthetic-token']);
  assert.equal(ui.button('Save phone connection').props.disabled,false);assert.equal(saves(ui),1);
 });

test('a failed result read is repeated without saving again',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 let reads=0;
 const ui=await mount(t,{},{readResult:async()=>{if(++reads===1)throw Error('offline');return {phase:'ready',error:null}}});
 await fillPhone(ui);await ui.update(saveStatus('someone-else'));
 assert.deepEqual(phoneEntries(ui),['synthetic-topic','synthetic-token']);
 await act(async()=>t.mock.timers.tick(500));
 assert.deepEqual(phoneEntries(ui),['','']);assert.equal(reads,2);assert.equal(saves(ui),1);
});

test('a save whose status never arrives is read after a bounded wait',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const reads=[];
 const ui=await mount(t,{},{readResult:async id=>{reads.push(id);return {phase:'ready',error:null}}});
 await fillPhone(ui);
 await act(async()=>t.mock.timers.tick(14999));
 assert.deepEqual(reads,[]);
 await act(async()=>t.mock.timers.tick(1));
 assert.deepEqual(reads,['op-1']);assert.deepEqual(phoneEntries(ui),['','']);assert.equal(saves(ui),1);
});

test('a confirmed ntfy save clears its unchanged drafts so later host settings show',async t=>{
 const ui=await mount(t);
 await ui.type('notify-server','https://sent.invalid');
 await act(async()=>ui.phoneSwitch().props.onChange({target:{checked:true}}));
 await fillPhone(ui);
 await ui.settle('notifications.save','ready');
 assert.equal(ui.draft().notifyServer,undefined);assert.equal(ui.draft().notifyEnabled,undefined);
 await ui.update({notificationSettings:{server:'https://later.invalid',enabled:false}});
 assert.equal(ui.byId('notify-server').props.value,'https://later.invalid');
 assert.equal(ui.phoneSwitch().props.checked,false);
});

test('a confirmed ntfy save keeps a newer server edit made while it was in flight',async t=>{
 const ui=await mount(t);
 await ui.type('notify-server','https://sent.invalid');
 await act(async()=>ui.phoneSwitch().props.onChange({target:{checked:true}}));
 await fillPhone(ui);
 await ui.type('notify-server','https://newer.invalid');
 await ui.update({notificationSettings:{server:'https://sent.invalid',enabled:true,topicConfigured:true}});
 await ui.settle('notifications.save','ready');
 assert.equal(ui.draft().notifyServer,'https://newer.invalid');assert.equal(ui.draft().notifyEnabled,undefined);
 assert.equal(ui.byId('notify-server').props.value,'https://newer.invalid');
});

for(const [name,send,expected] of [
 ['a lost response',async()=>{throw Error('The connection to Amplifier was interrupted.')},/not confirmed/],
 ['an accepted receipt without an operation',async()=>({accepted:true}),/not confirmed/],
 ['an explicit refusal',async()=>{throw Object.assign(Error('Turn on a channel first'),{accepted:false})},/Turn on a channel first/]])
 test(`a test send with ${name} is worded accurately`,async t=>{
  const ui=await mount(t,{},{act:async action=>action==='notifications.test'?send():{accepted:true}});
  await ui.click('Send test notification');
  assert.match(ui.text(),expected);assert.doesNotMatch(ui.text(),/retry/i);
  assert.equal(ui.button('Send test notification').props.disabled,false);
 });

test('the management result reader returns the structured test outcome',async()=>{
 const paths=[],result={testedAt:1,quietHoursActive:false,channels:{}};
 const read=async path=>{paths.push(new URL(path,'http://fixture.invalid'));return {path:'/managementResults/R',type:'object',nextOffset:null,
  items:[{key:'phase',value:'ready'},{key:'error',value:null},{key:'result',value:result}]}};
 assert.deepEqual(await readManagementResult('R',{read,limit:3}),{phase:'ready',error:null,result});
 assert.equal(paths[0].searchParams.get('limit'),'3');
});

test('the settings catalog names only host notification actions and one Telegram destination',()=>{
 const page=settingsCatalog.categories.flatMap(category=>category.pages).find(row=>row.id==='notifications');
 const controls=page.sections.flatMap(section=>section.controls);
 const actions=[page,...controls].flatMap(row=>[...row.readActions,...row.writeActions]);
 assert.deepEqual([...new Set(actions)].sort(),['notification.request','notifications.get','notifications.save','notifications.test']);
 const telegram=controls.filter(row=>JSON.stringify(row).toLowerCase().includes('telegram'));
 assert.deepEqual(telegram.map(row=>[row.id,row.writeActions]),[['notifications.delivery-actions',['notifications.save','notifications.test']]]);
 assert.ok(!JSON.stringify({...page,sections:[]}).toLowerCase().includes('telegram'));
});
