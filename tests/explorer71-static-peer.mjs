// Private finite fixture delivery: compiler child exits before Chrome starts.
import {spawnSync} from 'node:child_process';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile,readdir} from 'node:fs/promises';
import {resolve,extname,relative,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

async function treeHashes(root,prefixes){
 const rows=[];
 async function walk(relative){
  for(const entry of (await readdir(resolve(root,relative),{withFileTypes:true})).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0)){
   if(entry.name==='__pycache__')continue;
   const path=relative?relative+'/'+entry.name:entry.name;
   if(entry.isDirectory())await walk(path);
   else if(entry.isFile())rows.push([path,createHash('sha256').update(await readFile(resolve(root,path))).digest('hex')]);
   else throw Error('Unqualified symlink/non-file in static input tree: '+path);
  }
 }
 for(const prefix of prefixes)await walk(prefix);
 return Object.fromEntries(rows.sort(([a],[b])=>a<b?-1:a>b?1:0));
}

export function resourceCheckpoint(phase){
 if(!process.env.EXPLORER71_CGROUP_BASELINE){
  if(process.env.EXPLORER71_RESOURCE_REQUIRED==='1')throw Error('Execution owner must supply its current qualification baseline/checkpoint adapter.');
  return;
 }
 // The execution owner binds its own supported guest, guard epoch and Python.
 // Never make a six-GiB guest impersonate the historical b9d identity/quota.
 const python=process.env.EXPLORER71_PYTHON||'/workspace/.venv/bin/python';
 const script=process.env.EXPLORER71_CHECKPOINT_SCRIPT||'tests/explorer71-run-guard.py';
 if(process.env.EXPLORER71_RESOURCE_REQUIRED==='1'&&!process.env.EXPLORER71_CHECKPOINT_SCRIPT)
  throw Error('Explicit owner checkpoint adapter required; historical four-GiB guard is not portable admission.');
 const result=spawnSync(python,[script,'--checkpoint',phase],{encoding:'utf8'});
 if(result.status!==0)throw Error('Resource checkpoint stopped further cases: '+phase+'; actual preceding effects remain recorded.');
}

if(process.argv[2]==='--compile'){
 const [root,destination,kind]=process.argv.slice(3);
 const {build}=await import('vite');
 const moduleInputs={name:'explorer71-compiled-module-inputs',async generateBundle(){
  const modules=[];
  for(const id of [...this.getModuleIds()].sort()){
   const info=this.getModuleInfo(id),path=id.split('?')[0],rel=isAbsolute(path)?relative(root,path):null;
   let fileSHA256=null;try{if(rel!==null)fileSHA256=createHash('sha256').update(await readFile(path)).digest('hex')}catch{}
   modules.push({id:id.startsWith(root)?'<source-root>/'+id.slice(root.length).replace(/^[/\\]/,''):id,
    sourcePath:rel,fileSHA256,compiledCodeSHA256:typeof info?.code==='string'?createHash('sha256').update(info.code).digest('hex'):null,
    generatedOrNonfile:fileSHA256===null,external:!!info?.isExternal});
  }
  this.emitFile({type:'asset',fileName:'fixture-module-inputs.json',source:JSON.stringify({
   schema:1,kind:'ROLLUP_BUILD_GRAPH_NOT_RUNTIME_ENGINE_OR_BROWSER_EXECUTION_ATTESTATION',modules},null,2)});
 }};
 const common={root,configFile:false,cacheDir:resolve(destination,'cache'),logLevel:'warn',plugins:[moduleInputs],define:{'process.env.NODE_ENV':JSON.stringify('production')},build:{outDir:destination,emptyOutDir:false,minify:false,sourcemap:false,target:'esnext'}};
 if(kind==='component')await build({...common,publicDir:false,build:{...common.build,lib:{entry:resolve(root,'tests/explorer71-fixture.jsx'),formats:['es'],fileName:()=> 'fixture.js',cssFileName:'fixture'},rollupOptions:{output:{inlineDynamicImports:true}}}});
 else await build({...common,publicDir:resolve(root,'public')});
 // Stop the compiler service through its normal API before exiting its owner.
 // No compiler or optimizer is intentionally retained during the browser pass.
 const esbuild=await import('esbuild');esbuild.stop();
 process.exit(0);
}

