import {test, expect} from "@playwright/test";
import {storageScenario} from "./storage-scenario.mjs";
import {original, second} from "./fixtures.mjs";
// Run against a Vite development server on an isolated origin, never a user's library.
// QA_DEV_URL must point to the app base, including any repository subpath.
test("actual IndexedDB adapter: transactions, recovery and reload", async ({page})=>{
  const base=process.env.QA_DEV_URL;
  if (!base) throw new Error("Set QA_DEV_URL to an isolated Vite development server URL");
  await page.goto(base);
  const moduleUrl=new URL("src/data/library.ts",base.endsWith("/")?base:base+"/").href;
  const checks=await page.evaluate(storageScenario,{moduleUrl,original,second});
  expect(checks).toHaveLength(12);
  await page.reload();
  const ids=await page.evaluate(async url=>{
    const {openLibrary}=await import(url);
    const store=await openLibrary();
    try{return (await store.list()).map(x=>x.id);}finally{store.close();}
  },moduleUrl);
  expect(ids).toEqual(["qa-original","qa-second"]);
});
