// Set up another Linux computer (#2393 Phase 1C). Synthetic host receipts in the
// merged remoteInstall.* shapes; no SSH, host or browser is qualified here.
import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
import {settingsCatalog} from '../src/settings-catalog.js';

const server=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {LinkedInstancesSettings}=await server.ssrLoadModule('/src/linked-instances-settings.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const realFetch=globalThis.fetch;
test.after(()=>{globalThis.fetch=realFetch;return server.close()});

const SHA='SHA256:'+'A'.repeat(43),DIGEST='cd'.repeat(32),TOKEN='plan-token-must-never-render';
const ORIGIN='https://box.tailnet.ts.net:8941',OPERATION='f'.repeat(32);
// Argument names accepted by the host's definitions(), and the required ones.
const CONTRACT={
 discover:[[],[]],
 probe:[['target','user','port','knownHostKeySha256','acceptNewHostKey'],['target']],
 plan:[['target','user','port','mode','channel','publicOrigin','knownHostKeySha256','trustNewHostKey'],['target']],
 apply:[['target','user','port','mode','confirmationToken','hostKeySha256','publicOrigin','recipeVersion','recipeSha256'],
  ['confirmationToken','target','mode','hostKeySha256','publicOrigin']],
 status:[['operationId','limit'],[]],
};
const candidates=[
 {host:'box',source:'tailscale',displayName:'Box',tailscaleDnsName:'box.tailnet.ts.net',os:'linux',online:true,alreadyLinked:false},
 {host:'lab',source:'ssh_config',displayName:'lab',sshAlias:'lab',alreadyLinked:false},
 {host:'den',source:'both',displayName:'Den',sshAlias:'den',os:'linux',online:false,alreadyLinked:true,linkedInstanceId:'peer-den',label:'den.tailnet.ts.net'},
];
const discovery={candidates,truncated:false,tailscaleAvailable:true,sshConfigRead:true,sshConfigIncludesSkipped:false,linkedInstancesAvailable:true};
const probed=(extra={})=>({target:'box',user:null,port:null,resolvedHost:'box',resolvedPort:22,hostKeyStatus:'trusted',hostKeySha256:SHA,
 hostKeyType:'ssh-ed25519',probed:true,recommendedMode:'install_and_link',notes:[],platform:{os:'Linux',arch:'x86_64',supported:true},
 account:'dev',home:'/home/dev',systemdUser:true,linger:true,existingInstall:false,
 linking:{linkedInstancesEnabled:false,httpsOrigins:[],tailscaleDnsName:'box.tailnet.ts.net',suggestedOrigin:ORIGIN,reachable:null},...extra});
function planned(args,{newKey=false,expiresAt=Math.floor(Date.now()/1000)+600}={}){
 const install=args.mode==='install_and_link';
 const recipe=install?{channel:'recommended',version:'0.146.0',url:'https://example.test/a.whl',sha256:DIGEST}:null;
 const binding={target:args.target,mode:args.mode,hostKeySha256:SHA,publicOrigin:args.publicOrigin||ORIGIN,
  ...(install?{recipeVersion:recipe.version,recipeSha256:DIGEST}:{})};
 return {summary:install?'Install Amplifier 0.146.0 on box and link it at '+ORIGIN+'.':'Link the Amplifier already on box.',
  steps:['Create a single-use link code there','Join it from this computer'],mode:args.mode,target:args.target,user:null,port:null,
  publicOrigin:binding.publicOrigin,recipe,
  security:{hostKeySha256:SHA,hostKeyStatus:newKey?'unknown':'trusted',newHostKey:newKey,recipeSha256:binding.recipeSha256||null,
   bootstrapSha256:install?DIGEST:null,rollbackEligible:install},
  scope:'Install & Link only: you can check whether the other computer is online.',confirmationToken:TOKEN,expiresAt,
  apply:{confirmationToken:TOKEN,...binding}};
}
const operation=(extra={})=>({operationId:OPERATION,phase:'running',step:'installing',message:'Installing. The download can take several minutes.',
 target:'box',mode:'install_and_link',linkedInstanceId:null,rollbackResult:null,startedAt:Date.now()/1000,updatedAt:Date.now()/1000,...extra});

const ok=result=>({status:200,body:{accepted:true,result}});
const refuse=(message,code,status=409)=>({status,body:{accepted:false,error:message,...(code?{code}:{})}});
function host(overrides={}){
 const calls=[],lists=[];let links=[];
 const handlers={discover:()=>ok(discovery),probe:()=>ok(probed()),plan:args=>ok(planned(args)),
  apply:()=>ok(operation({phase:'queued',step:'queued',message:''})),
  status:args=>ok(args.operationId?operation():{operations:[]}),...overrides};
 globalThis.fetch=async(url,options)=>{
  let reply;
  if(url==='/api/linked-instances/v1/list'){
   lists.push(1);reply={status:200,body:{result:{instanceId:'self',origins:[],links}}};
  }else{
   assert.equal(url,'/api/actions');assert.equal(options.method,'POST');
   const body=JSON.parse(options.body),name=body.action.replace(/^remoteInstall\./,'');
   assert.ok(body.action.startsWith('remoteInstall.')&&CONTRACT[name],'host action '+body.action);
   const [allowed,required]=CONTRACT[name];
   for(const key of Object.keys(body.args))assert.ok(allowed.includes(key),body.action+' argument '+key);
   for(const key of required)assert.ok(body.args[key],body.action+' requires '+key);
   assert.ok(body.id);
   calls.push({name,args:body.args,signal:options.signal});
   reply=await handlers[name](body.args);
  }
  return {ok:reply.status<300,status:reply.status,headers:new Headers(),text:async()=>JSON.stringify(reply.body)};
 };
 return {calls,lists,of:name=>calls.filter(call=>call.name===name),setLinks:value=>{links=value}};
}

const content=node=>typeof node==='string'?node:(node.children||[]).map(content).join('');
const page=root=>content(root.root);
const buttons=(root,label)=>root.root.findAllByType('button').filter(node=>content(node)===label);
const button=(root,label)=>{const found=buttons(root,label);assert.equal(found.length,1,'button '+label);return found[0]};
const field=(root,label)=>root.root.findAllByType('label').find(node=>content(node).startsWith(label)).findByType('input');
const settle=()=>act(async()=>{for(let i=0;i<5;i++)await new Promise(setImmediate)});
const click=async(root,label)=>{await act(async()=>{button(root,label).props.onClick()});await settle()};
const submit=async(root,label)=>{
 let form=button(root,label);while(form.type!=='form')form=form.parent;
 await act(async()=>{form.props.onSubmit({preventDefault(){}})});await settle();
};
const type=(root,label,value)=>act(async()=>field(root,label).props.onChange({target:{value}}));
const hostButton=(root,name)=>root.root.findAllByType('button').find(node=>node.props.className==='a-soft a-remote-host'&&content(node).startsWith(name));
const choose=async(root,name)=>{await act(async()=>{hostButton(root,name).props.onClick()});await settle()};
const tick=async(t,ms=2000)=>{await act(async()=>{t.mock.timers.tick(ms)});await settle()};
async function mount(t){
 let root;
 await act(async()=>{root=create(React.createElement(LinkedInstancesSettings,{active:true}))});await settle();
 t.after(()=>act(async()=>root.unmount()));
 return root;
}
async function opened(t){const root=await mount(t);await click(root,'Set up another Linux computer (SSH)');return root}
async function reviewed(t){const root=await opened(t);await choose(root,'Box');await submit(root,'Review plan');return root}
function noSecretInputs(root){
 for(const input of root.root.findAll(node=>['input','textarea','select'].includes(node.type))){
  assert.ok(!['password','file'].includes(input.props.type),'no secret or file input');
  let label=input;while(label&&label.type!=='label')label=label.parent;
  assert.ok(label,'every input has a visible label');
  assert.doesNotMatch(content(label),/password|private key|passphrase|identity file/i);
 }
}

test('settings catalog advertises the host remote install actions on both linked instance entries',()=>{
 const entry=settingsCatalog.categories.flatMap(category=>category.pages).find(row=>row.id==='linked-instances');
 const control=entry.sections[0].controls[0];
 assert.equal(control.label,'Connections between Amplifiers');
 for(const row of [entry,control]){
  assert.deepEqual(row.readActions,['remoteInstall.discover','remoteInstall.probe','remoteInstall.plan','remoteInstall.status']);
  assert.deepEqual(row.writeActions,['remoteInstall.apply']);
 }
});

test('nothing is scanned until the setup section opens',async t=>{
 const api=host(),root=await mount(t);
 assert.equal(api.calls.length,0);
 assert.equal(button(root,'Set up another Linux computer (SSH)').props['aria-expanded'],false);
});

test('discovery lists Tailscale and SSH config computers, marks linked ones, and offers a manual target',async t=>{
 const api=host(),root=await opened(t);
 assert.deepEqual(api.of('discover').map(call=>call.args),[{}]);
 assert.deepEqual(api.of('status').map(call=>call.args),[{limit:5}]);
 assert.match(content(hostButton(root,'Box')),/box · Tailscale · linux/);
 assert.match(content(hostButton(root,'lab')),/SSH config/);
 assert.equal(hostButton(root,'Den'),undefined,'an already linked computer is not offered again');
 assert.match(page(root),/DenAlready linkedden · Tailscale and SSH config · linux · offline/);
 assert.match(page(root),/never asks for a password or private key/);
 assert.ok(field(root,'Computer name, SSH alias or IP address'));
 assert.equal(button(root,'Check computer').props.disabled,true);
 noSecretInputs(root);
});

test('discovery diagnostics are stated without blocking the manual target',async t=>{
 host({discover:()=>ok({...discovery,candidates:[],tailscaleAvailable:false,sshConfigRead:false,sshConfigIncludesSkipped:true,linkedInstancesAvailable:false,truncated:true})});
 const root=await opened(t);
 for(const note of [/No computers were found/,/Tailscale is not available/,/No SSH config was read/,/includes were not read/,/could not be marked/,/shortened/])assert.match(page(root),note);
 assert.ok(field(root,'Computer name, SSH alias or IP address'));
});

test('a manual target sends host, account and port, and refuses an invalid port locally',async t=>{
 const api=host(),root=await opened(t);
 await type(root,'Computer name, SSH alias or IP address',' 10.0.0.9 ');
 await type(root,'Port (optional)','70000');
 assert.equal(button(root,'Check computer').props.disabled,true);
 assert.match(page(root),/from 1 to 65535/);
 await type(root,'Port (optional)','2222');await type(root,'Account (optional)','dev');
 await submit(root,'Check computer');
 assert.deepEqual(api.of('probe').map(call=>call.args),[{target:'10.0.0.9',user:'dev',port:2222}]);
 await type(root,'Account (optional)','other');
 assert.doesNotMatch(page(root),/Check results/,'an edited target drops the old result');
});

test('fresh Linux with linger off shows the exact command and plans an install',async t=>{
 const api=host({probe:()=>ok(probed({linger:false,notes:['Setup will try to keep services running after sign-out. If that is refused, run there: sudo loginctl enable-linger dev']}))});
 const root=await opened(t);await choose(root,'Box');
 assert.deepEqual(api.of('probe')[0].args,{target:'box'});
 assert.match(page(root),/System: Linux · x86_64/);
 assert.match(page(root),/It can be installed and linked/);
 assert.match(page(root),/\(systemd linger\): off/);
 assert.ok(root.root.findAllByType('code').some(node=>content(node)==='sudo loginctl enable-linger dev'));
 await submit(root,'Review plan');
 assert.deepEqual(api.of('plan')[0].args,{target:'box',mode:'install_and_link',knownHostKeySha256:SHA});
 for(const expected of [/Install and link/,/0\.146\.0 \(recommended\)/,new RegExp(DIGEST),new RegExp(ORIGIN),/Confirm before/,/only the unfinished new installation is removed/])assert.match(page(root),expected);
 assert.equal(button(root,'Confirm install and link').props.disabled,false);
 assert.ok(!page(root).includes(TOKEN),'the confirmation token never renders');
 assert.equal(api.of('apply').length,0,'review alone changes nothing');
 noSecretInputs(root);
});

test('a chosen address and channel are sent with a new plan',async t=>{
 const api=host(),root=await reviewed(t);
 await click(root,'Cancel');
 assert.equal(buttons(root,'Confirm install and link').length,0);
 await act(async()=>field(root,'Address this computer uses').props.onChange({target:{value:'https://box.example.test:8941'}}));
 await act(async()=>root.root.findByType('select').props.onChange({target:{value:'preview'}}));
 await submit(root,'Review plan');
 assert.deepEqual(api.of('plan')[1].args,{target:'box',mode:'install_and_link',knownHostKeySha256:SHA,publicOrigin:'https://box.example.test:8941',channel:'preview'});
});

test('an existing installation is only linked',async t=>{
 const api=host({probe:()=>ok(probed({recommendedMode:'link_only',existingInstall:true,linger:false,
  installation:{root:'/home/dev/.local/share/amplifier',launcher:'/home/dev/.local/share/amplifier/bin/amplifier',version:'0.145.40',signals:['service']},
  notes:['Amplifier is already there. It will not be overwritten or restarted.']}))});
 const root=await opened(t);await choose(root,'Box');
 assert.match(page(root),/already installed \(version 0\.145\.40\)/);
 assert.match(page(root),/will not be overwritten or restarted/);
 assert.doesNotMatch(page(root),/systemd linger/);
 assert.equal(root.root.findAllByType('select').length,0,'no channel choice for a link');
 await submit(root,'Review plan');
 assert.deepEqual(api.of('plan')[0].args,{target:'box',mode:'link_only',knownHostKeySha256:SHA});
 assert.match(page(root),/Link existing Amplifier/);
 assert.doesNotMatch(page(root),/Release SHA-256/);
 assert.equal(button(root,'Confirm link').props.disabled,false);
});

for(const [system,reason] of [['Darwin','macOS is planned for Phase 2: unattended setup needs a signed-in desktop session.'],
 ['Windows','Windows is planned for Phase 2: silent setup waits for signed installers (microsoft/amplifier-unified#1917).']]){
 test(`${system} is refused with the host's reason`,async t=>{
  host({probe:()=>ok(probed({platform:{os:system,arch:null,supported:false,reason},recommendedMode:null,probed:system!=='Windows'}))});
  const root=await opened(t);await choose(root,'Box');
  assert.ok(page(root).includes('Not supported yet. '+reason));
  assert.equal(buttons(root,'Review plan').length,0);
 });
}

test('missing systemd and failed SSH sign-in stop before a plan',async t=>{
 let report=probed({systemdUser:false});
 host({probe:()=>ok(report)});
 const root=await opened(t);await choose(root,'Box');
 assert.match(page(root),/systemd user services are not available/);
 assert.equal(buttons(root,'Review plan').length,0);
 report=probed({probed:false,recommendedMode:null,platform:undefined,errorCode:'auth_failed',notes:['SSH sign-in was refused.']});
 await choose(root,'lab');
 assert.match(page(root),/SSH sign-in was refused/);
 assert.equal(buttons(root,'Review plan').length,0);
});

test('an unknown host key needs an explicit comparison before anything connects or plans',async t=>{
 const api=host({
  probe:args=>ok(args.knownHostKeySha256?probed({hostKeyStatus:'unknown'}):probed({hostKeyStatus:'unknown',probed:false,recommendedMode:null,platform:undefined,
   notes:['This host key is not yet known. Compare the fingerprint on that computer, then repeat with knownHostKeySha256 or acceptNewHostKey.']})),
  plan:args=>ok(planned(args,{newKey:true})),
 });
 const root=await opened(t);await choose(root,'Box');
 assert.match(page(root),new RegExp('not yet known\\): '+SHA));
 assert.doesNotMatch(page(root),/acceptNewHostKey/);
 assert.equal(button(root,'Continue with this key').props.disabled,true);
 assert.equal(buttons(root,'Review plan').length,0);
 const box=root.root.findByProps({type:'checkbox'});
 assert.equal(box.props.checked,false);
 await act(async()=>box.props.onChange({target:{checked:true}}));
 await click(root,'Continue with this key');
 assert.deepEqual(api.of('probe')[1].args,{target:'box',knownHostKeySha256:SHA});
 await submit(root,'Review plan');
 assert.deepEqual(api.of('plan')[0].args,{target:'box',mode:'install_and_link',knownHostKeySha256:SHA,trustNewHostKey:true});
 assert.match(page(root),/New host key\. You chose to trust it now\./);
 assert.equal(api.of('apply').length,0);
});

test('a mismatched host key is refused with no way to trust it',async t=>{
 const api=host({probe:()=>ok(probed({hostKeyStatus:'mismatch',probed:false,recommendedMode:null,platform:undefined,
  notes:['The host key differs from the expected key. Nothing was sent. Find out why it changed before you connect.']}))});
 const root=await opened(t);await choose(root,'Box');
 assert.match(page(root),/Refused: the host key does not match/);
 assert.match(page(root),/Nothing was sent/);
 assert.equal(root.root.findAllByProps({type:'checkbox'}).length,0);
 assert.equal(buttons(root,'Review plan').length,0);
 assert.equal(api.of('plan').length,0);
});

test('a host refusal of the plan is shown and cleared by the next check',async t=>{
 host({plan:()=>refuse('Turn on linked instances on this computer first.','remote_install_local_links_off')});
 const root=await reviewed(t);
 assert.match(page(root),/Turn on linked instances on this computer first/);
 await choose(root,'Box');
 assert.doesNotMatch(page(root),/Turn on linked instances on this computer first/);
});

test('an older host without the actions gets a plain next step',async t=>{
 host({discover:()=>refuse('Unknown action: remoteInstall.discover',undefined,404)});
 const root=await opened(t);
 assert.match(page(root),/cannot set up other computers yet\. Update Amplifier/);
});

test('confirm applies once with the exact plan arguments, follows progress and refreshes links',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 let next=operation();
 const api=host({status:args=>ok(args.operationId?next:{operations:[]})});
 const root=await reviewed(t),confirm=button(root,'Confirm install and link').props.onClick;
 await act(async()=>{confirm();confirm()});await settle();
 await act(async()=>{confirm()});await settle();
 assert.equal(api.of('apply').length,1,'a double click never resubmits');
 assert.deepEqual(api.of('apply')[0].args,{confirmationToken:TOKEN,target:'box',mode:'install_and_link',hostKeySha256:SHA,publicOrigin:ORIGIN,recipeVersion:'0.146.0',recipeSha256:DIGEST});
 assert.match(page(root),/Waiting to set up box/);
 assert.equal(buttons(root,'Done').length,0);
 await tick(t);
 assert.deepEqual(api.of('status').at(-1).args,{operationId:OPERATION});
 assert.match(page(root),/Setting up box/);assert.match(page(root),/Installing\. The download can take several minutes/);
 const lists=api.lists.length;
 api.setLinks([{grantId:'g',instanceId:'peer-box',direction:'outgoing',scope:'status',origin:ORIGIN,revoked:false}]);
 next=operation({phase:'ready',step:'done',message:'Linked. Install & Link only.',linkedInstanceId:'peer-box'});
 await tick(t);
 assert.match(page(root),/Linked box/);assert.ok(page(root).includes('It is in your links as '+ORIGIN+'.'));
 assert.equal(api.lists.length,lists+1,'the linked list refreshes once');
 assert.ok(buttons(root,'Check availability').length===1);
 const reads=api.of('status').length;
 await tick(t,60000);
 assert.equal(api.of('status').length,reads,'polling stops when the operation ends');
 assert.ok(!page(root).includes(TOKEN));assert.doesNotMatch(page(root),/amp-link-v1/);
 await click(root,'Done');
 assert.equal(api.of('discover').length,2);
 assert.equal(field(root,'Computer name, SSH alias or IP address').props.value,'');
});

