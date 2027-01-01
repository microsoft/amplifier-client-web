import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {create} from 'react-test-renderer';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';

const server = await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ExternalAgentUsage} = await server.ssrLoadModule('/src/external-agent-usage.jsx');
test.after(() => server.close());

const render = agent => renderToStaticMarkup(React.createElement(ExternalAgentUsage, {
 session:{externalAgent:{id:'remote', ...agent}},
}));

test('shows context, session estimate and prompt counts with their own labels', () => {
 const html = render({
  contextUsage:{used:20, size:100, cost:{amount:0,currency:'USD'}},
  turnUsage:{inputTokens:12,outputTokens:4,cachedReadTokens:0},
 });
 assert.match(html, /Context usage 20 of 100 tokens/);
 assert.match(html, /Estimated session cost/);
 assert.match(html, /Last reported prompt/);
 assert.match(html, /Cache read<\/dt><dd>0 tokens/);
 assert.doesNotMatch(html, /Cache write/);
});

test('omits unavailable usage and prices', () => {
 assert.equal(render({}), '');
 assert.doesNotMatch(render({contextUsage:{used:0,size:100}}), /Estimated session cost/);
});

test('reads retained usage by chat and agent and shows partial coverage', async () => {
 globalThis.IS_REACT_ACT_ENVIRONMENT = true;
 const calls = [];
 let view;
 await React.act(async () => {
  view = create(React.createElement(ExternalAgentUsage, {
   session:{id:'chat', externalAgent:{id:'agent', resolveAttemptUsage:true}},
   act:async (...args) => {
    calls.push(args);
    return {accepted:true, result:{
     attemptId:'attempt', measurement:'partial', tokens:{input:0, output:null},
     estimates:[{amount:'0.02',currency:'USD',coverage:'partial'}],
    }};
   },
  }));
 });
 await React.act(async () => view.root.findByType('button').props.onClick());
 assert.deepEqual(calls, [['conversation.resolveAttemptUsage', {sessionId:'chat', participantId:'agent'}]]);
 const output = JSON.stringify(view.toJSON());
 assert.match(output, /0 tokens/);
 assert.match(output, /Unavailable/);
 assert.match(output, /Partial estimated Attempt cost/);
 await React.act(async () => view.unmount());
});
