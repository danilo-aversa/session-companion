import {test,expect} from "@playwright/test";
import {foundryActor} from "./foundry-fixtures.mjs";
test("C exact 1 MiB source import, normalize, commit; five independent archives",async({page},info)=>{
 await page.goto("./");
 const actor=foundryActor("caster");
 for(let i=0;i<150;i++)actor.items.push({_id:"qaItem"+String(i).padStart(10,"0"),name:"QA object "+i,type:"loot",system:{quantity:1,weight:{value:0.1,units:"lb"},description:{value:"",chat:""}}});
 const target=actor.items.at(-1).system.description;
 target.value="a".repeat(1048576-new TextEncoder().encode(JSON.stringify(actor)).length);
 const raw=JSON.stringify(actor);
 expect(new TextEncoder().encode(raw).length).toBe(1048576);
 const result=await page.evaluate(async raw=>{
  const {openCharacterStore}=await import(new URL("src/data/character-store.ts",document.baseURI).href);
  const store=await openCharacterStore(),times=[];
  for(let i=0;i<5;i++){
   const key={id:"qa-perf-"+i,revision:"r1"},file=new File([raw],"actor.json");
   const t=performance.now();
   const result=await store.importCharacter(file,{...key,rules:"2024"});
   times.push(performance.now()-t);
   if(result.record.source.items.length!==151)throw Error("fixture normalization count");
   if(new TextDecoder().decode(await store.exportOriginal(key))!==raw)throw Error("original bytes lost");
  }
  return {times,ua:navigator.userAgent,count:(await store.list()).length};
 },raw);
 expect(result.count).toBe(5);
 const median=[...result.times].sort((a,b)=>a-b)[2];
 await info.attach("character-import-timings.json",{body:JSON.stringify({...result,median,bytes:1048576},null,2),contentType:"application/json"});
 expect(median).toBeLessThanOrEqual(1000);
});