for(const [phase,rollbackResult,heading,cleanup] of [
 ['rolled_back','The unfinished installation was removed.','Setup of box failed and was rolled back','Cleanup: The unfinished installation was removed.'],
 ['failed','kept: No removal was confirmed. Check /home/dev/.local/share/amplifier on that computer.','Setup of box did not finish','Cleanup: kept: No removal was confirmed.'],
 ['failed','unknown','Setup of box did not finish','Cleanup: unknown. Check that computer before you try again.'],
]){
 test(`a ${phase} operation reports cleanup ${rollbackResult.slice(0,12)} and stops polling`,async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const api=host({status:args=>ok(args.operationId?operation({phase,step:'rollback',message:'Setup did not finish.',rollbackResult}):{operations:[]})});
  const root=await reviewed(t);await click(root,'Confirm install and link');await tick(t);
  assert.ok(page(root).includes(heading));assert.ok(page(root).includes(cleanup));
  const reads=api.of('status').length;await tick(t,60000);
  assert.equal(api.of('status').length,reads);
  assert.equal(buttons(root,'Done').length,1);
 });
}

test('a setup still running is picked up on open; inactive pauses and unmount ends polling',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const api=host({status:args=>ok(args.operationId?operation():{operations:[operation({operationId:'a'.repeat(32),phase:'ready'}),operation()]})});
 let root;
 const render=active=>React.createElement(LinkedInstancesSettings,{active});
 await act(async()=>{root=create(render(true))});await settle();
 await click(root,'Set up another Linux computer (SSH)');
 assert.match(page(root),/Setting up box/);
 await tick(t);
 const polls=()=>api.of('status').filter(call=>call.args.operationId).length;
 assert.equal(polls(),1);
 await act(async()=>root.update(render(false)));await tick(t,60000);
 assert.equal(polls(),1,'a hidden page does not poll');
 await act(async()=>root.update(render(true)));await tick(t);
 assert.equal(polls(),2,'the same operation resumes');
 await act(async()=>root.unmount());await tick(t,60000);
 assert.equal(polls(),2);
});

