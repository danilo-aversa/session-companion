import {test,expect,type Page} from "@playwright/test";
import {readFileSync} from "node:fs";
const fixture=()=>JSON.parse(readFileSync("fixtures/iteration-c/foundry-14.371-dnd5e-6.1.2.synthetic.json","utf8"));
async function mount(page:Page,fallback=false,longBio=false,failSections=0,sectionDelay=15,nestedInventory=false){
 const raw=fixture();raw.system.details={...(raw.system.details??{}),biography:{value:longBio?"<p>Personal history.</p><p>"+"a".repeat(5000)+"</p><p>End of biography.</p>":"<p>Personal history.</p>"},age:"24",trait:"Loyal companion."};raw.items[1].system.school="abj";raw.items[1].system.method="spell";raw.items[1].system.prepared=1;raw.items[1].system.description={value:"<p>Arcane signal reference.</p><p>"+"Signal text. ".repeat(120)+"</p>"};
 if(nestedInventory){const bag=(id:string,name:string,parent?:string)=>({_id:id,name,type:"container",system:{quantity:1,weight:{value:1,units:"lb"},...(parent?{container:parent}:{})}});raw.items.push(bag("BagOuter01","Travel pack"),bag("BagInner01","Inner pouch","BagOuter01"),{_id:"NeedleItem01",name:"Silver needle",type:"loot",system:{quantity:1,weight:{value:0,units:"lb"},container:"BagInner01"}});}
 await page.goto("./");
 await page.evaluate(async({raw,fallback,failSections,sectionDelay})=>{
  if(fallback){Object.defineProperty(window,"ResizeObserver",{value:undefined,configurable:true});Object.defineProperty(Element.prototype,"animate",{value:undefined,configurable:true});Object.defineProperty(HTMLDialogElement.prototype,"showModal",{value:undefined,configurable:true});}
  const {mountMobileSheet}=await import(/* @vite-ignore */new URL("tests/development/mobile-sheet-harness.tsx",location.href).href) as typeof import("./mobile-sheet-harness");await mountMobileSheet(raw,failSections,sectionDelay);
 },{raw,fallback,failSections,sectionDelay});
 await expect(page.locator(".sc-mobile-v5")).toBeVisible();
}
const hp=(page:Page)=>page.getByRole("button",{name:/Adjust hit points:/});
const tab=(page:Page,name:string)=>page.getByRole("navigation",{name:"Player sheet sections"}).getByRole("button",{name,exact:true});
test("mobile tabs, portrait fallback, HP controls, slots, profile and layout",async({page})=>{
 const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));await mount(page);
 await expect(hp(page)).toHaveAccessibleName(/18 plus 2 temporary/);
 await hp(page).click();const dialog=page.getByRole("dialog",{name:"Hit points"});await expect(dialog).toBeVisible();
 const minus=dialog.getByRole("button",{name:"Decrease amount"});await minus.click();await minus.click();await minus.click();await expect(dialog.locator("output")).toHaveText("-3");
 await dialog.getByRole("button",{name:"Confirm HP adjustment"}).click();await expect(dialog).toHaveCount(0);await expect(hp(page)).toHaveAccessibleName(/17 plus 0 temporary/);
 await hp(page).click();const plus=dialog.getByRole("button",{name:"Increase amount"});const b=await plus.boundingBox();if(!b)throw Error("Plus unavailable");await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();await page.waitForTimeout(1000);await page.mouse.up();const amount=Number(await dialog.locator("output").textContent());expect(amount).toBeGreaterThan(1);await page.waitForTimeout(250);expect(Number(await dialog.locator("output").textContent())).toBe(amount);await dialog.getByRole("button",{name:"Close dialog"}).click();
 const names=["Abilities","Combat","Inventory","Features","Spells","Effects","Character"];
 for(const width of [320,390,768]){await page.setViewportSize({width,height:844});for(const name of names){await tab(page,name).click();await expect(tab(page,name)).toHaveAttribute("aria-current","page");await expect.poll(()=>page.locator(".sc-m-viewport").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);}}
 await tab(page,"Spells").click();const slot=page.locator(".sc-m-slot").first();await expect(slot).toBeVisible();await slot.click();const slots=page.getByRole("dialog");await expect(slots).toBeVisible();const prior=Number(await slots.locator("output").textContent());if(prior>0){await slots.getByRole("button",{name:"Decrease remaining slots"}).click();await slots.getByRole("button",{name:"Confirm spell slots"}).click();await expect(slots).toHaveCount(0);await expect(slot).toContainText(String(prior-1)+"/");}else await slots.getByRole("button",{name:"Close dialog"}).click();
 await tab(page,"Character").click();await expect(page.getByText("Biography & personality",{exact:true})).toBeVisible();await page.getByRole("button",{name:"Biography",exact:true}).click();await expect(page.getByText("Personal history.",{exact:true})).toBeVisible();
 await tab(page,"Effects").click();await expect(page.getByText("Current effect review",{exact:true})).toBeVisible();await tab(page,"Character").click();await expect(page.getByText("Personal history.",{exact:true})).toBeVisible();
 expect(errors).toEqual([]);
});
test("mobile sheet survives missing browser animation, resize and native dialog APIs",async({page})=>{
 const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));await mount(page,true);
 await tab(page,"Combat").click();await expect(tab(page,"Combat")).toHaveAttribute("aria-current","page");
 await hp(page).click();const dialog=page.getByRole("dialog",{name:"Hit points"});await expect(dialog).toBeVisible();await dialog.getByRole("button",{name:"Decrease amount"}).click();await expect(dialog.locator("output")).toHaveText("-1");await page.keyboard.press("Escape");await expect(dialog).toHaveCount(0);expect(errors).toEqual([]);
});

