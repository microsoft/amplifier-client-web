// Browser-local presentation only: never a conversation or server preference.
export const canvasNavigationKey='amplifier.canvas-navigation.v1';
export const canvasNavigationChoices=['auto','tabs','compact'];
export function readCanvasNavigation(storage){
 try{const value=storage?.getItem(canvasNavigationKey);return canvasNavigationChoices.includes(value)?value:'auto'}catch{return 'auto'}
}
export function resolveCanvasNavigation(preference,width,height,previous){
 if(preference!=='auto')return preference;
 if(previous==='tabs')return width<900||height<560?'compact':'tabs';
 return width>=980&&height>=640?'tabs':'compact';
}
// Remove only a shared, word-delimited project prefix. Full titles remain in
// tooltips and the searchable list; distinct suffixes get the scarce tab space.
export function canvasTabLabels(rows){
 const titles=rows.map(row=>row.title||'Untitled');
 let prefix=titles[0]||'';
 for(const title of titles)while(prefix&&!title.startsWith(prefix))prefix=prefix.slice(0,-1);
 const boundary=Math.max(prefix.lastIndexOf(' — '),prefix.lastIndexOf(' / '),prefix.lastIndexOf(' - '));
 return titles.map(title=>boundary>=0&&rows.length>1?title.slice(boundary+3)||title:title);
}
const windowsDrive=path=>/^[a-zA-Z]:([\\/]|$)/.test(path);
const splitPath=raw=>{
 const value=typeof raw==='string'?raw.trim():'';
 if(!value)return null;
 const unc=value.startsWith('\\\\')||value.startsWith('//');
 const trimmed=value.replace(/[\\/]+$/,'');
 const parts=trimmed.split(/[\\/]+/).filter(Boolean);
 if(!parts.length)return null;
 let root='',segments=parts,caseInsensitive=false;
 if(unc&&parts.length>=2){root='//'+parts[0]+'/'+parts[1];segments=parts.slice(2);caseInsensitive=true}
 else if(windowsDrive(trimmed)){root=parts[0];segments=parts.slice(1);caseInsensitive=true}
 else if(trimmed.startsWith('/')){root='/'}
 return {raw:value,root,segments,caseInsensitive};
};
const equalSegment=(a,b,ci)=>ci?a.toLowerCase()===b.toLowerCase():a===b;
function parseArtifactPath(raw,workspacePath=''){
 const parsed=splitPath(raw);
 if(!parsed||!parsed.segments.length)return null;
 const leaf=parsed.segments.at(-1),fullDirs=parsed.segments.slice(0,-1);
 const workspace=splitPath(workspacePath);
 let relative=null,dirs=fullDirs,rootLabel=parsed.root;
 if(workspace&&equalSegment(parsed.root,workspace.root,parsed.caseInsensitive||workspace.caseInsensitive)){
  const ci=parsed.caseInsensitive||workspace.caseInsensitive;
  const prefix=workspace.segments;
  if(parsed.segments.length>prefix.length&&prefix.every((seg,i)=>equalSegment(parsed.segments[i],seg,ci))){
   const relSegments=parsed.segments.slice(prefix.length);
   relative=relSegments.join('/');
   dirs=relSegments.slice(0,-1);
   rootLabel=prefix.at(-1)||workspace.root||'.';
  }
 }
 const fullDisplay=parsed.root==='/'?'/'+parsed.segments.join('/'):parsed.root?parsed.root+'/'+parsed.segments.join('/'):parsed.segments.join('/');
 let dirPath='',displayPath=fullDisplay;
 if(relative){
  dirPath=dirs.length?dirs.join('/')+'/':'';
  displayPath=relative;
 }else if(parsed.root&&parsed.segments.length>3){
  const rootPrefix=parsed.root!=='/'?parsed.root+'/':'';
  dirPath=`${rootPrefix}…/${fullDirs.slice(-2).join('/')}/`;
  displayPath=dirPath+leaf;
 }else{
  dirPath=fullDisplay.slice(0,fullDisplay.length-leaf.length);
  displayPath=fullDisplay;
 }
 const dialogPath=relative||fullDisplay;
 const normalized=parsed.caseInsensitive?fullDisplay.toLowerCase():fullDisplay;
 return {raw:parsed.raw,leaf,relative,dirPath,displayPath,dialogPath,fullDisplay,dirs,fullDirs,rootLabel,root:parsed.root,caseInsensitive:parsed.caseInsensitive,normalized};
}
function joinRootPath(root,tail){
 if(!root)return tail;
 if(!tail)return root;
 return root==='/'?`/${tail}`:`${root}/${tail}`;
}
function formatQualifier(info,depth,allRootsSame){
 const dirs=info.dirs;
 if(!dirs.length){
  if(!allRootsSame&&info.root)return info.root;
  // Distinguish workspace root from a same-named direct subdirectory (e.g. /work/a.md vs /work/work/a.md).
  if(depth>1)return '.';
  return info.rootLabel||'.';
 }
 if(depth>dirs.length){
  if(!allRootsSame&&info.root)return joinRootPath(info.root,info.fullDirs.join('/'));
  const tail=dirs.join('/');
  return info.relative?`./${tail}`:joinRootPath(info.root,tail);
 }
 if(depth<=2)return dirs.slice(-depth).join('/');
 // Preserve the distinguishing ancestor and immediate parent for deep identical tails.
 return `${dirs[dirs.length-depth]}/…/${dirs.at(-1)}`;
}
// Pure document identity for Tabs, Compact picker, Open documents list, and Overview.
// Unique filenames stay uncluttered; duplicate names or basenames get the shortest distinguishing folder.
function assignQualifiers(infos,indices,qualifiers){
 const fileIndices=indices.filter(i=>infos[i].parsed);
 if(fileIndices.length<2)return;
 const roots=new Set(fileIndices.map(i=>{const p=infos[i].parsed;return p.caseInsensitive?p.root.toLowerCase():p.root}));
 const allRootsSame=roots.size<=1;
 const keyAt=(info,depth)=>{
  const p=info.parsed,ci=p.caseInsensitive;
  const raw=formatQualifier(p,depth,allRootsSame);
  return ci?raw.toLowerCase():raw;
 };
 const depths=new Map(fileIndices.map(i=>[i,1]));
 // Allow one extra depth step past dirs.length so root-vs-same-named-subdir or mixed-root paths can separate.
 const maxDepthFor=i=>Math.max(2,infos[i].parsed.dirs.length+1);
 const maxIterations=Math.max(...fileIndices.map(maxDepthFor))+1;
 for(let step=0;step<maxIterations;step++){
  const buckets=new Map();
  for(const i of fileIndices){
   const key=keyAt(infos[i],depths.get(i));
   const list=buckets.get(key)||[];
   list.push(i);
   buckets.set(key,list);
  }
  let advanced=false;
  for(const bucket of buckets.values()){
   if(bucket.length<2)continue;
   const distinctPaths=new Set(bucket.map(i=>infos[i].parsed.normalized));
   if(distinctPaths.size<2)continue;
   for(const i of bucket){
    const cur=depths.get(i),max=maxDepthFor(i);
    if(cur<max){depths.set(i,cur+1);advanced=true}
   }
  }
  if(!advanced)break;
 }
 // Final uniqueness fallback if distinct paths still collide after max directory depth.
 const finalBuckets=new Map();
 for(const i of fileIndices){
  const key=keyAt(infos[i],depths.get(i));
  const list=finalBuckets.get(key)||[];
  list.push(i);
  finalBuckets.set(key,list);
 }
 for(const i of fileIndices){
  const key=keyAt(infos[i],depths.get(i));
  const bucket=finalBuckets.get(key)||[];
  const distinctPaths=new Set(bucket.map(idx=>infos[idx].parsed.normalized));
  const next=distinctPaths.size>1
   ?(infos[i].parsed.relative||infos[i].parsed.fullDisplay)
   :formatQualifier(infos[i].parsed,depths.get(i),allRootsSame);
  if(!qualifiers[i]||depths.get(i)>1||next.length>qualifiers[i].length)qualifiers[i]=next;
 }
}
export function activeCanvasFilePath(state){
 const canvas=state?.canvas||{};
 const rows=(state?.canvasArtifacts||[]).filter(r=>r.sessionId===state?.selectedSessionId&&r.workspaceId===state?.selectedWorkspaceId);
 const row=rows.find(item=>item.id===canvas.id);
 const resourceView=state?.canvasWorkspace?.views?.find(item=>item.viewId==='primary'&&(canvas.id?item.resourceId===canvas.id:!item.resourceId));
 return canvas.path||row?.path||resourceView?.filePaths?.absolute||resourceView?.filePaths?.relative||'';
}
export function canvasFileIdentity(rawPath,workspacePath='',qualifier=''){
 const parsed=parseArtifactPath(rawPath,workspacePath);
 if(!parsed)return null;
 let dirPath=parsed.dirPath,displayPath=parsed.displayPath;
 const abbreviatedExternal=!parsed.relative&&Boolean(parsed.root)&&parsed.fullDirs.length>2;
 const qualifierIncludesLeaf=Boolean(qualifier)&&(qualifier===parsed.leaf||qualifier.endsWith('/'+parsed.leaf));
 // Only substitute a directory qualifier when the external path prefix was abbreviated.
 if(abbreviatedExternal&&qualifier&&qualifier!=='.'&&!qualifierIncludesLeaf&&!dirPath.includes(qualifier+'/')){
  dirPath=`${qualifier}/`;
  displayPath=dirPath+parsed.leaf;
 }
 return {leaf:parsed.leaf,dirPath,displayPath,dialogPath:parsed.dialogPath,fullPath:parsed.raw,relative:parsed.relative};
}
export function canvasDocumentIdentities(rows,{workspacePath='',activeId=null,activePath=''}={}){
 const baseLabels=canvasTabLabels(rows);
 const infos=rows.map((row,index)=>{
  const title=row.title||'Untitled';
  const rawPath=(activeId&&row.id===activeId&&activePath)?activePath:(row.path||'');
  const parsed=parseArtifactPath(rawPath,workspacePath);
  const label=baseLabels[index];
  return {row,title,label,labelKey:label.trim().toLowerCase(),leafKey:parsed?parsed.leaf.toLowerCase():'',parsed};
 });
 const labelGroups=new Map(),leafGroups=new Map();
 infos.forEach((info,index)=>{
  const byLabel=labelGroups.get(info.labelKey)||[];
  byLabel.push(index);
  labelGroups.set(info.labelKey,byLabel);
  if(info.leafKey){
   const byLeaf=leafGroups.get(info.leafKey)||[];
   byLeaf.push(index);
   leafGroups.set(info.leafKey,byLeaf);
  }
 });
 const qualifiers=new Array(rows.length).fill('');
 // Pass 1: disambiguate colliding basenames across folders first.
 for(const indices of leafGroups.values()){
  if(indices.length>=2)assignQualifiers(infos,indices,qualifiers);
 }
 // Pass 2: disambiguate colliding display labels without undoing Pass 1 folder qualifiers.
 for(const indices of labelGroups.values()){
  if(indices.length<2)continue;
  const fileIndices=indices.filter(i=>infos[i].parsed);
  if(fileIndices.length===1){
   if(!qualifiers[fileIndices[0]])qualifiers[fileIndices[0]]=formatQualifier(infos[fileIndices[0]].parsed,1,true);
  }else if(fileIndices.length>=2){
   const leafCounts=new Map();
   for(const i of fileIndices)leafCounts.set(infos[i].leafKey,(leafCounts.get(infos[i].leafKey)||0)+1);
   const sameLeaf=[],distinctLeaf=[];
   for(const i of fileIndices)(leafCounts.get(infos[i].leafKey)>1?sameLeaf:distinctLeaf).push(i);
   for(const i of distinctLeaf){
    const existing=qualifiers[i],leaf=infos[i].parsed.leaf;
    qualifiers[i]=existing&&existing!==leaf&&!existing.endsWith('/'+leaf)?`${existing}/${leaf}`:leaf;
   }
   if(sameLeaf.length>=2)assignQualifiers(infos,sameLeaf,qualifiers);
  }
 }
 // Pass 3: guarantee uniqueness of (label, qualifier) across distinct normalized paths.
 const compositeBuckets=new Map();
 infos.forEach((info,index)=>{
  if(!info.parsed)return;
  const key=`${info.labelKey}\u0000${(qualifiers[index]||'').toLowerCase()}`;
  const list=compositeBuckets.get(key)||[];
  list.push(index);
  compositeBuckets.set(key,list);
 });
 for(const bucket of compositeBuckets.values()){
  if(bucket.length<2)continue;
  const distinctPaths=new Set(bucket.map(i=>infos[i].parsed.normalized));
  if(distinctPaths.size<2)continue;
  for(const i of bucket)qualifiers[i]=infos[i].parsed.dialogPath;
 }
 return infos.map((info,index)=>{
  const qualifier=qualifiers[index];
  const file=info.parsed?canvasFileIdentity(info.parsed.raw,workspacePath,qualifier):null;
  const displayPath=file?.displayPath||'';
  const dialogPath=file?.dialogPath||'';
  const dirPath=file?.dirPath||'';
  const fullPath=info.parsed?.raw||'';
  const leaf=info.parsed?.leaf||'';
  const tooltipPath=info.parsed?(info.parsed.relative?info.parsed.relative:info.parsed.fullDisplay):'';
  const titleMatchesLeaf=info.parsed&&info.title.trim().toLowerCase()===leaf.toLowerCase();
  const tooltip=fullPath?(titleMatchesLeaf?tooltipPath:`${info.title} — ${tooltipPath}`):info.title;
  const accessibleTitle=qualifier?`${info.title} (${qualifier})`:info.title;
  return {
   label:info.label,
   title:info.title,
   leaf,
   dirPath,
   qualifier,
   accessibleTitle,
   displayPath,
   dialogPath,
   fullPath,
   tooltip
  };
 });
}