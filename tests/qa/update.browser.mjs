import {test,expect} from "@playwright/test";
import {createServer} from "node:http";
import {once} from "node:events";
import {readFile,realpath} from "node:fs/promises";
import {resolve,relative,extname,isAbsolute} from "node:path";
import {createHash} from "node:crypto";
import {original} from "./fixtures.mjs";
const prefix="/session-companion/";
const mime={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".json":"application/json"};
const sha=bytes=>createHash("sha256").update(bytes).digest("hex");
async function candidate(env){
  if(!process.env[env])throw Error("Set "+env+" to the dist folder of a real candidate build");
  const dir=await realpath(resolve(process.env[env]));
  const [sw,index]=await Promise.all([readFile(resolve(dir,"sw.js")),readFile(resolve(dir,"index.html"),"utf8")]);
  const scripts=[...index.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map(x=>x[1]);
  if(!scripts.length)throw Error("Missing built scripts in "+dir);
  return {dir,swSha:sha(sw),scripts};
}
test("F06 actual service worker update A→B: failed install, retry, waiting activation and offline continuity",async({context,browser},info)=>{
  const A=await candidate("QA_UPDATE_A"),B=await candidate("QA_UPDATE_B");
  expect(A.swSha).not.toBe(B.swSha);
  let current=A,blocked=null;
  const requests=[];
  const server=createServer(async(req,res)=>{
    try{
      const path=new URL(req.url,"http://127.0.0.1").pathname;
      requests.push({path,blocked:path===blocked});
      if(path===blocked){res.writeHead(503,{"cache-control":"no-store"});res.end("QA update asset unavailable");return;}
      if(path==="/qa-observer"){
        res.writeHead(200,{"content-type":"text/html","cache-control":"no-store"});res.end("<!doctype html><title>QA update observer</title>");return;
      }
      if(!path.startsWith(prefix)){res.writeHead(404);res.end();return;}
      const name=decodeURIComponent(path.slice(prefix.length))||"index.html";
      const file=await realpath(resolve(current.dir,name));
      const rel=relative(current.dir,file);
      if(rel.startsWith("..")||isAbsolute(rel))throw Error("Path outside fixture build");
      const data=await readFile(file);
      res.writeHead(200,{"content-type":mime[extname(file)]??"application/octet-stream","cache-control":"no-store"});res.end(data);
    }catch{res.writeHead(404);res.end();}
  });
  server.listen(0,"127.0.0.1");await once(server,"listening");
  const origin="http://127.0.0.1:"+server.address().port;
  const url=origin+prefix;
  const stop=async()=>{if(server.listening)await new Promise(r=>{server.close(r);server.closeAllConnections();});};
  const errors=[];
  try{
    const page=await context.newPage();page.on("pageerror",e=>errors.push(String(e)));
    const observer=await context.newPage();
    await observer.goto(origin+"/qa-observer");
    await page.goto(url+"#/library");
    await expect(page.getByLabel("Adventure manifest (JSON)")).toBeEnabled();
    await expect(page.locator("main")).toHaveAttribute("aria-busy","false");
    await page.getByLabel("Adventure manifest (JSON)").setInputFiles({name:"qa-update.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(original))});
    await expect(page.getByRole("article",{name:"Adventure detail"})).toContainText(original.summary);
    await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
    await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller))).toBe(true);
    const keysA=await page.evaluate(()=>caches.keys());
    expect(keysA).toHaveLength(1);
    current=B;
    blocked=new URL(B.scripts[0],url).pathname;
    // Fail a real precache request, not the worker itself. A must remain active.
    await page.evaluate(async()=>{
      const r=await navigator.serviceWorker.ready;
      window.__qaUpdateStates=[];
      r.addEventListener("updatefound",()=>{
        const w=r.installing;if(!w)return;
        window.__qaUpdateStates.push(w.state);
        w.addEventListener("statechange",()=>window.__qaUpdateStates.push(w.state));
      },{once:true});
      await r.update();
    });
    await expect.poll(()=>page.evaluate(()=>window.__qaUpdateStates?.includes("redundant"))).toBe(true);
    expect(requests.some(x=>x.blocked)).toBe(true);
    const failedStates=await page.evaluate(()=>window.__qaUpdateStates);
    expect(await page.evaluate(()=>caches.keys())).toContain(keysA[0]);
    const oldIndex=await page.evaluate(async url=>await (await fetch(url)).text(),url+"index.html");
    for(const src of A.scripts)expect(oldIndex).toContain(src);
    await expect(page.getByRole("article",{name:"Adventure detail"})).toContainText(original.summary);
    blocked=null;
    await expect.poll(()=>page.evaluate(async()=>Boolean((await navigator.serviceWorker.getRegistration())?.installing))).toBe(false);
    await page.evaluate(async()=>{const r=await navigator.serviceWorker.ready;await r.update();});
    await expect.poll(()=>page.evaluate(async()=>Boolean((await navigator.serviceWorker.getRegistration())?.waiting))).toBe(true);
    const keysWaiting=await observer.evaluate(()=>caches.keys());
    expect(keysWaiting).toHaveLength(2);expect(keysWaiting).toContain(keysA[0]);
    await expect(page.getByRole("article",{name:"Adventure detail"})).toContainText(original.summary);
    await page.close();
    // Observer is same origin but deliberately outside worker scope, so it cannot keep A alive.
    await observer.waitForFunction(async({old,scope})=>{
      const r=await navigator.serviceWorker.getRegistration(scope);
      const keys=await caches.keys();
      return !!r?.active&&!r.waiting&&keys.length===1&&!keys.includes(old);
    },{old:keysA[0],scope:url});
    const keysB=await observer.evaluate(()=>caches.keys());
    // Real origin shutdown works independently of the WebKit offline flag.
    await stop();
    const fresh=await browser.newContext();
    try{const uncached=await fresh.newPage();await expect(uncached.goto(url,{timeout:10000})).rejects.toThrow();}
    finally{await fresh.close();}
    const after=await context.newPage();after.on("pageerror",e=>errors.push(String(e)));
    const response=await after.goto(url+"#/library/qa-original");
    expect(response?.status()).toBe(200);expect(response?.fromServiceWorker()).toBe(true);
    await expect(after.getByRole("article",{name:"Adventure detail"})).toContainText(original.summary);
    const scripts=await after.evaluate(()=>performance.getEntriesByType("resource").map(x=>new URL(x.name).pathname));
    for(const src of B.scripts)expect(scripts).toContain(new URL(src,url).pathname);
    await info.attach("update-evidence.json",{body:JSON.stringify({A:A.swSha,B:B.swSha,priorCandidate:process.env.QA_UPDATE_A_SHA??"UNDECLARED",candidate:process.env.QA_CANDIDATE_SHA??"UNDECLARED",failedStates,keysA,keysWaiting,keysB,loadedScripts:scripts,requests,errors},null,2),contentType:"application/json"});
    expect(errors).toEqual([]);
  }finally{await info.attach("update-requests.json",{body:JSON.stringify({requests,errors},null,2),contentType:"application/json"});for(const page of context.pages())await page.close();await stop();}
});
