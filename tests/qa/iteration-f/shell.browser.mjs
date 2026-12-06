import {test,expect} from "@playwright/test";
import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {towerBytes,title} from "./multifloor-fixture.mjs";
const btn=(p,name)=>p.getByRole("button",{name,exact:true});
const nav=p=>p.getByRole("navigation",{name:"Main navigation",exact:true});
const categories=p=>p.getByRole("navigation",{name:"Preference categories",exact:true});
const names=["Library","Characters","Studio","Live session","Preferences"];
const paths=["#/adventures","#/characters","#/studio","#/live","#/settings"];
for(const [profile,width,height] of [["desktop",1440,900],["tablet",820,1180],["phone",390,844]]){
 test("G1 fixed native shell and categorized preferences "+profile,async({page},info)=>{
  await page.setViewportSize({width,height});await page.emulateMedia({reducedMotion:"reduce"});const errors=[],samples=[];page.on("pageerror",()=>errors.push("uncaught"));
  await page.goto("./");const imported=page.getByRole("region",{name:"Native adventures",exact:true});
  await expect(imported.getByRole("heading",{name:"No adventure packages",exact:true})).toBeVisible({timeout:30000});
  await expect(page.getByLabel("Adventure manifest (JSON)",{exact:true})).toHaveCount(0);
  const dir=join("test-results","qa-shell-safe",info.project.name,profile);await mkdir(dir,{recursive:true});
  const measure=async(label,active)=>{
   await expect(nav(page)).toHaveCount(1);await expect(nav(page).getByRole("button")).toHaveCount(names.length);for(let i=0;i<names.length;i++)await expect(nav(page).getByRole("button").nth(i)).toHaveAccessibleName(names[i]);
   await expect(btn(nav(page),active)).toHaveAttribute("aria-current","page");await expect(nav(page).locator('[aria-current="page"]')).toHaveCount(1);
   await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
   const box=await nav(page).evaluate(n=>{const rect=e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height];};return {header:rect(n.closest("header")),nav:rect(n),buttons:[...n.querySelectorAll("button")].map(rect),overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth};});
   samples.push({label,active,box});await writeFile(join(dir,"geometry.json"),JSON.stringify({candidate:process.env.QA_CANDIDATE_SHA,profile,samples},null,2));
   assert.ok(box.overflow<=2,"Horizontal document overflow "+label);for(const b of box.buttons)assert.ok(b[2]>=44&&b[3]>=44,"Touch target below 44px "+label);
   if(samples.length>1){const prior=samples[0].box;for(const [a,b] of [[box.header,prior.header],[box.nav,prior.nav],...box.buttons.map((b,i)=>[b,prior.buttons[i]])])for(let i=0;i<4;i++)assert.ok(Math.abs(a[i]-b[i])<=2,"Global chrome geometry changed at "+label+": "+JSON.stringify({baseline:b,current:a,axis:i}));}
  };
  await measure("native-default","Library");
  const field=page.getByLabel("Adventure package (.scadventure)",{exact:true});await expect(field).toBeEnabled();await field.setInputFiles({name:"qa-tower.scadventure",mimeType:"application/zip",buffer:towerBytes()});await expect(imported.getByRole("heading",{name:title,exact:true})).toBeVisible({timeout:30000});
  await btn(imported,"Open reader").click();await expect(page.getByRole("heading",{name:"La campana muta",exact:true})).toBeVisible();await measure("Reader","Library");
  await page.getByRole("link",{name:"sala pompe",exact:true}).click();await expect(page.getByRole("img",{name:"Map plan",exact:true})).toBeVisible();await measure("Map","Library");
  for(let i=1;i<names.length;i++){await btn(nav(page),names[i]).click();await expect.poll(()=>new URL(page.url()).hash).toBe(paths[i]);await expect(page.locator("main")).toBeAttached();await measure(names[i],names[i]);}
  await expect(btn(categories(page),"Appearance")).toHaveAttribute("aria-current","page");await btn(categories(page),"Storage").click();
  const region=page.getByRole("region",{name:"Data directory",exact:true});await expect(region).toBeVisible();
  const supported=await page.evaluate(()=>isSecureContext&&typeof window.showDirectoryPicker==="function"&&!!navigator.locks);
  await expect(region.getByText(supported?"Not selected":"Unsupported in this browser",{exact:true})).toBeVisible();await expect(region.getByText("No confirmed archive save",{exact:true})).toBeVisible();
  await expect(page.getByLabel("Restore backup (JSON)",{exact:true})).toBeEnabled();
  await btn(categories(page),"Session & connectivity").click();await expect(page.getByText("Checked when a live session is opened",{exact:true})).toBeVisible();
  await btn(categories(page),"About & diagnostics").click();await expect(page.getByText("Secure context",{exact:true})).toBeVisible();await btn(categories(page),"Appearance").click();await btn(page,"Slate · Dark").click();await page.reload();await expect(btn(page,"Slate · Dark")).toHaveAttribute("aria-pressed","true");await measure("Preferences reload","Preferences");
  await btn(nav(page),"Library").click();await expect(page).toHaveURL(/#\/adventures$/);await expect(imported.getByRole("heading",{name:title,exact:true})).toBeVisible();await measure("Library return","Library");
  await page.goBack();await expect(page).toHaveURL(/#\/settings$/);await measure("history back","Preferences");
  await page.goForward();await expect(page).toHaveURL(/#\/adventures$/);await measure("history forward","Library");
  await page.goto("./#/library");await expect(page.getByLabel("Adventure manifest (JSON)",{exact:true})).toBeEnabled();await measure("explicit legacy","Library");
  await btn(nav(page),"Studio").click();await btn(page,"Fork revision").click();await page.getByLabel("Import declarative source ZIP",{exact:true}).setInputFiles({name:"qa-tower.zip",mimeType:"application/zip",buffer:towerBytes()});
  await expect(page.getByRole("heading",{name:title,level:1,exact:true})).toBeVisible();await measure("Studio draft","Studio");
  const brief=page.getByLabel("Adventure brief",{exact:true});await brief.fill("QA retained unsaved planning note");await expect(page.getByText(/Unsaved changes/)).toBeVisible();const draftUrl=page.url();
  const prompt=page.waitForEvent("dialog").then(async guard=>{assert.match(guard.message(),/Discard unsaved Studio edits/);await guard.dismiss();});await btn(nav(page),"Library").click();await prompt;await expect(page).toHaveURL(draftUrl);await expect(brief).toHaveValue("QA retained unsaved planning note");
  await btn(page,"Save changes").click();await expect(page.getByText("Draft saved.",{exact:true})).toBeVisible();await btn(nav(page),"Library").click();await expect(page).toHaveURL(/#\/adventures$/);
  await page.goto(draftUrl);await expect(brief).toHaveValue("QA retained unsaved planning note");
  // Guest routes cannot expose the DM navigation, even before service readiness.
  const guest=await page.context().newPage();try{await guest.goto("./#/live/join");await expect(guest.locator("main")).toBeAttached();await expect(nav(guest)).toHaveCount(0);await guest.goto("./#/projection/qa-shell-projection");await expect(guest.getByRole("main",{name:"Player projection"})).toBeVisible();await expect(nav(guest)).toHaveCount(0);await expect(guest.getByRole("img",{name:"Projected map"})).toHaveCount(0);}finally{await guest.close();}
  assert.deepEqual(errors,[]);
  await writeFile(join(dir,"geometry.json"),JSON.stringify({candidate:process.env.QA_CANDIDATE_SHA,profile,samples},null,2));
  await writeFile(join(dir,"shell.png"),await page.screenshot({animations:"disabled",fullPage:false}));
 });
}
test("G1 normal live entry does not require legacy service credentials",async({page})=>{
 await page.goto("./#/live");await expect(page.getByRole("heading",{name:"Start or resume as Director",exact:true})).toBeVisible();
 await expect(page.getByLabel("Service URL",{exact:true})).toHaveCount(0);await expect(page.getByLabel("Publishable key",{exact:true})).toHaveCount(0);
 await expect(page.getByLabel("Email",{exact:true})).toHaveCount(0);await expect(page.getByLabel("Password",{exact:true})).toHaveCount(0);
 // A real unready state must not claim connection or write success.
 await expect(btn(page,"Start browser host")).toBeDisabled();await expect(page.getByText(/Automatic online pairing is not configured in this build/)).toBeVisible();
});
