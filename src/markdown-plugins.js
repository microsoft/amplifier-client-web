export const GFM_OPTIONS=Object.freeze({singleTilde:false});

const SAFE_PAIRED_TAGS=new Set(['ul','ol','li','sup','sub','kbd','details','summary','u','small','mark']);
const STANDARD_HTML_TAGS=new Set([
 'a','abbr','address','applet','area','article','aside','audio','b','base','bdi','bdo','big','blink','blockquote','body','br','button',
 'canvas','caption','center','cite','code','col','colgroup','data','datalist','dd','del','details','dfn','dialog','dir','div','dl','dt',
 'em','embed','fieldset','figcaption','figure','font','footer','form','frame','frameset',
 'h1','h2','h3','h4','h5','h6','head','header','hgroup','hr','html','i','iframe','img','input','ins','kbd','keygen',
 'label','legend','li','link','main','map','mark','marquee','math','menu','menuitem','meta','meter',
 'nav','nobr','noembed','noframes','noscript','object','ol','optgroup','option','output',
 'p','param','picture','plaintext','portal','pre','progress','q','rb','rp','rt','rtc','ruby',
 's','samp','script','search','section','select','slot','small','source','span','strike','strong','style','sub','summary','sup','svg',
 'table','tbody','td','template','textarea','tfoot','th','thead','time','title','tr','track','tt',
 'u','ul','var','video','wbr','xmp',
]);

const SINGLE_TAG_RE=/^<(\/)?([A-Za-z][A-Za-z0-9_-]*)(?:\s+([^>]*?))?\s*(\/)?>$/;
const PLACEHOLDER_RE=/^<([A-Za-z_][A-Za-z0-9_.-]*)>$/;
const DETAILS_OPEN_ATTR_RE=/^open(?:=(?:""|''|"open"|'open'|open))?$/i;

function parseSafeTag(raw){
 const match=SINGLE_TAG_RE.exec(raw.trim());
 if(!match)return null;
 const closing=Boolean(match[1]);
 const tag=match[2].toLowerCase();
 const attrs=(match[3]||'').trim();
 const selfClosing=Boolean(match[4]);
 if(tag==='br'){
  if(closing||attrs!=='')return null;
  return {kind:'break'};
 }
 if(!SAFE_PAIRED_TAGS.has(tag))return null;
 if(closing)return attrs===''&&!selfClosing?{kind:'close',tag}:null;
 if(selfClosing)return null;
 if(attrs==='')return {kind:'open',tag,properties:{}};
 if(tag==='details'&&DETAILS_OPEN_ATTR_RE.test(attrs))return {kind:'open',tag,properties:{open:true}};
 return null;
}

// Tokenize an mdast html node ONLY when every tag inside it is an allowlisted
// safe tag (zero attributes except boolean `open` on <details>). Any unknown or
// unsafe tag returns null so skipHtml drops it as before.
function tokenizeSafeHtml(value,position){
 const single=parseSafeTag(value);
 if(single)return [{...single,position}];
 const placeholder=PLACEHOLDER_RE.exec(value);
 if(placeholder){
  const name=placeholder[1];
  const isSingleUpperGeneric=/^[A-Z]$/.test(name);
  if(isSingleUpperGeneric||!STANDARD_HTML_TAGS.has(name.toLowerCase())){
   return [{kind:'text',value,position}];
  }
  return null;
 }
 const tagRe=/<\/?[A-Za-z][^>]*>/g;
 const tokens=[];
 let cursor=0,foundTag=false;
 for(const match of value.matchAll(tagRe)){
  const parsed=parseSafeTag(match[0]);
  if(!parsed)return null;
  foundTag=true;
  if(match.index>cursor)tokens.push({kind:'text',value:value.slice(cursor,match.index)});
  tokens.push(parsed);
  cursor=match.index+match[0].length;
 }
 if(!foundTag)return null;
 if(cursor<value.length)tokens.push({kind:'text',value:value.slice(cursor)});
 return tokens;
}

function makeElement(tag,properties,children){
 return {type:'safeHtml',data:{hName:tag,hProperties:properties},children};
}

function transformChildren(children){
 const stack=[{tag:null,properties:null,children:[]}];
 const top=()=>stack[stack.length-1];
 const closeTop=()=>{
  const frame=stack.pop();
  top().children.push(makeElement(frame.tag,frame.properties,frame.children));
 };
 for(const child of children){
  if(child.type==='html'){
   const tokens=tokenizeSafeHtml(child.value,child.position);
   if(!tokens){top().children.push(child);continue}
   for(const token of tokens){
    if(token.kind==='break'){
     top().children.push({type:'break',...(token.position?{position:token.position}:{})});
    }else if(token.kind==='text'){
     if(token.value)top().children.push({type:'text',value:token.value,...(token.position?{position:token.position}:{})});
    }else if(token.kind==='open'){
     // Auto-close an unclosed <li> before opening a sibling <li>.
     if(token.tag==='li'&&top().tag==='li')closeTop();
     stack.push({tag:token.tag,properties:token.properties,children:[]});
    }else if(token.kind==='close'){
     let matchIndex=-1;
     for(let i=stack.length-1;i>=1;i--){if(stack[i].tag===token.tag){matchIndex=i;break}}
     if(matchIndex>=1){while(stack.length-1>=matchIndex)closeTop()}
    }
   }
   continue;
  }
  if(Array.isArray(child.children))child.children=transformChildren(child.children);
  top().children.push(child);
 }
 // Preserve children of any unclosed safe tags rather than dropping content.
 while(stack.length>1){
  const orphan=stack.pop();
  top().children.push(...orphan.children);
 }
 return stack[0].children;
}

// Allow a tiny, attribute-free set of structural/inline HTML tags (<br>, lists
// in table cells, <details>/<summary>, <sup>/<sub>/<kbd>) and preserve non-HTML
// angle-bracket placeholders like <T> or <session_id> as escaped text, while
// leaving all raw/unsafe HTML to be stripped by skipHtml.
export function remarkSafeHtml(){
 return tree=>{
  if(Array.isArray(tree.children))tree.children=transformChildren(tree.children);
 };
}
