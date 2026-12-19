export const MAX_CLIPBOARD_HTML_CHARS=200_000;
export const MAX_CLIPBOARD_HTML_NODES=4_000;
export const MAX_CLIPBOARD_HTML_DEPTH=40;

const VOID_TAGS=new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);
const DROP_TAGS=new Set(['script','style','noscript','iframe','object','embed','applet','template','head','title','svg','math','canvas','audio','video','form','button','input','select','textarea','option','optgroup','fieldset','legend','meta','link','base']);
const BLOCK_TAGS=new Set(['address','article','aside','blockquote','body','caption','dd','details','dialog','div','dl','dt','figcaption','figure','footer','h1','h2','h3','h4','h5','h6','header','hr','html','li','main','nav','ol','p','pre','section','summary','table','tbody','td','tfoot','th','thead','tr','ul']);
const RAW_TEXT_TAGS=new Set(['script','style','textarea','title']);
const NAMED_ENTITIES={
 amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:'\u00a0',ndash:'\u2013',mdash:'\u2014',
 hellip:'\u2026',lsquo:'\u2018',rsquo:'\u2019',ldquo:'\u201c',rdquo:'\u201d',bull:'\u2022',
 middot:'\u00b7',copy:'\u00a9',reg:'\u00ae',trade:'\u2122',times:'\u00d7',divide:'\u00f7',
 larr:'\u2190',rarr:'\u2192',uarr:'\u2191',darr:'\u2193',laquo:'\u00ab',raquo:'\u00bb',
};

function decodeEntities(text){
 if(!text||!text.includes('&'))return text;
 return text.replace(/&(?:#(\d+)|#[xX]([0-9a-fA-F]+)|([a-zA-Z][a-zA-Z0-9]+));/g,(match,dec,hex,name)=>{
  if(dec!==undefined){
   const code=Number.parseInt(dec,10);
   if(code>0&&code<=0x10ffff&&!(code>=0xd800&&code<=0xdfff))return String.fromCodePoint(code);
   return '';
  }
  if(hex!==undefined){
   const code=Number.parseInt(hex,16);
   if(code>0&&code<=0x10ffff&&!(code>=0xd800&&code<=0xdfff))return String.fromCodePoint(code);
   return '';
  }
  const lower=name.toLowerCase();
  return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES,lower)?NAMED_ENTITIES[lower]:match;
 });
}

function parseAttributes(raw){
 const attrs=Object.create(null);
 if(!raw)return attrs;
 const len=raw.length;
 let i=0;
 while(i<len){
  while(i<len&&/[\s/]/.test(raw[i]))i++;
  if(i>=len)break;
  const nameStart=i;
  while(i<len&&!/[\s=/>]/.test(raw[i]))i++;
  const name=raw.slice(nameStart,i).toLowerCase();
  while(i<len&&/\s/.test(raw[i]))i++;
  let value='';
  if(i<len&&raw[i]==='='){
   i++;
   while(i<len&&/\s/.test(raw[i]))i++;
   if(i<len&&(raw[i]==='"'||raw[i]==="'")){
    const quote=raw[i++];
    const valStart=i;
    while(i<len&&raw[i]!==quote)i++;
    value=raw.slice(valStart,i);
    if(i<len&&raw[i]===quote)i++;
   }else{
    const valStart=i;
    while(i<len&&!/[\s>]/.test(raw[i]))i++;
    value=raw.slice(valStart,i);
   }
  }
  if(name&&!Object.prototype.hasOwnProperty.call(attrs,name)){
   attrs[name]=decodeEntities(value);
  }
 }
 return attrs;
}

function parseStyle(style){
 const result=Object.create(null);
 if(!style)return result;
 for(const part of style.split(';')){
  const idx=part.indexOf(':');
  if(idx===-1)continue;
  const key=part.slice(0,idx).trim().toLowerCase();
  const val=part.slice(idx+1).replace(/!important\s*$/i,'').trim().toLowerCase();
  if(key)result[key]=val;
 }
 return result;
}

function isBoldStyle(styles){
 const fw=styles['font-weight'];
 if(!fw)return false;
 if(fw==='bold'||fw==='bolder')return true;
 const num=Number.parseInt(fw,10);
 return Number.isFinite(num)&&num>=600;
}

