import {settingsCatalog} from './settings-catalog.js';

export const chatSettingsPages={conversation:'session-details',runtime:'chat-advanced','loaded-modules':'chat-models','share-bundle':'chat-models',recall:'chat-memory'};

// Keep page identity and hierarchy in the canonical catalog. Existing view
// routes and aliases remain supported; only their consumer-facing placement changes.
export const settingsSections=settingsCatalog.categories.map(category=>({
 id:category.id,title:category.title,pages:category.pages.map(({id,title})=>[id,title]),
}));
export const advancedGroups=settingsCatalog.advancedGroups;
const pageIndex=new Map(settingsCatalog.categories.flatMap(category=>category.pages.map(page=>[page.id,{category,page}])));
const parents=Object.fromEntries([...pageIndex].filter(([,entry])=>entry.page.parent).map(([id,entry])=>[id,entry.page.parent]));
const legacySections={setup:['overview','ai-connections','advanced','appearance','voice','providers','routing','defaults','conversation','install-app','runtime'],capabilities:['smart-tools','tool-connections','app-bundles','add-bundles','loaded-modules','registries','share-bundle'],maintenance:['privacy','ready-conversations','updates','diagnostics','history','recall','outputs','publishing','permissions','notifications','automation','repair','reset']};

export function settingsScope(page){return pageIndex.get(page)?.page.scope||'The options below show what each change affects';}
export function settingsSectionPages(section){return section.pages.filter(([page])=>page!=='overview'&&!parents[page]&&!page.startsWith('shell:'));}
export function searchSettings(query,sections=settingsSections){
 const words=query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);if(!words.length)return [];
 const matches=text=>words.every(word=>String(text).toLocaleLowerCase().includes(word));
 return sections.flatMap(section=>section.pages.filter(([id])=>id!=='overview').map(([page,title])=>{
  const canonical=pageIndex.get(page),record=canonical?.page;
  const controls=(record?.sections||[]).flatMap(group=>(group.controls||[]).map(control=>({group,control})));
  const match=controls.find(({group,control})=>matches([group.title,control.label,...(control.keywords||[])].join(' ')));
  const pageMatch=matches([title,section.title,record?.scope,...(record?.keywords||[])].join(' '));
  if(!match&&!pageMatch)return null;
  return {page,title,section:record?.parent==='advanced'?'Advanced':section.title,category:section.title,
   ...(match?{group:match.group.title,match:match.control.label}:{})};
 })).filter(Boolean);
}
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
export function settingsTitle(page,sections=settingsSections){return sections.flatMap(section=>section.pages).find(([id])=>id===page)?.[1]||'Settings';}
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
