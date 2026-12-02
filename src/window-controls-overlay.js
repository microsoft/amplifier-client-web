import {bindNativeWindowLayout,nativeWindowEvent,nativeWindowState} from './native-window.js';

// Geometry belongs to the browser/native window, not an appearance or mode guess.
// This controller owns only attributes/variables; it never remounts a viewer.
const properties=['--wco-x','--wco-y','--wco-width','--wco-height','--wco-safe-top'];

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
  let frame=null,disposed=false;
  const reset=()=>{
    root.removeAttribute('data-window-controls-overlay');
    root.removeAttribute('data-window-controls-overlay-stacked');
    for(const name of properties)root.style.removeProperty(name);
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
    // A very small usable titlebar cannot hold all app controls. Keep a blank
    // native strip and place the ordinary header below it instead of clipping.
    // A nonzero y must not shrink the 48px control row below its target size.
    const stacked=win.innerWidth<=760||rect.width<560||rect.height<32||(rect.y>0&&rect.height<48);
    // Native page zoom can make a real 36-point titlebar only 18 CSS pixels.
    // In stacked mode reserve that measured strip, not an invented 48px bar.
    const safeTop=native&&stacked?rect.y+rect.height:Math.max(48,rect.y+rect.height);
    for(const [name,value] of [['x',rect.x],['y',rect.y],['width',rect.width],['height',rect.height],['safe-top',safeTop]]){
      root.style.setProperty('--wco-'+name,value+'px');
    }
    root.setAttribute('data-window-controls-overlay-stacked',String(stacked));
    root.setAttribute('data-window-controls-overlay','true');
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
