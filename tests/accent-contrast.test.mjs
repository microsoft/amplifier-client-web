import assert from 'node:assert/strict';
import test from 'node:test';
import {
 REFERENCE_SURFACES,
 WCAG_AA_TEXT_RATIO,
 accentStyleTokens,
 bestOnAccentColor,
 contrastRatio,
 deriveAccessibleAccent,
 evaluateAccentForMode,
 formatContrastRatio,
 parseCssColor,
 readThemeSurfaces,
 relativeLuminance,
 rgbToHex,
} from '../src/accent-contrast.js';

const EXTREME_SAMPLES=[
 ['deep navy','#0a1a40'],
 ['dark forest','#0b3d0b'],
 ['bright yellow','#ffe600'],
 ['pure white','#ffffff'],
 ['pure black','#000000'],
 ['mid blue','#2563eb'],
 ['indigo','#5140ef'],
 ['teal','#0f766e'],
 ['crimson','#b91c1c'],
 ['neon green','#39ff14'],
 ['neon magenta','#ff00ff'],
 ['neon cyan','#00ffff'],
 ['mid gray','#808080'],
 ['orange','#f97316'],
 ['coral','#ff6b6b'],
 ['amber','#f59e0b'],
 ['violet','#7c3aed'],
];

test('parseCssColor and relativeLuminance compute WCAG 2.1 canonical reference values',()=>{
 assert.deepEqual(parseCssColor('#fff'),[255,255,255]);
 assert.deepEqual(parseCssColor('#0a1a40'),[10,26,64]);
 assert.deepEqual(parseCssColor('rgb(32, 38, 41)'),[32,38,41]);
 assert.deepEqual(parseCssColor('rgba(255, 255, 255, 1)'),[255,255,255]);
 assert.equal(parseCssColor('rgba(255, 255, 255, 0.5)'),null);
 assert.equal(parseCssColor('not-a-color'),null);
 assert.equal(rgbToHex([10,26,64]),'#0a1a40');

 assert.equal(relativeLuminance('#000000'),0);
 assert.equal(relativeLuminance('#ffffff'),1);
 assert.equal(Number(contrastRatio('#ffffff','#000000').toFixed(2)),21);
 assert.equal(Number(contrastRatio('#000000','#000000').toFixed(2)),1);
});

test('bestOnAccentColor selects white on dark accents and black on light accents',()=>{
 const onNavy=bestOnAccentColor('#0a1a40');
 assert.equal(onNavy.color,'#ffffff');
 assert.ok(onNavy.ratio>=15,`expected >=15:1 on navy, got ${onNavy.ratio}`);

 const onYellow=bestOnAccentColor('#ffe600');
 assert.equal(onYellow.color,'#000000');
 assert.ok(onYellow.ratio>=15,`expected >=15:1 on yellow, got ${onYellow.ratio}`);

 const onWhite=bestOnAccentColor('#ffffff');
 assert.equal(onWhite.color,'#000000');
 assert.equal(Number(onWhite.ratio.toFixed(2)),21);
});

test('deriveAccessibleAccent guarantees WCAG AA (>= 4.5:1) across extreme colors in both light and dark modes',()=>{
 for(const [label,hex] of EXTREME_SAMPLES){
  for(const mode of ['light','dark']){
   const derived=deriveAccessibleAccent(hex,mode);
   assert.ok(derived,`expected derivation for ${label} (${hex}) in ${mode}`);
   assert.equal(derived.requested,hex);
   assert.equal(derived.mode,mode);
   assert.equal(derived.meetsTextAA,true,`${label} (${hex}) in ${mode} failed AA`);
   assert.ok(
    derived.minSurfaceContrast>=WCAG_AA_TEXT_RATIO,
    `${label} (${hex}) in ${mode}: surface contrast ${derived.minSurfaceContrast} < 4.5`,
   );
   assert.ok(
    derived.onAccentContrast>=WCAG_AA_TEXT_RATIO,
    `${label} (${hex}) in ${mode}: on-accent contrast ${derived.onAccentContrast} < 4.5`,
   );
   // Verify independently against each Reference surface background.
   const refSurfaces=Object.values(REFERENCE_SURFACES[mode]);
   for(const surface of refSurfaces){
    const ratio=contrastRatio(derived.accent,surface);
    assert.ok(
     ratio>=WCAG_AA_TEXT_RATIO,
     `${label} (${hex}) in ${mode}: ${derived.accent} vs ${surface} = ${ratio.toFixed(2)} < 4.5`,
    );
   }
   const tintRatio=contrastRatio(derived.accent,derived.tint);
   assert.ok(
    tintRatio>=WCAG_AA_TEXT_RATIO,
    `${label} (${hex}) in ${mode}: ${derived.accent} vs tint ${derived.tint} = ${tintRatio.toFixed(2)} < 4.5`,
   );
   const onRatio=contrastRatio(derived.onAccent,derived.accent);
   assert.ok(
    onRatio>=WCAG_AA_TEXT_RATIO,
    `${label} (${hex}) in ${mode}: on-accent ${derived.onAccent} vs ${derived.accent} = ${onRatio.toFixed(2)} < 4.5`,
   );
  }
 }
});

