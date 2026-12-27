import {useCallback,useEffect,useRef,useState} from 'react';

const MIN_ZOOM=0.2;
const BASE_MAX_ZOOM=4;
const TARGET_NATURAL_MAX_SCALE=2;
const MAX_ZOOM_CEILING=64;
const PAN_LIMIT=10000;
const WHEEL_DEBOUNCE_MS=180;
const RESIZE_DEBOUNCE_MS=180;
const STAGE_PADDING=8;

const clamp=(value,low,high)=>Math.max(low,Math.min(high,value));
const viewsDiffer=(a,b)=>
 Math.abs(a.zoom-b.zoom)>1e-9||
 Math.abs(a.panX-b.panX)>1e-9||
 Math.abs(a.panY-b.panY)>1e-9;

// Compute maximum zoom relative to fit scale so large graphs can always reach
// >= 100% natural scale (up to TARGET_NATURAL_MAX_SCALE natural, bounded).
export function computeMaxZoom(fitScale){
 if(!(fitScale>0&&Number.isFinite(fitScale)))return BASE_MAX_ZOOM;
 return clamp(Math.max(BASE_MAX_ZOOM,TARGET_NATURAL_MAX_SCALE/fitScale),BASE_MAX_ZOOM,MAX_ZOOM_CEILING);
}

// Compute fit scale mapping natural diagram size into the stage's usable space.
export function computeFitScale(natural,stageSize){
 if(!natural||!(natural.width>0&&natural.height>0)||!stageSize||!(stageSize.width>0&&stageSize.height>0))return null;
 return Math.min(stageSize.width/natural.width,stageSize.height/natural.height);
}

// Compute the zoom multiplier needed to show the diagram at 1:1 natural scale
// when it is downscaled (fitScale < 1) and 1:1 is reachable within maxZoom.
export function computeNaturalZoom(fitScale,maxZoom=computeMaxZoom(fitScale)){
 if(!(fitScale>0&&fitScale<1&&Number.isFinite(fitScale)))return null;
 const target=1/fitScale;
 const ceiling=Math.max(BASE_MAX_ZOOM,Number.isFinite(maxZoom)&&maxZoom>0?maxZoom:BASE_MAX_ZOOM);
 return target<=ceiling?target:null;
}

// Reconcile zoom and pan cleanly when the diagram's actual fitScale changes
// across a stage/viewport resize so the viewed center point stays fixed and
// zoom stays within the new adaptive ceiling.
// A point at natural offset `n` from diagram center sits at screen offset:
//   screen = pan + n * fit * zoom
// Holding the viewed center (`screen = 0 => n = -pan / (fit * zoom)`) fixed
// across `prevFit -> nextFit` and `prevZoom -> nextZoom` gives:
//   nextPan = pan * (nextFit / prevFit) * (nextZoom / prevZoom)
// When fitScale is unchanged (e.g. width-only resize of a height-bound graph),
// pan is left untouched.
export function reconcileViewForFitChange(value,prevFit,nextFit,nextMaxZoom=BASE_MAX_ZOOM){
 const clampedMax=Math.max(BASE_MAX_ZOOM,Number.isFinite(nextMaxZoom)&&nextMaxZoom>0?nextMaxZoom:BASE_MAX_ZOOM);
 const prevZoom=Number.isFinite(value?.zoom)&&value.zoom>0?value.zoom:1;
 const nextZoom=clamp(prevZoom,MIN_ZOOM,clampedMax);
 const panX=Number.isFinite(value?.panX)?value.panX:0;
 const panY=Number.isFinite(value?.panY)?value.panY:0;
 const fitRatio=prevFit>0&&nextFit>0&&Number.isFinite(prevFit)&&Number.isFinite(nextFit)?nextFit/prevFit:1;
 const zoomRatio=nextZoom/prevZoom;
 const scale=fitRatio*zoomRatio;
 if(Math.abs(nextZoom-prevZoom)<1e-9&&Math.abs(scale-1)<1e-9)return value;
 return {
  zoom:nextZoom,
  panX:clamp(panX*scale,-PAN_LIMIT,PAN_LIMIT),
  panY:clamp(panY*scale,-PAN_LIMIT,PAN_LIMIT),
 };
}

