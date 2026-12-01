// Attachment zoom is in decoded CSS pixels, independent of devicePixelRatio.
export function imageLayout(natural, viewport, zoom=null){
 const [width,height]=natural,[vw,vh]=viewport;
 if(![width,height,vw,vh].every(n=>Number.isFinite(n)&&n>0))return null;
 const fit=Math.min(1,Math.max(1,vw-32)/width,Math.max(1,vh-32)/height);
 const scale=zoom===null?fit:Math.max(fit,Math.min(8,zoom));
 return {fit,scale,width:width*scale,height:height*scale,
  planeWidth:Math.max(vw,width*scale+32),planeHeight:Math.max(vh,height*scale+32)};
}
export function imageAttachment(file){
 const url=file?.url;
 if(typeof url!=='string')return false;
 const match=/^\/api\/attachments\/[a-f0-9]{32}(?:\?clientId=([^&#]+))?$/.exec(url);
 if(!match||match[0]!==url)return false;
 if(match[1]!==undefined){
  try{
   // Same syntax as ClientViews.validate. A query selects an authenticated
   // presentation; it is not authority to access someone else's private bytes.
   const client=decodeURIComponent(match[1]);
   if(!/^[A-Za-z0-9_-]{1,100}$/.test(client)||encodeURIComponent(client)!==match[1])return false;
  }catch{return false;}
 }
 return ['image/png','image/jpeg','image/gif','image/webp'].includes(file?.mime);
}
