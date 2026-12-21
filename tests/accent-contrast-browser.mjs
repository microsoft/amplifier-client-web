// Headless Chromium verification of custom accent color WCAG 2.1 AA contrast
// across extreme accent choices in both light and dark modes, exercising the
// real Reference stylesheet, AppearanceSettings component, and accentStyleTokens.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import {chromium,expect} from '@playwright/test';
import {contrastRatio,parseCssColor,WCAG_AA_TEXT_RATIO} from '../src/accent-contrast.js';

const fixtureHtml=`<!doctype html>
<html>
<head>
 <meta charset="utf-8">
 <meta name="viewport" content="width=device-width,initial-scale=1">
 <title>Accent Contrast Fixture</title>
</head>
<body>
 <div id="fixture"></div>
 <script type="module" src="/accent-contrast-fixture.jsx"></script>
</body>
</html>`;

const sceneSource=`
import React,{useLayoutEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {AppearanceSettings} from '/src/appearance-settings.jsx';
import {SettingsLayoutContext} from '/src/settings-layout.jsx';
import {accentStyleTokens,readThemeSurfaces} from '/src/accent-contrast.js';
import '/src/base.css';
import '/src/reference.css';
import '/src/settings-experience.css';
import '/src/settings-mobile.css';

const params=new URL(location.href).searchParams;
const initialScheme=params.get('scheme')||'light';
const initialAccent=params.get('accent')||null;
const namespace='amplifier.appearance.v2:'+'a'.repeat(32);
const generation='accent-contrast-fixture';
const items=[
 {id:'builtin:default',source:'builtin',name:'Reference',css:'',fingerprint:'1'.repeat(64),available:true},
];

function Scene(){
 const rootRef=useRef(null);
 const [scheme,setScheme]=useState(initialScheme);
 const [accent,setAccent]=useState(initialAccent);
 const [revision,setRevision]=useState(1);
 const [surfaces,setSurfaces]=useState(null);

 useLayoutEffect(()=>{
  if(!rootRef.current)return;
  const next=readThemeSurfaces(rootRef.current,scheme);
  setSurfaces({mode:scheme,...next});
 },[scheme]);

 const activeSurfaces=surfaces?.mode===scheme?surfaces:undefined;
 const accentTokens=accent?accentStyleTokens(accent,scheme,activeSurfaces):{};
 const values={scheme,appearanceId:'reference',...(accent?{accent}:{})};
 const appearance={
  namespace,generation,activeScope:'shared',writeScope:'shared',
  effective:values,renderedPreferences:values,theme:items[0],
  shared:{revision,values},local:{revision:1,storageVersion:'v1',values},
 };
 const act=async(action,args={})=>{
  if(action==='theme.list')return {accepted:true,result:{items,errors:[]}};
  if(action==='theme.read')return {accepted:true,result:items[0]};
  return {accepted:true,result:{}};
 };
 const onPreferenceChange=async(field,value)=>{
  const nextRev=revision+1;
  if(field==='scheme')setScheme(value);
  if(field==='accent')setAccent(value);
  setRevision(nextRev);
  return {status:'stored',revision:nextRev};
 };
 const state={appearance,client:{id:'fixture',hostInstanceId:'accent-contrast-'+scheme}};

 return <div
  ref={rootRef}
  id="amp-one"
  className="a-chat-shell a-approachable-shell"
  style={{colorScheme:scheme,...accentTokens,padding:'24px',minHeight:'100vh',background:'var(--a-bg)',color:'var(--a-ink)'}}
  data-theme-scheme={scheme}
 >
  <section className="a-accent-probe-bar" style={{display:'flex',gap:'12px',alignItems:'center',padding:'12px 16px',marginBottom:'16px',background:'var(--a-surface)',border:'1px solid var(--a-line)',borderRadius:'12px'}}>
   <button type="button" className="a-primary" data-probe="primary-btn">Primary action</button>
   <button type="button" className="a-send" data-probe="send-btn" aria-label="Send">Send</button>
   <span className="a-attention-badge" data-probe="attention-badge">3</span>
   <a href="#probe" data-probe="accent-link" style={{color:'var(--a-accent)',fontWeight:600}}>Accent link</a>
   <span data-probe="tint-chip" style={{background:'var(--a-tint)',color:'var(--a-accent)',padding:'4px 10px',borderRadius:'999px',fontWeight:600}}>Tinted accent label</span>
   <span data-probe="soft-accent" style={{background:'var(--a-soft)',color:'var(--a-accent)',padding:'4px 10px',borderRadius:'8px',fontWeight:600}}>Soft surface accent</span>
  </section>
  <div className="a-settings-experience" style={{background:'var(--a-surface)',border:'1px solid var(--a-line)',borderRadius:'12px',padding:'16px'}}>
   <SettingsLayoutContext.Provider value={{active:true,compact:false}}>
    <AppearanceSettings state={state} appearance={appearance} act={act} themeSurfaces={activeSurfaces} onPreferenceChange={onPreferenceChange}/>
   </SettingsLayoutContext.Provider>
  </div>
 </div>;
}

createRoot(document.getElementById('fixture')).render(<Scene/>);
`;

