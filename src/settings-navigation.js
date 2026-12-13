export const chatSettingsPages={"conversation": "session-details", "runtime": "chat-advanced", "loaded-modules": "chat-models", "share-bundle": "chat-models", "recall": "chat-memory"};
// Unknown or retired saved destinations fall back without migrating configuration.
export const settingsSections=[
 {id:'general',title:'General',pages:[['chat-input','Chat & input'],['workspaces','Workspaces'],['workspace-starters','Workspace starters'],['instance-branding','App name & icon'],['voice','Voice'],['automation','Terminal & automation'],['install-app','Install app']]},
 {id:'ai',title:'AI & tools',pages:[['ai-connections','AI connections'],['overview','AI connections'],['testing','Environments'],['smart-tools','Smart Tools'],['external-agents','External agents'],['advanced','Advanced'],['model-capacity','Model capacity'],['providers','Provider configuration'],['routing','Model rules'],['app-bundles','Configured bundles'],['add-bundles','Discover bundles'],['defaults','Conversation defaults'],['registries','Module & source registries'],['tool-connections','Tool connections'],['ready-conversations','Ready conversations']]},
 {id:'computers',title:'Computers & connections',pages:[['computers','Computers'],['linked-instances','Linked instances']]},
 {id:'appearance',title:'Appearance & notifications',pages:[['appearance','Appearance'],['notifications','Notifications'],['companion','Companion']]},
 {id:'updates',title:'Updates & repair',pages:[['updates','Updates'],['repair','Backup & repair']]},
 {id:'privacy',title:'Privacy & data',pages:[['privacy','Privacy & files'],['access-approvals','App default for access & approvals'],['permissions','File access'],['diagnostics','App diagnostic capture'],['history','Saved work'],['storage','Storage'],['reset','Reset']]},
];
// Navigation groups do not change a preference's owner or editor. Existing page
// identities remain the deep-link and draft boundary, including saved aliases.
const parents={
 'workspace-starters':'workspaces','linked-instances':'computers',
 'access-approvals':'privacy',permissions:'privacy',diagnostics:'privacy',history:'privacy',storage:'privacy',reset:'privacy',
 providers:'advanced',routing:'advanced','model-capacity':'advanced','app-bundles':'advanced','add-bundles':'advanced',defaults:'advanced',registries:'advanced','tool-connections':'advanced','ready-conversations':'advanced',
};
const scopes={
 'ai-connections':'Across workspaces on this Amplifier',overview:'Across workspaces on this Amplifier',
 computers:'Computers connected through Amplifier Reach','linked-instances':'Connections between Amplifiers',
 'external-agents':'Connections on this Amplifier','smart-tools':'This Amplifier',
 'chat-input':'Each option names whether it affects this browser or this Amplifier',
 appearance:'Global and This browser profiles remain separate','instance-branding':'Everyone using this server and port',
 workspaces:'New workspaces on this host','workspace-starters':'New workspaces on this host',voice:'Future voice connections',
 notifications:'This app',companion:'Desktop Companion on this computer',privacy:'Your work and access choices','access-approvals':'App defaults for new work',
 permissions:'File access on this Amplifier',diagnostics:'Diagnostic capture on this Amplifier',history:'Saved work on this Amplifier',
 storage:'Storage on this Amplifier',testing:'Across workspaces on this Amplifier installation',updates:'This Amplifier',
 repair:'Repair keeps your chats and settings',reset:'Review preferences or saved setup and access to clear; chats and files stay',
 automation:'This Amplifier','install-app':'This browser and device',
};
const aliases={
 'ai-connections':['AI service','provider','API key','model','account'],
 'smart-tools':['tools','MCP'],computers:['desktop','Reach','computer use','browser use'],
 testing:['Sandbox','isolated work','testing','resources','starting image'],
 'linked-instances':['link computer','remote','Desktop Companion','Tempo'],
 'chat-input':['Enter','Return','send','keyboard','chat helpers','auto name','automatic chat names','suggestions','suggested messages'],
 'instance-branding':['name','icon','identity'],appearance:['theme','color','font','readability'],
 notifications:['sound','alerts'],companion:['Desktop Companion','Tempo','avatar','floating','quick message','notices','crystal','clippy'],updates:['version','channel','automatic updates'],
 repair:['fix','reinstall','recovery','backup'],reset:['reset preferences','start fresh','connections','access','defaults','global appearance','chat helpers','notification presentation'],
 storage:['disk','files','cleanup'],privacy:['privacy & files','access'],
};
export function settingsScope(page){return scopes[page]||'The options below show what each change affects';}
export function settingsSectionPages(section){return section.pages.filter(([page])=>page!=='overview'&&!parents[page]&&!page.startsWith('shell:'));}
export function searchSettings(query,sections=settingsSections){
 const words=query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);if(!words.length)return [];
 return sections.flatMap(section=>section.pages.filter(([id])=>id!=='overview').map(([page,title])=>({page,title,section:section.title})))
  .filter(row=>{const terms=[row.title,row.section,...(aliases[row.page]||[])].join(' ').toLocaleLowerCase();return words.every(word=>terms.includes(word))});
}
export const advancedGroups=[
 {title:'AI configuration',pages:['providers','routing']},
 {title:'Bundles & modules',pages:['app-bundles','add-bundles','defaults','registries']},
 {title:'Tools',pages:['tool-connections']},
 {title:'Performance & support',pages:['ready-conversations','repair','reset','automation','install-app']},
];
const legacySections={setup:['overview','ai-connections','advanced','appearance','voice','providers','routing','defaults','conversation','install-app','runtime'],capabilities:['smart-tools','tool-connections','app-bundles','add-bundles','loaded-modules','registries','share-bundle'],maintenance:['privacy','ready-conversations','updates','diagnostics','history','recall','outputs','publishing','permissions','notifications','automation','repair','reset']};
export function settingsLocation(view={},sections=settingsSections){
 const pages=new Set(sections.flatMap(section=>section.pages.map(([page])=>page)));
 const page=view.panel==='appearance'?'appearance':view.settingsExpanded?.map?.(page=>page==='desktop'?'computers':page).find(page=>pages.has(page))||({capabilities:'app-bundles',maintenance:'updates'})[view.settingsSection]||'ai-connections';
 return {page,section:sections.find(section=>section.pages.some(([key])=>key===page))};
}
export function settingsPatch(page,sections=settingsSections){
 if(page==='desktop')page='computers';
 if(chatSettingsPages[page])return {panel:chatSettingsPages[page],settingsCanvas:false};
 if(['outputs','publishing'].includes(page))return {panel:'settings',settingsExpanded:[page]};
 if(!sections.some(section=>section.pages.some(([id])=>id===page)))throw new Error('Unknown settings page');
 return {panel:'settings',settingsSection:Object.keys(legacySections).find(key=>legacySections[key].includes(page))||'setup',settingsExpanded:[page]};
}
export function settingsUnread(state,section){return section.pages.reduce((sum,[page])=>sum+(state.attention?.pages?.[page]||0),0);}
export function settingsTitle(page,sections=settingsSections){return sections.flatMap(s=>s.pages).find(([id])=>id===page)?.[1]||'Settings';}
export function settingsParent(page,sections=settingsSections){const parent=page.startsWith('shell:')?'advanced':parents[page];return parent&&sections.some(section=>section.pages.some(([id])=>id===parent))?parent:null;}

export function settingsOpenPatch(compact=false){
 return {panel:'settings',toolbarMenuOpen:false,...(compact?{settingsSection:'index',settingsExpanded:[]}:{})};
}
// A native Open link chooses a settings page, never an action or target host.
export function settingsEntry(search){
 const query=new URLSearchParams(search),pages=query.getAll('settings');
 if(pages.length!==1)return null;
 if(pages[0]==='')return 'settings';
 return settingsSections.some(section=>section.pages.some(([page])=>page===pages[0]))?pages[0]:null;
}
