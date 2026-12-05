import {test,expect} from "@playwright/test";
import {mkdir,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {packageBytes,key,title} from "../qa/iteration-f/playable-fixture.mjs";
const btn=(page,name)=>page.getByRole("button",{name,exact:true});
test("G1 full viewport map overlay, independent camera, resize persistence and immersive exit",async({page},info)=>{
 const size=info.project.name==="webkit"?{width:390,height:844}:info.project.name==="tablet"?{width:820,height:1180}:{width:1440,height:900};
 await page.setViewportSize(size);await page.goto("./");
 const pkg=page.getByLabel("Adventure package (.scadventure)",{exact:true});await expect(pkg).toBeEnabled();await pkg.setInputFiles({name:"synthetic-map.scadventure",mimeType:"application/zip",buffer:packageBytes()});
 await expect(page.getByRole("heading",{name:title,exact:true})).toBeVisible();
 const route="./#/adventures/"+key.id+"/r1/map/tideworks";
 await page.goto(route);const map=page.getByRole("img",{name:"Map plan",exact:true}),view=page.getByRole("region",{name:"Interactive map",exact:true});
 await expect(map).toBeVisible({timeout:30000});
 const frame=page.locator(".sc-map-frame"),sidebar=page.getByRole("complementary",{name:"Map controls",exact:true}),mainNav=page.getByRole("navigation",{name:"Main navigation",exact:true});
 await expect(mainNav).toHaveCount(1);await expect(sidebar).toBeVisible();
 const safe=join("test-results","g1-ui-safe",info.project.name);await mkdir(safe,{recursive:true});
 async function capture(name){await writeFile(join(safe,"map-frame-"+name+".png"),await page.screenshot({animations:"disabled",fullPage:false}));}
 async function geometry(){return view.evaluate(e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,scrollHeight:document.documentElement.scrollHeight,scrollWidth:document.documentElement.scrollWidth};});}
 await expect.poll(async()=>{const r=await geometry();return [r.x,r.y,r.w,r.h];}).toEqual([0,0,size.width,size.height]);
 const before=await map.getAttribute("viewBox");await btn(page,"Zoom in").click();await expect(map).not.toHaveAttribute("viewBox",before??"");
 const zoomed=await map.getAttribute("viewBox");await capture("open");
 if(size.width>600){const separator=sidebar.getByRole("separator",{name:"Map inspector width"});await expect(separator).toHaveAttribute("aria-valuenow","385");await separator.focus();await separator.press("ArrowLeft");await expect(separator).toHaveAttribute("aria-valuenow","401");const rect=await separator.boundingBox();if(!rect)throw Error("Resize handle not measurable");await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);await page.mouse.down();await page.mouse.move(rect.x+rect.width/2-50,rect.y+rect.height/2,{steps:4});await page.mouse.up();await expect(separator).toHaveAttribute("aria-valuenow","451");await capture("resized");}
 await expect(map).toHaveAttribute("viewBox",zoomed??"");
 await btn(page,"Collapse map inspector").click();await expect(sidebar).toBeHidden();await expect(map).toHaveAttribute("viewBox",zoomed??"");await capture("collapsed");
 await btn(page,"Enter immersive map").click();await expect(frame).toHaveAttribute("data-immersive","true");await expect(mainNav).toBeHidden();await expect(map).toHaveAttribute("viewBox",zoomed??"");await capture("immersive");
 await page.keyboard.press("Escape");await expect(mainNav).toBeVisible();await btn(page,"Open map inspector").click();await expect(sidebar).toBeVisible();
 await btn(sidebar,"Layers").click();await expect(btn(sidebar,"Architecture")).toHaveAttribute("aria-pressed","true");await btn(sidebar,"Architecture").click();await expect(btn(sidebar,"Architecture")).toHaveAttribute("aria-pressed","false");
 await btn(sidebar,"Regions").click();await expect(sidebar.getByRole("region",{name:"Reveal regions"})).toBeVisible();const rows=sidebar.locator(".sc-b-regions li");await expect(rows.first()).toBeVisible();const row=rows.first(),select=row.locator("button").first(),toggle=row.locator("button").last();await select.click();await expect(toggle).toHaveAttribute("aria-pressed","false");await toggle.click();await expect(toggle).toHaveAttribute("aria-pressed","true");await btn(page,"Fit revealed regions").click();await btn(page,"Toggle region labels").click();await expect(btn(page,"Toggle region labels")).toHaveAttribute("aria-pressed","true");await capture("revealed-labels");
 await btn(sidebar,"Layers").click();await btn(page,"Collapse map inspector").click();await page.reload();await expect(map).toBeVisible();await expect(frame).toHaveAttribute("data-sidebar","false");await btn(page,"Open map inspector").click();await expect(btn(sidebar,"Layers")).toHaveAttribute("aria-current","page");
 if(size.width>600)await expect(sidebar.getByRole("separator",{name:"Map inspector width"})).toHaveAttribute("aria-valuenow","451");
 await btn(sidebar,"Regions").click();await expect(sidebar.locator(".sc-b-regions li").first().locator("button").last()).toHaveAttribute("aria-pressed","true");await capture("reloaded");
 const final=await geometry();expect(final.scrollWidth).toBeLessThanOrEqual(size.width);expect(final.scrollHeight).toBeLessThanOrEqual(size.height);
});