test("catalogue failure is recoverable from Effects and private profile loads after retry",async({page})=>{
 await mount(page,false,false,1);
 await expect(page.getByRole("button",{name:"Retry character details",exact:true})).toBeVisible();
 await tab(page,"Effects").click();
 const retry=page.getByRole("button",{name:"Retry character details",exact:true});
 await expect(retry).toBeVisible();await expect(page.getByRole("alert").filter({hasText:"Injected catalogue outage"})).toBeVisible();await retry.click();await expect(retry).toHaveCount(0);
 await tab(page,"Character").click();await page.getByRole("button",{name:"Biography",exact:true}).click();
 await expect(page.getByText("Personal history.",{exact:true})).toBeVisible();
 const reads=await page.evaluate(()=> (window as unknown as {qaReads:Record<string,number>}).qaReads);
 expect(reads[JSON.stringify({target:"catalog",part:"sections",offset:0})]).toBe(2);
});
test("single-finger swipe changes tab; multi-touch and vertical gestures do not navigate",async({page})=>{
 await mount(page);const viewport=page.locator(".sc-m-viewport");
 async function gesture(mode:"single"|"multiple"|"vertical"|"cancel"){await viewport.evaluate((el,mode)=>{
  const rect=el.getBoundingClientRect(),x=rect.left+rect.width*.8,y=rect.top+Math.min(80,rect.height/3);
  const touch=(id:number,dx:number,dy=0)=>({identifier:id,target:el,clientX:x+dx,clientY:y+dy+id*8});
  // Dispatch DOM events with touch-list properties, not browser-specific Touch
  // constructors (WebKit may expose them but forbid construction).
  const fire=(type:string,touches:ReturnType<typeof touch>[],changedTouches:ReturnType<typeof touch>[])=>{
   const event=new Event(type,{bubbles:true,cancelable:true});
   Object.defineProperties(event,{touches:{value:touches},targetTouches:{value:touches},changedTouches:{value:changedTouches}});
   el.dispatchEvent(event);
  };
  fire("touchstart",[touch(1,0)],[touch(1,0)]);
  const moved=mode==="vertical"?touch(1,-2,50):touch(1,-50);
  fire("touchmove",[moved],[moved]);
  if(mode==="multiple"){fire("touchstart",[touch(1,-50),touch(2,0)],[touch(2,0)]);fire("touchend",[touch(2,0)],[touch(1,-140)]);fire("touchend",[],[touch(2,0)]);}
  else if(mode==="cancel")fire("touchcancel",[],[touch(1,-140)]);
  else fire("touchend",[],[touch(1,-140)]);
 },mode);}
 for(const mode of ["multiple","vertical","cancel"] as const){await gesture(mode);await expect(tab(page,"Abilities")).toHaveAttribute("aria-current","page");}
 await gesture("single");await expect(tab(page,"Combat")).toHaveAttribute("aria-current","page");
 await page.waitForTimeout(350);
 await tab(page,"Combat").focus();await page.keyboard.press("End");await expect(tab(page,"Character")).toHaveAttribute("aria-current","page");await expect(tab(page,"Character")).toBeFocused();
 await page.keyboard.press("Home");await expect(tab(page,"Abilities")).toHaveAttribute("aria-current","page");
});
test("stat refresh retains opened reference and does not request static pages again",async({page})=>{
 await mount(page);await tab(page,"Spells").click();
 const spell=page.getByRole("button",{name:/Arcane signal/}).first();await spell.click();
 const key=(part:string)=>JSON.stringify({target:"entry",id:"SpellItem01",part,offset:0});
 const count=async(part:string)=>page.evaluate(k=>(window as unknown as {qaReads:Record<string,number>}).qaReads[k]??0,key(part));
 await expect.poll(()=>count("description")).toBe(1);
 await expect(page.getByText("Loading details…",{exact:true})).toHaveCount(0);
 await page.evaluate(()=>{(window as unknown as {qaStatChange:()=>void}).qaStatChange();});
 await expect.poll(()=>count("fields")).toBe(2);
 await expect(page.getByText("Loading details…",{exact:true})).toHaveCount(0);
 expect(await count("description")).toBe(1);expect(await count("activities")).toBe(1);
});

