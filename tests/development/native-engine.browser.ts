import {test,expect} from "@playwright/test";
import {readFile} from "node:fs/promises";
test("actual native IndexedDB import, conflict, reader persistence, backup and legacy isolation",async({page})=>{
 const bytes=await readFile("fixtures/iteration-a/lantern-vault.scadventure");
 await page.goto("./");
 const result=await page.evaluate(async({raw,modulePath,legacyPath})=>{
  const {openNativeLibrary}=await import(modulePath) as typeof import("../../src/data/native-library");
  const {openLibrary}=await import(legacyPath) as typeof import("../../src/data/library");
  const data=Uint8Array.from(atob(raw),c=>c.charCodeAt(0)),file=new File([data],"lantern-vault.scadventure"),key={id:"lantern-vault",revision:"r1"};
  const legacy=await openLibrary();let store=await openNativeLibrary();
  try{
   const legacyItem={schemaVersion:1,id:"legacy-kept",title:"Legacy preserved",summary:"Independent legacy"};
   await legacy.importManifest(JSON.stringify(legacyItem));
   const first=await store.importPackage(file);const repeated=await store.importPackage(file);
   const p={chapterId:"arrival",sectionId:"shore"};await store.setPosition(key,p);await store.toggleBookmark(key,p);
   const asset=await store.getAsset(key,"copper-seal"),url=URL.createObjectURL(asset);
   let dimensions:number[];try{const image=new Image();image.src=url;await image.decode();dimensions=[image.naturalWidth,image.naturalHeight];}finally{URL.revokeObjectURL(url);}
   const hits=await store.search(key,"copper seal");const backup=await store.exportBackup();
   store.close();store=await openNativeLibrary();
   const durable=await store.getReaderState(key);await store.remove(key,first.revision.digest);
   await store.restoreBackup(new File([Uint8Array.from(backup)],"native.scbackup"));
   const exported=await store.exportPackage(key),restored=await store.getReaderState(key);
   const equal=exported.length===data.length&&exported.every((v,i)=>v===data[i]);
   return {first:first.status,repeated:repeated.status,dimensions,hitCount:hits.length,durable,restored,equal,legacy:await legacy.list(),count:(await store.list()).length};
  }finally{store.close();legacy.close();}
 },{raw:bytes.toString("base64"),modulePath:"/session-companion/src/data/native-library.ts",legacyPath:"/session-companion/src/data/library.ts"});
 expect(result.first).toBe("imported");expect(result.repeated).toBe("unchanged");expect(result.dimensions).toEqual([96,64]);expect(result.hitCount).toBeGreaterThan(1);expect(result.restored).toEqual(result.durable);expect(result.equal).toBe(true);expect(result.count).toBe(1);expect(result.legacy.map(x=>x.id)).toEqual(["legacy-kept"]);
});
