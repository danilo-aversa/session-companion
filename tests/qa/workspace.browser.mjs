import {test,expect} from "@playwright/test";
import {readFile,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";
import {validateReferences} from "./visual-provenance.mjs";
import {original,second,backup,hostile,longTitle,invalidManifests,invalidBackups,sizedManifest,LIMIT} from "./fixtures.mjs";

const importControl=p=>p.getByLabel("Adventure manifest (JSON)",{exact:true});
const restoreControl=p=>p.getByLabel("Restore backup (JSON)",{exact:true});
const nav=(p,name)=>p.getByRole("navigation",{name:"Main navigation"}).getByRole("button",{name,exact:true});
const detail=p=>p.getByRole("article",{name:"Adventure detail"});
const list=p=>p.getByRole("region",{name:"Adventures"});
const file=(text,name="qa.json")=>({name,mimeType:"application/json",buffer:Buffer.from(text)});
const dialog=(p,name)=>p.getByRole("dialog",{name,exact:true});
async function ready(p){await expect(importControl(p)).toBeEnabled();await expect(p.locator("main")).toHaveAttribute("aria-busy","false");}
async function library(p){await p.evaluate(()=>{location.hash="#/library";});await ready(p);}
async function settings(p){await nav(p,"Preferences").click();await expect(p.getByRole("heading",{name:"Preferences",exact:true})).toBeVisible();}
async function storage(p){await settings(p);await p.getByRole("navigation",{name:"Preference categories"}).getByRole("button",{name:"Storage",exact:true}).click();await expect(restoreControl(p)).toBeEnabled();}
async function upload(p,text){await importControl(p).setInputFiles(file(text));}
async function seed(p,item=original){await ready(p);await upload(p,JSON.stringify(item));await expect(detail(p).getByRole("heading",{name:item.title,exact:true})).toBeVisible();}
async function exported(p){
  const button=p.getByRole("button",{name:"Export backup",exact:true});
  await expect(button).toBeEnabled();
  const [d]=await Promise.all([p.waitForEvent("download",{timeout:10000}),button.click()]);
  expect(await d.failure()).toBeNull();
  const path=await d.path();if(!path)throw Error("Download unavailable");
  return JSON.parse(await readFile(path,"utf8"));
}
// Independent read-only persistence oracle; never create or modify the database.
async function persisted(p){
  return p.evaluate(()=>new Promise((resolve,reject)=>{
    const opening=indexedDB.open("session-companion-local",1);
    opening.onupgradeneeded=()=>{opening.transaction.abort();};
    opening.onerror=()=>reject(opening.error);
    opening.onblocked=()=>reject(Error("QA database read blocked"));
    opening.onsuccess=()=>{
      const db=opening.result;
      try{
        const tx=db.transaction("adventures","readonly");
        const read=tx.objectStore("adventures").getAll();
        tx.oncomplete=()=>{db.close();resolve(read.result);};
        tx.onabort=()=>{db.close();reject(tx.error??Error("QA read aborted"));};
      }catch(error){db.close();reject(error);}
    };
  }));
}
async function restore(p,text,confirm=true){
  await storage(p);
  await restoreControl(p).setInputFiles(file(text,"qa-backup.json"));
  const d=dialog(p,"Replace local library?");
  await expect(d).toBeVisible();
  await d.getByRole("button",{name:confirm?"Restore backup":"Cancel",exact:true}).click();
  await expect(d).not.toBeVisible();
}
async function remove(p,confirm=true){
  const trigger=detail(p).getByRole("button",{name:"Delete adventure",exact:true});
  await trigger.click();
  const d=dialog(p,"Delete adventure?");
  await expect(d).toBeVisible();
  await d.getByRole("button",{name:confirm?"Delete adventure":"Cancel",exact:true}).click();
  await expect(d).not.toBeVisible();
}
let exceptions;
test.beforeEach(async({page})=>{
  exceptions=[];page.on("pageerror",e=>exceptions.push(String(e)));
  await page.goto("./?storage=browser-diagnostic#/library");await ready(page);
  await expect(list(page)).toContainText("Your library is empty.");
});
test.afterEach(()=>expect(exceptions,"Unhandled runtime exceptions").toEqual([]));

test("F01 UI round trip, cancel, delete, backup restore, deep link",async({page})=>{
  await seed(page);
  await expect(detail(page)).toContainText(original.summary);
  await expect(page).toHaveURL(/#\/library\/qa-original$/);
  await page.reload();await expect(detail(page)).toContainText(original.summary);
  const saved=await exported(page);expect(saved).toEqual(JSON.parse(backup([original])));
  await remove(page,false);await expect(detail(page)).toContainText(original.title);
  await remove(page);await expect(list(page)).toContainText("Your library is empty.");
  await restore(page,JSON.stringify(saved));await library(page);
  await list(page).getByRole("button",{name:new RegExp(original.title)}).click();
  await expect(detail(page)).toContainText(original.summary);
  await page.goto("./?storage=browser-diagnostic#/library/qa-original");await expect(detail(page)).toContainText(original.summary);
  await page.goto("./?storage=browser-diagnostic#/unknown");await expect(page.getByRole("region",{name:"Native adventures",exact:true})).toBeVisible();
});
test("F02 invalid manifests, duplicate, byte boundaries",async({page})=>{
  await seed(page);
  expect((await exported(page)).adventures).toEqual([original]);
  for(const [label,text] of [...invalidManifests,["duplicate",JSON.stringify({...original,title:"Should not replace"})]]){
    await test.step(label,async()=>{
      await upload(page,text);await expect(page.getByRole("alert")).toBeVisible();
      await ready(page);expect(await persisted(page)).toEqual([original]);
    });
  }
  await page.reload();await ready(page);
  expect(await persisted(page)).toEqual([original]);
  for(const char of ["x","é"]){
    const text=sizedManifest(LIMIT,char);
    await upload(page,text);await expect(detail(page)).toContainText("qa-boundary");
    const expected=JSON.parse(text);
    expect((await persisted(page)).find(a=>a.id==="qa-boundary")).toEqual(expected);
    const data=await exported(page);expect(data.adventures.find(a=>a.id==="qa-boundary")).toEqual(expected);
    await remove(page);await ready(page);expect(await persisted(page)).toEqual([original]);
  }
  expect((await exported(page)).adventures).toEqual([original]);
});
test("F03 invalid restores and cancellation preserve existing library",async({page})=>{
  await seed(page);await restore(page,backup([second]),false);
  expect((await exported(page)).adventures).toEqual([original]);
  for(const [label,text] of invalidBackups){
    await test.step(label,async()=>{
      await restore(page,text);await expect(page.getByRole("alert")).toBeVisible();
      expect((await exported(page)).adventures).toEqual([original]);
    });
  }
  await restore(page,backup([second]));expect((await exported(page)).adventures).toEqual([second]);
  await page.reload();await storage(page);
  expect((await exported(page)).adventures).toEqual([second]);
});
test("F04 transaction fails after clear and first add, original survives reload",async({page})=>{
  await seed(page);
  await page.evaluate(()=>{
    const add=IDBObjectStore.prototype.add;
    window.__qaWrites=0;
    IDBObjectStore.prototype.add=function(...args){
      if(++window.__qaWrites===2)throw new DOMException("QA injected quota failure","QuotaExceededError");
      return add.apply(this,args);
    };
  });
  await restore(page,backup([second,hostile]));
  await expect(page.getByRole("alert")).toBeVisible();
  expect(await page.evaluate(()=>window.__qaWrites)).toBe(2);
  expect((await exported(page)).adventures).toEqual([original]);
  await page.reload();await storage(page);
  expect((await exported(page)).adventures).toEqual([original]);
});
test("F04 storage open denial shows error without destructive recovery",async({page})=>{
  await seed(page);
  await page.addInitScript(()=>{
    if(sessionStorage.getItem("qa-open-denied"))return;
    sessionStorage.setItem("qa-open-denied","1");
    IDBFactory.prototype.open=function(){throw new DOMException("QA storage denied","SecurityError");};
  });
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("QA storage denied");
  await expect(importControl(page)).toBeDisabled();
  await page.getByRole("button",{name:"Retry storage connection",exact:true}).click();
  await expect(detail(page)).toContainText(original.summary);
  expect((await exported(page)).adventures).toEqual([original]);
});
test("F04 stale delete confirmation cannot erase another tab's replacement",async({page,context})=>{
  await seed(page);
  await detail(page).getByRole("button",{name:"Delete adventure",exact:true}).click();
  const confirmation=dialog(page,"Delete adventure?");
  await expect(confirmation).toBeVisible();
  const replacement={...original,title:"Updated in another tab",summary:"Preserve replacement."};
  const other=await context.newPage();
  try{
    await other.goto(page.url());await ready(other);
    await restore(other,backup([replacement]));
    expect(await persisted(other)).toEqual([replacement]);
    await confirmation.getByRole("button",{name:"Delete adventure",exact:true}).click();
    await expect(confirmation).not.toBeVisible();
    await expect(page.getByRole("alert")).toContainText(/changed|removed since confirmation/i);
    await expect(detail(page)).toContainText(replacement.title);
    expect(await persisted(page)).toEqual([replacement]);
    await page.reload();await expect(detail(page)).toContainText(replacement.summary);
    expect((await exported(page)).adventures).toEqual([replacement]);
    await remove(page);expect(await persisted(other)).toEqual([]);
  }finally{await other.close();}
});
test("F05 imported markup remains inert; no external request or dialog",async({page})=>{
  const dialogs=[],external=[];const origin=new URL(page.url()).origin;
  page.on("dialog",async d=>{dialogs.push(d.message());await d.dismiss();});
  page.on("request",r=>{if(/^https?:/.test(r.url())&&new URL(r.url()).origin!==origin)external.push(r.url());});
  await page.reload();await ready(page);
  await seed(page,hostile);
  await expect(detail(page)).toContainText(hostile.summary);
  await expect(detail(page).locator("script,img,iframe,object,embed")).toHaveCount(0);
  expect(dialogs).toEqual([]);expect(external).toEqual([]);
  expect((await exported(page)).adventures).toEqual([hostile]);
});
test("F06 offline emulation after controlled online load: full local round trip",async({page,context,browserName})=>{
  test.skip(browserName==="webkit","Playwright #42775: offline flag breaks even literal SW responses; independent actual origin-stop full local round trip runs on WebKit, and literal harness diagnostic records limitation. Physical offline Safari remains NOT_RUN.");
  await seed(page);
  await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
  await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  try{
    await page.reload();await expect(detail(page)).toContainText(original.title);
    const saved=await exported(page);
    await remove(page);await restore(page,JSON.stringify(saved));await library(page);
    await expect(list(page)).toContainText(original.title);
    await upload(page,JSON.stringify(second));await expect(detail(page)).toContainText(second.title);
    await page.reload();await expect(detail(page)).toContainText(second.title);
  }finally{await context.setOffline(false);}
});
test("F07 production gallery inaccessible; subpath and assets",async({page})=>{
  await page.goto("./?storage=browser-diagnostic#/gallery");await expect(page.getByRole("heading",{name:"Legacy library",exact:true})).toBeVisible();
  await expect(page.getByText("Production primitives")).toHaveCount(0);
  const resources=await page.evaluate(()=>performance.getEntriesByType("resource").map(x=>x.name));
  expect(resources.filter(x=>x.endsWith(".js")).length).toBeGreaterThan(0);
  for(const url of resources.filter(x=>/\.(js|css)$/.test(x)))expect(new URL(url).pathname).toContain("/session-companion/");
});
for(const [name,width,height] of [["desktop",1440,900],["tablet",820,1180],["phone",390,844]]){
  test("F08/F09 "+name+" responsive, focus, touch targets, theme, capture",async({page,browser},info)=>{
    await page.setViewportSize({width,height});await page.emulateMedia({reducedMotion:"reduce"});
    const records=[];
    const comparing=process.env.QA_VISUAL_MODE==="compare";
    const base=fileURLToPath(new URL("./visual-baselines/",import.meta.url));
    const referenceRoot=resolve(process.env.QA_VISUAL_REFERENCE_ROOT??base);
    let review;
    if(comparing){
      // The reference root may be an extracted artifact, but approval and
      // byte inventory must always be committed in this candidate's repository.
      review=JSON.parse(await readFile(resolve(base,"review.json"),"utf8"));
      await validateReferences(review,referenceRoot);
      expect(review.environments[info.project.name]).toEqual({browserVersion:browser.version(),node:process.version,platform:process.platform,arch:process.arch});
    }
    const selected=async(modalOpen=false)=>{
      await expect(page).toHaveURL(/#\/library\/qa-long$/);
      // The background of a native modal is intentionally inaccessible. In that
      // state inspect its rendered DOM; outside the modal assert accessible names.
      const article=modalOpen?page.locator('article[aria-label="Adventure detail"]'):detail(page);
      const heading=modalOpen?article.locator("h2"):article.getByRole("heading",{name:longTitle.title,exact:true});
      const deleteButton=modalOpen?article.locator('button[aria-label="Delete adventure"]'):article.getByRole("button",{name:"Delete adventure",exact:true});
      const row=modalOpen?page.locator(".sc-list-item[aria-current=true]"):list(page).getByRole("button",{name:new RegExp(longTitle.title)});
      await expect(heading).toBeVisible();await expect(heading).toHaveText(longTitle.title);
      await expect(article.getByText(longTitle.summary,{exact:true})).toBeVisible();
      await expect(deleteButton).toBeEnabled();await expect(row).toHaveAttribute("aria-current","true");
      await expect(row.locator(".sc-list-title")).toHaveText(longTitle.title);
      await expect(row.locator(".sc-list-title")).toHaveAttribute("title",longTitle.title);
      await expect(row.getByText(longTitle.id,{exact:true})).toBeVisible();
      const bounds=await row.evaluate(el=>{
        const title=el.querySelector(".sc-list-title"),id=el.querySelector(".sc-meta"),list=el.closest(".sc-list");
        const r=el.getBoundingClientRect(),t=title.getBoundingClientRect(),i=id.getBoundingClientRect(),l=list.getBoundingClientRect();
        return {titleHeight:t.height,lineHeight:parseFloat(getComputedStyle(title).lineHeight),idInside:i.top>=r.top&&i.bottom<=r.bottom&&i.left>=r.left&&i.right<=r.right,rowInside:r.top>=l.top+5&&r.bottom<=l.bottom-5};
      });
      expect(bounds.titleHeight).toBeLessThanOrEqual(2*bounds.lineHeight+1);
      expect(bounds.idInside).toBe(true);expect(bounds.rowInside).toBe(true);
    };
    async function assertState(state){
      const dark=state.startsWith("dark-"),prefs=state.endsWith("-settings");
      await expect(page.locator(".sc-theme")).toHaveAttribute("data-theme",dark?"dark":"light");
      await expect(page.locator("main")).toHaveAttribute("aria-busy","false");
      await expect(page.locator("footer")).toContainText("Offline assets ready");
      if(prefs){
        await expect(page).toHaveURL(/#\/settings$/);
        await expect(page.getByRole("heading",{name:"Preferences",exact:true})).toBeVisible();
        await expect(page.getByRole("navigation",{name:"Preference categories"}).getByRole("button",{name:"Appearance",exact:true})).toHaveAttribute("aria-current","page");
        // The single footer readiness signal remains authoritative in Minimal Polish.
        await expect(page.getByText("Offline assets ready",{exact:true})).toHaveCount(1);
        await expect(page.getByRole("button",{name:dark?"Slate · Dark":"Paper · Light",exact:true})).toHaveAttribute("aria-pressed","true");
        await expect(detail(page)).toHaveCount(0);
      }else if(state==="light-empty"){
        await expect(page).toHaveURL(/#\/library$/);
        await expect(list(page)).toContainText("Your library is empty.");
        await expect(page.getByText("Your library is empty.",{exact:true})).toHaveCount(1);
        await expect(detail(page)).toHaveCount(0);
      }else{
        await selected(state==="light-confirm");
      }
      if(state==="light-confirm"){
        await expect(dialog(page,"Delete adventure?")).toBeVisible();
        const d=dialog(page,"Delete adventure?");
        await expect(d.getByRole("button",{name:"Cancel"})).toBeFocused();
        await expect(d.locator(".sc-confirm-title")).toHaveText(longTitle.title);
        await expect(d.locator(".sc-confirm-title")).toHaveAttribute("title",longTitle.title);
        await expect(d.getByText("ID: "+longTitle.id,{exact:true})).toBeInViewport();
        await expect(d.getByText("This cannot be undone without a backup.",{exact:true})).toBeInViewport();
        await expect(d.getByRole("button",{name:"Delete adventure",exact:true})).toBeInViewport();
        const lines=await d.locator(".sc-confirm-title").evaluate(el=>({height:el.getBoundingClientRect().height,lineHeight:parseFloat(getComputedStyle(el).lineHeight)}));
        expect(lines.height).toBeLessThanOrEqual(lines.lineHeight*3+1);
      }else await expect(page.getByRole("dialog")).toHaveCount(0);
      if(state==="light-error")await expect(page.getByRole("alert")).toContainText(/invalid JSON/i);
      else await expect(page.getByRole("alert")).toHaveCount(0);
    }
    const measure=()=>page.evaluate(async()=>{
      await document.fonts.ready;
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const root=document.documentElement;
      const targets=[...document.querySelectorAll("button:not(:disabled),input[type=file]:not(:disabled)")].filter(e=>e.getClientRects().length);
      return {width:innerWidth,height:innerHeight,documentWidth:Math.max(root.scrollWidth,document.body.scrollWidth),documentHeight:Math.max(root.scrollHeight,document.body.scrollHeight),scrollX,scrollY,small:targets.map(e=>({label:e.textContent,w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height})).filter(e=>e.w<44||e.h<44)};
    });
    async function stableLayout(){
      // Full-page capture includes the document, not only its current viewport.
      // Firefox intentionally keeps the newly focused heading scrolled into view
      // (observed stable y=647). Do not fight the browser's focus behavior.
      // Require stable real geometry and bounded, recorded scroll coordinates.
      let previous=null,current;
      await expect.poll(async()=>{
        current=await measure();
        const stable=previous!==null&&JSON.stringify(current)===JSON.stringify(previous);
        previous=current;
        return {stable,metrics:current};
      },{message:"settled fonts, dimensions and actual scroll position"}).toMatchObject({stable:true});
      expect(current.width).toBe(width);expect(current.height).toBe(height);
      expect(current.documentWidth).toBeLessThanOrEqual(width+1);
      expect(current.scrollX).toBe(0);
      expect(current.scrollY).toBeGreaterThanOrEqual(0);
      expect(current.scrollY).toBeLessThanOrEqual(Math.max(0,current.documentHeight-current.height)+1);
      expect(current.small).toEqual([]);
      return current;
    }
    const capture=async state=>{
      await assertState(state);
      const metrics=await stableLayout();
      const filename=name+"-"+state+".png";
      const capturePath=info.outputPath(filename);
      const options={fullPage:true,animations:"disabled",scale:"css"};
      const bytes=await page.screenshot({...options,path:capturePath});
      expect(bytes.subarray(0,8).toString("hex")).toBe("89504e470d0a1a0a");
      const pngWidth=bytes.readUInt32BE(16),pngHeight=bytes.readUInt32BE(20);
      expect(pngWidth).toBe(Math.max(metrics.width,metrics.documentWidth));
      expect(pngHeight).toBe(Math.max(metrics.height,metrics.documentHeight));
      await assertState(state);
      const after=await measure();
      expect(after.documentHeight).toBe(metrics.documentHeight);
      expect(after.documentWidth).toBe(metrics.documentWidth);
      expect(after.scrollX).toBe(metrics.scrollX);
      expect(after.scrollY).toBe(metrics.scrollY);
      await info.attach(filename,{path:capturePath,contentType:"image/png"});
      const sha256=createHash("sha256").update(bytes).digest("hex");
      records.push({file:filename,sha256,width:pngWidth,height:pngHeight,metrics,state});
      if(comparing){
        const key=info.project.name+"/"+filename;
        const entry=review.references[key];
        expect(pngWidth).toBe(entry.width);expect(pngHeight).toBe(entry.height);
        expect(metrics.scrollX).toBe(entry.scrollX);expect(metrics.scrollY).toBe(entry.scrollY);
        await expect(page).toHaveScreenshot(filename,{...options,maxDiffPixelRatio:review.approval.maxDiffPixelRatio});
      }
    };
    try{
      await capture("light-empty");
      await seed(page,longTitle);await expect(page.getByText("Adventure imported.",{exact:true})).toBeVisible();await capture("light-detail-long-title");
      const trigger=detail(page).getByRole("button",{name:"Delete adventure",exact:true});
      await trigger.focus();await page.keyboard.press("Enter");
      const d=dialog(page,"Delete adventure?");
      await expect(d.getByRole("button",{name:"Cancel"})).toBeFocused();
      await capture("light-confirm");
      await page.keyboard.press("Escape");await expect(d).not.toBeVisible();await expect(trigger).toBeFocused();
      await upload(page,"{");await expect(page.getByRole("alert")).toBeVisible();await capture("light-error");
      await settings(page);await capture("light-settings");
      await page.getByRole("button",{name:"Slate · Dark",exact:true}).click();
      await capture("dark-settings");await page.reload();
      await expect(page.locator(".sc-theme")).toHaveAttribute("data-theme","dark");
      await library(page);await list(page).getByRole("button",{name:new RegExp(longTitle.title)}).click();
      await selected();
      await trigger.scrollIntoViewIfNeeded();await expect(trigger).toBeInViewport();
      await page.locator("footer").scrollIntoViewIfNeeded();await expect(page.locator("footer")).toBeInViewport();
      await capture("dark-detail-long-title");
      expect(records).toHaveLength(7);
      // Verify accessible clamping is presentation-only; the exact record survives.
      expect((await exported(page)).adventures).toEqual([longTitle]);
    }finally{
      const data={candidate:process.env.QA_CANDIDATE_SHA??"UNDECLARED",browser:info.project.name,browserVersion:browser.version(),node:process.version,platform:process.platform,arch:process.arch,viewport:name,records};
      const manifestPath=info.outputPath("visual-capture-manifest.json");
      await writeFile(manifestPath,JSON.stringify(data,null,2));
      await info.attach("visual-capture-manifest.json",{path:manifestPath,contentType:"application/json"});
      console.log("QA_VISUAL "+JSON.stringify(data));
    }
  });
}

test("F04 list read failure has explicit retry and preserves committed data",async({page})=>{
  await seed(page);
  await page.addInitScript(()=>{
    const getAll=IDBObjectStore.prototype.getAll;
    let first=true;
    IDBObjectStore.prototype.getAll=function(...args){
      if(first&&this.name==="adventures"){first=false;throw new DOMException("QA injected read failure","UnknownError");}
      return getAll.apply(this,args);
    };
  });
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("QA injected read failure");
  await page.getByRole("button",{name:"Retry library load",exact:true}).click();
  await expect(detail(page)).toContainText(original.summary);
  expect((await exported(page)).adventures).toEqual([original]);
});
test("F04 import write failure leaves old data; retry after failure succeeds",async({page})=>{
  await seed(page);
  await page.evaluate(()=>{
    const add=IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add=function(){
      IDBObjectStore.prototype.add=add;
      throw new DOMException("QA injected write failure","QuotaExceededError");
    };
  });
  await upload(page,JSON.stringify(second));
  await expect(page.getByRole("alert")).toBeVisible();
  expect((await exported(page)).adventures).toEqual([original]);
  await upload(page,JSON.stringify(second));
  await expect(detail(page)).toContainText(second.summary);
  expect((await exported(page)).adventures).toEqual([original,second]);
});
test("F04 preference denial is nonblocking and does not erase IDB",async({page})=>{
  await seed(page);
  await page.addInitScript(()=>{
    const get=Storage.prototype.getItem,set=Storage.prototype.setItem;
    Storage.prototype.getItem=function(key){if(key==="session-companion:theme:v1")throw new DOMException("QA preference denial","SecurityError");return get.call(this,key);};
    Storage.prototype.setItem=function(key,value){if(key==="session-companion:theme:v1")throw new DOMException("QA preference denial","QuotaExceededError");return set.call(this,key,value);};
  });
  await page.reload();
  await expect(page.getByText(/Theme preference storage is unavailable/)).toBeVisible();
  await expect(detail(page)).toContainText(original.summary);
  await settings(page);await page.getByRole("button",{name:"Slate · Dark",exact:true}).click();
  await expect(page.locator(".sc-theme")).toHaveAttribute("data-theme","dark");
  await expect(page.getByText(/Theme preference could not be saved/)).toBeVisible();
  expect((await exported(page)).adventures).toEqual([original]);
});
test("F05 service worker cache contains app assets only, not imported content",async({page})=>{
  await seed(page);
  await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
  await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller))).toBe(true);
  const items=await page.evaluate(async()=>{
    const result=[];
    for(const key of await caches.keys()){
      const cache=await caches.open(key);
      for(const request of await cache.keys()){
        const response=await cache.match(request);
        if(new URL(request.url).pathname==="/session-companion/authoring-kit.zip"){
          const bytes=await response.arrayBuffer(),digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
          result.push({key,url:request.url,digest,bytes:bytes.byteLength});
        }else result.push({key,url:request.url,text:await response.text()});
      }
    }
    return result;
  });
  expect(items.length).toBeGreaterThan(0);
  for(const item of items){
    const u=new URL(item.url);
    expect(u.origin).toBe(new URL(page.url()).origin);
    if(u.pathname==="/session-companion/authoring-kit.zip"){
      // The exact generated public kit is a build asset, never a user import.
      const built=await readFile(resolve("dist/authoring-kit.zip"));
      expect(u.search).toBe("");expect(item.bytes).toBe(built.byteLength);expect(item.digest).toBe(createHash("sha256").update(built).digest("hex"));
      continue;
    }
    expect(u.pathname).toMatch(/^\/session-companion\/(?:index\.html|assets\/[^?]+)$/);
    expect(item.text).not.toContain(original.summary);
    expect(item.text).not.toContain(original.id);
  }
});
test("F06 first launch offline in fresh context is not falsely usable",async({browser,page})=>{
  const fresh=await browser.newContext({offline:true});
  try {
    const other=await fresh.newPage();
    try{await other.goto(new URL("./?storage=browser-diagnostic#/library",page.url()).href,{timeout:10000});}catch{/* expected network failure on an uncached origin */}
    await expect(importControl(other)).toHaveCount(0);
  }finally{await fresh.close();}
});

test("F10 gzip sizes of actually requested initial JS/CSS",async({page},info)=>{
  // beforeEach has opened a clean Library and awaited actual UI/data readiness.
  const urls=await page.evaluate(()=>[...new Set(performance.getEntriesByType("resource").map(x=>x.name).filter(url=>/\.(?:js|css)$/.test(new URL(url).pathname)))]);
  const files=[];
  for(const url of urls){
    expect(new URL(url).origin).toBe(new URL(page.url()).origin);
    const response=await page.request.get(url);
    expect(response.ok()).toBe(true);
    const bytes=await response.body();
    const {gzipSync}=await import("node:zlib");
    files.push({path:new URL(url).pathname,rawBytes:bytes.byteLength,gzipBytes:gzipSync(bytes).byteLength});
  }
  expect(files.some(x=>x.path.endsWith(".js"))).toBe(true);
  const js=files.filter(x=>x.path.endsWith(".js")).reduce((n,x)=>n+x.gzipBytes,0);
  const css=files.filter(x=>x.path.endsWith(".css")).reduce((n,x)=>n+x.gzipBytes,0);
  await info.attach("initial-bundle.json",{body:JSON.stringify({files,js,css},null,2),contentType:"application/json"});
  expect(js).toBeLessThanOrEqual(250*1024);expect(css).toBeLessThanOrEqual(60*1024);
});

test("FND-QA-03 malformed UTF-8 manifest and restore reject without replacing valid data",async({page})=>{
  await seed(page);
  const bytes=Buffer.concat([Buffer.from('{"schemaVersion":1,"id":"qa-invalid-utf8","title":"'),Buffer.from([0xc3,0x28]),Buffer.from('","summary":"Synthetic"}')]);
  const raw={name:"qa-malformed.json",mimeType:"application/json",buffer:bytes};
  await importControl(page).setInputFiles(raw);
  await expect(page.getByRole("alert")).toContainText(/UTF-8/i);
  expect((await exported(page)).adventures).toEqual([original]);
  await storage(page);
  const wrapped=Buffer.concat([Buffer.from('{"schemaVersion":1,"kind":"session-companion-backup","adventures":['),bytes,Buffer.from(']}')]);
  await restoreControl(page).setInputFiles({...raw,buffer:wrapped});
  const d=dialog(page,"Replace local library?");
  await expect(d).toBeVisible();
  await d.getByRole("button",{name:"Restore backup",exact:true}).click();
  await expect(d).not.toBeVisible();
  await expect(page.getByRole("alert")).toContainText(/UTF-8/i);
  expect((await exported(page)).adventures).toEqual([original]);
  await page.reload();await expect(restoreControl(page)).toBeEnabled();
  expect((await exported(page)).adventures).toEqual([original]);
  await library(page);
  const valid={...second,title:"É 中 😀 \ufffd"};
  const bom=Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),Buffer.from(JSON.stringify(valid))]);
  await importControl(page).setInputFiles({...raw,buffer:bom});
  await expect(detail(page).getByRole("heading",{name:valid.title,exact:true})).toBeVisible();
  expect((await exported(page)).adventures).toEqual([original,valid]);
});
test("F03 library count boundary preserves the full portable backup",async({page})=>{
  const items=Array.from({length:1000},(_,i)=>({...original,id:"qa-"+String(i).padStart(4,"0"),title:"Record "+i}));
  await restore(page,backup(items));await library(page);
  expect((await exported(page)).adventures).toEqual(items);
  await upload(page,JSON.stringify(second));
  await expect(page.getByRole("alert")).toBeVisible();
  expect((await exported(page)).adventures).toEqual(items);
  await page.reload();await ready(page);
  expect((await exported(page)).adventures).toEqual(items);
});