test("biography continuation can be interrupted and resumed without duplicate text",async({page})=>{
 await mount(page,false,true);await page.evaluate(()=>{(window as unknown as {qaContinuationDelay:number}).qaContinuationDelay=800;});
 await tab(page,"Character").click();await page.getByRole("button",{name:"Biography",exact:true}).click();
 await expect(page.getByText("Personal history.",{exact:true})).toBeVisible();
 const more=page.getByRole("button",{name:"Continue reading",exact:true});await expect(more).toBeVisible();await more.click();
 await expect.poll(()=>page.evaluate(()=>Object.entries((window as unknown as {qaReads:Record<string,number>}).qaReads).filter(([k])=>{const x=JSON.parse(k);return x.target==="section"&&x.id==="biography"&&x.part==="description"&&x.offset>0;}).reduce((n,[,v])=>n+v,0))).toBe(1);
 await tab(page,"Abilities").click();await page.waitForTimeout(900);await tab(page,"Character").click();
 await expect(more).toBeEnabled();await expect(page.getByText("End of biography.",{exact:true})).toHaveCount(0);
 await more.click();await expect(page.getByText("End of biography.",{exact:true})).toBeVisible();
 await expect(page.getByText("End of biography.",{exact:true})).toHaveCount(1);await expect(more).toHaveCount(0);
});
test("real touch taps apply a single HP step per tap",async({page})=>{
 await mount(page);await hp(page).tap();const dialog=page.getByRole("dialog",{name:"Hit points"});await expect(dialog).toBeVisible();
 const minus=dialog.getByRole("button",{name:"Decrease amount"});await minus.tap();await expect(dialog.locator("output")).toHaveText("-1");await minus.tap();await expect(dialog.locator("output")).toHaveText("-2");
 await dialog.getByRole("button",{name:"Confirm HP adjustment"}).tap();await expect(dialog).toHaveCount(0);await expect(hp(page)).toHaveAccessibleName(/18 plus 0 temporary/);
});

test("late HP confirmation cannot close a new editor or submit twice",async({page})=>{
 await mount(page);await page.evaluate(()=>{(window as unknown as {qaApplyDelay:number}).qaApplyDelay=900;});
 await hp(page).click();const dialog=page.getByRole("dialog",{name:"Hit points"});await dialog.getByRole("button",{name:"Decrease amount"}).click();
 const confirm=dialog.getByRole("button",{name:"Confirm HP adjustment"});
 await confirm.evaluate(el=>{(el as HTMLButtonElement).click();(el as HTMLButtonElement).click();});
 await expect.poll(()=>page.evaluate(()=>(window as unknown as {qaCommands:number}).qaCommands)).toBe(1);
 await dialog.getByRole("button",{name:"Close dialog"}).click();await hp(page).click();await expect(dialog).toBeVisible();
 await page.waitForTimeout(1000);await expect(dialog).toBeVisible();await expect(dialog.locator("output")).toHaveText("0");
 expect(await page.evaluate(()=>(window as unknown as {qaCommands:number}).qaCommands)).toBe(1);
});