function isExplicitlyNormalWeight(styles){
 const fw=styles['font-weight'];
 if(!fw)return false;
 if(fw==='normal'||fw==='lighter')return true;
 const num=Number.parseInt(fw,10);
 return Number.isFinite(num)&&num<600;
}

function isItalicStyle(styles){
 const fs=styles['font-style'];
 return fs==='italic'||fs==='oblique';
}

function isExplicitlyNormalStyle(styles){
 return styles['font-style']==='normal';
}

function isStrikeStyle(styles){
 const td=(styles['text-decoration']||styles['text-decoration-line']||'');
 return /\bline-through\b/.test(td);
}

function isExplicitlyNoStrike(styles){
 const td=(styles['text-decoration']||styles['text-decoration-line']||'');
 return td==='none';
}

function isBoldElement(tag,styles={}){
 if(tag==='strong'||tag==='b')return !isExplicitlyNormalWeight(styles);
 return tag==='span'&&isBoldStyle(styles);
}

function isItalicElement(tag,styles={}){
 if(tag==='em'||tag==='i')return !isExplicitlyNormalStyle(styles);
 return tag==='span'&&isItalicStyle(styles);
}

function isStrikeElement(tag,styles={}){
 if(tag==='s'||tag==='del'||tag==='strike')return !isExplicitlyNoStrike(styles);
 return tag==='span'&&isStrikeStyle(styles);
}

function isHiddenStyle(styles){
 return styles.display==='none'||styles.visibility==='hidden';
}

function isPreWhitespaceStyle(styles){
 const ws=styles['white-space']||'';
 return ws==='pre'||ws==='pre-wrap'||ws==='break-spaces';
}

function isMonospaceStyle(styles){
 const ff=styles['font-family']||'';
 return /\b(monospace|ui-monospace|consolas|courier|menlo|monaco|cascadia|fira\s*code|sf\s*mono|sfmono|jetbrains\s*mono|source\s*code\s*pro|inconsolata|hack|mono)\b/.test(ff);
}

function sanitizeHref(raw){
 if(!raw)return null;
 const trimmed=raw.replace(/[\u0000-\u001f\u007f]+/g,'').trim();
 if(!trimmed)return null;
 if(/^(?:https?:|mailto:|tel:)/i.test(trimmed))return trimmed;
 return null;
}

