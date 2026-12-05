// Independent mounted G1 browser-host user journey. The only simulated
// boundary is the Chromium OS picker/permission, explicitly diagnostic OPFS.
// All other UI, transports, storage, QR, role checks and commands are real.
import {test,expect} from "@playwright/test";
import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {towerBytes,title,privateMarkers} from "./multifloor-fixture.mjs";
import {nativeCharacter} from "../iteration-c/character-fixtures.mjs";
const btn=(p,name)=>p.getByRole("button",{name,exact:true});
const nav=p=>p.getByRole("navigation",{name:"Main navigation",exact:true});
const director=p=>p.getByRole("navigation",{name:"Director sections",exact:true});
const names=["QA Reader","QA Projection","QA Ada","QA Bea","QA Ciro"];
const roles=["reader","projection","player","player","player"];
test("G1 mounted host QR, five approved peers, real two-floor map, player HP and revoke",async({browser},info)=>{
 test.skip(info.project.name!=="chromium","Host requires Chromium File System Access; this mounted test is explicitly OPFS diagnostic, separate native picker test.");
 const contexts=[],pages=[],checks=[],errors=[];const base=info.project.use.baseURL;
 try{
  for(let i=0;i<6;i++){const c=await browser.newContext({viewport:i===0?{width:1440,height:900}:i===1?{width:820,height:1180}:{width:390,height:844}});contexts.push(c);const p=await c.newPage();pages.push(p);p.on("pageerror",()=>errors.push("uncaught"));if(i>0)await p.addInitScript(()=>{window.__qaPickerCalls=0;Object.defineProperty(window,"showDirectoryPicker",{configurable:true,value:()=>{window.__qaPickerCalls++;throw Error("Guest cannot select Master directory")}})});}
  const [dm,...guests]=pages;
  await dm.addInitScript(()=>{Object.defineProperty(window,"showDirectoryPicker",{configurable:true,value:()=>navigator.storage.getDirectory()});Object.defineProperty(FileSystemDirectoryHandle.prototype,"queryPermission",{configurable:true,value:async()=>"granted"});Object.defineProperty(FileSystemDirectoryHandle.prototype,"requestPermission",{configurable:true,value:async()=>"granted"})});
  await dm.goto(base);const gate=dm.getByRole("main",{name:"Master data directory",exact:true});await expect(gate).toBeVisible();await expect(dm.getByLabel("Adventure package (.scadventure)",{exact:true})).toHaveCount(0);await btn(gate,"Choose data folder").click();
  const field=dm.getByLabel("Adventure package (.scadventure)",{exact:true});await expect(field).toBeEnabled({timeout:30000});await field.setInputFiles({name:"qa-mounted-tower.scadventure",mimeType:"application/zip",buffer:towerBytes()});await expect(dm.getByRole("region",{name:"Native adventures"}).getByRole("heading",{name:title,exact:true})).toBeVisible();
  await btn(nav(dm),"Characters").click();await expect(dm.getByRole("heading",{name:"Characters",exact:true})).toBeVisible();
  for(let i=0;i<3;i++){await btn(dm,"Import character").click();const input=dm.getByLabel("Character JSON",{exact:true});await expect(input).toBeEnabled();await input.setInputFiles({name:"qa-actor-"+i+".json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify({...nativeCharacter(i===0?"caster":"martial"),id:"qa-mounted-"+i,name:names[i+2]}))});await expect(dm.getByText(names[i+2],{exact:true}).first()).toBeVisible();const open=btn(dm,"Import character");if(await open.getAttribute("aria-expanded")==="true"){const dialog=dm.getByRole("dialog");if(await dialog.isVisible())await dm.keyboard.press("Escape");}}
  // Three exact saved character revisions in the same explicitly selected session.
  for(let i=0;i<3;i++){
   await dm.locator(".sc-c-library-list").getByRole("button",{name:new RegExp(names[i+2])}).click();await btn(dm,"Open character sheet").click();
   await dm.getByLabel("Session ID",{exact:true}).fill("qa-mounted-party");await btn(dm,"Open session copy").click();await expect(dm.getByLabel("HP",{exact:true})).toHaveValue("23");
   for(let j=0;j<=i;j++){await btn(dm,"Decrease HP").click();await expect(dm.getByLabel("HP",{exact:true})).toHaveValue(String(22-j));}
   await btn(nav(dm),"Characters").click();await expect(dm.locator(".sc-c-library-list")).toBeVisible();
  }
  await btn(nav(dm),"Library").click();await expect(btn(dm,"Start live session")).toBeEnabled();
  for(const label of ["Service URL","Publishable key","Email","Password"])await expect(dm.getByLabel(label,{exact:true})).toHaveCount(0);
  await btn(dm,"Choose characters · 0").click();const choices=dm.getByRole("region",{name:"Live character selection",exact:true});
  await choices.getByLabel("Character source",{exact:true}).selectOption("qa-mounted-party");
  for(let i=0;i<3;i++){const choice=btn(choices,names[i+2]+" · r1 · HP "+(22-i));await choice.click();await expect(choice).toHaveAttribute("aria-pressed","true");}
  await btn(dm,"Start live session").click();try{await expect(dm).toHaveURL(/#\/live\/session\//,{timeout:15000});}catch(e){const alerts=await dm.getByRole("alert").allTextContents();console.log("QA_MOUNTED_START "+JSON.stringify({route:new URL(dm.url()).hash.startsWith("#/live/session/")?"session":"entry",alerts:alerts.map(x=>x.slice(0,300))}));throw e;}await expect(director(dm)).toBeVisible();const sessionUrl=dm.url();
  checks.push("normal gate, actual package and three character imports, three distinct persisted HP, exact saved party selected, one-click Library startup without provider inputs");
  for(let i=0;i<5;i++){
   await dm.getByRole("combobox",{name:/^Device role/}).selectOption(roles[i]);await btn(dm,"Create invitation").click();await expect(dm.getByRole("img",{name:"Pairing QR code"})).toBeVisible();const token=await dm.locator(".sc-d-invite-code").innerText();assert.match(token,/^[a-f0-9]{64}$/);
   const p=guests[i];await p.goto(base+"#/live/join/"+roles[i]+"/"+token);await expect(p.getByLabel("Pairing code",{exact:true})).toHaveValue(token);await expect(nav(p)).toHaveCount(0);await p.getByLabel("Device name",{exact:true}).fill(names[i]);await btn(p,"Request pairing").click();
   const row=dm.locator(".sc-d-member").filter({hasText:names[i]});await expect(btn(row,"Approve")).toBeVisible({timeout:30000});await expect(nav(p)).toHaveCount(0);await btn(row,"Approve").click();await btn(dm,"Approve device").click();await expect(p).toHaveURL(/#\/live\/session\//,{timeout:30000});await expect(nav(p)).toHaveCount(0);
   if(i>=2){await row.getByRole("combobox",{name:new RegExp("^Character for "+names[i])}).selectOption({label:names[i]});await btn(row,"Apply assignment").click();await expect(p.getByRole("heading",{name:names[i],exact:true})).toBeVisible({timeout:30000});}
   assert.equal(await p.evaluate(()=>window.__qaPickerCalls),0);
  }
  await expect(guests[1].getByRole("main",{name:"Remote projection"})).toBeVisible();await expect(guests[1].getByText("Projection blacked out",{exact:true})).toBeAttached();
  for(let i=0;i<3;i++){const p=guests[i+2];await expect(p.getByLabel("HP",{exact:true})).toHaveValue(String(22-i));await btn(p,"Decrease HP").click();await expect(p.getByLabel("HP",{exact:true})).toHaveValue(String(21-i));}
  await btn(director(dm),"Projection").click();const map=dm.getByRole("img",{name:"Map plan",exact:true});await expect(map).toBeVisible();const regions=dm.getByRole("region",{name:"Draft disclosed regions",exact:true});await dm.getByRole("combobox",{name:/^Floor/}).selectOption("loft");await btn(regions,"Sala segnali").click();await expect(btn(regions,"Sala segnali")).toHaveAttribute("aria-pressed","true");await expect(guests[1].getByRole("img",{name:"Projected map"})).toHaveCount(0);
  await btn(dm,"Send to projection").click();await btn(dm,"Send projection").click();await expect(guests[1].getByRole("img",{name:"Projected map"})).toBeVisible({timeout:15000});
  for(const p of guests.slice(1)){const body=await p.locator("body").innerHTML();for(const marker of privateMarkers)assert.ok(!body.includes(marker),"private synthetic marker in unauthorized guest");}
  await btn(dm,"Blackout").click();await expect(guests[1].getByRole("img",{name:"Projected map"})).toHaveCount(0);await btn(dm,"Back to Director").click();
  await btn(nav(dm),"Library").click();await expect(dm.getByRole("region",{name:"Native adventures"})).toBeVisible();await dm.evaluate(url=>{location.hash=new URL(url).hash},sessionUrl);await expect(director(dm)).toBeVisible();await expect(guests[2].getByLabel("HP",{exact:true})).toHaveValue("21");
  const row=dm.locator(".sc-d-member").filter({hasText:names[2]});await btn(row,"Revoke").click();await btn(dm,"Revoke access").click();await expect(guests[2].getByRole("heading",{name:"Access revoked"})).toBeVisible({timeout:15000});await expect(guests[2].getByRole("button",{name:"Decrease HP",exact:true})).toHaveCount(0);await expect(guests[3].getByLabel("HP",{exact:true})).toHaveValue("20");
  checks.push("five real approved contexts, role-specific assignment, distinct persisted party HP and actual writes, loft map explicit publication/blackout, host route lifetime, revoke isolation");
  // Late assertion: missing UI image support must not prevent the core five-device path and revocation evidence above.
  await btn(director(dm),"Session tools").click();
  await btn(dm,"Open shared session tools").click();
  const tools=dm.getByRole("navigation",{name:"Session utility sections"});await btn(tools,"Public notices · Handouts").click();
  await dm.getByLabel("Public handout",{exact:true}).selectOption("evacuation");
  await expect(dm.getByLabel("Public handout",{exact:true}).locator('option[value="private-orders"]')).toHaveCount(0);
  await btn(dm,"notice-image · Not selected").click();await btn(dm,"Publish handout").click();await btn(dm.getByRole("dialog"),"Publish handout").click();
  const image=guests[3].getByRole("img",{name:"Disclosed asset notice-image",exact:true});await expect(image).toBeVisible({timeout:15000});
  await expect.poll(()=>image.evaluate(el=>el.complete&&el.naturalWidth>0)).toBe(true);
  await expect(guests[2].getByRole("img",{name:"Disclosed asset notice-image",exact:true})).toHaveCount(0);
  await btn(dm,"Revoke handout").click();await btn(dm.getByRole("dialog"),"Revoke handout").click();await expect(image).toHaveCount(0,{timeout:15000});
  checks.push("actual public raster image published, decoded by authorized peer only and removed on revoke");
  await dm.evaluate(async()=>{const {stopBrowserHost}=await import(new URL("src/data/browser-host.ts",document.baseURI).href);await stopBrowserHost()});assert.deepEqual(errors,[]);
 }finally{
  const path=join("test-results","qa-host-safe","mounted");await mkdir(path,{recursive:true});await writeFile(join(path,"mounted.json"),JSON.stringify({candidate:process.env.QA_CANDIDATE_SHA,checks,errors,scope:"actual normal UI, real WebRTC and OPFS diagnostic; only native picker/permission simulated, NOT physical OS directory"},null,2));await Promise.allSettled(contexts.map(c=>c.close()));
 }
});
