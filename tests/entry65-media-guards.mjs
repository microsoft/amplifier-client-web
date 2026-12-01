// Install through addInitScript BEFORE any production module mounts.
export function installMediaGuards(options={}){
 const g=window.mediaGuards={installed:true,realAttempts:[],fakeCalls:[],screenTracks:[],audioTracks:[],peers:[],recognitions:[],sentinels:[],
  pickerMode:'resolve',displaySurface:'window',micMode:'resolve',connectMode:'resolve',playReject:false,wakeMode:options.wakeMode||'resolve',
  native:{available:false,host:{id:'literal-host',label:'Literal named desktop host'},code:'unsupported',status:'unavailable'}};
 const deny=name=>(...args)=>{g.realAttempts.push(name);throw Error('Forbidden real API '+name)};
 const record=(name,args)=>g.fakeCalls.push({name,args});
 class Track extends EventTarget{
  constructor(kind){super();this.kind=kind;this.label='Literal public '+kind+' source with a long source label';this.enabled=true;this.muted=false;this.readyState='live';this.stops=0;}
  stop(){record('track.stop',this.kind);this.stops++;this.readyState='ended';}
  getSettings(){return {displaySurface:g.displaySurface}}
 }
 const stream=kind=>{const track=new Track(kind);(kind==='video'?g.screenTracks:g.audioTracks).push(track);return {getTracks:()=>[track],getVideoTracks:()=>kind==='video'?[track]:[],getAudioTracks:()=>kind==='audio'?[track]:[]}};
 Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{
  enumerateDevices:deny('enumerateDevices'),
  getDisplayMedia:args=>{record('fake.getDisplayMedia',args);if(g.pickerMode==='hold')return new Promise((resolve,reject)=>{g.resolvePicker=()=>resolve(stream('video'));g.rejectPicker=reject});if(g.pickerMode==='cancel')return Promise.reject(new DOMException('Literal picker canceled','AbortError'));if(g.pickerMode==='deny')return Promise.reject(new DOMException('Literal denied','NotAllowedError'));if(g.pickerMode==='error')return Promise.reject(Error('Literal picker failed'));return Promise.resolve(stream('video'));},
  getUserMedia:args=>{record('fake.getUserMedia',args);if(g.micMode==='deny')return Promise.reject(new DOMException('Literal microphone rejected','NotAllowedError'));return Promise.resolve(stream('audio'));}
 }});
 // Native functions are never delegated to. This fixture cannot obtain a device.
 for(const name of ['AudioContext','webkitAudioContext','MediaRecorder'])Object.defineProperty(window,name,{configurable:true,value:deny(name)});
 if(navigator.permissions)Object.defineProperty(navigator.permissions,'query',{configurable:true,value:deny('permissions.query')});
 Object.defineProperty(HTMLMediaElement.prototype,'srcObject',{configurable:true,get(){return this.fakeSource},set(v){this.fakeSource=v}});
 HTMLMediaElement.prototype.play=function(){record('fake.video.play');return Promise.resolve()};
 HTMLMediaElement.prototype.pause=function(){record('fake.video.pause')};
 window.ImageCapture=class{constructor(track){if(!g.screenTracks.includes(track))throw Error('Not a fake source');}async grabFrame(){record('fake.grabFrame');const canvas=document.createElement('canvas');canvas.width=16;canvas.height=8;canvas.getContext('2d').fillRect(0,0,16,8);canvas.close=()=>record('fake.bitmap.close');return canvas}};
 class FakeAudio{constructor(){record('fake.Audio')}setAttribute(){}pause(){record('fake.audio.pause')}play(){record('fake.audio.play');return g.playReject?Promise.reject(Error('Literal playback blocked')):Promise.resolve()}}
 window.Audio=FakeAudio;
 class FakePeer extends EventTarget{
  constructor(){super();record('fake.RTCPeerConnection');this.connectionState='new';this.iceGatheringState='complete';g.peers.push(this)}
  createDataChannel(){const channel=this.channel=new EventTarget();channel.readyState='open';channel.send=value=>record('fake.channel.send',JSON.parse(value));channel.close=()=>{channel.readyState='closed';channel.dispatchEvent(new Event('close'))};return channel}
  addTrack(track){if(!g.audioTracks.includes(track))throw Error('Not fake audio')}
  async createOffer(){return {type:'offer',sdp:'v=0\n'}}async setLocalDescription(value){this.localDescription=value}
  async setRemoteDescription(){this.connectionState='connected';this.dispatchEvent(new Event('connectionstatechange'));const e=new Event('track');e.streams=[{}];this.dispatchEvent(e);this.channel.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({type:'session.started',session:{id:'literal-call'}})}))}
  close(){this.connectionState='closed';this.dispatchEvent(new Event('connectionstatechange'))}
 }
 window.RTCPeerConnection=FakePeer;
 const audioSession=new EventTarget();audioSession.state='active';audioSession.type='auto';Object.defineProperty(navigator,'audioSession',{configurable:true,value:audioSession});
 Object.defineProperty(navigator,'mediaSession',{configurable:true,value:{setActionHandler:(name,handler)=>record('fake.mediaSession.handler',{name,active:!!handler}),setMicrophoneActive:value=>record('fake.mediaSession.microphone',value)}});
 class Sentinel extends EventTarget{constructor(){super();this.released=false;g.sentinels.push(this)}async release(){record('fake.wake.release');this.released=true;this.dispatchEvent(new Event('release'))}}
 Object.defineProperty(navigator,'wakeLock',{configurable:true,value:options.wakeMode==='unsupported'?undefined:{request:async type=>{record('fake.wake.request',type);if(g.wakeMode==='reject')throw Error('Literal wake refused');return new Sentinel()}}});
 class Recognition{constructor(){record('fake.recognition.construct');g.recognitions.push(this)}start(){record('fake.recognition.start');g.recognition=this;g.savedResult=this.onresult;g.savedEnd=this.onend}stop(){record('fake.recognition.stop');this.onend?.()}abort(){record('fake.recognition.abort')}}
 Object.defineProperty(window,'SpeechRecognition',{configurable:true,value:options.noRecognition?undefined:Recognition});
 Object.defineProperty(window,'webkitSpeechRecognition',{configurable:true,value:undefined});
 Object.defineProperty(navigator,'userAgent',{configurable:true,value:options.ua||'Literal desktop browser'});
 Object.defineProperty(navigator,'platform',{configurable:true,value:options.platform||'Linux'});
 Object.defineProperty(navigator,'maxTouchPoints',{configurable:true,value:options.touch||0});
 const nativeSet=Storage.prototype.setItem;
 Storage.prototype.setItem=function(key,value){if(key==='amplifier.dictation.visibility'&&g.storageReject)throw new DOMException('Literal quota exceeded','QuotaExceededError');return nativeSet.call(this,key,value)};
 g.emit=(text,{final=true,index=0,late=false}={})=>{const result=Object.assign([{transcript:text}],{isFinal:final});(late?g.savedResult:g.recognition.onresult)?.({resultIndex:index,results:Array.from({length:index},()=>Object.assign([{transcript:'previous'}],{isFinal:false})).concat([result])})};
 g.visibility=value=>{Object.defineProperty(document,'visibilityState',{configurable:true,value});document.dispatchEvent(new Event('visibilitychange'))};
}
