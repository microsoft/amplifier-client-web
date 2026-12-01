// Benign source fixtures, generated without downloads or additional libraries.
import {createHash} from 'node:crypto';
export const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export const cases=Object.freeze([
 ['IMG01','AttachmentPreview valid huge PNG: fit/no upscale, 100%, bounded zoom, pan, original URL; Escape returns opener and private draft/reader scroll unchanged.'],
 ['IMG02','AttachmentPreview broken/missing, Retry and held stale image replacement never restores old image.'],
 ['IMG03','Actual retained GIF decoder: two distinct encoded frames, nonuniform timing, paused first frame, native Play/Pause, timed draw timestamps advance then freeze.'],
 ['IMG04','Playing GIF pauses on reduced-motion change; fresh reduced-motion mount remains paused; explicit play still works; no static/blank positive control.'],
 ['IMG05','GIF current version/digest replacement disposes old frames; broken/missing and invalid retained-reference errors never claim ready.'],
 ['IMG06','ImageActions exact view/resource/revision/generation download and draft intents; actual API rejection versus accepted receipt, no Send. Primary Canvas remounts on target change; direct unkeyed primary replacement is excluded.'],
 ['IMG07','Actual ArtifactLinks gallery source switch/return and refused replacement preserves current source, draft and reading owner; exact message/version/lease intents.'],
 ['IMG08','Ordinary CanvasViewer image decoder load/error reports remain exact current id after huge/small/broken source replacement; image kinds have Add draft/download but no unsupported text-reference button.'],
 ['IMG06-refused','Actual api.request converts controlled HTTP accepted:false into rejection before ImageActions receives it; throw/refusal feedback not image-added success. A direct resolved accepted:false callback is WITHDRAWN_HYPOTHETICAL, not a product defect.'],
 ['IMG06-inline-generation','Actual ArtifactLinks same immutable resource/version/revision inline lease generation changes while ImageActions remains mounted: held old completion/error and old notice must not appear as current. C sole shared-helper owner; no primary-remount bypass.'],
 ['PDF01','Valid three-page PDF: real PDF.js worker/text render, first/last bounds, native page entry invalid/out-of-range, zoom .25..3 and Fit.'],
 ['PDF02','Valid encrypted and corrupt PDFs report distinct actionable fallback; missing/403/416 reads remain errors not ready.'],
 ['PDF02-range','An actual PDF.js range request refused with 403 is witnessed against a valid large PDF; error/fallback must remain actionable and never report ready for the refused source.'],
 ['PDF03','Representative 120-page PDF and huge page bound raster allocation; saved-version replacement resets page/fit and cancels old pending response.'],
 ['PDF04','Legacy PDF download emits canvas.download exact id. PDF FileDetails correctly does not advertise saved-file download (f5c canvas_versions.py178 kind contract). Neighbor text SavedFileDownload separately verifies attachment bytes/name and refuses HTML/403/missing; not a PDF pagination or PDF download-parity claim. Browser saving intercepted, no OS download.'],
 ['UX01','First mount 320/390/desktop at matched untreated font versus 2x text/spacing: toolbar labels/control text ranges reachable in both axes; native Tab/Enter/Space and focus during fit/pending/error, no focus steal.'],
 ['UX02','Default and minimal detail/density projections discover named action without authority mutation; local draft and reader survive hide/return; current ID refs resolve.']
].map(([id,oracle])=>Object.freeze({id,oracle,tier:'production-component + controlled-loopback-HTTP, inert action recorders',source:'adb88f38975321c05fba4e5733c46e541d6a0f80',status:'FROZEN_BEFORE_EXECUTION'})));
export const presentationCases=Object.freeze(
 ['pdf','gif','actions','attachment'].flatMap(kind=>[320,390,1000].flatMap(width=>[false,true].map(enlarged=>Object.freeze({
  id:`UX01-${kind}-${width}-${enlarged?'2x':'normal'}`,kind,width,enlarged,
  oracle:'First-mounted actual consumer: match untreated computed font per control, double text with spacing, label text bounds and both-axis reachability; native Tab/focus; no forced click or hidden text.',
  tier:'production-component computed geometry/native browser keys; not pixels/physical OS/AT',
  source:'adb88f38975321c05fba4e5733c46e541d6a0f80'
 })))));
