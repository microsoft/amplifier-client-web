// Offline compile/shape preflight. Does not import Playwright, listen, mount
// components, evaluate app code, or replace browser/current-server acceptance.
import assert from 'node:assert/strict';
import {createServer} from 'vite';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {inflateSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {surface,canvasOf,viewOf,outputRecords,sid,pngBase64,pngSha256} from './canvas39-app-records.mjs';
import {cases,sourceCommit} from './canvas39-app-cases.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),out=process.env.AMPLIFIER_TEST_ARTIFACTS;
assert.ok(out,'Explicit private result directory required');
await mkdir(out,{recursive:true});
const report={kind:'OFFLINE_VITE_COMPILE_AND_FIXTURE_SHAPE_NOT_BROWSER',sourceCommit,checks:[],compiled:[],resolvedDependencies:[],closedNormally:false,browserCasesExecuted:0};
const hash=data=>createHash('sha256').update(data).digest('hex');
let vite;
async function check(id,fn){try{report.checks.push({id,status:'PASS',observed:await fn()})}catch(error){report.checks.push({id,status:'FAIL',error:error.stack});process.exitCode=1}}
await check('shape-a2ui-six-kinds-two-revisions',()=>{
 const observed=[];
 for(const revision of [1,2]){
  const value=surface(revision),rows=new Map(value.components.map(row=>[row.id,row])),kinds=new Set(),seen=new Set();
  assert.equal(rows.size,value.components.length);
  const walk=(id,parents=[])=>{
   assert.ok(parents.length<=20&&!parents.includes(id),'Cycle/depth in valid fixture');
   const row=rows.get(id);assert.ok(row,'Missing child '+id);seen.add(id);
   assert.equal(Object.keys(row.component).length,1);
   const [kind,props]=Object.entries(row.component)[0];kinds.add(kind);
   if(kind==='Text')assert.equal(typeof props.text.literalString,'string');
   else if(kind==='Row'||kind==='Column'){assert.ok(Array.isArray(props.children.explicitList));props.children.explicitList.forEach(child=>walk(child,[...parents,id]))}
   else if(kind==='Card')walk(props.child,[...parents,id]);
   else if(kind==='Button'){assert.equal(props.action.name,'save-'+revision);walk(props.child,[...parents,id])}
   else assert.equal(kind,'Divider');
  };
  walk(value.root);
  assert.equal(seen.size,rows.size);assert.deepEqual([...kinds].sort(),['Button','Card','Column','Divider','Row','Text']);
  observed.push({revision,components:rows.size,kinds:[...kinds].sort(),order:rows.get('column').component.Column.children.explicitList});
 }
 assert.notDeepEqual(observed[0].order,observed[1].order);return observed;
});
await check('shape-app-current-cas-and-fresh-request-ids',()=>{
 const snapshots=[canvasOf(1,true),canvasOf(2,true)];
 for(const value of snapshots){
  assert.equal(value.sessionId,sid);assert.equal(value.kind,'canvas-app');assert.equal(value.app.manifest.version,1);assert.equal(value.app.manifest.stateSchema.type,'object');
  assert.equal(value.resourceRevision,'r'+value.app.revision);assert.equal(value.generation,value.app.revision);
  assert.equal(value.app.stateRevision,0);assert.equal(typeof value.app.state.note,'string');
  assert.deepEqual(value.app.versions.map(v=>v.version),Array.from({length:value.app.revision},(_,i)=>i+1));
  const req=value.app.requests[0];assert.equal(req.action,'appearance.preview');assert.equal(req.action,value.app.manifest.requests[req.name].action);assert.equal(req.name,'Propose');assert.equal(req.status,'pending');assert.equal(req.appearanceGeneration,'reference-v2');assert.deepEqual(req.input,{$resource:'inert-input'});
 }
 assert.notEqual(snapshots[0].app.requests[0].id,snapshots[1].app.requests[0].id);return{revisions:[1,2],freshRequestIds:snapshots.map(v=>v.app.requests[0].id)};
});
await check('shape-immutable-output-pages-binary-reference-separation',()=>{
 const rows=outputRecords();assert.deepEqual(Object.keys(rows).sort(),['a','b','evidence','external','png','prior']);
 for(const[id,row]of Object.entries(rows)){assert.equal(row.id,id);assert.equal(row.sessionId,sid);assert.equal(row.version,1);assert.equal(row.revision,1);assert.equal(row.origin.messageId,'m39')}
 assert.equal(rows.a.nextOffset,rows.a.text.length);assert.equal(rows.a.nextCommentOffset,rows.a.comments.length);
 assert.equal(rows.png.kind,'file');assert.equal(rows.png.versionEvidence,'snapshot');assert.equal(rows.png.text,undefined);assert.equal(rows.png.binary,true);assert.match(rows.png.sha256,/^[a-f0-9]{64}$/);assert.ok(rows[rows.png.parentId]);assert.ok(rows[rows.png.evidenceIds[0]]);
 assert.equal(rows.external.kind,'external_document');assert.equal(rows.external.text,undefined);assert.equal(rows.external.versionEvidence,'reference');assert.equal(new URL(rows.external.url).protocol,'https:');
 const other=outputRecords();rows.a.text='Local assertion change';assert.equal(other.a.text,'First a');
 return{independentCopies:true,noRemoteBody:true,binaryNotText:true};
});
await check('shape-lease-exact-kind-version-and-finite-case-identities',()=>{
 for(const kind of ['image','text','html']){const view=viewOf('placement39',1,'unique-lease-'+kind,kind);assert.equal(view.viewId,'unique-lease-'+kind);assert.equal(view.resourceId,'placement39');assert.equal(view.generation,1);assert.equal(view.available,true);assert.equal(view.renderer,'builtin.canvas.'+kind);assert.equal(view.resourceRevision,'r1');assert.equal(view.choices[0].id,view.renderer)}
 assert.equal(cases.length,68);assert.equal(new Set(cases.map(c=>c.id)).size,68);
 assert.equal(cases.filter(c=>c.id.startsWith('UX-')).length,24);
 assert.equal(cases.filter(c=>c.id.startsWith('V15-writing-block-')).length,5);
 return{frozenCases:68,UXVariants:24,writingBlockVariants:5};
});
await check('synthetic-png-crc-inflate-and-exact-snapshot-hash',()=>{
 const png=Buffer.from(pngBase64,'base64'),chunks=[],idat=[];
 const crc32=bytes=>{let crc=0xffffffff;for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}return (crc^0xffffffff)>>>0};
 assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 let offset=8;
 while(offset<png.length){
  assert.ok(offset+12<=png.length);
  const size=png.readUInt32BE(offset),end=offset+size+12;assert.ok(end<=png.length);
  const kind=png.subarray(offset+4,offset+8).toString(),body=png.subarray(offset+8,end-4);
  assert.equal(crc32(png.subarray(offset+4,end-4)),png.readUInt32BE(end-4),'PNG CRC '+kind);
  chunks.push(kind);if(kind==='IDAT')idat.push(body);offset=end;
 }
 assert.deepEqual(chunks,['IHDR','IDAT','IEND']);assert.equal(png.readUInt32BE(16),2);assert.equal(png.readUInt32BE(20),2);assert.deepEqual([...png.subarray(24,29)],[8,6,0,0,0]);
 const scanlines=inflateSync(Buffer.concat(idat),{maxOutputLength:18});assert.equal(scanlines.length,18);assert.equal(scanlines[0],0);assert.equal(scanlines[9],0);
 assert.equal(hash(png),pngSha256);assert.equal(outputRecords().png.sha256,pngSha256);
 return{width:2,height:2,format:'RGBA8',inflatedBytes:18,sha256:pngSha256,limit:'Fixture-byte validity only, not browser decode or pixel review.'};
});
try{
 await check('vite-middleware-startup',async()=>{
  vite=await createServer({root,configFile:false,cacheDir:path.join(out,'vite-cache'),appType:'custom',server:{middlewareMode:true,hmr:false,watch:null,preTransformRequests:false},optimizeDeps:{noDiscovery:true,include:[]},plugins:[{name:'canvas39-offline-only',resolveId(source){if(/^https?:|^wss?:/.test(source))throw Error('Network module forbidden: '+source)}}]});
  return{middleware:true,noHttpServer:vite.httpServer===null};
 });
 await check('vite-offline-fixture-local-module-graph',async()=>{
  assert.ok(vite,'Middleware startup failed; compile not run');
  const pending=['/tests/canvas39-app-fixture.jsx'],seen=new Set();
  while(pending.length){
   const url=pending.shift();if(seen.has(url))continue;seen.add(url);
   const transformed=await vite.transformRequest(url);assert.ok(transformed?.code,'No compiled code for '+url);
   const node=await vite.moduleGraph.getModuleByUrl(url);assert.ok(node?.id);
   const file=node.id.split('?')[0],bytes=await readFile(file);
   report.compiled.push({url,file:path.relative(root,file),sourceSha256:hash(bytes),transformedSha256:hash(transformed.code),bytes:transformed.code.length});
   for(const child of node.importedModules){
    if(child.id?.startsWith(root)&&!child.id.includes('/node_modules/')&&!child.url.startsWith('/@vite/'))pending.push(child.url);
    else report.resolvedDependencies.push({url:child.url,id:child.id});
   }
  }
  for(const file of ['src/a2ui.jsx','src/canvas-app-viewer.jsx','src/inline-artifacts.jsx','src/outputs.jsx','src/writing-block.js','tests/canvas39-app-records.mjs'])assert.ok(report.compiled.some(row=>row.file===file),'Missing owned compile '+file);
  assert.equal(vite.httpServer,null,'Middleware-only must not listen');
  return{compiledLocalFiles:report.compiled.length,noListener:true,noBrowser:true,limit:'Vite transform/import-resolution only; dependencies resolved, not bundled/evaluated; no DOM or authenticated protocol acceptance.'};
 });
}finally{
 await check('vite-normal-close',async()=>{await vite?.close();report.closedNormally=!!vite;return{closed:!!vite}});
 report.pass=report.checks.filter(c=>c.status==='PASS').length;report.fail=report.checks.filter(c=>c.status==='FAIL').length;
 await writeFile(path.join(out,'prepare-result.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
 console.log(JSON.stringify({kind:report.kind,checks:report.checks,compiledLocalFiles:report.compiled.length,pass:report.pass,fail:report.fail,closedNormally:report.closedNormally,browserCasesExecuted:0}));
}