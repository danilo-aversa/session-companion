import {test,expect} from "@playwright/test";
import {cpus,totalmem,platform,arch} from "node:os";
import {packageBytes,key} from "./adventure-fixtures.mjs";
const p95=a=>[...a].sort((a,b)=>a-b)[Math.ceil(a.length*.95)-1];
test("A09 actual production Reader navigation 50 real clicks",async({page,browser},info)=>{
 const errors=[];page.on("pageerror",e=>errors.push(String(e)));
 await page.setViewportSize({width:1440,height:900});await page.goto("./?storage=browser-diagnostic#/adventures");
 const input=page.getByLabel("Adventure package (.scadventure)",{exact:true});
 await expect(input).toBeEnabled();await input.setInputFiles({name:"qa-clockwork.scadventure",mimeType:"application/zip",buffer:packageBytes()});
 await page.getByRole("button",{name:"Open reader",exact:true}).click();
 const document=page.getByRole("article",{name:"Adventure reader",exact:true});
 await expect(document.getByRole("heading",{name:"The courtyard",exact:true})).toBeVisible();
 const actions=page.getByRole("group",{name:"Reader actions",exact:true}),samples=[];
 for(let i=0;i<50;i++){
  const name=i%2?"Previous section":"Next section",target=i%2?"The courtyard":"Hidden ledger";
  await page.evaluate(({name,target})=>{
   window.__qaAReaderPerf=new Promise((resolve,reject)=>{
    const startTimer=setTimeout(()=>{document.removeEventListener("click",handle,true);reject(Error("QA click missing"));},15000);
    function handle(e){
     const button=e.target instanceof Element?e.target.closest("button"):null;
     if(!button||(button.getAttribute("aria-label")??button.textContent.trim())!==name)return;
     clearTimeout(startTimer);document.removeEventListener("click",handle,true);
     const start=performance.now();
     const observe=()=>{
      const title=document.querySelector('[aria-label="Adventure reader"] h2')?.textContent?.trim();
      if(title===target)requestAnimationFrame(()=>resolve(performance.now()-start));
      else if(performance.now()-start>15000)reject(Error("Reader destination missing"));else requestAnimationFrame(observe);
     };
     requestAnimationFrame(observe);
    }
    document.addEventListener("click",handle,true);
   });
  },{name,target});
  await actions.getByRole("button",{name,exact:true}).click();
  await expect(document.getByRole("heading",{name:target,exact:true})).toBeVisible();
  samples.push(await page.evaluate(()=>window.__qaAReaderPerf));
 }
 const result={candidate:process.env.QA_CANDIDATE_SHA??"UNDECLARED",host:{platform:platform(),arch:arch(),cpu:cpus()[0]?.model,ramBytes:totalmem(),node:process.version},browser:info.project.name,browserVersion:browser.version(),viewport:[1440,900],fixtureKey:key,method:"Actual production button click captured in browser to next rendering frame after destination section heading; excludes Playwright overhead. 50 alternating previous/next actions.",samples,p95Navigation:p95(samples),errors};
 await info.attach("a-reader-performance.json",{body:JSON.stringify(result,null,2),contentType:"application/json"});console.log("QA_A_READER_PERF "+JSON.stringify(result));
 expect(errors).toEqual([]);expect(result.p95Navigation).toBeLessThanOrEqual(100);
});
