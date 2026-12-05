import {chromium,firefox,webkit} from "@playwright/test";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {join} from "node:path";
import {gzipSync} from "node:zlib";
const root=process.argv[2];const code=await readFile(join(root,"probe.js"));console.log("GEOMETRY_GZIP",gzipSync(code).length);
const server=createServer((req,res)=>{if(req.url==="/probe.js"){res.writeHead(200,{"content-type":"text/javascript"});res.end(code);}else{res.writeHead(200,{"content-type":"text/html"});res.end("<html><body></body></html>");}});
await new Promise(r=>server.listen(0,"127.0.0.1",r));try{for(const engine of [chromium,firefox,webkit]){const b=await engine.launch();try{const p=await b.newPage();await p.goto("http://127.0.0.1:"+server.address().port);console.log("GEOMETRY_BROWSER",engine.name(),JSON.stringify(await p.evaluate(async()=>{const {qualify}=await import("/probe.js");return qualify();})));}finally{await b.close();}}}finally{await new Promise(r=>server.close(r));}