const EXTREME_ACCENTS=[
 {name:'deep-navy',hex:'#0a1a40'},
 {name:'dark-forest',hex:'#0b3d0b'},
 {name:'bright-yellow',hex:'#ffe600'},
 {name:'pure-white',hex:'#ffffff'},
 {name:'pure-black',hex:'#000000'},
 {name:'mid-blue',hex:'#2563eb'},
 {name:'neon-green',hex:'#39ff14'},
];

const out=process.env.AMPLIFIER_TEST_ARTIFACTS||'/tmp/accent-contrast-browser';
const observations=[];
const screenshots=[];
const errors=[];

let vite,browser;
try{
 await mkdir(out,{recursive:true});
 vite=await createServer({
  configFile:false,
  root:fileURLToPath(new URL('../',import.meta.url)),
  server:{host:'127.0.0.1',port:0,hmr:false},
  optimizeDeps:{include:['react','react-dom/client','react/jsx-dev-runtime']},
  plugins:[{
   name:'accent-contrast-fixture',
   resolveId(id){if(id==='/accent-contrast-fixture.jsx')return id;},
   load(id){if(id==='/accent-contrast-fixture.jsx')return sceneSource;},
   configureServer(server){
    server.middlewares.use('/accent-contrast',async(_req,res)=>{
     res.setHeader('Content-Type','text/html');
     res.end(await server.transformIndexHtml('/accent-contrast',fixtureHtml));
    });
   },
  }],
 });
 await vite.listen();

 const launchOptions={
  headless:true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH}:{}),
  args:['--disable-dev-shm-usage',...(process.env.UNIFIED_BROWSER_SINGLE_PROCESS?['--no-zygote','--single-process','--disable-gpu']:[])],
 };
 browser=await chromium.launch(launchOptions);
 const browserVersion=browser.version();
 const origin=vite.resolvedUrls.local[0];

 async function measurePage(page){
  return page.evaluate(()=>{
   const root=document.getElementById('amp-one');
   const cs=getComputedStyle(root);
   const resolveVar=name=>{
    const el=document.createElement('span');
    el.style.cssText=`position:absolute;width:0;height:0;overflow:hidden;color:var(${name})`;
    root.appendChild(el);
    try{return getComputedStyle(el).color;}finally{el.remove();}
   };
   const styleOf=sel=>{
    const el=document.querySelector(sel);
    if(!el)return null;
    const s=getComputedStyle(el);
    return {color:s.color,backgroundColor:s.backgroundColor,text:el.textContent?.trim()||''};
   };
   const previewEl=document.querySelector('.a-appearance-accent-preview');
   return {
    scheme:root.getAttribute('data-theme-scheme'),
    tokens:{
     accent:cs.getPropertyValue('--a-accent').trim(),
     onAccent:cs.getPropertyValue('--a-on-accent').trim(),
     tint:cs.getPropertyValue('--a-tint').trim(),
     surface:resolveVar('--a-surface'),
     bg:resolveVar('--a-bg'),
     soft:resolveVar('--a-soft'),
    },
    probes:{
     primaryBtn:styleOf('[data-probe="primary-btn"]'),
     sendBtn:styleOf('[data-probe="send-btn"]'),
     attentionBadge:styleOf('[data-probe="attention-badge"]'),
     accentLink:styleOf('[data-probe="accent-link"]'),
     tintChip:styleOf('[data-probe="tint-chip"]'),
     softAccent:styleOf('[data-probe="soft-accent"]'),
     previewButton:styleOf('.a-appearance-accent-button'),
     previewText:styleOf('.a-appearance-accent-text'),
    },
    preview:previewEl?{
     adjusted:previewEl.getAttribute('data-accent-adjusted'),
     mode:previewEl.getAttribute('data-accent-mode'),
     meta:previewEl.querySelector('.a-appearance-accent-meta')?.textContent?.trim()||'',
    }:null,
   };
  });
 }

 function assertMeasuredContrast(label,m){
  const surface=parseCssColor(m.tokens.surface);
  const bg=parseCssColor(m.tokens.bg);
  const soft=parseCssColor(m.tokens.soft);
  assert.ok(surface&&bg&&soft,`${label}: missing parsed theme surfaces`);

  const ratios={};
  // Filled accent controls: foreground text vs filled background
  for(const key of ['primaryBtn','sendBtn','attentionBadge','previewButton']){
   const probe=m.probes[key];
   assert.ok(probe,`${label}: missing probe ${key}`);
   const ratio=contrastRatio(probe.color,probe.backgroundColor);
   ratios[key]=Number(ratio.toFixed(2));
   assert.ok(
    ratio>=WCAG_AA_TEXT_RATIO,
    `${label} ${key}: text ${probe.color} on ${probe.backgroundColor} = ${ratio.toFixed(2)}:1 < ${WCAG_AA_TEXT_RATIO}:1`,
   );
   // Also verify the filled button itself has strong contrast against the surrounding surface
   const btnSurfaceRatio=contrastRatio(probe.backgroundColor,surface);
   ratios[`${key}VsSurface`]=Number(btnSurfaceRatio.toFixed(2));
   assert.ok(
    btnSurfaceRatio>=WCAG_AA_TEXT_RATIO,
    `${label} ${key} vs surface: ${probe.backgroundColor} on ${m.tokens.surface} = ${btnSurfaceRatio.toFixed(2)}:1 < ${WCAG_AA_TEXT_RATIO}:1`,
   );
  }

  // Accent text on surface, bg, soft, and tint backgrounds
  const linkSurface=contrastRatio(m.probes.accentLink.color,surface);
  const linkBg=contrastRatio(m.probes.accentLink.color,bg);
  const tintText=contrastRatio(m.probes.tintChip.color,m.probes.tintChip.backgroundColor);
  const softText=contrastRatio(m.probes.softAccent.color,m.probes.softAccent.backgroundColor);
  const previewTextRatio=contrastRatio(m.probes.previewText.color,surface);

  ratios.accentLinkVsSurface=Number(linkSurface.toFixed(2));
  ratios.accentLinkVsBg=Number(linkBg.toFixed(2));
  ratios.tintChip=Number(tintText.toFixed(2));
  ratios.softAccent=Number(softText.toFixed(2));
  ratios.previewTextVsSurface=Number(previewTextRatio.toFixed(2));

  for(const [metric,value] of Object.entries(ratios)){
   assert.ok(value>=WCAG_AA_TEXT_RATIO,`${label} ${metric} = ${value}:1 < ${WCAG_AA_TEXT_RATIO}:1`);
  }
  return ratios;
 }

 // Matrix check: every extreme accent across both light and dark modes
 for(const scheme of ['light','dark']){
  const context=await browser.newContext({viewport:{width:1100,height:820},colorScheme:scheme});
  try{
   const page=await context.newPage();
   page.setDefaultTimeout(5000);
   page.on('pageerror',err=>errors.push(`${scheme}: ${err.message}`));
   await page.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());

   for(const {name,hex} of EXTREME_ACCENTS){
    await page.goto(`${origin}accent-contrast?scheme=${scheme}&accent=${encodeURIComponent(hex)}`);
    const picker=page.getByLabel('Accent color',{exact:true});
    await expect(picker).toBeVisible();
    await expect(page.locator('.a-appearance-accent-preview')).toBeVisible();
    await expect(page.locator('#amp-one')).toHaveAttribute('data-theme-scheme',scheme);

    const measured=await measurePage(page);
    const ratios=assertMeasuredContrast(`${scheme}/${name}(${hex})`,measured);
    observations.push({
     kind:'matrix',
     scheme,
     name,
     requested:hex,
     resolvedAccent:measured.tokens.accent,
     resolvedOnAccent:measured.tokens.onAccent,
     resolvedTint:measured.tokens.tint,
     preview:measured.preview,
     ratios,
    });

    // Capture screenshots for representative extreme scenarios
    if((scheme==='light'&&['bright-yellow','pure-white'].includes(name))||(scheme==='dark'&&['deep-navy','dark-forest'].includes(name))){
     const file=`accent-contrast-${scheme}-${name}.png`;
     await page.screenshot({path:`${out}/${file}`});
     screenshots.push(file);
    }
   }

   // Interactive journey: pick an extreme color via the real picker, toggle
   // Light <-> Dark mode via the Color mode radios, and verify live recomputation
   // plus reset via "Use appearance accent".
   if(scheme==='light'){
    await page.goto(`${origin}accent-contrast?scheme=light`);
    const picker=page.getByLabel('Accent color',{exact:true});
    await expect(picker).toBeVisible();
    await expect(page.locator('.a-appearance-accent-preview')).toHaveCount(0);

    // Pick bright yellow in light mode -> auto-darkened
    await picker.fill('#ffe600');
    await expect(page.locator('.a-appearance-accent-preview')).toHaveAttribute('data-accent-adjusted','true');
    const yellowLight=await measurePage(page);
    const yellowLightRatios=assertMeasuredContrast('interactive/yellow-light',yellowLight);
    assert.notEqual(yellowLight.tokens.accent,'#ffe600');

    // Toggle to Dark mode via radio -> bright yellow now passes as-is with black text
    await page.getByRole('radio',{name:'Dark',exact:true}).click();
    await expect(page.locator('#amp-one')).toHaveAttribute('data-theme-scheme','dark');
    await expect(page.locator('.a-appearance-accent-preview')).toHaveAttribute('data-accent-adjusted','false');
    const yellowDark=await measurePage(page);
    const yellowDarkRatios=assertMeasuredContrast('interactive/yellow-dark',yellowDark);
    assert.equal(yellowDark.tokens.accent,'#ffe600');
    assert.equal(yellowDark.tokens.onAccent,'#000000');

    // Pick deep navy in dark mode -> auto-lightened
    await picker.fill('#0a1a40');
    await expect(page.locator('.a-appearance-accent-preview')).toHaveAttribute('data-accent-adjusted','true');
    const navyDark=await measurePage(page);
    const navyDarkRatios=assertMeasuredContrast('interactive/navy-dark',navyDark);
    assert.notEqual(navyDark.tokens.accent,'#0a1a40');

    // Toggle back to Light mode -> deep navy passes verbatim with white text
    await page.getByRole('radio',{name:'Light',exact:true}).click();
    await expect(page.locator('#amp-one')).toHaveAttribute('data-theme-scheme','light');
    await expect(page.locator('.a-appearance-accent-preview')).toHaveAttribute('data-accent-adjusted','false');
    const navyLight=await measurePage(page);
    const navyLightRatios=assertMeasuredContrast('interactive/navy-light',navyLight);
    assert.equal(navyLight.tokens.accent,'#0a1a40');
    assert.equal(navyLight.tokens.onAccent,'#ffffff');

    // Reset via "Use appearance accent" clears custom preview and inline accent tokens
    await page.getByRole('button',{name:'Use appearance accent',exact:true}).click();
    await expect(page.locator('.a-appearance-accent-preview')).toHaveCount(0);
    const inlineAccent=await page.locator('#amp-one').evaluate(el=>el.style.getPropertyValue('--a-accent'));
    assert.equal(inlineAccent,'');

    observations.push({
     kind:'interactive-toggle',
     steps:[
      {step:'yellow-light',accent:yellowLight.tokens.accent,onAccent:yellowLight.tokens.onAccent,ratios:yellowLightRatios},
      {step:'yellow-dark',accent:yellowDark.tokens.accent,onAccent:yellowDark.tokens.onAccent,ratios:yellowDarkRatios},
      {step:'navy-dark',accent:navyDark.tokens.accent,onAccent:navyDark.tokens.onAccent,ratios:navyDarkRatios},
      {step:'navy-light',accent:navyLight.tokens.accent,onAccent:navyLight.tokens.onAccent,ratios:navyLightRatios},
      {step:'reset',inlineAccent},
     ],
    });
   }
  }finally{
   await context.close();
  }
 }

 assert.deepEqual(errors,[],'Expected zero uncaught page errors');
 const report={
  ok:true,
  browserVersion,
  launchOptions:{headless:launchOptions.headless,executablePath:launchOptions.executablePath||null,args:launchOptions.args},
  totalMatrixCases:EXTREME_ACCENTS.length*2,
  screenshots,
  observations,
 };
 await writeFile(`${out}/report.json`,JSON.stringify(report,null,2));
 console.log(JSON.stringify({ok:true,browserVersion,totalMatrixCases:report.totalMatrixCases,screenshots,errors:errors.length}));
}finally{
 if(browser)await browser.close();
 if(vite)await vite.close();
}
