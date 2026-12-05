import {test,expect} from "@playwright/test";
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {packageBytes,key,title} from "../qa/iteration-f/playable-fixture.mjs";
import {nativeCharacter} from "../qa/iteration-c/character-fixtures.mjs";
const btn=(page,name)=>page.getByRole("button",{name,exact:true});
test("G1 actual partial Foundry import review, immutable original, corrected session and persisted HP",async({page},info)=>{
 await page.setViewportSize(info.project.name==="webkit"?{width:390,height:844}:info.project.name==="tablet"?{width:820,height:1180}:{width:1440,height:900});
 const raw=JSON.parse(await readFile("fixtures/iteration-c/foundry-14.371-dnd5e-6.1.2.synthetic.json","utf8"));
 raw.system.attributes.hp.max=null;raw.system.attributes.ac.override=null;raw.system.attributes.movement={units:"ft"};raw.items[2].system.uses.max="@classes.wizard.levels";
 const bytes=Buffer.from(JSON.stringify(raw));
 await page.goto("./#/characters");
 // The primary action must open, never toggle a panel which auto-opens after the async archive read.
 const input=page.getByLabel("Character JSON",{exact:true});
 await btn(page,"Import character").click();await expect(input).toBeVisible();
 await btn(page,"Import character").click();await expect(input).toBeVisible();
 await btn(page,"Close import").click();await expect(input).toHaveCount(0);
 await btn(page,"Import character").click();await expect(input).toBeVisible();
 await page.getByRole("combobox",{name:"Import format"}).selectOption("foundry");
 await page.getByRole("textbox",{name:"Archive ID",exact:true}).fill("g1-synthetic");
 await page.getByRole("textbox",{name:"Revision ID",exact:true}).fill("r1");
 await expect(input).toBeEnabled();await input.setInputFiles({name:"synthetic-foundry.json",mimeType:"application/json",buffer:bytes});
 const panel=page.getByRole("region",{name:"Import review",exact:true});
 await expect(panel).toBeVisible({timeout:20000});await expect(panel.getByText("Unresolved resource formulas (1)",{exact:true})).toBeVisible();
 await expect(panel.getByText("Unavailable",{exact:true}).first()).toBeVisible();
 const safe=join("test-results","g1-ui-safe",info.project.name);await mkdir(safe,{recursive:true});
 async function capture(name){const size=await page.evaluate(()=>({w:document.documentElement.clientWidth,s:document.documentElement.scrollWidth}));expect(size.s).toBeLessThanOrEqual(size.w+2);await writeFile(join(safe,name+".png"),await page.screenshot({animations:"disabled",fullPage:false}));}
 await panel.getByRole("heading",{name:"Import review",exact:true}).evaluate(el=>el.scrollIntoView({block:"start"}));await capture("import-review");
 await btn(panel,"Review and correct import").click();
 for(const [label,value] of [["Maximum HP","27"],["Armor class","15"],["Initiative modifier","2"],["Speed (ft)","30"]])await panel.getByRole("textbox",{name:"Reviewed "+label,exact:true}).fill(value);
 await btn(panel,"Supply manual resource").click();
 await panel.getByRole("textbox",{name:"Resource name",exact:true}).fill("Reviewed wand charges");
 await panel.getByRole("textbox",{name:"Resource maximum",exact:true}).fill("5");await panel.getByRole("textbox",{name:"Resource current",exact:true}).fill("2");
 await panel.getByRole("textbox",{name:"Review reason",exact:true}).fill("Synthetic independent numeric review");
 await panel.getByRole("textbox",{name:"Corrected revision ID",exact:true}).fill("r2");
 await btn(panel,"Review corrected revision").click();const preview=page.getByRole("dialog");await expect(preview.getByText("Reviewed wand charges · 2 / 5 · none · private",{exact:true})).toBeVisible();await expect(preview.getByText("0 unresolved resource formulas left unchanged.",{exact:true})).toBeVisible();await btn(preview,"Import reviewed revision").click();
 await expect(page.getByText("Corrected native revision imported. Original retained.",{exact:true})).toBeVisible({timeout:20000});
 await expect(panel.getByText("Unavailable",{exact:true})).toHaveCount(0);await panel.getByRole("heading",{name:"Import review",exact:true}).evaluate(el=>el.scrollIntoView({block:"start"}));await capture("corrected-review");
 await btn(page,"Open character sheet").click();
 await page.getByRole("textbox",{name:"Session ID",exact:true}).fill("local");await btn(page,"Open session copy").click();
 const hp=page.getByRole("textbox",{name:"HP",exact:true});await expect(hp).toHaveValue("18");await btn(page,"Decrease HP").click();await expect(hp).toHaveValue("17");
 await page.reload();await expect(hp).toHaveValue("17");await capture("corrected-session");
 await page.goto("./#/characters");
 const original=page.getByRole("button").filter({hasText:"Synthetic Foundry Caster"}).filter({hasText:"r1"});
 await original.click();await expect(panel.getByText("Unresolved resource formulas (1)",{exact:true})).toBeVisible();
 const wait=page.waitForEvent("download");await btn(page,"Original").click();const download=await wait;
 expect(await readFile(await download.path())).toEqual(bytes);
 expect(await page.locator("body").innerText()).not.toContain("PRIVATE SOURCE ONLY");
});

