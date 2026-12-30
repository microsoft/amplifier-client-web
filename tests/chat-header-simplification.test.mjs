// Source-contract checks only. The paired-app owner verifies native activation,
// target geometry and appearance after selecting the reviewed source candidate.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const source=await readFile(new URL('../src/work-shell.jsx',import.meta.url),'utf8');
const css=await readFile(new URL('../src/work-shell.css',import.meta.url),'utf8');
const navigation=await readFile(new URL('../src/shell/navigation-components.jsx',import.meta.url),'utf8');
const header=source.slice(source.indexOf('export function WorkHeader('),source.indexOf('export function WorkspaceFiles('));
const sidebar=navigation.slice(navigation.indexOf('function QuietSidebar('),navigation.indexOf('export function ConversationList('));

test('chat header removes the redundant workspace shortcut rather than adding a replacement control',()=>{
 assert.doesNotMatch(header,/a-work-crumb|<Folder\b|<ChevronRight\b[^>]*aria-hidden|nav\.browse\(/);
 assert.doesNotMatch(header,/newChatSetup\(/,'The removed shortcut needs no draft workspace lookup');
 assert.match(source,/<Folder\/><span>\{setup\.location/,'Folder is still used by the ordinary workspace chooser');
 assert.match(source,/<ChevronRight\/><\/button>\{open&&<WorkDialog/,'The chooser still uses ChevronRight');
});

test('owned header stylesheet drops the obsolete crumb and separator rules',()=>{
 assert.doesNotMatch(css,/\.a-work-crumb|\.a-work-heading svg/);
 assert.match(css,/@media\(max-width:760px\)\{[^]*?#amp-one\.a-approachable-shell \.a-work-brand\{display:none\}/,'Do not remove the remaining mobile brand rule with the crumb selectors');
});

test('single title is a heading container rather than a breadcrumb navigation landmark',()=>{
 assert.match(header,/<div className="a-work-heading"><strong[^]*?\{title\}<\/strong><\/div>/);
 assert.doesNotMatch(header,/aria-label="Breadcrumb"|<nav className="a-work-heading"/);
 assert.match(header,/surface==='workspace'\?workspace\?\.name\|\|'Workspace':displayTitle/,'Workspace pages still expose their own title');
 assert.match(header,/role:'heading','aria-level':1,'data-part':'session-heading','data-session-id':session\.id,tabIndex:headingOverflow\?0:-1/);
});

test('header keeps Home, history, navigation, Canvas toggle and adaptive measurement without redundant header "i"',()=>{
 assert.match(header,/aria-label="Home"[^]*?onClick=\{\(\)=>nav\.home\(/);
 assert.match(header,/<DestinationHistory history=\{nav\.history\} onVisit=\{nav\.visitHistory\} onRecent=\{nav\.visitRecent\}/);
 assert.match(header,/id="navigation-toggle"[^]*?aria-controls="workspace-navigation"/);
 assert.doesNotMatch(header,/<SessionActionMenu|aria-label="Chat"/,'Header "i" menu is retired in favor of Canvas Overview and sidebar chat menus');
 assert.match(header,/<CanvasToggle state=\{state\} act=\{act\} layout=\{presentation\.layout\}/);
 assert.match(header,/const observer=new ResizeObserver\(measure\);observer\.observe\(node\)/);
 assert.match(header,/style\.setProperty\('--a-navigation-top',`\$\{node\.getBoundingClientRect\(\)\.bottom\}px`\)/);
});

test('ordinary sidebar and workspace browser routes remain available without header duplication or Settings',()=>{
 assert.match(sidebar,/<SidebarSection id="workspaces" title="Workspaces"/);
 assert.match(sidebar,/<WorkspaceExplorer[^]*?onSelect=\{row=>navigation\.browse\('workspace',row\.workspaceId\)\}/);
 assert.match(sidebar,/onClick=\{\(\)=>navigation\.browse\('workspaces'\)\}>All workspaces/);
 const browser=source.slice(source.indexOf('function WorkBrowser('),source.indexOf('export function WorkSurface('));
 assert.match(browser,/<WorkspaceExplorer[^]*?onSelect=\{row=>nav\.browse\('workspace',row\.workspaceId,\{orient:true\}\)\}/);
 assert.match(browser,/const title=surface==='workspace'\?workspacePending\?'Loading workspace…':workspace\?\.name/);
 assert.match(browser,/CopyDetail label="Folder" value=\{workspace\.path\}/,'Workspace context remains on the normal Details page');
});
