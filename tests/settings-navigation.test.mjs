import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {settingsSections,advancedGroups,settingsLocation,settingsPatch,settingsOpenPatch,settingsEntry,settingsUnread,settingsTitle,settingsParent,settingsScope,settingsSectionPages,searchSettings} from '../src/settings-navigation.js';
import {settingsTrail} from '../src/settings-mobile.js';
import {settingsCatalog} from '../src/settings-catalog.js';

test('every destination round-trips through the existing public view action',()=>{
 const seen=new Set();
 for(const section of settingsSections)for(const [page] of section.pages){
  assert.ok(!seen.has(page));seen.add(page);
  const patch=settingsPatch(page);
  assert.deepEqual(Object.keys(patch).sort(),['panel','settingsExpanded','settingsSection']);
  assert.equal(settingsLocation(patch).page,page);
  assert.equal(settingsLocation(patch).section.id,section.id);
 }
 assert.equal(seen.size,37);assert.ok(seen.has('chat-input'));assert.ok(!seen.has('suggestion-advanced'));assert.ok(seen.has('instance-branding'));assert.ok(seen.has('external-agents'));assert.ok(seen.has('linked-instances'));assert.ok(seen.has('remote-sign-in'));assert.ok(seen.has('storage'));assert.ok(seen.has('testing'));assert.ok(seen.has('model-capacity'));assert.ok(seen.has('companion'));
 assert.ok(!seen.has('browser-appearance'));assert.ok(!seen.has('custom-appearance'));
 assert.ok(seen.has('computers'));assert.ok(!seen.has('desktop'));assert.ok(!seen.has('publishing'));assert.ok(seen.has('workspaces'));
 assert.throws(()=>settingsPatch('not-a-page'),/Unknown settings page/);
});
test('Settings links select existing pages without accepting actions, dynamic editors or a target host',()=>{
 for(const section of settingsSections)for(const [page] of section.pages){
  assert.equal(settingsEntry('?settings='+encodeURIComponent(page)),page);
 }
 for(const search of ['?settings','?settings='])assert.equal(settingsEntry(search),'settings');
 for(const search of ['', '?settings=reset&settings=repair','?settings=&settings=','?settings=maintenance.reset','?settings=https://another','?reset=apply','?settings=conversation','?settings=shell:unknown','?settings=unknown']){
  assert.equal(settingsEntry(search),null,search);
 }
 assert.deepEqual(settingsPatch(settingsEntry('?settings=updates&host=https://another')),
  {panel:'settings',settingsSection:'maintenance',settingsExpanded:['updates']});
});
test('opening Settings preserves the selected editor on desktop and uses the ordinary compact index',()=>{
 const view={settingsSection:'privacy',settingsExpanded:['reset'],draft:'Keep typing',providerEditor:{key:'private unfinished value'},selectedSessionId:'kept'};
 const before=structuredClone(view);
 assert.deepEqual({...view,...settingsOpenPatch()},{...view,panel:'settings',toolbarMenuOpen:false});
 assert.deepEqual({...view,...settingsOpenPatch(true)},{...view,panel:'settings',toolbarMenuOpen:false,settingsSection:'index',settingsExpanded:[]});
 assert.deepEqual(view,before);
});
test('Chat helpers lives in Chat & input without a separate suggestion-advanced page',()=>{
 assert.equal(settingsParent('suggestion-advanced'),null);
 assert.equal(advancedGroups.find(group=>group.title==='AI configuration').pages.includes('suggestion-advanced'),false);
 assert.ok(searchSettings('chat helpers').some(row=>row.page==='chat-input'));
 assert.ok(searchSettings('suggestions').some(row=>row.page==='chat-input'));
 assert.ok(searchSettings('When sending a message').some(row=>row.page==='chat-input'));
 assert.ok(searchSettings('scroll').some(row=>row.page==='chat-input'));
 const experience=readFileSync(new URL('../src/settings-experience.jsx',import.meta.url),'utf8');
 assert.match(experience,/page==='chat-input'.*ChatHelpersSettings.*ComposerReturnSettings.*ReadingSettings/);
 assert.doesNotMatch(experience,/suggestion-advanced|SuggestionSettings|SuggestionPromptSettings/);
 const main=readFileSync(new URL('../src/main.jsx',import.meta.url),'utf8');
 assert.doesNotMatch(main,/ComposerReturnSettings|SuggestionStatus/);
 const everyday=readFileSync(new URL('../src/settings-everyday.jsx',import.meta.url),'utf8');
 assert.doesNotMatch(everyday,/suggestion-advanced|Suggested messages & conversation text/);
});
test('Reset names both scopes without changing its route',()=>{
 assert.equal(settingsTitle('reset'),'Reset');
 assert.equal(settingsLocation(settingsPatch('reset')).section.id,'privacy');
 assert.equal(settingsParent('reset'),'privacy');
 assert.deepEqual(settingsTrail(settingsPatch('reset')).map(row=>row.key),['index','privacy','reset']);
});
test('Environments is nested under Advanced while its saved route and scope remain valid',()=>{
 assert.equal(settingsTitle('testing'),'Environments');
 assert.equal(settingsParent('testing'),'advanced');
 assert.ok(!settingsSectionPages(settingsSections.find(section=>section.id==='connected-apps')).some(([page])=>page==='testing'));
 assert.ok(advancedGroups.find(group=>group.title==='Development & agents').pages.includes('testing'));
 assert.equal(settingsEntry('?settings=testing'),'testing');
 const saved={settingsSection:'setup',settingsExpanded:['testing']};
 assert.equal(settingsLocation(saved).page,'testing');
 assert.deepEqual(settingsPatch('testing'),{panel:'settings',...saved});
 assert.deepEqual(settingsTrail(saved).map(row=>row.key),['index','advanced','testing']);
 assert.equal(settingsScope('testing'),'Across workspaces on this Amplifier installation');
 for(const query of ['Sandbox','isolated work','testing','starting image']){
  assert.ok(searchSettings(query).some(row=>row.page==='testing'),query);
 }
});
test('saved and agent navigation from the old hierarchy stays meaningful',()=>{
 assert.equal(settingsLocation({settingsSection:'maintenance',settingsExpanded:['notifications']}).section.id,'appearance');
 assert.equal(settingsPatch('loaded-modules').panel,'chat-models');
 assert.equal(settingsPatch('recall').panel,'chat-memory');
 assert.equal(settingsPatch('conversation').panel,'session-details');
 assert.equal(settingsLocation({settingsSection:'capabilities',settingsExpanded:['registries']}).section.id,'connected-apps');
 assert.equal(settingsLocation({panel:'appearance',settingsExpanded:['providers']}).page,'appearance');
 assert.equal(settingsLocation({settingsExpanded:['unknown','routing']}).page,'routing');
 assert.equal(settingsLocation({settingsSection:'maintenance',settingsExpanded:[]}).page,'updates');
 assert.equal(settingsLocation({settingsSection:'capabilities',settingsExpanded:[]}).page,'app-bundles');
 assert.equal(settingsLocation({settingsExpanded:[]}).page,'ai-connections');
});
test('unread items follow their destination and are counted exactly once',()=>{
 const state={attention:{pages:{'ai-connections':2,providers:2,routing:1,notifications:4,registries:3,'smart-tools':5}}};
 const counts=Object.fromEntries(settingsSections.map(s=>[s.id,settingsUnread(state,s)]));
 assert.equal(counts.ai,2);assert.equal(counts['connected-apps'],11);assert.equal(counts.appearance,4);assert.equal(counts.privacy,0);
 assert.equal(Object.values(counts).reduce((a,b)=>a+b,0),17);
});

