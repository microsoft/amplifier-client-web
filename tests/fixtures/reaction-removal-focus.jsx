// Production message controls, with a deliberately held synthetic reaction receipt.
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MessageInteractions} from '../../src/message-interactions.jsx';
import '../../src/base.css';
import '../../src/reference.css';
import '../../src/chat-presentation.css';
import '../../src/conversation-rail.css';

const heart='❤️',like='👍';
const fixture={calls:[],focus:[]};
window.reactionFixture=fixture;
document.addEventListener('focusin',event=>{
 const node=event.target;
 fixture.focus.push({label:node.getAttribute('aria-label'),message:node.closest('[data-message-id]')?.dataset.messageId});
});

async function dispatch(action,args,options){
 fixture.calls.push({action,args,options});
 if(action!=='message.reaction'||args.present!==false||args.emoji!==heart)throw Error('Unexpected synthetic action');
 return new Promise((resolve,reject)=>{
  fixture.finish=outcome=>{
   delete fixture.finish;
   if(outcome==='refused')reject(Object.assign(Error('Synthetic removal refused'),{status:403}));
   else resolve({accepted:true,result:{sessionId:args.sessionId,messageId:args.messageId,reactionActor:'user',reactions:[like],annotationRevision:2}});
  };
 });
}

function Fixture(){
 const [sessionId,setSessionId]=useState('chat-a'),[showFirst,setShowFirst]=useState(true);
 return <main id="amp-one" style={{maxWidth:780,margin:'auto',padding:16}}>
  <button type="button" onClick={()=>setSessionId('chat-b')}>Switch chat</button>
  <button type="button" onClick={()=>setShowFirst(false)}>Hide first message</button>
  <section className="a-messages" aria-label={sessionId}>
   {(showFirst?['first','second']:['second']).map(id=>{
    const message={id,text:`Synthetic ${id} message`,reactions:[heart,like],annotationRevision:1};
    return <article key={`${sessionId}:${id}`} className="a-message a-assistant" data-message-id={id}>
     <p>{message.text}</p>
     <div className="a-message-actions"><MessageInteractions message={message} sessionId={sessionId} dispatch={dispatch}/></div>
    </article>;
   })}
  </section>
  <textarea aria-label="Unsent draft"/>
 </main>;
}

createRoot(document.getElementById('root')).render(<Fixture/>);