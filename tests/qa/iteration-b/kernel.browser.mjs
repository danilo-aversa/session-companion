import {test,expect} from "@playwright/test";
import {independentKernelProbe} from "./kernel-cases.mjs";
import {independentClipperProbe} from "./clipper-probe.mjs";
test("B actual library and wrapper match Node on integer geometry and raw compiled output",async({page,baseURL},info)=>{
 await page.goto(baseURL);
 const result=await page.evaluate(async base=>{
  const kernel=await import(new URL("tests/qa/iteration-b/kernel-cases.mjs",base).href);
  const clipper=await import(new URL("tests/qa/iteration-b/clipper-probe.mjs",base).href);
  return {kernel:kernel.independentKernelProbe(),clipper:clipper.independentClipperProbe()};
 },baseURL);
 expect(result.kernel).toEqual(independentKernelProbe());expect(result.clipper).toEqual(independentClipperProbe());
 await info.attach("b-kernel-parity.json",{body:JSON.stringify({candidate:process.env.QA_CANDIDATE_SHA,browser:info.project.name,...result}),contentType:"application/json"});
});