test('deriveAccessibleAccent preserves already-compliant colors verbatim and adjusts low-contrast extremes',()=>{
 // Deep navy passes light mode as-is, but must be lightened for dark mode.
 const navyLight=deriveAccessibleAccent('#0a1a40','light');
 assert.equal(navyLight.adjusted,false);
 assert.equal(navyLight.accent,'#0a1a40');
 assert.equal(navyLight.onAccent,'#ffffff');

 const navyDark=deriveAccessibleAccent('#0a1a40','dark');
 assert.equal(navyDark.adjusted,true);
 assert.notEqual(navyDark.accent,'#0a1a40');
 assert.equal(navyDark.onAccent,'#000000');
 assert.ok(navyDark.minSurfaceContrast>=4.5);
 assert.ok(navyDark.onAccentContrast>=4.5);
 // Hue identity: blue channel remains dominant after lifting deep navy.
 const [nr,ng,nb]=parseCssColor(navyDark.accent);
 assert.ok(nb>ng&&nb>nr,`expected lifted navy ${navyDark.accent} to stay blue-dominant`);

 // Bright yellow passes dark mode as-is, but must be darkened for light mode.
 const yellowDark=deriveAccessibleAccent('#ffe600','dark');
 assert.equal(yellowDark.adjusted,false);
 assert.equal(yellowDark.accent,'#ffe600');
 assert.equal(yellowDark.onAccent,'#000000');

 const yellowLight=deriveAccessibleAccent('#ffe600','light');
 assert.equal(yellowLight.adjusted,true);
 assert.notEqual(yellowLight.accent,'#ffe600');
 assert.equal(yellowLight.onAccent,'#ffffff');
 assert.ok(yellowLight.minSurfaceContrast>=4.5);
 assert.ok(yellowLight.onAccentContrast>=4.5);
 // Hue identity: red and green stay well above blue for darkened yellow/olive-gold.
 const [yr,yg,yb]=parseCssColor(yellowLight.accent);
 assert.ok(yr>yb&&yg>yb,`expected darkened yellow ${yellowLight.accent} to retain warm yellow hue`);

 // Dark forest green passes light mode verbatim, lifts in dark mode while staying green-dominant.
 const forestLight=deriveAccessibleAccent('#0b3d0b','light');
 assert.equal(forestLight.adjusted,false);
 assert.equal(forestLight.accent,'#0b3d0b');
 const forestDark=deriveAccessibleAccent('#0b3d0b','dark');
 assert.equal(forestDark.adjusted,true);
 const [fr,fg,fb]=parseCssColor(forestDark.accent);
 assert.ok(fg>fr&&fg>fb,`expected lifted forest ${forestDark.accent} to stay green-dominant`);

 // Pure white in light mode and pure black in dark mode adjust cleanly without crashing.
 const whiteLight=deriveAccessibleAccent('#ffffff','light');
 assert.equal(whiteLight.adjusted,true);
 assert.ok(whiteLight.meetsTextAA);
 const blackDark=deriveAccessibleAccent('#000000','dark');
 assert.equal(blackDark.adjusted,true);
 assert.ok(blackDark.meetsTextAA);
});

