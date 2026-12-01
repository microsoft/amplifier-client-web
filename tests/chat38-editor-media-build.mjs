// Compile once in a separate process before the browser. Private generated output only.
import {build} from 'vite';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
const root=process.cwd(),out=process.env.CHAT38_BUILT_DIR;
if(!out||!resolve(out).startsWith('/tmp/ux-chat38-c-fb430fa4/results/'))throw Error('Private output required');
await mkdir(out,{recursive:true});
await build({configFile:false,root,cacheDir:out+'/cache',build:{outDir:out,emptyOutDir:false,manifest:true,minify:false,rollupOptions:{input:{app:root+'/index.html',component:root+'/tests/fixtures/chat38-editor-media.jsx'}}}});
const manifest=JSON.parse(await readFile(out+'/.vite/manifest.json','utf8'));
const entry=manifest['tests/fixtures/chat38-editor-media.jsx'];if(!entry)throw Error('Missing component entry');
const css=new Set();function styles(row){for(const file of row.css||[])css.add(file);for(const key of row.imports||[])styles(manifest[key])}styles(entry);
await writeFile(out+'/component.html','<!doctype html><html><head><title>Synthetic package C</title>'+[...css].map(href=>`<link rel="stylesheet" href="/${href}">`).join('')+'</head><body><div id="root"></div><script type="module" src="/'+entry.file+'"></script></body></html>');
const files={};for(const [key,row] of Object.entries(manifest))files[key]={file:row.file,sha256:createHash('sha256').update(await readFile(out+'/'+row.file)).digest('hex')};
await writeFile(out+'/compiled-inputs.json',JSON.stringify({kind:'private-fixture-build-not-release',files},null,2));
console.log('PRIVATE_COMPILE_COMPLETE; process exits before browser starts');
