import {test,expect} from "@playwright/test";
import {readFile} from "node:fs/promises";
import {startIsolatedOrigin} from "./isolated-origin";
test("mapped Reader, local reveal, isolated projection, persistent offline session",async({page,context})=>{
 const origin=await startIsolatedOrigin();
 const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
 await context.addInitScript(()=>{if(location.hash.startsWith("#/projection/")){const open=IDBFactory.prototype.open;IDBFactory.prototype.open=function(...args:Parameters<IDBFactory["open"]>){document.documentElement?.setAttribute("data-projection-opened-idb","yes");return open.apply(this,args);};}});
 const button=(name:string)=>page.getByRole("button",{name,exact:true});
 const hall=()=>page.getByRole("region",{name:"Reveal regions"}).getByRole("button",{name:/Meridian hall/i});
 const plan=()=>page.getByRole("img",{name:"Map plan"});
 try{
  await page.goto(origin.url);await button("Adventures").click();
  const input=page.getByLabel("Adventure package (.scadventure)",{exact:true});await expect(input).toBeEnabled();
  await input.setInputFiles({name:"meridian-observatory.scadventure",mimeType:"application/zip",buffer:await readFile("fixtures/iteration-b/meridian-observatory.scadventure")});
  await expect(page.getByRole("region",{name:"Native adventures"}).getByRole("heading",{name:"The Meridian Observatory",exact:true})).toBeVisible();
  await button("Open reader").click();await page.getByRole("link",{name:"the hall map",exact:true}).click();
  await expect(plan()).toBeVisible();await expect(hall()).toContainText("Hidden");await hall().click();await button("Reveal region").click();await expect(hall()).toContainText("Revealed");
  const pending=context.waitForEvent("page");await button("Open projection").click();const popup=await pending;
  popup.on("pageerror",e=>errors.push(e.message));
  const projection=popup.getByRole("img",{name:"Projected map"});
  await expect(popup.getByRole("main",{name:"Player projection"})).toBeVisible();
  await button("Send to projection").click();await expect(button("Show projection")).toBeEnabled();await button("Show projection").click();await expect(projection).toBeVisible();
  const actual=await projection.locator("path[d]").evaluateAll(nodes=>nodes.map(n=>n.getAttribute("d")));
  expect(actual.some(d=>d?.includes("8000"))).toBe(true);
  expect(actual.some(d=>/16000|19500/.test(d??""))).toBe(false);expect(await popup.locator("body").innerText()).not.toContain("PRIVATE");
  expect(await popup.locator("html").getAttribute("data-projection-opened-idb")).toBeNull();
  await button("Zoom in").click();await page.getByRole("region",{name:"Floor and layers"}).getByRole("combobox",{name:/^Floor/}).selectOption("upper");await expect(page.getByRole("region",{name:"Floor and layers"}).getByRole("combobox",{name:/^Floor/})).toHaveValue("upper");
  await expect.poll(()=>projection.locator("path[d]").evaluateAll(nodes=>nodes.map(n=>n.getAttribute("d")))).toEqual(actual);
  await button("Reader").click();await page.getByRole("link",{name:"the hall map",exact:true}).click();await expect(hall()).toContainText("Revealed");
  await expect(projection).toBeVisible();await hall().click();await button("Hide region").click();await expect(hall()).toContainText("Hidden");await expect(projection).toHaveCount(0);
  await button("Reveal region").click();await expect(hall()).toContainText("Revealed");
  await button("Disconnect projection").click();await popup.close();
  await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller))).toBe(true);
  await origin.stop();const response=await page.reload();expect(response?.fromServiceWorker()).toBe(true);await expect(plan()).toBeVisible();await expect(hall()).toContainText("Revealed");
  expect(errors).toEqual([]);
 }finally{await origin.stop();}
});
