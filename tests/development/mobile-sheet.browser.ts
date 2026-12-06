import {test,expect,type Page} from "@playwright/test";
import {readFileSync} from "node:fs";
const fixture=()=>JSON.parse(readFileSync("fixtures/iteration-c/foundry-14.371-dnd5e-6.1.2.synthetic.json","utf8"));
async function mount(page:Page,fallback=false){
 const raw=fixture();raw.system.details={...(raw.system.details??{}),biography:{value:"<p>Personal history.</p>"},age:"24",trait:"Loyal companion."};raw.items[1].system.school="abj";
 await page.goto("./");
 await page.evaluate(async({raw,fallback})=>{
  if(fallback){Object.defineProperty(window,"ResizeObserver",{value:undefined,configurable:true});Object.defineProperty(Element.prototype,"animate",{value:undefined,configurable:true});Object.defineProperty(HTMLDialogElement.prototype,"showModal",{value:undefined,configurable:true});}
  const {mountMobileSheet}=await import(/* @vite-ignore */new URL("tests/development/mobile-sheet-harness.tsx",location.href).href) as typeof import("./mobile-sheet-harness");await mountMobileSheet(raw);
 },{raw,fallback});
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
 for(const width of [320,390,768]){await page.setViewportSize({width,height:844});for(const name of names){await tab(page,name).click();await expect(tab(page,name)).toHaveAttribute("aria-current","page");const overflow=await page.locator(".sc-m-viewport").evaluate(el=>el.scrollWidth-el.clientWidth);expect(overflow).toBeLessThanOrEqual(1);}}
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
