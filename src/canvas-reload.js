import {canvasReloadMessage,hasLocalCanvasEdits} from './canvas-reload-guard.js';

export const canvasReloadShortcutLabel=platform=>{
 const value=typeof platform==='string'
  ?platform
  :typeof navigator!=='undefined'?(navigator.userAgentData?.platform||navigator.platform||navigator.userAgent||''):'';
 return /mac|iphone|ipad|ipod/i.test(value)?'Cmd+R':'Ctrl+R';
};

export const canvasReloadTooltip=platform=>`Reload canvas preview (${canvasReloadShortcutLabel(platform)})`;

export function isCanvasReloadShortcut(event){
 if(!event||event.defaultPrevented||event.isComposing)return false;
 if(event.shiftKey||event.altKey)return false;
 if(!(event.metaKey||event.ctrlKey))return false;
 return typeof event.key==='string'&&event.key.toLowerCase()==='r';
}

export function isFocusInsideCanvas(container,activeElement=typeof document!=='undefined'?document.activeElement:null,target=null){
 const root=container?.closest?.('.a-canvas-panel')||container;
 if(!root||typeof root.contains!=='function')return false;
 const win=typeof window!=='undefined'?window:null;
 const doc=typeof document!=='undefined'?document:null;
 // Ignore elements outside this Canvas pane (e.g. chat composer, sidebar, body).
 if(target&&target!==win&&target!==doc&&root.contains(target))return true;
 return !!(activeElement&&activeElement!==doc?.body&&activeElement!==doc?.documentElement&&root.contains(activeElement));
}

export function isCanvasReloadBlocked({view=null,canvas=null,workspace=null}={}){
 if(hasLocalCanvasEdits())return true;
 if(view?.dirty||canvas?.dirty)return true;
 return !!workspace?.views?.some(item=>item?.dirty);
}

export function buildCanvasReloadArgs({view=null,canvas=null,reloadToken=Date.now()}={}){
 const id=canvas?.id??view?.resourceId;
 if(!id)return null;
 return {id,patch:{reload:reloadToken}};
}

export async function dispatchCanvasReload({view=null,canvas=null,workspace=null,dispatch,act,reloadToken=Date.now()}={}){
 if(isCanvasReloadBlocked({view,canvas,workspace})){
  return {accepted:false,blocked:true,reason:canvasReloadMessage};
 }
 const args=buildCanvasReloadArgs({view,canvas,reloadToken});
 if(!args)return {accepted:false,blocked:false,reason:'No active canvas preview to reload.'};
 if(typeof act==='function'){
  return act('canvas.view',args);
 }
 if(typeof dispatch==='function'){
  if(view?.viewId){
   const target={
    viewId:view.viewId,
    resourceId:view.resourceId??canvas?.id,
    resourceRevision:view.resourceRevision??canvas?.resourceRevision,
    generation:view.generation??canvas?.generation,
   };
   return dispatch('canvas.views.command',{...target,action:'canvas.view',args});
  }
  return dispatch('canvas.view',args);
 }
 return {accepted:false,blocked:false,reason:'Reload handler is unavailable.'};
}

export function normalizeCanvasReloadAction(action,args={},fallbackId=null){
 if(action!=='canvas.reload')return {action,args};
 const id=args?.id??fallbackId;
 return {
  action:'canvas.view',
  args:{
   ...(id?{id}:{}),
   patch:{...(args?.patch||{}),reload:args?.reload??args?.patch?.reload??Date.now()},
  },
 };
}