// Convenience wrapper computing actual fit scales from natural and stage sizes.
export function scalePanForResize(value,fromSize,toSize,natural=null){
 if(!fromSize||!toSize||!(fromSize.width>0&&fromSize.height>0)||!(toSize.width>0&&toSize.height>0))return value;
 if(natural&&natural.width>0&&natural.height>0){
  const prevFit=computeFitScale(natural,fromSize);
  const nextFit=computeFitScale(natural,toSize);
  return reconcileViewForFitChange(value,prevFit,nextFit,computeMaxZoom(nextFit));
 }
 const ratioX=toSize.width/fromSize.width;
 const ratioY=toSize.height/fromSize.height;
 if(Math.abs(ratioX-1)<1e-6&&Math.abs(ratioY-1)<1e-6)return value;
 const uniform=Math.min(ratioX,ratioY);
 return {
  zoom:value.zoom,
  panX:clamp(value.panX*uniform,-PAN_LIMIT,PAN_LIMIT),
  panY:clamp(value.panY*uniform,-PAN_LIMIT,PAN_LIMIT),
 };
}

export function normalizeDiagramView(view,maxZoom=BASE_MAX_ZOOM){
 const rawZoom=Number(view?.zoom);
 const rawPanX=Number(view?.panX);
 const rawPanY=Number(view?.panY);
 return {
  zoom:Number.isFinite(rawZoom)&&rawZoom>0?clamp(rawZoom,MIN_ZOOM,maxZoom):1,
  panX:Number.isFinite(rawPanX)?clamp(rawPanX,-PAN_LIMIT,PAN_LIMIT):0,
  panY:Number.isFinite(rawPanY)?clamp(rawPanY,-PAN_LIMIT,PAN_LIMIT):0,
 };
}

// Zoom toward a pointer point (x, y) measured relative to the stage center.
// Since CSS transform is `translate(panX, panY) scale(zoom)` with `transform-origin: center`
// on a flex-centered element, a point at offset `p` on the unscaled element appears at:
//   screenOffset = pan + p * zoom
// Holding screenOffset constant at (x, y) while changing zoom -> nextZoom yields:
//   nextPan = x - (x - pan) * (nextZoom / zoom)
export function zoomTowardPoint(before,targetZoom,x=0,y=0,maxZoom=BASE_MAX_ZOOM){
 const nextZoom=clamp(targetZoom,MIN_ZOOM,maxZoom);
 const ratio=nextZoom/before.zoom;
 return {
  zoom:nextZoom,
  panX:clamp(x-(x-before.panX)*ratio,-PAN_LIMIT,PAN_LIMIT),
  panY:clamp(y-(y-before.panY)*ratio,-PAN_LIMIT,PAN_LIMIT),
 };
}

export function wheelDeltaPixels(event,stageHeight=600){
 const raw=Number(event?.deltaY)||0;
 if(!raw)return 0;
 const multiplier=event.deltaMode===1?16:event.deltaMode===2?stageHeight:1;
 return raw*multiplier;
}

export function wheelZoomFactor(event,stageHeight=600){
 const pixels=wheelDeltaPixels(event,stageHeight);
 if(!pixels)return 1;
 // Pinch-to-zoom on trackpads sets ctrlKey=true with smaller deltaY values.
 const sensitivity=event?.ctrlKey?0.008:0.002;
 return Math.exp(-clamp(pixels,-500,500)*sensitivity);
}

export function diagramTransform(value){
 return `translate3d(${value.panX}px,${value.panY}px,0) scale(${value.zoom})`;
}

