// Versioned presentation only. Native receivers authenticate the actual frame
// and document; page data never grants service, file or computer-control access.
export const nativeWindowEvent='amplifier-window-changed';
// Internal DOM invalidation only; no native message or setting value.
export const nativeSettingsEvent='amplifier-settings-presentation-changed';
export const nativeWindowInteractive='button,a,input,select,textarea,summary,iframe,label,[contenteditable]:not([contenteditable=false]),[draggable]:not([draggable=false]),[tabindex]:not([tabindex="-1"]),[data-action],[data-shell-command],[role=button],[role=link],[role=checkbox],[role=radio],[role=switch],[role=tab],[role=textbox],[role=combobox],[role=listbox],[role=option],[role=slider],[role=spinbutton],[role=treeitem],[role=separator],[role=menu],[role=menubar],[role=menuitem],[role=menuitemcheckbox],[role=menuitemradio],.a-work-menu-items,.a-destination-menu';

export function viewportRect(rect,width,height){
  return !!rect&&[width,height,rect.x,rect.y,rect.width,rect.height].every(Number.isFinite)&&
    width>0&&height>0&&rect.x>=0&&rect.y>=0&&rect.width>0&&rect.height>0&&
    rect.x+rect.width<=width&&rect.y+rect.height<=height;
}
const copyRect=rect=>({x:rect.x,y:rect.y,width:rect.width,height:rect.height});
function validNativeRect(rect){
  return !!rect&&[rect.x,rect.y,rect.width,rect.height].every(Number.isFinite)&&
    rect.x>=0&&rect.y>=0&&rect.width>0&&rect.height>0&&rect.y<=160&&rect.height<=160;
}

export function nativeWindowState(win){
  try{
    if(!win||win.top!==win)return null;
    const adapter=win.amplifierWindow;
    if(![1,2,3].includes(adapter?.version)||typeof adapter.getState!=='function'||typeof adapter.postMessage!=='function')return null;
    const state=adapter.getState();
    if(state?.version!==adapter.version||!Number.isSafeInteger(state.revision)||state.revision<0||
      state.origin!==win.location.origin||typeof state.visible!=='boolean'||
      !Number.isFinite(state.scale)||state.scale<=0||typeof state.computerName!=='string'||
      !state.computerName.trim()||state.computerName.length>160||/[\x00-\x1f\x7f]/.test(state.computerName))return null;
    if(state.version===3&&typeof state.localMaintenance!=='boolean')return null;
    if(state.visible&&!validNativeRect(state.rect))return null;
    if(!state.visible&&state.rect!==null)return null;
    return {version:state.version,revision:state.revision,origin:state.origin,visible:state.visible,
      rect:state.visible?copyRect(state.rect):null,scale:state.scale,computerName:state.computerName,
      geometryCurrent:!state.visible||viewportRect(state.rect,win.innerWidth,win.innerHeight),
      ...(state.version===3?{localMaintenance:state.localMaintenance}:{})};
  }catch{return null}
}

function send(win,state,message){
  const current=nativeWindowState(win);
  if(!current||current.version!==state.version||current.revision!==state.revision||current.origin!==state.origin)return false;
  try{win.amplifierWindow.postMessage({version:state.version,...message,revision:state.revision});return true}catch{return false}
}

const settingsGroups=new Set(['general','ai','computers','appearance','updates','privacy']);
function nativeSettingsPresentation(root,nodes){
  const win=root.ownerDocument.defaultView;
  const visible=nodes.filter(node=>node.isConnected&&!node.closest('[hidden],[inert],[aria-hidden="true"]')&&
    node.getClientRects().length&&win.getComputedStyle(node).visibility==='visible');
  if(visible.length!==1)return null;
  const group=visible[0].getAttribute('data-settings-group');
  return group===''?{group:null}:settingsGroups.has(group)?{group}:null;
}

