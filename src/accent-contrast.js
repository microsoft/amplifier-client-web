const HEX_PATTERN=/^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const RGB_PATTERN=/^rgba?\(\s*([0-9.]+)\s*[,\s]\s*([0-9.]+)\s*[,\s]\s*([0-9.]+)(?:\s*[,/]\s*([0-9.]+%?))?\s*\)$/i;

const WHITE=[255,255,255];
const BLACK=[0,0,0];

// Reference theme surface anchors used when DOM surface colors are unavailable
// (SSR, headless tests, or pre-paint evaluation).
export const REFERENCE_SURFACES=Object.freeze({
 light:Object.freeze({surface:'#ffffff',bg:'#f2f4f4',soft:'#e9edee'}),
 dark:Object.freeze({surface:'#202629',bg:'#151a1d',soft:'#292f33'}),
});

export const WCAG_AA_TEXT_RATIO=4.5;
export const WCAG_AA_UI_RATIO=3.0;
const SEARCH_MARGIN_RATIO=4.58;
// WCAG luminance crossover where white and black have equal contrast (~0.1791).
const SURFACE_POLARITY_LUMINANCE=Math.sqrt(1.05*0.05)-0.05;

export function parseCssColor(value){
 if(Array.isArray(value)&&value.length>=3&&value.every(n=>typeof n==='number'&&Number.isFinite(n))){
  return value.slice(0,3).map(n=>Math.max(0,Math.min(255,Math.round(n))));
 }
 if(typeof value!=='string')return null;
 const trimmed=value.trim();
 const hexMatch=HEX_PATTERN.exec(trimmed);
 if(hexMatch){
  const digits=hexMatch[1];
  if(digits.length===3){
   return [
    parseInt(digits[0]+digits[0],16),
    parseInt(digits[1]+digits[1],16),
    parseInt(digits[2]+digits[2],16),
   ];
  }
  return [
   parseInt(digits.slice(0,2),16),
   parseInt(digits.slice(2,4),16),
   parseInt(digits.slice(4,6),16),
  ];
 }
 const rgbMatch=RGB_PATTERN.exec(trimmed);
 if(rgbMatch){
  if(rgbMatch[4]!==undefined){
   const rawAlpha=rgbMatch[4].endsWith('%')?parseFloat(rgbMatch[4])/100:parseFloat(rgbMatch[4]);
   if(!Number.isFinite(rawAlpha)||rawAlpha<0.99)return null;
  }
  return [1,2,3].map(i=>Math.max(0,Math.min(255,Math.round(parseFloat(rgbMatch[i])))));
 }
 return null;
}

export function rgbToHex([r,g,b]){
 return '#'+[r,g,b].map(v=>Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,'0')).join('');
}

function srgbChannelToLinear(channel){
 const s=channel/255;
 return s<=0.04045?s/12.92:Math.pow((s+0.055)/1.055,2.4);
}

function linearToSrgbChannel(value){
 const c=Math.max(0,Math.min(1,value));
 const s=c<=0.0031308?c*12.92:1.055*Math.pow(c,1/2.4)-0.055;
 return Math.max(0,Math.min(255,Math.round(s*255)));
}

export function relativeLuminance(color){
 const rgb=parseCssColor(color);
 if(!rgb)return null;
 return 0.2126*srgbChannelToLinear(rgb[0])+0.7152*srgbChannelToLinear(rgb[1])+0.0722*srgbChannelToLinear(rgb[2]);
}

export function contrastRatio(foreground,background){
 const l1=relativeLuminance(foreground),l2=relativeLuminance(background);
 if(l1===null||l2===null)return null;
 const lighter=Math.max(l1,l2),darker=Math.min(l1,l2);
 return (lighter+0.05)/(darker+0.05);
}

export function bestOnAccentColor(background){
 const rgb=parseCssColor(background);
 if(!rgb)return {color:'#ffffff',rgb:WHITE,ratio:1};
 const whiteRatio=contrastRatio(WHITE,rgb);
 const blackRatio=contrastRatio(BLACK,rgb);
 return whiteRatio>=blackRatio
  ?{color:'#ffffff',rgb:WHITE,ratio:whiteRatio}
  :{color:'#000000',rgb:BLACK,ratio:blackRatio};
}

