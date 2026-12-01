// Actual locked PDF.js parser/worker, no DOM viewer or pixel acceptance claim.
import test from 'node:test';
import assert from 'node:assert/strict';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {validPdf,animatedGif,sha,cases,presentationCases} from './canvas39-media-fixtures.mjs';
import {writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const out=process.env.MEDIA_UNIT_OUT;
if(out)await mkdir(out);
const standardFontDataUrl=fileURLToPath(new URL('../node_modules/pdfjs-dist/standard_fonts/',import.meta.url));
const evidence={tier:'actual locked PDF.js parser/worker + fixture structure, not production React/HTTP/browser',cases:[]};
async function inspect(bytes,password){const task=getDocument({data:new Uint8Array(bytes),password,standardFontDataUrl,isEvalSupported:false,disableFontFace:true});try{const pdf=await task.promise,first=await pdf.getPage(1),last=await pdf.getPage(pdf.numPages);return {pages:pdf.numPages,first:(await first.getTextContent()).items.map(x=>x.str).join(' '),last:(await last.getTextContent()).items.map(x=>x.str).join(' '),size:first.getViewport({scale:1}).width}}finally{await task.destroy()}}
async function save(row){evidence.cases.push(row);if(out)await writeFile(join(out,'result.json'),JSON.stringify(evidence,null,2))}
test('PDF-FIXTURE ordinary three-page real parser and last-page text',async()=>{const bytes=validPdf(),value=await inspect(bytes);assert.equal(value.pages,3);assert.match(value.first,/Canvas39 page 1 of 3/);assert.match(value.last,/Canvas39 page 3 of 3/);await save({id:'PDF-FIXTURE-ordinary',sha256:sha(bytes),bytes:bytes.length,value,status:'PASS'})});
test('PDF-FIXTURE valid encrypted document opens only with exact password',async()=>{const bytes=validPdf(2,{encrypted:true});await assert.rejects(()=>inspect(bytes),error=>error.name==='PasswordException');await assert.rejects(()=>inspect(bytes,'wrong'),error=>error.name==='PasswordException');const value=await inspect(bytes,'secret');assert.equal(value.pages,2);assert.match(value.last,/Canvas39 page 2/);await save({id:'PDF-FIXTURE-encrypted',sha256:sha(bytes),value,status:'PASS'})});
test('PDF-FIXTURE representative large120 and huge media box parse',async()=>{const bytes=validPdf(120,{padding:800}),value=await inspect(bytes);assert.equal(value.pages,120);assert.ok(bytes.length>1_000_000);assert.match(value.last,/page 120 of 120/);const huge=await inspect(validPdf(1,{huge:true}));assert.equal(huge.size,20000);await save({id:'PDF-FIXTURE-large-huge',sha256:sha(bytes),bytes:bytes.length,value,huge,status:'PASS'})});
test('PDF-FIXTURE corrupt data refuses instead of false parsed document',async()=>{await assert.rejects(()=>inspect(Buffer.from('%PDF-1.4 broken')),error=>error.name==='InvalidPDFException');await save({id:'PDF-FIXTURE-corrupt',status:'PASS'})});
test('GIF-FIXTURE two encoded image blocks/nonuniform timings, frozen case IDs unique',async()=>{const gif=animatedGif();assert.equal(gif.subarray(0,6).toString(),'GIF89a');if(out)await writeFile(join(out,'owned-animation.gif'),gif);const all=[...cases,...presentationCases];assert.equal(new Set(all.map(x=>x.id)).size,all.length);await save({id:'GIF-FIXTURE-structure',sha256:sha(gif),bytes:gif.length,status:'STRUCTURE_ONLY_REAL_DECODER_CHECK_SEPARATE'})});
