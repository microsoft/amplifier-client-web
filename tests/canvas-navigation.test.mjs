import test from 'node:test';
import assert from 'node:assert/strict';
import {canvasNavigationKey,readCanvasNavigation,resolveCanvasNavigation,canvasTabLabels,canvasDocumentIdentities,canvasFileIdentity,activeCanvasFilePath} from '../src/canvas-navigation.js';

test('Auto needs both roomy dimensions, and leaves on narrow OR short',()=>{
 for(const [width,height,expected] of [[980,640,'tabs'],[979,1000,'compact'],[1200,639,'compact'],[400,400,'compact']])
  assert.equal(resolveCanvasNavigation('auto',width,height),expected);
 assert.equal(resolveCanvasNavigation('auto',899,800,'tabs'),'compact');
 assert.equal(resolveCanvasNavigation('auto',1200,559,'tabs'),'compact');
});
test('Auto hysteresis holds either layout inside the buffer',()=>{
 assert.equal(resolveCanvasNavigation('auto',940,600,'tabs'),'tabs');
 assert.equal(resolveCanvasNavigation('auto',940,600,'compact'),'compact');
 assert.equal(resolveCanvasNavigation('auto',900,560,'tabs'),'tabs');
 assert.equal(resolveCanvasNavigation('auto',980,640,'compact'),'tabs');
});
test('explicit browser choice wins every pane size, invalid/unavailable storage uses Auto',()=>{
 for(const choice of ['tabs','compact']){
  for(const [width,height] of [[300,200],[2000,1200]])assert.equal(resolveCanvasNavigation(choice,width,height),choice);
  assert.equal(readCanvasNavigation({getItem:key=>{assert.equal(key,canvasNavigationKey);return choice}}),choice);
 }
 assert.equal(readCanvasNavigation({getItem:()=>{throw Error('disabled')}}),'auto');
 assert.equal(readCanvasNavigation({getItem:()=>'{invalid'}),'auto');
 assert.equal(readCanvasNavigation(null),'auto');
});
test('shared project prefixes give distinct labels without stripping partial words',()=>{
 assert.deepEqual(canvasTabLabels([{title:'Project — Palette studies'},{title:'Project — Lighting notes'}]),['Palette studies','Lighting notes']);
 assert.deepEqual(canvasTabLabels([{title:'Project alpha'},{title:'Project beta'}]),['Project alpha','Project beta']);
 assert.deepEqual(canvasTabLabels([{title:'Project — Palette studies'}]),['Project — Palette studies']);
 assert.deepEqual(canvasTabLabels([{title:'Project — Same'},{title:'Project — Same'}]),['Same','Same']);
});
test('duplicate file-backed documents get shortest distinguishing folders while unique files stay clean',()=>{
 const single=canvasDocumentIdentities([
  {id:'a',title:'README.md',path:'/repo/docs/README.md'},
  {id:'b',title:'CHANGELOG.md',path:'/repo/CHANGELOG.md'},
 ],{workspacePath:'/repo'});
 assert.deepEqual(single.map(x=>[x.label,x.qualifier,x.accessibleTitle,x.displayPath,x.tooltip]),[
  ['README.md','','README.md','docs/README.md','docs/README.md'],
  ['CHANGELOG.md','','CHANGELOG.md','CHANGELOG.md','CHANGELOG.md'],
 ]);

 const directDup=canvasDocumentIdentities([
  {id:'a',title:'README.md',path:'/repo/docs/README.md'},
  {id:'b',title:'README.md',path:'/repo/packages/web/README.md'},
 ],{workspacePath:'/repo'});
 assert.deepEqual(directDup.map(x=>[x.label,x.qualifier,x.accessibleTitle,x.displayPath,x.tooltip]),[
  ['README.md','docs','README.md (docs)','docs/README.md','docs/README.md'],
  ['README.md','web','README.md (web)','packages/web/README.md','packages/web/README.md'],
 ]);

 const sameImmediateParent=canvasDocumentIdentities([
  {id:'a',title:'index.js',path:'/repo/packages/alpha/src/index.js'},
  {id:'b',title:'index.js',path:'/repo/packages/beta/src/index.js'},
 ],{workspacePath:'/repo'});
 assert.deepEqual(sameImmediateParent.map(x=>[x.qualifier,x.accessibleTitle]),[
  ['alpha/src','index.js (alpha/src)'],
  ['beta/src','index.js (beta/src)'],
 ]);

 const deepSharedTail=canvasDocumentIdentities([
  {id:'a',title:'page.jsx',path:'/repo/apps/web/src/routes/page.jsx'},
  {id:'b',title:'page.jsx',path:'/repo/apps/admin/src/routes/page.jsx'},
 ],{workspacePath:'/repo'});
 assert.deepEqual(deepSharedTail.map(x=>x.qualifier),['web/…/routes','admin/…/routes']);

 const rootAndSubdir=canvasDocumentIdentities([
  {id:'a',title:'README.md',path:'/repo/README.md'},
  {id:'b',title:'README.md',path:'/repo/docs/README.md'},
 ],{workspacePath:'/repo'});
 assert.deepEqual(rootAndSubdir.map(x=>x.qualifier),['repo','docs']);

 const windowsCrossDrive=canvasDocumentIdentities([
  {id:'a',title:'config.json',path:'C:\\work\\app\\config.json'},
  {id:'b',title:'config.json',path:'D:\\work\\app\\config.json'},
 ]);
 assert.deepEqual(windowsCrossDrive.map(x=>x.qualifier),['C:/work/app','D:/work/app']);
 assert.deepEqual(windowsCrossDrive.map(x=>x.tooltip),['C:/work/app/config.json','D:/work/app/config.json']);

 const activeFallbackAndNonFile=canvasDocumentIdentities([
  {id:'a',title:'Notes',kind:'markdown'},
  {id:'b',title:'README.md',path:'/repo/docs/README.md'},
  {id:'c',title:'README.md'},
 ],{workspacePath:'/repo',activeId:'c',activePath:'/repo/api/README.md'});
 assert.deepEqual(activeFallbackAndNonFile.map(x=>[x.qualifier,x.displayPath,x.tooltip]),[
  ['','','Notes'],
  ['docs','docs/README.md','docs/README.md'],
  ['api','api/README.md','api/README.md'],
 ]);

 const duplicateBasenamesDistinctLongTitles=canvasDocumentIdentities([
  {id:'draft',title:'Quarterly Platform Architecture Summary (Working Draft)',path:'/repo/drafts/summary.md'},
  {id:'archive',title:'Quarterly Platform Architecture Summary (Archived Copy)',path:'/repo/archive/summary.md'},
  {id:'review',title:'Comprehensive Security and Architecture Review Notes for Production Release',path:'/repo/notes/review.md'},
  {id:'scratch',title:'Scratchpad Notes Without Backing File',kind:'markdown'},
 ],{workspacePath:'/repo'});
 assert.deepEqual(duplicateBasenamesDistinctLongTitles.map(x=>[x.qualifier,x.displayPath,x.tooltip]),[
  ['drafts','drafts/summary.md','Quarterly Platform Architecture Summary (Working Draft) — drafts/summary.md'],
  ['archive','archive/summary.md','Quarterly Platform Architecture Summary (Archived Copy) — archive/summary.md'],
  ['','notes/review.md','Comprehensive Security and Architecture Review Notes for Production Release — notes/review.md'],
  ['','','Scratchpad Notes Without Backing File'],
 ]);
 assert.equal(duplicateBasenamesDistinctLongTitles[0].accessibleTitle,'Quarterly Platform Architecture Summary (Working Draft) (drafts)');
 assert.equal(duplicateBasenamesDistinctLongTitles[1].accessibleTitle,'Quarterly Platform Architecture Summary (Archived Copy) (archive)');
 assert.equal(duplicateBasenamesDistinctLongTitles[2].accessibleTitle,'Comprehensive Security and Architecture Review Notes for Production Release');
 assert.equal(duplicateBasenamesDistinctLongTitles[3].accessibleTitle,'Scratchpad Notes Without Backing File');

 assert.deepEqual(canvasFileIdentity('/repo/notes/review.md','/repo'),{
  leaf:'review.md',dirPath:'notes/',displayPath:'notes/review.md',dialogPath:'notes/review.md',fullPath:'/repo/notes/review.md',relative:'notes/review.md'
 });
 assert.deepEqual(canvasFileIdentity('/repo/README.md','/repo'),{
  leaf:'README.md',dirPath:'',displayPath:'README.md',dialogPath:'README.md',fullPath:'/repo/README.md',relative:'README.md'
 });
 // Deep paths outside workspace (e.g. managed worktrees / chat folders) abbreviate prefix while keeping full dialogPath & fullPath.
 const worktreeFile='/home/alice/.amplifier-unified/managed-worktrees/checkouts/abc123/docs/plan.md';
 assert.deepEqual(canvasFileIdentity(worktreeFile,'/home/alice/workspaces/main'),{
  leaf:'plan.md',dirPath:'…/abc123/docs/',displayPath:'…/abc123/docs/plan.md',dialogPath:worktreeFile,fullPath:worktreeFile,relative:null
 });
 const winExternal='C:\\Users\\alice\\AppData\\Local\\notes\\summary.md';
 assert.deepEqual(canvasFileIdentity(winExternal,'D:\\repo'),{
  leaf:'summary.md',dirPath:'C:/…/Local/notes/',displayPath:'C:/…/Local/notes/summary.md',dialogPath:'C:/Users/alice/AppData/Local/notes/summary.md',fullPath:winExternal,relative:null
 });
 const externalIdentity=canvasDocumentIdentities([
  {id:'wt',title:'Migration Plan',path:worktreeFile},
 ],{workspacePath:'/home/alice/workspaces/main'});
 assert.equal(externalIdentity[0].displayPath,'…/abc123/docs/plan.md');
 assert.equal(externalIdentity[0].dialogPath,worktreeFile);
 assert.equal(externalIdentity[0].tooltip,`Migration Plan — ${worktreeFile}`);

 // Workspace root vs same-named direct subdirectory (/work/summary.md vs /work/work/summary.md) produce distinct qualifiers.
 const rootVsSameNameSubdir=canvasDocumentIdentities([
  {id:'root',title:'Summary',path:'/work/summary.md'},
  {id:'sub',title:'Summary',path:'/work/work/summary.md'},
 ],{workspacePath:'/work'});
 assert.deepEqual(rootVsSameNameSubdir.map(x=>[x.qualifier,x.accessibleTitle]),[
  ['.','Summary (.)'],
  ['./work','Summary (./work)'],
 ]);
 assert.notEqual(rootVsSameNameSubdir[0].accessibleTitle,rootVsSameNameSubdir[1].accessibleTitle);

 // Same display title in the same directory with different filenames uses filename as qualifier.
 const sameDirDiffLeaves=canvasDocumentIdentities([
  {id:'r1',title:'Quarterly Report',path:'/repo/outputs/report.html'},
  {id:'r2',title:'Quarterly Report',path:'/repo/outputs/report-v2.html'},
 ],{workspacePath:'/repo'});
 assert.deepEqual(sameDirDiffLeaves.map(x=>[x.qualifier,x.accessibleTitle]),[
  ['report.html','Quarterly Report (report.html)'],
  ['report-v2.html','Quarterly Report (report-v2.html)'],
 ]);

 // Mixed POSIX root + Windows drive root never produces double leading slashes or drops workspace prefixes.
 const mixedRoots=canvasDocumentIdentities([
  {id:'p',title:'config.json',path:'/drafts/config.json'},
  {id:'w',title:'config.json',path:'C:\\ws\\drafts\\config.json'},
 ],{workspacePath:'C:\\ws'});
 assert.deepEqual(mixedRoots.map(x=>x.qualifier),['/drafts','C:/ws/drafts']);

 // Deep colliding external paths preserve distinguishing ancestor in both qualifier and compact displayPath, and keep full dialogPath.
 const deepExternalCollide=canvasDocumentIdentities([
  {id:'a',title:'Quarterly Summary',path:'/external/team-a/reports/current/summary.md'},
  {id:'b',title:'Quarterly Summary',path:'/external/team-b/reports/current/summary.md'},
 ],{workspacePath:'/repo'});
 assert.deepEqual(deepExternalCollide.map(x=>[x.qualifier,x.displayPath,x.dialogPath]),[
  ['team-a/…/current','team-a/…/current/summary.md','/external/team-a/reports/current/summary.md'],
  ['team-b/…/current','team-b/…/current/summary.md','/external/team-b/reports/current/summary.md'],
 ]);

 // Four-file interaction: colliding titles on different files + same-basename peers in another folder never collapse.
 const fourFileInteraction=canvasDocumentIdentities([
  {id:'r-a',title:'Report',path:'/work/drafts/a.md'},
  {id:'r-b',title:'Report',path:'/work/drafts/b.md'},
  {id:'o-a',title:'Other',path:'/work/final/a.md'},
  {id:'o-b',title:'Other',path:'/work/final/b.md'},
 ],{workspacePath:'/work'});
 assert.deepEqual(fourFileInteraction.map(x=>[x.qualifier,x.accessibleTitle,x.displayPath]),[
  ['drafts/a.md','Report (drafts/a.md)','drafts/a.md'],
  ['drafts/b.md','Report (drafts/b.md)','drafts/b.md'],
  ['final/a.md','Other (final/a.md)','final/a.md'],
  ['final/b.md','Other (final/b.md)','final/b.md'],
 ]);
 assert.equal(new Set(fourFileInteraction.map(x=>x.accessibleTitle)).size,4);

 // Workspace-root file inside a deeply nested workspace never acquires a fake subdirectory prefix in displayPath.
 const nestedWsRoot=canvasDocumentIdentities([
  {id:'root',title:'Summary',path:'/home/user/work/summary.md'},
  {id:'sub',title:'Summary',path:'/home/user/work/drafts/summary.md'},
 ],{workspacePath:'/home/user/work'});
 assert.deepEqual(nestedWsRoot.map(x=>[x.qualifier,x.dirPath,x.displayPath,x.dialogPath]),[
  ['work','','summary.md','summary.md'],
  ['drafts','drafts/','drafts/summary.md','drafts/summary.md'],
 ]);

 // activeCanvasFilePath unifies toolbar and tab resolution precedence.
 assert.equal(activeCanvasFilePath({
  selectedSessionId:'s1',selectedWorkspaceId:'w1',
  canvas:{id:'doc-1',path:'/repo/canvas.md'},
  canvasArtifacts:[{id:'doc-1',sessionId:'s1',workspaceId:'w1',path:'/repo/row.md'}],
  canvasWorkspace:{views:[{viewId:'primary',resourceId:'doc-1',filePaths:{absolute:'/repo/view.md',relative:'view.md'}}]}
 }),'/repo/canvas.md');
 assert.equal(activeCanvasFilePath({
  selectedSessionId:'s1',selectedWorkspaceId:'w1',
  canvas:{id:'doc-1'},
  canvasArtifacts:[{id:'doc-1',sessionId:'s1',workspaceId:'w1'}],
  canvasWorkspace:{views:[{viewId:'primary',resourceId:'doc-1',filePaths:{absolute:'/repo/view.md',relative:'view.md'}}]}
 }),'/repo/view.md');

 assert.equal(canvasFileIdentity('','/repo'),null);
});