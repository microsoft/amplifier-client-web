// Finite affected-boundary plan, deliberately defined before browser execution.
export const CLIENT='37c3f97f6f47b5014a5dd9e6b6029fd0fcb4fefe';
export const SURFACES=['HeaderChat','DestinationHistory'];
export const SCHEMES=['light','dark'];
export const VIEWPORTS=[{width:320,height:600},{width:1440,height:900}];
export const HEADER_NAMES=['Copy session ID','Rename','Pin','Share or save','Chat info','Help & diagnostics','Advanced','Archive','Delete'];
export const RUNTIME_STYLES=['responsive-navigation.css','work-shell.css','window-controls-overlay.css','chat-presentation.css','main-refresh.css','canvas-experience.css','compact-composer.css'];
export const ORACLES={
 common:[
  'Pinned source/fixture/catalog/foundation hashes and runtime overlay order; actual document scheme and CSS fingerprints.',
  'Normal first mount and separate newly mounted menu after explicit per-target2x/fontspacing treatment; measured computed font ratios, line1.5,letter.12em,word.16em,paragraph2em.',
  'Full literal text remains in actual DOM and native AX; text ranges fit own boxes in both axes and every fragment can be brought into popup viewport without clipped/covered hitpoints.',
  'Popup in viewport without document/root horizontal escape; actual vertical popup scrolling iff content exceeds client height, not forced when all content fits.',
  'Exact inert callback identities/counts; no unexpected HTTP/offorigin/API effect; native focus/inert/disabled semantics; normal context and page teardown even on failure.',
 ],
 HeaderChat:[
  'Actual header20 fixture productionRoot, managed root and9literal options; initial focus Copy; nativeTab visits all9, retains ordinary Home/header visibility while popup scrolls.',
  'Escape closes and returns Chat; exact Rename review callback only; Home calls nav.home({navExpanded:false}) once; mock clipboard copies header-chat once with visible status, no OS clipboard.',
 ],
 DestinationHistory:[
  'Actual history-v14 fixture model large():30producer entries/recent,duplicate160Unicode titles and context; current disabled+29eligible exactplacekeys.',
  'ArrowDown visits all29 eligible and wraps; ArrowUp/Home/End/Tab/Escape native behavior; exact selected recent-key callback once, no transport or actual navigation.',
  'Disabled current cannot activate; all30full labels/context including tall wrappedrows are retrievable using popup scroll; no false whole-tallrow-visible requirement.',
 ],
};
export function plannedCells(appearances){
 if(appearances.length!==8||new Set(appearances.map(a=>a.id)).size!==8)throw Error('Expected exact8unique bundled IDs');
 return appearances.flatMap(a=>SCHEMES.flatMap(scheme=>VIEWPORTS.flatMap(v=>SURFACES.map(surface=>({
  id:`MH27::${a.id}::${scheme}::${v.width}::${surface}`,appearanceId:a.id,scheme,...v,surface,
  status:'NOT_RUN',requiredOracles:[...ORACLES.common,...ORACLES[surface]],subchecks:['normal-first-mount','newly-mounted-font2x-and-spacing'],
 })))));
}
// The repair changes only Header menus in the existing <=760px mobile layer.
// All narrow looks are affected; desktop and existing-breakpoint probes are
// neighbors, not a new whole-appearance campaign or additional v27 cells.
export function headerRepairCells(appearances){
 const base=plannedCells(appearances).filter(c=>c.surface==='HeaderChat'&&
  (c.width===320||c.appearanceId==='builtin:digital-rain'&&c.width===1440));
 const boundary=['reference','builtin:digital-rain'].flatMap(appearanceId=>[759,760,761].map(width=>({
  id:`MH31::${appearanceId}::light::${width}::HeaderChat`,appearanceId,scheme:'light',width,height:900,surface:'HeaderChat',
  status:'NOT_RUN',requiredOracles:[...ORACLES.common,...ORACLES.HeaderChat],
  subchecks:['normal-first-mount','newly-mounted-font2x-and-spacing'],
 })));
 return [...base,...boundary];
}
