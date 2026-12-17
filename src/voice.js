import {CallWakeLock} from './call-wake-lock.js';
import {CallAudioSession} from './call-audio-session.js';

const defaults = {ice: 10000, connect: 45000, request: 12000, health: 10000, close: 12000, closeFallback: 2000, pttTail: 220, pttMinHold: 250, pttMaxHold: 60000};
const deferred = () => {let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};

/** Browser media belongs to one setup attempt; accepted work belongs to the host. */
export class VoiceClient {
  constructor({request, onState = () => {}, onError = () => {}, onAction, timeouts = {}}) {
    Object.assign(this, {request, onState, onError});
    this.timeouts = {...defaults, ...timeouts};
    this.state = {status: 'idle', muted: false, micMode: 'open_mic', replyMode: 'spoken', pttTalking: false, pttNotice: null, keepAwake: true, wakeLock: 'off'};
    this.wakeLock = new CallWakeLock({onState: wakeLock => this.update({wakeLock})});
    this.generation = 0;
    this.call = null;
    this.retiredAttempts = new Set();
    this.callAudio = new CallAudioSession({getAudio:()=>this.call?.audio,onState:patch=>this.update(patch),onError,
      onAction:onAction||((action,args)=>this.control(action,{...this.scope(),...args}))});
    this.onPageHide = () => {
      const call = this.call;
      if (!call) return;
      if(call.connecting || call.id)this.request('/api/voice/end', {method:'POST',body:this.identity(call),keepalive:true}).catch(()=>{});
      this.finish(call, {closed:true,finalized:false,workContinues:true});
    };
    window.addEventListener('pagehide', this.onPageHide);
  }

  current(call) {return !!call && this.call === call && !call.closed;}
  scope() {return this.call ? {attemptId:this.call.attemptId,...(this.call.id?{callId:this.call.id}:{})} : null;}
  identity(call) {return {attemptId:call.attemptId,...(call.id?{id:call.id}:{})};}
  matches(scope = {}) {
    return !!this.call && (!scope.callId || scope.callId === this.call.id) && (!scope.attemptId || scope.attemptId === this.call.attemptId);
  }

  update(patch) {
    this.state = {...this.state, ...patch};
    this.onState({...this.state});
    if(patch.status)this.wakeLock.setActive(['connecting','connected'].includes(patch.status));
  }

