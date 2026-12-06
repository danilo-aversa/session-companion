import {readdir,readFile,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {join} from "node:path";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
const dir="dist";
const candidate=execFileSync("git",["rev-parse","HEAD"],{cwd:fileURLToPath(new URL("..",import.meta.url)),encoding:"utf8"}).trim();
if(!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(candidate))throw Error("Exact offline shell candidate unavailable");
async function walk(path){const result=[];for(const entry of await readdir(join(dir,path),{withFileTypes:true})){const relative=path?path+"/"+entry.name:entry.name;if(entry.isDirectory())result.push(...await walk(relative));else result.push(relative);}return result;}
const files=(await walk("")).filter(f=>f==="index.html"||f==="authoring-kit.zip"||f.startsWith("assets/")).sort();
if(!files.includes("index.html")||!files.some(f=>f.endsWith(".js")))throw new Error("Missing app shell");
const hash=createHash("sha256");hash.update(await readFile(new URL(import.meta.url)));hash.update(candidate);
const manifest=[];
for(const file of files){const bytes=await readFile(join(dir,file)),digest=createHash("sha256").update(bytes).digest("hex");manifest.push([file,digest,bytes.length]);hash.update(file);hash.update(digest);}
const version=hash.digest("hex");
const sw=`
const PREFIX="session-companion-shell:"+self.registration.scope+":";
const VERSION=${JSON.stringify(version)};
const CANDIDATE=${JSON.stringify(candidate)};
const CACHE=PREFIX+VERSION;
const scope=new URL(self.registration.scope);
const assets=new Map(${JSON.stringify(manifest)}.map(([f,digest])=>[new URL(f,scope).href,digest]));
const sizes=new Map(${JSON.stringify(manifest)}.map(([f,_digest,size])=>[new URL(f,scope).href,size]));
const index=new URL("index.html",scope).href;
const kit=new URL("authoring-kit.zip",scope).href;
let populating;
async function verified(url,digest){
  const size=sizes.get(url);if(!Number.isSafeInteger(size)||size<0)throw Error("Shell asset size unavailable");
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
  let accepted=false;
  try{
    const response=await fetch(new Request(url,{cache:"reload",credentials:"same-origin",redirect:"error",signal:controller.signal}));
    if(response.status!==200||response.redirected||!response.body)throw Error("Shell asset unavailable");
    const reader=response.clone().body.getReader(),bytes=new Uint8Array(size);let offset=0;
    try{for(;;){const {done,value}=await reader.read();if(done)break;if(offset+value.length>size)throw Error("Shell asset exceeds exact size");bytes.set(value,offset);offset+=value.length;}}finally{reader.releaseLock();}
    if(offset!==size||controller.signal.aborted)throw Error("Shell asset size mismatch");
    const actual=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),v=>v.toString(16).padStart(2,"0")).join("");
    if(actual!==digest||controller.signal.aborted)throw Error("Shell asset version mismatch");
    accepted=true;return [url,response];
  }finally{clearTimeout(timer);if(!accepted)controller.abort();}
}
function populate(){
  if(!populating)populating=(async()=>{
    // Verify all responses before writing any. A newer deployment cannot
    // accidentally populate an old worker's cache with a different index.
    const entries=await Promise.all([...assets].map(([url,digest])=>verified(url,digest)));
    const cache=await caches.open(CACHE);
    await Promise.all(entries.map(([url,response])=>cache.put(url,response)));
  })().finally(()=>{populating=undefined;});
  return populating;
}
async function complete(){
  const keys=await caches.keys();if(!keys.includes(CACHE))return false;
  const cache=await caches.open(CACHE);
  const responses=await Promise.all([...assets.keys()].map(url=>cache.match(url)));
  return responses.every(response=>response&&response.ok);
}
self.addEventListener("install",event=>event.waitUntil(populate()));
self.addEventListener("activate",event=>event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith(PREFIX)&&key!==CACHE)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener("message",event=>{
  if(event.data?.type!=="SC_SHELL_STATUS"||!event.ports?.[0])return;
  const port=event.ports[0];
  event.waitUntil((async()=>{
    let ready=false;
    try{
      ready=await complete();
      if(!ready&&event.data.repair===true){await populate();ready=await complete();}
    }catch{ready=false;}
    port.postMessage({type:"SC_SHELL_STATUS",ready,version:VERSION,candidate:CANDIDATE});
  })());
});
// A normal online navigation must not indefinitely return the old shell.
// Never put a different deployment\u0027s HTML into this worker\u0027s verified cache.
async function navigateShell(){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),3000);
  try{
    const response=await fetch(new Request(index,{cache:"no-store",credentials:"same-origin",redirect:"error",signal:controller.signal}));
    if(response.status===200&&!response.redirected&&response.headers.get("content-type")?.toLowerCase().includes("text/html")){
      // Fetch resolves at headers. Do not commit navigation to a truncated or
      // indefinitely stalled body. The other tee branch stays bounded by this read.
      const reader=response.clone().body?.getReader();let total=0;
      if(reader){try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>256*1024){controller.abort();throw Error("Shell HTML exceeds limit");}}}finally{reader.releaseLock();}
        if(total>0&&!controller.signal.aborted)return response;
      }
    }
  }catch{/* Offline or unavailable: use only the last verified shell. */}finally{clearTimeout(timer);}
  controller.abort();
  const cache=await caches.open(CACHE),saved=await cache.match(index);
  if(saved&&saved.ok)return saved;
  throw Error("No verified offline shell available");
}
self.addEventListener("fetch",event=>{
  const req=event.request;
  if(req.method!=="GET")return;
  const url=new URL(req.url);
  const navigation=req.mode==="navigate"&&(url.pathname===scope.pathname||url.pathname===new URL(index).pathname)&&url.origin===scope.origin;
  const key=navigation?index:assets.has(kit)&&req.url===kit+"?sha256="+assets.get(kit)?kit:req.url;
  if(!assets.has(key))return;
  if(navigation){event.respondWith(navigateShell());return;}
  event.respondWith((async()=>{const cache=await caches.open(CACHE),saved=await cache.match(key);if(saved&&saved.ok)return saved;const [,response]=await verified(key,assets.get(key));await cache.put(key,response.clone());return response;})());
});
`;
await writeFile(join(dir,"sw.js"),sw);
console.log("Offline shell:",version,files.length,"assets");
