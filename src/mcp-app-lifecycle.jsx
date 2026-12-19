import React,{createContext,useContext,useEffect,useState} from 'react';

// Namespaced host-context extensions; other MCP Apps can ignore them.
export const MCP_VISIBILITY='com.microsoft.amplifier/visibility';
export const MCP_MODEL_CONTEXT='com.microsoft.amplifier/modelContext';
const VisibilityContext=createContext(true);
export function McpAppVisibilityProvider({visible,children}){
 return <VisibilityContext.Provider value={visible}>{children}</VisibilityContext.Provider>;
}
export function useMcpAppVisibility(open){
 const canvasVisible=useContext(VisibilityContext);
 const [documentVisible,setDocumentVisible]=useState(()=>typeof document==='undefined'||document.visibilityState!=='hidden');
 useEffect(()=>{
  const change=()=>setDocumentVisible(document.visibilityState!=='hidden');
  document.addEventListener('visibilitychange',change);
  return()=>document.removeEventListener('visibilitychange',change);
 },[]);
 return open!==false&&canvasVisible&&documentVisible;
}