test('deriveAccessibleAccent adapts to custom theme surface palettes',()=>{
 const customDark={surface:'#101218',bg:'#090b10',soft:'#1a1e28'};
 const derived=deriveAccessibleAccent('#0a1a40','dark',customDark);
 assert.equal(derived.meetsTextAA,true);
 assert.ok(contrastRatio(derived.accent,customDark.surface)>=4.5);
 assert.ok(contrastRatio(derived.accent,customDark.soft)>=4.5);
 assert.ok(contrastRatio(derived.onAccent,derived.accent)>=4.5);

 // Dark custom surfaces rendered under light mode must lighten rather than darken into black.
 const darkUnderLight=deriveAccessibleAccent('#2563eb','light',customDark);
 assert.equal(darkUnderLight.meetsTextAA,true);
 assert.equal(darkUnderLight.adjusted,true);
 assert.ok(darkUnderLight.minSurfaceContrast>=WCAG_AA_TEXT_RATIO);
 assert.ok(darkUnderLight.onAccentContrast>=WCAG_AA_TEXT_RATIO);
 assert.ok(relativeLuminance(darkUnderLight.accent)>relativeLuminance('#2563eb'),'expected lightening on dark surfaces under light mode');
 const [dlr,dlg,dlb]=parseCssColor(darkUnderLight.accent);
 assert.ok(dlb>dlg&&dlb>dlr,`expected ${darkUnderLight.accent} to stay blue-dominant`);
 // Tint weight follows sampled dark surface luminance (0.16), not mode alone.
 const expectedDarkTint=rgbToHex([0,1,2].map(i=>Math.round(parseCssColor(customDark.surface)[i]*0.84+parseCssColor(darkUnderLight.accent)[i]*0.16)));
 assert.equal(darkUnderLight.tint,expectedDarkTint);

 // Light custom surfaces rendered under dark mode must darken rather than lighten into white.
 const customLight={surface:'#dddddd',bg:'#dddddd',soft:'#dddddd'};
 const lightUnderDark=deriveAccessibleAccent('#2563eb','dark',customLight);
 assert.equal(lightUnderDark.meetsTextAA,true);
 assert.equal(lightUnderDark.adjusted,true);
 assert.ok(lightUnderDark.minSurfaceContrast>=WCAG_AA_TEXT_RATIO);
 assert.ok(lightUnderDark.onAccentContrast>=WCAG_AA_TEXT_RATIO);
 assert.ok(relativeLuminance(lightUnderDark.accent)<relativeLuminance('#2563eb'),'expected darkening on light surfaces under dark mode');
 const [ldr,ldg,ldb]=parseCssColor(lightUnderDark.accent);
 assert.ok(ldb>ldg&&ldb>ldr,`expected ${lightUnderDark.accent} to stay blue-dominant`);
 // Tint weight follows sampled light surface luminance (0.10), not mode alone.
 const expectedLightTint=rgbToHex([0,1,2].map(i=>Math.round(parseCssColor(customLight.surface)[i]*0.90+parseCssColor(lightUnderDark.accent)[i]*0.10)));
 assert.equal(lightUnderDark.tint,expectedLightTint);

 // Mid-gray surfaces (#999999) under dark mode must darken toward black rather than choosing white.
 const midGray={surface:'#999999',bg:'#999999',soft:'#999999'};
 const midGrayDark=deriveAccessibleAccent('#999999','dark',midGray);
 assert.equal(midGrayDark.meetsTextAA,true);
 assert.equal(midGrayDark.adjusted,true);
 assert.equal(midGrayDark.onAccent,'#ffffff');
 assert.notEqual(midGrayDark.accent,'#ffffff');
 assert.ok(relativeLuminance(midGrayDark.accent)<relativeLuminance('#999999'));
 assert.ok(midGrayDark.minSurfaceContrast>=WCAG_AA_TEXT_RATIO);

 // When neither hue-preserving search can reach AA (e.g. #808080 where black+tint is 4.43:1),
 // compare black vs white and pick whichever gives higher minSurfaceContrast with accurate meetsTextAA.
 const impossibleMidLight={surface:'#808080',bg:'#808080',soft:'#808080'};
 const fallbackBlack=deriveAccessibleAccent('#808080','dark',impossibleMidLight);
 assert.equal(fallbackBlack.accent,'#000000');
 assert.equal(fallbackBlack.onAccent,'#ffffff');
 assert.equal(fallbackBlack.meetsTextAA,false);
 assert.equal(fallbackBlack.adjusted,true);
 assert.ok(fallbackBlack.minSurfaceContrast>evaluateAccentForMode('#ffffff','dark',impossibleMidLight).minSurfaceContrast);

 // Choosing #000000 on the same unachievable #808080 surfaces leaves the color unchanged (adjusted: false).
 const unchangedBlack=deriveAccessibleAccent('#000000','dark',impossibleMidLight);
 assert.equal(unchangedBlack.accent,'#000000');
 assert.equal(unchangedBlack.adjusted,false);
 assert.equal(unchangedBlack.meetsTextAA,false);

 // On darker unachievable mid-gray (#686868) under light mode, fallback chooses white over black.
 const impossibleMidDark={surface:'#686868',bg:'#686868',soft:'#686868'};
 const fallbackWhite=deriveAccessibleAccent('#686868','light',impossibleMidDark);
 assert.equal(fallbackWhite.accent,'#ffffff');
 assert.equal(fallbackWhite.onAccent,'#000000');
 assert.equal(fallbackWhite.meetsTextAA,false);
 assert.ok(fallbackWhite.minSurfaceContrast>evaluateAccentForMode('#000000','light',impossibleMidDark).minSurfaceContrast);
});

