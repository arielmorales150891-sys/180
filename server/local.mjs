import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join,extname,dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SqliteStore } from './storage.mjs';
import { api } from './api.mjs';
const root=join(dirname(fileURLToPath(import.meta.url)),'../public'),store=new SqliteStore();
const host=process.env.HOST||'127.0.0.1',port=Number(process.env.PORT||3180);
const origin=new URL(process.env.PUBLIC_ORIGIN||('http://'+host+':'+port)).origin;
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.png':'image/png','.jpg':'image/jpeg'};
createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,origin);
  if(url.origin!==origin){res.writeHead(400).end();return;}
  const args={method:req.method,headers:req.headers};
  if(!['HEAD','GET'].includes(req.method)){args.body=req;args.duplex='half';}
  if(url.pathname.startsWith('/api/')){
   const result=await api(new Request(url,args),store,{client:req.socket.remoteAddress});res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));return;
  }
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return;}
  const file=url.pathname==='/'?'index.html':url.pathname.slice(1);
  if(!/^[\w.-]+$/.test(file)||!types[extname(file)]){res.writeHead(404).end();return;}
  const bytes=await readFile(join(root,file));
  res.writeHead(200,{'Content-Type':types[extname(file)],'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});res.end(req.method==='HEAD'?undefined:bytes);
 }catch{res.writeHead(404).end();}
}).listen(port,host,()=>console.log('Registro 180° en '+origin));
