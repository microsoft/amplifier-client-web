// Frozen before browser execution. IDs identify finite consumer classes, not
// all product options, native acceptance, or an authenticated server wrapper.
export const sourceCommit='adb88f38975321c05fba4e5733c46e541d6a0f80';
export const cases=[
 ['V12-layout','canvas.a2ui','six valid kinds; replace revision/layout','Only current labels, native Tab/Enter/Space dispatch exact current surface/component/action once'],
 ['V13-status','canvas.apps','ready/error/duplicate status/recovered','Exact current target status once; error remains until explicit ready'],
 ['V13-channel','canvas.apps','fresh channel after design replacement','Old channel/revision cannot dispatch; ready resends current snapshot'],
 ['V13-conflict','canvas.apps','state revision conflict','Exact state CAS and private dirty input retained; error to peer and host'],
 ['V13-unknown','canvas.apps','unconfirmed save','One intent only, dirty input retained, no inferred success or automatic retry'],
 ['V13-duplicate','canvas.apps','identical fresh event request repeated pending and complete','One exact idempotent dispatch; duplicate gets saved response'],
 ['V13-edit-race','canvas.apps','edit2 arrives during commit1','Commit1 cannot clear newer edit2; matching commit2 clears dirty'],
 ['V13-resolve-refused','canvas.apps','fresh pending request, current review, explicit approve refusal','Exact inert resolve approve:true once; retained pending review, no actual appearance effect'],
 ...['image','text','html'].map(kind=>['V14-placement-'+kind,'canvas.output-placement',kind+' saved/inline/Canvas','Exact version/message/session intent; lease bound to own view; no other reset']),
 ['V14-placement-app','canvas.output-placement','saved app card/Canvas-only; inline excluded by current contract','No inline toggle or lease, exact saved app version opens Canvas; no fabricated inline app requirement'],
 ['V14-unavailable','canvas.output-placement','missing saved body then passive retry','Truthful status; exact retained resource/version; retry releases old lease before replacement'],
 ['V14-removed','canvas.output-placement','removed version selection','Retained exact-version card, refusal and zero resetPreview'],
 ['V14-body-focus','canvas.output-placement','accepted hide leaves BODY','Native Escape hide restores origin toggle only when BODY lost focus'],
 ['V14-outside-focus','canvas.output-placement','accepted held hide with outside deliberate focus','Outside draft and focus preserved; exact question binding and no reset'],
 ['V14-dirty-keep','canvas.output-placement','dirty reset refusal and Keep','Exact target; Keep restores own toggle, zero confirmed reset'],
 ['V14-explicit-reset','canvas.output-placement','ordinary HTML reset-required then deliberate inert reset','Keep does not reset; explicit reset carries exact current source/version only; no actual executable reset'],
 ['V15-empty','canvas.outputs','no selection/reconnecting/linked empty/all empty','Truthful labels; no premature read or mutation'],
 ['V15-paging','canvas.outputs','list/read/comments pagination; include unlinked','Exact offsets; all text and comments appended without replacing draft'],
 ['V15-references','canvas.outputs','PNG/prior/evidence/download/external ref','Exact id/hash/image dimensions and safe links; no external fetch'],
 ['V15-links','canvas.outputs','unlink/relink/stale revision','Exact id/revision; stale refusal retains current records and draft'],
 ...['file','dataset','canvas','pull_request','external_document'].map(kind=>['V15-attach-'+kind,'canvas.outputs',kind,'Exact kind-specific args; accepted inert immutable receipt; no filesystem/publication']),
 ...['document','email','chat_message','social_post','standard'].map(variant=>['V15-write-'+variant,'canvas.outputs',variant,'Exact variant/content/title; saved receipt, no Send/publication']),
 ['V15-new-version','canvas.outputs','paged prior content/edit/new immutable version','All chunks loaded; parentId exact prior; old saved record unchanged'],
 ...['unstaged','staged','branch'].map(mode=>['V15-git-'+mode,'canvas.outputs',mode,'Exact mode/path/base only for branch; inert read snapshot, no git mutation']),
 ['V15-comment','canvas.outputs','diff path/line/original-updated side','Exact id/body/path/integer line/side; local-only notice and retained comments'],
 ['V15-private-draft','canvas.outputs','switch output, failed read, refused comment','Each output retains own note/line/side/path; failed read or save cannot erase unsaved draft'],
 ['V15-boundaries','canvas.outputs','Unicode/blank/field limits/unsafe external URL refusal','Blank disabled; declared max lengths; refusal preserves exact input, no false save'],
 ...['document','email','chat_message','social_post','standard'].map(variant=>['V15-writing-block-'+variant,'canvas.outputs',{variant,actions:['Edit','Preview','Copy denied','Save','new version']},'Native controls preserve private text, exact context/id/parent, synthetic clipboard denied fallback only']),
 ...['a2ui','app','placement','outputs'].flatMap(mode=>[320,390,1100].flatMap(width=>['standard','minimal'].map(detail=>['UX-'+mode+'-'+width+'-'+detail,'canvas.'+({app:'apps',placement:'output-placement'}[mode]||mode),{width,detail,treatment:'matched untreated then first-mounted doubled font and spacing'},'Native Tab discovery/reveal/return/status and current names; entry AND revealed critical controls full text Range within clip both axes after actual owner scroll, no shrink/hide/force-click'])))
].map(([id,surface,options,expected])=>({id,surface,options,expected,tier:'production-component Chromium with inert exact-argument recorder and controlled loopback HTTP',sourceCommit}));
export const blockers=[
 {id:'V12-host-validation',status:'BLOCKED',owner:'915 parent server.canvas-wrapper',options:['missing-child','cycle','depth'],reason:'Only actual host validation may qualify invalid producer rejection; never mount invalid fixture as a served product defect.'},
 {id:'V13-real-wrapper',status:'BLOCKED',owner:'915 parent server.canvas-wrapper',options:['authenticated public app-host','real disconnect/reconnect','SDK persistence'],reason:'Direct component messages and inert conflicts do not prove authenticated wrapper or native lifecycle.'},
 {id:'all-native',status:'BLOCKED',options:['real MCP','OS clipboard/download','native window/focus','physical input/AT','account/filesystem','actual appearance approval','representative human trial'],reason:'No authorized named native/external fixture; browser DOM/key tests are not native/AT acceptance.'}
];