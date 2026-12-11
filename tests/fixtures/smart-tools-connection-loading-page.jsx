// Exact summary/full shapes, manually released data. No accounts or host writes.
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {SmartToolsSettings} from '../../src/smart-tools.jsx';
import '../../src/base.css';
import '../../src/reference.css';
import '../../src/settings-experience.css';

const legacy={id:'legacy',name:'Legacy connection',status:'disconnected',transport:'streamable-http',auth:'oauth',url:'https://legacy.example/mcp',tools:[]};
const summary={id:legacy.id,name:legacy.name,status:legacy.status};
const calls=[];
function Fixture(){
  const [state,setState]=useState({selectedSessionId:'fixture',view:{panel:'settings',settingsExpanded:['tool-connections'],smartToolsEditor:{page:'server',serverId:'legacy'}},smartTools:{servers:[summary]}});
  const rows=servers=>setState(current=>({...current,smartTools:{...current.smartTools,servers}}));
  window.connectionFixture={
    calls,
    full:()=>rows([legacy]),
    summary:()=>rows([summary]),
    changed:()=>rows([{...legacy,name:'Changed elsewhere',url:'https://changed.example/mcp'}]),
    selectLegacy:()=>setState(current=>({...current,view:{...current.view,smartToolsEditor:{page:'server',serverId:'legacy'}}})),
  };
  const act=async(action,args)=>{
    calls.push({action,args});
    if(action==='view.update')setState(current=>({...current,view:{...current.view,...args.patch}}));
    return {accepted:true};
  };
  return <main id="amp-one" data-theme-scheme="light" data-interface-detail="standard">
    <section className="a-settings-section"><SmartToolsSettings state={state} act={act}/></section>
  </main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);