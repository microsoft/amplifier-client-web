// Cheap maintained inventory guard: retirement cannot silently disable a journey
// or leave runnable checks importing the deleted controller implementations.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {join} from 'node:path';
const registry=JSON.parse(readFileSync(new URL('./browser-checks.json',import.meta.url)));
const retirement=JSON.parse(readFileSync(new URL('./retired-computer-journeys.json',import.meta.url)));
test('current Computers registry explicitly replaces retired controller journeys',()=>{
 const ids=registry.scenarios.map(row=>row.id);assert.equal(new Set(ids).size,ids.length);
 for(const id of retirement.registry.retired)assert.ok(!ids.includes(id),id);
 for(const id of [...retirement.registry.replacement,...retirement.registry.retainedChanged])assert.ok(ids.includes(id),id);
 for(const row of registry.scenarios){assert.equal(row.command[0],'node');assert.ok(existsSync(row.command[1]),row.command[1]);}
 assert.equal(retirement.journeys.length,7);
});
test('runnable test sources have no import or source-hash input for deleted controllers',()=>{
 const missing=[];
 const visit=directory=>{for(const e of readdirSync(directory,{withFileTypes:true})){const p=join(directory,e.name);if(e.isDirectory())visit(p);else if(/\.(mjs|jsx)$/.test(p)){
  const text=readFileSync(p,'utf8');
  if(/['"][^'"\n]*\/src\/(?:ui-use|ui-use-setup|desktop-readiness|decision-model-settings)(?:\.jsx|\.css)?['"]/.test(text)||/['"]src\/(?:ui-use|ui-use-setup|desktop-readiness|decision-model-settings)\.(?:jsx|css)['"]/.test(text))missing.push(p);
 }}};
 visit('tests');assert.deepEqual(missing,[]);
});
