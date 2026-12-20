import {bindNativeWindowLayout,nativeWindowEvent,nativeWindowState} from './native-window.js';

// Geometry belongs to the browser/native window, not an appearance or mode guess.
// This controller owns only attributes/variables; it never remounts a viewer.
const properties=['--wco-x','--wco-y','--wco-width','--wco-height','--wco-safe-top','--wco-right-inset'];

export function validTitlebarRect(rect,width,height){
  if(!rect||![width,height,rect.x,rect.y,rect.width,rect.height].every(Number.isFinite))return false;
  return width>0&&height>0&&rect.x>=0&&rect.y>=0&&rect.width>=1&&
    rect.height>=24&&rect.height<=160&&rect.y<=160&&
    rect.x+rect.width<=width&&rect.y+rect.height<=height;
}

export function bindWindowControlsOverlay(root){
  if(!root)return()=>{};
  const win=root.ownerDocument?.defaultView;
  const overlay=win?.navigator?.windowControlsOverlay;
  let frame=null,disposed=false,lastNativeGeometry=null;
  const reset=()=>{
    root.removeAttribute('data-window-controls-overlay');
    root.removeAttribute('data-window-controls-overlay-stacked');
    root.removeAttribute('data-window-controls-overlay-stale');
    for(const name of properties)root.style.removeProperty(name);
  };
  const applyGeometry=geometry=>{
    for(const [name,value] of [['x',geometry.rect.x],['y',geometry.rect.y],['width',geometry.rect.width],['height',geometry.rect.height],
      ['safe-top',geometry.safeTop],['right-inset',geometry.rightInset]]){
      root.style.setProperty('--wco-'+name,value+'px');
    }
    root.setAttribute('data-window-controls-overlay-stacked',String(geometry.stacked));
    root.setAttribute('data-window-controls-overlay','true');
  };
  reset();
  const update=()=>{
    frame=null;
    if(disposed)return;
    let rect,native;
    try{
      native=nativeWindowState(win);
      if(native){if(!native.visible){reset();return}rect=native.rect}
      else{if(overlay?.visible!==true||typeof overlay.getTitlebarAreaRect!=='function'){reset();return}rect=overlay.getTitlebarAreaRect()}
    }catch{reset();return}
    if(!native&&!validTitlebarRect(rect,win.innerWidth,win.innerHeight)){reset();return}
    // Chromium can resize before the native adapter publishes its matching
    // geometry. Retain the last measured layout during that gap; the native
    // layout sender independently clears drag regions while geometry is stale.
    if(native&&!native.geometryCurrent&&lastNativeGeometry){
      applyGeometry(lastNativeGeometry);
      root.setAttribute('data-window-controls-overlay-stale','true');
      return;
    }
    // A very small usable titlebar cannot hold all app controls. Keep a blank
    // native strip and place the ordinary header below it instead of clipping.
    // A nonzero y must not shrink the 48px control row below its target size.
    const stacked=(native&&!native.geometryCurrent)||win.innerWidth<=760||rect.width<560||rect.height<32||(rect.y>0&&rect.height<48);
    // The native window already measures its usable strip, including page zoom.
    // Reserve it exactly; a 32px strip does not need a second 16px paint band.
    const safeTop=native
      ?native.geometryCurrent?rect.y+rect.height:Math.max(48,rect.y+rect.height)
      :Math.max(48,rect.y+rect.height);
    const rightInset=Math.max(0,win.innerWidth-rect.x-rect.width);
    const geometry={rect:{x:rect.x,y:rect.y,width:rect.width,height:rect.height},stacked,safeTop,rightInset};
    applyGeometry(geometry);
    if(native&&native.geometryCurrent)lastNativeGeometry=geometry;
    if(native&&!native.geometryCurrent)root.setAttribute('data-window-controls-overlay-stale','true');
    else root.removeAttribute('data-window-controls-overlay-stale');
  };
  const schedule=()=>{
    if(disposed||frame!==null)return;
    if(typeof win.requestAnimationFrame==='function')frame=win.requestAnimationFrame(update);
    else update();
  };
  update();
  overlay?.addEventListener?.('geometrychange',schedule);
  win.addEventListener('resize',schedule);
  win.addEventListener(nativeWindowEvent,schedule);
  const disposeNative=bindNativeWindowLayout(root);
  return()=>{
    disposed=true;
    if(frame!==null)win.cancelAnimationFrame?.(frame);
    overlay?.removeEventListener?.('geometrychange',schedule);
    win.removeEventListener('resize',schedule);
    win.removeEventListener(nativeWindowEvent,schedule);disposeNative();
    reset();
  };
}
