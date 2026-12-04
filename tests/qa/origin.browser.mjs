import {test,expect} from "@playwright/test";
import {createServer} from "node:http";
import {once} from "node:events";
import {readFile,realpath} from "node:fs/promises";
import {resolve,relative,isAbsolute,extname} from "node:path";
import {fileURLToPath} from "node:url";
import {original,second} from "./fixtures.mjs";
const prefix="/session-companion/";
const mime={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".json":"application/json"};
test("F06 diagnostic: actual cached app reload when origin is unavailable (not offline emulation)",async({page},info)=>{
  const root=await realpath(fileURLToPath(new URL("../../dist",import.meta.url)));
  let unavailable=false;
  const requests=[],errors=[];
  page.on("pageerror",e=>errors.push(String(e)));
  const server=createServer(async(req,res)=>{
    const path=new URL(req.url,"http://127.0.0.1").pathname;
    requests.push({path,unavailable});
    if(unavailable){res.writeHead(503,{"cache-control":"no-store"});res.end("QA origin unavailable");return;}
    try{
      if(!path.startsWith(prefix)){res.writeHead(404);res.end();return;}
      const name=decodeURIComponent(path.slice(prefix.length))||"index.html";
      const file=await realpath(resolve(root,name)),rel=relative(root,file);
      if(rel.startsWith("..")||isAbsolute(rel))throw Error("Path outside build");
      const data=await readFile(file);
      res.writeHead(200,{"content-type":mime[extname(file)]??"application/octet-stream","cache-control":"no-store"});res.end(data);
    }catch{res.writeHead(404);res.end();}
  });
  server.listen(0,"127.0.0.1");await once(server,"listening");
  const url="http://127.0.0.1:"+server.address().port+prefix;
  const input=page.getByLabel("Adventure manifest (JSON)",{exact:true});
  const detail=page.getByRole("article",{name:"Adventure detail"});
  try{
    await page.goto(url+"#/library");
    await expect(input).toBeEnabled();await expect(page.locator("main")).toHaveAttribute("aria-busy","false");
    await input.setInputFiles({name:"qa-origin.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(original))});
    await expect(detail).toContainText(original.summary);
    await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
    await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller))).toBe(true);
    const cached=await page.evaluate(async()=>{
      const keys=await caches.keys();const urls=[];
      for(const key of keys)for(const req of await(await caches.open(key)).keys())urls.push(new URL(req.url).pathname);
      return urls;
    });
    expect(cached).toContain(prefix+"index.html");expect(cached.some(x=>x.endsWith(".js"))).toBe(true);
    unavailable=true;
    await page.reload();await expect(detail).toContainText(original.summary);
    await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller))).toBe(true);
    await input.setInputFiles({name:"qa-origin-second.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(second))});
    await expect(detail).toContainText(second.summary);
    await page.reload();await expect(detail).toContainText(second.summary);
    // Browser may check sw.js for updates. No shell, JS or CSS may depend on origin in this phase.
    expect(requests.filter(x=>x.unavailable&&x.path!==prefix+"sw.js"&&(x.path===prefix||x.path===prefix+"index.html"||x.path.startsWith(prefix+"assets/")))).toEqual([]);
    unavailable=false;await page.reload();await expect(detail).toContainText(second.summary);
    expect(errors).toEqual([]);
  }finally{
    await info.attach("origin-unavailable-diagnostic.json",{body:JSON.stringify({browser:info.project.name,requests,errors},null,2),contentType:"application/json"});
    await page.close();server.closeAllConnections();await new Promise(r=>server.close(r));
  }
});
