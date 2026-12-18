import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import React,{act} from 'react';
import {create} from 'react-test-renderer';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const {ComposerAdd}=await server.ssrLoadModule('/src/composer-add.jsx');
const {contextPercentageVisible}=await server.ssrLoadModule('/src/composer-options.jsx');
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
test.after(()=>server.close());
test('Add only opens a menu; file and image choices reuse the caller and access never creates a chat',async()=>{
 const files=[],access=[];let root;
 const render=(sessionId=null)=>React.createElement(ComposerAdd,{sessionId,onFiles:kind=>files.push(kind),onAccess:()=>access.push(true)});
 const button=name=>root.root.findByProps({'aria-label':name});
 try{
  await act(async()=>root=create(render()));
  await act(async()=>button('Add attachments').props.onClick());
  assert.deepEqual(files,[]);assert.deepEqual(access,[]);
  assert.equal(button('Chat access').props.disabled,true);
  await act(async()=>button('Add an image').props.onClick());
  assert.deepEqual(files,['image']);
  await act(async()=>button('Add attachments').props.onClick());
  await act(async()=>button('Attach files').props.onClick());
  assert.deepEqual(files,['image','files']);
  await act(async()=>root.update(render('chat')));
  await act(async()=>button('Add attachments').props.onClick());
  assert.equal(button('Chat access').props.disabled,false);
  await act(async()=>button('Chat access').props.onClick());
  assert.deepEqual(access,[true]);
 }finally{await act(async()=>root?.unmount())}
});
test('computer choice is injected inside Add with menu=true and selecting it closes the menu',async()=>{
 let root;const chosen=[];const receivedMenu=[];
 function ComputerOption({menu,onChoose}){receivedMenu.push(menu);return React.createElement('button',{type:'button','aria-label':'Choose computer',onClick:()=>{chosen.push(true);onChoose()}},'Choose computer');}
 const render=computerOption=>React.createElement(ComposerAdd,{computerOption,onFiles:()=>{},onAccess:()=>{}});
 try{
  await act(async()=>{root=create(render(ComputerOption))});
  await act(async()=>root.root.findByProps({'aria-label':'Add attachments'}).props.onClick());
  assert.equal(receivedMenu.at(-1),true);
  assert.equal(root.root.findAllByProps({'aria-label':'Choose computer'}).length,1);
  assert.equal(root.root.findByProps({'aria-label':'Chat access'}).props.disabled,true);
  await act(async()=>root.root.findByProps({'aria-label':'Choose computer'}).props.onClick());
  assert.deepEqual(chosen,[true]);assert.equal(root.root.findByProps({'aria-label':'Add attachments'}).props['aria-expanded'],false);
  await act(async()=>root.update(render(undefined)));
  await act(async()=>root.root.findByProps({'aria-label':'Add attachments'}).props.onClick());
  assert.equal(root.root.findAllByProps({'aria-label':'Choose computer'}).length,0);
 }finally{await act(async()=>root?.unmount())}
});
test('New Chat computer choice is hosted in Add rather than the composer footer',()=>{
 const main=readFileSync(new URL('../src/main.jsx',import.meta.url),'utf8');
 assert.ok(main.includes('computerOption={ComputerPicker}'));
 assert.ok(!main.includes('<ComputerPicker/>'),'ComputerPicker is not rendered as a footer control.');
});
test('context percentage stays visible except in the Focused/minimal detail and Cancel stays with composer actions',()=>{
 for(const detail of [undefined,'balanced','detailed'])assert.equal(contextPercentageVisible(detail),true,detail);
 assert.equal(contextPercentageVisible('focused'),false);
 assert.equal(contextPercentageVisible('minimal'),false,'The Focused appearance choice is stored as minimal.');
 const css=readFileSync(new URL('../src/compact-composer.css',import.meta.url),'utf8');
 const stop=css.match(/\.a-compose-stop\s*\{([^}]*)\}/);
 assert.ok(stop,'Stop/Cancel control has a stable style rule');
 assert.doesNotMatch(stop[1],/margin-right\s*:\s*auto/);
});
test('another interaction surface dismisses Add and returning does not reopen it',async()=>{
 let root;
 const render=panel=>React.createElement(ComposerAdd,{sessionId:'chat',panel,onFiles:()=>{throw Error('No chooser during navigation')},onAccess:()=>{throw Error('No access change during navigation')}});
 const trigger=()=>root.root.findByProps({'aria-label':'Add attachments'});
 try{
  await act(async()=>root=create(render(null)));
  await act(async()=>trigger().props.onClick());
  assert.equal(trigger().props['aria-expanded'],true);
  await act(async()=>root.update(render('settings')));
  assert.equal(trigger().props['aria-expanded'],false);
  assert.equal(root.root.findAllByProps({role:'dialog'}).length,0);
  assert.equal(trigger().props.disabled,true);
  await act(async()=>trigger().props.onClick());
  assert.equal(trigger().props['aria-expanded'],false);
  await act(async()=>root.update(render(null)));
  assert.equal(trigger().props['aria-expanded'],false);
  await act(async()=>trigger().props.onClick());
  await act(async()=>root.update(render('settings-canvas')));
  assert.equal(trigger().props['aria-expanded'],false);
  // Non-modal Settings does not permanently disable the adjacent composer.
  assert.equal(trigger().props.disabled,false);
  await act(async()=>trigger().props.onClick());
  assert.equal(trigger().props['aria-expanded'],true);
  await act(async()=>root.update(render(null)));
  assert.equal(trigger().props['aria-expanded'],false);
 }finally{await act(async()=>root?.unmount())}
});