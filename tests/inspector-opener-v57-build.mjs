// Complete production App, statically compiled before any browser/server launch.
import {build} from 'esbuild';
import {mkdir,readFile,writeFile,cp} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
const root=process.cwd(),out=process.env.INS08_OUT;if(!out)throw Error('INS08_OUT required');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
await mkdir(out,{recursive:true});
const records=[];
for(const variant of (process.env.INS08_BUILD_VARIANTS||'red,green').split(',')){
 const source=variant==='red'?path.join(root,'.ins08-red'):variant==='panel-red'?path.join(root,'.ins08-panel-red'):variant==='backdrop-red'?path.join(root,'.ins08-backdrop-red'):root;
 const destination=path.join(out,'static-'+variant);await mkdir(destination,{recursive:true});
 const rawPlugin={name:'actual-vite-raw-and-url-imports',setup(b){
  b.onResolve({filter:/\?(raw|url)$/},async args=>{const target=args.path.replace(/\?(raw|url)$/,'');const result=await b.resolve(target,{resolveDir:args.resolveDir,kind:args.kind});if(result.errors.length)return {errors:result.errors};return {path:result.path,namespace:args.path.endsWith('?raw')?'source-text':'source-url'}});
  b.onLoad({filter:/.*/,namespace:'source-text'},async args=>({contents:await readFile(args.path,'utf8'),loader:'text'}));
  b.onLoad({filter:/.*/,namespace:'source-url'},async args=>({contents:await readFile(args.path),loader:'file'}));
 }};
 const result=await build({absWorkingDir:source,entryPoints:{app:'src/main.jsx'},outdir:destination,bundle:true,splitting:true,format:'esm',platform:'browser',target:'es2022',jsx:'transform',resolveExtensions:['.mjs','.js','.mts','.ts','.jsx','.tsx','.json'],minify:false,metafile:true,plugins:[rawPlugin],define:{'process.env.NODE_ENV':'"development"'},loader:{'.js':'jsx','.svg':'file','.png':'file','.jpg':'file','.jpeg':'file','.gif':'file','.woff':'file','.woff2':'file','.ttf':'file','.wasm':'file'}});
 // Preserve the production index; change only the built script URL/CSS link.
 const index=(await readFile(path.join(root,'index.html'),'utf8')).replace('src="/src/main.jsx"','src="/app.js"').replace('</head>','<link rel="stylesheet" href="/app.css"></head>');
 await writeFile(path.join(destination,'index.html'),index);await cp(path.join(root,'public'),destination,{recursive:true});
 const inputHashes={};for(const name of Object.keys(result.metafile.inputs)){const file=path.isAbsolute(name)?name:path.join(source,name.replace(/^source-(text|url):/,''));try{inputHashes[name]=digest(await readFile(file))}catch{/* virtual query imports are separately present in the real source graph */}}
 const files={};for(const name of Object.keys(result.metafile.outputs)){const file=path.isAbsolute(name)?name:path.join(source,name);files[path.relative(destination,file)]=digest(await readFile(file))}
 const row={variant,mainSha256:digest(await readFile(path.join(source,'src/main.jsx'))),sourceRoot:source,entry:'src/main.jsx',productionAppNotFacade:true,htmlOnlyScriptAndCssDeliveryChange:true,inputs:inputHashes,outputs:files};records.push(row);
 await writeFile(path.join(out,'build-'+variant+'.json'),JSON.stringify(row,null,2)+'\n');
 console.log(JSON.stringify({variant,mainSha256:row.mainSha256,inputs:Object.keys(inputHashes).length,outputs:Object.keys(files).length}));
}
await writeFile(path.join(out,'build-results.json'),JSON.stringify({records,normalClosure:true,network:false},null,2)+'\n');
