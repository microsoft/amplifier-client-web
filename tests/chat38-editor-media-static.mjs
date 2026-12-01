// Private compiled-fixture server. No compiler or upstream proxy while Chromium runs.
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
export async function serveChat38({port,api}={}){
 const root=resolve(process.env.CHAT38_BUILT_DIR||'');if(!process.env.CHAT38_BUILT_DIR)throw Error('Explicit private CHAT38_BUILT_DIR required');
 const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
 const sockets=new Set();
 const server=createServer((req,res)=>{
  const next=async()=>{try{const path=new URL(req.url,'http://127.0.0.1').pathname;const file=resolve(root,'.'+(path==='/chat38-fixture'?'/component.html':path==='/'?'/index.html':decodeURIComponent(path)));
   if(!file.startsWith(root+sep))throw Error('Outside private build');await stat(file);res.setHeader('Content-Type',types[extname(file)]||'application/octet-stream');res.end(await readFile(file));
  }catch{res.writeHead(404);res.end('Private fixture asset unavailable')}};
  if(api)Promise.resolve(api(req,res,next)).catch(error=>{res.writeHead(500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:error.message}))});else void next();
 });
 server.on('connection',socket=>{sockets.add(socket);socket.on('close',()=>sockets.delete(socket))});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve)});
 return {origin:`http://127.0.0.1:${server.address().port}`,async close(){server.closeIdleConnections();await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));if(sockets.size)throw Error('Private fixture sockets did not close')}};
}
