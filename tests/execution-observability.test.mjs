import {test} from 'node:test';
import assert from 'node:assert/strict';
import {selectedMetrics,metricsVisible,timingMetrics,metricState} from '../src/execution-observability.js';
import {usageMetrics} from '../src/usage-details.js';

test('explicit scope choices stay independent of detail level and one another',()=>{
 const p={interfaceDetail:'minimal',executionVisibility:{step:true,turn:false,conversation:true},executionMetrics:['costUsd']};
 assert.equal(metricsVisible(p,'step'),true);assert.equal(metricsVisible(p,'turn'),false);assert.equal(metricsVisible(p,'conversation'),true);
 assert.equal(metricsVisible({...p,interfaceDetail:'detailed'},'turn'),false);
 assert.deepEqual(selectedMetrics({...p,executionMetrics:[]}),[]);
 assert.deepEqual(selectedMetrics({executionMetrics:['costUsd','secret']}),['costUsd']);
});
test('display timing uses the record duration and call count without reproducing the record',()=>{
 assert.deepEqual(timingMetrics({phase:'cancelled',startedAt:5,endedAt:7,calls:1},9),{
  elapsedSeconds:{value:2,status:'known'},calls:{value:1,status:'known'},
 });
});
test('missing, reported zero, partial and live duration are distinct',()=>{
 const partial={value:0,status:'partial',knownCalls:1,unknownCalls:2};
 assert.equal(metricState(partial),'Partial');assert.equal(metricState(null),'Unavailable');
 const live=timingMetrics({phase:'running',startedAt:5},9).elapsedSeconds;
 assert.deepEqual(live,{value:4,status:'pending'});assert.equal(metricState(live),'Live');
 assert.equal(timingMetrics({phase:'cancelled',startedAt:5},9).elapsedSeconds,null);
});

test('voice metrics preserve the last duration and incomplete state without inventing cost',()=>{
 const metrics=usageMetrics({voiceSeconds:37.5,usageFinalized:false,usageStatus:'incomplete'});
 assert.equal(metrics.voiceSeconds.value,37.5);
 assert.equal(metricState(metrics.voiceSeconds),'Incomplete');assert.equal(metrics.costUsd.value,null);
 assert.equal(metricState(usageMetrics({voiceSeconds:38,usageFinalized:false,usageStatus:'running'}).voiceSeconds),'Live');
 assert.ok(selectedMetrics({}).includes('voiceSeconds'));
});
