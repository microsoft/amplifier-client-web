// Finite synthetic producer values, not runtime admission or physical evidence.
export const GiB=1024**3;
export const accepted=result=>({accepted:true,result});
export const capacity=(runnerId='runner-a')=>({
 revision:7,runnerId,scope:'Synthetic installation',runner:{backend:'docker',description:'Inert runner'},
 defaults:{maxRunning:2,maxInstances:4,minFreeBytes:GiB},runnerOverrides:{},
 effective:{maxRunning:2,maxInstances:4,minFreeBytes:GiB},
 sources:{maxRunning:'global',maxInstances:'global',minFreeBytes:'global'},limitsScope:'Connection limits'
});
export const machine=()=>({
 supported:true,revision:4,scope:'Synthetic account',limits:{},
 effective:{maxReservedCpu:4,maxReservedMemoryMiB:4096,minAvailableMemoryMiB:1024,minFreeBytes:GiB,maxLoadPercent:80,maxPreparing:2},
 reserved:{cpus:1,memoryMiB:1024,count:1,preparing:0},observed:{availableMemoryMiB:8192,freeBytes:8*GiB}
});
export const backend=(id='a')=>({
 revision:id==='a'?3:9,scope:'Synthetic runner '+id,behavior:'Existing checks continue.',
 limits:{maxRunning:id==='a'?2:6},defaults:{maxRunning:2,maxInstances:4,minFreeBytes:GiB},
 effective:{maxRunning:2,maxInstances:4,minFreeBytes:GiB}
});
export const execution=()=>({
 revision:5,concurrency:{},effectiveConcurrency:{maxTaskChatsPerSource:3,maxEnvironmentsPerChat:2,maxOwnedResources:20,maxOwnedResourcesPerChat:5,maxPendingPeerInputs:0,maxPendingPeerInputsPerSender:0,maxPendingPeerInputsPerAssignment:0,maxPeerMessagesPerMinute:60,maxPendingWatchesPerTarget:4},
 queue:{},effectiveQueue:{maxPending:10,maxPendingPerChat:0,defaultWaitSeconds:0},profiles:{},
 effectiveProfiles:[{id:'python',label:'Python',cpus:2,memoryMiB:2048,pids:256,tmpMiB:128,shmMiB:64,defaultTimeoutSeconds:60,maxTimeoutSeconds:300,preparationTimeoutSeconds:120}]
});
export const runner=()=>({id:'a',name:'Inert machine',connection:'inert-alias',enabled:true,profiles:['python']});
export const runners=()=>({revision:10,scope:'Synthetic connections',runners:[],enrollments:[]});
export const environments=()=>({
 items:[],checks:[],capability:{status:'ready',source:'/inert/source',ownedEnvironments:0,maxEnvironmentsPerChat:2,profiles:[{id:'python',label:'Python',defaultTimeoutSeconds:60}]}
});
export const evidence=(earlier=false)=>({
 recordedBytes:1024,accountedCount:1,unaccountedCount:1,pageSize:20,note:'Finite saved evidence page.',
 nextBefore:earlier?null:'cursor-exact-20',
 items:[{position:earlier?21:1,id:earlier?'older-test':'recent-test',label:'Inert test',totalBytes:1024,sourceBytes:256,workspaceBytes:null,resultBytes:768,workspaceAvailability:'expired',custody:'Original source and results retained.'}]
});
// Every allowed action must have an explicit handler. Unexpected effects fail
// and remain recorded; the fixture never contacts a producer or real device.
export const peers=[];
export function inertPeer(handlers){
 const calls=[],refused=[];
 const act=async(name,args,meta)=>{
  calls.push(structuredClone({name,args,...(meta?{meta}:{})}));
  if(!Object.hasOwn(handlers,name)){refused.push(name);throw Error('Inert peer refuses '+name)}
  return handlers[name](args,meta,calls);
 };
 const peer={act,calls,refused};peers.push(peer);return peer;
}