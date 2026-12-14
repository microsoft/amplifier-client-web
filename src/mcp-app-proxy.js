import {JSONRPCMessageSchema} from '@modelcontextprotocol/core';
import {McpUiInitializeRequestSchema,McpUiInitializedNotificationSchema} from '@modelcontextprotocol/ext-apps/app-bridge';

export const SANDBOX_NONCE='com.microsoft.amplifier/sandboxNonce';
export const PROXY_READY='ui/notifications/sandbox-proxy-ready';
export const RESOURCE_READY='ui/notifications/sandbox-resource-ready';
const loopback=hostname=>['localhost','127.0.0.1','[::1]'].includes(hostname)||hostname.endsWith('.localhost');

function validateCandidate(candidate,host,hostOrigin){
 const proxy=new URL(candidate?.proxyUrl);
 if(candidate.proxyOrigin!==proxy.origin||host.origin===proxy.origin)throw Error('The tool sandbox must use a separate origin from Amplifier.');
 if(proxy.username||proxy.password||proxy.pathname!=='/sandbox.html'||proxy.search)throw Error('The tool sandbox address is invalid.');
 if(proxy.protocol!=='https:'&&!(proxy.protocol==='http:'&&host.protocol==='http:'&&loopback(proxy.hostname)&&loopback(host.hostname)))throw Error('The tool sandbox requires HTTPS outside local development.');
 const parameters=new URLSearchParams(proxy.hash.slice(1)),nonce=parameters.get('nonce');
 if(parameters.get('parentOrigin')!==hostOrigin||!nonce||!/^[A-Za-z0-9_-]{16,128}$/.test(nonce)||candidate.nonce!==nonce)throw Error('The tool sandbox frame binding is invalid.');
 return {proxyUrl:proxy.href,proxyOrigin:proxy.origin,nonce};
}

export function sandboxDescriptor(value,hostOrigin){
 const host=new URL(hostOrigin);
 if(value?.hostOrigin!==host.origin)throw Error('The tool sandbox must use a separate origin from Amplifier.');
 const primary=validateCandidate(value,host,host.origin);
 if(typeof value.html!=='string'||!value.csp||!value.permissions)throw Error('The saved tool resource is incomplete.');
 const fallbacks=Array.isArray(value.fallbackProxies)?value.fallbackProxies.map(item=>validateCandidate(item,host,host.origin)):[];
 return {...value,...primary,candidates:[primary,...fallbacks]};
}

// The stock SDK transport authenticates the source window, but not its origin.
// Implement its public Transport interface without patching SDK internals.
export class McpSandboxTransport{
 constructor(target,origin,nonce,{events=window,schema=JSONRPCMessageSchema}={}){
  this.target=target;this.origin=origin;this.nonce=nonce;this.events=events;this.schema=schema;
  this.started=false;this.closed=false;this.ready=false;this.initialized=false;this.initializeId=null;this.initializeReplied=false;
  this.listener=event=>{
   if(this.closed||event.source!==this.target||event.origin!==this.origin)return;
   const parsed=this.schema.safeParse(event.data);
   if(!parsed.success){if(event.data?.jsonrpc==='2.0')this.onerror?.(Error('The tool sandbox sent an invalid protocol message.'));return;}
   const message=parsed.data;
   if(message.method===PROXY_READY){
    if(message.id!=null||this.ready||message.params?._meta?.[SANDBOX_NONCE]!==this.nonce)return;
    this.ready=true;
   }else if(message.method?.startsWith('ui/notifications/sandbox-')||!this.ready)return;
   else if(message.method==='ui/initialize'){
    if(message.id==null||!McpUiInitializeRequestSchema.safeParse(message).success){
     if(message.id!=null)this.target.postMessage({jsonrpc:'2.0',id:message.id,error:{code:-32602,message:'Invalid App initialization.'}},this.origin);
     return;
    }
    if(this.initializeId!==null)return;
    this.initializeId=message.id;
   }else if(message.method==='ui/notifications/initialized'){
    if(message.id!=null||!McpUiInitializedNotificationSchema.safeParse(message).success||!this.initializeReplied||this.initialized)return;
    this.initialized=true;
   }else if(message.method&&message.method!=='ping'&&!this.initialized){
    if(message.id!=null)this.target.postMessage({jsonrpc:'2.0',id:message.id,error:{code:-32600,message:'Initialize the tool view before sending requests.'}},this.origin);
    return;
   }
   this.onmessage?.(message);
  };
 }
 async start(){if(this.closed)throw Error('This sandbox transport has closed.');if(!this.started){this.started=true;this.events.addEventListener('message',this.listener);}}
 async send(message){
  if(this.closed||!this.ready)throw Error('The tool sandbox is not ready.');
  if(this.initializeId!==null&&message.id===this.initializeId){
   if(Object.hasOwn(message,'result'))this.initializeReplied=true;
   else if(Object.hasOwn(message,'error'))this.initializeId=null;
  }
  if(message.method&&message.method!==RESOURCE_READY&&!this.initialized)throw Error('The tool view has not initialized.');
  this.target.postMessage(message,this.origin);
 }
 async close(){if(this.closed)return;this.closed=true;this.events.removeEventListener('message',this.listener);this.onclose?.();}
}