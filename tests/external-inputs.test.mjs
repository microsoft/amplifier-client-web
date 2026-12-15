import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
import {externalAttachmentAvailability,externalAttachmentError,externalMessageError} from '../src/external-participants.js';
const vite=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ComposerAdd}=await vite.ssrLoadModule('/src/composer-add.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
globalThis.window={matchMedia:()=>({matches:true}),addEventListener(){},removeEventListener(){}};
globalThis.CSS={escape:value=>value};
globalThis.requestAnimationFrame=fn=>fn();
test.after(()=>vite.close());

const direct={id:'direct-chat',externalAgent:{id:'soren',label:'Soren',capabilities:{image:true,embeddedContext:true,audio:true}}};
const unsupported={id:'unsupported-chat',externalAgent:{id:'limited',capabilities:{image:false,embeddedContext:false,audio:false}}};
const shared={id:'shared-chat',externalAgent:{id:'team',participation:'shared',participants:[{id:'soren',capabilities:{image:true,embeddedContext:true}}]}};

async function mountAdd(support){
 const calls=[];let root;
 await act(async()=>root=create(React.createElement(ComposerAdd,{
  external:true,sessionId:'chat',fileDisabled:!support.files,imageDisabled:!support.images,
  fileReason:support.fileReason,imageReason:support.imageReason,onFiles:kind=>calls.push(kind),onAccess:()=>calls.push('access'),
 },React.createElement('input',{type:'file'}))));
 return {root,calls,close:()=>act(async()=>root.unmount())};
}

test('direct external attachments follow the advertised image, resource and audio capabilities',()=>{
 const support=externalAttachmentAvailability(direct,'soren',{external:true});
 assert.equal(support.images,true);assert.equal(support.resources,true);assert.equal(support.audio,true);
 assert.equal(externalAttachmentError(direct,'soren',[{name:'diagram.png',mime:'image/png'},{name:'notes.txt',mime:'text/plain'}],{external:true}),'');
 const limited=externalAttachmentAvailability(unsupported,'limited',{external:true});
 assert.equal(limited.images,false);assert.equal(limited.resources,false);assert.equal(limited.files,false);
 assert.match(externalAttachmentError(unsupported,'limited',[{name:'diagram.png',mime:'image/png'}],{external:true}),/does not advertise image prompt support/);
 assert.match(externalAttachmentError(unsupported,'limited',[{name:'notes.txt',mime:'text/plain'}],{external:true}),/does not advertise file\/resource/);
 const resourceOnly={id:'resource-only',externalAgent:{id:'files',capabilities:{image:false,embeddedContext:true,audio:false}}};
 assert.equal(externalAttachmentError(resourceOnly,'files',[{name:'portrait.heic',mime:'image/heic'}],{external:true}),'','Formats encoded as generic blobs use resource capability, not image capability.');
 const team=externalAttachmentAvailability(shared,'soren',{external:true,shared:true});
 assert.equal(team.files,false);assert.match(team.fileReason,/shared external-agent rooms/);
 assert.match(externalMessageError({external:true,session:direct,recipientAgentId:'soren',quoted:true}),/Quotations are not supported/);
});

test('attachment menu enables supported direct external files and explains unsupported peers',async()=>{
 const supported=await mountAdd(externalAttachmentAvailability(direct,'soren',{external:true}));
 try{
  await act(async()=>supported.root.root.findByProps({'aria-label':'Add attachments'}).props.onClick());
  assert.equal(supported.root.root.findByProps({'aria-label':'Attach files'}).props.disabled,false);
  assert.equal(supported.root.root.findByProps({'aria-label':'Add an image'}).props.disabled,false);
  assert.equal(supported.root.root.findAllByProps({'aria-label':'Chat access'}).length,0);
  await act(async()=>supported.root.root.findByProps({'aria-label':'Attach files'}).props.onClick());
  assert.deepEqual(supported.calls,['files']);
 }finally{await supported.close()}

 const limited=await mountAdd(externalAttachmentAvailability(unsupported,'limited',{external:true}));
 try{
  await act(async()=>limited.root.root.findByProps({'aria-label':'Add attachments'}).props.onClick());
  assert.equal(limited.root.root.findByProps({'aria-label':'Attach files'}).props.disabled,true);
  assert.equal(limited.root.root.findByProps({'aria-label':'Add an image'}).props.disabled,true);
  assert.match(JSON.stringify(limited.root.toJSON()),/does not advertise file\/resource/);
  assert.match(JSON.stringify(limited.root.toJSON()),/does not advertise image prompt support/);
  assert.deepEqual(limited.calls,[]);
 }finally{await limited.close()}

 const team=await mountAdd(externalAttachmentAvailability(shared,'soren',{external:true,shared:true}));
 try{
  await act(async()=>team.root.root.findByProps({'aria-label':'Add attachments'}).props.onClick());
  assert.equal(team.root.root.findByProps({'aria-label':'Attach files'}).props.disabled,true);
  assert.equal(team.root.root.findByProps({'aria-label':'Add an image'}).props.disabled,true);
  assert.match(JSON.stringify(team.root.toJSON()),/shared external-agent rooms/);
  assert.deepEqual(team.calls,[]);
 }finally{await team.close()}
});