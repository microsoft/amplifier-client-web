export const MCP_TEARDOWN_TIMEOUT = 1000;
const mountedApps=new Set();
let reloadRetirement=null;

// React cleanup does not run before location.reload(). The controlled Reload
// path explicitly retires the same mounted owners after saving local edits.
export function registerMcpRetirement(retire){
 mountedApps.add(retire);
 if(reloadRetirement)reloadRetirement.push(Promise.resolve().then(retire));
 return()=>mountedApps.delete(retire);
}
export async function retireMcpAppsForReload(){
 if(reloadRetirement)throw Error('Tool views are already preparing to reload.');
 const waiting=[];reloadRetirement=waiting;
 try{
  for(const retire of mountedApps)waiting.push(Promise.resolve().then(retire));
  let offset=0;
  // New mounts during a pending acknowledgement join this same reload, rather
  // than slipping through a snapshot of the original owners.
  while(offset<waiting.length){const batch=waiting.slice(offset);offset=waiting.length;await Promise.allSettled(batch);}
 }finally{reloadRetirement=null;}
}

// One request per bridge, dispatched synchronously while its document still
// exists. A peer that rejects or never answers must not hold navigation forever.
export function createMcpTeardown(bridge, timeout = MCP_TEARDOWN_TIMEOUT) {
  let pending;
  return () => {
    if (pending) return pending;
    let request;
    try { request = bridge.teardownResource({}, {timeout}); }
    catch (error) { request = Promise.reject(error); }
    let timer;
    pending = Promise.race([
      Promise.resolve(request).then(() => 'acknowledged', () => 'failed'),
      new Promise(resolve => { timer = setTimeout(() => resolve('timeout'), timeout); }),
    ]).then(outcome => {
      clearTimeout(timer);
      // Closing the transport starts before a replacement is allowed. An
      // unresponsive close cannot create a second unbounded navigation wait.
      try { Promise.resolve(bridge.close()).catch(() => {}); } catch {}
      return outcome;
    });
    return pending;
  };
}