import {test,expect} from "@playwright/test";
import {createServer} from "node:http";
import {once} from "node:events";
import {readFile,realpath} from "node:fs/promises";
import {resolve,relative,isAbsolute,extname} from "node:path";
import {fileURLToPath} from "node:url";
import {mappedPackage,key} from "./package-fixtures.mjs";
const prefix="/session-companion/",types={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".json":"application/json"};
test("B actual origin shutdown: cached map, persisted reveal and local projection",async({page,browser},info)=>{
 const root=await realpath(fileURLToPath(new URL("../../../dist",import.meta.url)));
 const requests=[],errors=[];page.on("pageerror",e=>errors.push(String(e)));
 const server=createServer(async(req,res)=>{
  const path=new URL(req.url,"http://127.0.0.1").pathname;requests.push(path);
  try{
   if(!path.startsWith(prefix))throw Error("outside");
   const file=await realpath(resolve(root,decodeURIComponent(path.slice(prefix.length))||"index.html")),rel=relative(root,file);
   if(rel.startsWith("..")||isAbsolute(rel))throw Error("outside");
   res.writeHead(200,{"content-type":types[extname(file)]??"application/octet-stream","cache-control":"no-store"});res.end(await readFile(file));
  }catch{res.writeHead(404);res.end();}
 });
 server.listen(0,"127.0.0.1");await once(server,"listening");
 const port=server.address().port,url="http://127.0.0.1:"+port+prefix;
 const stop=async()=>{if(server.listening){server.closeAllConnections();await new Promise(r=>server.close(r));}};
 const raw=mappedPackage(),plan=page.getByRole("img",{name:"Map plan",exact:true}),regions=page.getByRole("region",{name:"Reveal regions"});
 let popup;
 try{
  await page.goto(url+"?storage=browser-diagnostic#/adventures");const input=page.getByLabel("Adventure package (.scadventure)",{exact:true});
  await expect(input).toBeEnabled();await input.setInputFiles({name:"qa-map-offline.scadventure",mimeType:"application/zip",buffer:raw});
  await page.getByRole("button",{name:"Open reader",exact:true}).click();
  await page.getByRole("link",{name:"Explore the observatory",exact:true}).click();await expect(plan).toBeVisible();
  await regions.getByRole("button",{name:/^Public Hall/}).click();await regions.getByRole("button",{name:"Reveal region",exact:true}).click();await expect(regions.getByRole("button",{name:"Hide region",exact:true})).toBeEnabled();
  await page.evaluate(async()=>{await navigator.serviceWorker.ready;});await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller))).toBe(true);
  await stop();
  const fresh=await browser.newContext();try{const p=await fresh.newPage();await expect(p.goto(url,{timeout:10000})).rejects.toThrow();}finally{await fresh.close();}
  const response=await page.reload();expect(response?.fromServiceWorker()).toBe(true);await expect(plan).toBeVisible();
  await regions.getByRole("button",{name:/^Public Hall/}).click();await expect(regions.getByRole("button",{name:"Hide region",exact:true})).toBeEnabled();
  const event=page.waitForEvent("popup");await page.getByRole("button",{name:"Open projection",exact:true}).click();popup=await event;
  popup.on("pageerror",e=>errors.push(String(e)));
  await page.getByRole("button",{name:"Send to projection",exact:true}).click();await page.getByRole("button",{name:"Show projection",exact:true}).click();
  await expect(popup.getByRole("img",{name:"Projected map",exact:true})).toBeVisible();
  await regions.getByRole("button",{name:"Hide region",exact:true}).click();await expect(popup.getByRole("img",{name:"Projected map",exact:true})).toHaveCount(0);
  await page.goto(url+"?storage=browser-diagnostic#/adventures/"+key.id+"/"+key.revision+"/map/observatory/lower/hall");await expect(plan).toBeVisible();
  await expect(regions.getByRole("button",{name:"Reveal region",exact:true})).toBeEnabled();
  server.listen(port,"127.0.0.1");await once(server,"listening");await page.reload();await expect(plan).toBeVisible();expect(errors).toEqual([]);
 }finally{await info.attach("b-offline-evidence.json",{body:JSON.stringify({candidate:process.env.QA_CANDIDATE_SHA,browser:info.project.name,requests,errors},null,2),contentType:"application/json"});if(popup&&!popup.isClosed())await popup.close();await page.close();await stop();}
});
