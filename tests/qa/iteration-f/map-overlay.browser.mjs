import {test,expect} from "@playwright/test";
import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {towerBytes,key,title,privateMarkers} from "./multifloor-fixture.mjs";
const btn=(p,name)=>p.getByRole("button",{name,exact:true});
for(const [profile,w,h] of [["desktop",1440,900],["tablet",820,1180],["phone",390,844]]){
 test("G1 actual overlay viewport, min/max resize, icon controls and projection privacy "+profile,async({page},info)=>{
  await page.setViewportSize({width:w,height:h});await page.emulateMedia({reducedMotion:"reduce"});const errors=[],samples=[];page.on("pageerror",()=>errors.push("uncaught"));
  await page.addInitScript(()=>{const Native=window.BroadcastChannel;window.__qaOverlayWire=[];window.BroadcastChannel=class extends Native{postMessage(data){if(this.name.startsWith("session-companion:projection:v1:")&&data?.kind==="snapshot")window.__qaOverlayWire.push(structuredClone(data.dto));return super.postMessage(data);}};});
  await page.goto("./#/adventures");const lib=page.getByRole("region",{name:"Native adventures",exact:true});await expect(lib.getByRole("heading",{name:"No adventure packages",exact:true})).toBeVisible({timeout:30000});
  const input=page.getByLabel("Adventure package (.scadventure)",{exact:true});await expect(input).toBeEnabled();await input.setInputFiles({name:"qa-overlay.scadventure",mimeType:"application/zip",buffer:towerBytes()});await expect(lib.getByRole("heading",{name:title,exact:true})).toBeVisible({timeout:30000});
  await page.goto("./#/adventures/"+key.id+"/r1/map/tideworks/ground/pump");
  const frame=page.locator(".sc-map-frame"),canvas=page.getByRole("region",{name:"Interactive map",exact:true}),plan=page.getByRole("img",{name:"Map plan",exact:true}),panel=page.getByRole("complementary",{name:"Map controls",exact:true}),tabs=page.getByRole("navigation",{name:"Map inspector sections",exact:true}),toolbar=page.getByRole("group",{name:"Map controls toolbar",exact:true});
  await expect(plan).toBeVisible({timeout:30000});await expect(frame).toHaveAttribute("data-sidebar","true");
  const dir=join("test-results","qa-overlay-safe",info.project.name,profile);await mkdir(dir,{recursive:true});
  const capture=async name=>{const box=await canvas.evaluate(e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,scrollW:document.documentElement.scrollWidth,scrollH:document.documentElement.scrollHeight};});assert.deepEqual([box.x,box.y,box.w,box.h],[0,0,w,h]);assert.ok(box.scrollW<=w+1&&box.scrollH<=h+1,"Map document overflow");samples.push({name,box,camera:await plan.getAttribute("viewBox")});await writeFile(join(dir,name+".png"),await page.screenshot({animations:"disabled",fullPage:false}));};
  const fixed=async camera=>{await expect.poll(async()=>{const r=await canvas.boundingBox();return r&&[r.x,r.y,r.width,r.height]}).toEqual([0,0,w,h]);await expect(plan).toHaveAttribute("viewBox",camera);};
  // Every toolbar command is a real icon button with an accessible name and
  // tooltip/title. Floor/theme selects and region selection labels are data, not commands.
  const buttons=await toolbar.getByRole("button").evaluateAll(nodes=>nodes.map(e=>({label:e.getAttribute("aria-label"),title:e.getAttribute("title"),text:e.innerText.trim(),svg:!!e.querySelector("svg"),w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height})));
  assert.ok(buttons.length>=10);for(const b of buttons){assert.ok(b.label&&b.title&&b.svg,"Missing icon action name/tooltip");assert.equal(b.text,"","Map command must be icon-only");assert.ok(b.w>=40&&b.h>=40,"Undersized map action");}
  const initial=await plan.getAttribute("viewBox");await btn(toolbar,"Zoom in").click();await expect(plan).not.toHaveAttribute("viewBox",initial);const zoomed=await plan.getAttribute("viewBox");await capture("open");
  const separator=panel.getByRole("separator",{name:"Map inspector width",exact:true});
  if(w>600){
   await separator.focus();await separator.press("Home");await expect(separator).toHaveAttribute("aria-valuenow","240");await fixed(zoomed);await capture("minimum");
   await separator.press("End");await expect(separator).toHaveAttribute("aria-valuenow","640");await fixed(zoomed);await capture("maximum");
   await separator.press("ArrowRight");await expect(separator).toHaveAttribute("aria-valuenow","624");await fixed(zoomed);
   const r=await separator.boundingBox();assert.ok(r);await page.mouse.move(r.x+r.width/2,r.y+r.height/2);await page.mouse.down();await page.mouse.move(r.x+r.width/2+60,r.y+r.height/2,{steps:5});await page.mouse.up();await expect(separator).toHaveAttribute("aria-valuenow","564");await fixed(zoomed);await capture("pointer-resized");
  }else await expect(separator).toBeHidden();
  await btn(toolbar,"Collapse map inspector").click();await expect(panel).toBeHidden();await fixed(zoomed);await capture("collapsed");
  await btn(toolbar,"Enter immersive map").click();await expect(frame).toHaveAttribute("data-immersive","true");await expect(page.getByRole("navigation",{name:"Main navigation"})).toBeHidden();await fixed(zoomed);await capture("immersive");
  await page.keyboard.press("Escape");await expect(frame).toHaveAttribute("data-immersive","false");await expect(page.getByRole("navigation",{name:"Main navigation"})).toBeVisible();
  // Pan on actual canvas, not through overlay controls.
  await canvas.focus();await canvas.press("ArrowRight");await expect(plan).not.toHaveAttribute("viewBox",zoomed);const panned=await plan.getAttribute("viewBox");
  await btn(toolbar,"Open map inspector").click();await btn(tabs,"Layers").click();await fixed(panned);const architecture=btn(panel,"Architecture");const pressed=await architecture.getAttribute("aria-pressed");await architecture.click();await expect(architecture).not.toHaveAttribute("aria-pressed",pressed);await fixed(panned);
  await btn(tabs,"Regions").click();const regions=panel.getByRole("region",{name:"Reveal regions",exact:true});await expect(regions).toBeVisible();await btn(regions,"Reveal region").click();await expect(btn(regions,"Hide region")).toBeEnabled();
  const opening=page.waitForEvent("popup");await btn(toolbar,"Open projection").click();const popup=await opening;
  try{
   await expect(popup.getByText("Projection blacked out",{exact:true})).toBeAttached();await expect(popup.getByRole("navigation",{name:"Main navigation"})).toHaveCount(0);const projected=popup.getByRole("img",{name:"Projected map",exact:true});await expect(projected).toHaveCount(0);
   await btn(toolbar,"Send to projection").click();await btn(toolbar,"Show projection").click();await expect(projected).toBeVisible();
   const prior=await projected.getAttribute("viewBox");await page.getByRole("combobox",{name:/^Floor/}).selectOption("loft");await expect(page.getByRole("combobox",{name:/^Floor/})).toHaveValue("loft");await expect(projected).toHaveAttribute("viewBox",prior);
   await regions.getByRole("button",{name:/^Sala segnali/}).first().click();await btn(regions,"Reveal region").click();await expect(btn(regions,"Hide region")).toBeEnabled();await expect(projected).toHaveAttribute("viewBox",prior);
   await btn(toolbar,"Send to projection").click();await expect(projected).not.toHaveAttribute("viewBox",prior);
   await expect.poll(()=>page.evaluate(()=>window.__qaOverlayWire.filter(x=>x&&!x.blackout).at(-1)?.shapes.some(x=>x.kind==="room"&&x.shape.holes.length===1))).toBe(true);
   const dto=await page.evaluate(()=>window.__qaOverlayWire.filter(x=>x&&!x.blackout).at(-1)),guest=await popup.locator("body").innerHTML();for(const marker of privateMarkers){assert.ok(!JSON.stringify(dto).includes(marker));assert.ok(!guest.includes(marker));}
   await capture("upper-floor");await btn(toolbar,"Blackout projection").click();await expect(projected).toHaveCount(0);
  }finally{await popup.close();}
  await btn(tabs,"Layers").click();await btn(toolbar,"Collapse map inspector").click();await page.reload();await expect(plan).toBeVisible();await expect(frame).toHaveAttribute("data-sidebar","false");await btn(toolbar,"Open map inspector").click();await expect(btn(tabs,"Layers")).toHaveAttribute("aria-current","page");if(w>600)await expect(separator).toHaveAttribute("aria-valuenow","564");
  await btn(tabs,"Regions").click();await page.getByRole("combobox",{name:/^Floor/}).selectOption("loft");await expect(page.getByRole("combobox",{name:/^Floor/})).toHaveValue("loft");await expect(btn(regions,"Hide Sala segnali")).toHaveAttribute("aria-pressed","true");await expect(btn(regions,"Hide Sala segnali")).toBeEnabled();await capture("reloaded");
  assert.deepEqual(errors,[]);await writeFile(join(dir,"geometry.json"),JSON.stringify({candidate:process.env.QA_CANDIDATE_SHA,profile,samples},null,2));
 });
}
