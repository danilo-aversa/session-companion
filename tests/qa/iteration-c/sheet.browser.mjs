import {test,expect} from "@playwright/test";
import {nativeCharacter,scope} from "./character-fixtures.mjs";
import {foundryActor} from "./foundry-fixtures.mjs";
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
const fixture=v=>({name:"fixture.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(v))});
const tab=(page,name)=>page.getByRole("navigation",{name:"Character sheet sections"}).getByRole("button",{name,exact:true});
for(const [width,height] of [[1440,900],[820,1180],[390,844]])for(const theme of ["light","dark"])test(`C sheet ${width}x${height} ${theme}`,async({page},info)=>{
 await page.setViewportSize({width,height});
 await page.emulateMedia({reducedMotion:"reduce"});
 const errors=[],requests=[];
 page.on("pageerror",e=>errors.push(String(e)));
 page.on("request",r=>{if(r.url().startsWith("http")&&!r.url().startsWith(new URL(info.project.use.baseURL).origin+"/"))requests.push(r.url())});
 await page.goto("./?storage=browser-diagnostic#/characters");
 await page.evaluate(theme=>localStorage.setItem("session-companion:theme:v1",theme),theme);
 await page.reload();
 await expect(page.getByRole("heading",{name:"Characters",level:1,exact:true})).toBeVisible();
 const root=page.locator(".sc-character-workspace");
 await expect(root).toHaveAttribute("data-theme",theme);
 const source=nativeCharacter("caster");
 await page.getByLabel("Character JSON",{exact:true}).setInputFiles(fixture(source));
 await expect(page.getByText("Character imported.",{exact:true})).toBeVisible();
 await page.getByRole("button",{name:"Open character sheet",exact:true}).click();
 await expect(page.getByText("Archive · Read only",{exact:true})).toBeVisible();
 await expect(page.getByRole("button",{name:"Increase HP",exact:true})).toHaveCount(0);
 await page.getByLabel("Session ID",{exact:true}).fill(scope.sessionId);
 await page.getByRole("button",{name:"Open session copy",exact:true}).click();
 const hp=page.getByRole("textbox",{name:"HP",exact:true});
 await expect(hp).toHaveValue("23");
 await page.getByRole("button",{name:"Decrease HP",exact:true}).click();
 await expect(hp).toHaveValue("22");
 await page.getByRole("button",{name:"Increase temporary HP",exact:true}).click();
 await expect(page.getByRole("textbox",{name:"temporary HP",exact:true})).toHaveValue("5");
 await page.getByRole("button",{name:"Calculation: Armor class",exact:true}).click();
 await expect(page.getByRole("button",{name:"Calculation: Armor class",exact:true})).toHaveAttribute("aria-expanded","true");
 async function capture(name){
  const layout=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,undersized:[...document.querySelectorAll("button,input:not([type=file]),select,textarea")].filter(el=>{const r=el.getBoundingClientRect();return r.width>0&&r.height>0&&(r.width<44||r.height<44)}).map(el=>({label:el.getAttribute("aria-label")||el.textContent||el.name,width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height}))}));
  const accessibility=await page.evaluate(()=>{
   const luminance=rgb=>rgb.slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);
   const color=s=>s.startsWith("rgb")?s.match(/[0-9.]+/g)?.map(Number):null;
   const ratios=[],motion=[],unresolved=[];
   for(const el of document.querySelectorAll(".sc-c-stat-label,.sc-c-stat-number,.sc-c-stat-status,.sc-c-breakdown p,.sc-c-breakdown dt,.sc-c-breakdown dd,.sc-c-panel h2,.sc-c-row-copy strong,.sc-c-resource-label strong")){
    const r=el.getBoundingClientRect();if(!r.width||!r.height)continue;
    const style=getComputedStyle(el),fg=color(style.color);let bg=null,layer=el,gradient=false;
    while(layer){const s=getComputedStyle(layer);if(s.backgroundImage!=="none"){gradient=true;break}const a=color(s.backgroundColor);if(a&&(!a[3]||a[3]===1)&&a[3]!==0){bg=a;break}layer=layer.parentElement;}
    const name=el.textContent?.slice(0,80);
    if(!fg||!bg||gradient){unresolved.push(name);continue}
    const l1=luminance(fg),l2=luminance(bg),ratio=(Math.max(l1,l2)+.05)/(Math.min(l1,l2)+.05);
    const size=parseFloat(style.fontSize),minimum=size>=24||size>=18.67&&Number(style.fontWeight)>=700?3:4.5;
    ratios.push({name,ratio,minimum});
   }
   for(const el of document.querySelectorAll(".sc-character-workspace button,.sc-character-workspace input,.sc-character-workspace select,.sc-character-workspace textarea")){
    const s=getComputedStyle(el);
    if(s.animationName!=="none"&&s.animationDuration.split(",").some(v=>parseFloat(v)>0)||s.transitionDuration.split(",").some(v=>parseFloat(v)>0))motion.push(el.getAttribute("aria-label")||el.textContent);
   }
   return {ratios,unresolved,motion,reduced:matchMedia("(prefers-reduced-motion: reduce)").matches};
  });
  expect(accessibility.reduced).toBeTruthy();expect(accessibility.motion).toEqual([]);
  expect(accessibility.ratios.length).toBeGreaterThan(0);
  expect(accessibility.ratios.filter(x=>x.ratio<x.minimum)).toEqual([]);
  const image=await page.screenshot({fullPage:true,animations:"disabled",path:info.outputPath(name+".png")});
  await info.attach(name+".json",{body:JSON.stringify({theme,width,height,layout,accessibility,sha256:createHash("sha256").update(image).digest("hex")}),contentType:"application/json"});
  expect(layout.scrollWidth).toBeLessThanOrEqual(layout.width+1);
  expect(layout.undersized).toEqual([]);
 }
 await capture("overview");
 await tab(page,"Actions").click();
 await expect(page.getByText("Synthetic spell",{exact:true})).toBeVisible();
 await page.getByRole("button",{name:"Decrease Spell slot 1",exact:true}).click();
 await expect(page.getByRole("textbox",{name:"Spell slot 1",exact:true})).toHaveValue("3");
 await capture("actions");
 await tab(page,"Resources").click();
 await page.getByRole("button",{name:"Long rest",exact:true}).click();
 const dialog=page.getByRole("dialog",{name:"Confirm long rest"});
 await expect(dialog).toBeVisible();
 await expect(dialog.getByRole("button",{name:"Cancel",exact:true})).toBeFocused();
 await page.keyboard.press("Escape");
 await expect(dialog).toHaveCount(0);
 await expect(hp).toHaveValue("22");
 await page.getByRole("button",{name:"Long rest",exact:true}).click();
 await dialog.getByRole("button",{name:"Apply rest",exact:true}).click();
 await expect(hp).toHaveValue("35");
 await expect(page.getByRole("textbox",{name:"Spell slot 1",exact:true})).toHaveValue("4");
 await page.getByLabel("Condition name",{exact:true}).fill("QA session condition");
 await page.getByRole("combobox",{name:/^Visibility/}).selectOption("private");
 await page.getByRole("button",{name:"Add condition",exact:true}).click();
 await expect(page.getByRole("button",{name:"Remove condition: QA session condition",exact:true})).toBeVisible();
 await page.getByRole("button",{name:"Remove condition: QA session condition",exact:true}).click();
 await expect(page.getByRole("button",{name:"Remove condition: QA session condition",exact:true})).toHaveCount(0);
 await capture("resources");
 await tab(page,"Inventory").click();
 await page.getByRole("button",{name:"Increase Copper flask quantity",exact:true}).click();
 await expect(page.getByRole("textbox",{name:"Copper flask quantity",exact:true})).toHaveValue("4");
 await capture("inventory");
 await tab(page,"Notes").click();
 await page.getByRole("region",{name:"Private notes",exact:true}).getByRole("textbox").fill("QA persistent session notes");
 await page.getByRole("button",{name:"Save Notes",exact:true}).click();
 await expect(page.getByText("Session saved.",{exact:true})).toBeVisible();
 await capture("notes");
 await page.reload();
 await expect(hp).toHaveValue("35");
 await tab(page,"Notes").click();
 await expect(page.getByRole("region",{name:"Private notes",exact:true}).getByRole("textbox")).toHaveValue("QA persistent session notes");
 await page.getByRole("button",{name:"Back to characters",exact:true}).click();
 const download=page.waitForEvent("download");
 await page.getByRole("button",{name:"Backup",exact:true}).click();
 const data=await readFile(await (await download).path());
 expect(JSON.parse(data.toString()).sessions.some(s=>s.scope.sessionId===scope.sessionId)).toBeTruthy();
 await page.getByLabel("Character backup JSON",{exact:true}).setInputFiles({name:"backup.json",mimeType:"application/json",buffer:data});
 await page.getByRole("dialog",{name:"Restore character backup?"}).getByRole("button",{name:"Restore backup",exact:true}).click();
 await expect(page.getByText("Character backup restored.",{exact:true})).toBeVisible();
 expect(errors).toEqual([]);expect(requests).toEqual([]);
});
test("C actual Foundry upload: explicit identity, original byte fidelity and inert unsupported source",async({page})=>{
 const actor=foundryActor("caster");actor.img="https://qa.invalid/avatar.png";actor.system.details.biography.value="<img src='https://qa.invalid/pixel' onerror='globalThis.__qaExecuted=true'>";
 const remote=[];page.on("request",r=>{if(r.url().includes("qa.invalid"))remote.push(r.url())});
 await page.goto("./?storage=browser-diagnostic#/characters");
 await page.getByRole("combobox",{name:/^Import format/}).selectOption("foundry");
 await page.getByLabel("Archive ID",{exact:true}).fill("qa-foundry");
 await page.getByLabel("Revision ID",{exact:true}).fill("r1");
 await page.getByLabel("Character JSON",{exact:true}).setInputFiles(fixture(actor));
 await expect(page.getByText("Character imported.",{exact:true})).toBeVisible();
 const event=page.waitForEvent("download");
 await page.getByRole("button",{name:"Original",exact:true}).click();
 expect(await readFile(await (await event).path(),"utf8")).toBe(JSON.stringify(actor));
 expect(remote).toEqual([]);
 expect(await page.evaluate(()=>globalThis.__qaExecuted)).toBeUndefined();
});

