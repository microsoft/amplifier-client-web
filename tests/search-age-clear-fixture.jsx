// Inert public host fixture: real WorkSurface -> ChatSearch owner/callbacks and
// chatPage, not App state injection or a replacement search implementation.
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {WorkSurface} from '../src/work-shell.jsx';
import {WorkNavigationContext} from '../src/work-navigation.js';
import {ChatAgeFilter} from '../src/shell/navigation-components.jsx';
import {shellFor} from './shell-host.mjs';
import '../src/base.css';
import '../src/reference.css';

const query=new URLSearchParams(location.search);
const workspace={id:'one',name:'Synthetic project',path:'/synthetic/project',available:true};
const api=window.searchAgeFixture={calls:[],read:()=>null};
function Fixture(){
 const [state,setState]=useState(()=>({view:{workSurface:'chats',navAge:query.get('age')||'all',navChatScope:'workspace',
  navRecentView:{navFilter:query.get('filter')||'',navSort:'name',navGroup:'workspace',navArchive:'active',navStatusFilter:'all',navLocationFilter:'all'}},
  selectedWorkspaceId:'one',workspaces:[workspace],sessions:[
   {id:'old',title:'Old report',workspaceId:'one',navigationActivityAt:1},
   {id:'other',title:'Another report',workspaceId:'one',navigationActivityAt:1}
  ]}));
 api.read=()=>state;
 const dispatch=async(action,args)=>{
  api.calls.push({action,args});
  if(action!=='view.update')throw Error('Search fixture forbids '+action);
  setState(current=>({...current,view:{...current.view,...args.patch}}));
  return {accepted:true};
 };
 const shell=shellFor(state,dispatch),navigation={browse(){},create(){},newChat(){},setPresentation(){}};
 return <main id="amp-one" style={{minHeight:'100vh'}}>
  <aside aria-label="Activity date"><ChatAgeFilter view={state.view} act={dispatch}/></aside>
  <WorkNavigationContext.Provider value={navigation}><WorkSurface shell={shell} state={state} act={dispatch} dispatch={dispatch}/></WorkNavigationContext.Provider>
 </main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);