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
