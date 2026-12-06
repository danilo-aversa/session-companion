import {test,expect} from "@playwright/test";
import {nativeCharacter,scope} from "./character-fixtures.mjs";
test("C 50 actual resource interactions and five cached sheet loads",async({page},info)=>{
 await page.goto("./?storage=browser-diagnostic#/characters");
 await page.getByLabel("Character JSON",{exact:true}).setInputFiles({name:"caster.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(nativeCharacter("caster")))});
 await page.getByRole("button",{name:"Open character sheet",exact:true}).click();
 await page.getByLabel("Session ID",{exact:true}).fill(scope.sessionId);
 await page.getByRole("button",{name:"Open session copy",exact:true}).click();
 const hp=page.getByRole("textbox",{name:"HP",exact:true});
 await expect(hp).toHaveValue("23");
 const loads=[];
 for(let i=0;i<5;i++){
  const t=Date.now();await page.reload();await expect(hp).toBeEnabled();await expect(hp).toHaveValue("23");loads.push(Date.now()-t);
 }
 const interactions=[];
 for(let i=0;i<50;i++){
  const increase=i%2===1,expected=increase?"23":"22",button=page.getByRole("button",{name:increase?"Increase HP":"Decrease HP",exact:true});
  await expect(button).toBeEnabled();
  await page.evaluate(({increase,expected})=>{
   const label=increase?"Increase HP":"Decrease HP";
   window.__qaMeasuredHP=new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error("HP action timeout")),10000);
    function start(event){
     const control=event.target.closest?.("button");
     if(control?.getAttribute("aria-label")!==label)return;
     document.removeEventListener("click",start,true);
     const t=performance.now();
     function frame(){if(document.querySelector(".sc-c-hp input")?.value===expected){requestAnimationFrame(()=>{clearTimeout(timer);resolve(performance.now()-t)});return}requestAnimationFrame(frame)}
     requestAnimationFrame(frame);
    }
    document.addEventListener("click",start,true);
   });
  },{increase,expected});
  await button.click();
  const measured=await page.evaluate(()=>window.__qaMeasuredHP);
  interactions.push(measured);
  await expect(hp).toHaveValue(expected);
 }
 const phases=await page.evaluate(()=>Object.fromEntries([...new Set(performance.getEntriesByType("measure").filter(e=>e.name.startsWith("sc-ui:")).map(e=>e.name))].map(name=>{const values=performance.getEntriesByName(name,"measure").map(e=>e.duration).sort((a,b)=>a-b);return [name,{n:values.length,p50:values[Math.ceil(values.length*.5)-1],p95:values[Math.ceil(values.length*.95)-1],samples:values}]})));
 const median=[...loads].sort((a,b)=>a-b)[2],p95=[...interactions].sort((a,b)=>a-b)[Math.ceil(interactions.length*.95)-1];
 const result={candidate:process.env.QA_CANDIDATE_SHA??"UNDECLARED",browser:info.project.name,loads,interactions,median,p95,phases,userAgent:await page.evaluate(()=>navigator.userAgent),viewport:page.viewportSize()};
 await info.attach("character-sheet-timings.json",{body:JSON.stringify(result,null,2),contentType:"application/json"});console.log("QA_C_SHEET_PERF "+JSON.stringify(result));
 expect(median).toBeLessThanOrEqual(1000);expect(p95).toBeLessThanOrEqual(100);
});
