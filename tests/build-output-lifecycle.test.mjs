// Execute the owning plugin's actual object with filesystem observers only.
// This checks hook selection/output wiring, not a Vite build or packaged bytes.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const configUrl=new URL('../vite.config.js',import.meta.url).href;
const sourceText=readFileSync(new URL(configUrl),'utf8');
const start=sourceText.indexOf("plugins:[{name:'bundle-shareable-skin'");
const end=sourceText.indexOf('\n }}]',start);
assert.ok(start>=0&&end>start,'find the single production companion-output plugin');
const object=sourceText.slice(start+'plugins:['.length,end+'\n }}'.length).replaceAll('import.meta.url','configUrl');
const buildIdentity={id:'fixture-build-id',version:'fixture-version'};
function observe(){
 const effects=[];
 const plugin=new Function('fileURLToPath','URL','configUrl','buildIdentity','source','destination','packageFile','writeFileSync','copyFileSync','cpSync','mkdirSync','build','readFileSync',`return (${object});`)(
  fileURLToPath,URL,configUrl,buildIdentity,'fixture-reference.css','fixture-dist/reference.amplifier.css',
  (name,file)=>`fixture-dependencies/${name}/${file}`,
  (...args)=>effects.push({kind:'write',args}),
  (...args)=>effects.push({kind:'copy',args}),
  (...args)=>effects.push({kind:'copy-directory',args}),
  (...args)=>effects.push({kind:'mkdir',args}),
  async options=>effects.push({kind:'native-settings-build',options}),
  ()=>'<head></head><script type="module" src="/src/native-settings-entry.jsx"></script>');
 return {plugin,effects};
}
test('failed bundle close cannot publish a success stamp or mask its original error',()=>{
 const {plugin,effects}=observe();
 assert.equal(plugin.apply,'build');
 assert.equal(plugin.closeBundle,undefined);
 assert.equal(plugin.buildEnd,undefined);
 assert.equal(typeof plugin.writeBundle,'function');
 // Rollup may call closeBundle on an error or bundle.close() without writing.
 plugin.closeBundle?.();
 assert.deepEqual(effects,[]);
});
test('successful write hook retains build identity, native Settings, reference stylesheet, vendors and licenses',async()=>{
 const {plugin,effects}=observe();await plugin.writeBundle();
 assert.equal(effects[0].kind,'native-settings-build');
 assert.equal(effects[0].options.build.lib.formats[0],'iife');
 const stamp=effects.find(effect=>effect.kind==='write'&&effect.args[0]===fileURLToPath(new URL('../dist/build.json',import.meta.url)));
 assert.equal(stamp.args[1],JSON.stringify(buildIdentity)+'\n');
 assert.ok(effects.some(effect=>effect.kind==='write'&&effect.args[0].endsWith('/dist/native-settings.html')&&effect.args[1].includes('<script defer')));
 assert.ok(effects.some(effect=>effect.kind==='copy'&&effect.args[0]==='fixture-reference.css'));
 assert.ok(effects.some(effect=>effect.kind==='copy'&&effect.args[0]==='fixture-dependencies/babylonjs/babylon.js'));
 assert.equal(effects.filter(effect=>effect.kind==='copy-directory').length,3);
 for(const name of ['mcp-apps','mcp-client','mcp-core','zod','pdfjs'])
  assert.ok(effects.some(effect=>effect.kind==='copy'&&effect.args[1].endsWith(`/licenses/${name}.txt`)),name);
});