import {test,expect} from "@playwright/test";
import {createServer} from "node:http";
import {once} from "node:events";
import {readFile,realpath} from "node:fs/promises";
import {resolve,relative,isAbsolute,extname} from "node:path";
import {fileURLToPath} from "node:url";
import {packageBytes,key} from "./adventure-fixtures.mjs";
const prefix="/session-companion/",types={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".json":"application/json"};
test("A10 actual origin stopped: offline native Reader, local image, reference search, bookmark and package export",async({page,browser},info)=>{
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
 const raw=packageBytes(),doc=page.getByRole("article",{name:"Adventure reader",exact:true}),actions=page.getByRole("group",{name:"Reader actions",exact:true});
 const img=doc.getByRole("img",{name:"Public seal",exact:true});
 async function imageReady(){await img.scrollIntoViewIfNeeded();await expect.poll(()=>img.evaluate(e=>e.complete&&e.naturalWidth===2&&e.naturalHeight===2)).toBe(true);}
 try{
  await page.goto(url+"?storage=browser-diagnostic#/adventures");
  const input=page.getByLabel("Adventure package (.scadventure)",{exact:true});
  await expect(input).toBeEnabled();await input.setInputFiles({name:"offline.scadventure",mimeType:"application/zip",buffer:raw});
  await page.getByRole("button",{name:"Open reader",exact:true}).click();
  await expect(doc.getByRole("heading",{name:"The courtyard",exact:true})).toBeVisible();await imageReady();
  await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
  await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller))).toBe(true);
  await actions.getByRole("button",{name:"Add bookmark",exact:true}).click();
  await expect(actions.getByRole("button",{name:"Remove bookmark",exact:true})).toHaveAttribute("aria-pressed","true");
  await stop();
  const fresh=await browser.newContext();
  try{const p=await fresh.newPage();await expect(p.goto(url,{timeout:10000})).rejects.toThrow();}finally{await fresh.close();}
  const response=await page.reload();expect(response?.fromServiceWorker()).toBe(true);
  await expect(doc.getByRole("heading",{name:"The courtyard",exact:true})).toBeVisible();await imageReady();
  await expect(actions.getByRole("button",{name:"Remove bookmark",exact:true})).toHaveAttribute("aria-pressed","true");
  await actions.getByRole("button",{name:"Search adventure",exact:true}).click();
  await page.getByRole("searchbox",{name:"Search adventure",exact:true}).fill("copper");
  await page.getByRole("combobox",{name:/^Search scope/}).selectOption("entity");
  await page.getByRole("combobox",{name:/^Entity type/}).selectOption("clue");
  await expect(page.getByRole("list",{name:"Search results",exact:true})).toContainText("Copper seal");
  await page.getByRole("button",{name:"Close reference panel",exact:true}).click();
  await doc.getByRole("link",{name:"Gate",exact:true}).click();await expect(doc.getByRole("heading",{name:"Gate",exact:true})).toBeVisible();
  await page.getByRole("navigation",{name:"Main navigation"}).getByRole("button",{name:"Adventures",exact:true}).click();
  const event=page.waitForEvent("download");await page.getByRole("button",{name:"Export adventure",exact:true}).click();
  const dl=await event;expect(await dl.failure()).toBeNull();const path=info.outputPath("offline-export.scadventure");await dl.saveAs(path);expect(await readFile(path)).toEqual(raw);
  await page.getByRole("button",{name:"Open reader",exact:true}).click();await expect(doc.getByRole("heading",{name:"Gate",exact:true})).toBeVisible();
  await page.reload();await expect(doc.getByRole("heading",{name:"Gate",exact:true})).toBeVisible();
  server.listen(port,"127.0.0.1");await once(server,"listening");await page.reload();await expect(doc.getByRole("heading",{name:"Gate",exact:true})).toBeVisible();
  expect(errors).toEqual([]);
 }finally{await info.attach("a-offline-evidence.json",{body:JSON.stringify({candidate:process.env.QA_CANDIDATE_SHA,browser:info.project.name,fixture:key,requests,errors},null,2),contentType:"application/json"});await page.close();await stop();}
});
