import {readdir,readFile,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {join} from "node:path";
const dir="dist";
async function walk(path){const result=[];for(const entry of await readdir(join(dir,path),{withFileTypes:true})){const relative=path?path+"/"+entry.name:entry.name;if(entry.isDirectory())result.push(...await walk(relative));else result.push(relative);}return result;}
const files=(await walk("")).filter(f=>f==="index.html"||f==="authoring-kit.zip"||f.startsWith("assets/")).sort();
if(!files.includes("index.html")||!files.some(f=>f.endsWith(".js")))throw new Error("Missing app shell");
const hash=createHash("sha256");hash.update(await readFile(new URL(import.meta.url)));
const manifest=[];
for(const file of files){const digest=createHash("sha256").update(await readFile(join(dir,file))).digest("hex");manifest.push([file,digest]);hash.update(file);hash.update(digest);}
const version=hash.digest("hex");
const sw=`
const PREFIX="session-companion-shell:"+self.registration.scope+":";
const VERSION=${JSON.stringify(version)};
const CACHE=PREFIX+VERSION;
const scope=new URL(self.registration.scope);
const assets=new Map(${JSON.stringify(manifest)}.map(([f,digest])=>[new URL(f,scope).href,digest]));
const index=new URL("index.html",scope).href;
let populating;
async function verified(url,digest){
  const response=await fetch(new Request(url,{cache:"reload",credentials:"same-origin"}));
  if(!response.ok||response.redirected)throw Error("Shell asset unavailable");
  const bytes=await response.clone().arrayBuffer();
  const actual=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),v=>v.toString(16).padStart(2,"0")).join("");
  if(actual!==digest)throw Error("Shell asset version mismatch");
  return [url,response];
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
    port.postMessage({type:"SC_SHELL_STATUS",ready,version:VERSION});
  })());
});
self.addEventListener("fetch",event=>{
  const req=event.request;
  if(req.method!=="GET")return;
  const url=new URL(req.url);
  const navigation=req.mode==="navigate"&&(url.pathname===scope.pathname||url.pathname===new URL(index).pathname)&&url.origin===scope.origin;
  const key=navigation?index:req.url;
  if(!assets.has(key))return;
  event.respondWith((async()=>{const cache=await caches.open(CACHE);return await cache.match(key)||fetch(req);})());
});
`;
await writeFile(join(dir,"sw.js"),sw);
console.log("Offline shell:",version,files.length,"assets");
