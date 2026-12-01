// Production read-only controls; inert HTTP receipt producer, no provider or budget actions.
import React from 'react';
import {createRoot} from 'react-dom/client';
import {CapacityControls} from '../src/capacity.jsx';
import '../src/base.css';
import '../src/reference.css';
const api=window.capacityFocus={calls:[]};
async function act(action,args){api.calls.push({action,args});if(action!=='capacity.read')throw Error('Only capacity.read is supported by this fixture');const response=await fetch('/fixture/read',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,args})});const value=await response.json();if(!response.ok)throw Error(value.error);return value;}
createRoot(document.getElementById('root')).render(<main id="amp-one" style={{padding:30,maxWidth:760,margin:'auto'}}><h1>Usage read keyboard fixture</h1><label>Unrelated draft<input aria-label="Unrelated draft" defaultValue="Keep this exact draft"/></label><CapacityControls session={{id:'inert-capacity-chat'}} act={act} readOnly/></main>);
