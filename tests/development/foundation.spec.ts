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
test("offline reload after activation",async({page,context,browserName})=>{
  test.skip(browserName==="firefox","Playwright Firefox offline simulation requires independent verification");
  await page.goto("./");await expect(page.getByText("Offline assets ready.",{exact:false})).toBeVisible();
  await page.getByLabel("Import adventure").setInputFiles(file(item));await expect(page.getByRole("heading",{name:item.title})).toBeVisible();
  await context.setOffline(true);try{await page.reload();await expect(page.getByRole("heading",{name:item.title})).toBeVisible();}finally{await context.setOffline(false);}
});
