import {test,expect} from "@playwright/test";
import assert from "node:assert/strict";
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {validatePackageArchive} from "../../../src/domain/adventure/package.ts";
import {packageBytes,key,title,secret,publicHandout,hiddenHandout,hash,source,forbidden} from "./playable-fixture.mjs";
import {nativeCharacter} from "../iteration-c/character-fixtures.mjs";
import {towerBytes,key as towerKey,title as towerTitle,privateMarkers as towerMarkers} from "./multifloor-fixture.mjs";
const btn=(p,name)=>p.getByRole("button",{name,exact:true});
const dialog=(p,name)=>btn(p.getByRole("dialog"),name).click();
const nav=p=>p.getByRole("navigation",{name:"Session utility sections"});
const tab=(p,name)=>btn(nav(p),name);
const field=(p,name)=>p.getByRole("combobox",{name,exact:true});
const root="./?storage=browser-diagnostic#/adventures/"+key.id+"/r1",raw=packageBytes();
const saved=p=>expect(p.getByText("Saved session state.",{exact:true})).toBeVisible({timeout:15000});
const current=(p,label,value)=>expect(p.locator(".sc-f-form .sc-f-row").filter({has:p.getByText(label,{exact:true})}).getByText(String(value),{exact:true})).toBeVisible();
const openTools=async p=>{await p.getByRole("button",{name:/^Session tools(?: · \d+ available actions)?$/}).click();await expect(p.getByRole("region",{name:"Session tools",exact:true})).toBeVisible();};
const action=async(p,name)=>{await btn(p,"Apply "+name).click();await dialog(p,"Confirm action");};
async function download(page,fn){const wait=page.waitForEvent("download",{timeout:20000});await fn();return readFile(await (await wait).path());}
async function capture(p,info,name){const size=await p.evaluate(()=>({w:document.documentElement.clientWidth,s:document.documentElement.scrollWidth}));assert.ok(size.s<=size.w+2,"Horizontal page overflow");const dir=join("test-results","qa-f-safe",info.project.name,info.title.replace(/[^A-Za-z0-9_-]+/g,"-"));await mkdir(dir,{recursive:true});await writeFile(join(dir,name+".png"),await p.screenshot({animations:"disabled",fullPage:false}));}
const noLeak=async p=>{const s=await p.locator("body").innerText();for(const x of forbidden)assert.ok(!s.includes(x),"Unauthorized private marker");};
async function importFreshAdventure(page,bytes,name,expectedTitle){
 await page.goto("./?storage=browser-diagnostic#/adventures");const library=page.getByRole("region",{name:"Native adventures",exact:true});
 await expect(library.getByRole("heading",{name:"No adventure packages",exact:true})).toBeVisible({timeout:30000});
 const input=page.getByLabel("Adventure package (.scadventure)",{exact:true});await expect(input).toBeEnabled();
 // Observe actual browser change dispatch; only fixed safe metadata, no file content.
 await page.evaluate(()=>{window.__qaAdventureInput=null;const handler=e=>{const target=e.target;if(target instanceof HTMLInputElement&&target.type==="file"){window.__qaAdventureInput={count:target.files?.length??0,bytes:target.files?.[0]?.size??0,disabled:target.disabled};document.removeEventListener("change",handler,true);}};document.addEventListener("change",handler,true);});
 try{
  await input.setInputFiles({name,mimeType:"application/zip",buffer:bytes});
  await expect(page.getByText("Adventure package imported.",{exact:true})).toBeVisible({timeout:30000});
  await expect(library.getByRole("heading",{name:expectedTitle,exact:true})).toBeVisible({timeout:30000});
  await expect(btn(library,"Open reader")).toBeEnabled();await expect(page.getByRole("alert")).toHaveCount(0);
 }finally{
  const result=await page.evaluate(()=>({event:window.__qaAdventureInput,opening:[...document.querySelectorAll('[role="status"]')].some(e=>e.textContent.includes("Opening native library")),working:[...document.querySelectorAll('[role="status"]')].some(e=>e.textContent.includes("Working with local storage")),alerts:document.querySelectorAll('[role="alert"]').length,diagnostic:document.querySelector('.sc-a-diagnostic strong')?.textContent??null,revisionRows:document.querySelectorAll('.sc-a-package-row').length}));
  console.log("QA_F_IMPORT "+JSON.stringify(result));
 }
}