function parseHtmlTree(input){
 const root={type:'element',tag:'root',attrs:Object.create(null),children:[]};
 const stack=[root];
 let i=0;
 const len=input.length;
 let nodeCount=0;
 let hasElements=false;

 const pushText=raw=>{
  if(!raw)return;
  const decoded=decodeEntities(raw);
  if(!decoded)return;
  const parent=stack[stack.length-1];
  const last=parent.children[parent.children.length-1];
  if(last&&last.type==='text'){last.value+=decoded;return;}
  if(++nodeCount>MAX_CLIPBOARD_HTML_NODES)return;
  parent.children.push({type:'text',value:decoded});
 };

 while(i<len&&nodeCount<=MAX_CLIPBOARD_HTML_NODES){
  const lt=input.indexOf('<',i);
  if(lt===-1){
   pushText(input.slice(i));
   break;
  }
  if(lt>i){
   pushText(input.slice(i,lt));
   if(nodeCount>MAX_CLIPBOARD_HTML_NODES)break;
  }

  if(input.startsWith('<!--',lt)){
   const end=input.indexOf('-->',lt+4);
   i=end===-1?len:end+3;
   continue;
  }
  if(input.startsWith('<![CDATA[',lt)){
   const end=input.indexOf(']]>',lt+9);
   if(end===-1){pushText(input.slice(lt+9));i=len;}
   else{pushText(input.slice(lt+9,end));i=end+3;}
   continue;
  }
  if(/^<!|^<\?/i.test(input.slice(lt,lt+2))){
   const end=input.indexOf('>',lt+2);
   i=end===-1?len:end+1;
   continue;
  }

  // Closing tag
  if(input[lt+1]==='/'){
   const closeEnd=input.indexOf('>',lt+2);
   if(closeEnd===-1){i=len;break;}
   const closeTag=input.slice(lt+2,closeEnd).trim().toLowerCase().split(/\s+/)[0];
   for(let s=stack.length-1;s>0;s--){
    if(stack[s].tag===closeTag){
     stack.length=s;
     break;
    }
   }
   i=closeEnd+1;
   continue;
  }

  // Opening tag must start with ASCII letter
  if(!/[a-zA-Z]/.test(input[lt+1]||'')){
   pushText('<');
   i=lt+1;
   continue;
  }

  // Find tag end respecting quoted attribute values
  let j=lt+1;
  while(j<len&&/[a-zA-Z0-9:-]/.test(input[j]))j++;
  const tag=input.slice(lt+1,j).toLowerCase();
  let quote=null;
  let tagEnd=-1;
  for(let k=j;k<len;k++){
   const ch=input[k];
   if(quote){
    if(ch===quote)quote=null;
   }else if(ch==='"'||ch==="'"){
    quote=ch;
   }else if(ch==='>'){
    tagEnd=k;
    break;
   }
  }
  if(tagEnd===-1){
   // Malformed unclosed tag: skip to end safely
   i=len;
   break;
  }

  hasElements=true;
  let attrText=input.slice(j,tagEnd);
  const selfClosing=/\/\s*$/.test(attrText);
  if(selfClosing)attrText=attrText.replace(/\/\s*$/,'');
  i=tagEnd+1;

  // Raw text tags (script/style/textarea/title): skip until matching closing tag
  if(RAW_TEXT_TAGS.has(tag)&&!selfClosing){
   const closePattern=new RegExp(`</${tag}\\s*>`,'i');
   const match=closePattern.exec(input.slice(i));
   i=match?i+match.index+match[0].length:len;
   continue;
  }

  if(DROP_TAGS.has(tag)){
   if(!selfClosing&&!VOID_TAGS.has(tag)){
    // Consume dropped container subtree safely by pushing a dropped marker
    if(stack.length<MAX_CLIPBOARD_HTML_DEPTH){
     stack.push({type:'element',tag,attrs:Object.create(null),children:[],dropped:true});
    }
   }
   continue;
  }

  // If currently inside a dropped container, skip children
  if(stack.some(el=>el.dropped)){
   if(!selfClosing&&!VOID_TAGS.has(tag)&&stack.length<MAX_CLIPBOARD_HTML_DEPTH){
    stack.push({type:'element',tag,attrs:Object.create(null),children:[],dropped:true});
   }
   continue;
  }

  // Auto-close implicit peers for common malformed/unclosed HTML (li inside li, p inside p, tr/td/th)
  const top=stack[stack.length-1];
  if(tag==='p'&&top.tag==='p')stack.pop();
  else if(tag==='li'&&top.tag==='li')stack.pop();
  else if((tag==='td'||tag==='th')&&(top.tag==='td'||top.tag==='th'))stack.pop();
  else if(tag==='tr'&&(top.tag==='td'||top.tag==='th')){stack.pop();if(stack[stack.length-1].tag==='tr')stack.pop();}
  else if(tag==='tr'&&top.tag==='tr')stack.pop();

  const attrs=parseAttributes(attrText);
  const styles=parseStyle(attrs.style);
  const el={type:'element',tag,attrs,styles,children:[]};
  if(isHiddenStyle(styles)){
   if(!selfClosing&&!VOID_TAGS.has(tag)&&stack.length<MAX_CLIPBOARD_HTML_DEPTH){
    stack.push({...el,dropped:true});
   }
   continue;
  }

  if(++nodeCount>MAX_CLIPBOARD_HTML_NODES)break;
  stack[stack.length-1].children.push(el);
  if(!selfClosing&&!VOID_TAGS.has(tag)&&stack.length<MAX_CLIPBOARD_HTML_DEPTH){
   stack.push(el);
  }
 }

 return {root,hasElements,truncated:nodeCount>MAX_CLIPBOARD_HTML_NODES};
}