  async requestWithin(path, options, timeout = this.timeouts.request) {
    const controller = new AbortController();
    let timer;
    try {
      return await Promise.race([
        this.request(path, {...options,signal:controller.signal}),
        new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('The voice control request timed out.')),timeout);}),
      ]);
    } finally {clearTimeout(timer);controller.abort();}
  }

  async gatherIce(call) {
    const peer = call.peer;
    if (peer.iceGatheringState === 'complete') return;
    await new Promise((resolve,reject)=>{
      let timer;
      const finish = error => {
        clearTimeout(timer);
        peer.removeEventListener('icegatheringstatechange',changed);
        call.cancelIce = null;
        error ? reject(error) : resolve();
      };
      const changed = () => {if(peer.iceGatheringState === 'complete')finish();};
      call.cancelIce = () => finish(new Error('Voice setup was canceled.'));
      timer = setTimeout(()=>finish(new Error('Voice could not gather network connection details. Check your network and try again.')),this.timeouts.ice);
      peer.addEventListener('icegatheringstatechange',changed);
      changed();
    });
  }

  applyOutputReplyMode(call) {
    if (!this.current(call) || call.closing) return;
    const silent = call.replyMode === 'silent';
    this.callAudio.setOutputSilent(silent);
    if (!call.audio) return;
    if (silent) {
      call.audio.muted = true;
      call.audio.pause();
      call.audio.srcObject = null;
    } else {
      call.audio.muted = false;
      if (call.remoteStream) {
        if (call.audio.srcObject !== call.remoteStream) call.audio.srcObject = call.remoteStream;
        this.callAudio.resumePlayback();
      }
    }
  }

  async start({provider = 'auto', sessionId = null, attemptId = crypto.randomUUID(), micMode, replyMode} = {}) {
    if (this.call || this.retiredAttempts.has(attemptId)) return this.state;
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
      throw new Error('Voice needs a browser with microphone and WebRTC support, on localhost or HTTPS.');
    }
    const explicitReplyMode = replyMode === 'silent' || replyMode === 'spoken' ? replyMode : null;
    const call = this.call = {generation:++this.generation,attemptId,sessionId,controls:new Set(),final:deferred(),
      pttPending:false,pttTalking:false,pttHoldSeq:0,pttStartedAt:null,pttTailTimer:null,pttWatchdogTimer:null,
      replyMode:explicitReplyMode||'spoken',desiredReplyMode:explicitReplyMode,remoteStream:null,replyModeSeq:0,replyModeInFlight:0,replyModeQueue:null};
    this.update({status:'connecting',id:null,attemptId,sessionId,error:null,muted:false,micMode:'open_mic',replyMode:call.replyMode,pttTalking:false,pttNotice:null,finalized:false,controlStatus:'connecting',provider:null,model:null,fallbackReason:null});
    try {
      const config = await this.requestWithin('/api/voice/config');
      if (!this.current(call)) return this.state;
      if (!config.available) throw new Error(config.reason || 'Voice is not configured on the host.');
      const effectiveMicMode = micMode === 'push_to_talk' || micMode === 'open_mic' ? micMode : (config.micMode === 'push_to_talk' ? 'push_to_talk' : 'open_mic');
      const configReplyMode = config.replyMode === 'silent' ? 'silent' : 'spoken';
      const initialReplyMode = call.desiredReplyMode || configReplyMode;
      call.micMode = effectiveMicMode;
      if (call.replyMode !== 'silent') call.replyMode = initialReplyMode;
      this.update({muted:effectiveMicMode==='push_to_talk'||this.state.muted,micMode:effectiveMicMode,replyMode:call.replyMode,pttTalking:false});
      this.callAudio.setOutputSilent(call.replyMode === 'silent');
      this.callAudio.start();
      this.callAudio.setMuted(this.state.muted);
      const stream = await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
      if (!this.current(call) || call.closing) {
        stream.getTracks().forEach(track=>track.stop());
        return this.state;
      }
      call.stream = stream;
      stream.getAudioTracks().forEach(track=>{track.enabled=!this.state.muted;});
      this.callAudio.attachStream(stream);
      const peer = call.peer = new RTCPeerConnection();
      call.audio = new Audio();
      call.audio.autoplay = true;
      call.audio.setAttribute('playsinline','');
      if (call.replyMode === 'silent') {
        call.audio.muted = true;
        call.audio.srcObject = null;
        call.audio.pause();
      }
      peer.addEventListener('track',event=>{
        if (!this.current(call) || call.closing) return;
        call.remoteStream = event.streams[0] || new MediaStream([event.track]);
        if (call.replyMode === 'silent') {
          call.audio.muted = true;
          call.audio.srcObject = null;
          call.audio.pause();
          this.callAudio.setOutputSilent(true);
          return;
        }
        call.audio.muted = false;
        call.audio.srcObject = call.remoteStream;
        this.callAudio.resumePlayback();
      });
      stream.getTracks().forEach(track=>peer.addTrack(track,stream));
      const channel = call.events = peer.createDataChannel('oai-events');
      channel.addEventListener('open',()=>this.ready(call));
      channel.addEventListener('message',event=>{
        if (!this.current(call)) return;
        let data;
        try {data=JSON.parse(event.data);} catch {return;}
        // The server records transcripts and owns delegation. These events only
        // establish media readiness and finalization for this browser's call.
        if (data.type === 'session.started' && (!data.session?.id || data.session.id === call.id)) {
          call.started = true;
          this.ready(call);
        } else if (data.type === 'session.closed') {
          this.finish(call,{closed:true,finalized:true,workContinues:true,usage:data.usage,reason:data.reason});
        } else if(data.type==='error') {
          this.report(call,'Voice provider reported an error: '+(data.error?.code||'unknown'));
        }
      });
      for (const name of ['close','error']) channel.addEventListener(name,()=>{
        if(this.current(call) && !call.closing)this.fail(call,'Voice control disconnected. Your background work continues.');
      });
      peer.addEventListener('connectionstatechange',()=>{
        if (!this.current(call) || call.closing) return;
        if (peer.connectionState === 'connected') {
          clearTimeout(call.mediaTimer);
          call.mediaTimer = null;
          this.update({mediaStatus:'connected'});
          this.ready(call);
        } else if (peer.connectionState === 'disconnected') {
          this.update({mediaStatus:'reconnecting'});
          call.mediaTimer ||= setTimeout(()=>this.fail(call,'Voice media did not reconnect. Your background work continues.'),this.timeouts.health);
        } else if (['failed','closed'].includes(peer.connectionState)) {
          this.fail(call,'The voice connection failed. Your background work continues.');
        }
      });
      call.connectionTimer = setTimeout(()=>this.fail(call,'Voice media could not connect. Check microphone and network access, then try again.'),this.timeouts.connect);
      await peer.setLocalDescription(await peer.createOffer());
      if (!this.current(call) || call.closing) return this.state;
      await this.gatherIce(call);
      if (!this.current(call) || call.closing) return this.state;
      // Keep receiving a late creation response so cancellation can clean up
      // precisely the session it created, without touching a replacement call.
      call.connecting = true;
      const sentReplyMode = call.desiredReplyMode || configReplyMode;
      const answer = await this.request('/api/voice/connect',{method:'POST',body:{sdp:peer.localDescription.sdp,provider,sessionId,attemptId,...(effectiveMicMode==='push_to_talk'?{micMode:'push_to_talk'}:{}),...(sentReplyMode==='silent'?{replyMode:'silent'}:call.desiredReplyMode==='spoken'?{replyMode:'spoken'}:{})}});
      call.id = answer.id;
      if (!this.current(call) || call.closing) {
        this.requestWithin('/api/voice/end',{method:'POST',body:this.identity(call)}).catch(()=>{});
        return this.state;
      }
      call.provider = answer.provider;
      call.micMode = answer.micMode || effectiveMicMode;
      const negotiatedReplyMode = answer.replyMode === 'silent' || answer.replyMode === 'spoken' ? answer.replyMode : sentReplyMode;
      const pendingDesired = call.desiredReplyMode;
      const wantedReplyMode = pendingDesired || (call.replyMode === 'silent' ? 'silent' : null);
      const needsReplyModeReconcile = Boolean(wantedReplyMode && wantedReplyMode !== negotiatedReplyMode);
      call.replyMode = wantedReplyMode === 'silent' ? 'silent' : negotiatedReplyMode;
      // A host may negotiate PTT even when this caller did not request it.
      if(call.micMode==='push_to_talk') {
        call.stream.getAudioTracks().forEach(track=>{track.enabled=false;});
        this.callAudio.setMuted(true);
      }
      this.applyOutputReplyMode(call);
      this.update({id:answer.id,provider:answer.provider,model:answer.model,voice:answer.voice,preferredModel:answer.preferredModel,fallbackReason:answer.fallbackReason||null,micMode:call.micMode,replyMode:call.replyMode,pttTalking:false,...(call.micMode==='push_to_talk'?{muted:true}:{})});
      if (needsReplyModeReconcile) void this.setReplyMode(wantedReplyMode);
      await peer.setRemoteDescription({type:'answer',sdp:answer.sdp});
      this.ready(call);
      return this.state;
    } catch (error) {
      if (!this.current(call) || call.closing) return this.state;
      const explanation = error.name === 'NotAllowedError' ? 'Microphone access was declined. Allow microphone access for this site, then call again.' : error.message;
      if (call.id) this.requestWithin('/api/voice/end',{method:'POST',body:this.identity(call)}).catch(()=>{});
      this.finish(call,{closed:true,finalized:false,workContinues:true});
      this.update({status:'error',error:explanation});
      throw new Error(explanation);
    }
  }

  async ready(call) {
    if (!this.current(call) || call.closing || call.readySent || !call.id || call.peer.connectionState !== 'connected' || call.events.readyState !== 'open' || call.provider === 'live' && !call.started) return;
    call.readySent = true;
    try {
      await this.requestWithin('/api/voice/ready',{method:'POST',body:this.identity(call)});
      if (!this.current(call) || call.closing) return;
      clearTimeout(call.connectionTimer);
      this.update({status:'connected',controlStatus:'ready',mediaStatus:'connected'});
    } catch (error) {
      if (this.current(call) && !call.closing) this.fail(call,error.message);
    }
  }

  /** Reconcile host control health only for the call this browser owns. */
  sync(voice = {}, hostConnected = true) {
    const call = this.call;
    if (!call || call.closing || !call.id) return;
    if (voice.id === call.id) {
      if (['ended','disconnected'].includes(voice.status)) {
        this.finish(call,{closed:true,finalized:voice.finalized===true,workContinues:true,usage:voice.usage});
        return;
      }
      if (voice.status === 'error' || voice.controlStatus === 'error') {
        this.fail(call,voice.error||'Voice control disconnected. Your background work continues.');
        return;
      }
      // Unversioned host snapshots may silence output safely, but never re-enable spoken audio from silent.
      if (voice.replyMode === 'silent' && !call.replyModeInFlight && call.replyMode !== 'silent') {
        call.replyMode = 'silent';
        call.desiredReplyMode = 'silent';
        this.applyOutputReplyMode(call);
        this.update({replyMode: 'silent'});
      }
      if(voice.error)this.report(call,voice.error);
    }
    if (!hostConnected) {
      if(this.state.controlStatus!=='reconnecting')this.update({controlStatus:'reconnecting'});
      void this.cancelPushToTalk();
      call.hostTimer ||= setTimeout(()=>this.fail(call,'The connection to Amplifier did not recover. Your background work continues.'),this.timeouts.health);
    } else {
      clearTimeout(call.hostTimer);call.hostTimer=null;
      if(this.state.status==='connected' && this.state.controlStatus!=='ready')this.update({controlStatus:'ready'});
    }
  }

  control(action, args = {}) {
    if (!this.matches(args)) return Promise.resolve({closed:true,ignored:true});
    const call = this.call;
    if (args.controlId && call.controls.has(args.controlId)) return call.ending || Promise.resolve();
    if (args.controlId) call.controls.add(args.controlId);
    if (action === 'call.mute') this.setMuted(args.muted);
    if (action === 'call.replyMode') return this.setReplyMode(args.replyMode);
    if (action === 'call.end') return this.end(args);
    return Promise.resolve();
  }

  /** Reply-mode requests stay FIFO-ordered after failure; callers still observe their own result. */
  enqueueReplyMode(call, mode) {
    const send = () => {
      if (!this.current(call) || call.closing || !call.id) return Promise.resolve();
      return this.requestWithin('/api/voice/reply-mode', {
        method: 'POST',
        body: {id: call.id, replyMode: mode},
      });
    };
    const start = () => {
      try { return Promise.resolve(send()); } catch (error) { return Promise.reject(error); }
    };
    const result = call.replyModeQueue ? call.replyModeQueue.then(start) : start();
    const clear = () => { if (call.replyModeQueue === settled) call.replyModeQueue = null; };
    const settled = result.then(clear, clear);
    call.replyModeQueue = settled;
    return result;
  }

  async setReplyMode(mode) {
    if (mode !== 'silent' && mode !== 'spoken') return this.state;
    const call = this.call;
    if (!this.current(call) || call.closing) return this.state;
    const seq = ++call.replyModeSeq;
    call.desiredReplyMode = mode;
    if (mode === 'silent') {
      call.replyMode = 'silent';
      this.applyOutputReplyMode(call);
      this.update({replyMode: 'silent'});
    }
    if (!call.id) return this.state;
    call.replyModeInFlight += 1;
    try {
      const response = await this.enqueueReplyMode(call, mode);
      if (!this.current(call) || call.closing || call.replyModeSeq !== seq) return this.state;
      if (response?.accepted === false) {
        throw new Error(response?.error || 'Could not change voice reply mode.');
      }
      const confirmed = mode === 'silent' ? 'silent' : (response?.replyMode === 'silent' || response?.replyMode === 'spoken' ? response.replyMode : mode);
      call.replyMode = confirmed;
      this.applyOutputReplyMode(call);
      this.update({replyMode: confirmed});
      return this.state;
    } catch (error) {
      if (this.current(call) && !call.closing && call.replyModeSeq === seq) {
        this.applyOutputReplyMode(call);
        this.report(call, error?.message || 'Could not change voice reply mode.');
      }
      return this.state;
    } finally {
      call.replyModeInFlight = Math.max(0, call.replyModeInFlight - 1);
    }
  }

  setKeepAwake(enabled) {this.update({keepAwake:Boolean(enabled)});this.wakeLock.setEnabled(Boolean(enabled));}
  setMuted(muted) {
    const call = this.call;
    if (!call || call.closing) return;
    const value = Boolean(muted);
    if(call.micMode==='push_to_talk') {
      if(value && (call.pttPending || call.pttTalking))return this.cancelPushToTalk();
      // Only an explicit hold can open a PTT microphone, including OS mute controls.
      if(!call.pttTalking) {
        call.stream?.getAudioTracks().forEach(track=>{track.enabled=false;});
        this.update({muted:true,pttTalking:false});
        this.callAudio.setMuted(true);
      }
      return;
    }
    call.stream?.getAudioTracks().forEach(track=>{track.enabled=!value;});
    this.update({muted:value});
    this.callAudio.setMuted(value);
  }

  /** Requests stay ordered after failure, but callers still observe their own result. */
  enqueuePushToTalk(call, action) {
    const result = (call.pttQueue || Promise.resolve()).then(()=>{
      if(!this.current(call) || call.closing || !call.id)return;
      return this.requestWithin('/api/voice/ptt',{method:'POST',body:{id:call.id,action}});
    });
    call.pttQueue = result.catch(()=>{}); // Never replay an uncertain request.
    return result;
  }

  clearPushToTalkTimers(call) {
    clearTimeout(call.pttWatchdogTimer);call.pttWatchdogTimer=null;
    clearTimeout(call.pttTailTimer);call.pttTailTimer=null;
    call.pttTailDone?.();call.pttTailDone=null;call.pttTailPromise=null;
    call.pttHoldSeq += 1;
    call.pttPending=false;call.pttTalking=false;call.pttStartedAt=null;
  }

  beginPushToTalk() {
    const call = this.call;
    if(!this.current(call) || call.closing || !call.id || call.micMode!=='push_to_talk' || this.state.status!=='connected' || this.state.controlStatus!=='ready')return Promise.resolve();
    if(call.pttPending || call.pttTalking && call.pttTailTimer == null)return Promise.resolve();
    if(call.pttTailTimer != null) {
      // Same utterance: keep its start time and absolute watchdog deadline.
      clearTimeout(call.pttTailTimer);call.pttTailTimer=null;
      call.pttTailDone?.();call.pttTailDone=null;call.pttTailPromise=null;
      return Promise.resolve();
    }
    const seq=++call.pttHoldSeq;
    call.pttPending=true;
    call.stream?.getAudioTracks().forEach(track=>{track.enabled=false;});
    this.update({pttNotice:null});
    return this.enqueuePushToTalk(call,'begin').then(()=>{
      // Release, cancel or teardown can win while begin is in flight.
      if(!this.current(call) || call.closing || call.pttHoldSeq!==seq)return;
      call.pttPending=false;call.pttTalking=true;call.pttStartedAt=Date.now();
      call.stream?.getAudioTracks().forEach(track=>{track.enabled=true;});
      this.update({muted:false,pttTalking:true,pttNotice:null});
      this.callAudio.setMuted(false);
      call.pttWatchdogTimer=setTimeout(()=>{
        if(this.current(call) && !call.closing && call.pttHoldSeq===seq)
          void this.cancelPushToTalk('Push-to-talk timed out after 60 seconds and was canceled.');
      },this.timeouts.pttMaxHold);
    },()=>{
      if(!this.current(call) || call.closing || call.pttHoldSeq!==seq)return;
      call.pttPending=false;
      call.stream?.getAudioTracks().forEach(track=>{track.enabled=false;});
      this.update({pttNotice:'Could not start push-to-talk. Try again.'});
    });
  }

  commitPushToTalk() {
    const call = this.call;
    if(!this.current(call) || call.closing || call.micMode!=='push_to_talk')return Promise.resolve();
    if(call.pttPending)return this.cancelPushToTalk();
    if(!call.pttTalking || call.pttTailTimer != null)return Promise.resolve();
    if(Date.now()-(call.pttStartedAt || 0)<this.timeouts.pttMinHold)return this.cancelPushToTalk();
    const seq=call.pttHoldSeq,tail=deferred();
    call.pttTailPromise=tail.promise;call.pttTailDone=tail.resolve;
    call.pttTailTimer=setTimeout(()=>{
      call.pttTailTimer=null;call.pttTailDone=null;call.pttTailPromise=null;
      if(!this.current(call) || call.closing || call.pttHoldSeq!==seq){tail.resolve();return;}
      clearTimeout(call.pttWatchdogTimer);call.pttWatchdogTimer=null;
      call.stream?.getAudioTracks().forEach(track=>{track.enabled=false;});
      call.pttTalking=false;call.pttStartedAt=null;
      this.update({muted:true,pttTalking:false});
      this.callAudio.setMuted(true);
      this.enqueuePushToTalk(call,'commit').catch(()=>{
        if(this.current(call) && !call.closing && call.pttHoldSeq===seq)
          this.update({pttNotice:'Push-to-talk could not send that turn.'});
      }).then(tail.resolve);
    },this.timeouts.pttTail);
    return tail.promise;
  }

  cancelPushToTalk(reason = null) {
    const call = this.call;
    if(!this.current(call) || call.micMode!=='push_to_talk')return Promise.resolve();
    if(!call.pttPending && !call.pttTalking && call.pttTailTimer == null)return Promise.resolve();
    this.clearPushToTalkTimers(call);
    call.stream?.getAudioTracks().forEach(track=>{track.enabled=false;});
    this.update({muted:true,pttTalking:false,...(reason?{pttNotice:reason}:{})});
    this.callAudio.setMuted(true);
    return this.enqueuePushToTalk(call,'cancel').catch(()=>{});
  }

  fail(call, message) {
    if (!this.current(call) || call.closing) return;
    this.update({controlStatus:'error'});
    this.report(call,message);
    this.end(this.scope());
  }

  report(call, message) {
    if(!this.current(call)||call.closing||call.reportedError===message)return;
    call.reportedError=message;
    this.update({error:message});
    this.onError(new Error(message));
  }

  end(scope = {}) {
    if (!this.matches(scope)) return Promise.resolve({closed:true,finalized:this.state.finalized===true,workContinues:true});
    const call = this.call;
    if (call.ending) return call.ending;
    call.closing = true;
    this.clearPushToTalkTimers(call);
    call.cancelIce?.();
    clearTimeout(call.connectionTimer);clearTimeout(call.mediaTimer);clearTimeout(call.hostTimer);
    // A local hangup never waits for HTTP before silencing microphone/speaker.
    call.stream?.getAudioTracks().forEach(track=>{track.enabled=false;});
    if(call.audio){call.audio.muted=true;call.audio.pause();}
    this.callAudio.setMuted(true);
    this.update({status:'ending',muted:true,pttTalking:false,controlStatus:'ending',mediaStatus:'ending'});
    if(!call.connecting && !call.id){const result={closed:true,finalized:true,workContinues:true};this.finish(call,result);return Promise.resolve(result);}
    const controller = new AbortController();
    let timer, fallback;
    const closeThroughMedia = () => {
      if(!this.current(call) || call.provider!=='live' || !call.started || call.events?.readyState!=='open' || call.closeSent)return;
      call.closeSent=true;
      try{call.events.send(JSON.stringify({type:'session.close',event_id:crypto.randomUUID()}));}catch{}
    };
    const timeout = new Promise(resolve=>{timer=setTimeout(()=>resolve({closed:true,finalized:false,workContinues:true}),this.timeouts.close);});
    // The sideband normally owns close. The primary transport can still finish
    // a Live session if the browser's application-server connection is stalled.
    fallback=setTimeout(closeThroughMedia,this.timeouts.closeFallback);
    const request = this.request('/api/voice/end',{method:'POST',body:this.identity(call),signal:controller.signal}).catch(()=>{closeThroughMedia();return call.final.promise;});
    call.ending = Promise.race([call.final.promise,request,timeout]).then(result=>{
      const final = {closed:true,workContinues:true,...result,finalized:result?.finalized===true};
      if(this.current(call))this.finish(call,final);
      if(call.id && !final.finalized)this.onError(new Error('Call ended locally. Final provider usage could not be confirmed.'));
      return final;
    }).finally(()=>{clearTimeout(timer);clearTimeout(fallback);controller.abort();});
    return call.ending;
  }

  finish(call, result) {
    if (!this.current(call)) return;
    this.clearPushToTalkTimers(call);
    if(call.micMode==='push_to_talk')call.stream?.getAudioTracks().forEach(track=>{track.enabled=false;});
    call.closed = true;
    ++this.generation;
    this.retiredAttempts.add(call.attemptId);
    if(this.retiredAttempts.size>100)this.retiredAttempts.delete(this.retiredAttempts.values().next().value);
    this.release(call);
    this.call = null;
    this.update({status:'ended',id:null,attemptId:null,pttTalking:false,finalized:result.finalized===true,controlStatus:'ended',mediaStatus:'ended'});
    call.final.resolve(result);
  }

  release(call) {
    this.callAudio.stop();
    this.wakeLock.setActive(false);
    clearTimeout(call.connectionTimer);clearTimeout(call.mediaTimer);clearTimeout(call.hostTimer);
    call.cancelIce?.();
    call.stream?.getTracks().forEach(track=>track.stop());
    call.events?.close();call.peer?.close();
    if(call.audio){call.audio.pause();call.audio.srcObject=null;}
    call.remoteStream = null;
  }

  dispose() {
    this.onPageHide();
    window.removeEventListener('pagehide',this.onPageHide);
    this.wakeLock.dispose();this.callAudio.dispose();
  }
}