export function animatedGif(){
 const w=24,h=24,out=[...Buffer.from('GIF89a'),w,0,h,0,0x80,0,0,240,32,32,32,48,240,
  0x21,0xff,11,...Buffer.from('NETSCAPE2.0'),3,1,0,0,0];
 for(const [color,delay] of [[0,20],[1,35]]){
  out.push(0x21,0xf9,4,4,delay,0,0,0,0x2c,0,0,0,0,w,0,h,0,0,2);
  const codes=[];for(let i=0;i<w*h;i++)codes.push(4,color);codes.push(5);
  const packed=[];let bits=0,n=0;for(const code of codes){bits|=code<<n;n+=3;while(n>=8){packed.push(bits&255);bits>>>=8;n-=8}}if(n)packed.push(bits);
  for(let i=0;i<packed.length;i+=255){const chunk=packed.slice(i,i+255);out.push(chunk.length,...chunk)}out.push(0);
 }out.push(0x3b);return Buffer.from(out);
}
const md5=data=>createHash('md5').update(data).digest();
function rc4(key,input){const s=Array.from({length:256},(_,i)=>i);let j=0;for(let i=0;i<256;i++){j=(j+s[i]+key[i%key.length])&255;[s[i],s[j]]=[s[j],s[i]]}let i=0;j=0;return Buffer.from([...input].map(c=>{i=(i+1)&255;j=(j+s[i])&255;[s[i],s[j]]=[s[j],s[i]];return c^s[(s[i]+s[j])&255]}))}
export function validPdf(pages=3,{encrypted=false,huge=false,padding=0,label='Canvas39'}={}){
 const objects=[],add=value=>(objects.push(Buffer.isBuffer(value)?value:Buffer.from(value,'binary')),objects.length);
 add('<< /Type /Catalog /Pages 2 0 R >>');add('');add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
 const pad=Buffer.from('28bf4e5e4e758a4164004e56fffa01082e2e00b6d0683e802f0ca9fe6453697a','hex');
 const password=text=>Buffer.concat([Buffer.from(text),pad]).subarray(0,32),id=md5(Buffer.from('canvas39-owned-inert-pdf'));
 const owner=rc4(md5(password('owner')).subarray(0,5),password('secret')),permissions=Buffer.alloc(4);permissions.writeInt32LE(-4);
 const key=md5(Buffer.concat([password('secret'),owner,permissions,id])).subarray(0,5),user=rc4(key,pad),kids=[];
 for(let page=1;page<=pages;page++){
  const pageId=objects.length+1,streamId=pageId+1;kids.push(`${pageId} 0 R`);
  add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${huge?'20000 30000':'612 792'}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${streamId} 0 R >>`);
  let stream=Buffer.from(`BT /F1 18 Tf 40 740 Td (${label} page ${page} of ${pages}) Tj ET\n`+'% benign padding\n'.repeat(padding));
  if(encrypted){const objectBytes=Buffer.from([streamId&255,(streamId>>8)&255,(streamId>>16)&255,0,0]);stream=rc4(md5(Buffer.concat([key,objectBytes])).subarray(0,10),stream)}
  add(Buffer.concat([Buffer.from(`<< /Length ${stream.length} >>\nstream\n`),stream,Buffer.from('\nendstream')]));
 }
 objects[1]=Buffer.from(`<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages} >>`);
 const encryptId=encrypted?add(`<< /Filter /Standard /V 1 /R 2 /O <${owner.toString('hex')}> /U <${user.toString('hex')}> /P -4 >>`):0;
 let result=Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n','binary');const offsets=[0];
 objects.forEach((object,i)=>{offsets.push(result.length);result=Buffer.concat([result,Buffer.from(`${i+1} 0 obj\n`),object,Buffer.from('\nendobj\n')])});
 const start=result.length,xref=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n`+offsets.slice(1).map(n=>`${String(n).padStart(10,'0')} 00000 n \n`).join('');
 return Buffer.concat([result,Buffer.from(xref+`trailer\n<< /Size ${objects.length+1} /Root 1 0 R${encrypted?` /Encrypt ${encryptId} 0 R /ID [<${id.toString('hex')}> <${id.toString('hex')}>]`:''} >>\nstartxref\n${start}\n%%EOF\n`)]);
}
