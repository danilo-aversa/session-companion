import {test,expect} from "@playwright/test";
import {createServer} from "node:http";
import {once} from "node:events";
import {readFile,realpath} from "node:fs/promises";
import {resolve,relative,isAbsolute,extname} from "node:path";
import {fileURLToPath} from "node:url";
import {nativeCharacter,scope} from "./character-fixtures.mjs";
const prefix="/session-companion/",types={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".json":"application/json"};
test("C actual stopped origin, cached character sheet and durable offline action",async({page,browser},info)=>{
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
 try{
  await page.goto(url+"?storage=browser-diagnostic#/characters");
  await page.getByLabel("Character JSON",{exact:true}).setInputFiles({name:"caster.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(nativeCharacter("caster")))});
  await page.getByRole("button",{name:"Open character sheet",exact:true}).click();
  await page.getByLabel("Session ID",{exact:true}).fill(scope.sessionId);
  await page.getByRole("button",{name:"Open session copy",exact:true}).click();
  const hp=page.getByRole("textbox",{name:"HP",exact:true});await expect(hp).toHaveValue("23");
  await page.evaluate(async()=>{await navigator.serviceWorker.ready;});await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller))).toBe(true);
  await stop();
  const fresh=await browser.newContext();try{const p=await fresh.newPage();await expect(p.goto(url,{timeout:10000})).rejects.toThrow();}finally{await fresh.close();}
  const response=await page.reload();expect(response?.fromServiceWorker()).toBe(true);await expect(hp).toHaveValue("23");
  await page.getByRole("button",{name:"Decrease HP",exact:true}).click();await expect(hp).toHaveValue("22");
  await page.reload();await expect(hp).toHaveValue("22");
  server.listen(port,"127.0.0.1");await once(server,"listening");await page.reload();await expect(hp).toHaveValue("22");
  expect(errors).toEqual([]);
 }finally{await info.attach("c-offline-evidence.json",{body:JSON.stringify({candidate:process.env.QA_CANDIDATE_SHA,browser:info.project.name,requests,errors},null,2),contentType:"application/json"});await page.close();await stop();}
});