test("F08 long Unicode summary preview, full expansion, semantics and portable fidelity",async({page})=>{
  const summary="A😀é中".repeat(1500);
  const item={...original,summary};
  await seed(page,item);
  const article=detail(page);
  const preview=article.getByRole("region",{name:"Summary preview",exact:true});
  const toggle=article.getByRole("button",{name:"Show full summary",exact:true});
  await expect(toggle).toHaveAttribute("aria-expanded","false");
  await expect(preview.locator(".sc-summary")).toHaveText(Array.from(summary).slice(0,4096).join(""));
  expect(await toggle.getAttribute("aria-controls")).toBe(await preview.getAttribute("id"));
  await expect(preview).toHaveAttribute("tabindex","0");
  await toggle.focus();await page.keyboard.press("Enter");
  const full=article.getByRole("region",{name:"Full summary",exact:true});
  await expect(full.locator(".sc-summary")).toHaveText(summary);
  const collapse=article.getByRole("button",{name:"Collapse summary",exact:true});
  await expect(collapse).toHaveAttribute("aria-expanded","true");
  await expect(collapse).toBeFocused();
  await collapse.click();await expect(preview.locator(".sc-summary")).toHaveText(Array.from(summary).slice(0,4096).join(""));
  expect((await exported(page)).adventures).toEqual([item]);
  await page.reload();await expect(preview).toBeVisible();
  expect((await exported(page)).adventures).toEqual([item]);
});