test("C explicit archive correction and invalid edit, independent session, stale writer",async({page,context})=>{
 await page.goto("./?storage=browser-diagnostic#/characters");
 await page.getByLabel("Character JSON",{exact:true}).setInputFiles(fixture(nativeCharacter("caster")));
 await page.getByRole("button",{name:"Open character sheet",exact:true}).click();
 await page.getByLabel("Session ID",{exact:true}).fill(scope.sessionId);
 await page.getByRole("button",{name:"Open session copy",exact:true}).click();
 const hp=page.getByRole("textbox",{name:"HP",exact:true});await expect(hp).toHaveValue("23");
 await hp.fill("9999999");
 await expect(hp).toHaveAttribute("aria-invalid","true");
 await expect(page.getByRole("button",{name:"Set HP",exact:true})).toBeDisabled();
 await hp.press("Escape");await expect(hp).toHaveValue("23");
 const other=await context.newPage();
 try{
  await other.goto(page.url());await expect(other.getByRole("textbox",{name:"HP",exact:true})).toHaveValue("23");
  await page.getByRole("button",{name:"Decrease HP",exact:true}).click();await expect(hp).toHaveValue("22");
  await other.getByRole("button",{name:"Increase HP",exact:true}).click();
  await expect(other.getByRole("alert")).toContainText(/Session changed|reload/i);
  await expect(other.getByRole("textbox",{name:"HP",exact:true})).toHaveValue("22");
  await page.reload();await expect(hp).toHaveValue("22");
 }finally{await other.close();}
 await page.getByRole("button",{name:"Open archive",exact:true}).click();
 await expect(page.getByText("Archive · Read only",{exact:true})).toBeVisible();
 await page.getByRole("button",{name:"Stat overrides",exact:true}).click();
 await expect(page.getByRole("heading",{name:"Stat correction",exact:true})).toBeVisible();
 await page.getByRole("combobox",{name:/^Statistic/}).selectOption("ac");
 await page.getByLabel("Override value",{exact:true}).fill("21");
 await page.getByLabel("Reason",{exact:true}).fill("QA deliberate AC override");
 await page.getByLabel("New revision ID",{exact:true}).fill("r2");
 await page.getByRole("button",{name:"Import corrected revision",exact:true}).click();
 await expect(page).toHaveURL(/\/r2$/);
 await expect(page.locator(".sc-c-stat").filter({has:page.getByText("Armor class",{exact:true})})).toContainText("21");
 await page.getByRole("button",{name:"Calculation: Armor class",exact:true}).click();
 await expect(page.getByText("QA deliberate AC override",{exact:false})).toBeVisible();
 await page.goto("./?storage=browser-diagnostic#/characters/qa-character/r1/"+scope.sessionId);await expect(hp).toHaveValue("22");
});