function escapeInlineText(text){
 return text
  .replace(/([\\`*_~\[\]<>])/g,'\\$1')
  .replace(/&(?=(?:#\d+|#[xX][0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]{1,31});)/g,'\\&');
}

function endsWithUnescapedBang(str){
 if(!str.endsWith('!'))return false;
 let slashes=0;
 for(let i=str.length-2;i>=0&&str[i]==='\\';i--)slashes++;
 return slashes%2===0;
}

function escapeLeadingLineMarkers(text){
 return text.replace(/(^|\n)([ \t]*)(#{1,6}[ \t]|>[ \t]?|[-+*][ \t]|\d+\.[ \t])/g,(m,nl,ws,marker)=>{
  if(marker.startsWith('#'))return `${nl}${ws}\\${marker}`;
  if(marker.startsWith('>'))return `${nl}${ws}\\${marker}`;
  if(/^\d+\./.test(marker))return `${nl}${ws}${marker.replace('.','\\.')}`;
  return `${nl}${ws}\\${marker}`;
 });
}

function formatCodeSpan(raw){
 const cleaned=raw.replace(/\r\n?/g,'\n').replace(/\n+/g,' ');
 if(!cleaned)return '';
 const matches=cleaned.match(/`+/g)||[];
 let fenceLen=1;
 for(const m of matches)if(m.length>=fenceLen)fenceLen=m.length+1;
 const fence='`'.repeat(fenceLen);
 const needsSpace=cleaned.startsWith('`')||cleaned.endsWith('`')||(cleaned.startsWith(' ')&&cleaned.endsWith(' ')&&cleaned.trim().length>0);
 return needsSpace?`${fence} ${cleaned} ${fence}`:`${fence}${cleaned}${fence}`;
}

function extractRawText(node){
 if(node.type==='text')return node.value;
 if(node.tag==='br')return '\n';
 let out='';
 for(const child of node.children||[])out+=extractRawText(child);
 return out;
}

function normalizeInlineWhitespace(text){
 return text.replace(/\u00a0/g,' ').replace(/[ \t\r\n]+/g,' ');
}

function wrapDelimiter(content,delimiter){
 if(!content)return '';
 const leading=content.match(/^[ \t\n]+/)?.[0]||'';
 const trailing=content.match(/[ \t\n]+$/)?.[0]||'';
 const core=content.slice(leading.length,content.length-trailing.length);
 if(!core)return content;
 return `${leading}${delimiter}${core}${delimiter}${trailing}`;
}

function formatLinkDestination(href){
 if(/[()\s<>]/.test(href))return `<${href.replace(/[<>]/g,encodeURIComponent)}>`;
 return href;
}

function extractLinkLabel(node,ctx){
 // ProseMirror's composerSchema places strong/em outside link (strong(link(...))) while
 // strike/code sit inside link (link(strike(...)), link(code(...))).
 // If an <a> wraps a single strong/em element (or vice versa), hoisting strong/em outside
 // ensures canonical CommonMark that round-trips cleanly through parseComposer.
 const children=(node.children||[]).filter(c=>!(c.type==='text'&&!c.value));
 if(children.length===1&&children[0].type==='element'){
  const only=children[0];
  if(isBoldElement(only.tag,only.styles||{})){
   const inner=extractLinkLabel(only,ctx);
   return {text:inner.text,strong:true,em:inner.em};
  }
  if(isItalicElement(only.tag,only.styles||{})){
   const inner=extractLinkLabel(only,ctx);
   return {text:inner.text,strong:inner.strong,em:true};
  }
 }
 return {text:renderInlineNodes(node.children||[],{...ctx,inLink:true}),strong:false,em:false};
}

function renderInlineNode(node,ctx){
 if(node.type==='text'){
  const normalized=normalizeInlineWhitespace(node.value);
  if(!normalized)return '';
  return escapeInlineText(normalized);
 }
 const tag=node.tag;
 const styles=node.styles||{};
 if(tag==='br')return '\n';
 if(tag==='img'){
  if(ctx.ignoreImageAlt)return '';
  const alt=(node.attrs.alt||'').trim();
  return alt?escapeInlineText(normalizeInlineWhitespace(alt)):'';
 }
 if(tag==='code'||tag==='kbd'||tag==='samp'||tag==='tt'){
  const raw=extractRawText(node).replace(/\u00a0/g,' ');
  if(!raw)return '';
  return formatCodeSpan(raw);
 }
 if(tag==='a'){
  const href=sanitizeHref(node.attrs.href);
  if(!href)return renderInlineNodes(node.children||[],ctx);
  if(ctx.inLink)return renderInlineNodes(node.children||[],ctx);
  const {text:labelRaw,strong,em}=extractLinkLabel(node,ctx);
  const label=labelRaw.trim();
  if(!label)return '';
  const escapedLabel=label.replace(/(^|[^\\])\[/g,'$1\\[').replace(/(^|[^\\])\]/g,'$1\\]');
  let out=`[${escapedLabel}](${formatLinkDestination(href)})`;
  if(strong&&!ctx.strong)out=wrapDelimiter(out,'**');
  if(em&&!ctx.em)out=wrapDelimiter(out,'*');
  return out;
 }

 const isStrong=isBoldElement(tag,styles);
 const isEm=isItalicElement(tag,styles);
 const isStrike=isStrikeElement(tag,styles);
 const isMono=tag==='span'&&isMonospaceStyle(styles)&&!node.children.some(c=>c.type==='element');

 if(isMono){
  const raw=extractRawText(node).replace(/\u00a0/g,' ');
  return raw.trim()?formatCodeSpan(raw):'';
 }

 const nextCtx={
  ...ctx,
  strong:ctx.strong||isStrong,
  em:ctx.em||isEm,
  strike:ctx.strike||isStrike,
 };
 let inner=renderInlineNodes(node.children||[],nextCtx);
 if(!inner)return '';

 if(isStrike&&!ctx.strike)inner=wrapDelimiter(inner,'~~');
 if(isEm&&!ctx.em)inner=wrapDelimiter(inner,'*');
 if(isStrong&&!ctx.strong)inner=wrapDelimiter(inner,'**');
 return inner;
}

function renderInlineNodes(nodes,ctx={strong:false,em:false,strike:false,inLink:false,ignoreImageAlt:false}){
 let out='';
 for(const child of nodes){
  const part=renderInlineNode(child,ctx);
  if(!part)continue;
  if(out.endsWith(' ')&&part.startsWith(' '))out+=part.slice(1);
  else{
   if(part.startsWith('[')&&endsWithUnescapedBang(out))out=`${out.slice(0,-1)}\\!`;
   out+=part;
  }
 }
 return out;
}

function cleanInlineParagraph(raw){
 if(!raw)return '';
 const lines=raw.split('\n').map(line=>line.replace(/[ \t]+/g,' ').trim());
 const compact=[];
 for(const line of lines){
  if(!line){
   if(compact.length&&compact[compact.length-1]!=='')compact.push('');
  }else{
   compact.push(line);
  }
 }
 while(compact.length&&compact[0]==='')compact.shift();
 while(compact.length&&compact[compact.length-1]==='')compact.pop();
 return escapeLeadingLineMarkers(compact.join('\n'));
}

function hasBlockDescendants(nodes){
 for(const n of nodes||[]){
  if(n.type!=='element')continue;
  if(BLOCK_TAGS.has(n.tag))return true;
  if(hasBlockDescendants(n.children))return true;
 }
 return false;
}

function extractCodeLanguage(preNode){
 const codeEl=(preNode.children||[]).find(c=>c.type==='element'&&c.tag==='code');
 const cls=(codeEl?.attrs?.class||preNode.attrs?.class||'');
 const match=cls.match(/(?:language-|lang-)([a-zA-Z0-9_+#.-]+)/i);
 return match?match[1].toLowerCase():'';
}

function renderCodeBlock(preNode){
 let raw=extractRawText(preNode).replace(/\r\n?/g,'\n').replace(/\u00a0/g,' ');
 raw=raw.replace(/^\n/,'').replace(/\n+$/,'');
 if(!raw)return '';
 const lang=extractCodeLanguage(preNode);
 const runs=raw.match(/`{3,}/g)||[];
 let fenceLen=3;
 for(const r of runs)if(r.length>=fenceLen)fenceLen=r.length+1;
 const fence='`'.repeat(fenceLen);
 return `${fence}${lang}\n${raw}\n${fence}`;
}

function inlineCtx(opts){
 return {strong:false,em:false,strike:false,inLink:false,ignoreImageAlt:Boolean(opts?.ignoreImageAlt)};
}

function renderBlockquote(node,opts){
 const inner=renderBlocks(node.children||[],opts).trim();
 if(!inner)return '';
 return inner.split('\n').map(line=>line?`> ${line}`:'>').join('\n');
}

function renderListItem(liNode,marker,indentWidth,opts){
 const parts=[];
 let inlineBuf=[];
 const flushInline=()=>{
  if(!inlineBuf.length)return;
  const text=cleanInlineParagraph(renderInlineNodes(inlineBuf,inlineCtx(opts)));
  inlineBuf=[];
  if(text)parts.push({kind:'text',value:text});
 };

 for(const child of liNode.children||[]){
  if(child.type==='element'&&(child.tag==='ul'||child.tag==='ol')){
   flushInline();
   const nested=renderList(child,child.tag==='ol',opts);
   if(nested)parts.push({kind:'list',value:nested});
  }else if(child.type==='element'&&BLOCK_TAGS.has(child.tag)){
   flushInline();
   const blk=renderBlockNode(child,opts);
   if(blk)parts.push({kind:'block',value:blk});
  }else{
   inlineBuf.push(child);
  }
 }
 flushInline();

 if(!parts.length)return '';
 const pad=' '.repeat(indentWidth);
 const first=parts[0];
 const lines=[];
 if(first.kind==='list'){
  // Nested list directly inside <li> without leading text
  lines.push(`${marker}`);
  for(const l of first.value.split('\n'))lines.push(l?`${pad}${l}`:'');
 }else{
  const firstLines=first.value.split('\n');
  lines.push(`${marker}${firstLines[0]}`);
  for(let k=1;k<firstLines.length;k++)lines.push(firstLines[k]?`${pad}${firstLines[k]}`:'');
 }

 for(let p=1;p<parts.length;p++){
  const part=parts[p];
  if(part.kind!=='list')lines.push('');
  for(const l of part.value.split('\n'))lines.push(l?`${pad}${l}`:'');
 }
 return lines.join('\n');
}

function renderList(listNode,ordered,opts){
 const startAttr=Number.parseInt(listNode.attrs?.start||'',10);
 let num=Number.isFinite(startAttr)&&startAttr>0?startAttr:1;
 const items=[];
 for(const child of listNode.children||[]){
  if(child.type==='element'&&child.tag==='li'){
   const marker=ordered?`${num}. `:'- ';
   const rendered=renderListItem(child,marker,marker.length,opts);
   if(rendered)items.push(rendered);
   if(ordered)num++;
  }else if(child.type==='element'&&(child.tag==='ul'||child.tag==='ol')){
   // Malformed HTML where nested <ul>/<ol> is a direct child of <ul>/<ol>
   const nested=renderList(child,child.tag==='ol',opts);
   if(nested){
    const pad='  ';
    const indented=nested.split('\n').map(l=>l?`${pad}${l}`:'').join('\n');
    if(items.length)items[items.length-1]+=`\n${indented}`;
    else items.push(nested);
   }
  }
 }
 return items.join('\n');
}

function collectTableRows(tableNode,opts){
 const rows=[];
 const visit=node=>{
  for(const child of node.children||[]){
   if(child.type!=='element')continue;
   if(child.tag==='tr'){
    const cells=[];
    let hasSpan=false;
    for(const cell of child.children||[]){
     if(cell.type!=='element'||(cell.tag!=='td'&&cell.tag!=='th'))continue;
     const colspan=Number.parseInt(cell.attrs?.colspan||'1',10);
     const rowspan=Number.parseInt(cell.attrs?.rowspan||'1',10);
     if(colspan>1||rowspan>1)hasSpan=true;
     const hasComplexBlock=hasBlockDescendants(cell.children);
     if(hasComplexBlock)hasSpan=true;
     let text;
     if(hasComplexBlock){
      text=renderBlocks(cell.children||[],opts).replace(/\n+/g,'; ').replace(/[ \t]+/g,' ').trim();
     }else{
      text=renderInlineNodes(cell.children||[],inlineCtx(opts)).replace(/\n+/g,' ').replace(/[ \t]+/g,' ').trim();
     }
     cells.push({text,isHeader:cell.tag==='th'});
    }
    if(cells.length)rows.push({cells,hasSpan});
   }else if(child.tag==='thead'||child.tag==='tbody'||child.tag==='tfoot'){
    visit(child);
   }
  }
 };
 visit(tableNode);
 return rows;
}

function renderTable(tableNode,opts){
 const rows=collectTableRows(tableNode,opts);
 if(!rows.length)return '';
 const hasComplex=rows.some(r=>r.hasSpan);
 const colCount=Math.max(...rows.map(r=>r.cells.length));
 const uniform=rows.every(r=>r.cells.length===colCount);

 // Simple rectangular tables with >=2 rows render as clean GFM tables (supported by composerSchema)
 if(!hasComplex&&uniform&&colCount>=1&&rows.length>=2){
  const escCell=s=>s.replace(/\|/g,'\\|');
  const lines=[];
  const header=rows[0].cells.map(c=>escCell(c.text));
  lines.push(`| ${header.join(' | ')} |`);
  lines.push(`| ${header.map(()=>'---').join(' | ')} |`);
  for(let r=1;r<rows.length;r++){
   const row=rows[r].cells.map(c=>escCell(c.text));
   lines.push(`| ${row.join(' | ')} |`);
  }
  return lines.join('\n');
 }

 // Fallback for merged-span, ragged, or single-row layout tables: readable plain lines
 return rows
  .map(r=>r.cells.map(c=>c.text).filter(Boolean).join(' | '))
  .filter(Boolean)
  .join('\n');
}

function renderBlockNode(node,opts){
 const tag=node.tag;
 if(tag==='hr')return '---';
 if(tag==='pre')return renderCodeBlock(node);
 if(tag==='blockquote')return renderBlockquote(node,opts);
 if(tag==='ul')return renderList(node,false,opts);
 if(tag==='ol')return renderList(node,true,opts);
 if(tag==='table')return renderTable(node,opts);
 if(/^h[1-6]$/.test(tag)){
  const level=Number.parseInt(tag[1],10);
  const text=cleanInlineParagraph(renderInlineNodes(node.children||[],inlineCtx(opts))).replace(/\n+/g,' ');
  return text?`${'#'.repeat(level)} ${text}`:'';
 }
 if(tag==='p'||tag==='dt'||tag==='dd'||tag==='figcaption'||tag==='summary'){
  if(hasBlockDescendants(node.children))return renderBlocks(node.children,opts);
  return cleanInlineParagraph(renderInlineNodes(node.children||[],inlineCtx(opts)));
 }
 if(BLOCK_TAGS.has(tag)||hasBlockDescendants(node.children)){
  if(hasBlockDescendants(node.children))return renderBlocks(node.children,opts);
  return cleanInlineParagraph(renderInlineNodes(node.children||[],inlineCtx(opts)));
 }
 return cleanInlineParagraph(renderInlineNodes([node],inlineCtx(opts)));
}

function renderBlocks(nodes,opts={}){
 const blocks=[];
 let inlineBuf=[];

 const flushInline=()=>{
  if(!inlineBuf.length)return;
  const text=cleanInlineParagraph(renderInlineNodes(inlineBuf,inlineCtx(opts)));
  inlineBuf=[];
  if(text)blocks.push(text);
 };

 for(const child of nodes||[]){
  if(child.type==='element'&&(BLOCK_TAGS.has(child.tag)||hasBlockDescendants(child.children))){
   flushInline();
   const rendered=renderBlockNode(child,opts);
   if(rendered)blocks.push(rendered);
  }else{
   inlineBuf.push(child);
  }
 }
 flushInline();
 return blocks.join('\n\n');
}

function stripTeamsFragmentEnvelope(html){
 const startToken='<!--StartFragment-->';
 const endToken='<!--EndFragment-->';
 const startIdx=html.indexOf(startToken);
 if(startIdx===-1)return html;
 const endIdx=html.indexOf(endToken,startIdx+startToken.length);
 if(endIdx===-1)return html.slice(startIdx+startToken.length);
 return html.slice(startIdx+startToken.length,endIdx);
}

const PROSE_STRUCTURE_TAGS=new Set([
 'a','blockquote','h1','h2','h3','h4','h5','h6','hr','img','li','ol','p','table','ul',
]);

function hasProseStructure(node){
 for(const child of node.children||[]){
  if(child.type!=='element')continue;
  if(PROSE_STRUCTURE_TAGS.has(child.tag))return true;
  if(hasProseStructure(child))return true;
 }
 return false;
}

function hasCodeContainerStyle(node){
 if(node.type!=='element')return false;
 const styles=node.styles||{};
 return isPreWhitespaceStyle(styles)||isMonospaceStyle(styles);
}

function unwrapLayoutContainer(root){
 let nodes=(root.children||[]).filter(c=>!(c.type==='text'&&!c.value.trim()));
 while(nodes.length===1&&nodes[0].type==='element'){
  const only=nodes[0];
  if(only.tag==='html'||only.tag==='body'){
   nodes=(only.children||[]).filter(c=>!(c.type==='text'&&!c.value.trim()));
   continue;
  }
  if(only.tag==='div'&&!hasCodeContainerStyle(only)&&!isBoldStyle(only.styles||{})&&!isItalicStyle(only.styles||{})&&!isStrikeStyle(only.styles||{})){
   const inner=(only.children||[]).filter(c=>!(c.type==='text'&&!c.value.trim()));
   if(inner.length&&inner.every(c=>c.type==='element'&&c.tag==='div')){
    nodes=inner;
    continue;
   }
  }
  break;
 }
 return nodes;
}

function isMonospaceLineDiv(node){
 if(node.type!=='element'||node.tag!=='div')return false;
 if(hasCodeContainerStyle(node))return true;
 const meaningful=(node.children||[]).filter(c=>!(c.type==='text'&&!c.value.trim()));
 if(!meaningful.length)return true;
 if(meaningful.every(c=>c.type==='element'&&c.tag==='br'))return true;
 return meaningful.every(c=>c.type==='element'&&(c.tag==='br'||(c.tag==='span'&&hasCodeContainerStyle(c))));
}

function isIdeCodeHtml(root){
 const nodes=unwrapLayoutContainer(root);
 if(!nodes.length||nodes.some(n=>n.type!=='element'))return false;
 if(nodes.some(n=>PROSE_STRUCTURE_TAGS.has(n.tag)||hasProseStructure(n)))return false;
 if(nodes.every(el=>(el.tag==='div'||(el.tag==='span'&&isPreWhitespaceStyle(el.styles||{})))&&hasCodeContainerStyle(el)))return true;
 if(nodes.length>=2&&nodes.every(isMonospaceLineDiv)&&nodes.some(n=>hasCodeContainerStyle(n)||(n.children||[]).some(c=>hasCodeContainerStyle(c))))return true;
 return false;
}

const SEMANTIC_RICH_TAGS=new Set([
 'blockquote','code','h1','h2','h3','h4','h5','h6',
 'hr','kbd','li','ol','pre','samp','table','tt','ul',
]);

function hasRichMarkup(node,blockCount={n:0},opts={}){
 for(const child of node.children||[]){
  if(child.type!=='element')continue;
  const tag=child.tag;
  const styles=child.styles||{};
  if(SEMANTIC_RICH_TAGS.has(tag))return true;
  if(tag==='a'&&sanitizeHref(child.attrs?.href))return true;
  if(isBoldElement(tag,styles)||isItalicElement(tag,styles)||isStrikeElement(tag,styles))return true;
  if(tag==='img'&&!opts.ignoreImageAlt&&(child.attrs?.alt||'').trim())return true;
  if(tag==='span'&&isMonospaceStyle(styles))return true;
  if(tag==='p'){
   if(!hasBlockDescendants(child.children)){
    const text=extractRawText(child).trim();
    if(text&&++blockCount.n>=2)return true;
   }
  }
  if(hasRichMarkup(child,blockCount,opts))return true;
 }
 return false;
}

export function isRichHtml(root,opts={}){
 if(isIdeCodeHtml(root))return false;
 return hasRichMarkup(root,{n:0},opts);
}

/**
 * Convert bounded clipboard HTML (such as Microsoft Teams rich copy fragments)
 * into clean CommonMark/GFM Markdown.
 *
 * Returns `null` when the input is empty, exceeds the bounded character or node
 * limits, contains no HTML element structure (or no rich prose markup when
 * `richOnly` is set, such as IDE/VS Code syntax-highlighted copies or Google Docs
 * normal-weight wrappers), or produces no meaningful content so callers can
 * safely fall back to `text/plain` without data loss.
 */
export function htmlToMarkdown(html,{richOnly=false,ignoreImageAlt=false}={}){
 if(typeof html!=='string'||!html.trim())return null;
 if(html.length>MAX_CLIPBOARD_HTML_CHARS)return null;
 const fragment=stripTeamsFragmentEnvelope(html);
 if(!fragment.includes('<'))return null;
 const {root,hasElements,truncated}=parseHtmlTree(fragment);
 if(!hasElements||truncated)return null;
 const opts={ignoreImageAlt:Boolean(ignoreImageAlt)};
 if(richOnly&&!isRichHtml(root,opts))return null;
 const markdown=renderBlocks(root.children,opts).trim();
 return markdown||null;
}