test("G1 lifecycle completion and restore replaces changed local clock state",async({page},info)=>{
 await page.setViewportSize(info.project.name==="webkit"?{width:820,height:1180}:{width:1440,height:900});
 const raw=packageBytes(),root="./#/adventures/"+key.id+"/r1/reader/arrival/pump";
 await page.goto("./#/adventures");
 const pkg=page.getByLabel("Adventure package (.scadventure)",{exact:true});
 await expect(pkg).toBeEnabled();await pkg.setInputFiles({name:"synthetic-f.scadventure",mimeType:"application/zip",buffer:raw});
 await expect(page.getByText(title,{exact:true}).first()).toBeVisible({timeout:30000});
 const tools=page.getByRole("region",{name:"Session tools",exact:true});
 async function openClock(){await page.getByRole("button",{name:/^Session tools(?: · \d+ available actions)?$/}).click();await expect(tools).toBeVisible();await btn(tools.getByRole("navigation",{name:"Session utility sections"}),"Rising tide · Clock / counter").click();}
 const value=n=>expect(tools.getByRole("img",{name:n+" of 6 segments filled",exact:true})).toBeVisible();
 async function backup(){const download=page.waitForEvent("download");await btn(tools,"Export tools backup").click();return readFile(await (await download).path());}
 async function lifecycle(action,confirm){await btn(tools,action).click();const modal=page.getByRole("dialog");await expect(modal).toBeVisible();await btn(modal,confirm).click();await expect(modal).toHaveCount(0);await expect(tools.getByText("Session state saved.",{exact:true})).toBeVisible();}
 await page.goto(root);await openClock();await value(0);
 await btn(tools,"Advance clock").click();await value(1);const original=await backup();const before=JSON.parse(original.toString("utf8")).state;
 await btn(tools,"Advance clock").click();await value(2);
 await lifecycle("Archive tools session","Archive session");await expect(btn(tools,"Advance clock")).toBeDisabled();
 await lifecycle("Reopen tools session","Reopen session");await expect(btn(tools,"Advance clock")).toBeEnabled();
 const restore=tools.getByLabel("Restore tools backup",{exact:true});await expect(restore).toBeEnabled();
 await restore.setInputFiles({name:"synthetic-tools-backup.json",mimeType:"application/json",buffer:original});
 const modal=page.getByRole("dialog");await expect(modal).toBeVisible();await btn(modal,"Restore session").click();await expect(modal).toHaveCount(0);
 await expect(tools.getByText("Session state saved.",{exact:true})).toBeVisible();await value(1);
 const restored=JSON.parse((await backup()).toString("utf8")).state;
 expect(restored.scope).toEqual(before.scope);expect(restored.sourceDigest).toEqual(before.sourceDigest);expect(restored.version).toBeGreaterThan(before.version);expect(restored.tools).toEqual(before.tools);expect(restored.archived).toBe(false);
 await page.reload();await openClock();await value(1);
});

