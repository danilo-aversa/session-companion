import {test,expect} from "@playwright/test";
import {nativeCharacter,scope} from "./character-fixtures.mjs";
test("C 50 actual resource interactions and five cached sheet loads",async({page},info)=>{
 await page.goto("./#/characters");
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
  const measured=await page.evaluate(({increase,expected})=>new Promise((resolve,reject)=>{
   const button=[...document.querySelectorAll("button")].find(b=>b.getAttribute("aria-label")===(increase?"Increase HP":"Decrease HP"));
   if(!button||button.disabled){reject(Error("missing enabled HP control"));return}
   const input=()=>document.querySelector(".sc-c-hp input");
   const t=performance.now();button.click();
   function frame(){if(input()?.value===expected){requestAnimationFrame(()=>resolve(performance.now()-t));return}if(performance.now()-t>10000){reject(Error("HP action timeout"));return}requestAnimationFrame(frame)}
   requestAnimationFrame(frame);
  }),{increase,expected});
  interactions.push(measured);
  await expect(hp).toHaveValue(expected);
 }
 const median=[...loads].sort((a,b)=>a-b)[2],p95=[...interactions].sort((a,b)=>a-b)[Math.ceil(interactions.length*.95)-1];
 await info.attach("character-sheet-timings.json",{body:JSON.stringify({loads,interactions,median,p95,userAgent:await page.evaluate(()=>navigator.userAgent),viewport:page.viewportSize()},null,2),contentType:"application/json"});
 expect(median).toBeLessThanOrEqual(1000);expect(p95).toBeLessThanOrEqual(100);
});
