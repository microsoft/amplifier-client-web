import {canvasReloadMessage,hasLocalCanvasEdits} from './canvas-reload-guard.js';

export const isMacPlatform=platform=>{
 const value=typeof platform==='string'
  ?platform
  :typeof navigator!=='undefined'?(navigator.userAgentData?.platform||navigator.platform||navigator.userAgent||''):'';
 return /mac|iphone|ipad|ipod/i.test(value);
};

export const canvasReloadShortcutLabel=platform=>isMacPlatform(platform)?'Cmd+R':'Ctrl+R';

export const canvasReloadAriaKeyShortcut=platform=>isMacPlatform(platform)?'Meta+R':'Control+R';

export const canvasReloadTooltip=platform=>`Reload canvas preview (${canvasReloadShortcutLabel(platform)})`;

export function isEditableTarget(node){
 if(!node||typeof node!=='object')return false;
 const tag=typeof node.tagName==='string'?node.tagName.toUpperCase():'';
 if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT')return true;
 if(node.isContentEditable)return true;
 return !!node.closest?.('input,textarea,select,[contenteditable=""],[contenteditable="true"],[contenteditable="plaintext-only"]');
}

export function isCanvasReloadShortcut(event,platform){
 if(!event||event.defaultPrevented||event.isComposing||event.repeat)return false;
 if(event.shiftKey||event.altKey)return false;
 const mac=isMacPlatform(platform);
 const primary=mac?(!!event.metaKey&&!event.ctrlKey):(!!event.ctrlKey&&!event.metaKey);
 if(!primary)return false;
 if(isEditableTarget(event.target))return false;
 return typeof event.key==='string'&&event.key.toLowerCase()==='r';
}

export function isFocusInsideCanvas(container,activeElement=typeof document!=='undefined'?document.activeElement:null,target=null){
 if(!container||typeof container.contains!=='function')return false;
 if(container.hidden||container.inert||container.closest?.('[hidden],[inert]'))return false;
 if(isEditableTarget(target)||isEditableTarget(activeElement))return false;
 const panel=container.closest?.('.a-canvas-panel')||null;
 if(panel&&(panel.hidden||panel.inert||panel.closest?.('[hidden],[inert]')))return false;
 const header=panel?.querySelector?.('.a-canvas-chrome:not([hidden]):not([inert]),.a-canvas-head:not([hidden]):not([inert]),.a-canvas-artifact-toolbar:not([hidden]):not([inert])')||null;
 const win=typeof window!=='undefined'?window:null;
 const doc=typeof document!=='undefined'?document:null;
 const inside=el=>!!(el&&el!==win&&el!==doc&&el!==doc?.body&&el!==doc?.documentElement&&(container.contains(el)||header?.contains?.(el)));
 if(target&&target!==win&&target!==doc)return inside(target);
 return inside(activeElement);
}

export function isCanvasReloadBlocked({view=null,workspace=null}={}) {
 if(hasLocalCanvasEdits())return true;
 if(view?.dirty)return true;
 return !!workspace?.views?.some(item=>item?.dirty);
}

export function normalizeReloadToken(value,fallback=Date.now()){
 const resolved=value===undefined||value===null?fallback:value;
 if(typeof resolved!=='number'||!Number.isFinite(resolved)||resolved<0)return null;
 return resolved;
}

export function buildCanvasReloadArgs({view=null,canvas=null,reloadToken}={}){
 const id=canvas?.id??view?.resourceId;
 if(!id)return null;
 const token=normalizeReloadToken(reloadToken);
 if(token===null)return null;
 return {id,patch:{reload:token}};
}

export async function dispatchCanvasReload({view=null,canvas=null,workspace=null,dispatch,act,reloadToken}={}){
 if(isCanvasReloadBlocked({view,workspace})){
  return {accepted:false,blocked:true,reason:canvasReloadMessage};
 }
 const args=buildCanvasReloadArgs({view,canvas,reloadToken});
 if(!args)return {accepted:false,blocked:false,reason:'Invalid or missing canvas reload target.'};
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
 const rawToken=args?.reload!==undefined?args.reload:args?.patch?.reload;
 const token=normalizeReloadToken(rawToken);
 if(token===null)return null;
 return {
  action:'canvas.view',
  args:{
   ...(id?{id}:{}),
   patch:{...(args?.patch||{}),reload:token},
  },
 };
}