for(const profile of [{name:"desktop",width:1440,height:900},{name:"tablet",width:820,height:1180},{name:"phone",width:390,height:844}]){
 test("F original adventure from Studio to Reader, projection, character, tools and recovery "+profile.name,async({page},info)=>{
  await page.setViewportSize({width:profile.width,height:profile.height});await page.emulateMedia({reducedMotion:"reduce"});const errors=[];page.on("pageerror",()=>errors.push("uncaught"));
  // Actual E source import, F document edit, validation, production preview and explicit approval.
  await page.goto("./?storage=browser-diagnostic#/studio");await btn(page,"Fork revision").click();
  await page.getByLabel("Import declarative source ZIP",{exact:true}).setInputFiles({name:"qa-f-source.zip",mimeType:"application/zip",buffer:raw});
  await expect(page.getByRole("heading",{name:title,level:1,exact:true})).toBeVisible();
  await btn(page.getByRole("navigation",{name:"Draft work modes"}),"Interactions").click();
  await field(page,"Utility configuration").selectOption("breath");
  await page.getByLabel("Timer duration (milliseconds)",{exact:true}).fill("120000");
  await field(page,"Variable").selectOption("pressure");
  await page.getByLabel("Variable label",{exact:true}).fill("Pump pressure");
  await btn(page,"Save changes").click();await expect(page.getByText("Draft saved.",{exact:true})).toBeVisible();
  await btn(page.getByRole("navigation",{name:"Draft work modes"}),"Validate / review").click();await btn(page,"Validate draft").click();
  await expect(page.getByText("Exact saved snapshot validated.",{exact:true})).toBeVisible();await btn(page,"Map preview").click();await expect(page.getByRole("img",{name:"Map plan",exact:true})).toBeVisible();
  const approved=await download(page,async()=>{await btn(page,"Approve and export").click();await dialog(page,"Approve and export");});
  const p=await validatePackageArchive(approved);assert.equal(p.adventure.manifest.schemaVersion,3);assert.equal(p.adventure.manifest.id,key.id);assert.equal(p.adventure.interactions.utilities.find(t=>t.id==="breath").durationMs,120000);
  const old=source();for(const [path,bytes] of old)if(path!=="interactions/session.json")assert.equal(hash(p.files.get(path)),hash(bytes),"Unrelated source bytes changed "+path);
  await btn(page,"Import approved revision into Library").click();await dialog(page,"Import revision");await expect(page.getByText("New approved revision imported into Library.",{exact:true})).toBeVisible();
  // Actual C character import and session resource, no duplicated HP in tools.
  await page.goto("./?storage=browser-diagnostic#/characters");const character=nativeCharacter("caster");
  await page.getByLabel("Character JSON",{exact:true}).setInputFiles({name:"qa-caster.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(character))});await btn(page,"Open character sheet").click();
  await page.getByLabel("Session ID",{exact:true}).fill("local");await btn(page,"Open session copy").click();const hp=page.getByRole("textbox",{name:"HP",exact:true});const before=Number(await hp.inputValue());assert.ok(before>0);await btn(page,"Decrease HP").click();await expect(hp).toHaveValue(String(before-1));
  // Actual Reader opening and contextual interaction panel.
  await page.goto(root+"/reader/arrival/pump");await expect(page.getByRole("heading",{name:"Sala pompe",exact:true})).toBeVisible();await openTools(page);
  await expect(btn(page,"Apply Prime pump")).toBeVisible();await btn(page,"Show all interactions").click();
  const locked=page.locator(".sc-f-entry").filter({has:page.getByText("Unlock service gate",{exact:true})});await expect(locked.getByText("Condition not satisfied",{exact:true})).toBeVisible();
  await action(page,"Unlock service gate");await current(page,"Service gate open",false);
  await btn(locked,"Override condition").click();await dialog(page,"Override and apply");await saved(page);await current(page,"Service gate open",true);
  await btn(page,"Undo latest private transition").click();await saved(page);await current(page,"Service gate open",false);
  await action(page,"Prime pump");await saved(page);await current(page,"Pump pressure",1);
  await action(page,"Prime pump");await saved(page);await current(page,"Pump pressure",2);
  await action(page,"Unlock service gate");await saved(page);await current(page,"Service gate open",true);await capture(page,info,"gate-confirmed");
  // Actual B separate window: opening the gate has not disclosed a region.
  await page.goto(root+"/map/tideworks/ground/pump");await expect(page.getByRole("img",{name:"Map plan",exact:true})).toBeVisible();
  const regions=page.getByRole("region",{name:"Reveal regions"});await expect(btn(regions,"Reveal region")).toBeEnabled();
  const popupWait=page.waitForEvent("popup",{timeout:20000});await btn(page,"Open projection").click();const popup=await popupWait;
  try{
   await expect(popup.getByRole("main",{name:"Player projection"})).toBeVisible();await expect(popup.getByRole("img",{name:"Projected map"})).toHaveCount(0);await expect(popup.getByText("Projection blacked out",{exact:true})).toBeAttached();await btn(regions,"Reveal region").click();await expect(btn(regions,"Hide region")).toBeEnabled();
   await btn(page,"Send to projection").click();await btn(page,"Show projection").click();await expect(popup.getByRole("img",{name:"Projected map",exact:true})).toBeVisible();await noLeak(popup);
   await capture(popup,info,"projection-explicit");await btn(page,"Blackout projection").click();await expect(popup.getByText("Projection blacked out",{exact:true})).toBeAttached();await expect(popup.getByRole("img",{name:"Projected map"})).toHaveCount(0);
  }finally{await popup.close();}
  await page.goto(root+"/reader/repair/filter");await expect(page.getByRole("heading",{name:"Camera filtri",exact:true})).toBeVisible();await openTools(page);
  await current(page,"Service gate open",true);await current(page,"Pump pressure",2);
  await tab(page,"Manual rescue order · Initiative").click();
  for(const name of ["Player B","Player A","Player C"]){await btn(page,"Add initiative entry").click();await page.getByLabel("Combatant name",{exact:true}).fill(name);await page.getByLabel("Manual initiative",{exact:true}).fill(name==="Player C"?"7":"12");await btn(page,"Save initiative entry").click();await saved(page);}
  await expect(page.locator(".sc-f-initiative li").first()).toContainText("Player B");for(let i=0;i<3;i++){await btn(page,"Next turn").click();await saved(page);}await expect(page.getByText("Round 2",{exact:true})).toBeVisible();
  await tab(page,"Rising tide · Clock / counter").click();await btn(page,"Advance clock").click();await saved(page);await expect(page.getByRole("img",{name:"1 of 6 segments filled",exact:true})).toBeVisible();
  await btn(page,"Publish clock").click();await dialog(page,"Publish clock");await saved(page);
  await tab(page,"Air reserve · Timer").click();await btn(page,"Start timer").click();await saved(page);await expect(page.getByText("Running",{exact:true})).toBeVisible();await btn(page,"Pause timer").click();await saved(page);await expect(btn(page,"Pause timer")).toBeDisabled();
  await tab(page,"Station log · Journal").click();await page.getByLabel("New journal entry",{exact:true}).fill(secret);await btn(page,"Add journal entry").click();await saved(page);await expect(page.getByText(secret,{exact:true})).toBeVisible();
  await tab(page,"Crew · Party overview").click();const party=page.getByRole("region",{name:"Party overview"});await expect(party.getByText(character.name,{exact:true})).toBeVisible();await expect(party.getByText(new RegExp("^"+(before-1)+" / "))).toBeVisible();
  await tab(page,"Interactions").click();await action(page,"Open manual bypass");await saved(page);await action(page,"Restore flow");await saved(page);await current(page,"Water flow","restored");
  await tab(page,"Disclosure preview").click();const view=page.getByLabel("Local disclosure preview",{exact:true});await expect(view.getByText("Rising tide: 1 / 6",{exact:true})).toBeVisible();await expect(view.getByText(publicHandout,{exact:true})).toHaveCount(0);
  await tab(page,"Public notices · Handouts").click();await field(page,"Public handout").selectOption("evacuation");await expect(field(page,"Public handout").locator("option").filter({hasText:hiddenHandout})).toHaveCount(0);await btn(page,"notice-image · Not selected").click();await btn(page,"Publish handout").click();await dialog(page,"Publish handout");await saved(page);
  await tab(page,"Disclosure preview").click();await expect(view.getByText(publicHandout,{exact:true})).toBeVisible();for(const marker of forbidden)await expect(view.getByText(marker,{exact:false})).toHaveCount(0);await capture(page,info,"disclosure");
  await tab(page,"Public notices · Handouts").click();await field(page,"Public handout").selectOption("evacuation");await btn(page,"Revoke handout").click();await dialog(page,"Revoke handout");await saved(page);
  await tab(page,"Rising tide · Clock / counter").click();await btn(page,"Revoke clock").click();await saved(page);
  const backup=await download(page,()=>btn(page,"Export tools backup").click());const parsed=JSON.parse(backup.toString("utf8"));assert.equal(parsed.state.values.flow,"restored");assert.equal(parsed.state.scope.id,key.id);assert.deepEqual(parsed.state.publishedHandouts,[]);assert.ok(parsed.state.tools.find(t=>t.id==="log").entries.some(e=>e.text===secret));
  await btn(page,"Archive tools session").click();await dialog(page,"Archive session");await expect(page.getByRole("dialog")).toHaveCount(0);await expect(btn(page,"Reopen tools session")).toBeEnabled();await btn(page,"Reopen tools session").click();await dialog(page,"Reopen session");
  await expect(page.getByRole("dialog")).toHaveCount(0);await expect(page.getByText("Session state saved.",{exact:true})).toBeVisible();await expect(btn(page,"Archive tools session")).toBeEnabled();const restoreInput=page.getByLabel("Restore tools backup",{exact:true});await expect(restoreInput).toBeEnabled();
  // Change persisted state before restore so a no-op cannot satisfy the oracle.
  await tab(page,"Rising tide · Clock / counter").click();await btn(page,"Advance clock").click();await saved(page);await expect(page.getByRole("img",{name:"2 of 6 segments filled",exact:true})).toBeVisible();await expect(restoreInput).toBeEnabled();
  await restoreInput.setInputFiles({name:"qa-backup.json",mimeType:"application/json",buffer:backup});await dialog(page,"Restore session");await expect(page.getByRole("dialog")).toHaveCount(0);await expect(page.getByText("Session state saved.",{exact:true})).toBeVisible();await expect(page.getByRole("img",{name:"1 of 6 segments filled",exact:true})).toBeVisible();
  await page.reload();await openTools(page);await current(page,"Water flow","restored");await tab(page,"Rising tide · Clock / counter").click();await expect(page.getByRole("img",{name:"1 of 6 segments filled",exact:true})).toBeVisible();
  await tab(page,"Station log · Journal").click();await expect(page.getByText(secret,{exact:true})).toBeVisible();await tab(page,"Disclosure preview").click();await expect(view.getByText("Nothing published.",{exact:true})).toBeVisible();
  await page.goto(root+"/reader/repair/resolution");await expect(page.getByRole("heading",{name:"L'acqua ritorna",exact:true})).toBeVisible();assert.deepEqual(errors,[]);
 });
}

test("F actual 50 local utility commands to confirmed painted state, persisted timer and reload",async({page,browser},info)=>{
 await page.setViewportSize({width:1440,height:900});await importFreshAdventure(page,raw,"qa-f.scadventure",title);await page.goto(root+"/reader/arrival/pump");await openTools(page);
 await tab(page,"Rising tide · Clock / counter").click();const samples=[];
 for(let i=0;i<50;i++){
  const label=i%2?"Reduce clock":"Advance clock",target=i%2?"0 of 6 segments filled":"1 of 6 segments filled";
  await page.evaluate(({label,target})=>{
   window.__qaFMeasure=new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>{document.removeEventListener("click",handler,true);reject(Error("No confirmed clock transition"));},12000);
    function handler(e){const b=e.target instanceof Element?e.target.closest("button"):null;if(!b||b.textContent.trim()!==label)return;document.removeEventListener("click",handler,true);const start=performance.now();
     const tick=()=>{if(document.querySelector('.sc-f-clock')?.getAttribute("aria-label")===target){clearTimeout(timeout);requestAnimationFrame(()=>resolve(performance.now()-start));}else requestAnimationFrame(tick);};requestAnimationFrame(tick);
    }document.addEventListener("click",handler,true);
   });
  },{label,target});
  await btn(page,label).click();samples.push(await page.evaluate(()=>window.__qaFMeasure));await expect(page.getByRole("img",{name:target,exact:true})).toBeVisible();
 }
 const phases=await page.evaluate(()=>Object.fromEntries([...new Set(performance.getEntriesByType("measure").filter(e=>e.name.startsWith("sc-ui:")).map(e=>e.name))].map(name=>{const values=performance.getEntriesByName(name,"measure").map(e=>e.duration).sort((a,b)=>a-b);return [name,{n:values.length,p50:values[Math.ceil(values.length*.5)-1],p95:values[Math.ceil(values.length*.95)-1],samples:values}]})));
 const p95=x=>[...x].sort((a,b)=>a-b)[Math.ceil(x.length*.95)-1];
 await tab(page,"Air reserve · Timer").click();await btn(page,"Start timer").click();await saved(page);const started=Date.now();const backup=JSON.parse((await download(page,()=>btn(page,"Export tools backup").click())).toString("utf8"));const timer=backup.state.tools.find(t=>t.id==="breath");assert.ok(timer.deadline>=started);
 await page.reload();await openTools(page);await tab(page,"Air reserve · Timer").click();await expect(page.getByText("Running",{exact:true})).toBeVisible();const recovered=JSON.parse((await download(page,()=>btn(page,"Export tools backup").click())).toString("utf8"));assert.equal(recovered.state.tools.find(t=>t.id==="breath").deadline,timer.deadline);
 assert.equal(recovered.state.values.pressure,0);assert.equal(recovered.state.values.flow,"blocked");
 const metrics={candidate:process.env.QA_CANDIDATE_SHA,browser:info.project.name,browserVersion:browser.version(),viewport:[1440,900],samples,p95:p95(samples),phases,method:"Browser real click capture to confirmed persisted clock SVG state and next frame; no Playwright call overhead; timer exact persisted deadline after reload."};
 console.log("QA_F_LOCAL_PERF "+JSON.stringify(metrics));await info.attach("safe-f-local-perf.json",{body:JSON.stringify(metrics),contentType:"application/json"});expect(metrics.p95).toBeLessThanOrEqual(100);
});


