// Production renderer and the same ordered style layers, no app/host/API.
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Markdown} from '../src/markdown.js';
import base from '../src/base.css?raw';
import reference from '../src/reference.css?raw';
import content from '../src/markdown-content.css?raw';
import chat from '../src/chat-presentation.css?raw';
import {tableSources,readingSource} from './markdown-readability-fixtures.mjs';
const api=window.markdownFixture={show:null,delta:''};
function Fixture(){
 const [scene,setScene]=useState({name:'prose',scheme:'light',direction:'ltr',scale:1,scope:'chat',delta:''});
 api.show=patch=>setScene(current=>({...current,...patch}));
 return <>
  <style>{content+'\n'+base+'\n'+reference}</style>
  <style>{scene.delta}</style>
  <style>{chat}</style>
  <main id="amp-one" dir={scene.direction} data-theme-scheme={scene.scheme}
   style={{padding:16,minHeight:'100vh','--a-text-lg':`${16*scene.scale}px`,'--a-text-base':`${14*scene.scale}px`}}>
   <button type="button" id="before">Before table</button>
   <section className={scene.scope==='question'?'a-question':scene.scope==='canvas'?'a-canvas-markdown':'a-message-body'} style={{minWidth:0,maxWidth:'100%'}}>
    <Markdown text={scene.name==='reading'?readingSource:tableSources[scene.name]} mapSource/>
   </section>
   <button type="button" id="after">After table</button>
  </main>
 </>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);