test('unreadable progress stops after five tries and resumes only on request',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 let fail=true;
 const api=host({status:args=>args.operationId&&fail?refuse('busy',undefined,500):ok(args.operationId?operation():{operations:[]})});
 const root=await reviewed(t);await click(root,'Confirm install and link');
 for(let i=0;i<8;i++)await tick(t,20000);
 const polls=()=>api.of('status').filter(call=>call.args.operationId).length;
 assert.equal(polls(),5);
 assert.match(page(root),/Progress could not be read\. Setup may still be running/);
 fail=false;await click(root,'Check progress');await tick(t);
 assert.equal(polls(),6);assert.equal(api.of('apply').length,1);
});

test('an operation lost to a host restart is stated and not polled again',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const api=host({status:args=>args.operationId?refuse('No such operation.','remote_install_not_found',404):ok({operations:[]})});
 const root=await reviewed(t);await click(root,'Confirm install and link');await tick(t);
 assert.match(page(root),/Amplifier restarted and no longer has this progress/);
 const reads=api.of('status').length;await tick(t,60000);
 assert.equal(api.of('status').length,reads);assert.equal(buttons(root,'Done').length,1);
});

test('an unconfirmed apply is never resent; the running operation is found by reading status',async t=>{
 let listed=false;
 const api=host({apply:()=>{listed=true;return {status:502,body:{}}},status:args=>ok(args.operationId?operation():{operations:listed?[operation()]:[]})});
 const root=await reviewed(t);await click(root,'Confirm install and link');
 assert.equal(api.of('apply').length,1);
 assert.deepEqual(api.of('status').at(-1).args,{limit:10});
 assert.match(page(root),/Setting up box/);
});

