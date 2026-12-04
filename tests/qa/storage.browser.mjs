import {test, expect} from "@playwright/test";
import {storageScenario} from "./storage-scenario.mjs";
import {original, second} from "./fixtures.mjs";
// Run against a Vite development server on an isolated origin, never a user's library.
// QA_DEV_URL must point to the app base, including any repository subpath.
test("actual IndexedDB adapter: transactions, recovery and reload", async ({page,baseURL})=>{
  const base=baseURL;
  if (!base) throw new Error("Missing isolated development baseURL");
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

test("F04 separate IndexedDB connections serialize duplicate and independent writes",async({page,baseURL})=>{
  if(!baseURL)throw Error("Missing isolated development baseURL");
  await page.goto(baseURL);
  const moduleUrl=new URL("src/data/library.ts",baseURL.endsWith("/")?baseURL:baseURL+"/").href;
  const result=await page.evaluate(async({moduleUrl,original,second})=>{
    const {openLibrary}=await import(moduleUrl);
    const a=await openLibrary(),b=await openLibrary();
    const stringify=JSON.stringify;
    const variant={...original,title:"Competing title"};
    const third={...second,id:"qa-third",title:"Third"};
    try{
      const attempts=await Promise.allSettled([a.importManifest(stringify(original)),b.importManifest(stringify(variant))]);
      const winners=attempts.filter(x=>x.status==="fulfilled").map(x=>x.value);
      const failures=attempts.filter(x=>x.status==="rejected").map(x=>x.reason?.name);
      const afterDuplicate=await a.list();
      const different=await Promise.allSettled([a.importManifest(stringify(second)),b.importManifest(stringify(third))]);
      const afterDistinct=await b.list();
      // Competing operations must have a serializable outcome, never a partial restore.
      const replacement={schemaVersion:1,kind:"session-companion-backup",adventures:[second]};
      const extra={...original,id:"qa-race"};
      const race=await Promise.allSettled([a.restoreBackup(stringify(replacement)),b.importManifest(stringify(extra))]);
      const finalA=await a.list(),finalB=await b.list();
      return {winners,failures,afterDuplicate,different:different.map(x=>x.status),afterDistinct,race:race.map(x=>x.status),finalA,finalB,extra};
    }finally{a.close();b.close();}
  },{moduleUrl,original,second});
  expect(result.winners).toHaveLength(1);
  expect(result.failures).toEqual(["ImportError"]);
  expect(result.afterDuplicate).toEqual(result.winners);
  expect(result.different).toEqual(["fulfilled","fulfilled"]);
  expect(result.afterDistinct.map(x=>x.id).sort()).toEqual(["qa-original","qa-second","qa-third"]);
  expect(result.race).toEqual(["fulfilled","fulfilled"]);
  expect(result.finalA).toEqual(result.finalB);
  const ids=result.finalA.map(x=>x.id).sort();
  expect([["qa-second"],["qa-race","qa-second"]]).toContainEqual(ids);
  expect(result.finalA.find(x=>x.id===second.id)).toEqual(second);
  if(ids.includes("qa-race"))expect(result.finalA.find(x=>x.id==="qa-race")).toEqual(result.extra);
  await page.reload();
  const after=await page.evaluate(async url=>{
    const {openLibrary}=await import(url);const store=await openLibrary();
    try{return await store.list();}finally{store.close();}
  },moduleUrl);
  expect(after).toEqual(result.finalA);
});
