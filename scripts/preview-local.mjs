// Standalone, dependency-free preview of the exact public candidate. Not a hosted server.
import {createServer} from "node:http";
import {createHash} from "node:crypto";
import {readFile,lstat,realpath} from "node:fs/promises";
import {join,resolve,sep} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
const root=fileURLToPath(new URL(".",import.meta.url));
const sha=b=>createHash("sha256").update(b).digest("hex");
export const PUBLIC_FILES=["index.html","sw.js","authoring-kit.zip","character-rules-notice.txt","geometry-notices.txt","qr-code-license.txt"];
const publicEntry=path=>PUBLIC_FILES.some(f=>path==="dist/"+f)||path.startsWith("dist/assets/");
const permitted=path=>publicEntry(path)||["examples/sluice-switch.scadventure","preview.mjs","START.md"].includes(path);
export async function verifyPreview(directory=root){
 const dir=await realpath(directory),manifest=JSON.parse(await readFile(join(dir,"candidate.json"),"utf8"));
 if(manifest.format!=="sc-local-preview-v1"||!/^([a-f0-9]{40}|[a-f0-9]{64})$/.test(manifest.commit)||!Array.isArray(manifest.files)||manifest.files.length>2048)throw Error("Invalid candidate inventory");
 const files=new Map();let total=0;
 for(const entry of manifest.files){
  const {path,bytes,sha256}=entry;
  if(typeof path!=="string"||!path.split("/").every(p=>/^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(p)&&p!==".."&&!p.endsWith("."))||!permitted(path)||files.has(path)||!Number.isSafeInteger(bytes)||bytes<0||bytes>32*1024*1024||!/^([a-f0-9]{64})$/.test(sha256))throw Error("Invalid inventory entry");
  total+=bytes;if(total>128*1024*1024)throw Error("Candidate inventory exceeds total byte budget");
  const file=resolve(dir,path);if(!file.startsWith(dir+sep))throw Error("Unsafe candidate entry");
  const stat=await lstat(file);if(!stat.isFile()||stat.size!==bytes||await realpath(file)!==file)throw Error("Unsafe candidate entry or size mismatch: "+path);
  const buffer=await readFile(file);if(buffer.length!==bytes||sha(buffer)!==sha256)throw Error("Candidate bytes differ: "+path);
  files.set(path,buffer);
 }
 for(const p of [...PUBLIC_FILES.map(f=>"dist/"+f),"examples/sluice-switch.scadventure","preview.mjs","START.md"])if(!files.has(p))throw Error("Incomplete candidate: "+p);
 if(![...files.keys()].some(p=>/^dist\/assets\/.+\.js$/.test(p)))throw Error("Missing application JavaScript");
 return {manifest,files};
}
const types={".txt":"text/plain; charset=utf-8",".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".json":"application/json",".zip":"application/zip",".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".webp":"image/webp",".svg":"image/svg+xml",".woff2":"font/woff2",".ico":"image/x-icon"};
export async function startPreview(directory=root,port=4173){
 if(!Number.isInteger(port)||port<0||port>65535)throw Error("Invalid port");
 const {manifest,files}=await verifyPreview(directory),prefix="/session-companion/";
 const server=createServer((req,res)=>{
  res.setHeader("Cache-Control","no-store");res.setHeader("X-Content-Type-Options","nosniff");res.setHeader("Referrer-Policy","no-referrer");
  const actual=server.address().port;if(!["127.0.0.1:"+actual,"localhost:"+actual].includes(req.headers.host??"")){res.writeHead(403).end();return;}
  if(req.method!=="GET"&&req.method!=="HEAD"){res.writeHead(405,{"Allow":"GET, HEAD"}).end();return;}
  const path=(req.url??"").split("?")[0];
  if(path==="/"||path==="/session-companion"){res.writeHead(302,{Location:prefix}).end();return;}
  const key=path===prefix?"dist/index.html":path.startsWith(prefix)?"dist/"+path.slice(prefix.length):"";
  // Exact inventory only; never serve the checkout, backups or arbitrary files.
  const body=publicEntry(key)?files.get(key):undefined;
  if(!body){res.writeHead(404).end();return;}
  const ext=key.slice(key.lastIndexOf("."));res.writeHead(200,{"Content-Type":types[ext]??"application/octet-stream","Content-Length":body.length});
  res.end(req.method==="HEAD"?undefined:body);
 });
 await new Promise((ok,fail)=>{server.once("error",fail);server.listen(port,"127.0.0.1",ok);});
 return {server,manifest,url:"http://127.0.0.1:"+server.address().port+prefix};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{if(process.argv[2]==="--verify"){const {manifest}=await verifyPreview();console.log("Verified diagnostic candidate "+manifest.commit);}else{const port=process.argv[2]===undefined?4173:Number(process.argv[2]);if(!Number.isInteger(port)||port<1)throw Error("Use a port between 1 and 65535");const {manifest,url}=await startPreview(root,port);console.log("Diagnostic candidate "+manifest.commit+" — "+url+" (Ctrl+C to stop)");}}catch(e){console.error(e.message);process.exitCode=1;}
}
