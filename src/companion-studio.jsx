import React,{useEffect,useRef,useState} from 'react';
import relayClear from './assets/companion/relay-clear.webp';
import relayDark from './assets/companion/relay-dark.webp';
import accordClear from './assets/companion/accord-clear.webp';
import accordDark from './assets/companion/accord-dark.webp';
import d20Clear from './assets/companion/d20-clear.webp';
import d20Dark from './assets/companion/d20-dark.webp';
import crestClear from './assets/companion/crest-clear.webp';
import crestDark from './assets/companion/crest-dark.webp';
import meterClear from './assets/companion/meter-clear.webp';
import meterDark from './assets/companion/meter-dark.webp';
import clippyClear from './assets/companion/clippy-clear.webp';
import clippyDark from './assets/companion/clippy-dark.webp';

export const COMPANION_SHAPES=[
 {id:'relay',label:'Relay',detail:'Twin crystal rings',clear:relayClear,dark:relayDark},
 {id:'accord',label:'Accord',detail:'Balanced prism',clear:accordClear,dark:accordDark},
 {id:'d20',label:'D20',detail:'Faceted polyhedron',clear:d20Clear,dark:d20Dark},
 {id:'crest',label:'Crest',detail:'Sculpted wave',clear:crestClear,dark:crestDark},
 {id:'meter',label:'Meter',detail:'Luminous dial',clear:meterClear,dark:meterDark},
 {id:'clippy',label:'Clippy',detail:'Glass classic',clear:clippyClear,dark:clippyDark},
];

export const COMPANION_PALETTES=[
 {id:'blue',label:'Blue',hex:['#0a5cff','#32ade6'],rgb:[[10,92,255],[50,173,230]],dual:false},
 {id:'cyan',label:'Cyan',hex:['#32ade6','#30b0c7'],rgb:[[50,173,230],[48,176,199]],dual:false},
 {id:'amber',label:'Amber',hex:['#ff9500','#ffcc00'],rgb:[[255,149,0],[255,204,0]],dual:false},
 {id:'crimson',label:'Crimson',hex:['#ff3b30','#ff2d55'],rgb:[[255,59,48],[255,45,85]],dual:false},
 {id:'green',label:'Green',hex:['#34c759','#00c7be'],rgb:[[52,199,89],[0,199,190]],dual:false},
 {id:'purple',label:'Purple',hex:['#af52de','#5856d6'],rgb:[[175,82,222],[88,86,214]],dual:false},
 {id:'cyan-amber',label:'Cyan & amber',hex:['#32ade6','#ff9500'],rgb:[[50,173,230],[255,149,0]],dual:true},
 {id:'purple-blue',label:'Purple & blue',hex:['#af52de','#007aff'],rgb:[[175,82,222],[0,122,255]],dual:true},
];

const imageCache=new Map();
function loadCrystal(src){
 if(imageCache.has(src))return imageCache.get(src);
 const promise=new Promise((resolve,reject)=>{
  const img=new Image();
  img.onload=()=>resolve(img);
  img.onerror=reject;
  img.src=src;
 });
 imageCache.set(src,promise);
 return promise;
}

function rgbToHsv(r,g,b){
 r/=255;g/=255;b/=255;
 const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;
 let h=0;
 if(d!==0){
  if(max===r)h=((g-b)/d)%6;
  else if(max===g)h=(b-r)/d+2;
  else h=(r-g)/d+4;
  h/=6;
  if(h<0)h+=1;
 }
 return [h,max===0?0:d/max,max];
}

function hsvToRgb(h,s,v){
 const i=Math.floor(h*6),f=h*6-i,p=v*(1-s),q=v*(1-f*s),t=v*(1-(1-f)*s);
 const m=[[v,t,p],[q,v,p],[p,v,t],[p,q,v],[t,p,v],[v,p,q]][i%6];
 return [m[0]*255,m[1]*255,m[2]*255];
}

// Matches macOS AvatarAppearance.colored(_:palette:) so preview tiles stay faithful
// to the native crystal shader without extra IPC round-trips.
function paintCrystal(canvas,img,paletteId){
 const w=canvas.width,h=canvas.height,ctx=canvas.getContext('2d',{willReadFrequently:true});
 if(!ctx)return;
 ctx.clearRect(0,0,w,h);
 ctx.drawImage(img,0,0,w,h);
 const palette=COMPANION_PALETTES.find(p=>p.id===paletteId)||COMPANION_PALETTES[0];
 if(palette.id==='blue')return;
 const targetHues=palette.rgb.map(([r,g,b])=>rgbToHsv(r,g,b)[0]);
 try{
  const frame=ctx.getImageData(0,0,w,h),data=frame.data;
  for(let i=0;i<data.length;i+=4){
   if(data[i+3]<8)continue;
   const r=data[i],g=data[i+1],b=data[i+2];
   const [hueIn,s,v]=rgbToHsv(r,g,b);
   if(s<0.02)continue;
   const secondary=hueIn<0.18||hueIn>0.60;
   let target=targetHues[palette.dual&&secondary?1:0];
   if(!palette.dual)target=(target+(hueIn-0.6)*0.09+1)%1;
   const [tr,tg,tb]=hsvToRgb(target,s,v);
   const weight=Math.min(1,s/0.18);
   data[i]=r*(1-weight)+tr*weight;
   data[i+1]=g*(1-weight)+tg*weight;
   data[i+2]=b*(1-weight)+tb*weight;
  }
  ctx.putImageData(frame,0,0);
 }catch{/* Non-canvas test environments keep the untinted image */}
}

