import {useCallback,useEffect,useRef,useState} from 'react';

const MIN_ZOOM=0.2;
const BASE_MAX_ZOOM=4;
const TARGET_NATURAL_MAX_SCALE=2;
const MAX_ZOOM_CEILING=64;
const PAN_LIMIT=10000;
const WHEEL_DEBOUNCE_MS=180;
const STAGE_PADDING=8;

const clamp=(value,low,high)=>Math.max(low,Math.min(high,value));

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
export function useDiagramNavigation(view,save,enabled,{natural=null,maxZoom=null}={}){
 const [stage,setStage]=useState(null);
 const [size,setSize]=useState({width:0,height:0});
 const fit=computeFitScale(natural,size);
 const resolvedMaxZoom=maxZoom!=null?maxZoom:fit?computeMaxZoom(fit):null;
 const effectiveMaxZoom=resolvedMaxZoom==null?MAX_ZOOM_CEILING:Math.max(BASE_MAX_ZOOM,Number.isFinite(resolvedMaxZoom)&&resolvedMaxZoom>0?resolvedMaxZoom:BASE_MAX_ZOOM);
 const maxZoomRef=useRef(effectiveMaxZoom);
 maxZoomRef.current=effectiveMaxZoom;

 const [value,setValue]=useState(()=>normalizeDiagramView(view,effectiveMaxZoom));
 const [error,setError]=useState('');

 const targetRef=useRef(null);
 const zoomTextRef=useRef(null);
 const current=useRef(value);
 const drag=useRef(null);
 const wheelTimer=useRef(null);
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

 // Keep local value synchronized with external view prop updates (e.g. initial load
 // or host-restored state), without overwriting in-progress gestures or saves.
 // Deliberately does NOT depend on effectiveMaxZoom so stage resizes reconcile
 // through the dedicated fitScale effect below instead of reverting to stale props.
 useEffect(()=>{
  if(!drag.current&&!wheelTimer.current&&!saving.current){
   const next=normalizeDiagramView(view,maxZoomRef.current);
   current.current=next;
   applyDom(next);
   setValue(next);
  }
 },[view.zoom,view.panX,view.panY]);

 // Reconcile zoom & pan when fitScale changes (initial measurement or container resize).
 // Keeps DOM transform, React state, and persisted host view synchronized, and leaves
 // pan completely untouched when a non-limiting-axis resize does not change fitScale.
 useEffect(()=>{
  if(!enabled)return;
  if(!(fit>0)){
   lastFit.current=null;
   return;
  }
  const prevFit=lastFit.current;
  lastFit.current=fit;
  if(drag.current)return;
  const before=current.current;
  const next=prevFit===null
   ?normalizeDiagramView(before,effectiveMaxZoom)
   :reconcileViewForFitChange(before,prevFit,fit,effectiveMaxZoom);
  const changed=
   Math.abs(next.zoom-before.zoom)>1e-9||
   Math.abs(next.panX-before.panX)>1e-9||
   Math.abs(next.panY-before.panY)>1e-9;
  if(!changed)return;
  commitState(next);
  if(!wheelTimer.current)persist(next);
 },[fit,effectiveMaxZoom,enabled]);

 // On unmount, cancel pending animation frames and flush any debounced wheel save
 // so the user's latest zoom/pan state is never silently lost on pane transitions.
 useEffect(()=>{
  alive.current=true;
  return()=>{
   alive.current=false;
   if(frame.current!==null){
    cancelAnimationFrame(frame.current);
    frame.current=null;
   }
   if(wheelTimer.current!==null){
    clearTimeout(wheelTimer.current);
    wheelTimer.current=null;
    try{Promise.resolve(saveRef.current(current.current)).catch(()=>{})}catch{}
   }
  };
 },[]);

 // Pure ResizeObserver measurement — updates stage dimensions only; all view
 // reconciliation runs in the fitScale effect above with clean state ownership.
 useEffect(()=>{
  if(!stage||!enabled)return;
  const measure=()=>{
   const nextSize={width:Math.max(1,stage.clientWidth-STAGE_PADDING),height:Math.max(1,stage.clientHeight-STAGE_PADDING)};
   setSize(prev=>prev.width===nextSize.width&&prev.height===nextSize.height?prev:nextSize);
  };
  measure();
  const observer=new ResizeObserver(measure);
  observer.observe(stage);
  return()=>observer.disconnect();
 },[stage,enabled]);

 const change=patch=>{
  if(wheelTimer.current!==null){clearTimeout(wheelTimer.current);wheelTimer.current=null}
  const next=normalizeDiagramView({...current.current,...patch},maxZoomRef.current);
  commitState(next);
  persist(next);
 };

 const zoomAt=(targetZoom,x=0,y=0)=>zoomTowardPoint(current.current,targetZoom,x,y,maxZoomRef.current);

 useEffect(()=>{
  if(!stage||!enabled)return;
  const wheel=event=>{
   if(drag.current||!event.deltaY)return;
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

 const move=event=>{
  const start=drag.current;
  if(!start||event.pointerId!==start.pointerId)return;
  paintGesture({
   ...start.value,
   panX:clamp(start.value.panX+event.clientX-start.x,-PAN_LIMIT,PAN_LIMIT),
   panY:clamp(start.value.panY+event.clientY-start.y,-PAN_LIMIT,PAN_LIMIT),
  });
 };

 const finishDrag=event=>{
  const start=drag.current;
  if(!start||event.pointerId!==start.pointerId)return;
  const finalValue={
   ...start.value,
   panX:clamp(start.value.panX+event.clientX-start.x,-PAN_LIMIT,PAN_LIMIT),
   panY:clamp(start.value.panY+event.clientY-start.y,-PAN_LIMIT,PAN_LIMIT),
  };
  drag.current=null;
  if(stage)stage.removeAttribute('data-dragging');
  try{event.currentTarget.releasePointerCapture(event.pointerId)}catch{}
  commitState(finalValue);
  persist(finalValue);
 };

 const cancel=event=>{
  const start=drag.current;
  if(!start||event.pointerId!==start.pointerId)return;
  drag.current=null;
  if(stage)stage.removeAttribute('data-dragging');
  commitState(start.value);
  if(start.pendingWheel)persist(start.value);
 };

 const events=enabled?{
  onPointerDown:event=>{
   if(event.button!==0||drag.current)return;
   const pendingWheel=wheelTimer.current!==null;
   if(pendingWheel){clearTimeout(wheelTimer.current);wheelTimer.current=null}
   drag.current={pointerId:event.pointerId,x:event.clientX,y:event.clientY,value:current.current,pendingWheel};
   if(stage)stage.setAttribute('data-dragging','true');
   try{event.currentTarget.setPointerCapture?.(event.pointerId)}catch{}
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
    change(event.key==='0'?{zoom:1,panX:0,panY:0}:zoomAt(current.current.zoom*(event.key==='-'?1/1.2:1.2)));
   }
  }
 }:{};

 const stageRef=useCallback(node=>setStage(node),[]);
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
  fit:()=>change({zoom:1,panX:0,panY:0}),
  zoom:factor=>change(zoomAt(current.current.zoom*factor)),
  zoomTo:targetZoom=>change(zoomAt(targetZoom)),
 };
}
