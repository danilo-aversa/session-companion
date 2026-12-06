import {test,expect} from "@playwright/test";
import {createServer} from "node:http";
import {once} from "node:events";
import {readFile,realpath} from "node:fs/promises";
import {resolve,relative,isAbsolute,extname} from "node:path";
import {fileURLToPath} from "node:url";
import {original,second} from "./fixtures.mjs";
const prefix="/session-companion/";
const mime={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".json":"application/json"};
test("F06 actual cached app and local operations with origin unavailable and then stopped",async({page,browser},info)=>{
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
  const port=server.address().port;
  const url="http://127.0.0.1:"+port+prefix;
  const stop=async()=>{if(server.listening){server.closeAllConnections();await new Promise(r=>server.close(r));}};
  const input=page.getByLabel("Adventure manifest (JSON)",{exact:true});
  const detail=page.getByRole("article",{name:"Adventure detail"});
  try{
    await page.goto(url+"?storage=browser-diagnostic#/library");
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
    // Hard outage: no server is listening, with a separate uncached negative control.
    await stop();
    const fresh=await browser.newContext();
    try{
      const uncached=await fresh.newPage();
      await expect(uncached.goto(url,{timeout:10000})).rejects.toThrow();
    }finally{await fresh.close();}
    const response=await page.reload();
    expect(response?.status()).toBe(200);expect(response?.fromServiceWorker()).toBe(true);
    await expect(detail).toContainText(second.summary);
    const download=page.waitForEvent("download");
    await page.getByRole("button",{name:"Export backup",exact:true}).click();
    const saved=await download;const path=await saved.path();
    if(!path)throw Error("Offline backup not downloaded");
    const backupText=await readFile(path,"utf8");
    expect(JSON.parse(backupText).adventures).toEqual([original,second]);
    await detail.getByRole("button",{name:"Delete adventure",exact:true}).click();
    await page.getByRole("dialog",{name:"Delete adventure?"}).getByRole("button",{name:"Delete adventure",exact:true}).click();
    await expect(page.getByRole("region",{name:"Adventures"})).not.toContainText(second.title);
    const nav=page.getByRole("navigation",{name:"Main navigation"});
    await nav.getByRole("button",{name:"Preferences",exact:true}).click();
    await page.getByRole("navigation",{name:"Preference categories"}).getByRole("button",{name:"Storage",exact:true}).click();
    await page.getByLabel("Restore backup (JSON)",{exact:true}).setInputFiles(path);
    await page.getByRole("dialog",{name:"Replace local library?"}).getByRole("button",{name:"Restore backup",exact:true}).click();
    await expect(page.getByRole("dialog",{name:"Replace local library?"})).not.toBeVisible();
    await page.evaluate(()=>{location.hash="#/library";});
    await expect(page.getByRole("region",{name:"Adventures"})).toContainText(second.title);
    await page.reload();await expect(page.getByRole("region",{name:"Adventures"})).toContainText(second.title);
    unavailable=false;
    server.listen(port,"127.0.0.1");await once(server,"listening");
    await page.reload();await expect(page.getByRole("region",{name:"Adventures"})).toContainText(second.title);
    expect(errors).toEqual([]);
  }finally{
    await info.attach("origin-unavailable-diagnostic.json",{body:JSON.stringify({browser:info.project.name,requests,errors},null,2),contentType:"application/json"});
    await page.close();await stop();
  }
});

// Harness-only diagnostic, not a product test. The literal response has no app code/cache dependency.
test("F06 harness diagnostic: offline flag versus literal service-worker response",async({page,context,browser,browserName},info)=>{
  const server=createServer((req,res)=>{
    res.setHeader("cache-control","no-store");
    if(req.url==="/sw.js"){
      res.writeHead(200,{"content-type":"application/javascript"});
      res.end("self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));self.addEventListener('fetch',e=>{if(new URL(e.request.url).pathname==='/qa-target')e.respondWith(new Response('<h1>Literal offline response</h1>',{headers:{'Content-Type':'text/html'}}));});");
    }else{res.writeHead(200,{"content-type":"text/html"});res.end("<h1>Harness online</h1>");}
  });
  server.listen(0,"127.0.0.1");await once(server,"listening");
  const url="http://127.0.0.1:"+server.address().port;
  const evidence={browser:browserName,version:browser.version(),mode:"setOffline",outcome:"NOT_RUN"};
  try{
    await page.goto(url);
    await page.evaluate(async()=>{await navigator.serviceWorker.register("/sw.js");await navigator.serviceWorker.ready;});
    await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller))).toBe(true);
    await context.setOffline(true);
    let response,navError;
    try{response=await page.goto(url+"/qa-target");}catch(e){navError=String(e);}
    if(navError){
      evidence.outcome="HARNESS_LIMITATION";evidence.error=navError;
      expect(browserName).toBe("webkit");
      expect(navError).toContain("WebKit encountered an internal error");
      info.annotations.push({type:"harness-limitation",description:"Playwright #42775; literal response fails with offline flag. Product uses actual origin shutdown; no emulation pass claimed."});
    }else{
      evidence.outcome="SUPPORTED";expect(response?.status()).toBe(200);expect(response?.fromServiceWorker()).toBe(true);
      await expect(page.getByRole("heading",{name:"Literal offline response"})).toBeVisible();
    }
    console.log(JSON.stringify(evidence));
  }finally{
    await info.attach("offline-harness-diagnostic.json",{body:JSON.stringify(evidence,null,2),contentType:"application/json"});
    await context.setOffline(false);await page.close();server.closeAllConnections();await new Promise(r=>server.close(r));
  }
});
