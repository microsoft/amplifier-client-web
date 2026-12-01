// Shared only by this finite test fixture and its offline producer-shape checks.
export const sid='canvas39-synthetic-chat';
// A benign 2x2 RGBA PNG. Bytes are CRC/inflate checked by the offline preflight;
// browser decoding and visual fidelity remain separate checks.
export const pngBase64='iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEUlEQVR4nGMwSpn2H4QZYAwASOwIre3V924AAAAASUVORK5CYII=';
export const pngSha256='2d4cda8ef3d30adc92da7e700ff283e25ff321d3f3d7d9999eabfd515bffab2e';
export const viewOf=(id,version,previewId,kind='text')=>({viewId:previewId,resourceId:id,resourceRevision:'r'+version,generation:1,available:true,renderer:'builtin.canvas.'+kind,choices:[{id:'builtin.canvas.'+kind,label:'Standard'}]});
export const request=id=>({id,name:'Propose',input:{$resource:'inert-input'},origin:'fixture',at:1700000000,appearanceGeneration:'reference-v2',action:'appearance.preview',status:'pending',summary:'Benign local no-op proposal'});
export const appOf=(revision=1,proposal=false)=>({revision,stateRevision:0,state:{note:'Saved picnic'},manifest:{version:1,stateSchema:{type:'object',properties:{note:{type:'string'}}},events:{save:{schema:{type:'object'}}},requests:{Propose:{action:'appearance.preview',schema:{type:'object'}}}},versions:Array.from({length:revision},(_,i)=>({version:i+1})),requests:proposal?[request('proposal-'+revision)]:[]});
export const canvasOf=(revision=1,proposal=false)=>({id:'app39',sessionId:sid,title:'Inert saved picnic app',kind:'canvas-app',open:true,viewId:'app39-primary',resourceId:'app39',resourceRevision:'r'+revision,generation:revision,app:appOf(revision,proposal)});
export const output=(id,patch={})=>({id,sessionId:sid,title:'Saved '+id,kind:'writing',variant:'document',version:1,revision:1,linked:true,versionEvidence:'snapshot',text:'First '+id,origin:{source:'synthetic',messageId:'m39'},comments:[],nextOffset:null,nextCommentOffset:null,...patch});
export function outputRecords(){
 return {
  a:output('a',{text:'First a',nextOffset:7,nextCommentOffset:1,comments:[{id:'c1',body:'First note'}]}),
  b:output('b',{kind:'git_review',text:'diff --git a/picnic.txt b/picnic.txt\n-old\n+new'}),
  png:output('png',{kind:'file',text:undefined,binary:true,sha256:pngSha256,downloadUrl:'/owned-download/png',parentId:'prior',evidenceIds:['evidence']}),
  external:output('external',{kind:'external_document',text:undefined,versionEvidence:'reference',url:'https://example.invalid/synthetic',externalVersion:'r9'}),
  prior:output('prior'),evidence:output('evidence')
 };
}
export function surface(revision){
 const label='Review picnic '+revision+' — café 東京 '+ 'check supplies '.repeat(3);
 return {surfaceId:'surface39-'+revision,revision,root:'card',components:[
  {id:'card',component:{Card:{child:'column'}}},
  {id:'column',component:{Column:{children:{explicitList:revision===1?['heading','row','divider']:['divider','row','heading']}}}},
  {id:'heading',component:{Text:{usageHint:'h2',text:{literalString:'Picnic revision '+revision}}}},
  {id:'row',component:{Row:{children:{explicitList:['button']}}}},
  {id:'button',component:{Button:{child:'label',action:{name:'save-'+revision}}}},
  {id:'label',component:{Text:{text:{literalString:label}}}},
  {id:'divider',component:{Divider:{}}}
 ]};
}