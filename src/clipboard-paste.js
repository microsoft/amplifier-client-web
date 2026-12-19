import {htmlToMarkdown} from './html-to-markdown.js';

export const PASTED_TEXT_THRESHOLD=10_000;
const isProseMirrorSlice=html=>/\bdata-pm-slice\s*=/i.test(html);
export function isPasteKeyV(event){
 const key=typeof event?.key==='string'?event.key.toLowerCase():'';
 if(key==='v')return true;
 return event?.code==='KeyV'&&key.length===1&&key.charCodeAt(0)>127;
}
export function isPlainPasteShortcut(event){
 if(!event||!event.shiftKey||!(event.ctrlKey||event.metaKey))return false;
 if(event.altKey&&!event.metaKey)return false;
 return isPasteKeyV(event);
}
export function clipboardPaste(clipboard,{plainText=false}={}){
 const files=[...(clipboard?.items||[])].filter(item=>item.kind==='file').map(item=>item.getAsFile()).filter(Boolean);
 const plain=clipboard?.getData?.('text/plain')||'';
 const html=plainText?'':(clipboard?.getData?.('text/html')||'');
 const hasImageFile=files.some(file=>String(file?.type||'').toLowerCase().startsWith('image/'));
 const skipHtml=!html||html===plain||(Boolean(plain)&&isProseMirrorSlice(html));
 const converted=skipHtml?null:htmlToMarkdown(html,{richOnly:!!plain,ignoreImageAlt:!plain&&hasImageFile});
 const text=converted??plain;
 if(text.length>PASTED_TEXT_THRESHOLD){
  const file=new File([text],'Pasted text.txt',{type:'text/plain'});
  file.attachmentSource='clipboard-text';
  return {files:[...files,file],text:'',handled:true,plainText:!!plainText};
 }
 return {files,text,handled:files.length>0||converted!==null,plainText:!!plainText};
}