function CrystalCanvas({shape,finish,palette,size=72,className=''}){
 const ref=useRef(null);
 const item=COMPANION_SHAPES.find(s=>s.id===shape)||COMPANION_SHAPES[0];
 const src=finish==='dark'?item.dark:item.clear;
 useEffect(()=>{
  let cancelled=false;
  const canvas=ref.current;
  if(!canvas||typeof Image==='undefined')return;
  loadCrystal(src).then(img=>{if(!cancelled&&ref.current)paintCrystal(ref.current,img,palette)}).catch(()=>{});
  return()=>{cancelled=true};
 },[src,palette]);
 return <canvas ref={ref} width={160} height={160} className={className} style={{width:size,height:size}} aria-hidden="true"/>;
}

function Segmented({label,value,choices,disabled,onChange}){
 return <div className="a-companion-seg" role="radiogroup" aria-label={label}>
  {choices.map(([key,text])=><button key={key} type="button" role="radio" aria-checked={value===key} className={value===key?'is-active':''} disabled={disabled} onClick={()=>onChange(key)}>{text}</button>)}
 </div>;
}

function SettingRow({title,detail,indent=false,disabled=false,children}){
 return <div className={`a-native-setting-row${indent?' a-companion-indent':''}${disabled?' a-companion-disabled':''}`}>
  <div><strong>{title}</strong>{detail&&<p>{detail}</p>}</div>
  <div className="a-native-setting-controls">{children}</div>
 </div>;
}

