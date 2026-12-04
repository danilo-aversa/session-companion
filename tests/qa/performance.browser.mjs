import {test,expect} from "@playwright/test";
import {performance} from "node:perf_hooks";
import {cpus,totalmem,platform,arch,release} from "node:os";
import {sizedManifest,LIMIT} from "./fixtures.mjs";
const median=a=>[...a].sort((a,b)=>a-b)[Math.floor(a.length/2)];
const p95=a=>[...a].sort((a,b)=>a-b)[Math.ceil(a.length*.95)-1];
const payload={name:"qa-1mib.json",mimeType:"application/json",buffer:Buffer.from(sizedManifest(LIMIT))};
const importInput=p=>p.getByLabel("Adventure manifest (JSON)",{exact:true});
const nav=(p,name)=>p.getByRole("navigation",{name:"Main navigation"}).getByRole("button",{name,exact:true});
const waitReady=p=>p.waitForFunction(()=>document.querySelector("main")?.getAttribute("aria-busy")==="false"&&Array.from(document.querySelectorAll("input[type=file]")).some(e=>!e.disabled));
async function measure(action){const start=performance.now();await action();return performance.now()-start;}
async function remove(p){
  await p.getByRole("article",{name:"Adventure detail"}).getByRole("button",{name:"Delete adventure",exact:true}).click();
  await p.getByRole("dialog",{name:"Delete adventure?"}).getByRole("button",{name:"Delete adventure",exact:true}).click();
  await p.getByText("Your library is empty.",{exact:true}).waitFor();await waitReady(p);
}
test("F11 raw warm-load/import/50 action performance samples",async({page,browser},info)=>{
  await page.setViewportSize({width:1440,height:900});
  const errors=[];page.on("pageerror",e=>errors.push(String(e)));
  const loads=[],imports=[],interactions=[];
  await page.goto("./#/library");await waitReady(page);
  await page.evaluate(async()=>{await navigator.serviceWorker.ready;});
  await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller))).toBe(true);
  for(let i=0;i<5;i++){
    loads.push(await measure(async()=>{await page.reload();await waitReady(page);}));
  }
  for(let i=0;i<5;i++){
    imports.push(await measure(async()=>{
      await importInput(page).setInputFiles(payload);
      await page.getByRole("article",{name:"Adventure detail"}).getByRole("heading",{name:"QA Second",exact:true}).waitFor();
      await waitReady(page);
    }));
    // Read through actual IndexedDB after commit, not part of measured interval.
    expect(await page.evaluate(()=>new Promise((resolve,reject)=>{
      const open=indexedDB.open("session-companion-local",1);
      open.onerror=()=>reject(open.error);
      open.onsuccess=()=>{
        const db=open.result,tx=db.transaction("adventures","readonly"),req=tx.objectStore("adventures").get("qa-boundary");
        req.onsuccess=()=>{const v=req.result;resolve(v?new TextEncoder().encode(JSON.stringify(v)).length:0);};
        req.onerror=()=>reject(req.error);tx.oncomplete=()=>db.close();tx.onabort=()=>db.close();
      };
    }))).toBe(LIMIT);
    await remove(page);
  }
  for(let i=0;i<50;i++){
    const name=i%2===0?"Preferences":"Library";
    interactions.push(await measure(async()=>{
      await nav(page,name).click();
      await page.getByRole("heading",{name,exact:true,level:1}).waitFor();
    }));
  }
  const result={candidate:process.env.QA_CANDIDATE_SHA??"UNDECLARED",host:{platform:platform(),arch:arch(),release:release(),cpu:cpus()[0]?.model,logicalCpus:cpus().length,ramBytes:totalmem(),node:process.version},browser:info.project.name,browserVersion:browser.version(),viewport:[1440,900],cache:"warm, controlled service worker",method:"Node monotonic wall-clock from Playwright action start to observable UI ready; includes automation overhead. Import uses exact byte fixture and actual IDB readback.",actions:"50 alternating Preferences/Library navigation clicks",loads,imports,interactions,medianLoad:median(loads),medianImport:median(imports),p95Interaction:p95(interactions),errors};
  await info.attach("raw-performance.json",{body:JSON.stringify(result,null,2),contentType:"application/json"});
  console.log(JSON.stringify(result));
  expect(errors).toEqual([]);
  expect(result.medianLoad).toBeLessThanOrEqual(2000);
  expect(result.medianImport).toBeLessThanOrEqual(1000);
  expect(result.p95Interaction).toBeLessThanOrEqual(100);
});
