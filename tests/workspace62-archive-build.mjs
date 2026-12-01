// Finite consumer fixture bundle, NOT the production Vite/release artifact.
// Compile and exit before launching Chromium; no watcher/compiler overlaps it.
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,isAbsolute,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const out=process.env.WORKSPACE62_ARCHIVE_OUTPUT;
assert.equal(process.getuid(),65534);assert.ok(out&&isAbsolute(out)&&!out.startsWith(root));
await mkdir(resolve(out,'bundle'),{recursive:true});
const result=await build({absWorkingDir:root,entryPoints:['src/main.jsx'],outdir:resolve(out,'bundle'),
 bundle:true,format:'esm',platform:'browser',splitting:true,metafile:true,loader:{'.js':'jsx','.woff2':'file','.woff':'file','.ttf':'file'},
 resolveExtensions:['.mjs','.js','.mts','.ts','.jsx','.tsx','.json'],
 plugins:[{name:'literal-file-url',setup(builder){
  builder.onResolve({filter:/\?raw$/},async args=>{
   const result=await builder.resolve(args.path.slice(0,-4),{resolveDir:args.resolveDir,kind:args.kind});
   return {path:result.path,namespace:'literal-raw'};
  });
  builder.onLoad({filter:/.*/,namespace:'literal-raw'},async args=>({contents:await readFile(args.path,'utf8'),loader:'text'}));
  builder.onResolve({filter:/\?url$/},async args=>{
   const result=await builder.resolve(args.path.slice(0,-4),{resolveDir:args.resolveDir,kind:args.kind});
   return {path:result.path,namespace:'literal-file-url'};
  });
  builder.onLoad({filter:/.*/,namespace:'literal-file-url'},async args=>({contents:await readFile(args.path),loader:'file'}));
 }}],
 define:{'process.env.NODE_ENV':'"production"'},logLevel:'info'});
const html=(await readFile(resolve(root,'index.html'),'utf8')).replace(
 '<script type="module" src="/src/main.jsx"></script>',
 '<link rel="stylesheet" href="/bundle/main.css"><script type="module" src="/bundle/main.js"></script>');
await writeFile(resolve(out,'bundle/index.html'),html);
const digest=async path=>createHash('sha256').update(await readFile(path)).digest('hex');
const sources=[...new Set(Object.keys(result.metafile.inputs).map(path=>resolve(root,path.replace(/^literal-(raw|file-url):/,'')))
 .filter(path=>path.startsWith(resolve(root,'src')+'/')))];
const sourceHashes=Object.fromEntries(await Promise.all([...sources,...['index.html','package-lock.json','build-inputs.lock.json'].map(path=>resolve(root,path))]
 .map(async path=>[relative(root,path),await digest(path)])));
const outputHashes=Object.fromEntries(await Promise.all([...Object.keys(result.metafile.outputs).map(path=>resolve(root,path)),resolve(out,'bundle/index.html')]
 .map(async path=>[relative(out,path),await digest(path)])));
await writeFile(resolve(out,'bundle-meta.json'),JSON.stringify({kind:'ESBUILD_CONSUMER_ONLY_NOT_RELEASE',node:process.version,
 sourceHashes,outputHashes,inputs:result.metafile.inputs},null,2)+'\n');