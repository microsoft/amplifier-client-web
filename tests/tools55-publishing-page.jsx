import React from 'react';
import {createRoot} from 'react-dom/client';
import {PublishingSettings} from '../src/publishing.jsx';
import '../src/base.css';
import '../src/unified.css';
import '../src/reference.css';
const query=new URLSearchParams(location.search);
const act=async(action,args)=>{const response=await fetch('/peer/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,args})});return response.json()};
createRoot(document.getElementById('amp-one')).render(<PublishingSettings session={query.has('null')?null:{id:'synthetic-publishing-'+(query.get('case')||'normal')}} act={act}/>);
