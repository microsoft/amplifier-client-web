// Serve only already-built, task-private bytes. No Vite/compiler at browser time.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.json':'application/json'};
export async function finiteServer({port,api}={}){
 const root=resolve(process.env.F_STATIC_DIR||'.f-finite-dist');
 const server=createServer((req,res)=>{
  const next=async()=>{
   const url=new URL(req.url,'http://127.0.0.1'),path=resolve(root,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
   if(!path.startsWith(root+sep)){res.writeHead(403);res.end();return}
   try{const body=await readFile(path);res.writeHead(200,{'Content-Type':types[extname(path)]||'application/octet-stream'});res.end(body)}catch{res.writeHead(404);res.end('Finite fixture file not found')}
  };
  Promise.resolve(api?api(req,res,next):next()).catch(error=>{if(!res.headersSent)res.writeHead(500);res.end(error.message)});
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve)});
 return {resolvedUrls:{local:[`http://127.0.0.1:${port}/`]},async close(){await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()))}};
}
