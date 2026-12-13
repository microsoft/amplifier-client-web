// Local Settings has a separate, explicit adapter. The window presentation wire
// never grants preference, connection or installation authority.
export const nativeSettingsChanged='amplifier-settings-changed';
export const nativeSettingsNavigate='amplifier-settings-navigate';
export const nativeSettingsGroups=['general','ai','computers','appearance','companion','updates','privacy'];
export const nativeSettingKeys=['openAtLogin','tempoEnabled','notificationsEnabled','includeAllChats','tempoOngoingWork','tempoGroupByComputer','tempoComputerHeadings','tempoNoticeVisibility','tempoNoticeSize','tempoShape','tempoPalette','tempoFinish'];
export const nativeSettingActions=['preference','login-settings','connection-local','certificate-setup','connection-add','connection-edit','connection-default','connection-open','connection-disconnect','connection-forget','connection-tempo','manage-devices','service-start','service-stop','service-restart','update-check','update-check-silent','update-install','update-automatic','repair','reset','remove-host','remove-app'];
const label=value=>typeof value==='string'&&value.length<=500&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value);
export function nativeSettingsAdapter(win){
 try{return win?.top===win&&win.amplifierSettings?.version===1&&typeof win.amplifierSettings.read==='function'&&typeof win.amplifierSettings.perform==='function'?win.amplifierSettings:null}catch{return null}
}
export function nativeSettingsSnapshot(value){
 if(value?.version!==1||!Number.isSafeInteger(value.revision)||value.revision<0||!label(value.deviceName)||!value.deviceName||!label(value.appVersion)||!['macos','windows','linux'].includes(value.platform)||!value.preferences||typeof value.preferences!=='object'||!Array.isArray(value.connections)||value.connections.length>100)return null;
 if(value.connections.some(row=>!label(row.id)||!row.id||!label(row.name)||typeof row.isDefault!=='boolean'||!['ready','saved','disconnected','connecting'].includes(row.status)))return null;
 if(value.connectedHost!==null&&value.connectedHost!==undefined&&(!label(value.connectedHost.id)||!label(value.connectedHost.name)||typeof value.connectedHost.isLocal!=='boolean'||typeof value.connectedHost.available!=='boolean'))return null;
 if(!value.localService||!['running','stopped','unknown','busy'].includes(value.localService.state)||!label(value.localService.summary)||!value.updates||!label(value.updates.summary))return null;
 // Copy only presentation values. Credentials and arbitrary native objects never
 // reach React, even if an adapter accidentally includes additional fields.
 const preferences={};for(const key of nativeSettingKeys)if(typeof value.preferences[key]==='boolean'||typeof value.preferences[key]==='string'&&label(value.preferences[key]))preferences[key]=value.preferences[key];
 const flags=(source,keys)=>Object.fromEntries(keys.map(key=>[key,source[key]===true]));
 const supported=(owner,key)=>owner[key]===true||(owner[key]===undefined&&value.platform==='macos');
 const setupLabel=['Check setup','Install Amplifier','Use this computer'].includes(value.localService.setupLabel)?value.localService.setupLabel:'Use this computer';
 return {version:1,revision:value.revision,platform:value.platform,deviceName:value.deviceName,appVersion:value.appVersion,preferences,
  connections:value.connections.map(row=>({id:row.id,name:row.name,isDefault:row.isDefault,status:row.status,
   canTempo:supported(row,'canTempo'),canDisconnect:supported(row,'canDisconnect'),...flags(row,['tempoPaired','tempoPaused']),
   tempoStatus:label(row.tempoStatus)?row.tempoStatus:null})),currentConnectionId:label(value.currentConnectionId)?value.currentConnectionId:null,pairingConnectionId:label(value.pairingConnectionId)?value.pairingConnectionId:null,
  connectedHost:value.connectedHost?{id:value.connectedHost.id,name:value.connectedHost.name,isLocal:value.connectedHost.isLocal,available:value.connectedHost.available}:null,
  canManageDevices:supported(value,'canManageDevices'),
  localService:{setupLabel,state:value.localService.state,summary:value.localService.summary,...flags(value.localService,['canStart','canStop','canRestart','canRepair','canReset','canRemoveHost','canSetupCertificate'])},
  updates:{summary:value.updates.summary,...flags(value.updates,['canCheck','canCheckSilently','canUpdate','canFinish','canRefresh']),automatic:typeof value.updates.automatic==='boolean'?value.updates.automatic:null},
  login:value.login&&label(value.login.detail)?{detail:value.login.detail,needsApproval:value.login.needsApproval===true}:null,
  canRemoveApp:value.canRemoveApp===true,notice:label(value.notice)?value.notice:''};
}
export function nativeSettingsArgs(action,args,revision){
 if(!nativeSettingActions.includes(action)||!Number.isSafeInteger(revision)||revision<0)throw Error('Unsupported Settings action');
 if(action==='preference'){
  if(!nativeSettingKeys.includes(args?.key)||!['boolean','string'].includes(typeof args.value))throw Error('Unsupported preference');
  if(args.key==='tempoNoticeSize'&&!['compact','comfortable','large'].includes(args.value))throw Error('Unsupported notice size');
  return {revision,key:args.key,value:args.value};
 }
 if(action==='update-automatic'){
  if(typeof args?.value!=='boolean')throw Error('Unsupported update preference');
  return {revision,value:args.value};
 }
 if(/^connection-(edit|default|open|disconnect|forget|tempo)$/.test(action)){
  if(!label(args?.id)||!args.id)throw Error('Choose a saved computer');
  return {revision,id:args.id};
 }
 return {revision};
}