test('readThemeSurfaces probe opts out of forced-colors substitution when resolving light-dark tokens',()=>{
 const probes=[];
 const prevGetComputedStyle=globalThis.getComputedStyle;
 const root={
  ownerDocument:{
   createElement(tag){
    const el={tag,style:{cssText:''},removed:false,remove(){this.removed=true}};
    probes.push(el);
    return el;
   },
  },
  appendChild(){},
 };
 globalThis.getComputedStyle=target=>{
  if(target===root){
   return {
    getPropertyValue:name=>name==='--a-surface'?'light-dark(#ffffff, #101218)':name==='--a-bg'?'#090b10':'#1a1e28',
   };
  }
  return {color:'rgb(16, 18, 24)'};
 };
 try{
  const surfaces=readThemeSurfaces(root,'dark');
  assert.deepEqual(surfaces,{surface:'#101218',bg:'#090b10',soft:'#1a1e28'});
  assert.equal(probes.length,1);
  assert.match(probes[0].style.cssText,/forced-color-adjust\s*:\s*none/i);
  assert.equal(probes[0].removed,true);
 }finally{
  globalThis.getComputedStyle=prevGetComputedStyle;
 }
});

test('accentStyleTokens returns full token set for valid accents and empty object for absent/invalid values',()=>{
 assert.deepEqual(accentStyleTokens(null,'light'),{});
 assert.deepEqual(accentStyleTokens(undefined,'dark'),{});
 assert.deepEqual(accentStyleTokens('invalid','light'),{});

 const tokens=accentStyleTokens('#ffe600','light');
 assert.ok(tokens['--a-accent']);
 assert.ok(tokens['--a-on-accent']);
 assert.ok(tokens['--a-tint']);
 assert.notEqual(tokens['--a-accent'],'#ffe600');
 assert.equal(tokens['--a-on-accent'],'#ffffff');

 const darkTokens=accentStyleTokens('#ffe600','dark');
 assert.equal(darkTokens['--a-accent'],'#ffe600');
 assert.equal(darkTokens['--a-on-accent'],'#000000');
});

test('evaluateAccentForMode, formatContrastRatio, and readThemeSurfaces handle edge inputs safely',()=>{
 assert.equal(evaluateAccentForMode('bad','light'),null);
 assert.equal(formatContrastRatio(4.56),'4.6:1');
 assert.equal(formatContrastRatio(NaN),'');
 assert.deepEqual(readThemeSurfaces(null,'light'),REFERENCE_SURFACES.light);
 assert.deepEqual(readThemeSurfaces(null,'dark'),REFERENCE_SURFACES.dark);
});
