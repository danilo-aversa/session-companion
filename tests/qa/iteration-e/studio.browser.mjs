import {test,expect} from "@playwright/test";
import assert from "node:assert/strict";
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {validatePackageArchive} from "../../../src/domain/adventure/package.ts";
import {archive,sourceEntries,hash,hashes,brief,identity} from "./original-adventure.mjs";
const raw=archive(sourceEntries()),title="La campana di salamoia";
const btn=(page,name)=>page.getByRole("button",{name,exact:true});
const mode=(page,name)=>btn(page.getByRole("navigation",{name:"Draft work modes"}),name);
const fileButton=(page,path)=>page.getByRole("navigation",{name:"Draft source files"}).getByRole("button",{name:path,exact:true});
const confirmed=(page,name)=>btn(page.getByRole("dialog"),name).click();
const save=async page=>{await btn(page,"Save changes").click();await expect(page.getByText("Draft saved.",{exact:true})).toBeVisible();};
const review=async page=>{await mode(page,"Validate / review").click();await btn(page,"Validate draft").click();await expect(page.getByText("Exact saved snapshot validated.",{exact:true})).toBeVisible();};
async function download(page,action){const pending=page.waitForEvent("download");await action();const d=await pending;return readFile(await d.path());}
async function capture(page,info,name){
 const size=await page.evaluate(()=>({w:document.documentElement.clientWidth,s:document.documentElement.scrollWidth}));
 assert.ok(size.s<=size.w+2,"Horizontal page overflow");
 const dir=join("test-results","qa-e-safe",info.project.name,info.title.replace(/[^A-Za-z0-9_-]+/g,"-"));await mkdir(dir,{recursive:true});
 await writeFile(join(dir,name+".png"),await page.screenshot({animations:"disabled",fullPage:false}));
}
for(const profile of [{name:"desktop",width:1440,height:900},{name:"tablet",width:820,height:1180},{name:"phone",width:390,height:844}]){
 test("E original mapped adventure production workflow "+profile.name,async({page},info)=>{
  await page.setViewportSize({width:profile.width,height:profile.height});await page.emulateMedia({reducedMotion:"reduce"});
  const errors=[];page.on("pageerror",()=>errors.push("uncaught"));
  await page.goto("./#/studio");await expect(page.getByRole("heading",{name:"Adventure Studio",exact:true,level:1})).toBeVisible();
  await btn(page,"Authoring kit").click();const kit=await download(page,()=>btn(page,"Download authoring kit").click());assert.equal(kit.subarray(0,4).toString("hex"),"504b0304");
  assert.deepEqual(kit,await readFile("dist/authoring-kit.zip"));
  await btn(page,"Fork revision").click();await page.getByLabel("Target revision",{exact:true}).fill("r2");
  await page.getByLabel("Import draft from native package",{exact:true}).setInputFiles({name:"qa-original.scadventure",mimeType:"application/zip",buffer:raw});
  await expect(page.getByRole("heading",{name:title,level:1,exact:true})).toBeVisible();const draftUrl=page.url();
  await page.getByLabel("Adventure brief",{exact:true}).fill(JSON.stringify(brief));await page.getByLabel("Scene and spatial plan",{exact:true}).fill(brief.topology);
  await fileButton(page,"chapters/repair.md").click();const text=page.getByLabel("Source text",{exact:true});const original=await text.inputValue();
  await text.fill("# Invalid heading");await save(page);await page.reload();await expect(page.getByRole("heading",{name:title,level:1,exact:true})).toBeVisible();
  await fileButton(page,"chapters/repair.md").click();await expect(text).toHaveValue("# Invalid heading");
  await mode(page,"Validate / review").click();await btn(page,"Validate draft").click();await expect(btn(page,"Open diagnostic source")).toBeVisible();
  await expect(btn(page,"Approve and export")).toBeDisabled();await expect(page.getByRole("heading",{name:"Current validated preview"})).toHaveCount(0);
  await btn(page,"Open diagnostic source").click();await expect(text).toBeVisible();await text.fill(original);await save(page);
  await mode(page,"Map").click();await page.getByLabel("Map object",{exact:true}).selectOption("element:bench");
  await page.getByLabel("Object label",{exact:true}).fill("Banco strumenti revisionato");await save(page);
  await review(page);await expect(page.getByLabel("Draft Reader preview",{exact:true})).toBeVisible();
  await expect(page.getByText("Il sale incrosta i parapetti.",{exact:false}).first()).toBeVisible();await capture(page,info,"reader");
  await btn(page,"Map preview").click();await expect(page.getByRole("img",{name:"Map plan"})).toBeVisible();await capture(page,info,"map");
  const validation=page.getByRole("region",{name:"Validation",exact:true});const draftDigest=await validation.locator(".sc-e-digest").textContent();assert.match(draftDigest??"",/^[a-f0-9]{64}$/);
  // First explicit approval provides the actual pre-patch bytes for independent hash comparisons.
  const exported=await download(page,async()=>{await btn(page,"Approve and export").click();await confirmed(page,"Approve and export");});
  const prior=await validatePackageArchive(exported);assert.equal(prior.adventure.manifest.revision,"r2");
  assert.ok(prior.adventure.maps[0].floors[0].elements.some(e=>e.id==="bench"&&e.label==="Banco strumenti revisionato"));
  const old=await validatePackageArchive(raw);for(const [path,data] of old.files)if(!["manifest.json","maps/tideworks.json"].includes(path))assert.equal(hash(prior.files.get(path)),hash(data));
  await btn(page,"Import approved revision into Library").click();await confirmed(page,"Import revision");await expect(page.getByText("New approved revision imported into Library.",{exact:true})).toBeVisible();
  const chapter="chapters/repair.md",manifest="manifest.json",m=JSON.parse(Buffer.from(prior.files.get(manifest)).toString("utf8"));m.revision="r3";
  const ops=[{path:manifest,data:JSON.stringify(m,null,2)+"\n"},{path:chapter,data:Buffer.from(prior.files.get(chapter)).toString("utf8").replace("Un esito incerto costa tempo","Un esito incerto costa sette minuti")}].map(x=>({op:"replace",path:x.path,expectedSha256:hash(prior.files.get(x.path)),payload:{encoding:"utf8",data:x.data}}));
  const patch={schemaVersion:1,adventureId:identity.id,baseRevision:"r1",baseDigest:hash(raw),expectedDraftDigest:draftDigest,targetRevision:"r3",operations:ops};
  await page.getByLabel("Review revision patch JSON",{exact:true}).setInputFiles({name:"revision.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(patch))});
  await expect(page.getByText("Dry run validated · target r3",{exact:true})).toBeVisible();await expect(page.getByText("2 changed files",{exact:true})).toBeVisible();
  await expect(page.getByText("Geometry unchanged",{exact:true})).toBeVisible();await expect(btn(page,"Approve and export")).toBeDisabled();await page.getByLabel("Inspect changed file",{exact:true}).selectOption(chapter);
  await expect(page.getByText("Un esito incerto costa sette minuti",{exact:false}).first()).toBeVisible();await capture(page,info,"patch-review");
  await btn(page,"Apply reviewed patch").click();await confirmed(page,"Apply patch");await expect(page.getByText("Reviewed patch applied to draft. Validate again before approval.",{exact:true})).toBeVisible();
  await expect(btn(page,"Approve and export")).toBeDisabled();await review(page);
  const updated=await download(page,async()=>{await btn(page,"Approve and export").click();await confirmed(page,"Approve and export");});const next=await validatePackageArchive(updated);
  assert.equal(next.adventure.manifest.revision,"r3");assert.notEqual(next.digest,prior.digest);assert.deepEqual(next.adventure.maps,prior.adventure.maps);
  assert.deepEqual(Object.keys(hashes(prior.files)).filter(p=>hash(prior.files.get(p))!==hash(next.files.get(p))).sort(),[chapter,manifest].sort());
  await btn(page,"Import approved revision into Library").click();await confirmed(page,"Import revision");await expect(page.getByText("New approved revision imported into Library.",{exact:true})).toBeVisible();
  await page.goto("./#/adventures/"+identity.id+"/r3/reader");await expect(page.getByRole("heading",{name:title,exact:true,level:1})).toBeVisible();
  await page.goto("./#/adventures/"+identity.id+"/r3/map/tideworks");await expect(page.getByRole("img",{name:"Map plan"})).toBeVisible();
  await page.goto(draftUrl);await expect(page.getByRole("heading",{name:title,exact:true,level:1})).toBeVisible();assert.deepEqual(errors,[]);
 });
}