// Perceptually uniform OKLab / OKLCH transforms (Bjorn Ottosson) so lightness
// adjustments preserve the chosen hue without Muddy/shifted primaries.
function srgbToOklch([r,g,b]){
 const lr=srgbChannelToLinear(r),lg=srgbChannelToLinear(g),lb=srgbChannelToLinear(b);
 const l=Math.cbrt(0.4122214708*lr+0.5363325363*lg+0.0514459929*lb);
 const m=Math.cbrt(0.2119034982*lr+0.6806995451*lg+0.1073969566*lb);
 const s=Math.cbrt(0.0883024619*lr+0.2817188376*lg+0.6299787005*lb);
 const L=0.2104542553*l+0.7936177850*m-0.0040720468*s;
 const a=1.9779984951*l-2.4285922050*m+0.4505937099*s;
 const b2=0.0259040371*l+0.7827717662*m-0.8086757660*s;
 const C=Math.hypot(a,b2);
 let h=Math.atan2(b2,a)*(180/Math.PI);
 if(h<0)h+=360;
 return [L,C,h];
}

function oklchToLinearRgb([L,C,h]){
 const rad=h*(Math.PI/180);
 const a=C*Math.cos(rad),b=C*Math.sin(rad);
 const l_=L+0.3963377774*a+0.2158037573*b;
 const m_=L-0.1055613458*a-0.0638541728*b;
 const s_=L-0.0894841775*a-1.2914855480*b;
 const l=l_*l_*l_,m=m_*m_*m_,s=s_*s_*s_;
 return [
  +4.0767416621*l-3.3077115913*m+0.2309699292*s,
  -1.2684380046*l+2.6097574011*m-0.3413193965*s,
  -0.0041960863*l-0.7034186147*m+1.7076147010*s,
 ];
}

function inSrgbGamut([r,g,b]){
 return r>=-1e-5&&r<=1+1e-5&&g>=-1e-5&&g<=1+1e-5&&b>=-1e-5&&b<=1+1e-5;
}

function oklchToSrgbGamut([L,targetC,h]){
 if(targetC<1e-4){
  const v=linearToSrgbChannel(Math.max(0,Math.min(1,L*L*L)));
  return [v,v,v];
 }
 const direct=oklchToLinearRgb([L,targetC,h]);
 if(inSrgbGamut(direct))return direct.map(linearToSrgbChannel);
 let lo=0,hi=targetC;
 for(let i=0;i<22;i++){
  const mid=(lo+hi)/2;
  if(inSrgbGamut(oklchToLinearRgb([L,mid,h])))lo=mid;
  else hi=mid;
 }
 return oklchToLinearRgb([L,lo,h]).map(linearToSrgbChannel);
}

function mixRgb(a,b,weight){
 return [0,1,2].map(i=>Math.round(a[i]*(1-weight)+b[i]*weight));
}

function resolveSurfacePalette(mode,surfaces){
 const fallback=mode==='dark'?REFERENCE_SURFACES.dark:REFERENCE_SURFACES.light;
 const surfaceRgb=parseCssColor(surfaces?.surface)||parseCssColor(fallback.surface);
 const bgRgb=parseCssColor(surfaces?.bg)||parseCssColor(fallback.bg);
 const softRgb=parseCssColor(surfaces?.soft)||parseCssColor(fallback.soft);
 return {
  surface:surfaceRgb,
  bg:bgRgb,
  soft:softRgb,
  list:[surfaceRgb,bgRgb,softRgb],
 };
}

function isDarkSurface(surfaceRgb){
 const lum=relativeLuminance(surfaceRgb);
 return lum!==null&&lum<SURFACE_POLARITY_LUMINANCE;
}

function deriveTintRgb(accentRgb,baseSurfaceRgb){
 return mixRgb(baseSurfaceRgb,accentRgb,isDarkSurface(baseSurfaceRgb)?0.16:0.10);
}