export function openNativeComputers(win,button,event){
  const state=nativeWindowState(win);
  if(!state||!state.geometryCurrent||event?.isTrusted!==true||button?.ownerDocument?.defaultView!==win||!button.isConnected||button.closest('[inert]'))return false;
  const rect=button.getBoundingClientRect();
  if(!viewportRect(rect,win.innerWidth,win.innerHeight))return false;
  return send(win,state,{type:'computers',anchor:copyRect(rect)});
}

function intersection(a,b){
  const x=Math.max(a.x,b.x),y=Math.max(a.y,b.y);
  const right=Math.min(a.x+a.width,b.x+b.width),bottom=Math.min(a.y+a.height,b.y+b.height);
  return right>x&&bottom>y?{x,y,width:right-x,height:bottom-y}:null;
}

// On overflow give up dragging, never expose an unsafe interactive region.
export function windowDragRegions(area,blocked){
  if(!area||blocked.length>128)return [];
  let regions=[copyRect(area)];
  for(const obstacle of blocked){
    const next=[];
    for(const region of regions){
      const cut=intersection(region,obstacle);
      if(!cut){next.push(region);continue}
      if(cut.y>region.y)next.push({...region,height:cut.y-region.y});
      if(cut.y+cut.height<region.y+region.height)next.push({...region,y:cut.y+cut.height,height:region.y+region.height-cut.y-cut.height});
      if(cut.x>region.x)next.push({x:region.x,y:cut.y,width:cut.x-region.x,height:cut.height});
      if(cut.x+cut.width<region.x+region.width)next.push({x:cut.x+cut.width,y:cut.y,width:region.x+region.width-cut.x-cut.width,height:cut.height});
    }
    if(next.length>64)return [];
    regions=next;
  }
  return regions;
}

