// Finite v20 production component/native-DOM classes. Full-App HTTP/SSE is a separate runner.
import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {startStaticPeer,resourceCheckpoint} from './explorer71-static-peer.mjs';
import {chromium,expect} from '@playwright/test';
import {runExplorerEditRemainders} from './explorer71-edit-remainders.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),out=process.env.EXPLORER71_OUT||'output/explorer71';
const filter=process.env.EXPLORER71_CASES?.split(',');
const records=[],pageErrors=[],forbidden=[];let vite,browser;
await mkdir(out,{recursive:true});
const hash=async p=>createHash('sha256').update(await readFile(root+p)).digest('hex');
const report={tier:'PRODUCTION_COMPONENT_NATIVE_CHROMIUM_LITERAL_INERT_PRODUCER_NOT_FULL_APP_HTTP_SSE',source:process.env.EXPLORER71_SOURCE||'UNSPECIFIED_SOURCE_NOT_BASELINE_PROOF',productSource:process.env.EXPLORER71_PRODUCT_SOURCE||null,seedSource:'37c3f97f6f47b5014a5dd9e6b6029fd0fcb4fefe',records,pageErrors,forbidden};
report.inputHashes=Object.fromEntries(await Promise.all(['src/work-shell.jsx','src/work-shell.css','src/shell/navigation-components.jsx','src/shell/runtime.jsx','src/workspace-explorer.jsx','src/navigation-details.jsx','src/work-landing.jsx','src/shell/navigation-resource-status.jsx','tests/explorer71-fixture.jsx','tests/explorer71-browser.mjs','tests/explorer71-edit-remainders.mjs'].map(async p=>[p,await hash(p)])));
// The outer admission guard owns inputs-before.json for the entire source/test
// graph. Keep this runner's smaller sample separate rather than overwriting it.
await writeFile(out+'/component-inputs-before.json',JSON.stringify(report.inputHashes,null,2));
const get=page=>page.evaluate(()=>window.fixture.read());
const patch=(page,value)=>page.evaluate(value=>window.fixture.patch(value),value);
const configure=(page,value)=>page.evaluate(value=>window.fixture.config(value),value);
async function pick(page,label,value){const loc=page.getByRole('combobox',{name:label,exact:true});await expect(loc).toBeVisible();const opts=await loc.locator('option').evaluateAll(xs=>xs.map(x=>x.value));const idx=opts.indexOf(value);assert.ok(idx>=0,value+' in '+JSON.stringify(opts));await loc.focus();await page.keyboard.press('Home');for(let i=0;i<idx;i++)await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');await expect(loc).toHaveValue(value);}
const lastAction=async(page,action)=>(await get(page)).calls.filter(c=>c.action===action).at(-1);
const expectPatch=async(page,key,value)=>assert.deepEqual((await lastAction(page,'view.update')).args.patch[key],value);
const navRecent=async(page,key,value)=>assert.deepEqual((await lastAction(page,'view.update')).args.patch.navRecentView[key],value);
async function run(id,classes,fn,config={},width=1440){
 if(filter&&!filter.includes(id))return;
 resourceCheckpoint('before-component-'+id);
 const row={id,classes,status:'RUNNING',width,checks:[]};records.push(row);let context,page;
 try{
  context=await browser.newContext({viewport:{width,height:900}});page=await context.newPage();
  page.setDefaultTimeout(4000);
  if(config.storageBlocked)await page.addInitScript(()=>Object.defineProperty(window,'sessionStorage',{configurable:true,get(){throw Error('Literal storage blocked')}}));
  await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin!==report.origin||u.pathname.startsWith('/api/')){forbidden.push({case:id,path:u.pathname});return route.abort()}return route.continue()});
  page.on('pageerror',e=>{pageErrors.push({id,message:e.message})});
  await page.goto(report.origin+'/explorer71',{waitUntil:'networkidle'});await page.waitForFunction(()=>!!window.fixture);
  await page.evaluate(config=>window.fixture.reset(config),config);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await fn(page,row);
  assert.equal(pageErrors.filter(e=>e.id===id).length,0,'pageErrors');assert.equal(forbidden.filter(e=>e.case===id).length,0,'forbidden');row.status='PASS';
 }catch(e){row.status='FAIL';row.error=e.stack||e.message;}
 finally{if(context){await context.close();row.contextClosed=true}}
 resourceCheckpoint('after-component-'+id);
}
try{
 vite=await startStaticPeer({root,out,kind:'component'});report.origin=vite.origin;report.compilerChildExitedBeforeBrowser=vite.compilerChildExited;
 browser=await chromium.launch({headless:true,executablePath:process.env.EXPLORER71_CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage','--renderer-process-limit=2']});
 await run('C03',['filterpageReset','explicitPage','globalAgeExcluded'],async(p,r)=>{
  await p.getByRole('searchbox',{name:'Search chats',exact:true}).fill('Report');await navRecent(p,'navFilter','Report');
  let v=(await lastAction(p,'view.update')).args.patch.navRecentView;assert.equal('navAge'in v,false);assert.equal('navChatPage'in v,false);
  await p.getByRole('button',{name:'Show more conversations',exact:true}).click();v=(await lastAction(p,'view.update')).args.patch.navRecentView;assert.equal(v.navChatPage.index,1);assert.equal(v.navFilter,'Report');r.checks.push(v);
 });
 await run('C07',['max500','empty','spaces','Unicode'],async(p,r)=>{const q=p.getByRole('searchbox',{name:'Search chats',exact:true});for(const text of ['seed','', '   ','café 東京🙂']){await q.fill(text);await navRecent(p,'navFilter',text);await expect(q).toHaveValue(text)}await q.fill('x'.repeat(501));assert.equal((await q.inputValue()).length,500);r.checks.push({maxLength:await q.getAttribute('maxlength'),actualLength:(await q.inputValue()).length});});
 await run('C08',['nonemptyEscape','emptyEscape','preserveSort'],async p=>{await pick(p,'Sort conversations','name');const q=p.getByRole('searchbox',{name:'Search chats',exact:true});await q.fill('abc');await q.press('Escape');await expect(q).toHaveValue('');await expect(q).toBeFocused();await expect(p.getByRole('combobox',{name:'Sort conversations',exact:true})).toHaveValue('name');await q.press('Escape');await expect(p.getByRole('region',{name:'Chat search',exact:true})).toBeVisible();});
 await run('C09',['clearquery','clearfilters','emptyAllClear'],async p=>{const q=p.getByRole('searchbox',{name:'Search chats',exact:true});await q.fill('abc');await p.getByRole('button',{name:'Clear search',exact:true}).click();await expect(q).toHaveValue('');await expect(q).toBeFocused();await p.getByText('Filters',{exact:true}).click();await pick(p,'Filter chats by location','managed');await p.getByRole('button',{name:'Clear filters',exact:true}).click();await navRecent(p,'navLocationFilter','all');await q.fill('none');await p.getByRole('button',{name:'Clear search and filters',exact:true}).click();const v=(await lastAction(p,'view.update')).args.patch.navRecentView;assert.equal(v.navFilter,'');assert.equal(v.navArchive,'active');assert.equal(v.navStatusFilter,'all');assert.equal(v.navLocationFilter,'all');await expect(q).toBeFocused();});
 await run('C10',['recent','workspace','status'],async(p,r)=>{for(const value of ['workspace','status','recent']){await pick(p,'Group conversations',value);const v=(await lastAction(p,'view.update')).args.patch.navRecentView;assert.equal(v.navGroup,value);assert.equal(v.navChatPage.group,value);assert.equal(v.navChatPage.index,0);r.checks.push(v);}});
 await run('C14',['activity','created','name'],async p=>{for(const value of ['created','name','activity']){await pick(p,'Sort conversations',value);await navRecent(p,'navSort',value);assert.equal('navChatPage'in (await lastAction(p,'view.update')).args.patch.navRecentView,false)}});
 await run('C16',['active','archived','all'],async p=>{await p.locator('.a-search-filters summary').click();for(const value of ['archived','all','active']){await pick(p,'Active or archived conversations',value);await navRecent(p,'navArchive',value);assert.equal((await get(p)).calls.filter(c=>c.action==='session.archive').length,0)}});
 await run('C18',['all','managed'],async p=>{await p.locator('.a-search-filters summary').click();for(const value of ['managed','all']){await pick(p,'Filter chats by location',value);await navRecent(p,'navLocationFilter',value);assert.equal((await get(p)).state.selectedWorkspaceId,'w')}});
 await run('C19',['all','attention','unread','working','waiting','paused','idle','clear'],async(p,r)=>{for(const [value,title] of [['attention','Needs you'],['unread','Ready for you'],['working','Working'],['waiting','Waiting'],['paused','Paused'],['idle','Pick up again'],['all','Overview']]){const b=p.getByRole('group',{name:'Filter work',exact:true}).getByRole('button',{name:new RegExp('^'+title)});await b.click();await navRecent(p,'navStatusFilter',value);await expect(b).toHaveAttribute('aria-pressed','true');r.checks.push({value,title:await b.getAttribute('title')})}assert.equal((await get(p)).calls.filter(c=>['attention.read','session.markUnread'].includes(c.action)).length,0);});
 await run('C20',['collapsedAX','queryNotActive','statusActive','explicitCollapse'],async p=>{const q=p.getByRole('searchbox',{name:'Search chats',exact:true});await q.fill('abc');const sum=p.locator('.a-search-filters summary');await expect(sum).toHaveText('Filters');await expect(p.getByRole('combobox',{name:'Filter chats by location'})).toHaveCount(0);await sum.click();await pick(p,'Filter chats by location','managed');await expect(sum).toHaveText('Filters · active');await sum.click();await expect(p.getByRole('combobox',{name:'Filter chats by location'})).toHaveCount(0);});
 await run('C29',['zero','one','many','pending','unavailable'],async(p,r)=>{const seed=(await get(p)).state.sidebarNavigation.search;for(const [n,text] of [[0,'0 chats'],[1,'1 chat'],[3,'3 chats']]){await p.evaluate(([page,n])=>window.fixture.setPage({...page,items:page.items.slice(0,n),total:n,pending:false,unavailable:false}),[seed,n]);await expect(p.locator('.a-search-result-summary [role=status]')).toHaveText(text);await expect(p.locator('.a-landing-chat-item')).toHaveCount(n);r.checks.push(text)}const page=(await get(p)).state.sidebarNavigation.search;for(const [extra,text] of [[{pending:true,unavailable:false},'Searching…'],[{pending:false,unavailable:true},'Search unavailable']]){await p.evaluate(([page,extra])=>window.fixture.setPage({...page,...extra}),[page,extra]);await expect(p.locator('.a-search-result-summary [role=status]')).toHaveText(text);await expect(p.getByRole('heading',{name:'No chats found',exact:true})).toHaveCount(0)}});
 await run('C33',['first','next','previous','onepage','focusNoDuplicate'],async p=>{const more=p.getByRole('button',{name:'Show more conversations',exact:true}),prev=p.getByRole('button',{name:'Show previous conversations',exact:true});await expect(prev).toBeDisabled();await more.click();await expect(more).toBeDisabled();assert.equal((await lastAction(p,'view.update')).args.patch.navRecentView.navChatPage.index,1);await prev.click();assert.equal((await lastAction(p,'view.update')).args.patch.navRecentView.navChatPage.index,0);await p.getByRole('button',{name:'Focus',exact:true}).click();await expect(p.getByRole('button',{name:'Show more conversations',exact:true})).toHaveCount(0);await expect(p.getByRole('navigation',{name:'Browse Focus items'})).toBeVisible();});
 await run('C58',['zero','rowDown','rowUp','rowEnter'],async p=>{const q=p.getByRole('searchbox',{name:'Search chats',exact:true});await q.focus();await p.keyboard.press('ArrowDown');const first=p.locator('.a-nav-chat-select').first();await expect(first).toBeFocused();await p.keyboard.press('ArrowUp');await expect(q).toBeFocused();await q.press('ArrowDown');const id=await first.locator('..').getAttribute('data-session-id');await p.keyboard.press('Enter');assert.equal((await lastAction(p,'session.select')).args.id,id);await q.fill('none');await q.press('ArrowDown');await expect(q).toBeFocused();});
 await run('W02',['recent','folders'],async p=>{for(const [title,value]of[['Browse folders','folders'],['Recent','recent']]){await p.getByRole('button',{name:title,exact:true}).click();await expectPatch(p,'navWorkspaceMode',value);await expect(p.getByRole('button',{name:title,exact:true})).toHaveAttribute('aria-pressed','true');assert.equal((await lastAction(p,'view.update')).args.patch.navWorkspacePage,1)}},{scene:'workspaces'});
 await run('W03',['active','archived','all'],async p=>{for(const value of ['archived','all','active']){await pick(p,'Workspace archive filter',value);const a=await lastAction(p,'view.update');assert.deepEqual(a.args.patch,{navWorkspaceArchive:value,navWorkspaceMode:'recent',navWorkspacePage:1})}},{scene:'workspaces'});
 await run('W04',['empty','spaces','Unicode','star','question','bracket','none'],async p=>{const q=p.getByRole('searchbox',{name:'Filter workspaces',exact:true});for(const text of ['', ' ','café東京','*Project*','Project?','[ab]','none']){await q.fill(text);if(!text)continue;await expectPatch(p,'navWorkspaceFilter',text);assert.equal((await lastAction(p,'view.update')).args.patch.navWorkspacePage,1);await expect(q).toHaveValue(text)}await expect(p.getByText('No matching workspaces.',{exact:true})).toBeVisible();},{scene:'workspaces',matchWorkspaceQuery:true});
 await run('W05',['heldA','heldB','oldFailureIgnored','currentRollback'],async p=>{const q=p.getByRole('searchbox',{name:'Filter workspaces',exact:true});await p.evaluate(()=>window.fixture.hold('view.update'));await q.fill('A');await q.fill('B');await p.evaluate(()=>window.fixture.release('view.update',{accepted:false,error:'A refused'},0));await expect(q).toHaveValue('B');await p.evaluate(()=>window.fixture.reject('view.update',0));await expect(q).toHaveValue('');},{scene:'workspaces'});
 await run('W08',['breadcrumb3','breadcrumb4','openclose','root','currentlocation'],async p=>{const crumbs=[{name:'/',path:'/'},{name:'a',path:'/a'},{name:'b',path:'/a/b'},{name:'c',path:'/a/b/c'}];await patch(p,{view:{navWorkspaceAncestorsOpen:false},workspaceExplorer:{mode:'folders',rows:[],breadcrumbs:crumbs,parentPath:'/a/b',page:1,pages:1,totalWorkspaces:2}});const t=p.getByRole('button',{name:'Show ancestor folders',exact:true});await expect(t).toHaveAttribute('aria-expanded','false');await t.click();await expect(t).toHaveAttribute('aria-expanded','true');await expect(p.getByRole('button',{name:'Browse /',exact:true})).toBeVisible();await p.getByRole('button',{name:'Browse /',exact:true}).click();await expectPatch(p,'navWorkspacePath','/');const last=p.getByRole('button',{name:'Browse /a/b/c',exact:true});await expect(last).toHaveAttribute('aria-current','location');},{scene:'workspaces'});
 await run('W09',['rootNull','POSIXParent','driveParent','UNCParent'],async p=>{for(const parentPath of [null,'/literal','C:\\literal','\\\\server\\share']){await patch(p,{workspaceExplorer:{mode:'folders',rows:[],breadcrumbs:[],parentPath,page:1,pages:1}});const b=p.getByRole('button',{name:'Go to parent workspace folder',exact:true});if(parentPath===null)await expect(b).toBeDisabled();else{await b.click();await expectPatch(p,'navWorkspacePath',parentPath)}}},{scene:'workspaces'});
 await run('W10',['recentHidden','filterHidden','foldersShown'],async p=>{await expect(p.getByRole('navigation',{name:'Workspace folder path'})).toHaveCount(0);await patch(p,{workspaceExplorer:{mode:'folders',filter:'x',rows:[],breadcrumbs:[],parentPath:'/',page:1,pages:1}});await expect(p.getByRole('navigation',{name:'Workspace folder path'})).toHaveCount(0);await patch(p,{workspaceExplorer:{mode:'folders',filter:'',rows:[],breadcrumbs:[{name:'literal',path:'/literal'}],parentPath:'/',page:1,pages:1}});await expect(p.getByRole('navigation',{name:'Workspace folder path'})).toBeVisible();},{scene:'workspaces'});
 await run('W12',['plainFolder','registeredRow'],async p=>{await patch(p,{workspaceExplorer:{mode:'folders',filter:'',rows:[{name:'Plain',path:'/literal/plain',canBrowse:true},{workspaceId:'w',name:'Registered',path:'/literal/project',chatCount:1}],breadcrumbs:[],page:1,pages:1}});await p.getByRole('button',{name:'Browse /literal/plain',exact:true}).click();await expectPatch(p,'navWorkspacePath','/literal/plain');assert.equal((await get(p)).calls.some(x=>['workspace.add','workspace.create','workspace.select'].includes(x.action)),false);},{scene:'workspaces'});
 await run('W13',['nestedDrill','noDrill'],async p=>{const row={workspaceId:'w',name:'Nested',path:'/literal/project',chatCount:1,canBrowse:true,descendantWorkspaceCount:2};await patch(p,{workspaceExplorer:{mode:'recent',rows:[row],page:1,pages:1}});const b=p.getByRole('button',{name:'Browse /literal/project',exact:true});await expect(b).toHaveAttribute('title','2 nested workspaces');await b.click();await expectPatch(p,'navWorkspacePath','/literal/project');await patch(p,{workspaceExplorer:{mode:'recent',rows:[{...row,canBrowse:false}],page:1,pages:1}});await expect(b).toHaveCount(0);},{scene:'workspaces'});
 await run('W17',['null','one','42','folder0','folder1'],async(p,r)=>{for(const [value,label] of [[null,'Chat count unavailable'],[1,'1 chat'],[42,'42 chats']]){await configure(p,{row:{workspaceId:'w',name:'Project',path:'/literal/project',chatCount:value}});await expect(p.getByRole('button',{name:'Open chats in /literal/project'}).getByLabel(label,{exact:true})).toBeVisible();r.checks.push({value,label})}for(const [count,label] of [[0,'0 workspaces'],[1,'1 workspace']]){await configure(p,{row:{name:'Plain',path:'/literal/plain',descendantWorkspaceCount:count}});await expect(p.getByRole('button',{name:'Browse /literal/plain',exact:true}).getByLabel(label,{exact:true})).toBeVisible();}},{scene:'workspace-row'},390);
 await run('W18',['negative','fraction','unsafe','NaN','validZero'],async(p,r)=>{for(const kind of ['negative','fraction','unsafe','nan','zero']){await p.evaluate(kind=>{const value=kind==='negative'?-1:kind==='fraction'?1.5:kind==='unsafe'?Number.MAX_SAFE_INTEGER+1:kind==='nan'?NaN:0;window.fixture.config({row:{workspaceId:'w',name:'Project',path:'/literal/project',chatCount:value}})},kind);await expect(p.getByLabel(kind==='zero'?'0 chats':'Chat count unavailable',{exact:true})).toBeVisible();r.checks.push(kind);}},{scene:'workspace-row'});
 await run('W19',['componentUnknownDetailsConsistencyNotCurrentProducerBug'],async p=>{await expect(p.getByText('Chat count unavailable',{exact:true})).toBeVisible();await p.getByRole('button',{name:'Details and actions for Project',exact:true}).click();const dlg=p.getByRole('dialog',{name:'Details for Project',exact:true});await expect(dlg).toBeVisible();const chats=dlg.locator('dt').filter({hasText:/^Chats$/}).locator('xpath=following-sibling::dd[1]');await expect(chats).toHaveText('Count unavailable');},{scene:'workspace-row',row:{workspaceId:'w',name:'Project',path:'/literal/project'}});
 await run('W23',['archive','restore'],async p=>{for(const archived of [false,true]){await configure(p,{row:{workspaceId:'w',name:'Project',path:'/literal/project',archived,chatCount:1}});await p.getByRole('button',{name:'Details and actions for Project',exact:true}).click();await p.getByRole('button',{name:archived?'Restore workspace':'Archive workspace',exact:true}).click();assert.deepEqual((await lastAction(p,archived?'workspace.restore':'workspace.archive')).args,{id:'w'})}},{scene:'workspace-row'});
 await run('W25',['PinTrue','UnpinFalse'],async p=>{for(const pinned of [false,true]){await configure(p,{row:{workspaceId:'w',name:'Project',path:'/literal/project',pinned,chatCount:1}});await p.getByRole('button',{name:'Details and actions for Project',exact:true}).click();await p.getByRole('button',{name:(pinned?'Unpin workspace ':'Pin workspace ')+'/literal/project',exact:true}).click();assert.deepEqual((await lastAction(p,'workspace.pin')).args,{id:'w',pinned:!pinned})}},{scene:'workspace-row'});
 await run('W27',['typedMixed','legacy','firstLastBounds'],async p=>{const row={workspaceId:'w',name:'Project',path:'/literal/project',pinned:true};await patch(p,{pinnedItemIds:['session:hidden','workspace:w','workspace:offpage']});await p.getByRole('button',{name:'Details and actions for Project',exact:true}).click();await p.getByRole('button',{name:'Move workspace up /literal/project',exact:true}).click();assert.deepEqual((await lastAction(p,'navigation.pinOrder')).args.ids,['workspace:w','session:hidden','workspace:offpage']);await patch(p,{pinnedItemIds:['workspace:w','session:hidden']});await expect(p.getByRole('button',{name:'Move workspace up /literal/project',exact:true})).toBeDisabled();await patch(p,{pinnedItemIds:['session:hidden','workspace:w']});await expect(p.getByRole('button',{name:'Move workspace down /literal/project',exact:true})).toBeDisabled();},{scene:'workspace-row',row:{workspaceId:'w',name:'Project',path:'/literal/project',pinned:true}});
 await run('W28',['nestedFalse','flatFalse','throw'],async p=>{await patch(p,{pinnedItemIds:['session:hidden','workspace:w','workspace:offpage']});await p.getByRole('button',{name:'Details and actions for Project',exact:true}).click();for(const type of ['nested','flat','throw']){await p.evaluate(()=>window.fixture.hold('navigation.pinOrder'));await p.getByRole('button',{name:'Move workspace up /literal/project',exact:true}).click();if(type==='throw')await p.evaluate(()=>window.fixture.reject('navigation.pinOrder'));else await p.evaluate(type=>window.fixture.release('navigation.pinOrder',type==='nested'?{accepted:true,result:{accepted:false,error:'Literal nested denied'}}:{accepted:false,error:'Literal denied'}),type);await expect(p.getByRole('alert')).toContainText(type==='nested'?'Literal nested denied':type==='flat'?'Literal denied':'Literal failed');}},{scene:'workspace-row',row:{workspaceId:'w',name:'Project',path:'/literal/project',pinned:true}});
 await run('W29',['renameEntry','removeEntry','noEditAbsent'],async p=>{for(const [label,mode]of[['Rename','rename'],['Remove workspace','remove']]){await p.getByRole('button',{name:'Details and actions for Project',exact:true}).click();await p.getByRole('button',{name:label,exact:true}).click();assert.deepEqual((await lastAction(p,'view.update')).args.patch.workspaceDraft,{mode,id:'w',name:'Project'})}await configure(p,{noEdit:true});await p.getByRole('button',{name:'Details and actions for Project',exact:true}).click();await expect(p.getByRole('button',{name:'Rename',exact:true})).toHaveCount(0);await expect(p.getByRole('button',{name:'Remove workspace',exact:true})).toHaveCount(0);},{scene:'workspace-row'});
 await run('W30',['catalog0','catalog1','catalog2','catalog3000'],async p=>{await p.getByRole('button',{name:'Details and actions for Project',exact:true}).click();for(const n of [0,1,2,3000]){await patch(p,{library:{bounded:true,workspaceCount:n}});const b=p.getByRole('button',{name:'Remove workspace',exact:true});if(n<2)await expect(b).toBeDisabled();else await expect(b).toBeEnabled();}},{scene:'workspace-row'});
 await run('W43',['firstMiddleLast','pageLabels','singlePage'],async p=>{await patch(p,{workspaceExplorer:{mode:'recent',rows:[{workspaceId:'w',name:'Project',path:'/literal/project',chatCount:1}],page:1,pages:3,totalRows:3}});const prev=p.getByRole('button',{name:'Show previous workspace folders',exact:true}),next=p.getByRole('button',{name:'Show more workspace folders',exact:true});await expect(prev).toBeDisabled();await next.click();await expectPatch(p,'navWorkspacePage',2);await expect(p.getByText('Page 2 of 3',{exact:true})).toBeVisible();await next.click();await expect(next).toBeDisabled();await prev.click();await expectPatch(p,'navWorkspacePage',2);await patch(p,{workspaceExplorer:{mode:'recent',rows:[],page:1,pages:1}});await expect(next).toHaveCount(0);},{scene:'workspaces'});
 for(const [id,resource] of [['C28','sidebarSearch'],['W41','workspaceExplorer']])await run(id,['doubleRetry','currentError','oldQueryIgnored','currentQuerySettles'],async(p,r)=>{
  const label=resource==='sidebarSearch'?'Retry chat search':'Retry workspaces',retry=p.getByRole('button',{name:label,exact:true});
  await p.evaluate(()=>window.fixture.hold('fixture.refresh'));await retry.click();await expect(retry).toBeDisabled();
  const before=(await get(p)).calls.filter(x=>x.action==='fixture.refresh').length;await retry.evaluate(b=>b.click());assert.equal((await get(p)).calls.filter(x=>x.action==='fixture.refresh').length,before);
  const view=resource==='sidebarSearch'?{navRecentView:{navFilter:'new exact query'}}:{navWorkspaceFilter:'new exact path query'};
  await patch(p,{view});await expect(retry).toBeEnabled();await retry.click();await expect(retry).toBeDisabled();
  await p.evaluate(()=>window.fixture.release('fixture.refresh',{accepted:true},0));await expect(retry).toBeDisabled();
  await p.evaluate(()=>window.fixture.reject('fixture.refresh',0));await expect(retry).toBeEnabled();await expect(p.getByRole('alert')).toContainText('Literal failed fixture.refresh');
  r.checks.push({resource,oldCompletionDidNotClearNewFlight:true,view});
 },{scene:'retry',resource,pending:{[resource]:{status:'retry'}}});
 await run('C34',['samePage','crossPage','lastStartAgain','nativeFocus'],async p=>{
  await p.getByRole('button',{name:'Focus',exact:true}).click();await expect(p.locator('.a-landing-chat-item')).toHaveCount(1);
  const next=p.getByRole('button',{name:'Next Focus item',exact:true});const before=(await get(p)).calls.length;
  await next.click();await expect(p.getByRole('navigation',{name:'Browse Focus items'})).toContainText('2 of 65');
  assert.equal((await get(p)).calls.length,before,'same-page reading must be local');
  for(let i=2;i<40;i++)await next.click();await next.click();
  await expect(p.getByRole('navigation',{name:'Browse Focus items'})).toContainText('41 of 65');await expect(next).toBeFocused();
  assert.equal((await lastAction(p,'view.update')).args.patch.navRecentView.navChatPage.index,1);
  for(let i=41;i<65;i++)await next.click();const again=p.getByRole('button',{name:'Start Focus pass again',exact:true});await again.click();
  await expect(p.getByRole('navigation',{name:'Browse Focus items'})).toContainText('1 of 65');assert.equal((await lastAction(p,'view.update')).args.patch.navRecentView.navChatPage.index,0);
 });
 await run('C35',['layoutChoice','sessionRemount','invalidStorage','queryCursorReset'],async p=>{
  await p.getByRole('button',{name:'Focus',exact:true}).click();await p.getByRole('button',{name:'Next Focus item',exact:true}).click();
  const raw=await p.evaluate(()=>sessionStorage.getItem('amplifier.work-pass.v1:chats'));assert.ok(JSON.parse(raw).id);
  await p.reload();await expect(p.locator('[data-landing=chats]')).toHaveAttribute('data-view','focus');await expect(p.getByRole('navigation',{name:'Browse Focus items'})).toContainText('2 of 65');
  await p.getByRole('searchbox',{name:'Search chats',exact:true}).fill('Report 00');await expect(p.getByRole('navigation',{name:'Browse Focus items'})).toContainText('1 of 9');
 });
 for(const [id,scene]of[['C36','chats'],['W46','workspaces']])await run(id,['minimal','standard','detailed','appearance','focus','brief','studio','Escape','reset'],async p=>{
  const open=p.getByRole('button',{name:'View appearance',exact:true});await open.click();
  for(const [name,level]of[['Focused','minimal'],['Balanced','standard'],['Detailed','detailed']]){
   await p.getByRole('button',{name,exact:true}).click();assert.deepEqual((await lastAction(p,'fixture.presentation')).args,{interfaceDetail:level,executionDetail:level});
  }
  for(const mode of ['appearance','focus','brief','studio']){await pick(p,'Starting work view',mode);assert.deepEqual((await lastAction(p,'fixture.presentation')).args,{workStartView:mode})}
  await p.getByRole('button',{name:'Go to starting view',exact:true}).click();await expect(open).toBeFocused();await expect(p.getByRole('region',{name:'View appearance',exact:true})).toHaveCount(0);
  await open.click();await open.press('Escape');await expect(open).toBeFocused();
 },{scene});
 for(const [id,resource]of[['C28-ABA','sidebarSearch'],['W41-ABA','workspaceExplorer']])await run(id,['sameDemandQueryA-B-A','uniqueOldPromise','oldErrorNoBusyRelease'],async p=>{
  const retry=p.getByRole('button',{name:resource==='sidebarSearch'?'Retry chat search':'Retry workspaces',exact:true});
  const q=value=>resource==='sidebarSearch'?{navRecentView:{navFilter:value}}:{navWorkspaceFilter:value};
  await patch(p,{view:q('A')});await p.evaluate(()=>window.fixture.hold('fixture.refresh'));await retry.click();
  await patch(p,{view:q('B')});await expect(retry).toBeEnabled();await retry.click();
  await patch(p,{view:q('A')});await expect(retry).toBeEnabled();await retry.click();await expect(retry).toBeDisabled();
  await p.evaluate(()=>window.fixture.reject('fixture.refresh',0));await expect(retry).toBeDisabled();await expect(p.getByRole('alert')).not.toContainText('Literal failed');
  await p.evaluate(()=>window.fixture.release('fixture.refresh',{accepted:true},0));await expect(retry).toBeDisabled();
  await p.evaluate(()=>window.fixture.release('fixture.refresh',{accepted:true},0));await expect(retry).toBeEnabled();
 },{scene:'retry',resource,pending:{[resource]:{status:'retry'}}});
 await run('C43',['nestedFalse','throw','lateOtherChat'],async p=>{
  const btn=()=>p.getByRole('button',{name:'Pin Same name',exact:true});await p.evaluate(()=>window.fixture.hold('session.pin'));await btn().click();
  await p.evaluate(()=>window.fixture.release('session.pin',{accepted:true,result:{accepted:false,error:'Nested pin denied'}}));await expect(p.getByRole('alert')).toContainText('Nested pin denied');
  await btn().click();await p.evaluate(()=>window.fixture.reject('session.pin'));await expect(p.getByRole('alert')).toContainText('Literal failed');
  await btn().click();await configure(p,{detailId:'c1'});await expect(p.getByRole('heading',{name:'Report 001',exact:true})).toBeVisible();await p.evaluate(()=>window.fixture.release('session.pin',{accepted:true}));assert.equal((await get(p)).calls.filter(x=>x.action==='fixture.close').length,0);
 },{scene:'details'});
 await run('C46',['empty','whitespace','trim','max200','busyCancel','refusalRetains'],async p=>{
  await p.getByRole('button',{name:'Rename Same name',exact:true}).click();const input=p.getByRole('textbox',{name:'New name for Same name',exact:true});
  await input.fill(' ');await expect(p.getByRole('button',{name:'Save conversation name'})).toBeDisabled();
  await input.fill('x'.repeat(201));assert.equal((await input.inputValue()).length,200);
  await input.fill('  café 東京  ');await p.evaluate(()=>window.fixture.hold('session.rename'));await p.getByRole('button',{name:'Save conversation name'}).click();
  assert.deepEqual((await lastAction(p,'session.rename')).args,{id:'c0',title:'café 東京'});await expect(p.getByRole('button',{name:'Cancel conversation rename'})).toBeDisabled();
  await p.evaluate(()=>window.fixture.release('session.rename',{accepted:false,error:'Literal rename refused'}));await expect(p.getByRole('alert')).toContainText('Literal rename refused');await expect(input).toHaveValue('  café 東京  ');
 },{scene:'details'});
 await run('C49',['markUnread','attentionRead','missingCoverageBlocked','refusalRetained'],async p=>{
  const mark=p.getByRole('button',{name:'Mark unread',exact:true});await mark.click();assert.deepEqual((await lastAction(p,'session.markUnread')).args,{id:'c0'});
  await patch(p,{attention:{sessions:{c0:1},items:[{id:'completion:c0',sessionId:'c0',fingerprint:'literal-fp',read:false}]}});
  await p.getByRole('button',{name:'Mark read',exact:true}).click();const a=await lastAction(p,'attention.read');assert.deepEqual(a.args.ids,['completion:c0']);assert.deepEqual(a.args.fingerprints,{'completion:c0':'literal-fp'});
  await patch(p,{attention:{sessions:{c0:1},items:[{id:'unread:c0',sessionId:'c0',fingerprint:'literal-new-fp',read:false}]}});
  await configure(p,{rejectAction:'attention.read',throwAction:true});await p.getByRole('button',{name:'Mark read',exact:true}).click();await expect(p.getByRole('alert')).toContainText('Literal refused attention.read');
 },{scene:'details',state:{library:{bounded:false}}});
 for(const [id,scene,label]of[['C51','details','Copy session id'],['W49','workspace-details','Copy full workspace path']])await run(id,['copySuccess','permissionDenied','valueChange'],async(p,r)=>{
  await p.evaluate(()=>{window.clipboardCalls=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.clipboardCalls.push(value);if(window.clipboardFail)throw Error('Literal clipboard denied')}}})});
  await p.getByRole('button',{name:label,exact:true}).click();await expect(p.getByRole('status').filter({hasText:/^Copied$/})).toBeVisible();
  assert.equal((await p.evaluate(()=>window.clipboardCalls)).at(-1),scene==='details'?'c0':'/literal/project');
  await p.evaluate(()=>window.clipboardFail=true);await p.getByRole('button',{name:label,exact:true}).click();await expect(p.getByRole('status').filter({hasText:'Select the text and copy it manually.'})).toBeVisible();
  r.checks.push({clipboard:'explicit in-memory test double; zero OS permission/copy API qualification'});
 },{scene});
 await run('C54',['managedReviewOnly','workspaceAbsent','parentAbsent'],async p=>{
  const initial=(await get(p)).state.sessions[0];await patch(p,{sessions:[{...initial,location:{kind:'managed'}}]});
  await p.getByRole('button',{name:'Delete Same name',exact:true}).click();assert.deepEqual((await lastAction(p,'view.update')).args.patch.workspaceDraft,{mode:'chat-delete',id:'c0',name:'Same name'});
  assert.equal((await get(p)).calls.some(x=>x.action==='session.delete'),false);
  await patch(p,{sessions:[{...initial,location:{kind:'workspace'}}],view:{workspaceDraft:{}}});await expect(p.getByRole('button',{name:'Delete Same name',exact:true})).toHaveCount(0);
  await patch(p,{sessions:[{...initial,location:{kind:'managed'},parentId:'parent'}]});await expect(p.getByRole('button',{name:'Delete Same name',exact:true})).toHaveCount(0);
 },{scene:'details'});
 await run('C63',['single','unavailable','multi','hasMore','disclosure','exactLink'],async p=>{
  const chat=(await get(p)).state.sessions[0],target={sessionId:'target-a',title:'Dependency café 東京',available:true,phase:'waiting',status:'idle'};
  await patch(p,{navigationActivityById:{c0:{kind:'waiting',label:'Waiting',waiting:{phase:'waiting',targets:[target]}}}});
  await p.getByRole('button',{name:'Dependency café 東京',exact:true}).click();assert.deepEqual((await lastAction(p,'session.select')).args,{id:'target-a'});
  await patch(p,{navigationActivityById:{c0:{kind:'waiting',label:'Waiting',waiting:{phase:'waiting',targets:[{...target,available:false}, {...target,sessionId:'target-b',title:'Other target',status:'error',phase:'interrupted'}],hasMore:true}}}});
  const summary=p.locator('.a-dependency-content summary');await expect(summary).toBeVisible();await summary.focus();await p.keyboard.press('Space');
  await expect(p.getByText('(unavailable)',{exact:true})).toBeVisible();await expect(p.getByRole('button',{name:'Dependency café 東京',exact:true})).toHaveCount(0);await p.getByRole('button',{name:'Other target',exact:true}).click();assert.equal((await lastAction(p,'session.select')).args.id,'target-b');
  await expect(p.getByText('Showing the first saved dependency references. More references are not shown.',{exact:true})).toBeVisible();
 },{scene:'details'});
 await run('C64',['reviewPending','singleFlight','refusal'],async p=>{
  await patch(p,{attention:{sessions:{c0:1},items:[{id:'session:c0',sessionId:'c0',fingerprint:'error-fp',read:false}]}});
  await p.evaluate(()=>window.fixture.hold('attention.read'));const b=p.getByRole('button',{name:'Mark error reviewed',exact:true});await b.click();await expect(p.getByRole('button',{name:'Marking reviewed…',exact:true})).toBeDisabled();
  assert.equal((await get(p)).calls.filter(x=>x.action==='attention.read').length,1);await p.evaluate(()=>window.fixture.reject('attention.read'));await expect(p.getByRole('alert')).toContainText('Literal failed attention.read');
 },{scene:'details'});
 await run('C65',['configurationBusy','policyOn','policyOff','dirtyBlocked','unblock'],async p=>{
  const initial=(await get(p)).state.sessions[0];await patch(p,{sessions:[{...initial,configurationBusy:true,autoName:false}]});await p.getByRole('button',{name:'Rename Same name',exact:true}).click();
  const auto=p.getByRole('button',{name:'Auto name now',exact:true});await expect(auto).toBeDisabled();await expect(p.getByText(/Future automatic naming stays off/)).toBeVisible();await expect(p.getByText(/Finish changing the conversation configuration first/)).toBeVisible();
  await patch(p,{sessions:[{...initial,configurationBusy:false,autoName:true}]});await expect(auto).toBeEnabled();await auto.click();assert.equal((await lastAction(p,'session.naming')).args.regenerate,true);
 },{scene:'details'});
 await run('W14',['duplicatePaths','selectedOnlyWorkspaceView','showPaths'],async p=>{
  const buttons=p.getByRole('button',{name:/^Open chats in /});await expect(buttons).toHaveCount(2);assert.notEqual(await buttons.nth(0).getAttribute('aria-label'),await buttons.nth(1).getAttribute('aria-label'));
  for(const b of await buttons.all())await expect(b).toHaveAttribute('aria-pressed','false');
  await patch(p,{settings:{workspaces:{showPaths:true}}});await expect(p.locator('[data-workspace-id=w] .a-workspace-result-path')).toContainText('/literal/project');
 },{scene:'workspaces'});
 await run('W20',['attention','working','waiting','unread','paused','idle','priority'],async p=>{
  for(const [props,text]of[[{activityCounts:{attention:2,working:3}},'2 chats need attention'],[{activityCounts:{working:3}},'3 chats working'],[{activityCounts:{waiting:1}},'1 chats waiting'],[{unread:2},'2 chats with unread activity'],[{activityCounts:{paused:1}},'1 chats paused'],[{},'1 chat']]){
   await configure(p,{row:{workspaceId:'w',name:'Project',path:'/literal/project',chatCount:1,...props}});await expect(p.locator('.a-landing-status')).toHaveText(text);
  }
 },{scene:'workspace-row'});
 await run('W35',['emptyRequired','max200Unicode','exactRename','retainedRefusal','safeCancel'],async p=>{
  await patch(p,{view:{workspaceDraft:{mode:'rename',id:'w',name:'Original'}}});const input=p.getByRole('textbox',{name:'Name',exact:true});
  await input.fill('');await p.getByRole('button',{name:'Save name',exact:true}).click();assert.equal((await get(p)).calls.filter(x=>x.action==='workspace.rename').length,0);
  await input.fill('é'.repeat(201));assert.equal((await input.inputValue()).length,200);await input.fill('Workspace 東京');
  await p.evaluate(()=>window.fixture.hold('workspace.rename'));await p.getByRole('button',{name:'Save name',exact:true}).click();await expect(input).toBeDisabled();
  assert.deepEqual((await lastAction(p,'workspace.rename')).args,{id:'w',name:'Workspace 東京'});
  await p.evaluate(()=>window.fixture.release('workspace.rename',{accepted:false,error:'Literal workspace rename refused'}));await expect(p.getByRole('alert')).toContainText('Literal workspace rename refused');await expect(input).toHaveValue('Workspace 東京');
  await p.getByRole('button',{name:'Cancel navigation edit',exact:true}).click();await expect(input).toHaveCount(0);
 },{scene:'workspaces'});
 await run('W40',['coldPending','sharedHistoryNoFalseEmpty','retainedQuietRefresh'],async p=>{
  await patch(p,{workspaceExplorer:{mode:'recent',rows:[],page:1,pages:1,totalRows:0,totalWorkspaces:0},navigationResourcePending:{workspaceExplorer:{status:'pending'}}});
  await expect(p.getByText('No workspaces yet. You can still start a chat.',{exact:true})).toHaveCount(0);await expect(p.getByText('Loading workspaces…',{exact:true})).toBeVisible();
  await patch(p,{navigationResourcePending:{},sharedHistory:{loading:true}});await expect(p.getByText('No workspaces yet. You can still start a chat.',{exact:true})).toHaveCount(0);
  await patch(p,{sharedHistory:{},workspaceExplorer:{mode:'recent',rows:[{workspaceId:'w',name:'Retained',path:'/literal/project',chatCount:1}],page:1,pages:1,totalRows:1},navigationResourcePending:{workspaceExplorer:{status:'pending'}}});
  await expect(p.getByRole('button',{name:'Open chats in /literal/project',exact:true})).toBeVisible();await expect(p.locator('p[role=status]').filter({hasText:'Loading workspaces…'})).toHaveCount(0);
 },{scene:'workspaces'});
 await run('W44',['FocusOneRow','oneToZeroPageConversion','StartAgain','pathFallback'],async p=>{
  await patch(p,{workspaceExplorer:{mode:'recent',rows:[{workspaceId:'w',name:'A',path:'/literal/a',chatCount:1},{workspaceId:'other',name:'B',path:'/literal/b',chatCount:1}],page:1,pages:2,totalRows:3,start:0,end:2}});
  await p.getByRole('button',{name:'Focus',exact:true}).click();await expect(p.locator('.a-landing-workspace')).toHaveCount(1);
  const next=p.getByRole('button',{name:'Next Focus item',exact:true});await next.click();await expect(p.getByRole('navigation',{name:'Browse Focus items'})).toContainText('2 of 3');await next.click();await expectPatch(p,'navWorkspacePage',2);
  await patch(p,{workspaceExplorer:{mode:'recent',rows:[{name:'C',path:'/literal/c',descendantWorkspaceCount:0}],page:2,pages:2,totalRows:3,start:2,end:3}});
  await expect(p.getByRole('button',{name:'Browse /literal/c',exact:true})).toBeVisible();await p.getByRole('button',{name:'Start Focus pass again',exact:true}).click();await expectPatch(p,'navWorkspacePage',1);
 },{scene:'workspaces'});
 await run('W45',['layoutIdentity','queryKeyReset','returnStoredFocus'],async p=>{
  await p.getByRole('button',{name:'Focus',exact:true}).click();await p.getByRole('button',{name:'Next Focus item',exact:true}).click();const saved=await p.evaluate(()=>JSON.parse(sessionStorage.getItem('amplifier.work-pass.v1:workspaces')));assert.ok(saved.id);
  assert.equal(await p.evaluate(()=>sessionStorage.getItem('amplifier.work-pass.v1:chats')),null);
  await p.reload();await p.evaluate(()=>window.fixture.reset({scene:'workspaces'}));await expect(p.locator('[data-landing=workspaces]')).toHaveAttribute('data-view','focus');
  await p.getByRole('searchbox',{name:'Filter workspaces',exact:true}).fill('other-query');const now=await p.evaluate(()=>JSON.parse(sessionStorage.getItem('amplifier.work-pass.v1:workspaces')));assert.notEqual(now.key,saved.key);assert.equal(now.index,0);
 },{scene:'workspaces'});
 for(const [id,scene]of[['C57','chats'],['W45-reading','workspaces']])await run(id,['readyReadingPosition','identityStorage','queryReset'],async(p,r)=>{
  const pane=p.locator('[data-part=work-browser]');await pane.evaluate(el=>{el.style.height='240px';el.style.overflow='auto';const spacer=document.createElement('div');spacer.style.height='1200px';spacer.dataset.testReadingSpacer='true';el.append(spacer);el.scrollTop=180;el.dispatchEvent(new Event('scroll'))});
  await p.waitForTimeout(250);const key='amplifier.work-reading.v1:'+scene;const s=await p.evaluate(k=>JSON.parse(sessionStorage.getItem(k)),key);assert.equal(s.top,180);r.checks.push({key,top:s.top});
  await p.getByRole('button',{name:'Studio',exact:true}).click();await expect.poll(()=>pane.evaluate(el=>el.scrollTop)).toBe(0);
 },{scene});
 await run('C38',['duplicateExactIDs','managedExternalSubtitle','showFullPath','notCurrentInBrowse'],async p=>{
  const old=(await get(p)).state.sessions[0],long='Long café 東京 '.repeat(15);
  await patch(p,{sessions:[{...old,title:long,id:'c0'},{...old,title:long,id:'c1',workspaceId:'other',workspaceName:'Other',workspace:'/literal/other',externalAgent:{id:'inert-external'}},{...old,id:'managed',title:'Managed',workspaceId:null,location:{kind:'managed'},workspace:'/managed/files'}]});
  const duplicates=p.getByRole('button',{name:long,exact:true});await expect(duplicates).toHaveCount(2);for(const b of await duplicates.all())assert.equal(await b.getAttribute('aria-current'),null);
  await duplicates.nth(1).click();assert.equal((await lastAction(p,'session.select')).args.id,'c1');await expect(p.locator('[data-session-id=managed] .a-nav-chat-workspace')).toHaveText('No workspace');
  await patch(p,{settings:{workspaces:{showPaths:true}}});await expect(p.locator('[data-session-id=c1] .a-nav-chat-workspace')).toHaveText('/literal/other');
 });
 for(const [id,scene,button]of[['C40','chats','Details and actions for Same name'],['W22','workspaces','Details and actions for Project']])await run(id,['nativeLock','EscapeReturn','outsideDismiss','activityNoIdentityDismiss'],async p=>{
  const trigger=p.getByRole('button',{name:button,exact:true}).first();await trigger.focus();await p.keyboard.press('Enter');const dlg=p.getByRole('dialog').filter({hasText:scene==='chats'?'Chat details':'Workspace details'});await expect(dlg).toBeVisible();
  assert.equal((await get(p)).calls.some(x=>['session.select','workspace.select'].includes(x.action)),false);
  await patch(p,{attention:{sessions:{},items:[]}});await expect(dlg).toBeVisible();await p.keyboard.press('Escape');await expect(dlg).toHaveCount(0);await expect(trigger).toBeFocused();
  await trigger.click();await p.locator('#outside-after').click();await expect(dlg).toHaveCount(0);await expect(p.locator('#outside-after')).toBeFocused();
 },{scene},1440);
 for(const [id,scene]of[['C59','chats'],['W52','workspaces']])for(const layout of ['brief','studio','focus'])await run(id+'-'+layout,['320FirstMountText2x','spacing','eachNewTarget','realScrollOwner','AXNames','longDuplicates',layout],async(p,r)=>{
  if(scene==='chats'){
   const state=(await get(p)).state;const title='Long café 東京 '+ 'repeated words '.repeat(12);
   await patch(p,{sessions:state.sessions.map((x,i)=>i<2?{...x,title,workspaceName:i?'Other same-name workspace':'Primary same-name workspace'}:x)});
  }else{
   await patch(p,{workspaceExplorer:{mode:'folders',filter:'',rows:[{workspaceId:'w',name:'Project',customName:'Duplicate café 東京',path:'/literal/'+ 'long-folder/'.repeat(12)+'one',chatCount:1},{workspaceId:'other',name:'Project',customName:'Duplicate café 東京',path:'/literal/'+ 'long-folder/'.repeat(12)+'two',chatCount:42}],breadcrumbs:[{name:'literal',path:'/literal'},{name:'deep',path:'/literal/deep'}],parentPath:'/literal',page:1,pages:1,totalRows:2,totalWorkspaces:2}});
  }
  // Treat every text-bearing control/label/leaf, including future mounts, from its own untouched size.
  const baseline=await p.locator('button,input,select,summary,label,h1,h2,h3,p,small,dt,dd,code,span').evaluateAll(xs=>xs.filter(x=>x.getClientRects().length).map(x=>({tag:x.tagName,name:x.getAttribute('aria-label')||x.textContent.trim().slice(0,70),px:parseFloat(getComputedStyle(x).fontSize)})));
  await p.evaluate(()=>{
   const original=new Map();window.textSamples=[];
   const targets='button,input,select,summary,label,h1,h2,h3,p,small,dt,dd,code,span';
   const apply=()=>{
    const fresh=[...document.querySelectorAll(targets)].filter(el=>el.closest('#amp-one')&&!original.has(el)&&el.getClientRects().length);if(!fresh.length)return;
    // Measure all new targets in the untreated tree, not after doubling an ancestor.
    const treated=new Map([...original.keys()].filter(el=>el.isConnected).map(el=>[el,el.getAttribute('style')]));
    for(const [el,record]of original)if(el.isConnected){if(record.style===null)el.removeAttribute('style');else el.setAttribute('style',record.style)}
    const measurements=fresh.map(el=>[el,{px:parseFloat(getComputedStyle(el).fontSize),style:el.getAttribute('style')}]);
    for(const [el,style]of treated){if(style===null)el.removeAttribute('style');else el.setAttribute('style',style)}
    for(const [el,record]of measurements){original.set(el,record);el.style.setProperty('font-size',record.px*2+'px','important');el.style.setProperty('line-height','1.5','important');el.style.setProperty('letter-spacing','0.12em','important');el.style.setProperty('word-spacing','0.16em','important');window.textSamples.push({tag:el.tagName,name:el.getAttribute('aria-label')||el.textContent.trim().slice(0,70),baseline:record.px,after:parseFloat(getComputedStyle(el).fontSize)})}
   };
   apply();new MutationObserver(apply).observe(document.getElementById('amp-one'),{childList:true,subtree:true});window.applyTextSamples=apply;
  });
  if(scene==='chats')await p.locator('.a-search-filters summary').click();
  const trigger=p.getByRole('button',{name:/^Details and actions for /}).first();await trigger.scrollIntoViewIfNeeded();await trigger.click();
  const dlg=p.getByRole('dialog');await expect(dlg).toBeVisible();await p.evaluate(()=>window.applyTextSamples());const samples=await p.evaluate(()=>window.textSamples);assert.ok(samples.length>0);assert.ok(samples.every(x=>x.after>=x.baseline*1.99));
  const newDlg=await dlg.locator('button,dt,dd,h3,code').count();assert.ok(newDlg>0);const ax=await dlg.ariaSnapshot();assert.ok(ax.includes(scene==='chats'?'Chat details':'Workspace details'));
  for(const button of await dlg.getByRole('button').all()){if(await button.isDisabled())continue;await button.scrollIntoViewIfNeeded();await button.focus();await expect(button).toBeFocused();}
  const scroll=await p.evaluate(()=>[...document.querySelectorAll('#amp-one,[data-part=work-browser],[role=dialog]')].map(el=>({name:el.getAttribute('aria-label')||el.id||el.dataset.part,width:el.clientWidth,scrollWidth:el.scrollWidth,overflow:getComputedStyle(el).overflowY,height:el.clientHeight,scrollHeight:el.scrollHeight})));
  const overflowTargets=await p.locator('#amp-one *').evaluateAll(xs=>xs.filter(x=>x.getClientRects().length&&x.scrollWidth>x.clientWidth+2&&x.clientWidth>0).map(x=>({tag:x.tagName,class:x.className,name:x.getAttribute('aria-label'),w:x.clientWidth,sw:x.scrollWidth})).slice(0,30));
  r.checks.push({baselineTargets:baseline.length,treated:samples,scroll,dialogAX:ax,overflowTargets});
  assert.ok(scroll.every(x=>x.scrollWidth<=x.width+2),'Ordinary horizontal loss after independent text treatment: '+JSON.stringify(scroll));
  await p.keyboard.press('Escape');await expect(trigger).toBeFocused();
 },{scene,layout},320);
 await run('W05-ABA',['A-B-A-oldRefusal','selectedWorkspaceReset','missingReceipt'],async p=>{
  const q=p.getByRole('searchbox',{name:'Filter workspaces',exact:true});await p.evaluate(()=>window.fixture.hold('view.update'));
  await q.fill('A');await q.fill('B');await q.fill('A');await p.evaluate(()=>window.fixture.release('view.update',{accepted:false,error:'old A rejected'},0));
  await expect(q).toHaveValue('A');await p.evaluate(()=>window.fixture.release('view.update',{accepted:true},0));await expect(q).toHaveValue('A');
  await p.evaluate(()=>window.fixture.release('view.update',{accepted:true},0));await expect(q).toHaveValue('A');
 },{scene:'workspaces'});
 for(const [id,scene,label,next]of[['C51-stale','details','Copy session id','c1'],['W49-stale','workspace-details','Copy full workspace path','/literal/other']])await run(id,['heldClipboard','valueChange','oldCompletionNoNotice'],async p=>{
  await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:value=>new Promise(resolve=>{window.clipHeld={value,resolve}})}}));
  await p.getByRole('button',{name:label,exact:true}).click();
  if(scene==='details')await configure(p,{detailId:next});else await configure(p,{row:{workspaceId:'other',name:'Other',path:next,chatCount:0}});
  await expect(p.locator('.a-navigation-copy code').first()).toHaveText(next);
  await p.evaluate(()=>window.clipHeld.resolve());await expect(p.getByRole('status').filter({hasText:/^Copied$/})).toHaveCount(0);
 },{scene});
 await run('W51',['TabShiftTabSearch','rowEnterNoSelectExecution','detailsEnterEscape'],async p=>{
  const q=p.getByRole('searchbox',{name:'Filter workspaces',exact:true});await q.focus();await p.keyboard.press('Tab');
  const first=p.getByRole('button',{name:'Open chats in /literal/project',exact:true});await expect(first).toBeFocused();await p.keyboard.press('Shift+Tab');await expect(q).toBeFocused();
  const d=p.getByRole('button',{name:'Details and actions for Project',exact:true}).first();await d.focus();await p.keyboard.press('Enter');await expect(p.getByRole('dialog')).toBeVisible();await p.keyboard.press('Escape');await expect(d).toBeFocused();
  assert.equal((await get(p)).calls.some(x=>['session.select','workspace.select'].includes(x.action)),false);
 },{scene:'workspaces'},390);
 await run('W53',['missingRegistrationRetained','plainFolderNoAdd','noImplicitScopeWrite'],async p=>{
  const rows=[{workspaceId:'w',name:'Missing',path:'/literal/missing',available:false,chatCount:0},{name:'Unregistered',path:'/literal/unregistered',canBrowse:true,descendantWorkspaceCount:0}];
  await patch(p,{workspaceExplorer:{mode:'folders',rows,page:1,pages:1,filter:'',parentPath:'/',breadcrumbs:[]},workspaces:[{id:'w',name:'Missing',path:'/literal/missing',available:false}]});
  await expect(p.getByRole('button',{name:'Open chats in /literal/missing',exact:true})).toBeVisible();await p.getByRole('button',{name:'Browse /literal/unregistered',exact:true}).click();
  const s=await get(p);assert.equal(s.state.workspaces[0].available,false);assert.equal(s.state.workspaces.length,1);assert.equal(s.calls.some(x=>['workspace.add','workspace.create','workspace.remove','workspace.select','session.draft'].includes(x.action)),false);assert.equal(s.state.selectedWorkspaceId,'w');
 },{scene:'workspaces'});
 for(const [id,scene,title]of[['C40-hover','chats','Same name'],['W22-hover','workspaces','Project']])await run(id,['mouseDelayedPeek','touchNoHover','oneLockedDialog','contextDismiss'],async p=>{
  const row=p.locator(scene==='chats'?'.a-nav-chat[data-session-id=c0]':'[data-workspace-id=w]').first();await row.dispatchEvent('pointerenter',{pointerType:'touch'});await p.waitForTimeout(575);await expect(p.getByRole('dialog')).toHaveCount(0);
  await row.hover();await p.waitForTimeout(575);const dlg=p.getByRole('dialog',{name:'Details for '+title,exact:true});await expect(dlg).toBeVisible();assert.equal((await get(p)).calls.some(x=>['session.select','workspace.select'].includes(x.action)),false);
  const d=p.getByRole('button',{name:'Details and actions for '+title,exact:true}).first();await d.focus();await p.keyboard.press('Enter');await expect(dlg).toHaveAttribute('data-locked','true');
  await patch(p,{selectedSessionId:'c1'});await expect(dlg).toHaveCount(0);
 },{scene},1440);
 for(const [id,scene]of[['C28-unmount','retry'],['W41-unmount','retry']])await run(id,['scopeChange','unmount','obsoleteFailureIgnored'],async p=>{
  const resource=id[0]==='C'?'sidebarSearch':'workspaceExplorer',label=resource==='sidebarSearch'?'Retry chat search':'Retry workspaces';
  await p.evaluate(()=>window.fixture.hold('fixture.refresh'));await p.getByRole('button',{name:label,exact:true}).click();
  await patch(p,{navigationResourceScope:['different-host',2],navigationResourcePending:{}});await expect(p.getByRole('button',{name:label,exact:true})).toHaveCount(0);
  await p.evaluate(()=>window.fixture.scene('workspace-details'));await expect(p.getByRole('heading',{name:'Project',exact:true})).toBeVisible();
  await p.evaluate(()=>window.fixture.reject('fixture.refresh'));await expect(p.getByText('Literal failed fixture.refresh',{exact:false})).toHaveCount(0);
 },{scene:'retry',resource:id[0]==='C'?'sidebarSearch':'workspaceExplorer',pending:{[id[0]==='C'?'sidebarSearch':'workspaceExplorer']:{status:'retry'}}});
 await run('C34-mutate',['followIDReorder','removedItemSafe','invalidStorageNoCrash'],async p=>{
  await p.getByRole('button',{name:'Focus',exact:true}).click();await p.getByRole('button',{name:'Next Focus item',exact:true}).click();await expect(p.locator('.a-landing-chat-item [data-session-id=c1]')).toBeVisible();
  const state=(await get(p)).state;await patch(p,{sessions:[state.sessions[1],state.sessions[0],...state.sessions.slice(2)],view:{navRecentView:{navShowAgentCreated:true,navSort:'name'}}});
  const current=p.locator('.a-landing-chat-item [data-session-id]');await expect(current).toHaveCount(1);
  const id=await current.getAttribute('data-session-id');const nextState=(await get(p)).state;await patch(p,{sessions:nextState.sessions.filter(x=>x.id!==id)});await expect(current).toHaveCount(1);assert.notEqual(await current.getAttribute('data-session-id'),id);
  await p.evaluate(()=>sessionStorage.setItem('amplifier.work-pass.v1:chats','{invalid'));await p.reload();await expect(p.locator('.a-landing-chat-item')).toHaveCount(1);
 });
 await run('C65-policy',['manualNativeFallback','automaticFallback','namingBusy','dirtyNameBusy'],async p=>{
  const initial=(await get(p)).state.sessions[0];await patch(p,{sessions:[{...initial,titleSource:'manual'}]});await p.getByRole('button',{name:'Rename Same name',exact:true}).click();await expect(p.getByText(/Future automatic naming stays off/)).toBeVisible();
  await patch(p,{sessions:[{...initial,titleSource:'generated',nativeNameSource:'generated',naming:{status:'working'}}]});await expect(p.getByRole('button',{name:'Naming…',exact:true})).toBeDisabled();
  await patch(p,{sessions:[{...initial,titleSource:'generated',nativeNameSource:'generated',naming:{status:'ready'}}]});await expect(p.getByText(/Future automatic naming stays on/)).toBeVisible();
  await p.getByRole('textbox',{name:'New name for Same name',exact:true}).fill('Unsaved name');await expect(p.getByRole('button',{name:'Auto name now',exact:true})).toBeDisabled();await expect(p.getByText(/Save or cancel your edit first/)).toBeVisible();
 },{scene:'details'});
 await run('W05-negative',['missingReceipt','currentRefusal','selectedWorkspaceReset','lateAfterReset'],async p=>{
  const q=p.getByRole('searchbox',{name:'Filter workspaces',exact:true});await p.evaluate(()=>window.fixture.hold('view.update'));await q.fill('literal pending');
  await p.evaluate(()=>window.fixture.release('view.update',null));await expect(q).toHaveValue('');
  await q.fill('second');await patch(p,{selectedWorkspaceId:'other',workspaceExplorer:{mode:'recent',filter:'authoritative-other',rows:[],page:1,pages:1}});
  await expect(q).toHaveValue('authoritative-other');await p.evaluate(()=>window.fixture.release('view.update',{accepted:false,error:'Old workspace denied'}));await expect(q).toHaveValue('authoritative-other');
 },{scene:'workspaces'});
 await run('W28-context',['oldMoveFailureAfterNewVisit','noStaleAlert'],async p=>{
  await patch(p,{pinnedItemIds:['session:hidden','workspace:w','workspace:offpage']});const trigger=p.getByRole('button',{name:'Details and actions for Project',exact:true});
  await trigger.click();await p.evaluate(()=>window.fixture.hold('navigation.pinOrder'));await p.getByRole('button',{name:'Move workspace up /literal/project',exact:true}).click();
  await patch(p,{selectedSessionId:'c1'});await expect(p.getByRole('dialog')).toHaveCount(0);await trigger.click();await p.evaluate(()=>window.fixture.reject('navigation.pinOrder'));await expect(p.getByRole('alert')).toHaveCount(0);
 },{scene:'workspace-row',row:{workspaceId:'w',name:'Project',path:'/literal/project',pinned:true}});
 for(const action of ['workspace.archive','workspace.pin'])await run(action==='workspace.archive'?'W23-refusal':'W25-refusal',['flatRefusal','thrownRefusal','visibleRetainedFlyout','noAutomaticReplay'],async p=>{
  const trigger=p.getByRole('button',{name:'Details and actions for Project',exact:true});await trigger.click();
  for(const thrown of [false,true]){
   await configure(p,{rejectAction:action,throwAction:thrown});
   const b=action==='workspace.archive'?p.getByRole('button',{name:'Archive workspace',exact:true}):p.getByRole('button',{name:'Pin workspace /literal/project',exact:true});
   await b.click();await expect(p.getByRole('dialog')).toBeVisible();await expect(p.getByRole('alert')).toContainText('Literal refused '+action);
  }
  assert.equal((await get(p)).calls.filter(x=>x.action===action).length,2);
 },{scene:'workspace-row'});
 for(const [id,scene,label]of[['C51-order','details','Copy session id'],['W49-order','workspace-details','Copy full workspace path']])await run(id,['twoCopyFlightsOutOfOrder','oldRejectIgnored','latestSuccess'],async p=>{
  await p.evaluate(()=>{window.clipFlights=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:value=>new Promise((resolve,reject)=>window.clipFlights.push({value,resolve,reject}))}})});
  const copy=p.getByRole('button',{name:label,exact:true});await copy.click();await copy.click();
  await p.evaluate(()=>window.clipFlights[0].reject(Error('Old denied')));await expect(p.getByText('Select the text and copy it manually.',{exact:true})).toHaveCount(0);
  await p.evaluate(()=>window.clipFlights[1].resolve());await expect(p.getByRole('status').filter({hasText:/^Copied$/})).toBeVisible();
 },{scene});
 for(const [id,scene]of[['C35-blocked','chats'],['W45-blocked','workspaces']])await run(id,['blockedStorage','layoutMemoryOnly','FocusQuerySafe'],async p=>{
  await p.getByRole('button',{name:'Focus',exact:true}).click();await expect(p.locator('[data-part=work-browser]')).toHaveAttribute('data-view','focus');
  await p.getByRole('button',{name:'Next Focus item',exact:true}).click();await expect(p.getByRole('navigation',{name:'Browse Focus items'})).toContainText('2 of ');
  const q=p.getByRole('searchbox',{name:scene==='chats'?'Search chats':'Filter workspaces',exact:true});await q.fill('literal');await expect(q).toHaveValue('literal');
  await p.getByRole('button',{name:'Brief',exact:true}).click();await expect(p.locator('[data-part=work-browser]')).toHaveAttribute('data-view','brief');await expect(q).toHaveValue('literal');
 },{scene,storageBlocked:true});
 await run('C64-stale',['fingerprintBound','differentErrorWhilePending','noStaleReviewError'],async p=>{
  await patch(p,{attention:{sessions:{c0:1},items:[{id:'session:c0',sessionId:'c0',fingerprint:'error-old',read:false}]}});
  await p.evaluate(()=>window.fixture.hold('attention.read'));await p.getByRole('button',{name:'Mark error reviewed',exact:true}).click();assert.deepEqual((await lastAction(p,'attention.read')).args,{ids:['session:c0'],fingerprints:{'session:c0':'error-old'}});
  await configure(p,{detailId:'c1'});await expect(p.getByRole('heading',{name:'Report 001',exact:true})).toBeVisible();await p.evaluate(()=>window.fixture.reject('attention.read'));
  await expect(p.getByRole('alert')).toHaveCount(0);assert.equal((await get(p)).calls.filter(x=>x.action==='attention.read').length,1);
 },{scene:'details'});
 await run('C49-stale',['readSingleFlight','currentItemOnly','contextReplacement','oldReadFailure'],async p=>{
  await patch(p,{attention:{sessions:{c0:1},items:[{id:'unread:c0',sessionId:'c0',fingerprint:'read-old',read:false}]}});
  await p.evaluate(()=>window.fixture.hold('attention.read'));const read=p.getByRole('button',{name:'Mark read',exact:true});await read.click();await expect(p.getByRole('button',{name:'Saving…',exact:true})).toBeDisabled();
  assert.deepEqual((await lastAction(p,'attention.read')).args,{ids:['unread:c0'],fingerprints:{'unread:c0':'read-old'}});
  await configure(p,{detailId:'c1'});await expect(p.getByRole('heading',{name:'Report 001',exact:true})).toBeVisible();await p.evaluate(()=>window.fixture.reject('attention.read'));await expect(p.getByRole('alert')).toHaveCount(0);
 },{scene:'details'});
 await run('W27-legacy',['legacyFullVector','hiddenPins','notFoundBounds','concurrentUnpin'],async p=>{
  await patch(p,{pinnedWorkspaceIds:['hidden','w','offpage']});const trigger=p.getByRole('button',{name:'Details and actions for Project',exact:true});await trigger.click();
  await p.getByRole('button',{name:'Move workspace down /literal/project',exact:true}).click();assert.deepEqual((await lastAction(p,'workspace.pinOrder')).args.ids,['hidden','offpage','w']);
  await patch(p,{pinnedWorkspaceIds:['hidden','offpage']});await expect(p.getByRole('button',{name:'Move workspace down /literal/project',exact:true})).toBeDisabled();await expect(p.getByRole('button',{name:'Move workspace up /literal/project',exact:true})).toBeDisabled();
  await configure(p,{row:{workspaceId:'w',name:'Project',path:'/literal/project',pinned:false,chatCount:1}});await expect(p.getByRole('button',{name:'Move workspace up /literal/project',exact:true})).toHaveCount(0);
 },{scene:'workspace-row',row:{workspaceId:'w',name:'Project',path:'/literal/project',pinned:true}});
 await run('C03-seeded',['mergedRecentView','independentFiltersRetained','filterOnlyClear','queryOnlyEscape','allClearPreservesSortGroupAge'],async p=>{
  await patch(p,{view:{navAge:'30d',navRecentView:{navFilter:'Report',navGroup:'workspace',navSort:'name',navArchive:'all',navStatusFilter:'paused',navLocationFilter:'managed',navShowAgentCreated:true}}});
  const q=p.getByRole('searchbox',{name:'Search chats',exact:true});await expect(q).toHaveValue('Report');
  await q.fill('Report 00');let value=(await lastAction(p,'view.update')).args.patch.navRecentView;
  for(const [key,want]of Object.entries({navGroup:'workspace',navSort:'name',navArchive:'all',navStatusFilter:'paused',navLocationFilter:'managed'}))assert.equal(value[key],want);
  assert.equal('navAge'in value,false);assert.equal((await get(p)).state.view.navAge,'30d');
  await p.getByRole('button',{name:'Clear filters',exact:true}).click();value=(await lastAction(p,'view.update')).args.patch.navRecentView;
  assert.equal(value.navFilter,'Report 00');assert.equal(value.navGroup,'workspace');assert.equal(value.navSort,'name');
  for(const [key,want]of Object.entries({navArchive:'active',navStatusFilter:'all',navLocationFilter:'all'}))assert.equal(value[key],want);
  await p.locator('.a-search-filters summary').click();await pick(p,'Active or archived conversations','all');await q.focus();await q.press('Escape');
  value=(await lastAction(p,'view.update')).args.patch.navRecentView;assert.equal(value.navArchive,'all');assert.equal(value.navFilter,'');assert.equal(value.navGroup,'workspace');assert.equal(value.navSort,'name');
  await expect(p.locator('.a-search-filters')).toHaveAttribute('open','');await q.press('Escape');await expect(p.locator('.a-search-filters')).toHaveAttribute('open','');
  await q.fill('none');await p.getByRole('button',{name:'Clear search and filters',exact:true}).click();await expect(q).toBeFocused();
  value=(await lastAction(p,'view.update')).args.patch.navRecentView;assert.equal(value.navGroup,'workspace');assert.equal(value.navSort,'name');assert.equal((await get(p)).state.view.navAge,'30d');
 });
 await run('C14-refusal',['currentSortRetained','queryArchiveGroupUnchanged','noMutation'],async p=>{
  await patch(p,{view:{navRecentView:{navFilter:'Report',navArchive:'all',navGroup:'status',navSort:'created',navShowAgentCreated:true}}});await configure(p,{rejectAction:'view.update'});
  const sort=p.getByRole('combobox',{name:'Sort conversations',exact:true});await sort.focus();await p.keyboard.press('End');await p.keyboard.press('Enter');
  await expect(sort).toHaveValue('created');const value=(await lastAction(p,'view.update')).args.patch.navRecentView;
  assert.equal(value.navSort,'name');assert.equal(value.navFilter,'Report');assert.equal(value.navGroup,'status');assert.equal(value.navArchive,'all');
 });
 await run('C19-counts',['scopedCounts','statusTitles','clearStatusOnce','noReadAcknowledge'],async p=>{
  const page=(await get(p)).state.sidebarNavigation.search;
  await p.evaluate(page=>window.fixture.setPage({...page,activityCounts:{attention:3,unread:4,working:5,waiting:6,paused:7,idle:8}}),page);
  const group=p.getByRole('group',{name:'Filter work',exact:true});
  for(const [title,count]of[['Needs you',3],['Ready for you',4],['Working',5],['Waiting',6],['Paused',7],['Pick up again',8]]){
   const b=group.getByRole('button',{name:new RegExp('^'+title)});if(title!=='Pick up again')await expect(b).toContainText(String(count));assert.ok((await b.getAttribute('title'))?.startsWith(count+' '));
  }
  await group.getByRole('button',{name:/^Paused/}).click();const clear=p.getByRole('button',{name:'Clear status filter',exact:true});const before=(await get(p)).calls.length;await clear.click();assert.equal((await get(p)).calls.length,before+1);await navRecent(p,'navStatusFilter','all');
  assert.equal((await get(p)).calls.some(c=>['attention.read','session.markUnread','question.answer','permission.respond'].includes(c.action)),false);
 });
 await run('C29-found',['queriedSingularPlural','retainedMatchingRows','pendingNoFalseZero'],async p=>{
  await p.getByRole('searchbox',{name:'Search chats',exact:true}).fill('Report 00');const seed=(await get(p)).state.sidebarNavigation.search;
  for(const [total,text]of[[1,'1 chat found'],[2,'2 chats found']]){
   await p.evaluate(([page,total])=>window.fixture.setPage({...page,items:page.items.slice(0,total),total,pending:false,unavailable:false}),[seed,total]);
   await expect(p.locator('.a-search-result-summary [role=status]')).toHaveText(text);await expect(p.locator('.a-landing-chat-item')).toHaveCount(total);
  }
  await p.evaluate(page=>window.fixture.setPage({...page,items:page.items.slice(0,2),total:2,pending:true}),seed);
  await expect(p.locator('.a-search-result-summary [role=status]')).toHaveText('Searching…');await expect(p.locator('.a-landing-chat-item')).toHaveCount(2);await expect(p.getByRole('heading',{name:'No chats found',exact:true})).toHaveCount(0);
 });
 await run('W08-boundaries',['zeroThreeFourDeep','lastTwoOnly','toggleClosedAX','rootEmptyPath','nativeCrumbKeyboard'],async p=>{
  for(const n of[0,3,4,8]){
   const crumbs=Array.from({length:n},(_,i)=>({name:i?'Folder '+i:'All workspace folders',path:i?'/literal/'+i:''}));
   await patch(p,{view:{navWorkspaceAncestorsOpen:false},workspaceExplorer:{mode:'folders',filter:'',rows:[],breadcrumbs:crumbs,parentPath:null,page:1,pages:1,totalWorkspaces:2}});
   const toggle=p.getByRole('button',{name:'Show ancestor folders',exact:true});
   if(n>3){
    await expect(toggle).toHaveAttribute('aria-expanded','false');await expect(p.getByRole('button',{name:'Browse all workspace folders',exact:true})).toHaveCount(0);
    const nav=p.getByRole('navigation',{name:'Workspace folder path',exact:true});await expect(nav.getByRole('button')).toHaveCount(3);
    await toggle.click();await expect(toggle).toHaveAttribute('aria-expanded','true');await expect(p.getByRole('button',{name:'Browse all workspace folders',exact:true})).toBeVisible();
    await toggle.click();await expect(p.getByRole('button',{name:'Browse all workspace folders',exact:true})).toHaveCount(0);
   }else await expect(toggle).toHaveCount(0);
   if(n===3){const root=p.getByRole('button',{name:'Browse all workspace folders',exact:true});await root.focus();await p.keyboard.press('Enter');const patchValue=(await lastAction(p,'view.update')).args.patch;assert.equal(patchValue.navWorkspacePath,'');assert.equal(patchValue.navWorkspaceFilter,'');assert.equal(patchValue.navWorkspacePage,1);}
  }
 },{scene:'workspaces'});
 await run('W02-retention',['modeDoesNotClearQueryOrPath','exactDeclaredPatch'],async p=>{
  await patch(p,{workspaceExplorer:{mode:'recent',filter:'Project',path:'/literal/preserved',rows:[],page:2,pages:3}});
  for(const [label,mode]of[['Browse folders','folders'],['Recent','recent']]){
   await p.getByRole('button',{name:label,exact:true}).click();assert.deepEqual((await lastAction(p,'view.update')).args.patch,{navWorkspaceMode:mode,navWorkspacePage:1});
   const ex=(await get(p)).state.workspaceExplorer;assert.equal(ex.path,'/literal/preserved');assert.equal(ex.filter,'Project');
  }
 },{scene:'workspaces'});
 await run('W40-ready',['emptyProjectionPendingToReadyEmpty','noFalseEmptyDuringLoad','busySettles'],async p=>{
  await patch(p,{workspaceExplorer:{mode:'recent',filter:'',rows:[],page:1,pages:1,totalRows:0,totalWorkspaces:0},navigationResourcePending:{workspaceExplorer:{status:'pending'}}});
  await expect(p.getByText('Loading workspaces…',{exact:true})).toBeVisible();await expect(p.getByText('No workspaces yet. You can still start a chat.',{exact:true})).toHaveCount(0);
  await patch(p,{navigationResourcePending:{},sharedHistory:{loading:false}});
  await expect(p.getByText('Loading workspaces…',{exact:true})).toHaveCount(0);await expect(p.getByText('No workspaces yet. You can still start a chat.',{exact:true})).toBeVisible();
  await expect(p.getByRole('region',{name:'Workspace folders',exact:true})).not.toHaveAttribute('aria-busy','true');
 },{scene:'workspaces'});
 await run('C64-fingerprint',['displayedFingerprintReplacement','sameChatABA','oldReviewNoAlertOrBusyRelease'],async p=>{
  const items=fp=>({sessions:{c0:1},items:[{id:'session:c0',sessionId:'c0',fingerprint:fp,read:false}]});
  await patch(p,{attention:items('error-A')});await p.evaluate(()=>window.fixture.hold('attention.read'));
  await p.getByRole('button',{name:'Mark error reviewed',exact:true}).click();
  await patch(p,{attention:items('error-B')});await expect(p.getByRole('button',{name:'Mark error reviewed',exact:true})).toBeEnabled();
  await patch(p,{attention:items('error-A')});await p.getByRole('button',{name:'Mark error reviewed',exact:true}).click();
  await p.evaluate(()=>window.fixture.reject('attention.read',0));await expect(p.getByRole('alert')).toHaveCount(0);
  await expect(p.getByRole('button',{name:'Marking reviewed…',exact:true})).toBeDisabled();
  await p.evaluate(()=>window.fixture.release('attention.read',{accepted:true},0));await expect(p.getByRole('button',{name:'Mark error reviewed',exact:true})).toBeEnabled();
  const calls=(await get(p)).calls.filter(x=>x.action==='attention.read');assert.equal(calls.length,2);
  for(const call of calls)assert.deepEqual(call.args,{ids:['session:c0'],fingerprints:{'session:c0':'error-A'}});
 },{scene:'details'});
 for(const [id,scene,label]of[['C51-unmount','details','Copy session id'],['W49-unmount','workspace-details','Copy full workspace path']])await run(id,['pendingCopyUnmount','oldRejectDoesNotRenderNewStatus'],async p=>{
  await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:()=>new Promise((resolve,reject)=>{window.unmountCopy={resolve,reject}})}}));
  await p.getByRole('button',{name:label,exact:true}).click();await p.evaluate(()=>window.fixture.scene('retry'));await expect(p.getByRole('button',{name:label,exact:true})).toHaveCount(0);
  await p.evaluate(()=>window.unmountCopy.reject(Error('Literal old copy denied')));await expect(p.getByText('Select the text and copy it manually.',{exact:true})).toHaveCount(0);
 },{scene});
 await run('C43-ABA',['heldPinContextABA','noOldCloseOrFocusReturn'],async p=>{
  await p.evaluate(()=>window.fixture.hold('session.pin'));await p.getByRole('button',{name:'Pin Same name',exact:true}).click();
  await configure(p,{detailId:'c1'});await expect(p.getByRole('heading',{name:'Report 001',exact:true})).toBeVisible();
  await configure(p,{detailId:'c0'});await expect(p.getByRole('heading',{name:'Same name',exact:true})).toBeVisible();
  await p.locator('#outside-after').focus();await p.evaluate(()=>window.fixture.release('session.pin',{accepted:true}));
  await expect(p.locator('#outside-after')).toBeFocused();assert.equal((await get(p)).calls.filter(x=>x.action==='fixture.close').length,0);
 },{scene:'details'});
 for(const outcome of ['accepted','refused','thrown'])await run('C43-unmount-'+outcome,['pendingPinUnmount','oneOriginalRequest','noOldCloseOrError',outcome],async p=>{
  await p.evaluate(()=>window.fixture.hold('session.pin'));await p.getByRole('button',{name:'Pin Same name',exact:true}).click();
  await p.evaluate(()=>window.fixture.scene('retry'));await expect(p.getByRole('heading',{name:'Same name',exact:true})).toHaveCount(0);
  await p.locator('#outside-after').focus();
  if(outcome==='thrown')await p.evaluate(()=>window.fixture.reject('session.pin'));
  else await p.evaluate(outcome=>window.fixture.release('session.pin',outcome==='accepted'?{accepted:true}:{accepted:false,error:'Literal retired pin refused'}),outcome);
  await expect(p.locator('#outside-after')).toBeFocused();await expect(p.getByRole('alert')).toHaveCount(0);
  const calls=(await get(p)).calls;assert.equal(calls.filter(x=>x.action==='session.pin').length,1);assert.equal(calls.filter(x=>x.action==='fixture.close').length,0);
 },{scene:'details'});
 for(const [id,action]of[['W23-ABA','workspace.archive'],['W25-ABA','workspace.pin']])await run(id,['heldWorkspaceChange','singleFlight','contextABA','noOldVisitClose'],async p=>{
  const trigger=p.getByRole('button',{name:'Details and actions for Project',exact:true});await trigger.click();await p.evaluate(action=>window.fixture.hold(action),action);
  const button=action==='workspace.archive'?p.getByRole('button',{name:'Archive workspace',exact:true}):p.getByRole('button',{name:'Pin workspace /literal/project',exact:true});
  await button.click();await expect(button).toBeDisabled();assert.equal((await get(p)).calls.filter(x=>x.action===action).length,1);
  await patch(p,{selectedSessionId:'c1'});await expect(p.getByRole('dialog')).toHaveCount(0);await patch(p,{selectedSessionId:'c0'});await trigger.click();await expect(p.getByRole('dialog')).toBeVisible();
  await p.evaluate(action=>window.fixture.release(action,{accepted:true}),action);await expect(p.getByRole('dialog')).toBeVisible();assert.equal((await get(p)).calls.filter(x=>x.action===action).length,1);
 },{scene:'workspace-row'});
 await run('C34-held',['heldCrossPageIntent','oneCurrentRequest','matchingPageFocus','noReadMutation'],async p=>{
  const seed=(await get(p)).state.sidebarNavigation.search;
  await p.evaluate(seed=>window.fixture.setPage({...seed,items:seed.items.slice(0,2),total:3,index:0,pages:2,start:0,end:2}),seed);
  await p.getByRole('button',{name:'Focus',exact:true}).click();const next=p.getByRole('button',{name:'Next Focus item',exact:true});await next.click();
  await p.evaluate(()=>window.fixture.hold('view.update'));await next.click();await next.click();
  const pending=(await get(p)).calls.filter(x=>x.action==='view.update'&&x.args.patch.navRecentView?.navChatPage?.index===1);
  assert.equal(pending.length,1,'A held bounded page transition must not submit a duplicate request');
  await p.evaluate(seed=>{window.fixture.release('view.update',{accepted:true});window.fixture.setPage({...seed,items:[seed.items[2]],total:3,index:1,pages:2,start:2,end:3})},seed);
  await expect(p.getByRole('navigation',{name:'Browse Focus items'})).toContainText('3 of 3');await expect(p.getByRole('button',{name:'Start Focus pass again',exact:true})).toBeFocused();
  assert.equal((await get(p)).calls.some(x=>['attention.read','session.markUnread','session.select'].includes(x.action)),false);
 });
 await run('W44-held',['oneBasedHeldPage','oneCurrentRequest','matchingWorkspaceFocus','noExecutionSelection'],async p=>{
  const rows=[...(await get(p)).state.workspaceExplorer.rows,{workspaceId:'third',name:'Third',path:'/literal/third',chatCount:0}];
  await patch(p,{workspaceExplorer:{mode:'recent',filter:'',archive:'active',path:'',rows:rows.slice(0,2),totalRows:3,page:1,pages:2,start:0,end:2}});
  await p.getByRole('button',{name:'Focus',exact:true}).click();const next=p.getByRole('button',{name:'Next Focus item',exact:true});await next.click();
  await p.evaluate(()=>window.fixture.hold('view.update'));await next.click();await next.click();
  assert.equal((await get(p)).calls.filter(x=>x.action==='view.update'&&x.args.patch.navWorkspacePage===2).length,1,'One bounded page intent while projection is held');
  await p.evaluate(rows=>{window.fixture.release('view.update',{accepted:true});window.fixture.patch({workspaceExplorer:{mode:'recent',filter:'',archive:'active',path:'',rows:[rows[2]],totalRows:3,page:2,pages:2,start:2,end:3}})},rows);
  await expect(p.getByRole('navigation',{name:'Browse Focus items'})).toContainText('3 of 3');await expect(p.getByRole('button',{name:'Start Focus pass again',exact:true})).toBeFocused();
  const calls=(await get(p)).calls;assert.equal(calls.some(x=>['workspace.select','session.select','workspace.add'].includes(x.action)),false);
 },{scene:'workspaces'});
 for(const boundary of ['host-object','generation','source-host','source-bootstrap'])for(const outcome of ['accepted','refused','thrown'])
 await run('C43-identity-'+boundary+'-'+outcome,['sameChatAndNavigationContext','heldPinOwnerReplacement',boundary,outcome,'noStaleCloseErrorFocusOrReplay'],async(p,r)=>{
  await p.evaluate(()=>{window.pinHostBefore=window.fixture.pinHostObject();window.fixture.hold('session.pin')});
  const before=(await get(p)).state;await p.getByRole('button',{name:'Pin Same name',exact:true}).click();
  await expect(p.getByRole('button',{name:'Pin Same name',exact:true})).toBeDisabled();
  await p.evaluate(boundary=>window.fixture.replacePinIdentity(boundary),boundary);
  await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const after=(await get(p)).state,hostObjectChanged=await p.evaluate(()=>window.pinHostBefore!==window.fixture.pinHostObject());
  assert.equal(after.selectedSessionId,before.selectedSessionId);assert.equal(after.selectedWorkspaceId,before.selectedWorkspaceId);assert.deepEqual(after.view,before.view);
  assert.equal(hostObjectChanged,boundary==='host-object');
  assert.equal(after.generation,boundary==='generation'?before.generation+1:before.generation);
  assert.equal(after.navigationResourceScope[0],boundary==='source-host'?'replacement-host':before.navigationResourceScope[0]);
  assert.equal(after.navigationResourceScope[1],boundary==='source-bootstrap'?'replacement-bootstrap':before.navigationResourceScope[1]);
  await p.locator('#outside-after').focus();
  if(outcome==='thrown')await p.evaluate(()=>window.fixture.reject('session.pin'));
  else await p.evaluate(outcome=>window.fixture.release('session.pin',outcome==='accepted'?{accepted:true}:{accepted:false,error:'Literal retired owner pin refused'}),outcome);
  await expect(p.getByRole('button',{name:'Pin Same name',exact:true})).toBeEnabled();
  await expect(p.locator('#outside-after')).toBeFocused();await expect(p.getByRole('alert')).toHaveCount(0);
  const calls=(await get(p)).calls,pins=calls.filter(x=>x.action==='session.pin');assert.equal(pins.length,1);assert.deepEqual(pins[0].args,{id:'c0',pinned:true});assert.equal(calls.filter(x=>x.action==='fixture.close').length,0);
  r.checks.push({boundary,outcome,hostObjectChanged,unchangedChatAndView:true,beforeGeneration:before.generation,afterGeneration:after.generation,
   beforeStableSource:before.navigationResourceScope.slice(0,2),afterStableSource:after.navigationResourceScope.slice(0,2),originalPinRequests:pins.length});
 },{scene:'details'});
 for(const outcome of ['accepted','refused','thrown'])await run('C43-samevisit-demand-activity-'+outcome,['sameHostGenerationAndStableSource','ordinaryDemandAndActivityRerender',outcome,'currentOwnerOutcomeRemainsVisible'],async(p,r)=>{
  await p.evaluate(()=>{window.pinHostBefore=window.fixture.pinHostObject();window.fixture.hold('session.pin')});
  const before=(await get(p)).state;await p.getByRole('button',{name:'Pin Same name',exact:true}).click();
  await patch(p,{navigationResourceScope:[...before.navigationResourceScope.slice(0,2),before.navigationResourceScope[2]+1,...before.navigationResourceScope.slice(3)],
   sessions:before.sessions.map(x=>x.id==='c0'?{...x,recentActivityAt:x.recentActivityAt+1}:x),navigationActivityById:{c0:{kind:'working',label:'Literal current activity'}}});
  await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await p.evaluate(()=>window.pinHostBefore===window.fixture.pinHostObject()),true);
  const after=(await get(p)).state;assert.equal(after.generation,before.generation);assert.deepEqual(after.navigationResourceScope.slice(0,2),before.navigationResourceScope.slice(0,2));
  if(outcome==='thrown')await p.evaluate(()=>window.fixture.reject('session.pin'));
  else await p.evaluate(outcome=>window.fixture.release('session.pin',outcome==='accepted'?{accepted:true}:{accepted:false,error:'Literal current owner pin refused'}),outcome);
  await expect(p.getByRole('button',{name:'Pin Same name',exact:true})).toBeEnabled();
  const calls=(await get(p)).calls;assert.equal(calls.filter(x=>x.action==='session.pin').length,1);
  if(outcome==='accepted'){assert.deepEqual(calls.filter(x=>x.action==='fixture.close').map(x=>x.args),[{returnFocus:true}]);await expect(p.getByRole('alert')).toHaveCount(0)}
  else{assert.equal(calls.filter(x=>x.action==='fixture.close').length,0);await expect(p.getByRole('alert')).toContainText(outcome==='thrown'?'Literal failed session.pin':'Literal current owner pin refused')}
  r.checks.push({outcome,ordinaryDemandIdChanged:true,activityChanged:true,hostGenerationStableSourceUnchanged:true,oneOriginalRequest:true});
 },{scene:'details'});
 await runExplorerEditRemainders({run,get,configure,patch,lastAction});
}finally{
 if(browser){await browser.close();report.browserClosed=true}if(vite){await vite.close();report.serverClosed=true}
 report.sourceHashes=Object.fromEntries(await Promise.all(['src/work-shell.jsx','src/shell/navigation-components.jsx','src/workspace-explorer.jsx','src/navigation-details.jsx','src/work-landing.jsx','tests/explorer71-fixture.jsx','tests/explorer71-browser.mjs'].map(async p=>[p,await hash(p)])));
 report.summary={records:records.length,passed:records.filter(r=>r.status==='PASS').length,failed:records.filter(r=>r.status==='FAIL').length};
 await writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report.summary));for(const r of records.filter(r=>r.status==='FAIL'))console.log(r.id,r.error.split('\n').slice(0,5).join('\n'));
}
if(records.some(r=>r.status!=='PASS'))process.exitCode=1;
