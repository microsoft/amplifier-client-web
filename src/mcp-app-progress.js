// Progress keeps the existing App SDK request alive while the person responds.
// It is observation of that request, never a retry or server cancellation.
export function keepMcpRequestAlive(context,signal,{interval=10000,timers=globalThis}={}){
 if(context?._meta?.progressToken==null||typeof context.notify!=='function'||signal?.aborted)return()=>{};
 let sequence=0,closed=false;
 const stop=()=>{if(closed)return;closed=true;timers.clearInterval(timer);signal?.removeEventListener('abort',stop);};
 const timer=timers.setInterval(()=>{
  if(closed||signal?.aborted){stop();return;}
  try{
   Promise.resolve(context.notify({method:'notifications/progress',params:{progressToken:context._meta.progressToken,progress:++sequence}})).catch(stop);
  }catch{stop();}
 },interval);
 signal?.addEventListener('abort',stop,{once:true});
 return stop;
}