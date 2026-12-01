// Compile once, stop normally, then run the browser against immutable private
// output. This is a test fixture build, not a product artifact or release.
import {build} from 'vite';
import {mkdir,readFile,writeFile,readdir,realpath} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
const root=fileURLToPath(new URL('../',import.meta.url)),out=process.env.CANVAS39_PREPARED_DIR;
assert.ok(out,'Explicit private prepared directory required');
await mkdir(out,{recursive:false});
const sourceFiles=['package.json','package-lock.json','build-inputs.lock.json','tests/canvas39-app-build.mjs','tests/canvas39-app-browser.mjs','tests/canvas39-app-fixture.jsx','tests/canvas39-app-records.mjs','tests/canvas39-app-cases.mjs'];
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const sources=Object.fromEntries(await Promise.all(sourceFiles.map(async file=>[file,digest(await readFile(path.join(root,file)))])));
const modulesDir=await realpath(path.join(root,'node_modules')),graph=new Map();
// Rollup's actual module graph includes local/transitive/CSS/dependency inputs;
// worker bundles get the same collector. No hand-picked eight-file shortcut.
function captureInputs(kind){
 return {name:'canvas39-exact-inputs-'+kind,async generateBundle(){
  for(const id of this.getModuleIds()){
   const info=this.getModuleInfo(id),file=id.split('?')[0],row={kind,id,transformedSha256:typeof info?.code==='string'?digest(info.code):null};
   if(path.isAbsolute(file)){
    const actual=await realpath(file).catch(()=>null);
    if(actual){
     assert.ok(actual.startsWith(root)||actual.startsWith(modulesDir+'/')||actual.startsWith(path.dirname(root)+'/.build-inputs/'),'Unexpected build input '+actual);
     const bytes=await readFile(actual);row.file=actual;row.sha256=digest(bytes);row.bytes=bytes.length;
    }
   }
   assert.ok(row.file||row.transformedSha256,'Unbound compiled input '+id);
   graph.set(kind+':'+id,row);
  }
 }};
}
await build({root,configFile:false,publicDir:false,cacheDir:path.join(out,'cache'),logLevel:'warn',plugins:[captureInputs('main')],worker:{plugins:()=>[captureInputs('worker')]},build:{outDir:out,emptyOutDir:false,write:true,minify:false,cssCodeSplit:false,reportCompressedSize:false,rollupOptions:{input:path.join(root,'tests/canvas39-app-fixture.jsx'),output:{entryFileNames:'fixture.js',chunkFileNames:'assets/[name]-[hash].js',assetFileNames:'assets/[name][extname]'}}}});
const files={};
async function walk(folder){
 for(const row of await readdir(folder,{withFileTypes:true})){const file=path.join(folder,row.name);if(row.isDirectory())await walk(file);else files['/'+path.relative(out,file).replaceAll(path.sep,'/')]=digest(await readFile(file))}
}
await walk(out);assert.ok(files['/fixture.js']);assert.ok(Object.keys(files).some(file=>file.endsWith('.css')));
const inputs=[...graph.values()].sort((a,b)=>(a.kind+':'+a.id).localeCompare(b.kind+':'+b.id));
for(const required of ['src/api.js','src/writing-blocks.js','src/reference.css','src/a2ui.jsx','src/canvas-app-viewer.jsx','src/inline-artifacts.jsx','src/outputs.jsx'])assert.ok(inputs.some(row=>row.file===path.join(root,required)),'Missing actual graph input '+required);
for(const pkg of ['vite','rollup','esbuild','react','react-dom']){
 const file=path.join(modulesDir,pkg,'package.json'),bytes=await readFile(file),data=JSON.parse(bytes);
 sources[file]={version:data.version,sha256:digest(bytes)};
}
const inputGraphBytes=JSON.stringify({kind:'ACTUAL_ROLLUP_MAIN_AND_WORKER_INPUTS',inputs},null,2)+'\n';
await writeFile(path.join(out,'input-graph.json'),inputGraphBytes,{flag:'wx'});
const inputGraph={file:'input-graph.json',sha256:digest(inputGraphBytes),modules:inputs.length,fileInputs:inputs.filter(row=>row.file).length,workerModules:inputs.filter(row=>row.kind==='worker').length};
await writeFile(path.join(out,'manifest.json'),JSON.stringify({kind:'PRIVATE_FIXTURE_BUILD_NOT_PRODUCT',sources,inputGraph,files},null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({compiled:true,files:Object.keys(files).length,sourceFiles:sources,inputGraph,compilerMustExitBeforeBrowser:true}));