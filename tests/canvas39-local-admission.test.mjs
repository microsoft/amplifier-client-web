import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluate} from './canvas39-local-admission.mjs';
const snapshot=()=>({inode:20711821,current:3676442624,maximum:4294967296,pids:11,pidsMax:512,high:'max',stats:{inactive_file:1390206976,file_dirty:40960,file_writeback:0,shmem:0,active_file:9999999999,slab_reclaimable:9999999999},psi:{some:0,full:0},events:{oom:32,oom_kill:11}});
const cases=[
 ['cache-aware positive',s=>s,true],
 ['raw floor exact',s=>({...s,current:s.maximum-268435456}),true],
 ['raw floor below',s=>({...s,current:s.maximum-268435455}),false],
 ['effective floor exact',s=>({...s,current:s.maximum-268435456,stats:{...s.stats,inactive_file:1342177280,file_dirty:0}}),true],
 ['effective floor below',s=>({...s,current:s.maximum-268435456,stats:{...s.stats,inactive_file:1342177279,file_dirty:0}}),false],
 ['exclude active file/slab',s=>({...s,stats:{...s.stats,inactive_file:0}}),false],
 ['subtract dirty/writeback/shmem',s=>({...s,stats:{...s.stats,file_dirty:500000000,file_writeback:500000000,shmem:500000000}}),false],
 ['pids 350',s=>({...s,pids:350}),true],
 ['pids 351',s=>({...s,pids:351}),false],
 ['invalid pids maximum',s=>({...s,pidsMax:513}),false],
 ['some PSI boundary',s=>({...s,psi:{...s.psi,some:5}}),false],
 ['full PSI boundary',s=>({...s,psi:{...s.psi,full:1}}),false],
 ['missing stat',s=>({...s,stats:{}}),false],
 ['invalid PSI',s=>({...s,psi:{some:NaN,full:0}}),false],
 ['missing counter',s=>({...s,events:{oom:32}}),false],
 ['cgroup replacement',s=>({...s,inode:20711822}),false],
];
for(const [name,change,allowed] of cases)test('v69 '+name,()=>assert.equal(evaluate(change(snapshot())).allowed,allowed));
test('v69 parent positive exact estimate, no slab/active credit',()=>{
 const value=evaluate(snapshot());assert.equal(value.raw,618524672);assert.equal(value.inactiveClean,1390166016);assert.equal(value.effective,2008690688);
});
test('v69 lock busy prevents admission',()=>{const r=evaluate(snapshot(),{busy:true});assert.equal(r.allowed,false);assert.ok(r.reasons.some(s=>s.includes('lock busy')))});
for(const field of ['oom','oom_kill'])test('v69 new '+field+' disqualifies even after teardown',()=>{
 const baseline=snapshot(),current=snapshot();current.events[field]++;const r=evaluate(current,{baseline,admission:false});assert.equal(r.allowed,false);assert.equal(r.unqualified,true);
});
test('v69 counter regression is not a new clean baseline',()=>{const baseline=snapshot(),current=snapshot();current.events.oom--;assert.equal(evaluate(current,{baseline,admission:false}).unqualified,true)});
test('v69 unchanged postrun counters retain exact result despite no new-admission headroom',()=>{
 const baseline=snapshot(),current=snapshot();current.current=current.maximum;const r=evaluate(current,{baseline,admission:false});assert.equal(r.allowed,true);assert.equal(r.unqualified,false);assert.equal(evaluate(current,{baseline}).allowed,false);
});
for(const field of ['oom','oom_kill'])test('v69 cannot replace pinned '+field+' baseline on a fresh invocation',()=>{
 const current=snapshot();current.events[field]++;
 assert.equal(evaluate(current).allowed,false);
 assert.equal(evaluate(current,{baseline:structuredClone(current)}).unqualified,true);
});
