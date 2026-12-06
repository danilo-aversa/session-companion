import {test,expect} from "@playwright/test";
import assert from "node:assert/strict";
import {readFile,mkdir,writeFile,realpath} from "node:fs/promises";
import {join,resolve,relative,isAbsolute,extname} from "node:path";
import {createServer} from "node:http";
import {once} from "node:events";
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
  await page.goto("./?storage=browser-diagnostic#/studio");await expect(page.getByRole("heading",{name:"Adventure Studio",exact:true,level:1})).toBeVisible();
  await btn(page,"Authoring kit").click();const kit=await download(page,()=>btn(page,"Download authoring kit").click());assert.equal(kit.subarray(0,4).toString("hex"),"504b0304");
  assert.deepEqual(kit,await readFile("dist/authoring-kit.zip"));
  await btn(page,"Fork revision").click();await page.getByLabel("Target revision",{exact:true}).fill("r2");
  await page.getByLabel("Import draft from native package",{exact:true}).setInputFiles({name:"qa-original.scadventure",mimeType:"application/zip",buffer:raw});
  await expect(page.getByRole("heading",{name:title,level:1,exact:true})).toBeVisible();const draftUrl=page.url();
  await btn(page,"Set manifest to target revision").click();
  await page.getByLabel("Adventure brief",{exact:true}).fill(JSON.stringify(brief));await page.getByLabel("Scene and spatial plan",{exact:true}).fill(brief.topology);
  await fileButton(page,"chapters/repair.md").click();const text=page.getByRole("textbox",{name:"Source text",exact:true});const original=await text.inputValue();
  await text.fill("# Invalid heading");await save(page);await page.reload();await expect(page.getByRole("heading",{name:title,level:1,exact:true})).toBeVisible();
  await fileButton(page,"chapters/repair.md").click();await expect(text).toHaveValue("# Invalid heading");
  await mode(page,"Validate / review").click();await btn(page,"Validate draft").click();await expect(btn(page,"Open diagnostic source")).toBeVisible();
  await expect(btn(page,"Approve and export")).toBeDisabled();await expect(page.getByRole("heading",{name:"Current validated preview"})).toHaveCount(0);
  await btn(page,"Open diagnostic source").click();await expect(text).toBeVisible();await text.fill(original);await save(page);
  await mode(page,"Map").click();await page.getByRole("combobox",{name:"Map object",exact:true}).selectOption("element:bench");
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
  await expect(page.getByText("Geometry unchanged",{exact:true})).toBeVisible();await expect(btn(page,"Approve and export")).toBeDisabled();await page.getByRole("combobox",{name:"Inspect changed file",exact:true}).selectOption(chapter);
  await expect(page.getByText("Un esito incerto costa sette minuti",{exact:false}).first()).toBeVisible();await capture(page,info,"patch-review");
  await btn(page,"Apply reviewed patch").click();await confirmed(page,"Apply patch");await expect(page.getByText("Reviewed patch applied to draft. Validate again before approval.",{exact:true})).toBeVisible();
  await expect(btn(page,"Approve and export")).toBeDisabled();await review(page);
  const updated=await download(page,async()=>{await btn(page,"Approve and export").click();await confirmed(page,"Approve and export");});const next=await validatePackageArchive(updated);
  assert.equal(next.adventure.manifest.revision,"r3");assert.notEqual(next.digest,prior.digest);assert.deepEqual(next.adventure.maps,prior.adventure.maps);
  assert.deepEqual(Object.keys(hashes(prior.files)).filter(p=>hash(prior.files.get(p))!==hash(next.files.get(p))).sort(),[chapter,manifest].sort());
  await btn(page,"Import approved revision into Library").click();await confirmed(page,"Import revision");await expect(page.getByText("New approved revision imported into Library.",{exact:true})).toBeVisible();
  await page.goto("./?storage=browser-diagnostic#/adventures/"+identity.id+"/r3/reader");await expect(page.getByRole("heading",{name:title,exact:true,level:1})).toBeVisible();
  await page.goto("./?storage=browser-diagnostic#/adventures/"+identity.id+"/r3/map/tideworks");await expect(page.getByRole("img",{name:"Map plan"})).toBeVisible();
  await page.goto(draftUrl);await expect(page.getByRole("heading",{name:title,exact:true,level:1})).toBeVisible();assert.deepEqual(errors,[]);
 });
}

