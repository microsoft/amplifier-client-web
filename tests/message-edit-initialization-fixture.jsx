// Full production MessageEntry with controlled mount timing and inert draft/fork producer.
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MessageEntry} from '../src/message-actions.jsx';
import '../src/base.css';
import '../src/reference.css';
const api=window.editInit={calls:[],events:[],reset:null,firstFrame:false,atFocus:false,earlyType:false,original:'Synthetic original',detail:false};
const record=(kind,node)=>api.events.push({kind,value:node?.value,start:node?.selectionStart,end:node?.selectionEnd,at:performance.now()});
document.addEventListener('focus',event=>{const node=event.target;if(!node.matches?.('textarea[aria-label="Edit your message"]'))return;record('focus',node);if(api.atFocus){node.select();record('focus-selection',node);}if(api.earlyType){document.execCommand('insertText',false,'Synthetic rapid');record('focus-insert',node);}requestAnimationFrame(()=>{record('first-frame',node);if(api.selectFrame){node.select();record('frame-selection',node);}api.firstFrame=true;});},true);
function Fixture(){const[view,setView]=useState({}),[epoch,setEpoch]=useState(0);api.reset=options=>{api.calls=[];api.events=[];api.firstFrame=false;api.atFocus=!!options?.atFocus;api.selectFrame=!!options?.selectFrame;api.earlyType=!!options?.earlyType;api.original=options?.original??'Synthetic original';api.detail=!!options?.detail;setView({});setEpoch(x=>x+1)};const act=async(action,args)=>{api.calls.push({action,args});if(action==='view.update'){setView(current=>({...current,...args.patch}));return{accepted:true}}if(action==='message.edit')return{accepted:true};throw Error('Fixture refuses '+action)};return <main id="amp-one" style={{padding:40}}><h1>Edit initialization regression</h1><MessageEntry key={epoch} message={{id:'message',role:'user',text:api.detail?'Bounded synthetic excerpt':api.original,...(api.detail?{textDetail:{sessionId:'inert-chat',messageId:'message',part:'text'}}:{})}} session={{id:'inert-chat',status:'idle'}} state={{view}} act={act}/></main>}
createRoot(document.getElementById('root')).render(<Fixture/>);
