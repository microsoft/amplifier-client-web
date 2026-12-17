import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeSettingsAdapter,nativeSettingsSnapshot,nativeSettingsArgs} from '../src/native-settings.js';

const snapshot=()=>({version:1,revision:3,platform:'macos',deviceName:'This Mac',appVersion:'0.1.25',preferences:{openAtLogin:false,tempoEnabled:true},connections:[{id:'local',name:'This Mac',status:'ready',isDefault:true}],currentConnectionId:'local',connectedHost:{id:'host',name:'This Mac',isLocal:true,available:true},localService:{state:'running',summary:'Running',canStart:false,canStop:true,canRestart:true},updates:{summary:'Up to date',canCheck:true,canUpdate:false,automatic:true}});
test('native settings adapter is unavailable to subframes and ordinary browsers',()=>{
 const win={};win.top=win;assert.equal(nativeSettingsAdapter(win),null);
 const adapter={version:1,read:async()=>snapshot(),perform:async()=>snapshot()};win.amplifierSettings=adapter;
 assert.equal(nativeSettingsAdapter(win),adapter);win.top={};assert.equal(nativeSettingsAdapter(win),null);
 win.top=win;adapter.version=2;assert.equal(nativeSettingsAdapter(win),null);
});
test('native state exposes only display values; addresses and private fields are discarded',()=>{
 const s=snapshot();s.secret='do not forward';s.preferences.token='do not forward';s.connections[0].address='https://user:password@local';s.connections[0].token='private';
 s.connections.push({id:'other',name:'Build PC',status:'saved',isDefault:false,tempoStatus:'Not enabled'});
 const read=nativeSettingsSnapshot(s);assert.equal(read.connections[1].status,'saved');assert.equal(read.connections[1].tempoStatus,'Not enabled');assert.equal(read.deviceName,'This Mac');assert.equal(read.localService.canStop,true);
 assert.equal(read.secret,undefined);assert.equal(read.preferences.token,undefined);assert.equal(read.connections[0].token,undefined);assert.equal(read.connections[0].address,undefined);
 assert.equal(read.localService.canRemoveHost,false);assert.equal(read.canRemoveApp,false);
 s.updates.automatic=null;assert.equal(nativeSettingsSnapshot(s).updates.automatic,null);
});
test('unbound and malformed native states never produce local controls',()=>{
 for(const patch of [{version:2},{revision:-1},{revision:NaN},{deviceName:''},{deviceName:'x\0y'},{platform:'other'},{connections:null},{localService:{state:'assumed',summary:'Ready'}},{updates:null}])assert.equal(nativeSettingsSnapshot({...snapshot(),...patch}),null);
 const s=snapshot();s.connections[0].status='unknown';assert.equal(nativeSettingsSnapshot(s),null);
});
test('saved native connections do not impose a second Settings availability limit',()=>{
 const s=snapshot();s.connections=Array.from({length:101},(_,i)=>({id:`saved-${i}`,name:`Computer ${i}`,status:'saved',isDefault:i===0}));
 assert.equal(nativeSettingsSnapshot(s).connections.length,s.connections.length);
});
test('local actions have closed inputs and retain the displayed revision',()=>{
 assert.deepEqual(nativeSettingsArgs('preference',{key:'tempoEnabled',value:true,token:'private'},9),{revision:9,key:'tempoEnabled',value:true});
 assert.deepEqual(nativeSettingsArgs('connection-edit',{id:'local',address:'ignored'},9),{revision:9,id:'local'});
 assert.deepEqual(nativeSettingsArgs('update-install',{host:'other'},9),{revision:9});
 for(const [action,args] of [['eval',{}],['preference',{key:'token',value:'secret'}],['update-automatic',{value:'yes'}],['connection-forget',{}]])assert.throws(()=>nativeSettingsArgs(action,args,9));
 assert.throws(()=>nativeSettingsArgs('service-start',{},-1));
});
test('silent desktop checks are opt-in and survive native snapshot sanitizing',()=>{
 const value=snapshot();
 for(const canCheckSilently of [undefined,false,'true',true]){
  value.updates.canCheckSilently=canCheckSilently;
  assert.equal(nativeSettingsSnapshot(value).updates.canCheckSilently,canCheckSilently===true);
 }
 assert.deepEqual(nativeSettingsArgs('update-check-silent',{host:'ignored'},3),{revision:3});
});
