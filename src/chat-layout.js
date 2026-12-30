export const CHAT_LAYOUT_STORAGE='amplifier.chat.layout.v1';
export const DEFAULT_CHAT_LAYOUT=Object.freeze({widthMode:'fixed',width:960,percentage:100,navigation:'layout',canvas:'layout'});
const modes=['fixed','percentage','full'],starts=['layout','open','closed'];
export const validLayoutNumber=(value,min,max)=>typeof value==='number'&&Number.isInteger(value)&&value>=min&&value<=max;
export function layoutPreferences(value={}){
 return {
  widthMode:modes.includes(value?.widthMode)?value.widthMode:'fixed',
  width:validLayoutNumber(value?.width,480,2400)?value.width:DEFAULT_CHAT_LAYOUT.width,
  percentage:validLayoutNumber(value?.percentage,50,100)?value.percentage:100,
  navigation:starts.includes(value?.navigation)?value.navigation:'layout',
  canvas:starts.includes(value?.canvas)?value.canvas:'layout',
 };
}
export function chatColumnWidth(preference,panelWidth){
 const values=layoutPreferences(preference),padding=panelWidth<=520?14:24;
 const available=Math.max(0,panelWidth-padding*2);
 const requested=values.widthMode==='full'?available:values.widthMode==='percentage'?available*values.percentage/100:values.width;
 // A saved percentage never creates a half-phone-width reading sliver. This
 // responsive effective width does not rewrite the user's stored preference.
 return Math.round(Math.min(available,requested<480?available:requested));
}
export function createLayoutPreference({storage=()=>globalThis.localStorage,eventTarget=globalThis.window}={}){
 let snapshot;
 const listeners=new Set(),emit=()=>listeners.forEach(listener=>listener());
 const getSnapshot=()=>{
  if(!snapshot){
   try{
    const target=storage();if(!target)throw Error('Storage unavailable');
    const raw=target.getItem(CHAT_LAYOUT_STORAGE),saved=raw===null?{}:JSON.parse(raw);
    const value=layoutPreferences(saved);
    snapshot={value,error:raw!==null&&JSON.stringify(value)!==JSON.stringify(saved)?'Some saved chat layout choices were invalid. Defaults are shown; nothing was replaced.':''};
   }catch{snapshot={value:{...DEFAULT_CHAT_LAYOUT},error:'This browser could not read chat layout choices. Defaults are shown.'}}
  }
  return snapshot;
 };
 const changed=event=>{if(event.key===CHAT_LAYOUT_STORAGE||event.key===null){snapshot=undefined;emit()}};
 return {
  getSnapshot,
  subscribe(listener){if(!listeners.size)eventTarget?.addEventListener('storage',changed);listeners.add(listener);return()=>{listeners.delete(listener);if(!listeners.size)eventTarget?.removeEventListener('storage',changed)}},
  refresh(){snapshot=undefined;emit()},
  set(patch){
   const next={...getSnapshot().value,...patch};
   if(JSON.stringify(layoutPreferences(next))!==JSON.stringify(next))return false;
   let error='';
   try{
    const target=storage();if(!target)throw Error('Storage unavailable');
    const encoded=JSON.stringify(next);target.setItem(CHAT_LAYOUT_STORAGE,encoded);
    if(target.getItem(CHAT_LAYOUT_STORAGE)!==encoded)throw Error('Storage not confirmed');
   }catch{error='Chat layout choices apply in this tab only. This browser could not confirm saving them for next time.'}
   snapshot={value:next,error};emit();return true;
  },
 };
}