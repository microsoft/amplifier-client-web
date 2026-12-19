import {htmlToMarkdown} from './html-to-markdown.js';

export const PASTED_TEXT_THRESHOLD=10_000;
export function isPlainPasteShortcut(event){
 if(!event||!event.shiftKey||!(event.ctrlKey||event.metaKey))return false;
 if(event.altKey&&!event.metaKey)return false;
 if(event.code==='KeyV')return true;
 return typeof event.key==='string'&&event.key.toLowerCase()==='v';
}
export function clipboardPaste(clipboard,{plainText=false}={}){
 const files=[...(clipboard?.items||[])].filter(item=>item.kind==='file').map(item=>item.getAsFile()).filter(Boolean);
 const plain=clipboard?.getData?.('text/plain')||'';
 const html=plainText?'':(clipboard?.getData?.('text/html')||'');
 const hasImageFile=files.some(file=>String(file?.type||'').toLowerCase().startsWith('image/'));
 const converted=html&&html!==plain?htmlToMarkdown(html,{richOnly:!!plain,ignoreImageAlt:!plain&&hasImageFile}):null;
 const text=converted??plain;
 if(text.length>PASTED_TEXT_THRESHOLD){
  const file=new File([text],'Pasted text.txt',{type:'text/plain'});
  file.attachmentSource='clipboard-text';
  return {files:[...files,file],text:'',handled:true,plainText:!!plainText};
 }
 return {files,text,handled:files.length>0||converted!==null,plainText:!!plainText};
}