test("polish: search and filters can be reset independently",async({page})=>{
 await mount(page);
 const search=page.getByRole("searchbox",{name:"Search skills"});
 await search.fill("acro");await expect(page.locator(".sc-m-skills li")).toHaveCount(1);
 await page.getByRole("button",{name:"Clear search",exact:true}).click();
 await expect(search).toHaveValue("");await expect(page.locator(".sc-m-skills li")).toHaveCount(18);
 await page.getByRole("button",{name:"Toggle filters",exact:true}).click();
 const filter=page.getByRole("combobox",{name:"Filter proficiency"});
 await filter.selectOption("trained");await expect(filter).toHaveValue("trained");
 await page.getByRole("button",{name:"Clear filters",exact:true}).click();
 await expect(filter).toHaveValue("all");
 await expect(page.locator(".sc-m-skills li")).toHaveCount(18);
});
test("polish: gesture starting on resource or condition control does not navigate",async({page})=>{
 await mount(page);await tab(page,"Effects").click();
 const control=page.locator("[data-mobile-page=effects] .sc-m-conditions button").first();await expect(control).toBeVisible();
 await control.evaluate(el=>{const b=el.getBoundingClientRect(),x=b.left+b.width/2,y=b.top+b.height/2;
  for(const [type,dx] of [["touchstart",0],["touchmove",-45],["touchend",-110]] as const){const point={identifier:1,target:el,clientX:x+dx,clientY:y};const event=new Event(type,{bubbles:true,cancelable:true});Object.defineProperties(event,{touches:{value:type==="touchend"?[]:[point]},changedTouches:{value:[point]}});el.dispatchEvent(event);}
 });
 await expect(tab(page,"Effects")).toHaveAttribute("aria-current","page");
 expect(await page.evaluate(()=>(window as unknown as {qaCommands:number}).qaCommands)).toBe(0);
});
test("polish: long spell reference retains description-first order and footer controls",async({page})=>{
 await mount(page);await tab(page,"Spells").click();
 const spell=page.getByRole("button",{name:/Arcane signal/}).first();await spell.click();const fold=spell.locator("..");
 await expect(fold.locator(".sc-c-detail-copy")).toBeVisible();await expect(fold.locator(".sc-c-detail-copy")).toContainText("Arcane signal reference.");
 await expect(fold.locator(".sc-c-entry-footer")).toBeVisible();
 await expect(fold.getByRole("group",{name:"Spell preparation"})).toBeVisible();
 await expect(fold.getByRole("button",{name:"Always Prepared",exact:true})).toBeVisible();
 await expect(fold.getByRole("button",{name:"Prepared",exact:true})).toHaveAttribute("aria-pressed","true");await expect(fold.getByRole("button",{name:"Always Prepared",exact:true})).toBeDisabled();
 const ordered=await fold.evaluate(el=>{const copy=el.querySelector(".sc-c-detail-copy"),facts=el.querySelector(".sc-m-reference-facts"),footer=el.querySelector(".sc-c-entry-footer");return !!copy&&!!footer&&Boolean(copy.compareDocumentPosition(footer)&Node.DOCUMENT_POSITION_FOLLOWING)&&(!facts||Boolean(copy.compareDocumentPosition(facts)&Node.DOCUMENT_POSITION_FOLLOWING));});
 expect(ordered).toBe(true);
 await expect(fold.getByText("Damage scope",{exact:true})).toHaveCount(0);
 await expect(fold.getByText("Equipped at import",{exact:true})).toHaveCount(0);
 for(const size of [{width:320,height:680},{width:844,height:390},{width:768,height:1024}]){
  await page.setViewportSize(size);await expect.poll(()=>page.locator(".sc-m-viewport").evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
 }
});

test("catalogue interrupted by a write resumes automatically on confirmed state",async({page})=>{
 await mount(page,false,false,0,500);
 const count=()=>page.evaluate(()=> (window as unknown as {qaReads:Record<string,number>}).qaReads[JSON.stringify({target:"catalog",part:"sections",offset:0})]??0);
 await expect.poll(count).toBe(1);
 await page.evaluate(()=> (window as unknown as {qaSetDisabled:(v:boolean)=>void}).qaSetDisabled(true));
 await page.waitForTimeout(600);
 await expect(page.getByRole("button",{name:"Retry character details",exact:true})).toHaveCount(0);
 await page.evaluate(()=> (window as unknown as {qaSetDisabled:(v:boolean)=>void}).qaSetDisabled(false));
 await expect.poll(count).toBe(2);
 await tab(page,"Character").click();await page.getByRole("button",{name:"Biography",exact:true}).click();await expect(page.getByText("Personal history.",{exact:true})).toBeVisible();
});

test("polish: rest confirmation has a modal fallback and can be cancelled",async({page})=>{
 await mount(page,true);
 await page.getByRole("button",{name:/Hit dice/}).first().click();
 await page.getByRole("dialog",{name:"Hit dice"}).getByRole("button",{name:"Short rest",exact:true}).click();
 const confirmation=page.getByRole("dialog",{name:"Confirm short rest"});await expect(confirmation).toBeVisible();
 await expect(confirmation).toHaveAttribute("aria-modal","true");await expect(page.locator(".sc-dialog-portal")).toBeVisible();
 await expect(confirmation.getByRole("button",{name:"Cancel",exact:true})).toBeFocused();
 await page.keyboard.press("Escape");await expect(confirmation).toHaveCount(0);await expect(page.locator(".sc-dialog-portal")).toHaveCount(0);
});

test("three canonical players: concurrent writes, durable restart and exact receipt recovery",async({page},info)=>{
 test.skip(info.project.name!=="chromium","Durable OPFS write/lock regression; physical Safari directory support is separate");
 test.setTimeout(180000);await page.goto("./");
 const report=await page.evaluate(async raw=>{const {exerciseCanonicalTable}=await import(/* @vite-ignore */new URL("tests/development/canonical-table-harness.ts",location.href).href) as typeof import("./canonical-table-harness");return exerciseCanonicalTable(raw);},fixture());
 expect(report).toMatchObject({changes:32,players:3,readers:1,projections:1,durableRestart:true,connectionRecovery:true});expect(report.checks).toBeGreaterThan(50);
 console.log("CANONICAL_TABLE_QA "+JSON.stringify(report));
});

test("long rest confirmation dispatches once and updates the local sheet",async({page})=>{
 await mount(page);await page.evaluate(()=>{(window as unknown as {qaApplyDelay:number}).qaApplyDelay=600;});
 await page.getByRole("button",{name:/Hit dice/i}).click();await page.getByRole("button",{name:"Long rest",exact:true}).click();
 const dialog=page.getByRole("dialog",{name:"Confirm long rest"}),confirm=dialog.getByRole("button",{name:"Apply rest",exact:true});
 await expect(confirm).toBeEnabled();await confirm.evaluate(el=>{(el as HTMLButtonElement).click();(el as HTMLButtonElement).click();});
 await expect.poll(()=>page.evaluate(()=>(window as unknown as {qaCommands:number}).qaCommands)).toBe(1);
 await expect(dialog).toHaveCount(0);await expect(hp(page)).toHaveAccessibleName(/27 plus 0 temporary/);
 expect(await page.evaluate(()=>(window as unknown as {qaCommands:number}).qaCommands)).toBe(1);
});

test("polish: nested inventory search opens matching path without changing ordinary folds",async({page})=>{
 await mount(page,false,false,0,15,true);await tab(page,"Inventory").click();
 const pane=page.locator("[data-mobile-page=inventory]"),pack=pane.getByRole("button",{name:/Travel pack/}),needle=pane.getByRole("button",{name:/Silver needle/});
 await expect(pack).toHaveAttribute("aria-expanded","false");
 await pane.getByRole("searchbox",{name:"Search inventory"}).fill("Silver needle");
 await expect(pack).toHaveAttribute("aria-expanded","true");
 await expect(needle).toBeVisible();
 await pane.getByRole("button",{name:"Clear search",exact:true}).click();
 await expect(pack).toHaveAttribute("aria-expanded","false");
});
test("polish: retry resumes failed fields and keeps already loaded spell description",async({page})=>{
 await mount(page);await page.evaluate(()=>{(window as unknown as {qaFailFields:number}).qaFailFields=1;});
 await tab(page,"Spells").click();
 const spell=page.getByRole("button",{name:/Arcane signal/}).first();await spell.click();const fold=spell.locator("..");
 await expect(fold.getByText("Injected reference outage",{exact:true})).toBeVisible();
 await expect(fold.locator(".sc-c-detail-copy")).toContainText("Arcane signal reference.");
 const count=(part:string)=>page.evaluate(k=>(window as unknown as {qaReads:Record<string,number>}).qaReads[k]??0,JSON.stringify({target:"entry",id:"SpellItem01",part,offset:0}));
 expect(await count("description")).toBe(1);await fold.getByRole("button",{name:"Retry details",exact:true}).click();
 await expect(fold.getByText("Injected reference outage",{exact:true})).toHaveCount(0);
 await expect.poll(()=>count("fields")).toBe(2);
 await expect(fold.getByRole("group",{name:"Spell preparation"})).toBeVisible();
 expect(await count("description")).toBe(1);
});
