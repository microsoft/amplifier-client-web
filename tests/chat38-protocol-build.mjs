// Controlled esbuild bundle of the unchanged production entry, not release assets.
// Compiler exits before browser startup; no component/runtime substitutions.
import {build,stop} from 'esbuild';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,readdirSync,mkdirSync,copyFileSync,existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {verifyInputs} from '../scripts/prepare-inputs.mjs';
import {brandingFiles,generatedPublic} from '../scripts/build-identity.mjs';
const destination=process.env.CHAT38_BUNDLE_DIR;if(!destination)throw Error('CHAT38_BUNDLE_DIR required');
const root=process.cwd(),require=createRequire(import.meta.url),sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const dependencySource=process.env.CHAT38_DEPS_SOURCE;if(!dependencySource)throw Error('Explicit approved CHAT38_DEPS_SOURCE required');
// Refuse before creating a receipt: never reuse or replace an old output tree.
assert.equal(existsSync(destination),false,'A fresh absent bundle destination is required');
const files=directory=>readdirSync(directory,{withFileTypes:true}).flatMap(item=>item.isDirectory()?files(path.join(directory,item.name)):[path.join(directory,item.name)]);
const sourceNames=[...files(path.join(root,'src')).map(file=>path.relative(root,file)),'index.html','package.json','package-lock.json','build-inputs.lock.json','scripts/prepare-inputs.mjs','scripts/build-identity.mjs','tests/chat38-protocol-build.mjs','tests/chat38-protocol-browser.mjs'];
const report={compiler:'esbuild controlled test bundle; not Vite/release asset acceptance',freshDestination:true,sourceFiles:Object.fromEntries(sourceNames.map(name=>[name,sha(readFileSync(path.join(root,name)))])),packageLock:sha(readFileSync('package-lock.json')),buildInputsLock:sha(readFileSync('build-inputs.lock.json')),outDir:destination,publicOrigins:{}};
try{
 const lock=verifyInputs(root,path.join(root,'.build-inputs'));
 report.preparedInputs={source:lock.source,files:lock.inputs,verifiedBy:'scripts/prepare-inputs.mjs verifyInputs exact inventory/size/SHA'};
 report.lockComparisons=[
  {selected:'package-lock.json',compared:path.join(dependencySource,'package-lock.json')},
  {selected:'build-inputs.lock.json',compared:path.join(dependencySource,'build-inputs.lock.json')},
  {selected:'build-inputs.lock.json',compared:path.join(root,'.build-inputs/build-inputs.lock.json')},
 ].map(row=>{const selected=readFileSync(path.join(root,row.selected)),compared=readFileSync(row.compared);assert.ok(selected.equals(compared),'Exact dependency/prepared lock '+row.selected);return {...row,sha256:sha(selected),matched:true}});
 const compilerPackagePath=require.resolve('esbuild/package.json'),compilerPackageBytes=readFileSync(compilerPackagePath),compilerPackage=JSON.parse(compilerPackageBytes);
 assert.equal(compilerPackage.version,JSON.parse(readFileSync('package-lock.json')).packages['node_modules/esbuild'].version,'Resolved compiler version must match installed lock');
 report.compilerResolved={name:compilerPackage.name,version:compilerPackage.version,packagePath:compilerPackagePath,packageSha256:sha(compilerPackageBytes)};
 mkdirSync(destination,{recursive:true});
 const built=await build({entryPoints:{main:'src/main.jsx','graphviz.worker':'src/graphviz.worker.js'},bundle:true,splitting:true,format:'esm',platform:'browser',resolveExtensions:['.mjs','.js','.mts','.ts','.jsx','.tsx','.json'],outdir:destination,publicPath:'/',metafile:true,minify:false,sourcemap:false,jsx:'transform',loader:{'.js':'jsx','.png':'file','.svg':'file','.woff':'file','.woff2':'file','.ttf':'file'},plugins:[{name:'literal-vite-query-assets',setup(api){
  api.onResolve({filter:/\?(raw|url)$/},args=>{const [source,kind]=args.path.split('?');const resolved=source.startsWith('.')?path.resolve(args.resolveDir,source):require.resolve(source);return{path:resolved,namespace:kind==='raw'?'literal-raw':'literal-url'}});
  api.onLoad({filter:/.*/,namespace:'literal-raw'},args=>({contents:readFileSync(args.path,'utf8'),loader:'text'}));
  api.onLoad({filter:/.*/,namespace:'literal-url'},args=>({contents:readFileSync(args.path),loader:'file'}));
 }}]});
 for(const file of files(path.join(root,'public'))){
  const name=path.relative(path.join(root,'public'),file);if(generatedPublic.has(name.split(path.sep)[0]))continue;
  const target=path.join(destination,name);assert.equal(existsSync(target),false,'Public file must not overwrite compiled output: '+name);mkdirSync(path.dirname(target),{recursive:true});copyFileSync(file,target);report.publicOrigins[name]={source:'public/'+name,sha256:sha(readFileSync(file))};
 }
 for(const name of [...brandingFiles.map(name=>'branding/'+name),'favicon.ico','licenses/amplifier-assets.txt']){
  const source=name==='favicon.ico'?'assets/branding/favicons/favicon.ico':name.startsWith('licenses/')?'assets/UPSTREAM-LICENSE':'assets/'+name;
  const bytes=readFileSync(path.join(root,'.build-inputs',source));assert.equal(sha(bytes),lock.inputs[source].sha256);
  const target=path.join(destination,name);mkdirSync(path.dirname(target),{recursive:true});writeFileSync(target,bytes);report.publicOrigins[name]={source:'.build-inputs/'+source,sha256:sha(bytes)};
 }
 const swSource=readFileSync('src/service-worker.js','utf8'),publicHash=createHash('sha256').update(swSource);
 for(const name of ['offline.html','app-pages.css','pwa.js','manifest.webmanifest','favicon.ico',...brandingFiles.map(name=>'branding/'+name)])publicHash.update(readFileSync(path.join(destination,name)));
 const sw=swSource.replace('__PUBLIC_ASSET_VERSION__',publicHash.digest('hex').slice(0,16));
 writeFileSync(path.join(destination,'sw.js'),sw);report.publicOrigins['sw.js']={source:'src/service-worker.js',transform:'Canonical public-byte cache-version substitution only',sha256:sha(sw)};
 const html=readFileSync('index.html','utf8').replace('<script type="module" src="/src/main.jsx"></script>','<link rel="stylesheet" href="/main.css"><script type="module" src="/main.js"></script>');
 assert.ok(html.includes('src="/main.js"')&&html.includes('href="/main.css"'),'Compiled entry rewrite must match');
 writeFileSync(path.join(destination,'index.html'),html);report.status='built';report.metafile=built.metafile;
 report.requiredAssets=['index.html','main.js','main.css','graphviz.worker.js','appearance-bootstrap.js','pwa.js','manifest.webmanifest','sw.js','favicon.ico',...brandingFiles.map(name=>'branding/'+name)];
 for(const name of report.requiredAssets)assert.ok(existsSync(path.join(destination,name)),'Required compiled/public asset '+name);
 report.assets=Object.fromEntries(files(destination).map(file=>[path.relative(destination,file),sha(readFileSync(file))]));
 assert.ok(Object.keys(report.assets).length<=512,'Finite compiled asset inventory');
}catch(error){report.status='failed';report.error=error.stack;process.exitCode=1}
finally{stop();report.compilerServiceStopped=true;mkdirSync(destination,{recursive:true});writeFileSync(path.join(destination,'chat38-build-receipt.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({build:report.status,compilerServiceStopped:true}));}