test("E production Studio survives actual stopped origin, offline edit and restart",async({page,browser},info)=>{
 const root=await realpath("dist"),prefix="/session-companion/",types={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".json":"application/json"};
 const server=createServer(async(req,res)=>{try{
  const path=new URL(req.url,"http://127.0.0.1").pathname;if(!path.startsWith(prefix))throw Error("outside");
  const file=await realpath(resolve(root,decodeURIComponent(path.slice(prefix.length))||"index.html")),rel=relative(root,file);if(rel.startsWith("..")||isAbsolute(rel))throw Error("outside");
  res.writeHead(200,{"content-type":types[extname(file)]??"application/octet-stream","cache-control":"no-store"});res.end(await readFile(file));
 }catch{res.writeHead(404);res.end();}});
 server.listen(0,"127.0.0.1");await once(server,"listening");const port=server.address().port,url="http://127.0.0.1:"+port+prefix;
 const stop=async()=>{if(server.listening){server.closeAllConnections();await new Promise(r=>server.close(r));}};
 try{
  await page.goto(url+"?storage=browser-diagnostic#/studio");await page.getByRole("navigation",{name:"Studio library sections"}).getByRole("button",{name:"New draft",exact:true}).click();
  await page.getByRole("combobox",{name:"Draft template",exact:true}).selectOption("mapped");await page.getByLabel("Draft title",{exact:true}).fill("QA offline mapped");await btn(page,"Create draft").click();
  await expect(page.getByRole("heading",{name:"QA offline mapped",exact:true,level:1})).toBeVisible();
  await page.evaluate(async()=>{await navigator.serviceWorker.ready;});await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller))).toBe(true);
  await stop();const fresh=await browser.newContext();try{const p=await fresh.newPage();await expect(p.goto(url,{timeout:10000})).rejects.toThrow();}finally{await fresh.close();}
  const response=await page.reload();expect(response?.fromServiceWorker()).toBe(true);
  await fileButton(page,"chapters/start.md").click();const field=page.getByRole("textbox",{name:"Source text",exact:true});
  await field.fill("# Start {#start}\n\nQA offline text");await save(page);await page.reload();await fileButton(page,"chapters/start.md").click();await expect(field).toHaveValue("# Start {#start}\n\nQA offline text");
  await review(page);await btn(page,"Map preview").click();await expect(page.getByRole("img",{name:"Map plan"})).toBeVisible();
  server.listen(port,"127.0.0.1");await once(server,"listening");await page.reload();await fileButton(page,"chapters/start.md").click();await expect(field).toHaveValue("# Start {#start}\n\nQA offline text");
  await capture(page,info,"offline-recovered");
 }finally{await page.close();await stop();}
});

