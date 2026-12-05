import {test,expect} from "@playwright/test";
import {readFile,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {mappedPackage,key} from "./package-fixtures.mjs";
import {privacyMarkers} from "./geometry-fixtures.mjs";
const btn=(p,name)=>p.getByRole("button",{name,exact:true});
const plan=p=>p.getByRole("img",{name:"Map plan",exact:true});
const projected=p=>p.getByRole("img",{name:"Projected map",exact:true});
const nativeInput=p=>p.getByLabel("Adventure package (.scadventure)",{exact:true});
const mapURL="./?storage=browser-diagnostic#/adventures/"+key.id+"/"+key.revision+"/map/observatory/lower/hall";
const dimensions=[["desktop",1440,900],["tablet",820,1180],["phone",390,844]];
const raw=mappedPackage();
async function capture(page,info,states,name){
 await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
 const viewport=await page.evaluate(()=>({w:innerWidth,h:innerHeight,scrollWidth:document.documentElement.scrollWidth}));
 expect(viewport.scrollWidth).toBeLessThanOrEqual(viewport.w+1);
 const path=info.outputPath(name+".png");await page.screenshot({path,fullPage:true,animations:"disabled",scale:"css"});
 const png=await readFile(path);states.push({name,viewport,pngSha256:createHash("sha256").update(png).digest("hex"),pngWidth:png.readUInt32BE(16),pngHeight:png.readUInt32BE(20)});
 await info.attach(name+".png",{path,contentType:"image/png"});
}
for(const [viewport,width,height] of dimensions)test("B production "+viewport+" map controls, actual popup and privacy",async({page},info)=>{
 const states=[],errors=[],external=[];const origin=new URL(info.project.use.baseURL).origin;
 page.on("pageerror",e=>errors.push(String(e)));page.on("request",r=>{const u=new URL(r.url());if(/^https?:$/.test(u.protocol)&&u.origin!==origin)external.push(r.url());});
 await page.addInitScript(()=>{
  const Native=window.BroadcastChannel;window.__qaProjectionWire=[];
  window.BroadcastChannel=class extends Native{
   postMessage(data){if(this.name.startsWith("session-companion:projection:v1:")&&data?.kind==="snapshot")window.__qaProjectionWire.push(structuredClone(data));return super.postMessage(data);}
  };
 });
 let popup;
 try{
  await page.setViewportSize({width,height});await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto("./?storage=browser-diagnostic#/adventures");await expect(nativeInput(page)).toBeEnabled();
  await nativeInput(page).setInputFiles({name:"qa-observatory.scadventure",mimeType:"application/zip",buffer:raw});
  await btn(page,"Open reader").click();await page.getByRole("link",{name:"Explore the observatory",exact:true}).click();
  await expect(plan(page)).toBeVisible();await expect(page.getByRole("combobox",{name:/^Floor/})).toHaveValue("lower");
  const controls=page.getByRole("group",{name:"Map view controls"});
  const before=await plan(page).getAttribute("viewBox");
  await btn(controls,"Zoom in").click();await expect(plan(page)).not.toHaveAttribute("viewBox",before);
  await btn(controls,"Fit floor").click();await expect(plan(page)).toHaveAttribute("viewBox",before);
  await page.getByRole("region",{name:"Interactive map",exact:true}).focus();await page.keyboard.press("ArrowRight");
  await btn(controls,"Fit floor").click();
  const grid=btn(controls,"Toggle grid"),pressed=await grid.getAttribute("aria-pressed");await grid.click();await expect(grid).not.toHaveAttribute("aria-pressed",pressed);
  await page.getByRole("combobox",{name:/^Map theme/}).selectOption("obsidian");await capture(page,info,states,"map-obsidian");
  await page.getByRole("combobox",{name:/^Map theme/}).selectOption("blueprint");
  await capture(page,info,states,"map-initial");
  const reveal=page.getByRole("region",{name:"Reveal regions"});
  await reveal.getByRole("button",{name:/^Public Hall/}).click();await btn(reveal,"Reveal region").click();await expect(btn(reveal,"Hide region")).toBeEnabled();
  await capture(page,info,states,"map-revealed");
  const event=page.waitForEvent("popup");await btn(page,"Open projection").click();popup=await event;
  popup.on("pageerror",e=>errors.push(String(e)));
  popup.on("request",r=>{const u=new URL(r.url());if(/^https?:$/.test(u.protocol)&&u.origin!==origin)external.push(r.url());});
  await expect(popup.getByRole("main",{name:"Player projection"})).toBeVisible();
  await expect(projected(popup)).toHaveCount(0);
  await btn(page,"Send to projection").click();await btn(page,"Show projection").click();
  await expect(projected(popup)).toBeVisible();
  const live=await page.evaluate(()=>window.__qaProjectionWire.filter(m=>m.dto&&!m.dto.blackout).at(-1)?.dto);
  expect(live).toBeTruthy();expect(live.bounds).toEqual({x:0,y:0,width:6000,height:6000});
  for(const marker of privacyMarkers){expect(JSON.stringify(live)).not.toContain(marker);expect(await popup.locator("body").innerHTML()).not.toContain(marker);}
  expect(live.shapes.some(s=>s.kind==="door"||s.kind==="stairs")).toBe(false);
  await capture(popup,info,states,"projection-visible");
  const projectionBefore=await projected(popup).getAttribute("viewBox");
  await page.getByRole("combobox",{name:/^Floor/}).selectOption("upper");await expect(page.getByRole("combobox",{name:/^Floor/})).toHaveValue("upper");
  await capture(page,info,states,"map-upper");
  await expect(projected(popup)).toHaveAttribute("viewBox",projectionBefore);
  await btn(page,"Reader").click();
  await expect(page.getByRole("article",{name:"Adventure reader"})).toBeVisible();
  await expect(projected(popup)).toBeVisible();
  await page.getByRole("link",{name:"Explore the observatory",exact:true}).click();await expect(plan(page)).toBeVisible();
  await page.getByRole("combobox",{name:/^Floor/}).selectOption("lower");await reveal.getByRole("button",{name:/^Public Hall/}).click();
  await expect(btn(reveal,"Hide region")).toBeEnabled();await btn(reveal,"Hide region").click();
  await expect(projected(popup)).toHaveCount(0);
  await capture(popup,info,states,"projection-hidden");
  await btn(reveal,"Reveal region").click();await expect(btn(reveal,"Hide region")).toBeEnabled();
  await page.reload();await expect(plan(page)).toBeVisible();
  await reveal.getByRole("button",{name:/^Public Hall/}).click();await expect(btn(reveal,"Hide region")).toBeEnabled();
  await btn(page.getByRole("navigation",{name:"Map inspector sections"}),"Session & projection").click();await btn(page,"Reset reveal state").click();
  const dialog=page.getByRole("dialog",{name:"Reset reveal state?",exact:true});
  await expect(btn(dialog,"Cancel")).toBeFocused();await page.keyboard.press("Escape");await expect(dialog).toHaveCount(0);
  await btn(page,"Reset reveal state").click();await btn(dialog,"Reset reveal state").click();await expect(dialog).toHaveCount(0);await btn(page.getByRole("navigation",{name:"Map inspector sections"}),"Regions").click();await expect(btn(reveal,"Reveal region")).toBeEnabled();
  await capture(page,info,states,"map-reset");
  expect(errors).toEqual([]);expect(external).toEqual([]);
 }finally{
  const path=info.outputPath("b-visual-evidence.json");await writeFile(path,JSON.stringify({candidate:process.env.QA_CANDIDATE_SHA,browser:info.project.name,viewport,states,errors,external},null,2));await info.attach("b-visual-evidence.json",{path,contentType:"application/json"});
  if(popup&&!popup.isClosed())await popup.close();
 }
});
test("B package byte-preserving export, independent native backup and v2 Reader link",async({page},info)=>{
 await page.goto("./?storage=browser-diagnostic#/adventures");await expect(nativeInput(page)).toBeEnabled();
 await nativeInput(page).setInputFiles({name:"qa-map.scadventure",mimeType:"application/zip",buffer:raw});
 await expect(btn(page,"Open reader")).toBeEnabled();
 const download=page.waitForEvent("download");await btn(page,"Export adventure").click();const file=info.outputPath("roundtrip.scadventure");await(await download).saveAs(file);expect(await readFile(file)).toEqual(raw);
 const backup=page.waitForEvent("download");await btn(page,"Export native backup").click();const path=info.outputPath("map.scbackup");await(await backup).saveAs(path);
 await btn(page,"Delete revision").click();await btn(page.getByRole("dialog",{name:"Delete revision?"}),"Delete revision").click();await expect(page.getByRole("heading",{name:"No adventure packages"})).toBeVisible();
 await page.getByLabel("Native backup (.scbackup)",{exact:true}).setInputFiles(path);await btn(page.getByRole("dialog",{name:"Replace native library?"}),"Restore native backup").click();await expect(btn(page,"Open reader")).toBeEnabled();
 await page.goto(mapURL);await expect(plan(page)).toBeVisible();
});