// Gestures mutate the diagram element's transform directly on animation frames
// without React re-renders during drag/wheel, then sync React state and persist
// once when the gesture completes (or on unmount if a wheel save is pending).
// Pass `natural` ({width, height}) so fitScale and adaptive maxZoom are derived
// directly from the measured stage size without extra render cycles or stale
// resize clobbering.
export function useDiagramNavigation(view,save,enabled,{natural=null,maxZoom=null,settling=false}={}) {
 const [stage,setStage]=useState(null);
 const [size,setSize]=useState({width:0,height:0});
 const fit=computeFitScale(natural,size);
 const resolvedMaxZoom=maxZoom!=null?maxZoom:fit?computeMaxZoom(fit):null;
 const effectiveMaxZoom=resolvedMaxZoom==null?MAX_ZOOM_CEILING:Math.max(BASE_MAX_ZOOM,Number.isFinite(resolvedMaxZoom)&&resolvedMaxZoom>0?resolvedMaxZoom:BASE_MAX_ZOOM);
 const fitRef=useRef(fit);
 fitRef.current=fit;
 const maxZoomRef=useRef(effectiveMaxZoom);
 maxZoomRef.current=effectiveMaxZoom;

 const [value,setValue]=useState(()=>normalizeDiagramView(view,effectiveMaxZoom));
 const [error,setError]=useState('');

 const stageNodeRef=useRef(null);
 const targetRef=useRef(null);
 const zoomTextRef=useRef(null);
 const current=useRef(value);
 const drag=useRef(null);
 const wheelTimer=useRef(null);
 const resizeTimer=useRef(null);
 const frame=useRef(null);
 const sequence=useRef(0);
 const saving=useRef(false);
 const alive=useRef(true);
 const lastFit=useRef(null);
 const saveRef=useRef(save);
 saveRef.current=save;

 const applyDom=next=>{
  if(targetRef.current)targetRef.current.style.transform=diagramTransform(next);
  if(zoomTextRef.current)zoomTextRef.current.textContent=`${Math.round(next.zoom*100)}%`;
 };

 // Immediate GPU-composited paint for high-frequency gestures (drag/wheel)
 // without triggering a React re-render on every pointermove or wheel event.
 const paintGesture=next=>{
  current.current=next;
  if(frame.current===null){
   frame.current=requestAnimationFrame(()=>{
    frame.current=null;
    applyDom(current.current);
   });
  }
 };

 // Commit final view into React state and apply synchronously to the DOM.
 const commitState=next=>{
  if(frame.current!==null){
   cancelAnimationFrame(frame.current);
   frame.current=null;
  }
  current.current=next;
  applyDom(next);
  setValue(next);
 };

 const persist=async next=>{
  const own=++sequence.current;
  saving.current=true;
  if(alive.current)setError('');
  try{
   await saveRef.current(next);
  }catch{
   if(alive.current&&own===sequence.current)setError('Could not save the diagram view. Try the view controls again.');
  }finally{
   if(own===sequence.current)saving.current=false;
  }
 };

 const clearTimers=()=>{
  if(wheelTimer.current!==null){clearTimeout(wheelTimer.current);wheelTimer.current=null;}
  if(resizeTimer.current!==null){clearTimeout(resizeTimer.current);resizeTimer.current=null;}
 };

 const scheduleResizePersist=()=>{
  if(wheelTimer.current!==null)return;
  if(resizeTimer.current!==null)clearTimeout(resizeTimer.current);
  resizeTimer.current=setTimeout(()=>{
   resizeTimer.current=null;
   persist(current.current);
  },RESIZE_DEBOUNCE_MS);
 };

 const reconcileForCurrentFit=base=>{
  const nextFit=fitRef.current;
  const nextMax=maxZoomRef.current;
  if(!(nextFit>0)){
   lastFit.current=null;
   return normalizeDiagramView(base,nextMax);
  }
  const prevFit=lastFit.current;
  lastFit.current=nextFit;
  return prevFit===null
   ?normalizeDiagramView(base,nextMax)
   :reconcileViewForFitChange(base,prevFit,nextFit,nextMax);
 };

 const clearActiveDrag=()=>{
  const active=drag.current;
  if(!active)return null;
  drag.current=null;
  active.cleanupWindow?.();
  active.stageEl?.removeAttribute?.('data-dragging');
  try{active.stageEl?.releasePointerCapture?.(active.pointerId)}catch{}
  return active;
 };

 const cancelGestures=()=>{
  clearTimers();
  clearActiveDrag();
  if(frame.current!==null){
   cancelAnimationFrame(frame.current);
   frame.current=null;
  }
 };

 // On unmount, cancel pending animation frames and flush any debounced wheel/resize
 // save or active drag/pendingWheel view so state is never silently dropped.
 // Declared before stage-scoped effects so alive.current flips false first.
 useEffect(()=>{
  alive.current=true;
  return()=>{
   alive.current=false;
   if(frame.current!==null){
    cancelAnimationFrame(frame.current);
    frame.current=null;
   }
   const hadTimer=wheelTimer.current!==null||resizeTimer.current!==null;
   clearTimers();
   const active=clearActiveDrag();
   if(active){
    const finalValue=reconcileForCurrentFit(current.current);
    if(hadTimer||active.pendingPersist||viewsDiffer(finalValue,active.value)){
     try{Promise.resolve(saveRef.current(finalValue)).catch(()=>{})}catch{}
    }
   }else if(hadTimer){
    try{Promise.resolve(saveRef.current(current.current)).catch(()=>{})}catch{}
   }
  };
 },[]);

 // Keep local value synchronized with external view prop updates (e.g. initial load
 // or host-restored state), without overwriting in-progress gestures or saves.
 // Deliberately does NOT depend on effectiveMaxZoom so stage resizes reconcile
 // through the dedicated fitScale effect below instead of reverting to stale props.
 useEffect(()=>{
  if(!drag.current&&!wheelTimer.current&&!resizeTimer.current&&!saving.current){
   commitState(normalizeDiagramView(view,maxZoomRef.current));
  }
 },[view.zoom,view.panX,view.panY]);

 // Reconcile zoom & pan when fitScale changes (initial measurement or container resize).
 // Keeps DOM transform and React state synchronized immediately, debounces host
 // persistence, leaves pan untouched on non-limiting-axis resizes, and defers
 // lastFit advancement while a pointer drag is active so release/cancel reconciles it.
 useEffect(()=>{
  if(!enabled)return;
  if(!(fit>0)){
   if(!drag.current)lastFit.current=null;
   return;
  }
  if(settling&&lastFit.current===null)return;
  if(lastFit.current===null&&stageNodeRef.current){
   const rawW=stageNodeRef.current.clientWidth,rawH=stageNodeRef.current.clientHeight;
   if(rawW>0&&rawH>0){
    const liveW=Math.max(1,rawW-STAGE_PADDING),liveH=Math.max(1,rawH-STAGE_PADDING);
    if(liveW!==size.width||liveH!==size.height){
     setSize({width:liveW,height:liveH});
     return;
    }
   }
  }
  if(drag.current)return;
  const prevFit=lastFit.current;
  lastFit.current=fit;
  const before=current.current;
  const next=prevFit===null
   ?normalizeDiagramView(before,effectiveMaxZoom)
   :reconcileViewForFitChange(before,prevFit,fit,effectiveMaxZoom);
  if(!viewsDiffer(next,before))return;
  commitState(next);
  scheduleResizePersist();
 },[fit,effectiveMaxZoom,enabled,settling,size.width,size.height]);

 // Pure ResizeObserver measurement — updates stage dimensions only; ignores
 // zero-size measurements (e.g. display:none when Canvas is hidden or Overview
 // is open) so last valid stage size and pan are preserved with zero writes.
 useEffect(()=>{
  if(!stage||!enabled)return;
  const measure=()=>{
   const rawW=stage.clientWidth,rawH=stage.clientHeight;
   if(!(rawW>0&&rawH>0))return;
   const nextSize={width:Math.max(1,rawW-STAGE_PADDING),height:Math.max(1,rawH-STAGE_PADDING)};
   setSize(prev=>prev.width===nextSize.width&&prev.height===nextSize.height?prev:nextSize);
  };
  measure();
  const observer=new ResizeObserver(measure);
  observer.observe(stage);
  return()=>observer.disconnect();
 },[stage,enabled]);

 // Clear and flush any in-progress drag or pendingWheel state when the stage node
 // is replaced or navigation is disabled while mounted.
 useEffect(()=>{
  return()=>{
   const active=clearActiveDrag();
   if(!active)return;
   const finalValue=reconcileForCurrentFit(current.current);
   const shouldFlush=active.pendingPersist||viewsDiffer(finalValue,active.value);
   if(alive.current){
    commitState(finalValue);
    if(shouldFlush)persist(finalValue);
   }else if(shouldFlush){
    try{Promise.resolve(saveRef.current(finalValue)).catch(()=>{})}catch{}
   }
  };
 },[stage,enabled]);

 const change=patch=>{
  cancelGestures();
  lastFit.current=fitRef.current>0?fitRef.current:null;
  const next=normalizeDiagramView({...current.current,...patch},maxZoomRef.current);
  commitState(next);
  persist(next);
 };

 const reset=(extraPatch=null)=>{
  cancelGestures();
  lastFit.current=fitRef.current>0?fitRef.current:null;
  const next={zoom:1,panX:0,panY:0};
  commitState(next);
  persist(extraPatch?{...extraPatch,...next}:next);
 };

 const zoomAt=(targetZoom,x=0,y=0)=>zoomTowardPoint(current.current,targetZoom,x,y,maxZoomRef.current);

 useEffect(()=>{
  if(!stage||!enabled)return;
  const wheel=event=>{
   if(drag.current||!event.deltaY)return;
   if(lastFit.current===null&&fitRef.current>0)lastFit.current=fitRef.current;
   event.preventDefault();
   const box=stage.getBoundingClientRect();
   const factor=wheelZoomFactor(event,box.height);
   // Measure the exact un-transformed center of the stage content box
   // (accounting for CSS border widths so border-box !== content-box doesn't shift).
   const centerX=box.left+stage.clientLeft+stage.clientWidth/2;
   const centerY=box.top+stage.clientTop+stage.clientHeight/2;
   const pointerX=event.clientX-centerX;
   const pointerY=event.clientY-centerY;
   paintGesture(zoomAt(current.current.zoom*factor,pointerX,pointerY));
   if(resizeTimer.current!==null){clearTimeout(resizeTimer.current);resizeTimer.current=null;}
   clearTimeout(wheelTimer.current);
   wheelTimer.current=setTimeout(()=>{
    wheelTimer.current=null;
    commitState(current.current);
    persist(current.current);
   },WHEEL_DEBOUNCE_MS);
  };
  stage.addEventListener('wheel',wheel,{passive:false});
  return()=>stage.removeEventListener('wheel',wheel);
 },[stage,enabled]);

 const completeDrag=(rawValue,start,alwaysPersist=false)=>{
  clearActiveDrag();
  const finalValue=reconcileForCurrentFit(rawValue);
  commitState(finalValue);
  if(alwaysPersist||start.pendingPersist||viewsDiffer(finalValue,start.value))persist(finalValue);
 };

 const move=event=>{
  const start=drag.current;
  if(!start||event.pointerId!==start.pointerId)return;
  if(event.buttons===0){
   completeDrag(current.current,start,false);
   return;
  }
  paintGesture({
   ...start.value,
   panX:clamp(start.value.panX+event.clientX-start.x,-PAN_LIMIT,PAN_LIMIT),
   panY:clamp(start.value.panY+event.clientY-start.y,-PAN_LIMIT,PAN_LIMIT),
  });
 };

 const finishDrag=event=>{
  const start=drag.current;
  if(!start||event.pointerId!==start.pointerId)return;
  const rawValue={
   ...start.value,
   panX:clamp(start.value.panX+event.clientX-start.x,-PAN_LIMIT,PAN_LIMIT),
   panY:clamp(start.value.panY+event.clientY-start.y,-PAN_LIMIT,PAN_LIMIT),
  };
  completeDrag(rawValue,start,true);
 };

 const cancel=event=>{
  const start=drag.current;
  if(!start||event.pointerId!==start.pointerId)return;
  clearActiveDrag();
  const reconciled=reconcileForCurrentFit(start.value);
  commitState(reconciled);
  if(start.pendingPersist||viewsDiffer(reconciled,start.value))persist(reconciled);
 };

 const events=enabled?{
  onPointerDown:event=>{
   if(event.button!==0||drag.current)return;
   if(lastFit.current===null&&fitRef.current>0)lastFit.current=fitRef.current;
   const pendingPersist=wheelTimer.current!==null||resizeTimer.current!==null;
   clearTimers();
   const stageEl=event.currentTarget||stageNodeRef.current;
   const dragState={
    pointerId:event.pointerId,
    x:event.clientX,
    y:event.clientY,
    value:current.current,
    pendingPersist,
    stageEl,
    cleanupWindow:null,
   };
   drag.current=dragState;
   stageEl?.setAttribute?.('data-dragging','true');
   let captured=false;
   try{
    if(typeof stageEl?.setPointerCapture==='function'){
     stageEl.setPointerCapture(event.pointerId);
     captured=true;
    }
   }catch{
    captured=false;
   }
   if(!captured&&typeof window!=='undefined'){
    const onWindowUp=e=>finishDrag(e);
    const onWindowCancel=e=>cancel(e);
    window.addEventListener('pointerup',onWindowUp);
    window.addEventListener('pointercancel',onWindowCancel);
    dragState.cleanupWindow=()=>{
     window.removeEventListener('pointerup',onWindowUp);
     window.removeEventListener('pointercancel',onWindowCancel);
    };
   }
  },
  onPointerMove:move,
  onPointerUp:finishDrag,
  onPointerCancel:cancel,
  onLostPointerCapture:cancel,
  onKeyDown:event=>{
   const moves={ArrowLeft:[-30,0],ArrowRight:[30,0],ArrowUp:[0,-30],ArrowDown:[0,30]};
   if(moves[event.key]){
    event.preventDefault();
    change({panX:clamp(current.current.panX+moves[event.key][0],-PAN_LIMIT,PAN_LIMIT),panY:clamp(current.current.panY+moves[event.key][1],-PAN_LIMIT,PAN_LIMIT)});
   }else if(['+','=','-','0'].includes(event.key)){
    event.preventDefault();
    if(event.key==='0')reset();
    else change(zoomAt(current.current.zoom*(event.key==='-'?1/1.2:1.2)));
   }
  }
 }:{};

 const stageRef=useCallback(node=>{
  stageNodeRef.current=node;
  setStage(node);
 },[]);
 const contentRef=useCallback(node=>{
  targetRef.current=node;
  if(node)node.style.transform=diagramTransform(current.current);
 },[]);

 return {
  value,
  size,
  fitScale:fit,
  error,
  maxZoom:effectiveMaxZoom,
  ref:stageRef,
  contentRef,
  zoomTextRef,
  events,
  fit:()=>reset(),
  reset,
  cancelGestures,
  zoom:factor=>change(zoomAt(current.current.zoom*factor)),
  zoomTo:targetZoom=>change(zoomAt(targetZoom)),
 };
}
