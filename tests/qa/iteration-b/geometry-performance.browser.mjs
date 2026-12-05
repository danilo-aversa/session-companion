import {test,expect} from "@playwright/test";
import {cpus,totalmem,platform,arch} from "node:os";
import {performanceMap} from "./map-fixtures.mjs";
test("B actual browser 1000-element map parse/validate, five cold source samples",async({page,baseURL,browser},info)=>{
 await page.goto(baseURL);
 const raw=JSON.stringify(performanceMap());
 const samples=await page.evaluate(async({moduleUrl,raw})=>{
  const {validateMap,compileFloor}=await import(moduleUrl),out=[];
  for(let i=0;i<5;i++){
   const start=performance.now(),m=validateMap(JSON.parse(raw),"qa-perf");
   const time=performance.now()-start,t=performance.now(),scene=compileFloor(m,"floor"),compile=performance.now()-t;
   if(scene.elements.length!==1000)throw Error("Invalid benchmark fixture");
   out.push({parseValidate:time,compile});
  }
  return out;
 },{moduleUrl:new URL("src/domain/map/geometry.ts",baseURL).href,raw});
 const sorted=samples.map(x=>x.parseValidate).sort((a,b)=>a-b);
 const result={candidate:process.env.QA_CANDIDATE_SHA??"UNDECLARED",host:{platform:platform(),arch:arch(),cpu:cpus()[0]?.model,ramBytes:totalmem(),node:process.version},browser:info.project.name,browserVersion:browser.version(),elements:1000,bytes:Buffer.byteLength(raw),samples,medianParseValidate:sorted[2],method:"Browser monotonic parse+validate fresh JSON each sample, compile separately, no automation overhead."};
 await info.attach("b-geometry-performance.json",{body:JSON.stringify(result,null,2),contentType:"application/json"});console.log("QA_B_GEOMETRY "+JSON.stringify(result));expect(result.medianParseValidate).toBeLessThanOrEqual(1000);
});