test('an unconfirmed apply with no operation says so and offers only a read',async t=>{
 const api=host({apply:()=>({status:502,body:{}}),status:args=>ok({operations:args.limit===10?[operation({target:'other'})]:[]})});
 const root=await reviewed(t);await click(root,'Confirm install and link');
 assert.equal(api.of('apply').length,1);
 assert.match(page(root),/No matching setup was found\. Nothing is sent again/);
 assert.equal(buttons(root,'Confirm install and link').length,0,'the used plan cannot be sent again');
 await click(root,'Check unconfirmed setup');
 assert.equal(api.of('apply').length,1);
 assert.equal(api.of('status').filter(call=>call.args.limit===10).length,2);
});

test('a refused apply drops the single-use plan and shows the host reason',async t=>{
 const api=host({apply:()=>refuse('That plan expired. Make a new plan.','remote_install_token_expired')});
 const root=await reviewed(t);await click(root,'Confirm install and link');
 assert.match(page(root),/That plan expired\. Make a new plan/);
 assert.equal(buttons(root,'Confirm install and link').length,0);
 assert.equal(api.of('status').filter(call=>call.args.limit===10).length,0);
});

test('a busy computer keeps the reviewed plan until the person confirms again',async t=>{
 let busy=true;
 const api=host({apply:()=>busy?refuse('Another operation for that computer is waiting or running.','remote_install_busy'):ok(operation({phase:'queued'}))});
 const root=await reviewed(t);await click(root,'Confirm install and link');
 assert.match(page(root),/Another operation for that computer/);assert.equal(api.of('apply').length,1);
 busy=false;await click(root,'Confirm install and link');
 assert.equal(api.of('apply').length,2);assert.match(page(root),/Waiting to set up box/);
});

test('an expired plan cannot be confirmed',async t=>{
 const api=host({plan:args=>ok(planned(args,{expiresAt:Math.floor(Date.now()/1000)-1}))});
 const root=await reviewed(t);
 assert.match(page(root),/This plan expired/);
 assert.equal(button(root,'Confirm install and link').props.disabled,true);
 await act(async()=>{button(root,'Confirm install and link').props.onClick()});await settle();
 assert.equal(api.of('apply').length,0);
});

test('a plan whose apply arguments differ from what is shown is not offered',async t=>{
 host({plan:args=>{const value=planned(args);value.apply.publicOrigin='https://elsewhere.example.test:8941';return ok(value)}});
 const root=await reviewed(t);
 assert.equal(buttons(root,'Confirm install and link').length,0);
 assert.match(page(root),/could not complete that request/);
});
