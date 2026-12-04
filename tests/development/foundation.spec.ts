import {readFile} from "node:fs/promises";
import {startIsolatedOrigin} from "./isolated-origin";
import {test,expect} from "@playwright/test";
const item={schemaVersion:1,id:"synthetic",title:"Synthetic Lighthouse",summary:"<script>window.injected=true</script>"};
const file=(value:unknown)=>({name:"fixture.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(value))});
const detail=(page:import("@playwright/test").Page)=>page.getByRole("article",{name:"Adventure detail"});
test("production Workspace import, reload, backup, delete and atomic restore",async({page})=>{
  const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto("./");const input=page.getByLabel("Adventure manifest (JSON)");await expect(input).toBeEnabled();await input.setInputFiles(file(item));
  await expect(detail(page).getByRole("heading",{name:item.title})).toBeVisible();
  await expect(detail(page).getByText(item.summary,{exact:true})).toBeVisible();
  await page.reload();await expect(detail(page).getByRole("heading",{name:item.title})).toBeVisible();
  await page.getByRole("button",{name:"Preferences",exact:true}).click();
  const download=page.waitForEvent("download");await page.getByRole("button",{name:"Export backup",exact:true}).click();const saved=await download;
  const path=await saved.path();if(!path)throw new Error("No backup download");
  await page.getByLabel("Restore backup (JSON)").setInputFiles(file({schemaVersion:1,kind:"session-companion-backup",adventures:[{...item,id:""}]}));await page.getByRole("dialog",{name:"Replace local library?"}).getByRole("button",{name:"Restore backup",exact:true}).click();await expect(page.getByRole("alert")).toBeVisible();
  await page.getByRole("button",{name:"Library",exact:true}).click();await page.getByRole("region",{name:"Adventures"}).getByRole("button",{name:new RegExp(item.title)}).click();
  await detail(page).getByRole("button",{name:"Delete adventure",exact:true}).click();await page.getByRole("dialog",{name:"Delete adventure?"}).getByRole("button",{name:"Delete adventure",exact:true}).click();await expect(page.getByText("Your library is empty.")).toBeVisible();
  await page.getByRole("button",{name:"Preferences",exact:true}).click();await page.getByLabel("Restore backup (JSON)").setInputFiles(path);await page.getByRole("dialog",{name:"Replace local library?"}).getByRole("button",{name:"Restore backup",exact:true}).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);await page.getByRole("button",{name:"Library",exact:true}).click();await expect(page.getByRole("region",{name:"Adventures"}).getByRole("button",{name:new RegExp(item.title)})).toBeVisible();expect(errors).toEqual([]);
});
test("production offline reload after activation",async({page,context,browser,browserName})=>{
  // WebKit Playwright offline emulation is defective (upstream #42775).
  // Actual origin shutdown is a separate, stronger server-unavailability control.
  const isolated=browserName==="webkit"?await startIsolatedOrigin():null;
  const url=isolated?.url??"http://127.0.0.1:4173/session-companion/";
  try{
    await page.goto(url);await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller))).toBe(true);
    await page.getByLabel("Adventure manifest (JSON)").setInputFiles(file(item));await expect(detail(page).getByRole("heading",{name:item.title})).toBeVisible();
    if(isolated)await isolated.stop();else await context.setOffline(true);
    const response=await page.reload();expect(response?.status()).toBe(200);expect(response?.fromServiceWorker()).toBe(true);
    await expect(detail(page).getByRole("heading",{name:item.title})).toBeVisible();
    if(isolated){const fresh=await browser.newContext();try{const uncached=await fresh.newPage();await expect(uncached.goto(url,{timeout:10000})).rejects.toThrow();}finally{await fresh.close();}}
    console.log("Offline evidence:",browserName,isolated?"actual origin stopped; uncached negative control PASS":"context.setOffline");
  }finally{if(isolated)await isolated.stop();else await context.setOffline(false);}
});

test("evicted shell cache is detected and repaired without touching library",async({page})=>{
  await page.goto("./");await expect(page.getByText("Offline assets ready",{exact:true})).toBeVisible();
  await page.getByLabel("Adventure manifest (JSON)").setInputFiles(file(item));await expect(detail(page).getByRole("heading",{name:item.title})).toBeVisible();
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
  await page.reload();await expect(detail(page).getByRole("heading",{name:item.title})).toBeVisible();
});



test("confirmed stale delete cannot erase a replacement in another tab",async({page,context})=>{
  await page.goto("./");await page.getByLabel("Adventure manifest (JSON)").setInputFiles(file(item));
  await expect(detail(page).getByRole("heading",{name:item.title})).toBeVisible();
  await detail(page).getByRole("button",{name:"Delete adventure",exact:true}).click();
  const other=await context.newPage();
  try{
    await other.goto("./#/settings");const replacement={...item,title:"Replacement record",summary:"Replacement must survive"};
    await other.getByLabel("Restore backup (JSON)").setInputFiles(file({schemaVersion:1,kind:"session-companion-backup",adventures:[replacement]}));
    await other.getByRole("dialog",{name:"Replace local library?"}).getByRole("button",{name:"Restore backup",exact:true}).click();
    await expect(other.getByRole("dialog")).toHaveCount(0);await other.getByRole("button",{name:"Library",exact:true}).click();
    await expect(other.getByRole("region",{name:"Adventures"}).getByRole("button",{name:new RegExp(replacement.title)})).toBeVisible();
    await page.getByRole("dialog",{name:"Delete adventure?"}).getByRole("button",{name:"Delete adventure",exact:true}).click();
    await expect(page.getByRole("alert")).toContainText("Adventure changed or was removed");
    await expect(detail(page)).toContainText(replacement.summary);
    await other.getByRole("region",{name:"Adventures"}).getByRole("button",{name:new RegExp(replacement.title)}).click();
    await detail(other).getByRole("button",{name:"Delete adventure",exact:true}).click();
    await detail(page).getByRole("button",{name:"Delete adventure",exact:true}).click();
    await other.getByRole("dialog",{name:"Delete adventure?"}).getByRole("button",{name:"Delete adventure",exact:true}).click();
    await expect(other.getByText("Your library is empty.")).toBeVisible();
    await page.getByRole("dialog",{name:"Delete adventure?"}).getByRole("button",{name:"Delete adventure",exact:true}).click();
    await expect(page.getByRole("alert")).toContainText("Adventure changed or was removed");
  }finally{await other.close();}
});

test("12 consecutive real backup downloads preserve exact bytes",async({page})=>{
  await page.goto("./");
  const input=page.getByLabel("Adventure manifest (JSON)");
  await expect(input).toBeEnabled();await input.setInputFiles(file(item));
  await expect(detail(page).getByRole("heading",{name:item.title})).toBeVisible();
  const button=page.getByRole("button",{name:"Export backup",exact:true});
  const expected=Buffer.from(JSON.stringify({schemaVersion:1,kind:"session-companion-backup",adventures:[item]}));
  for(let i=0;i<12;i++){
    await test.step("actual backup "+(i+1),async()=>{
      await expect(button).toBeEnabled();
      const [download]=await Promise.all([page.waitForEvent("download",{timeout:10000}),button.click()]);
      expect(await download.failure()).toBeNull();
      const path=await download.path();if(!path)throw Error("No backup file");
      expect(await readFile(path)).toEqual(expected);
      await expect(button).toBeDisabled();
    });
  }
  await expect(button).toBeEnabled();
  await page.reload();await expect(detail(page).getByRole("heading",{name:item.title})).toBeVisible();
});
