import {createServer} from "node:http";
import {once} from "node:events";
import {readFile,realpath} from "node:fs/promises";
import {resolve,relative,isAbsolute,extname} from "node:path";
const prefix="/session-companion/";
const mime:Record<string,string>={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".json":"application/json"};
/** Real loopback server for a built app; shutdown proves origin unavailable without browser emulation. */
export async function startIsolatedOrigin(){
  const root=await realpath(resolve("dist"));
  const server=createServer(async(req,res)=>{
    try{
      const path=new URL(req.url??"/","http://127.0.0.1").pathname;
      if(req.method!=="GET"||!path.startsWith(prefix)){res.writeHead(404);res.end();return;}
      const name=decodeURIComponent(path.slice(prefix.length))||"index.html";
      const file=await realpath(resolve(root,name));const rel=relative(root,file);
      if(rel.startsWith("..")||isAbsolute(rel))throw Error("Path outside test build");
      const bytes=await readFile(file);
      res.writeHead(200,{"content-type":mime[extname(file)]??"application/octet-stream","cache-control":"no-store"});res.end(bytes);
    }catch{res.writeHead(404);res.end();}
  });
  server.listen(0,"127.0.0.1");await once(server,"listening");
  const address=server.address();if(!address||typeof address==="string")throw Error("No test origin address");
  return {url:"http://127.0.0.1:"+address.port+prefix,
    async stop(){if(!server.listening)return;const closed=new Promise<void>((ok,fail)=>server.close(e=>e?fail(e):ok()));server.closeAllConnections();await closed;if(server.listening)throw Error("Origin is still listening");}};
}