export async function startStaticPeer({root,out,kind,api}){
 const cache=kind==='component'?process.env.EXPLORER71_COMPONENT_BUNDLE:process.env.EXPLORER71_APP_BUNDLE;
 const destination=resolve(cache||resolve(out,'compiled-static'));await mkdir(destination,{recursive:true});
 const inputs=await treeHashes(root,['src','tests','public','.build-inputs']);
 for(const path of ['index.html','package.json','package-lock.json','build-inputs.lock.json','node_modules/.package-lock.json'])
  inputs[path]=createHash('sha256').update(await readFile(resolve(root,path))).digest('hex');
 const binding={kind,inputs:Object.fromEntries(Object.entries(inputs).sort(([a],[b])=>a<b?-1:a>b?1:0)),
  nodeVersion:process.version,NODE_ENV:'production',compilerWrapperSHA256:createHash('sha256').update(await readFile(fileURLToPath(import.meta.url))).digest('hex')};
 const bindingSHA256=createHash('sha256').update(JSON.stringify(binding)).digest('hex');
 let reused=false,previous;
 try{previous=JSON.parse(await readFile(resolve(destination,'fixture-build-binding.json'),'utf8'))}catch(error){if(error.code!=='ENOENT')throw error}
 if(previous){
  if(previous.bindingSHA256!==bindingSHA256)throw Error('Existing static bundle input binding differs; preserve it and choose a new owned destination.');
  const actual=await treeHashes(destination,['']);delete actual['fixture-build-binding.json'];
  if(JSON.stringify(actual)!==JSON.stringify(previous.outputHashes))throw Error('Compiled output tree changed; retain original and choose a fresh owned destination.');
  reused=true;
 }else{
  const compile=spawnSync(process.execPath,['--v8-pool-size=1',fileURLToPath(import.meta.url),'--compile',root,destination,kind],{encoding:'utf8',maxBuffer:1024*1024});
  await writeFile(resolve(out,'compile.log'),compile.stdout+compile.stderr);
  if(compile.status!==0)throw Error('Private static compile failed; see compile.log (no browser started)');
  const outputHashes=await treeHashes(destination,['']);
  await writeFile(resolve(destination,'fixture-build-binding.json'),JSON.stringify({bindingSHA256,binding,outputHashes},null,2));
 }
 await writeFile(resolve(out,'static-build-receipt.json'),JSON.stringify({kind,destination,bindingSHA256,reused,compilerOwnerExitedBeforeBrowser:true},null,2));
 resourceCheckpoint('compiler-child-exited-before-'+kind+'-browser');
 const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.webmanifest':'application/manifest+json','.wasm':'application/wasm'};
 const componentHTML='<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><style>html,body{margin:0;height:100%}#amp-one{height:100vh;min-width:0;overflow:auto}.a-work-browser{min-height:400px}#fixture-root{height:100%;min-width:0}</style><main id="amp-one" class="a-approachable-shell" data-interface-detail="standard" data-execution-detail="standard" data-theme-scheme="light"><div id="fixture-root"></div></main><script type="module" src="/fixture.js"></script>';
 const server=createServer((request,response)=>{
  const serve=async()=>{
   const url=new URL(request.url,'http://fixture');
   if(kind==='component'&&url.pathname==='/explorer71'){response.writeHead(200,{'Content-Type':'text/html'});response.end(componentHTML);return}
   const file=resolve(destination,'.'+(url.pathname==='/'?'/index.html':url.pathname));
   if(!file.startsWith(destination+'/'))throw Error('Outside private static tree');
   const bytes=await readFile(file);response.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream'});response.end(bytes);
  };
  const failed=error=>{if(!response.headersSent)response.writeHead(404,{'Content-Type':'text/plain'});response.end('Private fixture resource unavailable')};
  if(api)Promise.resolve(api(request,response,()=>serve().catch(failed))).catch(failed);else serve().catch(failed);
 });
 const port=Number(kind==='component'?process.env.EXPLORER71_COMPONENT_PORT||43771:process.env.EXPLORER71_APP_PORT||43772);
 if(!Number.isSafeInteger(port)||port<1024||port>65535)throw Error('Explicit private unprivileged fixture port required');
 await new Promise((yes,no)=>{server.once('error',no);server.listen(port,'127.0.0.1',yes)});
 return {origin:'http://127.0.0.1:'+server.address().port,compilerChildExited:true,close:async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}};
}