test('retired image settings fall back to AI connections without changing provider drafts',()=>{
 assert.ok(!settingsSections.some(section=>section.pages.some(([page])=>page==='image-generation')));
 assert.ok(!advancedGroups.some(group=>group.pages.includes('image-generation')));
 assert.throws(()=>settingsPatch('image-generation'),/Unknown settings page/);
 for(const settingsSection of [undefined,'setup','advanced']){
  const view={panel:'settings',settingsSection,settingsExpanded:['image-generation'],
   aiConnectionEditor:{step:'images',imageEdited:true},imageSettingsEditor:{imageMode:'off'},
   providerEditor:{id:'one',model:'unfinished-model',scope:'project'}};
  const before=structuredClone(view);
  assert.equal(settingsLocation(view).page,'ai-connections');
  assert.equal(settingsLocation(view).section.id,'ai');
  assert.deepEqual(settingsTrail(view).map(row=>row.key),['index','ai-connections']);
  assert.deepEqual(view,before);
 }
 assert.equal(settingsLocation({settingsExpanded:['image-generation','providers']}).page,'providers');
});

test('appearance profiles stay on one settings page and retired appearance subpages are unavailable',()=>{
 for(const file of ['settings-everyday.jsx','settings-experience.jsx']){
  assert.doesNotMatch(readFileSync(new URL('../src/'+file,import.meta.url),'utf8'),/['"](?:browser-appearance|custom-appearance)['"]/,
   'Bundled links and renderers must not send users to a retired appearance subpage.');
 }
 const navigation=settingsPatch('appearance'),trail=settingsTrail(navigation);
 assert.equal(settingsLocation(navigation).page,'appearance');
 assert.equal(settingsTitle('appearance'),'Appearance');
 assert.equal(settingsParent('appearance'),null);
 assert.deepEqual(trail.map(item=>item.key),['index','appearance']);
 for(const page of ['browser-appearance','custom-appearance']){
  assert.throws(()=>settingsPatch(page),/Unknown settings page/);
  assert.equal(settingsLocation({settingsExpanded:[page]}).page,'ai-connections');
 }
});

test('old desktop destination opens the single Computers page',()=>{assert.equal(settingsLocation({settingsExpanded:['desktop']}).page,'computers');assert.deepEqual(settingsPatch('desktop'),settingsPatch('computers'))});

test('seven ordinary groups keep AI connections first and separate from Connected apps',()=>{
 assert.deepEqual(settingsSections.map(section=>section.title),['AI connections','General','Connected apps','Computers & connections','Appearance & notifications','Updates & repair','Privacy & data']);
 assert.deepEqual(settingsSectionPages(settingsSections.find(section=>section.id==='ai')),[['ai-connections','AI connections']]);
 assert.deepEqual(settingsSectionPages(settingsSections.find(section=>section.id==='connected-apps')),[['smart-tools','Smart Tools'],['advanced','Advanced']]);
 for(const section of settingsSections){
  const pages=settingsSectionPages(section).map(([id])=>id);
  assert.ok(pages.includes(section.pages[0][0]));
  assert.ok(!pages.includes('overview'));
  for(const [page] of section.pages){
   if(page==='overview')continue;
   const parent=settingsParent(page);
   if(parent==='advanced')assert.ok(advancedGroups.some(group=>group.pages.includes(page)),page+' is reachable in Advanced');
   else assert.ok(pages.includes(parent||page),page+' has a reachable ordinary parent');
  }
 }
 assert.equal(settingsTrail(settingsPatch('providers'))[1].title,'Advanced');
 assert.equal(settingsTrail(settingsPatch('reset'))[1].title,'Privacy & files');
});

test('settings catalog is the canonical complete index and folds developer pages into Advanced',()=>{
 assert.equal(settingsCatalog.version,1);
 assert.deepEqual(settingsCatalog.categories.map(({id,title})=>[id,title]),settingsSections.map(({id,title})=>[id,title]));
 const pages=settingsCatalog.categories.flatMap(category=>category.pages),ids=pages.map(page=>page.id);
 assert.equal(ids.length,37);assert.equal(new Set(ids).size,ids.length);
 for(const category of settingsCatalog.categories){
  assert.deepEqual(category.pages.map(page=>page.id),settingsSections.find(section=>section.id===category.id).pages.map(([id])=>id));
  for(const page of category.pages){
   assert.ok(page.scope,page.id+' documents its scope');
   for(const name of ['readActions','writeActions'])assert.ok(Array.isArray(page[name])&&page[name].every(action=>typeof action==='string'),page.id+' '+name);
   for(const control of page.sections.flatMap(section=>section.controls)){
    assert.ok(control.label);assert.equal(Object.hasOwn(control,'value'),false);
    for(const name of ['readActions','writeActions'])assert.ok(Array.isArray(control[name])&&control[name].every(action=>typeof action==='string'),control.label+' '+name);
   }
  }
 }
 const labels=new Set(pages.flatMap(page=>page.sections.flatMap(section=>section.controls.map(control=>control.label))));
 for(const label of ['Chat width','Reasoning effort','Automatic cleanup','Pinned workspaces','Phone notifications','Plan location','Enter / Return key','Automatic chat names','Dictation'])assert.ok(labels.has(label),label);
 for(const page of ['testing','automation','external-agents','app-bundles','add-bundles']){
  assert.equal(settingsParent(page),'advanced');
  assert.ok(!settingsSections.some(section=>settingsSectionPages(section).some(([id])=>id===page)),page+' is not an everyday destination');
 }
 assert.equal(settingsTitle('smart-tools'),'Smart Tools');
 const workspace=pages.find(page=>page.id==='workspaces');
 assert.deepEqual(workspace.sections.find(section=>section.title==='Workspace sidebar').controls[0].writeActions,['view.update']);
 assert.ok(!workspace.sections.find(section=>section.title==='Workspace folder').controls.some(control=>control.readActions.includes('settings.get')));
});

test('search finds real control labels and everyday terms without duplicating the saved overview alias',()=>{
 const before=structuredClone(settingsSections);
 for(const [query,page] of [['API key','ai-connections'],['enter','chat-input'],['Enter / Return key','chat-input'],['Automatic chat names','chat-input'],['Reasoning effort','chat-input'],['reset preferences','reset'],['link computer','linked-instances'],['automatic updates','updates'],['font','appearance'],['Chat width','appearance'],['Plan location','appearance'],['Automatic cleanup','storage'],['Pinned workspaces','workspaces'],['Phone notifications','notifications'],['Dictation','voice'],['Smart Tools','smart-tools'],['testing','testing']]){
  assert.ok(searchSettings(query).some(row=>row.page===page),query);
 }
 const width=searchSettings('Chat width')[0];
 assert.equal(width.group,'Chat layout');assert.equal(width.match,'Chat width');
 const cleanup=searchSettings('Automatic cleanup')[0];
 assert.equal(cleanup.section,'Privacy & data');assert.equal(cleanup.group,'Storage & cleanup');
 assert.deepEqual(searchSettings('  '),[]);
 assert.deepEqual(searchSettings('doesnotexist'),[]);
 const results=searchSettings('AI');
 assert.equal(new Set(results.map(row=>row.page)).size,results.length);
 assert.ok(!results.some(row=>row.page==='overview'));
 assert.deepEqual(settingsSections,before,'navigation/search cannot rewrite saved configuration');
});

test('native Companion navigation and search use the same canonical catalog',()=>{
 assert.equal(settingsEntry('?settings=companion'),'companion');
 assert.equal(settingsLocation(settingsPatch('companion')).section.id,'appearance');
 assert.equal(settingsScope('companion'),'Desktop Companion on this computer');
 assert.ok(settingsSectionPages(settingsSections.find(section=>section.id==='appearance')).some(([id])=>id==='companion'));
 for(const query of ['Desktop Companion','Tempo','Clippy','Glass finish','Group notices by computer','Show ongoing work']){
  assert.ok(searchSettings(query).some(row=>row.page==='companion'),query);
 }
 const browserSections=settingsSections.map(section=>({...section,pages:section.pages.filter(([id])=>id!=='companion')}));
 assert.ok(!searchSettings('Clippy',browserSections).some(row=>row.page==='companion'),'browser-only settings do not expose unavailable native preferences');
});

test('scope guidance preserves browser, app, workspace and explicit reset distinctions',()=>{
 assert.match(settingsScope('appearance'),/Global.*This browser/);
 assert.match(settingsScope('ai-connections'),/Across workspaces/);
 assert.match(settingsScope('chat-input'),/Each option/);
 assert.match(settingsScope('reset'),/preferences or saved setup and access.*chats and files stay/i);
 const source=readFileSync(new URL('../src/settings-everyday.jsx',import.meta.url),'utf8');
 assert.match(source,/\['reset','Reset','Restore preferences or start fresh while keeping chats and files.'/);
 assert.match(source,/advancedGroups\.map/);
});
