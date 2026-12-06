import {test,expect} from "@playwright/test";
import {readFile,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {key,packageBytes,packageCases,publicMarker} from "./adventure-fixtures.mjs";
import {original as legacy} from "../fixtures.mjs";
const views=[["desktop",1440,900],["tablet",820,1180],["phone",390,844]];
const title="The Clockwork Archive",raw=packageBytes();
const invalid=packageCases().find(x=>x.id==="broken-entity-reference").bytes;
const input=p=>p.getByLabel("Adventure package (.scadventure)",{exact:true});
const collection=p=>p.getByRole("region",{name:"Native adventures",exact:true});
const doc=p=>p.getByRole("article",{name:"Adventure reader",exact:true});
const actions=p=>p.getByRole("group",{name:"Reader actions",exact:true});
const nav=p=>p.getByRole("navigation",{name:"Main navigation",exact:true});
const btn=(p,name)=>p.getByRole("button",{name,exact:true});
const uploaded=(p,bytes,name="qa-clockwork.scadventure")=>input(p).setInputFiles({name,mimeType:"application/zip",buffer:bytes});
const heading=(p,name)=>expect(doc(p).getByRole("heading",{name,exact:true})).toBeVisible();
async function capture(page,info,evidence,state){
 await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
 const metrics=await page.evaluate(()=>{
  const scope=document.querySelector(".sc-theme"),modal=document.querySelector("dialog[open]");
  const controls=[...scope.querySelectorAll("button:not(:disabled),input:not(:disabled),select:not(:disabled)")].filter(e=>e.getClientRects().length&&(!modal||modal.contains(e))).map(e=>{
   const r=e.getBoundingClientRect();return {name:e.getAttribute("aria-label")??e.textContent.trim(),w:r.width,h:r.height};
  });
  return {theme:scope.getAttribute("data-theme"),width:innerWidth,height:innerHeight,documentWidth:document.documentElement.scrollWidth,documentHeight:document.documentElement.scrollHeight,scrollY:scrollY,controls,heading:document.querySelector("main h1")?.textContent,reader:document.querySelector('[aria-label="Adventure reader"] h2')?.textContent,hash:location.hash};
 });
 expect(metrics.documentWidth,"horizontal document overflow "+state).toBeLessThanOrEqual(metrics.width+1);
 for(const c of metrics.controls){expect(c.w,state+" "+c.name).toBeGreaterThanOrEqual(44);expect(c.h,state+" "+c.name).toBeGreaterThanOrEqual(44);}
 const path=info.outputPath(state+".png");await page.screenshot({path,fullPage:true,animations:"disabled",scale:"css"});
 const png=await readFile(path);expect(png.readUInt32BE(16)).toBe(metrics.width);
 expect(png.readUInt32BE(20)).toBe(Math.max(metrics.height,metrics.documentHeight));
 evidence.states.push({state,...metrics,pngSha256:createHash("sha256").update(png).digest("hex"),pngWidth:png.readUInt32BE(16),pngHeight:png.readUInt32BE(20)});
 await info.attach(state+".png",{path,contentType:"image/png"});
}
for(const [viewport,width,height] of views)for(const theme of ["light","dark"]){
 test("A08 "+viewport+" "+theme+" real Reader/Reference/import/export/restore/accessibility",async({page,browser},info)=>{
  const evidence={candidate:process.env.QA_CANDIDATE_SHA??"UNDECLARED",browser:info.project.name,browserVersion:browser.version(),viewport,theme,states:[],errors:[],externalRequests:[]};
  const base=new URL(info.project.use.baseURL??"http://127.0.0.1:4173/session-companion/");
  page.on("pageerror",e=>evidence.errors.push(String(e)));
  page.on("request",r=>{const u=new URL(r.url());if(/^https?:$/.test(u.protocol)&&u.origin!==base.origin)evidence.externalRequests.push(r.url());});
  await page.addInitScript(()=>{
   const c=URL.createObjectURL.bind(URL),r=URL.revokeObjectURL.bind(URL);window.__qaAssets={created:[],revoked:[]};
   URL.createObjectURL=b=>{const url=c(b);window.__qaAssets.created.push({url,type:b.type,size:b.size});return url;};
   URL.revokeObjectURL=url=>{window.__qaAssets.revoked.push(url);return r(url);};
  });
  try{
   await page.setViewportSize({width,height});await page.emulateMedia({reducedMotion:"reduce"});
   await page.goto("./?storage=browser-diagnostic#/library");
   const legacyInput=page.getByLabel("Adventure manifest (JSON)",{exact:true});
   await expect(legacyInput).toBeEnabled();
   await legacyInput.setInputFiles({name:"qa-legacy.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(legacy))});
   await expect(page.getByRole("article",{name:"Adventure detail",exact:true})).toContainText(legacy.title);
   if(theme==="dark"){await btn(nav(page),"Preferences").click();await btn(page,"Slate · Dark").click();}
   await page.goto("./?storage=browser-diagnostic#/adventures");await expect(input(page)).toBeEnabled();
   await expect(page.locator(".sc-theme")).toHaveAttribute("data-theme",theme);
   await expect(page.getByRole("heading",{name:"No adventure packages",exact:true})).toBeVisible();await capture(page,info,evidence,"empty");
   await uploaded(page,invalid,"broken.scadventure");
   const alert=page.getByRole("alert");await expect(alert).toContainText("REFERENCE");await expect(alert).toContainText("chapters/arrival.md");
   await expect(collection(page)).not.toContainText(title);await capture(page,info,evidence,"validation-error");
   await uploaded(page,raw);await expect(collection(page).getByRole("heading",{name:title,exact:true})).toBeVisible();await capture(page,info,evidence,"library");
   await btn(collection(page),"Open reader").click();await heading(page,"The courtyard");
   await expect(doc(page)).toContainText(publicMarker);
   await expect(doc(page).getByRole("region",{name:"Read aloud",exact:true})).toContainText("The brass door opens");
   await expect(doc(page).getByRole("region",{name:"DM note",exact:true})).toContainText("DM only");
   await expect(doc(page).getByRole("table")).toBeVisible();
   await expect(doc(page).locator("pre code")).toContainText("<script>");
   await expect(doc(page).locator("script,iframe,object,embed")).toHaveCount(0);
   const img=doc(page).getByRole("img",{name:"Public seal",exact:true});
   await img.scrollIntoViewIfNeeded();
   await expect.poll(()=>img.evaluate(e=>e.complete&&e.naturalWidth===2&&e.naturalHeight===2)).toBe(true);
   const imageURL=await img.getAttribute("src");expect(imageURL).toMatch(/^blob:/);
   await capture(page,info,evidence,"reader-public");
   const mark=btn(actions(page),"Add bookmark");await mark.focus();await page.keyboard.press("Space");
   await expect(btn(actions(page),"Remove bookmark")).toHaveAttribute("aria-pressed","true");
   const toc=btn(page,"Contents");if(await toc.getAttribute("aria-expanded")==="false")await toc.click();
   await expect(page.getByRole("navigation",{name:"Chapters and sections"})).toContainText("Hidden ledger");
   await capture(page,info,evidence,"toc-bookmarks");
   const linkedSeals=doc(page).getByRole("link",{name:"Copper seal",exact:true});await expect(linkedSeals).toHaveCount(2);const link=linkedSeals.first();await link.focus();await page.keyboard.press("Enter");
   const entity=page.getByRole("article",{name:"Entity detail",exact:true});
   await expect(entity.getByRole("heading",{name:"Copper seal",exact:true})).toBeVisible();
   await expect(entity.getByRole("region",{name:"Backlinks",exact:true})).toContainText("Gate");
   await capture(page,info,evidence,"entity-backlinks");
   await btn(page,"Close reference panel").click();await expect(link).toBeFocused();
   await btn(actions(page),"Search adventure").click();
   await page.getByRole("searchbox",{name:"Search adventure",exact:true}).fill("copper");
   await page.getByRole("combobox",{name:/^Search scope/}).selectOption("entity");
   await page.getByRole("combobox",{name:/^Entity type/}).selectOption("clue");
   const results=page.getByRole("list",{name:"Search results",exact:true});
   await expect(results.getByRole("listitem")).toHaveCount(1);await expect(results).toContainText("Copper seal");
   await capture(page,info,evidence,"search");
   await page.getByRole("searchbox",{name:"Search adventure",exact:true}).fill("unmatched-qa-zzzz");
   await expect(page.getByText("No results.",{exact:true})).toBeVisible();
   await btn(page,"Close reference panel").click();
   await doc(page).getByRole("link",{name:"Gate",exact:true}).click();await heading(page,"Gate");
   await expect(doc(page).getByRole("region",{name:"Check",exact:true})).toContainText("DM only");
   await expect(doc(page).getByRole("region",{name:"Encounter",exact:true})).toContainText("DM only");
   await expect(doc(page).getByRole("region",{name:"Handout",exact:true})).toBeVisible();
   await expect.poll(()=>page.evaluate(url=>window.__qaAssets.revoked.includes(url),imageURL)).toBe(true);
   await capture(page,info,evidence,"reader-check");
   // Navigate to private section through actual TOC, not a fake view.
   if(await toc.getAttribute("aria-expanded")==="false")await toc.click();
   await page.getByRole("navigation",{name:"Chapters and sections"}).getByRole("button",{name:"Hidden ledger",exact:true}).click();
   await heading(page,"Hidden ledger");await expect(doc(page)).toContainText("QA_PRIVATE_SECTION_741");
   await expect(doc(page).getByRole("region",{name:"Handout",exact:true})).toContainText("DM only");
   await expect(doc(page).getByRole("region",{name:"Secret",exact:true})).toContainText("DM only");
   await capture(page,info,evidence,"reader-private");
   // Resume after real navigation away and reload; position and bookmark durable.
   await btn(nav(page),"Adventures").click();await btn(collection(page),"Open reader").click();await heading(page,"Hidden ledger");
   await page.reload();await heading(page,"Hidden ledger");
   await expect(page.getByRole("region",{name:"Bookmarks",exact:true})).toContainText("The courtyard");
   await btn(nav(page),"Adventures").click();
   const downloadPromise=page.waitForEvent("download");await btn(collection(page),"Export adventure").click();
   const download=await downloadPromise;expect(await download.failure()).toBeNull();
   const downloaded=info.outputPath("exported.scadventure");await download.saveAs(downloaded);expect(await readFile(downloaded)).toEqual(raw);
   const backupPromise=page.waitForEvent("download");await btn(page,"Export native backup").click();
   const backup=await backupPromise;expect(await backup.failure()).toBeNull();const backupPath=info.outputPath("native.scbackup");await backup.saveAs(backupPath);
   await btn(collection(page),"Delete revision").click();
   const del=page.getByRole("dialog",{name:"Delete revision?",exact:true});
   await expect(btn(del,"Cancel")).toBeFocused();await expect(del).toContainText(key.revision);await expect(del).toContainText("cannot be undone without a backup");
   await capture(page,info,evidence,"delete-confirm");
   await page.keyboard.press("Escape");await expect(del).toHaveCount(0);await expect(btn(collection(page),"Delete revision")).toBeFocused();
   await btn(collection(page),"Delete revision").click();await btn(del,"Delete revision").click();
   await expect(page.getByRole("heading",{name:"No adventure packages",exact:true})).toBeVisible();
   await page.getByLabel("Native backup (.scbackup)",{exact:true}).setInputFiles(backupPath);
   const restore=page.getByRole("dialog",{name:"Replace native library?",exact:true});
   await expect(btn(restore,"Cancel")).toBeFocused();await expect(restore).toContainText("Legacy manifests are unaffected");
   await capture(page,info,evidence,"restore-confirm");
   await btn(restore,"Restore native backup").click();
   await expect(collection(page).getByRole("heading",{name:title,exact:true})).toBeVisible();
   await btn(collection(page),"Open reader").click();await heading(page,"Hidden ledger");
   await btn(page,"Legacy library").click();await expect(page.getByRole("region",{name:"Adventures",exact:true})).toContainText(legacy.title);
   expect(evidence.errors).toEqual([]);expect(evidence.externalRequests).toEqual([]);
  }finally{
   const path=info.outputPath("iteration-a-visual-evidence.json");await writeFile(path,JSON.stringify(evidence,null,2));await info.attach("iteration-a-visual-evidence.json",{path,contentType:"application/json"});
  }
 });
}