// Focused local roster regression: strict key, exact revision and scope, actual UI/IDB, no fixture-injected state.
test("G1 local Party reads canonical persisted HP only from matching character sessions",async({page})=>{
 await page.setViewportSize({width:1280,height:900});await importFreshAdventure(page,raw,"qa-f.scadventure",title);
 const first={...nativeCharacter("caster"),id:"qa-g1-party",revision:"r1",name:"QA matching actor"},second={...nativeCharacter("martial"),id:"qa-g1-party",revision:"r2",name:"QA unrelated revision"};
 async function make(actor,sessionId,changeHP){
  await page.goto("./?storage=browser-diagnostic#/characters");
  const input=page.getByLabel("Character JSON",{exact:true});const openImport=btn(page,"Import character");await expect(openImport).toBeEnabled();await openImport.click();await expect(openImport).toHaveAttribute("aria-expanded","true");
  await expect(input).toBeEnabled();await input.setInputFiles({name:actor.revision+".json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(actor))});
  await expect(page.getByText(actor.name,{exact:true}).first()).toBeVisible({timeout:30000});await btn(page,"Open character sheet").click();
  await page.getByLabel("Session ID",{exact:true}).fill(sessionId);await btn(page,"Open session copy").click();
  const hp=page.getByRole("textbox",{name:"HP",exact:true});await expect(hp).toHaveValue("23");if(changeHP){await btn(page,"Decrease HP").click();await expect(hp).toHaveValue("22");await page.reload();await expect(hp).toHaveValue("22");}
 }
 await make(first,"local",true);await make(second,"qa-other-scope",false);
 await page.goto(root+"/reader/arrival/pump");await openTools(page);await tab(page,"Crew · Party overview").click();
 const party=page.getByRole("region",{name:"Party overview"});await expect(party.getByText("QA matching actor",{exact:true})).toBeVisible();await expect(party.getByText(/^22 \/ /)).toBeVisible();await expect(party.getByText("QA unrelated revision",{exact:true})).toHaveCount(0);await expect(party.getByRole("alert")).toHaveCount(0);
 await btn(party,"Refresh party").click();await expect(party.getByText("QA matching actor",{exact:true})).toBeVisible();await expect(party.getByText("QA unrelated revision",{exact:true})).toHaveCount(0);
 await btn(party,"Open sheet").click();await expect(page).toHaveURL(/\/qa-g1-party\/r1\/local$/);await expect(page.getByRole("textbox",{name:"HP",exact:true})).toHaveValue("22");
});


test("G1 practical two-floor adventure from native import to Reader, floor projection, character and manual signal",async({page},info)=>{
 await page.setViewportSize({width:1280,height:900});const bytes=towerBytes(),route="./?storage=browser-diagnostic#/adventures/"+towerKey.id+"/r1",errors=[];page.on("pageerror",()=>errors.push("uncaught"));
 await page.addInitScript(()=>{const Native=window.BroadcastChannel;window.__qaTowerWire=[];window.BroadcastChannel=class extends Native{postMessage(data){if(this.name.startsWith("session-companion:projection:v1:")&&data?.kind==="snapshot")window.__qaTowerWire.push(structuredClone(data.dto));return super.postMessage(data);}};});
 const lastPublic=()=>page.evaluate(()=>window.__qaTowerWire.filter(x=>x&&!x.blackout).at(-1));
 const clean=x=>{const json=JSON.stringify(x);for(const marker of towerMarkers)assert.ok(!json.includes(marker),"Tower private marker leaked");};
 await importFreshAdventure(page,bytes,"qa-tower.scadventure",towerTitle);
 assert.deepEqual(await download(page,()=>btn(page,"Export adventure").click()),Buffer.from(bytes));
 // Reader navigation from real native library, then linked map; no direct state injection.
 await btn(page,"Open reader").click();await expect(page.getByRole("heading",{name:"La campana muta",exact:true})).toBeVisible();
 await page.getByRole("link",{name:"sala pompe",exact:true}).click();await expect(page.getByRole("img",{name:"Map plan",exact:true})).toBeVisible();
 const floor=page.getByRole("combobox",{name:/^Floor/}),regions=page.getByRole("region",{name:"Reveal regions"});
 await expect(floor).toHaveValue("ground");await btn(regions,"Reveal region").click();await expect(btn(regions,"Hide region")).toBeEnabled();
 const opening=page.waitForEvent("popup");await btn(page,"Open projection").click();const popup=await opening;
 try{
  await expect(popup.getByText("Projection blacked out",{exact:true})).toBeAttached();await expect(popup.getByRole("img",{name:"Projected map"})).toHaveCount(0);
  await btn(page,"Send to projection").click();await btn(page,"Show projection").click();const projected=popup.getByRole("img",{name:"Projected map",exact:true});await expect(projected).toBeVisible();
  const lower=await lastPublic();assert.ok(lower);assert.ok(!lower.shapes.some(x=>x.kind==="stairs"||x.kind==="door"));clean(lower);
  const oldView=await projected.getAttribute("viewBox");await floor.selectOption("loft");await expect(floor).toHaveValue("loft");await expect(projected).toHaveAttribute("viewBox",oldView);
  await regions.getByRole("button",{name:/^Sala segnali/}).click();await btn(regions,"Reveal region").click();await expect(btn(regions,"Hide region")).toBeEnabled();await expect(projected).toHaveAttribute("viewBox",oldView);
  await btn(page,"Send to projection").click();await expect(projected).not.toHaveAttribute("viewBox",oldView);await expect.poll(async()=> (await lastPublic())?.shapes.some(x=>x.kind==="room"&&x.shape.holes.length===1)).toBe(true);
  const upper=await lastPublic();assert.ok(upper.shapes.some(x=>x.kind==="vertical-opening"));assert.ok(upper.shapes.some(x=>x.kind==="wall"&&x.shape.outer.length===3));clean(upper);clean(await popup.locator("body").innerHTML());
  await capture(popup,info,"tower-upper-projection");await btn(regions,"Hide region").click();await expect(projected).toHaveCount(0);
 }finally{await popup.close();}
 // Real character import and durable local session, then exact roster.
 await page.goto("./?storage=browser-diagnostic#/characters");await btn(page,"Import character").click();const input=page.getByLabel("Character JSON",{exact:true});await expect(input).toBeEnabled();const actor=nativeCharacter("caster");await input.setInputFiles({name:"qa-tower-caster.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(actor))});await expect(page.getByText("Character imported.",{exact:true})).toBeVisible();await btn(page,"Open character sheet").click();
 await page.getByLabel("Session ID",{exact:true}).fill("local");await btn(page,"Open session copy").click();const hp=page.getByRole("textbox",{name:"HP",exact:true});await expect(hp).toHaveValue("23");await btn(page,"Decrease HP").click();await expect(hp).toHaveValue("22");
 await page.goto(route+"/reader/repair/loft");await expect(page.getByRole("heading",{name:"Torre di servizio",exact:true})).toBeVisible();await openTools(page);
 await action(page,"Signal the village");await current(page,"Village signal sent",false);await btn(page,"Show all interactions").click();
 for(const label of ["Prime pump","Prime pump","Unlock service gate","Open manual bypass","Restore flow","Signal the village"]){await action(page,label);await saved(page);}
 await current(page,"Village signal sent",true);await tab(page,"Crew · Party overview").click();const party=page.getByRole("region",{name:"Party overview"});await expect(party.getByText(actor.name,{exact:true})).toBeVisible();await expect(party.getByText(/^22 \/ /)).toBeVisible();
 await tab(page,"Disclosure preview").click();const preview=page.getByLabel("Local disclosure preview",{exact:true});await expect(preview.getByText("Nothing published.",{exact:true})).toBeVisible();
 await tab(page,"Public notices · Handouts").click();await field(page,"Public handout").selectOption("evacuation");await btn(page,"Publish handout").click();await dialog(page,"Publish handout");await saved(page);await tab(page,"Disclosure preview").click();await expect(preview.getByText(publicHandout,{exact:true})).toBeVisible();clean(await preview.innerText());
 await page.reload();await openTools(page);await current(page,"Village signal sent",true);await tab(page,"Disclosure preview").click();await expect(preview.getByText(publicHandout,{exact:true})).toBeVisible();clean(await preview.innerText());await capture(page,info,"tower-session-complete");
 await page.getByRole("link",{name:"sala segnali",exact:true}).click();await expect(floor).toHaveValue("loft");await regions.getByRole("button",{name:/^Sala segnali/}).click();await expect(btn(regions,"Reveal region")).toBeEnabled();assert.deepEqual(errors,[]);
});
