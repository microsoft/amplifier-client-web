import React,{memo,useMemo} from 'react';
import {Markdown} from './markdown';

// One Markdown owner for ordinary and attributed incoming messages.
// Origin-specific controls and provenance stay with their enclosing message.
export const MessageText=memo(function MessageText({text,role,sessionId,messageId,workspace,act,displayOnly,mapSource=true}){
 const writingContext=useMemo(()=>role==='assistant'&&!displayOnly?{sessionId,messageId,act}:undefined,[role,sessionId,messageId,act,displayOnly]);
 const fileContext=useMemo(()=>role==='assistant'?{sessionId,workspace,act}:undefined,[role,sessionId,workspace,act]);
 return <div className="a-detail-text"><Markdown text={text} mapSource={mapSource} userContent={role==='user'} inlineMermaid={role==='assistant'} writingContext={writingContext} fileContext={fileContext}/></div>;
});