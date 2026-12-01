import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
const vite=await createServer({configFile:false,server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
test.after(()=>vite.close());
const {TurnTimeline}=await vite.ssrLoadModule('/src/timeline.jsx');
const {ShellContext}=await vite.ssrLoadModule('/src/shell/runtime.jsx');
function markup(phase,metricsVisible=true,extra={}){
 const data={sessionId:'synthetic',turns:[{id:'turn',phase,startedAt:1,...extra}],nodes:[{id:'tool',kind:'tool',tool:'synthetic.inspect',turnId:'turn',phase,input:'{}'}]};
 return renderToStaticMarkup(React.createElement(ShellContext.Provider,{value:{composition:{presentation:{executionVisibility:{step:metricsVisible,turn:metricsVisible}}}}},React.createElement(TurnTimeline,{data,turnId:'turn',state:{view:{executionExpanded:['turn:turn']}},act:()=>{throw Error('SSR cannot act')}})));
}
for(const metricsVisible of [true,false])test(`outcome_unknown remains visible independently of metrics ${metricsVisible}`,()=>{
 const html=markup('outcome_unknown',metricsVisible);
 assert.match(html,/>Outcome unknown</);assert.doesNotMatch(html,/aria-label="Completed"/);
});
test('unknown outcome does not rename failed and cancelled states',()=>{
 for(const phase of ['failed','cancelled','interrupted']){const html=markup(phase,false);assert.match(html,new RegExp('>'+phase+'<'));assert.doesNotMatch(html,/>Outcome unknown</)}
});
test('partial observation does not expose full aggregate counts',()=>{
 const html=markup('completed',true,{observationWindow:true,partialWindow:true,nodeCounts:{tools:99,models:9}});
 assert.match(html,/Full conversation totals and earlier activity are not included/);assert.doesNotMatch(html,/99 tool calls|9 model calls/);
});