export function evaluateAccentForMode(accentHex,mode='light',surfaces){
 const normalizedMode=mode==='dark'?'dark':'light';
 const rgb=parseCssColor(accentHex);
 if(!rgb)return null;
 const palette=resolveSurfacePalette(normalizedMode,surfaces);
 const tintRgb=deriveTintRgb(rgb,palette.surface);
 const surfaceContrast=Math.min(...palette.list.map(bg=>contrastRatio(rgb,bg)));
 const tintContrast=contrastRatio(rgb,tintRgb);
 const minSurfaceContrast=Math.min(surfaceContrast,tintContrast);
 const onAccent=bestOnAccentColor(rgb);
 return {
  mode:normalizedMode,
  accent:rgbToHex(rgb),
  onAccent:onAccent.color,
  tint:rgbToHex(tintRgb),
  surfaceContrast,
  tintContrast,
  minSurfaceContrast,
  onAccentContrast:onAccent.ratio,
  meetsTextAA:minSurfaceContrast>=WCAG_AA_TEXT_RATIO&&onAccent.ratio>=WCAG_AA_TEXT_RATIO,
  meetsUiAA:minSurfaceContrast>=WCAG_AA_UI_RATIO&&onAccent.ratio>=WCAG_AA_TEXT_RATIO,
 };
}

/**
 * Derive a WCAG 2.1 AA-compliant accent token bundle for a custom accent hex
 * in the active theme mode (light or dark).
 *
 * Keeps the user's chosen color verbatim when it already satisfies >= 4.5:1
 * contrast against surfaces, tint backgrounds, and its auto-selected
 * `--a-on-accent` foreground. When adjustment is required, searches both
 * lightness directions in OKLCH while preserving hue and selects the AA-passing
 * candidate nearest the original lightness (keying tie-breaks and tint weight
 * on sampled surface luminance rather than mode alone).
 */
export function deriveAccessibleAccent(accentHex,mode='light',surfaces){
 const normalizedMode=mode==='dark'?'dark':'light';
 const origRgb=parseCssColor(accentHex);
 if(!origRgb)return null;
 const rawHex=rgbToHex(origRgb);
 const palette=resolveSurfacePalette(normalizedMode,surfaces);
 const rawEvaluation=evaluateAccentForMode(rawHex,normalizedMode,surfaces);

 if(rawEvaluation.meetsTextAA){
  return {
   ...rawEvaluation,
   requested:rawHex,
   adjusted:false,
   rawSurfaceContrast:rawEvaluation.minSurfaceContrast,
   rawOnAccentContrast:rawEvaluation.onAccentContrast,
  };
 }

 const [L,C,h]=srgbToOklch(origRgb);
 const darkSurface=isDarkSurface(palette.surface);
 // Preserve chroma when darkening; when lifting very dark saturated accents
 // (e.g. deep navy #0a1a40), modestly boost chroma so the lifted hue stays vivid.
 const baseC=C<0.005?0:C;
 const liftC=C<0.005?0:Math.max(C,Math.min(0.18,C*1.15));

 const checkCandidate=rgb=>{
  const tintRgb=deriveTintRgb(rgb,palette.surface);
  const surfaceContrast=Math.min(...palette.list.map(bg=>contrastRatio(rgb,bg)));
  const tintContrast=contrastRatio(rgb,tintRgb);
  const minSurfaceContrast=Math.min(surfaceContrast,tintContrast);
  const onAccent=bestOnAccentColor(rgb);
  return {
   rgb,
   tintRgb,
   surfaceContrast,
   tintContrast,
   minSurfaceContrast,
   onAccent,
  };
 };

 // Binary-search OKLCH lightness closest to original L that meets WCAG AA (4.5:1)
 // for both accent-on-surface/tint and on-accent text on accent fill.
 const searchDirection=(loStart,hiStart,preferHigh,chroma,targetRatio)=>{
  let lo=loStart,hi=hiStart,found=null;
  for(let i=0;i<28;i++){
   const mid=(lo+hi)/2;
   const candidate=checkCandidate(oklchToSrgbGamut([mid,chroma,h]));
   if(candidate.minSurfaceContrast>=targetRatio&&candidate.onAccent.ratio>=targetRatio){
    found={...candidate,L:mid};
    if(preferHigh)lo=mid;
    else hi=mid;
   }else{
    if(preferHigh)hi=mid;
    else lo=mid;
   }
  }
  return found;
 };

 const pickClosestPassing=targetRatio=>{
  const darker=searchDirection(0,L,true,baseC,targetRatio);
  const lighter=searchDirection(L,1,false,liftC,targetRatio);
  if(darker&&lighter){
   const darkDist=L-darker.L;
   const lightDist=lighter.L-L;
   if(Math.abs(darkDist-lightDist)<1e-4)return darkSurface?lighter:darker;
   return darkDist<lightDist?darker:lighter;
  }
  return darker||lighter;
 };

 let best=pickClosestPassing(SEARCH_MARGIN_RATIO)||pickClosestPassing(WCAG_AA_TEXT_RATIO);

 if(!best){
  const blackCandidate=checkCandidate(BLACK);
  const whiteCandidate=checkCandidate(WHITE);
  if(blackCandidate.minSurfaceContrast===whiteCandidate.minSurfaceContrast){
   best=darkSurface?whiteCandidate:blackCandidate;
  }else{
   best=blackCandidate.minSurfaceContrast>whiteCandidate.minSurfaceContrast?blackCandidate:whiteCandidate;
  }
 }

 const bestHex=rgbToHex(best.rgb);
 return {
  mode:normalizedMode,
  requested:rawHex,
  accent:bestHex,
  onAccent:best.onAccent.color,
  tint:rgbToHex(best.tintRgb),
  adjusted:bestHex!==rawHex,
  surfaceContrast:best.surfaceContrast,
  tintContrast:best.tintContrast,
  minSurfaceContrast:best.minSurfaceContrast,
  onAccentContrast:best.onAccent.ratio,
  rawSurfaceContrast:rawEvaluation.minSurfaceContrast,
  rawOnAccentContrast:rawEvaluation.onAccentContrast,
  meetsTextAA:best.minSurfaceContrast>=WCAG_AA_TEXT_RATIO&&best.onAccent.ratio>=WCAG_AA_TEXT_RATIO,
  meetsUiAA:best.minSurfaceContrast>=WCAG_AA_UI_RATIO&&best.onAccent.ratio>=WCAG_AA_TEXT_RATIO,
 };
}

