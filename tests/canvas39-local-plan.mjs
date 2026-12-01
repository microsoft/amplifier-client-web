// Frozen source-controlled case/token/option/oracle inventory, before execution.
export const CANVAS39_CLIENT='adb88f38975321c05fba4e5733c46e541d6a0f80';
export const C39_BENIGN='<main><h1>Benign local document</h1><label>Notes<textarea id="notes" aria-label="Notes">Initial Ω</textarea></label><label>Password<input id="secret" type="password" value="not-a-secret-test-value"></label><button id="noop">Local no-op</button></main>';
export const C39_REPLACEMENT='<main><h1>Replacement current Ω</h1><textarea aria-label="New notes">New generation</textarea></main>';
export const C39_TOKENS=Object.freeze({
 A:{viewId:'primary',resourceId:'html-a',resourceRevision:'r1',generation:1},
 B:{viewId:'primary',resourceId:'html-b',resourceRevision:'r2',generation:2},
 error:{viewId:'primary',resourceId:'html-error',resourceRevision:'r1',generation:1},
 websiteB:{viewId:'primary',resourceId:'website-b',resourceRevision:'r2',generation:2},
});
const item=(id,surface,options,expected,subchecks,tier='ACTUAL_KEYED_RENDERER_COMPONENT_CANONICAL_BRIDGE_LOCAL_HTTP')=>({id,surface,options,expected,subchecks,tier,status:'NOT_RUN'});
export const canvas39LocalCases=[
 item('C39.HTML.scriptfree-ready-snapshot','canvas.html-3d',{token:C39_TOKENS.A,source:C39_BENIGN},'Pinned bridge ready and bounded visible snapshot; password redacted; exact frame policy.',['ready-dom','snapshot-redaction','frame-policy']),
 item('C39.HTML.error-source-return','canvas.html-3d',{token:C39_TOKENS.error,source:C39_BENIGN,fixedError:'Canvas39 inert renderer failure',expectedBridgeError:'Uncaught Error: Canvas39 inert renderer failure'},'Only the named fixed error is excluded. Inline Source Copy writes navigator stub once, no canvas.copy, exact clipboard report/target. Preview reports are separate.',['fixed-error','source-copy-path','preview-return']),
 item('C39.HTML.input-passive-resize','canvas.html-3d',{token:C39_TOKENS.A,input:'Private typed café 東京 Ω'},'Typed local input, frame node/window and request count survive passive reprojection and resize.',['typed-input','passive-frame-retained']),
 item('C39.HTML.interaction-current-control','canvas.html-3d',{requestId:'input-new',event:'input',duplicate:'new object SAME requestId SAME view'},'Recipient-window instrumentation counts parent canvas-interact messages; same-ID reprojection sends zero extra. Password attempt changes neither DOM nor snapshots.',['current-input','same-id-no-resend','password-refused']),
 item('C39.HTML.source-generation-replacement','canvas.html-3d',{from:C39_TOKENS.A,to:C39_TOKENS.B,source:C39_REPLACEMENT,ABA:false},'Retain actual A window, replace through actual keyed Renderer, dispatch controlled MessageEvent with old source/current B ID: no status/snapshot. Exact B tuple/URL/source bytes agree. No A2/ABA claim.',['retain-A','coherent-B','stale-source-refused']),
 item('C39.HTML.wrong-window-refused','canvas.html-3d',{token:C39_TOKENS.A,forgedSource:'parent window'},'Matching ID with wrong source adds zero report/snapshot.',['parent-source-refused']),
 item('C39.HTML.declared-lib-current-binding','canvas.html-3d',{kind:'babylon',resourceId:'html-babylon',resourceRevision:'r3',generation:3},'Babylon-kind client binding/source only; script-free peer has NO Babylon library. Actual scene/auth wrapper remains separate.',['declared-kind-binding','source-coherent']),
 item('C39.WEB.address-required-invalid','canvas.browser',{inputs:['','not a URL','http://[invalid']},'Blank native Enter plus invalid URL Enter create zero Show; Tab starts from outside known control.',['blank-enter','invalid-enter','native-tab']),
 item('C39.WEB.address-valid-exact','canvas.browser',{url:'ORIGIN/site-ok',dispatch:'inert canvas.show'},'Exact typed local URL creates one recorded Show intent, no app mutation.',['exact-show']),
 item('C39.WEB.local-frame-csp404','canvas.browser',{peers:[{path:'/site-ok',status:200,csp:null},{path:'/site-blocked',status:200,csp:"frame-ancestors 'none'"},{path:'/site-missing',status:404,csp:null}]},'Observe real HTTP responses/status/header and site-ok DOM. Preview remains unverified, never ready, even HTTP/CSP failure.',['actual-responses','site-ok-dom','never-ready']),
 item('C39.WEB.reload-help-external','canvas.browser',{url:'ORIGIN/site-ok',held:'/site-held',fallbackTimerMs:12000,clock:'Playwright browser clock'},'Reload changes actual iframe and requests; Help has expected text; external target/rel validated and native default intercepted before wire, page count unchanged. Held navigation invokes actual 12s fallback callback under controlled clock.',['reload-new-frame-request','help-text','external-no-popup','held-12s-fallback']),
 item('C39.WEB.replacement-no-stale-ready','canvas.browser',{from:'website-a/r1/g1',to:C39_TOKENS.websiteB,oldPeer:'/site-held',newPeer:'/site-ok',advanceMs:[1000,11050,1100],ABA:false},'Retain real A; keyed B exact URL/tuple. Advance beyond departed A timer: no late A reports or retargeted fallback; B own timer still runs.',['retain-A','coherent-B','old-timer-gone','B-own-timer']),
 item('C39.WEB.policy-bounds','canvas.browser',{cases:['https->publichttp','https->loopbackhttp','remotehost->loopbackwarning']},'Actual pure policy rejects mixed content and warns device-local URL; no remote connection acceptance.',['policy-facts'],'MAINTAINED_PURE_PRODUCTION_POLICY'),
];
// Exact inventories by actual control identity, including controls only mounted
// after Source/Help; empty selector lists and unexpected extra controls fail.
const control=(id,selector,label,kind='text')=>({id,selector,label,kind});
const preview=control('preview','.a-canvas-view-choice button:nth-of-type(1)','Preview');
const source=control('source','.a-canvas-view-choice button:nth-of-type(2)','Source');
const download=control('download','.a-saved-file-download button','Download canvas source','responsive');
export const C39_UX_INVENTORY={
 html:{
  preview:[preview,source,control('copy-common','.a-canvas-common-actions button','Copy canvas source','responsive'),download],
  source:[preview,source,control('copy-common','.a-canvas-common-actions button','Copy canvas source','responsive'),control('copy-inline','.a-block-copy-control button','Copy canvas source','icon'),download],
  return:[preview,source,control('copy-common','.a-canvas-common-actions button','Copy canvas source','responsive'),download],
 },
 website:{
  collapsed:[control('reload','.a-canvas-toolbar button','Reload browser preview','icon'),control('external','.a-browser-help a','Open in browser'),control('help','.a-browser-help button','Preview help')],
  expanded:[control('reload','.a-canvas-toolbar button','Reload browser preview','icon'),control('external','.a-browser-help a','Open in browser'),control('help','.a-browser-help button','Preview help')],
 },
 address:{
  blank:[control('address','.a-canvas-address input','App or website address','input'),control('open','.a-canvas-address button','Open')],
  filled:[control('address','.a-canvas-address input','App or website address','input'),control('open','.a-canvas-address button','Open')],
 },
};
export const canvas39LocalUX={
 id:'C39.LOCAL.UX',surfaces:['html','website','address'],widths:[320,390,1440],details:['minimal','standard'],beforeExecution:true,
 obligations:['Native Tab from outside and back out; Enter/Space Source/Preview/Help; Help closes by Enter, Escape retains focus/address at these nonmodal controls; private draft retained; Source Copy exact stub/clipboard report and zero canvas.copy over the whole page.',
 'Separate normal mounts with document.fonts.ready and actual platform font/family/weight evidence; identity-matched 2x font/1.5 line/.12em letter/.16em word rules applied BEFORE first treatment mount at 320 and 390. Exact document query is current tuple plus production api.clientId UUID.',
 'Every named state inventory nonempty/exact; actual label descendant fonts; full text Range both axes through all clipping ancestors, including the separately associated address label, positive control hit rectangles even icon-only; real source/preview scroll owners.',
 'All calls/forbidden/errors append-only across scenes; all expected cases AND state/treatment subchecks required before PASS.'],
 blockers:['Authenticated real server/Babylon library wrapper belongs to wrapper owner 8a.','Shell Details/Back navigation joins shell S05/S06/S07 at shared-shell tier, not newly executed on every renderer. This bounded selected-control inventory is not whole-page UX or appearance acceptance.','Physical AT, OS window, GPU, remote website, provider/model, whole appearance/WCAG/human acceptance not exercised.'],
};
export const canvas39UXCases=canvas39LocalUX.surfaces.flatMap(mode=>canvas39LocalUX.details.flatMap(detail=>canvas39LocalUX.widths.map(width=>({
 id:`C39.UX.${mode}.${detail}.${width}`,surface:mode==='html'?'canvas.html-3d':'canvas.browser',mode,detail,width,
 tier:'ACTUAL_KEYED_RENDERER_NATIVE_DOM_MATCHED_TEXT_TREATMENT',
 subchecks:(width===320||width===390?['baseline','treated']:['baseline']).flatMap(t=>Object.keys(C39_UX_INVENTORY[mode]).map(state=>`${t}.${state}`)),
 status:'NOT_RUN',
}))));