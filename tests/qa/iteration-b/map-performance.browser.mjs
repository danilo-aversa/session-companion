import {test,expect} from "@playwright/test";
import {cpus,totalmem,platform,arch} from "node:os";
import {mappedPerformancePackage,key} from "./package-fixtures.mjs";
const median=a=>[...a].sort((a,b)=>a-b)[Math.floor(a.length/2)];
const p95=a=>[...a].sort((a,b)=>a-b)[Math.ceil(a.length*.95)-1];
const plan=p=>p.getByRole("img",{name:"Map plan",exact:true});
const projected=p=>p.getByRole("img",{name:"Projected map",exact:true});
const button=(p,name)=>p.getByRole("button",{name,exact:true});
async function arm(page,label,target){
 await page.evaluate(({label,target})=>{
  window.__qaMapMeasure=new Promise((resolve,reject)=>{
   const timeout=setTimeout(()=>{document.removeEventListener("click",handler,true);reject(Error("QA missing interaction"));},15000);
   function handler(e){
    const b=e.target instanceof Element?e.target.closest("button"):null;
    if(!b||(b.getAttribute("aria-label")??b.textContent.trim())!==label)return;
    clearTimeout(timeout);document.removeEventListener("click",handler,true);
    const start=performance.now(),before=document.querySelector('[aria-label="Map plan"]')?.getAttribute("viewBox");
    window.__qaMapClickEpoch=performance.timeOrigin+start;
    if(target==="send"){resolve(window.__qaMapClickEpoch);return;}
    let mutationMs=null,observedMs=null;
    const svg=document.querySelector('[aria-label="Map plan"]');
    const observer=new MutationObserver(()=>{if(mutationMs===null&&svg?.getAttribute("viewBox")!==before)mutationMs=performance.now()-start;});
    if(svg)observer.observe(svg,{attributes:true,attributeFilter:["viewBox"]});
    const observe=()=>{
     const now=document.querySelector('[aria-label="Map plan"]')?.getAttribute("viewBox");
     if(now&&now!==before){observedMs=performance.now()-start;requestAnimationFrame(()=>{const total=performance.now()-start;observer.disconnect();window.__qaCameraPhase={mutationMs,observedMs,total};resolve(total);});}
     else if(performance.now()-start>15000){observer.disconnect();reject(Error("Camera did not change"));}
     else requestAnimationFrame(observe);
    };requestAnimationFrame(observe);
   }
   document.addEventListener("click",handler,true);
  });
 },{label,target});
}
test("B production 1000-element first usable render and 50 pan/zoom/projection actions",async({page,browser},info)=>{
 await page.setViewportSize({width:1440,height:900});await page.goto("./?storage=browser-diagnostic#/adventures");
 const input=page.getByLabel("Adventure package (.scadventure)",{exact:true});await expect(input).toBeEnabled();
 const raw=mappedPerformancePackage();await input.setInputFiles({name:"qa-map-perf.scadventure",mimeType:"application/zip",buffer:raw});
 await expect(button(page,"Open reader")).toBeEnabled();
 const route="./?storage=browser-diagnostic#/adventures/"+key.id+"/perf/map/qa-perf/floor/hall",loads=[],interactions=[],projectionSamples=[],cameraPhases=[];
 for(let i=0;i<5;i++){
  await page.goto(route);await page.reload();await expect(plan(page)).toBeVisible();
  await page.waitForFunction(()=>document.querySelector('[aria-label="Map plan"]')?.querySelectorAll("path").length>=1000);
  loads.push(await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>r(performance.now())))));
 }
 // Measure actual click to render frame. Alternating zoom avoids hitting clamp.
 for(let i=0;i<50;i++){
  const name=i%2?"Zoom out":"Zoom in";await arm(page,name,"camera");await button(page,name).click();
  interactions.push(await page.evaluate(()=>window.__qaMapMeasure));cameraPhases.push({direction:name,...await page.evaluate(()=>window.__qaCameraPhase)});
 }
 const regions=page.getByRole("region",{name:"Reveal regions"});
 await regions.getByRole("button",{name:/^Hall/}).click();await button(regions,"Reveal region").click();await expect(button(regions,"Hide region")).toBeEnabled();
 const open=page.waitForEvent("popup");await button(page,"Open projection").click();const popup=await open;
 try{
  await button(page,"Send to projection").click();await button(page,"Show projection").click();await expect(projected(popup)).toBeVisible();
  for(let i=0;i<50;i++){
   await button(page,i%2?"Zoom out":"Zoom in").click();
   await popup.evaluate(()=>{
    const svg=document.querySelector('[aria-label="Projected map"]'),before=svg?.getAttribute("viewBox");
    window.__qaProjectionMeasure=new Promise((resolve,reject)=>{
     const start=performance.now();
     const observe=()=>{
      const next=document.querySelector('[aria-label="Projected map"]')?.getAttribute("viewBox");
      if(next&&next!==before)requestAnimationFrame(()=>resolve(performance.timeOrigin+performance.now()));
      else if(performance.now()-start>15000)reject(Error("Projection camera did not change"));else requestAnimationFrame(observe);
     };requestAnimationFrame(observe);
    });
   });
   await arm(page,"Send to projection","send");await button(page,"Send to projection").click();
   const started=await page.evaluate(()=>window.__qaMapMeasure),ended=await popup.evaluate(()=>window.__qaProjectionMeasure);
   expect(ended-started).toBeGreaterThanOrEqual(0);projectionSamples.push(ended-started);
  }
 }finally{await popup.close();}
 const result={candidate:process.env.QA_CANDIDATE_SHA??"UNDECLARED",host:{platform:platform(),arch:arch(),cpu:cpus()[0]?.model,ramBytes:totalmem(),node:process.version},browser:info.project.name,browserVersion:browser.version(),fixtureElements:1000,viewport:[1440,900],loads,interactions,projectionSamples,cameraPhases,medianFirstRender:median(loads),p95Interaction:p95(interactions),p95Projection:p95(projectionSamples),method:"Browser monotonic navigation start to SVG 1000+ paths and next frame; actual click to changed map viewBox + next frame; same-browser timeOrigin+now across actual sender and popup render frame. No Playwright call overhead in action timings."};
 await info.attach("b-map-performance.json",{body:JSON.stringify(result,null,2),contentType:"application/json"});console.log("QA_B_MAP_PERF "+JSON.stringify(result));
 expect(result.medianFirstRender).toBeLessThanOrEqual(1000);expect(result.p95Interaction).toBeLessThanOrEqual(100);expect(result.p95Projection).toBeLessThanOrEqual(200);
});