/**
 * Produce the inline CSS custom property map for `#amp-one` when a custom
 * accent override is active. Returns `{}` when no valid override is set so the
 * selected appearance's own tokens remain untouched.
 */
export function accentStyleTokens(accentHex,mode='light',surfaces){
 const derived=deriveAccessibleAccent(accentHex,mode,surfaces);
 if(!derived)return {};
 return {
  '--a-accent':derived.accent,
  '--a-on-accent':derived.onAccent,
  '--a-tint':derived.tint,
 };
}

export function formatContrastRatio(ratio){
 if(typeof ratio!=='number'||!Number.isFinite(ratio))return '';
 return `${ratio.toFixed(1)}:1`;
}

function resolveTokenColor(root,varName){
 const direct=parseCssColor(getComputedStyle(root).getPropertyValue(varName).trim());
 if(direct)return direct;
 // Custom properties defined with `light-dark(...)` return the raw expression
 // from `getPropertyValue`; resolve via a transient probe element's computed color.
 const doc=root.ownerDocument;
 if(!doc?.createElement)return null;
 const probe=doc.createElement('span');
 // Read the authored token color rather than forced-colors text substitution.
 probe.style.cssText=`position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;forced-color-adjust:none !important;color:var(${varName})`;
 root.appendChild(probe);
 try{
  return parseCssColor(getComputedStyle(probe).color);
 }finally{
  probe.remove();
 }
}

/**
 * Sample the active theme's base surface colors (`--a-surface`, `--a-bg`,
 * `--a-soft`) from a mounted `#amp-one` root element. Resolves `light-dark()`
 * tokens via computed color and falls back cleanly to Reference defaults when
 * running outside a browser or before styles compute.
 */
export function readThemeSurfaces(root,mode='light'){
 const fallback=mode==='dark'?REFERENCE_SURFACES.dark:REFERENCE_SURFACES.light;
 if(!root||typeof getComputedStyle!=='function')return fallback;
 try{
  const surface=resolveTokenColor(root,'--a-surface');
  const bg=resolveTokenColor(root,'--a-bg');
  const soft=resolveTokenColor(root,'--a-soft');
  return {
   surface:surface?rgbToHex(surface):fallback.surface,
   bg:bg?rgbToHex(bg):fallback.bg,
   soft:soft?rgbToHex(soft):fallback.soft,
  };
 }catch{
  return fallback;
 }
}
