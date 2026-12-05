import {test,expect} from "@playwright/test";
import {cpus,totalmem,platform,arch,release} from "node:os";
import {sizedManifest,LIMIT} from "./fixtures.mjs";
const median=a=>[...a].sort((a,b)=>a-b)[Math.floor(a.length/2)];
const p95=a=>[...a].sort((a,b)=>a-b)[Math.ceil(a.length*.95)-1];
const payload={name:"qa-1mib.json",mimeType:"application/json",buffer:Buffer.from(sizedManifest(LIMIT))};
const importInput=p=>p.getByLabel("Adventure manifest (JSON)",{exact:true});
const nav=(p,name)=>p.getByRole("navigation",{name:"Main navigation"}).getByRole("button",{name,exact:true});
const waitReady=p=>p.waitForFunction(()=>document.querySelector("main")?.getAttribute("aria-busy")==="false"&&Array.from(document.querySelectorAll("input[type=file]")).some(e=>!e.disabled));
// Start on actual browser input/change, then sample the next rendering frame after observable UI state.
async function armMeasure(p,event,name,kind){
  await p.evaluate(({event,name,kind})=>{
    window.__qaPerf=new Promise((resolve,reject)=>{
      // Bound the missing-event path as well as the post-event render interval.
      const timer=setTimeout(()=>{document.removeEventListener(event,handle,true);reject(Error("QA measurement input event was not observed"));},15000);
      const handle=e=>{
        const target=e.target;
        const matches=kind==="import"?target instanceof HTMLInputElement&&target.type==="file":target instanceof Element&&((target.closest("button")?.getAttribute("aria-label")??target.closest("button")?.textContent)?.trim()===name);
        if(!matches)return;
        clearTimeout(timer);document.removeEventListener(event,handle,true);
        const start=performance.now();
        const sample=()=>{
          const heading=kind==="import"?document.querySelector('[aria-label="Adventure detail"] h2'):document.querySelector("main h1");
          if(heading?.textContent?.trim()===(kind==="navigation"&&name==="Library"?"Adventures":name)&&document.querySelector("main")?.getAttribute("aria-busy")==="false")requestAnimationFrame(()=>resolve(performance.now()-start));
          else if(performance.now()-start>15000)reject(Error("QA measurement state did not settle"));
          else requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      };
      document.addEventListener(event,handle,true);
    });
  },{event,name,kind});
}
async function readMeasurement(p){return p.evaluate(()=>window.__qaPerf);}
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
    await page.reload();await waitReady(page);loads.push(await page.evaluate(()=>performance.now()));
  }
  for(let i=0;i<5;i++){
    await armMeasure(page,"change","QA Second","import");
    await importInput(page).setInputFiles(payload);
    await page.getByRole("article",{name:"Adventure detail"}).getByRole("heading",{name:"QA Second",exact:true}).waitFor();
    await waitReady(page);imports.push(await readMeasurement(page));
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
    await armMeasure(page,"click",name,"navigation");
    await nav(page,name).click();
    await page.getByRole("heading",{name:name==="Library"?"Adventures":name,exact:true,level:1}).waitFor();
    interactions.push(await readMeasurement(page));
  }
  const result={candidate:process.env.QA_CANDIDATE_SHA??"UNDECLARED",host:{platform:platform(),arch:arch(),release:release(),cpu:cpus()[0]?.model,logicalCpus:cpus().length,ramBytes:totalmem(),node:process.version},browser:info.project.name,browserVersion:browser.version(),viewport:[1440,900],cache:"warm, controlled service worker",method:"Browser monotonic performance.now: navigation start to settled Library; actual change/click event capture to next animation frame after expected heading and settled state. Import uses exact byte fixture and actual IDB readback outside timing. No Playwright call overhead in action timings; frame boundary approximates rendered completion.",actions:"50 alternating Preferences/native Library navigation clicks; legacy import benchmark on explicit legacy route",loads,imports,interactions,medianLoad:median(loads),medianImport:median(imports),p95Interaction:p95(interactions),errors};
  await info.attach("raw-performance.json",{body:JSON.stringify(result,null,2),contentType:"application/json"});
  console.log(JSON.stringify(result));
  expect(errors).toEqual([]);
  expect(result.medianLoad).toBeLessThanOrEqual(2000);
  expect(result.medianImport).toBeLessThanOrEqual(1000);
  expect(result.p95Interaction).toBeLessThanOrEqual(100);
});