export function CompanionStudio({native,showScope=true}){
 const s=native.state,p=s?.preferences;
 const [mood,setMood]=useState('idle');
 if(!p)return null;
 const hasAny=Object.keys(p).some(key=>key.startsWith('tempo'));
 if(!hasAny)return null;
 const busy=!!native.pending;
 const enabled=p.tempoEnabled!==false;
 const shape=typeof p.tempoShape==='string'?p.tempoShape:'relay';
 const palette=typeof p.tempoPalette==='string'?p.tempoPalette:'blue';
 const finish=p.tempoFinish==='dark'?'dark':'clear';
 const activePalette=COMPANION_PALETTES.find(item=>item.id===palette)||COMPANION_PALETTES[0];
 const hasLook=typeof p.tempoShape==='string'||typeof p.tempoPalette==='string'||typeof p.tempoFinish==='string';
 const hasNotices=typeof p.tempoNoticeVisibility==='string'||typeof p.tempoNoticeSize==='string'||typeof p.tempoOngoingWork==='boolean'||typeof p.tempoGroupByComputer==='boolean'||typeof p.tempoComputerHeadings==='boolean';
 const setPref=(key,value)=>native.perform('preference',{key,value});
 const shortcutHint=s.platform==='macos'?' Also toggleable from View or the Menu Bar (⌥⌘D).':'';

 return <div className="a-companion-studio" aria-label="Desktop Companion">
  {showScope&&<p className="a-native-setting-scope">On {s.deviceName}</p>}

  {typeof p.tempoEnabled==='boolean'&&<section className="a-companion-card">
   <SettingRow title="Show Desktop Companion" detail={`Keep a floating assistant on screen for quick messages and live work notices.${shortcutHint}`}>
    <input type="checkbox" aria-label="Show Desktop Companion" checked={enabled} disabled={busy} onChange={event=>setPref('tempoEnabled',event.target.checked)}/>
   </SettingRow>
  </section>}

  {hasLook&&<section className={`a-companion-card${enabled?'':' a-companion-dimmed'}`} aria-label="Avatar and look">
   <div className="a-companion-card-head">
    <h4>Avatar &amp; look</h4>
    <span>Changes appear immediately</span>
   </div>
   <div className="a-companion-hero" style={{'--a-companion-glow':activePalette.hex[0]}}>
    <div className={`a-companion-stage is-${mood}`}>
     <CrystalCanvas shape={shape} finish={finish} palette={palette} size={96} className="a-companion-hero-canvas"/>
     <div className="a-companion-status-pill">
      <span>{mood==='idle'?'Ready':mood==='working'?'2 working…':'Reply ready'}</span>
      {mood==='attention'&&<span className="a-companion-badge" aria-hidden="true">1</span>}
     </div>
    </div>
    <div className="a-companion-hero-controls">
     {typeof p.tempoFinish==='string'&&<div className="a-companion-control-row">
      <span className="a-companion-label">Glass finish</span>
      <Segmented label="Desktop Companion finish" value={finish} disabled={busy} choices={[['clear','Clear Glass'],['dark','Smoked Dark']]} onChange={value=>setPref('tempoFinish',value)}/>
     </div>}
     {typeof p.tempoPalette==='string'&&<div className="a-companion-swatches-wrap">
      <span className="a-companion-label">Color · <strong>{activePalette.label}</strong></span>
      <div className="a-companion-swatches" role="radiogroup" aria-label="Desktop Companion color">
       {COMPANION_PALETTES.map(item=><button key={item.id} type="button" role="radio" aria-checked={palette===item.id} aria-label={`${item.label} color`} title={item.label} disabled={busy} className={`a-companion-swatch${palette===item.id?' is-active':''}`} style={{background:`linear-gradient(135deg,${item.hex[0]},${item.hex[1]})`}} onClick={()=>setPref('tempoPalette',item.id)}/>)}
      </div>
     </div>}
     <div className="a-companion-control-row">
      <span className="a-companion-label">Preview state</span>
      <Segmented label="Preview state" value={mood} disabled={false} choices={[['idle','Idle'],['working','Working'],['attention','Needs you']]} onChange={setMood}/>
     </div>
    </div>
   </div>

   {typeof p.tempoShape==='string'&&<div className="a-companion-grid" role="radiogroup" aria-label="Desktop Companion shape">
    {COMPANION_SHAPES.map(item=><button key={item.id} type="button" role="radio" aria-checked={shape===item.id} aria-label={item.label} disabled={busy} className={`a-companion-tile${shape===item.id?' is-active':''}`} onClick={()=>setPref('tempoShape',item.id)}>
     <span className="a-companion-check" aria-hidden="true">✓</span>
     <CrystalCanvas shape={item.id} finish={finish} palette={palette} size={72}/>
     <strong>{item.label}</strong>
     <span>{item.detail}</span>
    </button>)}
   </div>}
  </section>}

  {hasNotices&&<section className={`a-companion-card${enabled?'':' a-companion-dimmed'}`} aria-label="Notices and activity">
   <div className="a-companion-card-head"><h4>Notices &amp; activity</h4></div>
   {typeof p.tempoNoticeVisibility==='string'&&<SettingRow title="Show notices" detail="Choose when reply and decision cards appear above the avatar.">
    <Segmented label="Show notices" value={p.tempoNoticeVisibility} disabled={busy} choices={[['visible','Visible'],['hover','On hover'],['hidden','Hidden']]} onChange={value=>setPref('tempoNoticeVisibility',value)}/>
   </SettingRow>}
   {typeof p.tempoNoticeSize==='string'&&<SettingRow title="Notice size" detail="Adjust card density on your desktop.">
    <Segmented label="Notice size" value={p.tempoNoticeSize} disabled={busy} choices={[['compact','Compact'],['comfortable','Comfortable'],['large','Large']]} onChange={value=>setPref('tempoNoticeSize',value)}/>
   </SettingRow>}
   {typeof p.tempoOngoingWork==='boolean'&&<SettingRow title="Show ongoing work" detail="See active tasks running above the avatar.">
    <input type="checkbox" aria-label="Show ongoing work" checked={p.tempoOngoingWork} disabled={busy} onChange={event=>setPref('tempoOngoingWork',event.target.checked)}/>
   </SettingRow>}
   {typeof p.tempoGroupByComputer==='boolean'&&<SettingRow title="Group notices by computer" detail="Keep notices organized per linked machine.">
    <input type="checkbox" aria-label="Group notices by computer" checked={p.tempoGroupByComputer} disabled={busy} onChange={event=>setPref('tempoGroupByComputer',event.target.checked)}/>
   </SettingRow>}
   {typeof p.tempoComputerHeadings==='boolean'&&<SettingRow title="Show computer names" detail="Display host headings above each group." indent={typeof p.tempoGroupByComputer==='boolean'} disabled={p.tempoGroupByComputer===false}>
    <input type="checkbox" aria-label="Show computer names" checked={p.tempoComputerHeadings} disabled={busy||p.tempoGroupByComputer===false} onChange={event=>setPref('tempoComputerHeadings',event.target.checked)}/>
   </SettingRow>}
  </section>}
 </div>;
}