test("E production UI response and preview budgets, 50 real text/property edits",async({page,browser},info)=>{
 await page.setViewportSize({width:1440,height:900});await page.goto("./?storage=browser-diagnostic#/studio");
 await btn(page,"Fork revision").click();await page.getByLabel("Target revision",{exact:true}).fill("r2");
 await page.getByLabel("Import draft from native package",{exact:true}).setInputFiles({name:"qa-large.scadventure",mimeType:"application/zip",buffer:archive(sourceEntries("r1",5*1024*1024))});
 await expect(page.getByRole("heading",{name:title,level:1,exact:true})).toBeVisible();
 await btn(page,"Set manifest to target revision").click();
 const text=[],property=[],reader=[],map=[],persistence=[];
 // Capture the real input event, then wait for the UI's visible unsaved-state marker and next animation frame.
 async function arm(label){
  await page.evaluate(label=>{
   window.__qaEInput=new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>{document.removeEventListener("input",handler,true);reject(Error("No matching real input event"));},12000);
    const handler=e=>{
     const target=e.target;if(!(target instanceof HTMLInputElement||target instanceof HTMLTextAreaElement))return;
     const field=target.closest("label");const name=field?.querySelector(".sc-label")?.textContent??target.getAttribute("aria-label")??"";
     if(name!==label)return;
     document.removeEventListener("input",handler,true);clearTimeout(timeout);const start=performance.now();
     const tick=()=>{if(document.querySelector(".sc-e-heading")?.textContent.includes("Unsaved changes"))requestAnimationFrame(()=>resolve(performance.now()-start));else if(performance.now()-start>10000)reject(Error("No visible edit state"));else requestAnimationFrame(tick);};requestAnimationFrame(tick);
    };document.addEventListener("input",handler,true);
   });window.__qaEInput.catch(()=>{});
  },label);
 }
 await fileButton(page,"chapters/repair.md").click();const field=page.getByRole("textbox",{name:"Source text",exact:true}),source=await field.inputValue();
 for(let i=0;i<50;i++){await arm("Source text");await field.fill(source+"\nQA timing "+i);text.push(await page.evaluate(()=>window.__qaEInput));}
 let started=performance.now();await save(page);persistence.push(performance.now()-started);
 await mode(page,"Map").click();await page.getByRole("combobox",{name:"Map object",exact:true}).selectOption("element:bench");
 for(let i=0;i<50;i++){await arm("Object label");await page.getByLabel("Object label",{exact:true}).fill("Banco "+i);property.push(await page.evaluate(()=>window.__qaEInput));}
 started=performance.now();await save(page);persistence.push(performance.now()-started);
 // Five actual changes followed by explicit validation: measure preview rendering separately from validation.
 for(let i=0;i<5;i++){
  await mode(page,"Map").click();await page.getByRole("combobox",{name:"Map object",exact:true}).selectOption("element:bench");await page.getByLabel("Object label",{exact:true}).fill("Banco preview "+i);await save(page);await review(page);
  await btn(page,"Map preview").click();await expect(page.getByRole("img",{name:"Map plan"})).toBeVisible();
  for(const [label,selector,samples] of [["Reader preview",".sc-e-reader-preview .sc-a-document",reader],["Map preview",'.sc-e-map-preview [aria-label="Map plan"]',map]]){
   await page.evaluate(({label,selector})=>{
    window.__qaEPreview=new Promise((resolve,reject)=>{
     const timeout=setTimeout(()=>{document.removeEventListener("click",handler,true);reject(Error("No matching real preview click"));},12000);
     function handler(e){const b=e.target instanceof Element?e.target.closest("button"):null;if(!b||b.textContent.trim()!==label)return;document.removeEventListener("click",handler,true);clearTimeout(timeout);const t=performance.now();
      const tick=()=>{if(document.querySelector(selector))requestAnimationFrame(()=>resolve(performance.now()-t));else if(performance.now()-t>10000)reject(Error("Preview missing"));else requestAnimationFrame(tick);};requestAnimationFrame(tick);
     }document.addEventListener("click",handler,true);
    });window.__qaEPreview.catch(()=>{});
   },{label,selector});
   await btn(page,label).click();samples.push(await page.evaluate(()=>window.__qaEPreview));
  }
 }
 const median=x=>[...x].sort((a,b)=>a-b)[Math.floor(x.length/2)],p95=x=>[...x].sort((a,b)=>a-b)[Math.ceil(x.length*.95)-1];
 const metrics={candidate:process.env.QA_CANDIDATE_SHA,browser:info.project.name,browserVersion:browser.version(),viewport:[1440,900],text,property,reader,map,persistence,p95Text:p95(text),p95Property:p95(property),medianReader:median(reader),medianMap:median(map),method:"Actual input-to-visible edit marker and next frame; preview toggle click-to-rendered component and next frame after explicit validation; persistence includes browser automation overhead and reported separately."};
 console.log("QA_E_UI_PERF "+JSON.stringify(metrics));await info.attach("safe-e-ui-perf.json",{body:JSON.stringify(metrics),contentType:"application/json"});
 expect(metrics.p95Text).toBeLessThanOrEqual(100);expect(metrics.p95Property).toBeLessThanOrEqual(100);expect(metrics.medianReader).toBeLessThanOrEqual(1000);expect(metrics.medianMap).toBeLessThanOrEqual(1000);
});