// G.1 actual import review, explicit corrected revision, private original and session.
test("G1 incomplete Foundry import review and corrected native session",async({page})=>{
 const {actorBytes,identity,markers}=await import("./foundry-g1-fixture.mjs");
 const raw=Buffer.from(actorBytes());const btn=name=>page.getByRole("button",{name,exact:true});
 const downloaded=async action=>{const wait=page.waitForEvent("download");await action();return readFile(await (await wait).path());};
 const input=(name,value)=>page.getByRole("textbox",{name,exact:true}).fill(String(value));
 await page.goto("./?storage=browser-diagnostic#/characters");await page.getByRole("combobox",{name:/^Import format/}).selectOption("foundry");
 await input("Archive ID",identity.id);await input("Revision ID","r1");
 await page.getByLabel("Character JSON",{exact:true}).setInputFiles({name:"synthetic-foundry-g1.json",mimeType:"application/json",buffer:raw});
 await expect(page.getByText("Character imported.",{exact:true})).toBeVisible({timeout:30000});
 const review=page.getByRole("region",{name:"Import review",exact:true});
 const stat=label=>review.locator(".sc-c-review-stat").filter({has:page.getByText(label,{exact:true})});
 for(const label of ["Maximum HP","Initiative modifier","Speed (ft)"])await expect(stat(label)).toContainText("Unavailable");
 await expect(stat("Armor class")).toContainText("20");await expect(stat("Armor class")).toContainText("Derived baseline");
 await expect(review.getByText("Unresolved resource formulas (1)",{exact:true})).toBeVisible();
 expect(await downloaded(()=>btn("Original").click())).toEqual(raw);
 await btn("Review and correct import").click();
 for(const [name,value] of [["Reviewed Maximum HP",41],["Reviewed Armor class",20],["Reviewed Initiative modifier",2],["Reviewed Speed (ft)",30],["Review reason",markers[5]],["Corrected revision ID","r2"]])await input(name,value);
 await btn("Supply manual resource").click();await input("Resource name","Reviewed formula pool");await input("Resource maximum",4);await input("Resource current",3);
 await page.getByRole("combobox",{name:"Recovery",exact:true}).selectOption("long");await page.getByRole("combobox",{name:"Visibility",exact:true}).selectOption("private");
 // Reject impossible current/maximum before approval.
 await input("Resource current",5);await btn("Review corrected revision").click();await expect(review.getByRole("alert")).toBeVisible();await expect(page.getByRole("dialog")).toHaveCount(0);await input("Resource current",3);
 await btn("Review corrected revision").click();await page.getByRole("dialog").getByRole("button",{name:"Import reviewed revision",exact:true}).click();
 await expect(page.getByText("Corrected native revision imported. Original retained.",{exact:true})).toBeVisible();
 const corrected=JSON.parse((await downloaded(()=>btn("Native JSON").click())).toString("utf8"));
 expect(corrected.revision).toBe("r2");expect(corrected.overrides.hpMax.value).toBe(41);expect(corrected.overrides.ac.value).toBe(20);expect(corrected.overrides.initiative.value).toBe(2);expect(corrected.overrides.speed.value).toBe(30);expect(corrected.resources.find(x=>x.name==="Reviewed formula pool")).toMatchObject({max:4,current:3,reset:"long",visibility:"private"});
 await btn("Open character sheet").click();await input("Session ID","qa-g1");await btn("Open session copy").click();
 const hp=page.getByRole("textbox",{name:"HP",exact:true});await expect(hp).toHaveValue("23");await btn("Decrease HP").click();await expect(hp).toHaveValue("22");await page.reload();await expect(hp).toHaveValue("22");
 await page.goto("./?storage=browser-diagnostic#/characters");await page.getByRole("button",{name:/QA synthetic guard.*r1.*Foundry/}).click();expect(await downloaded(()=>btn("Original").click())).toEqual(raw);
 await btn("Open character sheet").click();await expect(page.getByRole("region",{name:"Hit points"})).toContainText("23");await expect(page.getByText(/HP input incomplete/)).toBeVisible();
});
