import {test,expect} from "@playwright/test";
import {readFile} from "node:fs/promises";
import {startIsolatedOrigin} from "./isolated-origin";
test("actual production native Reader and local raster reopen offline with original package",async({page,context,browser,browserName})=>{
 const original=await readFile("fixtures/iteration-a/lantern-vault.scadventure");
 const isolated=browserName==="webkit"?await startIsolatedOrigin():null;
 const url=isolated?.url??"http://127.0.0.1:4173/session-companion/";
 const errors:string[]=[],external:string[]=[];page.on("pageerror",e=>errors.push(e.message));page.on("request",r=>{if(/^https?:/.test(r.url())&&new URL(r.url()).origin!==new URL(url).origin)external.push(r.url());});
 try{
  await page.goto(url);await page.getByRole("button",{name:"Adventures",exact:true}).click();
  const input=page.getByLabel("Adventure package (.scadventure)",{exact:true});await expect(input).toBeEnabled();
  await input.setInputFiles({name:"lantern-vault.scadventure",mimeType:"application/zip",buffer:original});
  await expect(page.getByRole("region",{name:"Native adventures"}).getByRole("heading",{name:"The Last Lantern",exact:true})).toBeVisible();
  await page.getByRole("button",{name:"Open reader",exact:true}).click();
  await expect(page.getByRole("heading",{name:"At the lighthouse",exact:true})).toBeVisible();
  const image=page.getByRole("img",{name:"Copper seal marked by three waves",exact:true});
  await expect.poll(()=>image.evaluate(e=>(e as HTMLImageElement).naturalWidth)).toBe(96);
  await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller))).toBe(true);
  if(isolated)await isolated.stop();else await context.setOffline(true);
  const response=await page.reload();expect(response?.fromServiceWorker()).toBe(true);
  await expect(page.getByRole("heading",{name:"At the lighthouse",exact:true})).toBeVisible();
  await expect.poll(()=>image.evaluate(e=>(e as HTMLImageElement).naturalWidth)).toBe(96);
  await page.getByRole("button",{name:"Legacy library",exact:true}).click();
  await expect(page.getByLabel("Adventure manifest (JSON)")).toBeEnabled();
  if(isolated){const fresh=await browser.newContext();try{await expect((await fresh.newPage()).goto(url,{timeout:10000})).rejects.toThrow();}finally{await fresh.close();}}
  expect(errors).toEqual([]);expect(external).toEqual([]);
 }finally{if(isolated)await isolated.stop();else await context.setOffline(false);}
});