export function opaqueWindowColor(value){
  if(typeof value!=='string')return null;
  if(/^#[a-f\d]{6}$/i.test(value))return value.toUpperCase();
  const match=/^rgba?\(\s*(\d+(?:\.\d+)?)\s*[, ]\s*(\d+(?:\.\d+)?)\s*[, ]\s*(\d+(?:\.\d+)?)(?:\s*[,/]\s*1(?:\.0+)?)?\s*\)$/.exec(value);
  if(!match)return null;
  const channels=match.slice(1,4).map(Number);
  return channels.every(n=>n>=0&&n<=255)?'#'+channels.map(n=>Math.round(n).toString(16).padStart(2,'0')).join('').toUpperCase():null;
}

export function bindNativeWindowLayout(root){
  const win=root?.ownerDocument?.defaultView;
  if(!win)return()=>{};
  let frame=null,disposed=false,last=null,lastState=null,lastMessage=null,observedHeader=null,settingsNodes=[],settingsDirty=true;
  const viewport=()=>[win.innerWidth,win.innerHeight].every(n=>Number.isFinite(n)&&n>0)
    ?{width:win.innerWidth,height:win.innerHeight}:lastMessage?.viewport||{width:0,height:0};
  const publish=(state,message)=>{
    const signature=JSON.stringify([state.version,state.revision,message]);
    if(signature===last)return;
    if(send(win,state,message)){last=signature;lastState=state;lastMessage=message}
  };
  const clearDragRegions=(state=lastState)=>{
    const current=nativeWindowState(win);
    if(!state||!current||current.version!==state.version||current.revision!==state.revision||current.origin!==state.origin)return false;
    const message={...(lastMessage||{}),type:'layout',viewport:viewport(),dragRegions:[]};
    if(current.version>=2)message.settings=lastMessage?.settings??settings();
    else delete message.settings;
    publish(current,message);
    return true;
  };
  const schedule=()=>{
    if(disposed||frame!==null)return;
    if(!observedHeader&&!nativeWindowState(win))return;
    frame=win.requestAnimationFrame(update);
  };
  const resize=win.ResizeObserver?new win.ResizeObserver(schedule):null;
  const headerChanges=win.MutationObserver?new win.MutationObserver(schedule):null;
  const rootChanges=win.MutationObserver?new win.MutationObserver(schedule):null;
  const settingsChanges=win.MutationObserver?new win.MutationObserver(schedule):null;
  const settingsMounted=()=>{settingsDirty=true;if(nativeWindowState(win)?.version>=2)schedule()};
  function clearSettings(){settingsChanges?.disconnect();settingsNodes=[];settingsDirty=true}
  function settings(){
    if(settingsDirty){
      settingsDirty=false;settingsChanges?.disconnect();
      settingsNodes=Array.from(root.querySelectorAll?.('.a-settings-experience')||[]);
      // Watch only the mounted Settings node and its visibility ancestors. No
      // subtree/child-list/text observer sees the transcript or retained fields.
      const ancestors=new Set();
      for(const node of settingsNodes){
        let current=node;
        for(;current&&!ancestors.has(current);current=current.parentElement){
          ancestors.add(current);if(current===root)break;
        }
      }
      for(const node of ancestors)settingsChanges?.observe(node,{attributes:true,
        attributeFilter:['data-settings-group','class','style','hidden','inert','aria-hidden']});
    }
    return nativeSettingsPresentation(root,settingsNodes);
  }
  function update(){
    frame=null;if(disposed)return;
    const state=nativeWindowState(win);
    if(!state){last=null;lastState=null;lastMessage=null;resize?.disconnect();headerChanges?.disconnect();rootChanges?.disconnect();clearSettings();observedHeader?.removeEventListener?.('scroll',schedule,true);observedHeader=null;return}
    const header=root.querySelector?.('.a-work-header');
    if(!header){clearDragRegions(state);resize?.disconnect();headerChanges?.disconnect();observedHeader?.removeEventListener?.('scroll',schedule,true);observedHeader=null;last=null;return}
    if(header!==observedHeader){
      resize?.disconnect();headerChanges?.disconnect();observedHeader?.removeEventListener?.('scroll',schedule,true);observedHeader=header;
      header.addEventListener?.('scroll',schedule,true);
      resize?.observe(root);resize?.observe(header);
      rootChanges?.observe(root,{attributes:true});
      const theme=root.ownerDocument.querySelector?.('meta[name="theme-color"]');
      if(theme)rootChanges?.observe(theme,{attributes:true,attributeFilter:['content']});
      headerChanges?.observe(header,{subtree:true,childList:true,characterData:true,attributes:true,
        attributeFilter:['class','style','hidden','inert','disabled','aria-hidden','open']});
    }
    const controls=header.querySelectorAll(nativeWindowInteractive),blocked=[];
    let safe=state.geometryCurrent&&controls.length<=128&&!header.closest('[inert]');
    if(state.visible&&safe)for(const control of controls){
      if(!control.getClientRects().length||win.getComputedStyle(control).visibility==='hidden')continue;
      const rect=control.getBoundingClientRect();
      if([rect.x,rect.y,rect.width,rect.height].every(Number.isFinite))blocked.push(rect);
      else{safe=false;break}
    }
    const background=opaqueWindowColor(win.getComputedStyle(header).backgroundColor)||
      opaqueWindowColor(root.ownerDocument.querySelector?.('meta[name="theme-color"]')?.content);
    const message={type:'layout',viewport:viewport(),
      dragRegions:state.visible&&safe?windowDragRegions(state.rect,blocked):[],background,
      ...(state.version>=2?{settings:settings()}:{})};
    if(state.version===1)clearSettings();
    publish(state,message);
  }
  // Observe header/presentation changes, not the frequently changing transcript.
  win.addEventListener(nativeWindowEvent,schedule);win.addEventListener('resize',schedule);
  root.addEventListener?.(nativeSettingsEvent,settingsMounted);
  update();
  return()=>{
    clearDragRegions(lastState);
    disposed=true;if(frame!==null)win.cancelAnimationFrame(frame);
    resize?.disconnect();headerChanges?.disconnect();rootChanges?.disconnect();clearSettings();
    observedHeader?.removeEventListener?.('scroll',schedule,true);
    win.removeEventListener(nativeWindowEvent,schedule);win.removeEventListener('resize',schedule);
    root.removeEventListener?.(nativeSettingsEvent,settingsMounted);
  };
}