test("G1 long Foundry warnings and exact same-name archive selection",async({page},info)=>{
 await page.setViewportSize(info.project.name==="webkit"?{width:390,height:844}:info.project.name==="tablet"?{width:820,height:1180}:{width:1440,height:900});
 const source=JSON.parse(await readFile("fixtures/iteration-c/foundry-14.371-dnd5e-6.1.2.synthetic.json","utf8"));
 source.name="Synthetic "+ "LongUnbrokenCharacterLabel".repeat(7);
 source.system.attributes.hp.max=null;
 source.system.attributes.movement={units:"ft"};
 source.items[2].system.uses.max="@classes.wizard.levels";
 for(let i=0;i<20;i++){const item=structuredClone(source.items[2]);item._id="SyntheticWand"+i;item.name="Resource "+i;source.items.push(item);}
 const bytes=Buffer.from(JSON.stringify(source));
 await page.goto("./#/characters");
 async function importActor(id){
  await btn(page,"Import character").click();
  await page.getByRole("combobox",{name:"Import format"}).selectOption("foundry");
  await page.getByRole("textbox",{name:"Archive ID",exact:true}).fill(id);
  await page.getByRole("textbox",{name:"Revision ID",exact:true}).fill("r1");
  const input=page.getByLabel("Character JSON",{exact:true});await expect(input).toBeEnabled();
  await input.setInputFiles({name:id+".json",mimeType:"application/json",buffer:bytes});
  await expect(page.getByText("Archive · "+id+" / r1",{exact:true})).toBeVisible({timeout:20000});
 }
 await importActor("long-a");await importActor("long-b");
 const list=page.getByRole("region",{name:"Character revisions",exact:true});
 await expect(list.getByRole("button").filter({hasText:"long-a / r1"})).toHaveCount(1);await expect(list.getByRole("button").filter({hasText:"long-b / r1"})).toHaveCount(1);
 await list.getByRole("button").filter({hasText:"long-a / r1"}).click();
 await expect(page.getByText("Archive · long-a / r1",{exact:true})).toBeVisible();
 const panel=page.getByRole("region",{name:"Import review",exact:true});
 await expect(panel.getByText("Unresolved resource formulas (21)",{exact:true})).toBeVisible();
 await btn(panel,"Review and correct import").click();
 await expect(btn(panel,"Supply manual resource")).toHaveCount(21);
 const size=await page.evaluate(()=>({w:document.documentElement.clientWidth,s:document.documentElement.scrollWidth}));expect(size.s).toBeLessThanOrEqual(size.w+2);
 await panel.getByRole("heading",{name:"Import review",exact:true}).evaluate(el=>el.scrollIntoView({block:"start"}));
 const safe=join("test-results","g1-ui-safe",info.project.name);await mkdir(safe,{recursive:true});await writeFile(join(safe,"long-warning-review.png"),await page.screenshot({animations:"disabled",fullPage:false}));
 await btn(panel,"Cancel review").click();await btn(page,"Open character sheet").click();
 await expect(page).toHaveURL(/\/long-a\/r1$/);await expect(page.getByRole("heading",{name:source.name,level:1,exact:true})).toBeVisible();
 for(const name of ["Actions","Resources","Inventory","Notes","Overview"])await btn(page.getByRole("navigation",{name:"Character sheet sections"}),name).click();
 const width=await page.evaluate(()=>({w:document.documentElement.clientWidth,s:document.documentElement.scrollWidth}));expect(width.s).toBeLessThanOrEqual(width.w+2);
});

test("G1 stale full HP editor and concurrent manual HP drafts cannot overwrite confirmed state",async({page,context})=>{
 await page.goto("./#/characters");
 const file=page.getByLabel("Character JSON",{exact:true});await expect(file).toBeEnabled();
 const source=nativeCharacter("caster");await file.setInputFiles({name:"synthetic-native.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(source))});
 await btn(page,"Open character sheet").click();
 await page.getByRole("textbox",{name:"Session ID",exact:true}).fill("local");await btn(page,"Open session copy").click();
 const hp=page.getByRole("textbox",{name:"HP",exact:true});await expect(hp).toHaveValue("23");
 await btn(page,"Set HP and maximum").click();await btn(page,"Decrease HP").click();await expect(hp).toHaveValue("22");
 await expect(btn(page,"Save HP")).toBeDisabled();await expect(page.getByText("Confirmed HP changed. Cancel and reopen the editor before saving.",{exact:true})).toBeVisible();await btn(page,"Cancel").click();
 const second=await context.newPage();await second.goto(page.url());
 const otherHP=second.getByRole("textbox",{name:"HP",exact:true});await expect(otherHP).toHaveValue("22");
 await hp.fill("19");await btn(second,"Decrease HP").click();await expect(otherHP).toHaveValue("21");
 await btn(page,"Set HP").click();
 await expect(page.getByText("Confirmed value changed to 21. Cancel this edit and review the current value.",{exact:true})).toBeVisible({timeout:15000});
 await expect(btn(page,"Set HP")).toBeDisabled();await btn(page,"Cancel HP edit").click();await expect(hp).toHaveValue("21");
 await hp.fill("20");await btn(page,"Set HP").click();await expect(page.getByText("Session saved.",{exact:true})).toBeVisible();
 await second.reload();await expect(otherHP).toHaveValue("20");await second.close();
});
