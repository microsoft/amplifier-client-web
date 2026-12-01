// Test-workload admission epoch v69, not a product policy or quota adjustment.
import {readFile,stat} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
export const epoch='accessible-ux-cache-aware-admission-v69-canvas39';
const integer=value=>Number.isSafeInteger(value)&&value>=0;
const parseInteger=text=>{if(!/^\d+$/.test(text.trim()))throw Error('Missing/invalid finite cgroup integer');const n=Number(text.trim());if(!integer(n))throw Error('Invalid cgroup integer');return n};
function pairs(text){return Object.fromEntries(text.trim().split('\n').map(line=>{const [k,v,...rest]=line.trim().split(/\s+/);if(!k||rest.length)throw Error('Invalid cgroup pair');return [k,parseInteger(v)]}))}
function pressure(text){
 const rows=Object.fromEntries(text.trim().split('\n').map(line=>{const [kind,...values]=line.split(/\s+/);return [kind,Object.fromEntries(values.map(value=>value.split('='))) ]}));
 const result={};for(const kind of ['some','full']){const s=rows[kind]?.avg10;if(!/^\d+(\.\d+)?$/.test(s||''))throw Error('Missing/invalid memory PSI');result[kind]=Number(s)}return result;
}
export async function readSnapshot(){
 const root='/sys/fs/cgroup',before=await stat(root),read=name=>readFile(root+'/'+name,'utf8');
 const [current,maximum,pids,pidsMax,high,stats,psi,events]=await Promise.all(['memory.current','memory.max','pids.current','pids.max','memory.high','memory.stat','memory.pressure','memory.events'].map(read));
 const after=await stat(root);if(before.ino!==after.ino)throw Error('Cgroup identity changed while reading');
 return {at:new Date().toISOString(),epoch,inode:before.ino,current:parseInteger(current),maximum:parseInteger(maximum),pids:parseInteger(pids),pidsMax:parseInteger(pidsMax),high:high.trim(),stats:pairs(stats),psi:pressure(psi),events:pairs(events)};
}
export function evaluate(s,{baseline=null,busy=false,admission=true}={}){
 const reasons=[];
 if(!s||!['inode','current','maximum','pids','pidsMax'].every(k=>integer(s[k]))||!s.stats||!s.psi||!s.events)return {allowed:false,reasons:['Missing/invalid cgroup snapshot'],unqualified:true};
 const fields=['inactive_file','file_dirty','file_writeback','shmem'];
 if(!fields.every(k=>integer(s.stats[k]))||!['oom','oom_kill'].every(k=>integer(s.events[k]))||!['some','full'].every(k=>Number.isFinite(s.psi[k])&&s.psi[k]>=0))return {allowed:false,reasons:['Missing/invalid stat, PSI or OOM counter'],unqualified:true};
 if(s.inode!==20711821||s.maximum!==4294967296||s.pidsMax!==512||s.high!=='max')reasons.push('Bounded workload identity/limits differ from v69');
 for(const [k,value] of Object.entries({oom:32,oom_kill:11}))if(s.events[k]!==value)reasons.push('Pinned v69 OOM baseline changed: '+k);
 let unqualified=reasons.length>0;
 if(baseline){
  if(s.inode!==baseline.inode||s.maximum!==baseline.maximum||s.pidsMax!==baseline.pidsMax){reasons.push('Cgroup identity/limits changed');unqualified=true}
  for(const k of ['oom','oom_kill'])if(!integer(baseline.events?.[k])||s.events[k]!==baseline.events[k]){reasons.push('OOM counter changed or baseline invalid: '+k);unqualified=true}
 }
 const raw=s.maximum-s.current;
 const inactiveClean=Math.max(0,s.stats.inactive_file-s.stats.file_dirty-s.stats.file_writeback-s.stats.shmem);
 const effective=raw+inactiveClean; // Never credit active_file or reclaimable slab.
 if(busy)reasons.push('Existing Entry65 lock busy');
 if(admission){
  if(raw<268435456)reasons.push('Raw floor below 256MiB');
  if(effective<1610612736)reasons.push('Effective estimate below 1536MiB');
  if(s.pids>350)reasons.push('Workload PID count exceeds 350');
  if(s.psi.some>=5||s.psi.full>=1)reasons.push('Workload PSI exceeds v69 admission threshold');
 }
 return {allowed:reasons.length===0,reasons,unqualified,raw,inactiveClean,effective,estimateOnly:true};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{const snapshot=await readSnapshot(),decision=evaluate(snapshot);console.log(JSON.stringify({snapshot,decision}));if(!decision.allowed)process.exitCode=76}catch(error){console.log(JSON.stringify({decision:{allowed:false,unqualified:true,reasons:[error.message]}}));process.exitCode=76}
}
