import {test,expect} from "@playwright/test";
import {cpus,totalmem,platform,arch} from "node:os";
import {performancePackage,key} from "./adventure-fixtures.mjs";
const median=a=>[...a].sort((a,b)=>a-b)[Math.floor(a.length/2)];
const p95=a=>[...a].sort((a,b)=>a-b)[Math.ceil(a.length*.95)-1];
test("A09 actual browser service 5 MiB import plus index and 50 cached queries",async({page,baseURL,browser},info)=>{
 await page.goto(baseURL);
 const packageData=performancePackage();expect(packageData.length).toBe(5*1024*1024);
 const data=await page.evaluate(async({url,payload,key})=>{
  const {openNativeLibrary}=await import(url);
  const bytes=Uint8Array.from(atob(payload),c=>c.charCodeAt(0));
  const file=new File([bytes],"performance.scadventure");
  const k={...key,revision:"perf"},imports=[],queries=[],sizes=[];
  const s=await openNativeLibrary();
  try{
   for(let i=0;i<5;i++){
    const start=performance.now(),result=await s.importPackage(file);
    if(result.status!=="imported")throw Error("Nonfresh import");
    const hits=await s.search(k,"copper lantern");
    if(!hits.length)throw Error("Index not available");
    imports.push(performance.now()-start);
    const exported=await s.exportPackage(k);sizes.push(exported.length);
    if(exported.length!==bytes.length||!exported.every((v,i)=>v===bytes[i]))throw Error("Performance import altered bytes");
    if(i<4)await s.remove(k,result.revision.digest);
   }
   for(let i=0;i<50;i++){
    const query=i%2?"copper":"lantern",t=performance.now(),hits=await s.search(k,query);
    queries.push(performance.now()-t);if(!hits.length)throw Error("Cached query result missing");
   }
   return {imports,queries,sizes};
  }finally{s.close();}
 },{url:new URL("src/data/native-library.ts",baseURL).href,payload:packageData.toString("base64"),key});
 const result={candidate:process.env.QA_CANDIDATE_SHA??"UNDECLARED",host:{platform:platform(),arch:arch(),cpu:cpus()[0]?.model,ramBytes:totalmem(),node:process.version},browser:info.project.name,browserVersion:browser.version(),fixtureBytes:packageData.length,method:"Actual browser NativeStore import/commit + first indexed search, from browser performance.now. File construction outside timing, exact exported bytes checked outside timing. 50 real cached queries, no automation/debounce overhead.",...data,medianImportIndex:median(data.imports),p95Query:p95(data.queries)};
 await info.attach("a-service-performance.json",{body:JSON.stringify(result,null,2),contentType:"application/json"});console.log("QA_A_SERVICE_PERF "+JSON.stringify(result));
 expect(data.sizes).toEqual(Array(5).fill(packageData.length));expect(result.medianImportIndex).toBeLessThanOrEqual(2000);expect(result.p95Query).toBeLessThanOrEqual(100);
});
