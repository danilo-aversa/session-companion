import {test,expect} from "@playwright/test";
import {key,start,next,packageBytes,packageCases} from "./adventure-fixtures.mjs";
import {as64,hash,independentBackup,invalidBackups,backupRecords} from "./backup-fixtures.mjs";
import {original as legacy} from "../fixtures.mjs";
const fixture=packageBytes(),r2={...key,revision:"r2"};
const second=packageBytes({revision:"r2",title:"The Clockwork Archive II"});
const conflicting=packageBytes({title:"Conflicting authored revision"});
const malformed=packageCases().find(x=>x.id==="broken-entity-reference").bytes;
const other=packageBytes({revision:"r3",title:"Third revision"});
const goodBackup=independentBackup();
const badBackups=invalidBackups().map(x=>({id:x.id,bytes:as64(x.bytes)}));
const payload={key,r2,start,next,legacy,fixture:as64(fixture),second:as64(second),conflicting:as64(conflicting),malformed:as64(malformed),other:as64(other),goodBackup:as64(goodBackup),badBackups,expectedDigest:hash(fixture),secondDigest:hash(second)};
const routeURL=(base,p)=>new URL(p,base.endsWith("/")?base:base+"/").href;
test("A07 actual IndexedDB: immutable revisions, local assets, reader state, backup rollback, legacy isolation",async({page,baseURL},info)=>{
 await page.goto(baseURL);
 const result=await page.evaluate(async({moduleUrl,legacyUrl,p})=>{
  const {openNativeLibrary}=await import(moduleUrl),{openLibrary}=await import(legacyUrl);
  const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  const file=s=>{const b=bytes(s);return new File([b], "fixture.scadventure",{type:"application/zip"});};
  const check=(v,m)=>{if(!v)throw Error(m);};
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const rejected=async(f,code)=>{try{await f();}catch(e){if(code)check(e.diagnostic?.code===code,"Expected "+code+" got "+(e.diagnostic?.code??String(e)));return e.diagnostic?.code??e.name;}throw Error("Expected rejection "+code);};
  const equalBytes=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
  let store=await openNativeLibrary(),legacyStore=await openLibrary();
  const checks=[];
  try{
   await legacyStore.importManifest(JSON.stringify(p.legacy));
   check((await store.list()).length===0,"Native not empty");
   const first=await store.importPackage(file(p.fixture));
   check(first.status==="imported"&&first.revision.digest===p.expectedDigest,"First import identity/digest");
   check((await store.importPackage(file(p.fixture))).status==="unchanged","Reimport identical bytes not idempotent");
   await rejected(()=>store.importPackage(file(p.conflicting)),"REVISION_CONFLICT");
   await rejected(()=>store.importPackage(file(p.malformed)),"REFERENCE");
   check((await store.list()).length===1,"Rejected imports changed library");
   check(equalBytes(await store.exportPackage(p.key),bytes(p.fixture)),"Original package bytes not preserved");
   checks.push("immutable-import");
   await store.importPackage(file(p.second));check((await store.list()).length===2,"Revision overwrite");
   await store.setPosition(p.key,p.next);await store.toggleBookmark(p.key,p.start);await store.toggleBookmark(p.key,p.next);
   await store.setPosition(p.r2,p.start);await store.toggleBookmark(p.r2,p.start);
   await rejected(()=>store.setPosition(p.key,{chapterId:"vault",sectionId:"absent"}),"POSITION");
   check(same(await store.getReaderState(p.key),{position:p.next,bookmarks:[p.start,p.next]}),"Reader state mismatch");
   check(same(await store.getReaderState(p.r2),{position:p.start,bookmarks:[p.start]}),"Revision state bleed");
   const blob=await store.getAsset(p.key,"seal-image");
   check(blob.type==="image/png"&&blob.size>0,"Invalid asset");
   const url=URL.createObjectURL(blob);try{const image=new Image();image.src=url;await image.decode();check(image.naturalWidth===2&&image.naturalHeight===2,"Actual local image decode");}finally{URL.revokeObjectURL(url);}
   check((await store.search(p.key,"copper",{kind:"entity",entityType:"clue"})).some(h=>h.entity?.id==="seal"),"Filtered search failed");
   check((await store.backlinks(p.key,{type:"clue",id:"seal"})).some(h=>h.chapterId==="vault"),"Backlink missing");
   checks.push("reader-state-assets-search");
   store.close();store=await openNativeLibrary();
   check(same(await store.getReaderState(p.key),{position:p.next,bookmarks:[p.start,p.next]}),"State not durable after close/reopen");
   const exported=await store.exportBackup(),before=await store.list(),beforeState=await store.getReaderState(p.key);
   for(const c of p.badBackups){await rejected(()=>store.restoreBackup(file(c.bytes)));check(same(await store.list(),before)&&same(await store.getReaderState(p.key),beforeState),"Invalid backup mutated old state "+c.id);}
   checks.push("invalid-backup-atomic");
   // Real IDB rollback: restore clears both stores, adds first records, then fails second metadata insertion.
   const add=IDBObjectStore.prototype.add;let calls=0;
   IDBObjectStore.prototype.add=function(...args){if(this.name==="revisions"&&++calls===2)throw new DOMException("QA injected failure after clear and first record","QuotaExceededError");return add.apply(this,args);};
   try{await rejected(()=>store.restoreBackup(file(p.goodBackup)));}finally{IDBObjectStore.prototype.add=add;}
   check(calls===2,"Fault did not reach actual second metadata insert");
   check(same(await store.list(),before)&&same(await store.getReaderState(p.key),beforeState)&&equalBytes(await store.exportPackage(p.key),bytes(p.fixture)),"Partial restore survived aborted transaction");
   checks.push("real-transaction-rollback");
   await rejected(()=>store.remove(p.key,"0".repeat(64)),"REVISION_CONFLICT");
   await store.remove(p.key,p.expectedDigest);check((await store.list()).length===1,"Delete failed");
   await store.restoreBackup(new File([exported],"backup.scbackup"));
   check(same(await store.list(),before)&&same(await store.getReaderState(p.key),beforeState),"Backup roundtrip state mismatch");
   check(equalBytes(await store.exportPackage(p.key),bytes(p.fixture))&&equalBytes(await store.exportPackage(p.r2),bytes(p.second)),"Backup original bytes mismatch");
   check(same(await legacyStore.list(),[p.legacy]),"Native operations modified legacy DB");
   checks.push("backup-roundtrip-legacy");
   // Actual cross-connection conflict; ensure one original wins, no duplicate.
   const peer=await openNativeLibrary();
   try{
    await store.remove(p.key,p.expectedDigest);
    const race=await Promise.allSettled([store.importPackage(file(p.fixture)),peer.importPackage(file(p.conflicting))]);
    check(race.filter(x=>x.status==="fulfilled").length===1&&race.filter(x=>x.status==="rejected").length===1,"Concurrent conflicting revision not serialized");
    check(same(await store.list(),await peer.list())&&(await store.list()).length===2,"Concurrent list incoherent");
    const winner=(await store.list()).find(x=>x.revision==="r1");
    await store.remove(p.key,winner.digest);await store.restoreBackup(file(p.goodBackup));
   }finally{peer.close();}
   checks.push("cross-connection-conflict");
   return {checks,rows:await store.list(),reader:await store.getReaderState(p.key),legacy:await legacyStore.list(),backupBytes:exported.length,invalidBackups:p.badBackups.length};
  }finally{store.close();legacyStore.close();}
 },{moduleUrl:routeURL(baseURL,"src/data/native-library.ts"),legacyUrl:routeURL(baseURL,"src/data/library.ts"),p:payload});
 expect(result.checks).toEqual(["immutable-import","reader-state-assets-search","invalid-backup-atomic","real-transaction-rollback","backup-roundtrip-legacy","cross-connection-conflict"]);
 expect(result.invalidBackups).toBe(10);expect(result.rows).toHaveLength(2);expect(result.legacy).toEqual([legacy]);
 await page.reload();
 const persisted=await page.evaluate(async({url,key})=>{const {openNativeLibrary}=await import(url);const s=await openNativeLibrary();try{return {rows:await s.list(),state:await s.getReaderState(key)};}finally{s.close();}},{url:routeURL(baseURL,"src/data/native-library.ts"),key});
 expect(persisted.rows).toEqual(result.rows);expect(persisted.state).toEqual(result.reader);
 await info.attach("native-storage-evidence.json",{body:JSON.stringify({candidate:process.env.QA_CANDIDATE_SHA,browser:info.project.name,...result},null,2),contentType:"application/json"});
});
