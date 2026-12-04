import {readdir,readFile,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {join} from "node:path";
const dir="dist";
async function walk(path){const result=[];for(const entry of await readdir(join(dir,path),{withFileTypes:true})){const relative=path?path+"/"+entry.name:entry.name;if(entry.isDirectory())result.push(...await walk(relative));else result.push(relative);}return result;}
const files=(await walk("")).filter(f=>f==="index.html"||f.startsWith("assets/")).sort();
if(!files.includes("index.html")||!files.some(f=>f.endsWith(".js")))throw new Error("Missing app shell");
const hash=createHash("sha256"); for(const file of files){hash.update(file);hash.update(await readFile(join(dir,file)));}
const version=hash.digest("hex");
const sw=`
const PREFIX="session-companion-shell:"+self.registration.scope+":";
const CACHE=PREFIX+${JSON.stringify(version)};
const scope=new URL(self.registration.scope);
const assets=${JSON.stringify(files)}.map(f=>new URL(f,scope).href);
const index=new URL("index.html",scope).href;
self.addEventListener("install",event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  await cache.addAll(assets.map(url=>new Request(url,{cache:"reload"})));
})()));
self.addEventListener("activate",event=>event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith(PREFIX)&&key!==CACHE)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener("fetch",event=>{
  const req=event.request;
  if(req.method!=="GET")return;
  const url=new URL(req.url);
  const navigation=req.mode==="navigate"&&(url.pathname===scope.pathname||url.pathname===new URL(index).pathname)&&url.origin===scope.origin;
  const key=navigation?index:req.url;
  if(!assets.includes(key))return;
  event.respondWith((async()=>{const cache=await caches.open(CACHE);return await cache.match(key)||fetch(req);})());
});
`;
await writeFile(join(dir,"sw.js"),sw);
console.log("Offline shell:",version,files.length,"assets");
