import {startIsolatedOrigin} from "./isolated-origin";
import {test,expect} from "@playwright/test";
const item={schemaVersion:1,id:"synthetic",title:"Synthetic Lighthouse",summary:"<script>window.injected=true</script>"};
const file=(value:unknown)=>({name:"fixture.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(value))});
test("local import, reload, backup, delete and atomic restore",async({page})=>{
  const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto("./"); await page.getByLabel("Import adventure").setInputFiles(file(item));
  await expect(page.getByRole("heading",{name:item.title})).toBeVisible();
  await expect(page.getByText(item.summary,{exact:true})).toBeVisible();
  await page.reload();await expect(page.getByRole("heading",{name:item.title})).toBeVisible();
  await page.getByRole("link",{name:"Settings"}).click();
  const download=page.waitForEvent("download");await page.getByRole("button",{name:"Export backup"}).click();const saved=await download;
  const path=await saved.path();if(!path)throw new Error("No backup download");
  page.once("dialog",d=>d.accept());await page.getByLabel("Restore backup").setInputFiles(file({schemaVersion:1,kind:"session-companion-backup",adventures:[{...item,id:""}]}));await expect(page.getByRole("alert")).toBeVisible();
  await page.getByRole("link",{name:"Library",exact:true}).click();await page.getByRole("link",{name:item.title}).click();
  page.once("dialog",d=>d.accept());await page.getByRole("button",{name:"Delete adventure"}).click();await expect(page.getByText("No adventures yet.")).toBeVisible();
  await page.getByRole("link",{name:"Settings"}).click();page.once("dialog",d=>d.accept());await page.getByLabel("Restore backup").setInputFiles(path);
  await expect(page.getByRole("link",{name:item.title})).toBeVisible();expect(errors).toEqual([]);
});
test("offline reload after activation",async({page,context,browser,browserName})=>{
  // Playwright WebKit setOffline rejects even literal SW responses: upstream #42775.
  // For WebKit use actual isolated-origin shutdown; other engines retain offline emulation.
  const isolated=browserName==="webkit"?await startIsolatedOrigin():null;
  const url=isolated?.url??"http://127.0.0.1:4173/session-companion/";
  try{
    await page.goto(url);await expect(page.getByText("Offline assets ready.",{exact:false})).toBeVisible();
    await page.getByLabel("Import adventure").setInputFiles(file(item));await expect(page.getByRole("heading",{name:item.title})).toBeVisible();
    await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller))).toBe(true);
    if(isolated)await isolated.stop();else await context.setOffline(true);
    const response=await page.reload();
    expect(response?.status()).toBe(200);expect(response?.fromServiceWorker()).toBe(true);
    await expect(page.getByRole("heading",{name:item.title})).toBeVisible();
    if(isolated){const fresh=await browser.newContext();try{const uncached=await fresh.newPage();await expect(uncached.goto(url,{timeout:10000})).rejects.toThrow();}finally{await fresh.close();}}
    console.log("Offline evidence:",browserName,isolated?"actual origin stopped; uncached negative control PASS":"context.setOffline");
  }finally{if(isolated)await isolated.stop();else await context.setOffline(false);}
});

test("evicted shell cache is detected and repaired without touching library",async({page})=>{
  await page.goto("./");await expect(page.getByText("Offline assets ready.",{exact:false})).toBeVisible();
  await page.getByLabel("Import adventure").setInputFiles(file(item));await expect(page.getByRole("heading",{name:item.title})).toBeVisible();
  // Remove only this app shell; preserve IndexedDB. Ask worker without repair first.
  const before=await page.evaluate(async()=>{
    for(const key of await caches.keys())if(key.startsWith("session-companion-shell:"))await caches.delete(key);
    const controller=navigator.serviceWorker.controller;if(!controller)throw Error("Missing controller");
    return await new Promise(resolve=>{const channel=new MessageChannel();channel.port1.onmessage=e=>{channel.port1.close();resolve(e.data);};controller.postMessage({type:"SC_SHELL_STATUS",repair:false},[channel.port2]);});
  });
  expect(before).toMatchObject({type:"SC_SHELL_STATUS",ready:false});
  const after=await page.evaluate(async()=>{
    const controller=navigator.serviceWorker.controller;if(!controller)throw Error("Missing controller");
    return await new Promise(resolve=>{const channel=new MessageChannel();channel.port1.onmessage=e=>{channel.port1.close();resolve(e.data);};controller.postMessage({type:"SC_SHELL_STATUS",repair:true},[channel.port2]);});
  });
  expect(after).toMatchObject({type:"SC_SHELL_STATUS",ready:true});
  await page.reload();await expect(page.getByRole("heading",{name:item.title})).toBeVisible();
});

test("conditional delete protects a replacement and rejects absent snapshot",async({page,context})=>{
  await page.goto("./");await page.getByLabel("Import adventure").setInputFiles(file(item));
  await expect(page.getByRole("heading",{name:item.title})).toBeVisible();
  const other=await context.newPage();
  try{
    await other.goto("./#/settings");const replacement={...item,title:"Replacement record",summary:"Replacement must survive"};
    other.once("dialog",d=>d.accept());await other.getByLabel("Restore backup").setInputFiles(file({schemaVersion:1,kind:"session-companion-backup",adventures:[replacement]}));
    await expect(other.getByRole("link",{name:replacement.title})).toBeVisible();
    page.once("dialog",d=>d.accept());await page.getByRole("button",{name:"Delete adventure"}).click();
    await expect(page.getByRole("alert")).toContainText("Adventure changed or was removed");
    await expect(page.getByRole("heading",{name:replacement.title})).toBeVisible();
    await other.getByRole("link",{name:replacement.title}).click();
    other.once("dialog",d=>d.accept());await other.getByRole("button",{name:"Delete adventure"}).click();
    await expect(other.getByText("No adventures yet.")).toBeVisible();
    page.once("dialog",d=>d.accept());await page.getByRole("button",{name:"Delete adventure"}).click();
    await expect(page.getByRole("alert")).toContainText("Adventure changed or was removed");
    await expect(page.getByText("Adventure not found.")).toBeVisible();
  }finally{await other.close();}
});
